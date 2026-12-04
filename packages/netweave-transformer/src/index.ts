/*
	The netweave transformer, in the shape roblox-ts calls from tsconfig `compilerOptions.plugins`
	(PLAN-M1 D-1, D-9):

	    "plugins": [{ "transform": "rbxts-transformer-netweave" }]

	It compiles the macros of @rbxts/netweave/macros into the `types.*` code they stand for (D-5,
	macros.ts), and has every script that loads netweave import the modules that configure and declare
	before anything else (D-4, N1, declarations.ts). It writes the `listen` or `handle` call that a method
	under `@listen` or `@handle` stands for into its class (PLAN-M2, handlers.ts). It changes nothing else. It stops the build with a
	diagnostic instead wherever going on would compile something other than what was written:

	  - TypeScript or roblox-ts is not exactly the version this was written against (D-8).
	  - The @rbxts/netweave the program imports is outside the range of this package's peerDependencies.
	  - The plugin entry has a key this does not know.
	  - A macro is used in a way this cannot compile, or its type has no schema (X4).
	  - A namespace is declared where both sides cannot load it in time, or twice (X1 to X3).
	  - A configuration cannot be made to run before the declarations (N1).
	  - An unreliable channel can be larger than an unreliable packet may be (N2, limits.ts).
	  - A channel has a list or a map whose entries cost nothing, which netweave raises on when the module loads (costless.ts).
	  - A channel has a map or a set keyed by what is not a key, which netweave raises on where the map is made (keys.ts).
	  - A method under `@listen` or `@handle` cannot be attached where the decorator says (H0 to H4, handlers.ts).

	And it warns, without stopping, of a channel the program does not use from both ends (N3, unused.ts).

	An error from a transformer stops roblox-ts before it checks the program itself, so whenever this
	stops the build it also reports the program's own diagnostics, every file's, each once (D-7). Then it
	changes no file, because the build will not get as far as compiling one.

	Two rules hold throughout. Nothing throws while roblox-ts loads this or calls the factory: roblox-ts
	turns a throw into a warning and builds without the transformer, so a throw would let the build
	through. And TypeScript is the `ts` that roblox-ts passes in, never `require("typescript")`, which
	from where this is installed finds another copy or none.
*/
import type * as ts from "typescript";
import { register, track } from "./declarations";
import { describe, isError, NAME, once, textDiagnostic, type Severity, type Ts } from "./diagnostics";
import { checkCostless } from "./costless";
import { checkCounts } from "./counts";
import { bind, checkBindings, compileHandlers, type Bound, type HandlerPlan } from "./handlers";
import { hintsOf } from "./hints";
import { checkKeys } from "./keys";
import { checkLimits, measure, type Measured } from "./limits";
import { compileMacros, type FilePlan } from "./macros";
import { pathOf, placesOf, projectOf } from "./places";
import { Reader, readProgram } from "./program";
import { proxyFor } from "./proxy";
import { packetOf } from "./sizes";
import { Schemas, type Built } from "./static";
import { checkUnused } from "./unused";

export { MACROS } from "./macros";

type Factory = ts.TransformerFactory<ts.SourceFile>;

const TYPESCRIPT = "5.5.3";
const ROBLOX_TS = "3.0.0";
/* Not checked by the build: the compiler types this is checked with, which `init` installs beside the two above. */
const COMPILER_TYPES = "3.0.0-types.0";

/* For cli.ts, whose `init` says what to install. */
export const VERSIONS = { typescript: TYPESCRIPT, robloxTs: ROBLOX_TS, compilerTypes: COMPILER_TYPES } as const;

/*
	What a plugin entry may hold once roblox-ts has taken `after`, `afterDeclarations` and `type` out of
	it. `transform` and `import` are roblox-ts's own. `rojo` is the Rojo project file, for a build that
	names one (`rbxtsc --rojo`) instead of leaving it to be found next to tsconfig.json. `unused` is how
	loud a channel the program does not use is (N3), in netweave's own words for it. Any other key is
	refused: a key that nothing reads is a setting that silently does not apply.
*/
const KEYS = ["transform", "import", "rojo", "unused"];
const UNUSED = ["off", "warn", "error"];

/*
	Where a transformer's diagnostics go. TypeScript marks it internal; roblox-ts reads what lands there
	(compileFiles.js), and D-8 pins the TypeScript that has it.
*/
type Context = ts.TransformationContext & { addDiagnostic(diagnostic: ts.Diagnostic): void };

interface Outcome {
	readonly diagnostics: readonly ts.Diagnostic[];
	readonly plans: ReadonlyMap<string, FilePlan>;
	/* By file name: the classes that take the calls their decorators stood for. */
	readonly handlers: ReadonlyMap<string, HandlerPlan>;
	/* By file name: the modules a script imports before anything it wrote. */
	readonly imports: ReadonlyMap<string, readonly string[]>;
	/* Told of each file the build compiles. */
	readonly compiled: ((file: ts.SourceFile) => void) | undefined;
}

const NOTHING: Pick<Outcome, "plans" | "handlers" | "imports" | "compiled"> = { plans: new Map(), handlers: new Map(), imports: new Map(), compiled: undefined };

/* What `run` decides, applied: its diagnostics reported, and each file changed as its plan says. */
function applying(ts: Ts | undefined, run: () => Outcome): Factory {
	return context => {
		let outcome: Outcome;
		try {
			outcome = run();
		} catch (error) {
			outcome = { diagnostics: [textDiagnostic(`${NAME} failed: ${describe(error)}`, "transformer-failure")], ...NOTHING };
		}
		for (const one of outcome.diagnostics) (context as Context).addDiagnostic(one);
		return file => {
			if (ts === undefined) return file;
			outcome.compiled?.(file);
			let result = file;
			const plan = outcome.plans.get(file.fileName);
			if (plan !== undefined) {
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
				result = ts.visitEachChild(file, visit, context);
			}
			const bound = outcome.handlers.get(file.fileName);
			if (bound !== undefined) result = bind(ts, context, result, bound);
			const first = outcome.imports.get(file.fileName);
			if (first === undefined || first.length === 0) return result;
			/* `import "../shared/net"`: for what loading the module does, above every statement of the script. */
			const f = ts.factory;
			const loads = first.map(specifier => f.createImportDeclaration(undefined, undefined, f.createStringLiteral(specifier)));
			return f.updateSourceFile(result, [...loads, ...result.statements]);
		};
	};
}

/* A transformer that changes no file and reports what `find` finds. */
function reporting(find: () => readonly ts.Diagnostic[]): Factory {
	return applying(undefined, () => ({ diagnostics: find(), ...NOTHING }));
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
		"wrong-compiler",
	);
}

// The library (2026-11-28) -------------------------------------------------------------------------

/*
	Which @rbxts/netweave this works with is the peer range in its own package.json, and nowhere else.
	npm refuses a transformer newer than the library, and installs a newer library under an older
	transformer with only a warning; this is what stops that pair.

	The library checked is the one the build uses: the package of each file that the program's imports
	of @rbxts/netweave, or of a path inside it, resolve to. A build that imports neither is not checked,
	though roblox-ts's typeRoots puts the library's index.d.ts in every program. Nor is a file whose
	nearest package.json is not @rbxts/netweave's: it is no installed package, and has no version.
*/
const PEER = "@rbxts/netweave";

export interface Version {
	readonly core: readonly [number, number, number];
	readonly prerelease: boolean;
}

export function versionOf(text: string): Version | undefined {
	const match = /^(\d+)\.(\d+)\.(\d+)(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$/.exec(text);
	if (match === null) return undefined;
	return { core: [Number(match[1]), Number(match[2]), Number(match[3])], prerelease: match[4] !== undefined };
}

export const below = (a: readonly number[], b: readonly number[]): boolean => {
	for (let index = 0; index < a.length; index++) if (a[index] !== b[index]) return a[index] < b[index];
	return false;
};

/* `^1.2.3`, `^0.2.3` and `^0.0.3`: from that version up to the next major, minor or patch, without prereleases. */
export interface Range {
	readonly text: string;
	readonly from: readonly [number, number, number];
	readonly until: readonly [number, number, number];
}

export function rangeOf(text: string): Range | undefined {
	const match = /^\^(\d+)\.(\d+)\.(\d+)$/.exec(text);
	if (match === null) return undefined;
	const [major, minor, patch] = [Number(match[1]), Number(match[2]), Number(match[3])];
	const until: [number, number, number] = major > 0 ? [major + 1, 0, 0] : minor > 0 ? [0, minor + 1, 0] : [0, 0, patch + 1];
	return { text, from: [major, minor, patch], until };
}

const manifestOf = (ts: Ts, file: string): Record<string, unknown> | undefined => {
	const text = ts.sys.readFile(file);
	if (text === undefined) return undefined;
	try {
		const parsed: unknown = JSON.parse(text);
		return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : undefined;
	} catch {
		return undefined;
	}
};

/* This package's version and its range of the library. A package.json without them is this package built wrong, and that is raised. */
function ownRange(ts: Ts): { version: string; range: Range } {
	const file = `${__dirname.replaceAll("\\", "/")}/../package.json`;
	const manifest = manifestOf(ts, file);
	const peers = manifest?.["peerDependencies"];
	const text = typeof peers === "object" && peers !== null ? (peers as Record<string, unknown>)[PEER] : undefined;
	const range = typeof text === "string" ? rangeOf(text) : undefined;
	const version = manifest?.["version"];
	if (range === undefined || typeof version !== "string") {
		throw new Error(`its package.json, ${file}, does not give its version and the range of ${PEER} it works with in the form ^1.2.3`);
	}
	return { version, range };
}

/* The package.json of @rbxts/netweave nearest above `file`, or undefined when the nearest one is another package's. */
function libraryOf(ts: Ts, file: string): { manifest: string; version: unknown } | undefined {
	let folder = file.replaceAll("\\", "/");
	for (;;) {
		const cut = folder.lastIndexOf("/");
		if (cut === -1) return undefined;
		folder = folder.slice(0, cut);
		const manifest = manifestOf(ts, `${folder}/package.json`);
		if (manifest === undefined) continue;
		return manifest["name"] === PEER ? { manifest: `${folder}/package.json`, version: manifest["version"] } : undefined;
	}
}

/* The versions of @rbxts/netweave this build imports, by their package.json. */
function librariesUsed(ts: Ts, program: ts.Program): Map<string, unknown> {
	const checker = program.getTypeChecker();
	const found = new Map<string, unknown>();
	const resolved = new Set<ts.SourceFile>();
	for (const file of sourcesOf(program)) {
		for (const statement of file.statements) {
			if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) continue;
			const specifier = statement.moduleSpecifier;
			if (specifier === undefined || !ts.isStringLiteral(specifier)) continue;
			if (specifier.text !== PEER && !specifier.text.startsWith(`${PEER}/`)) continue;
			const declaration = checker.getSymbolAtLocation(specifier)?.valueDeclaration;
			if (declaration !== undefined && ts.isSourceFile(declaration)) resolved.add(declaration);
		}
	}
	for (const file of resolved) {
		const library = libraryOf(ts, file.fileName);
		if (library !== undefined) found.set(library.manifest, library.version);
	}
	return found;
}

function libraryProblems(ts: Ts, program: ts.Program): ts.Diagnostic[] {
	const used = librariesUsed(ts, program);
	if (used.size === 0) return [];
	const own = ownRange(ts);
	const range = own.range;
	const problems: ts.Diagnostic[] = [];
	for (const seen of new Set(used.values())) {
		const text = typeof seen === "string" ? seen : "a package.json with no version";
		const version = typeof seen === "string" ? versionOf(seen) : undefined;
		if (version !== undefined && !version.prerelease && !below(version.core, range.from) && below(version.core, range.until)) continue;
		/* A library past the range wants a newer transformer; one before it, or a prerelease inside it, the library the range names. */
		const newer = version !== undefined && !below(version.core, range.until);
		const series = (core: readonly number[]) => (core[0] === 0 ? `${core[0]}.${core[1]}` : `${core[0]}`);
		const fix = newer
			? `install the ${NAME} released with it, npm install --save-dev ${NAME}@${version.prerelease ? text : series(version.core)}`
			: `install the ${PEER} it works with, npm install ${PEER}@${series(range.from)}`;
		problems.push(textDiagnostic(`${NAME} ${own.version} works with ${PEER} ${range.text}, and this build uses ${text}: ${fix}`, "wrong-netweave"));
	}
	return problems;
}

// The plugin entry ---------------------------------------------------------------------------------

/* A setting of the plugins entry: its value, and whether the entry gives it or it is the default. */
interface Setting<T> {
	readonly value: T;
	readonly written: boolean;
}

interface Settings {
	readonly problems: ts.Diagnostic[];
	/* Undefined when the entry does not give it. */
	readonly rojo: string | undefined;
	readonly unused: Setting<Severity | "off">;
}

const UNUSED_DEFAULT: Setting<Severity | "off"> = { value: "warn", written: false };

function settingsOf(config: unknown): Settings {
	if (config === undefined) return { problems: [], rojo: undefined, unused: UNUSED_DEFAULT };
	if (typeof config !== "object" || config === null) {
		return { problems: [textDiagnostic(`${NAME}: its tsconfig plugins entry is not an object`, "plugins-entry")], rojo: undefined, unused: UNUSED_DEFAULT };
	}
	const known = KEYS.map(key => `"${key}"`).join(", ");
	const problems: ts.Diagnostic[] = [];
	for (const key of Object.keys(config)) {
		if (!KEYS.includes(key)) problems.push(textDiagnostic(`${NAME} does not know "${key}" in its tsconfig plugins entry; it knows ${known}`, "plugins-entry"));
	}
	const rojo: unknown = (config as Record<string, unknown>)["rojo"];
	if (rojo !== undefined && typeof rojo !== "string") {
		problems.push(textDiagnostic(`${NAME}: "rojo" in its tsconfig plugins entry has to be the path of a Rojo project file`, "plugins-entry"));
	}
	const unused: unknown = (config as Record<string, unknown>)["unused"];
	if (unused !== undefined && !UNUSED.includes(unused as string)) {
		problems.push(textDiagnostic(`${NAME}: "unused" in its tsconfig plugins entry has to be "off", "warn" or "error"`, "plugins-entry"));
	}
	return {
		problems,
		rojo: typeof rojo === "string" ? rojo : undefined,
		unused: unused === "off" || unused === "warn" || unused === "error" ? { value: unused, written: true } : UNUSED_DEFAULT,
	};
}

/*
	The line under the first diagnostic of a build that "unused" decides, and under no other (PLAN-M4
	D-4): which setting it comes from, and what the other values do. Under every one of them it would be
	the same line over and over.
*/
function unusedLine(unused: Setting<Severity | "off">): string {
	if (!unused.written) return `"unused" is "warn" by default; "off" turns these off, "error" stops the build on them`;
	return unused.value === "error"
		? `"unused" is "error" in the tsconfig plugins entry; "warn" lets the build go on`
		: `"unused" is "warn" in the tsconfig plugins entry; "off" turns these off, "error" stops the build on them`;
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

interface Whole {
	readonly diagnostics: ts.Diagnostic[];
	readonly imports: ReadonlyMap<string, readonly string[]>;
	readonly compiled: ((file: ts.SourceFile) => void) | undefined;
}

/* Everything that takes the whole program to say (Phase 3): X1 to X3, N1 to N3, and what scripts import first. */
function wholeOf(
	ts: Ts,
	program: ts.Program,
	files: readonly ts.SourceFile[],
	built: ReadonlyMap<ts.Node, Built>,
	caller: string | undefined,
	settings: Settings,
	bound: readonly Bound[],
): Whole {
	const reader = new Reader(ts, program.getTypeChecker(), files);
	const model = readProgram(reader, program, files);
	/* A program that says nothing to netweave has nothing to place, and need not be a game at all. */
	if (model.declared.length === 0 && model.configured.length === 0 && model.strays.length === 0) {
		return { diagnostics: [], imports: new Map(), compiled: undefined };
	}
	const places = placesOf(ts, program, caller, settings.rojo);
	if (typeof places === "string") return { diagnostics: [textDiagnostic(`${NAME}: ${places}`, "rojo-project")], imports: new Map(), compiled: undefined };

	const registered = register(program, model, places);
	const schemas = new Schemas(reader, built);
	const measured = measure(reader, model, schemas);
	const tracking = track(projectOf(program), model, registered.imports);
	const diagnostics = [...registered.diagnostics, ...checkCostless(measured, schemas), ...checkKeys(measured, schemas), ...checkCounts(measured, schemas), ...checkLimits(program, reader, measured, registered.configuring), ...tracking.diagnostics];
	const unused = settings.unused.value;
	const setting = once(unusedLine(settings.unused));
	diagnostics.push(...checkBindings(program, reader, model, bound, unused, setting));
	if (unused !== "off") diagnostics.push(...checkUnused(reader, model, places, unused, new Set(bound.map(one => one.view)), setting));
	return { diagnostics, imports: registered.imports, compiled: tracking.compiled };
}

/* What `nw.signature()` prints of a schema, as far as it is about size. */
export interface SizedLayout {
	readonly framing: "static" | "counted";
	readonly fixedSize: number | undefined;
	readonly maxSize: number;
	readonly instances: number | undefined;
}

export interface Sized {
	readonly name: string;
	readonly class: string | undefined;
	readonly id: number;
	/* Whether `id` is the id, or the least it can be because a declaration could not be read. */
	readonly exact: boolean;
	readonly unreliable: boolean | undefined;
	readonly data: SizedLayout | undefined;
	readonly returns: SizedLayout | undefined;
	readonly subject: SizedLayout | undefined;
	/* The longest batch of one it can be on the wire, which is what the unreliable limit is held against. */
	readonly packet: number | undefined;
}

/*
	The sizes the build works out for every channel it can read, for tools/check-transformer.mjs to hold
	against what the runtime says of the same game (PLAN-M1 N2). Not something a game calls.
*/
export function channelSizes(ts: Ts, program: ts.Program): Sized[] {
	const files = sourcesOf(program);
	const reader = new Reader(ts, program.getTypeChecker(), files);
	const { built } = compileMacros(ts, program, files, []);
	const plain = (layout: Measured["layouts"]["data"]): SizedLayout | undefined =>
		layout === undefined ? undefined : { framing: layout.framing, fixedSize: layout.fixedSize, maxSize: layout.maxSize, instances: layout.instances };
	return measure(reader, readProgram(reader, program, files), new Schemas(reader, built)).map(one => ({
		name: one.name,
		class: one.klass,
		id: one.id,
		exact: one.exact,
		unreliable: one.unreliable,
		data: plain(one.layouts.data),
		returns: plain(one.layouts.returns),
		subject: plain(one.layouts.subject),
		packet: one.layouts.data === undefined ? undefined : packetOf(one.layouts.data, one.id),
	}));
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
			first.addDiagnostic(textDiagnostic(WRONG_TYPE, "plugins-entry"));
			return ((file: ts.SourceFile) => file) as unknown as Factory;
		}
		const ts = extras?.ts;
		if (typeof ts !== "object" || ts === null) return reporting(() => [textDiagnostic(WRONG_TYPE, "plugins-entry")]);

		const caller = callerOf(factory);
		const version = versionProblem(ts, caller);
		if (version !== undefined) return reporting(() => [version]);
		const library = libraryProblems(ts, program);
		if (library.length > 0) return reporting(() => library);

		/* Told of each file this changes, for the program roblox-ts compiles after it (proxy.ts). */
		const changed = proxyFor(ts, program, caller);
		const made = applying(ts, () => {
			const original = programDiagnostics(ts, program);
			const files = sourcesOf(program);
			const settings = settingsOf(config);
			const macros = compileMacros(ts, program, files, original);
			const handlers = compileHandlers(ts, program, files, macros.decorators, original);
			const whole = wholeOf(ts, program, files, macros.built, caller, settings, handlers.bound);
			const own = [...settings.problems, ...macros.diagnostics, ...handlers.diagnostics, ...whole.diagnostics];
			/*
				When this stops the build, roblox-ts shows nothing of its own, so the program's diagnostics
				of every category go with it, and no file changes. When it does not, roblox-ts reports them
				itself, and adding them here would show each twice; what is left of this transformer's own
				is its warnings. A diagnostic of the program's that netweave can say more of is followed by
				that line (hints.ts), which is worked out here and only here, so a build that goes through
				pays nothing for it.
			*/
			const stops = own.some(isError) || original.some(one => one.category === ts.DiagnosticCategory.Error);
			if (stops) {
				const hints = hintsOf(ts, program, original, macros.decorators);
				return { diagnostics: [...original.flatMap(one => [one, ...(hints.has(one) ? [hints.get(one)!] : [])]), ...own], ...NOTHING };
			}
			return { diagnostics: own, plans: macros.plans, handlers: handlers.plans, imports: whole.imports, compiled: whole.compiled };
		});
		if (changed === undefined) return made;
		return context => {
			const each = made(context);
			return file => {
				const result = each(file);
				if (result !== file) changed(file);
				return result;
			};
		};
	} catch (error) {
		return reporting(() => [textDiagnostic(`${NAME} failed: ${describe(error)}`, "transformer-failure")]);
	}
}
