/*
	The netweave transformer, in the shape roblox-ts calls from tsconfig `compilerOptions.plugins`
	(PLAN-M1 D-1, D-9):

	    "plugins": [{ "transform": "rbxts-transformer-netweave" }]

	It compiles the macros of @rbxts/netweave/macros into the `types.*` code they stand for (D-5,
	macros.ts), and changes nothing else. It stops the build with a diagnostic instead wherever going on
	would compile something other than what was written:

	  - TypeScript or roblox-ts is not exactly the version this was written against (D-8).
	  - The plugin entry has a key this does not know.
	  - A macro is used in a way this cannot compile, or its type has no schema (X4).

	An error from a transformer stops roblox-ts before it checks the program itself, so whenever this
	stops the build it also reports the program's own diagnostics, every file's, each once (D-7). Then it
	changes no file, because the build will not get as far as compiling one.

	Two rules hold throughout. Nothing throws while roblox-ts loads this or calls the factory: roblox-ts
	turns a throw into a warning and builds without the transformer, so a throw would let the build
	through. And TypeScript is the `ts` that roblox-ts passes in, never `require("typescript")`, which
	from where this is installed finds another copy or none.
*/
import type * as ts from "typescript";
import { describe, NAME, textDiagnostic, type Ts } from "./diagnostics";
import { compileMacros, type FilePlan } from "./macros";

export { MACROS } from "./macros";

type Factory = ts.TransformerFactory<ts.SourceFile>;

const TYPESCRIPT = "5.5.3";
const ROBLOX_TS = "3.0.0";

/*
	What a plugin entry may hold once roblox-ts has taken `after`, `afterDeclarations` and `type` out of
	it. `transform` and `import` are roblox-ts's own; `rojo` is where Phase 3 reads the Rojo project from.
	Any other key is refused: a key that nothing reads is a setting that silently does not apply, and a
	misspelt `rojo` would be the likeliest one.
*/
const KEYS = ["transform", "import", "rojo"];

/*
	Where a transformer's diagnostics go. TypeScript marks it internal; roblox-ts reads what lands there
	(compileFiles.js), and D-8 pins the TypeScript that has it.
*/
type Context = ts.TransformationContext & { addDiagnostic(diagnostic: ts.Diagnostic): void };

interface Outcome {
	readonly diagnostics: readonly ts.Diagnostic[];
	readonly plans: ReadonlyMap<string, FilePlan>;
}

/* What `run` decides, applied: its diagnostics reported, and each file changed as its plan says. */
function applying(ts: Ts | undefined, run: () => Outcome): Factory {
	return context => {
		let outcome: Outcome;
		try {
			outcome = run();
		} catch (error) {
			outcome = { diagnostics: [textDiagnostic(`${NAME} failed: ${describe(error)}`)], plans: new Map() };
		}
		for (const one of outcome.diagnostics) (context as Context).addDiagnostic(one);
		return file => {
			const plan = outcome.plans.get(file.fileName);
			if (ts === undefined || plan === undefined) return file;
			let placed = false;
			const visit = (node: ts.Node): ts.VisitResult<ts.Node | undefined> => {
				const replaced = plan.calls.get(node);
				if (replaced !== undefined) return replaced;
				if (plan.imports.has(node)) {
					if (placed || plan.added === undefined) return undefined;
					placed = true;
					return plan.added;
				}
				return ts.visitEachChild(node, visit, context);
			};
			return ts.visitEachChild(file, visit, context);
		};
	};
}

/* A transformer that changes no file and reports what `find` finds. */
function reporting(find: () => readonly ts.Diagnostic[]): Factory {
	return applying(undefined, () => ({ diagnostics: find(), plans: new Map() }));
}

// Versions (D-8) -----------------------------------------------------------------------------------

/*
	The file of the function that called `below`. roblox-ts calls the factory from its own
	createTransformerList.js, so this is what says which roblox-ts runs the build: not the one installed
	next to tsconfig.json, and not one a global rbxtsc would never load.
*/
function callerOf(below: (...args: never[]) => unknown): string | undefined {
	const capture = Error.captureStackTrace;
	if (capture === undefined) return undefined;
	const prepare = Error.prepareStackTrace;
	const holder: { stack?: unknown } = {};
	try {
		Error.prepareStackTrace = (_, frames) => frames;
		capture(holder, below);
		/* V8 calls prepareStackTrace when `stack` is first read, so it is read before the finally. */
		const frames = holder.stack;
		const first: CallSite | undefined = Array.isArray(frames) ? frames[0] : undefined;
		return first?.getFileName() ?? undefined;
	} finally {
		Error.prepareStackTrace = prepare;
	}
}

/* A caller in an ES module is a file URL. */
function pathOf(file: string): string {
	if (!file.startsWith("file://")) return file;
	const path = decodeURIComponent(file.slice("file://".length));
	return /^\/[A-Za-z]:/.test(path) ? path.slice(1) : path;
}

/* The roblox-ts that `caller` is part of: what the nearest package.json above it names. */
function robloxTsOf(ts: Ts, caller: string | undefined): { version: string | undefined; seen: string } {
	if (caller === undefined) return { version: undefined, seen: "unknown (the caller could not be read off the stack)" };
	const outside = { version: undefined, seen: `none (the transformer was called from ${caller}, which is not part of roblox-ts)` };
	let folder = pathOf(caller).replaceAll("\\", "/");
	for (;;) {
		const cut = folder.lastIndexOf("/");
		if (cut === -1) return outside;
		folder = folder.slice(0, cut);
		const manifest = ts.sys.readFile(`${folder}/package.json`);
		if (manifest === undefined) continue;
		let parsed: { name?: unknown; version?: unknown } | undefined;
		try {
			parsed = JSON.parse(manifest);
		} catch {
			parsed = undefined;
		}
		if (parsed?.name !== "roblox-ts" || typeof parsed.version !== "string") return outside;
		return { version: parsed.version, seen: parsed.version };
	}
}

function versionProblem(ts: Ts, caller: string | undefined): ts.Diagnostic | undefined {
	const typescript = typeof ts.version === "string" ? ts.version : "unknown";
	const robloxTs = robloxTsOf(ts, caller);
	if (typescript === TYPESCRIPT && robloxTs.version === ROBLOX_TS) return undefined;
	return textDiagnostic(
		`${NAME} needs TypeScript ${TYPESCRIPT} and roblox-ts ${ROBLOX_TS} exactly, and this build runs ` +
			`TypeScript ${typescript} and roblox-ts ${robloxTs.seen}. Install those versions, or the version of ${NAME} made for these.`,
	);
}

// The plugin entry ---------------------------------------------------------------------------------

function configProblems(config: unknown): ts.Diagnostic[] {
	if (config === undefined) return [];
	if (typeof config !== "object" || config === null) return [textDiagnostic(`${NAME}: its tsconfig plugins entry is not an object`)];
	const known = KEYS.map(key => `"${key}"`).join(", ");
	const found: ts.Diagnostic[] = [];
	for (const key of Object.keys(config)) {
		if (!KEYS.includes(key)) found.push(textDiagnostic(`${NAME} does not know "${key}" in its tsconfig plugins entry; it knows ${known}`));
	}
	const rojo: unknown = (config as Record<string, unknown>)["rojo"];
	if (rojo !== undefined && typeof rojo !== "string") {
		found.push(textDiagnostic(`${NAME}: "rojo" in its tsconfig plugins entry has to be the path of a Rojo project file`));
	}
	return found;
}

// The program --------------------------------------------------------------------------------------

/* What roblox-ts compiles: getChangedSourceFiles leaves out declaration files and JSON. */
function sourcesOf(program: ts.Program): ts.SourceFile[] {
	return program.getSourceFiles().filter(file => !file.isDeclarationFile && !file.fileName.endsWith(".json"));
}

/*
	What roblox-ts would have reported had this not stopped it, each once: getPreEmitDiagnostics repeats
	the options and global diagnostics for every file. The objects are TypeScript's, as they are.
*/
function programDiagnostics(ts: Ts, program: ts.Program): ts.Diagnostic[] {
	const all: ts.Diagnostic[] = [
		...program.getConfigFileParsingDiagnostics(),
		...program.getOptionsDiagnostics(),
		...program.getGlobalDiagnostics(),
	];
	for (const file of sourcesOf(program)) all.push(...ts.getPreEmitDiagnostics(program, file));
	const seen = new Set<string>();
	return all.filter(one => {
		const text = ts.flattenDiagnosticMessageText(one.messageText, "\n");
		const key = [one.file?.fileName, one.start, one.length, one.category, one.code, text].join("\u0000");
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});
}

// The factory --------------------------------------------------------------------------------------

const WRONG_TYPE =
	`${NAME} is a program transformer: its tsconfig plugins entry takes no "type", ` +
	"and roblox-ts passes TypeScript only to a program transformer";

/*
	What roblox-ts calls for a plugins entry with no `type`: `factory(program, entry, { ts })`, where
	`entry` is the plugins entry less `after`, `afterDeclarations` and `type`.
*/
export default function factory(program: ts.Program, config?: unknown, extras?: { readonly ts?: Ts }): Factory {
	try {
		/* `"type": "raw"` passes the transformation context first and wants a file transformer back. */
		const first: unknown = program;
		if (typeof first === "object" && first !== null && "addDiagnostic" in first && typeof first.addDiagnostic === "function") {
			first.addDiagnostic(textDiagnostic(WRONG_TYPE));
			return ((file: ts.SourceFile) => file) as unknown as Factory;
		}
		const ts = extras?.ts;
		if (typeof ts !== "object" || ts === null) return reporting(() => [textDiagnostic(WRONG_TYPE)]);

		const version = versionProblem(ts, callerOf(factory));
		if (version !== undefined) return reporting(() => [version]);

		return applying(ts, () => {
			const original = programDiagnostics(ts, program);
			const macros = compileMacros(ts, program, sourcesOf(program), original);
			const own = [...configProblems(config), ...macros.diagnostics];
			/*
				When this stops the build, roblox-ts shows nothing of its own, so the program's diagnostics
				of every category go with it, and no file changes. When it does not, roblox-ts reports them
				itself, and adding them here would show each twice.
			*/
			const stops = own.length > 0 || original.some(one => one.category === ts.DiagnosticCategory.Error);
			return stops ? { diagnostics: [...original, ...own], plans: new Map() } : { diagnostics: [], plans: macros.plans };
		});
	} catch (error) {
		return reporting(() => [textDiagnostic(`${NAME} failed: ${describe(error)}`)]);
	}
}
