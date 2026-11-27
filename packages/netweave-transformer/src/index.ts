/*
	The netweave transformer, in the shape roblox-ts calls from tsconfig `compilerOptions.plugins`
	(PLAN-M1 D-1, D-9):

	    "plugins": [{ "transform": "@rbxts/netweave-transformer" }]

	This version changes no code. It stops the build with a diagnostic wherever going on would compile
	something other than what was written:

	  - TypeScript or roblox-ts is not exactly the version this was written against (D-8).
	  - The plugin entry has a key this does not know.
	  - The program uses @rbxts/netweave/macros, which this version does not compile yet.

	An error from a transformer stops roblox-ts before it checks the program itself, so whenever this
	stops the build it also reports the program's own diagnostics, every file's, each once (D-7).

	Two rules hold throughout. Nothing throws while roblox-ts loads this or calls the factory: roblox-ts
	turns a throw into a warning and builds without the transformer, so a throw would let the build
	through. And TypeScript is the `ts` that roblox-ts passes in, never `require("typescript")`, which
	from where this is installed finds another copy or none.
*/
import type * as ts from "typescript";

type Ts = typeof ts;
type Factory = ts.TransformerFactory<ts.SourceFile>;

const NAME = "@rbxts/netweave-transformer";
const TYPESCRIPT = "5.5.3";
const ROBLOX_TS = "3.0.0";
const MACROS = "@rbxts/netweave/macros";

/*
	What a plugin entry may hold once roblox-ts has taken `after`, `afterDeclarations` and `type` out of
	it. `transform` and `import` are roblox-ts's own; `rojo` is where Phase 3 reads the Rojo project from.
	Any other key is refused: a key that nothing reads is a setting that silently does not apply, and a
	misspelt `rojo` would be the likeliest one.
*/
const KEYS = ["transform", "import", "rojo"];

/* How roblox-ts prints it: `error TS netweave: ...`, the way it prints its own as `TS roblox-ts`. */
const CODE = " netweave" as unknown as number;
/* DiagnosticCategory.Error, which has to be known without a `ts` to read it from. */
const ERROR = 1 as ts.DiagnosticCategory.Error;

function textDiagnostic(messageText: string): ts.Diagnostic {
	return { category: ERROR, code: CODE, messageText, file: undefined, start: undefined, length: undefined };
}

function nodeDiagnostic(node: ts.Node, messageText: string): ts.Diagnostic {
	return {
		category: ERROR,
		code: CODE,
		messageText,
		file: node.getSourceFile(),
		start: node.getStart(),
		length: node.getWidth(),
	};
}

function describe(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

/*
	Where a transformer's diagnostics go. TypeScript marks it internal; roblox-ts reads what lands there
	(compileFiles.js), and D-8 pins the TypeScript that has it.
*/
type Context = ts.TransformationContext & { addDiagnostic(diagnostic: ts.Diagnostic): void };

/* A transformer that changes no file and reports what `find` finds, or why it could not. */
function reporting(find: () => readonly ts.Diagnostic[]): Factory {
	return context => {
		let found: readonly ts.Diagnostic[];
		try {
			found = find();
		} catch (error) {
			found = [textDiagnostic(`${NAME} failed: ${describe(error)}`)];
		}
		for (const one of found) (context as Context).addDiagnostic(one);
		return file => file;
	};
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

/* The call a macro is the callee of, else the name itself. */
function useOf(ts: Ts, name: ts.Identifier): ts.Node {
	const callee = ts.isPropertyAccessExpression(name.parent) && name.parent.name === name ? name.parent : name;
	return ts.isCallExpression(callee.parent) && callee.parent.expression === callee ? callee.parent : name;
}

function isMacrosModule(ts: Ts, specifier: ts.Expression | undefined): specifier is ts.StringLiteral {
	return specifier !== undefined && ts.isStringLiteral(specifier) && specifier.text === MACROS;
}

/*
	Every use of a macro: a reference to it as a value, and a re-export, which would require the stub at
	run time. Phase 2 compiles the calls; until then each is an error, so that a game built with the
	transformer never ships the stub.
*/
function macroUses(ts: Ts, program: ts.Program): ts.Diagnostic[] {
	const checker = program.getTypeChecker();
	const files = sourcesOf(program);
	const modules = new Set<ts.SourceFile>();
	for (const file of files) {
		for (const statement of file.statements) {
			if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) continue;
			if (!isMacrosModule(ts, statement.moduleSpecifier)) continue;
			for (const declaration of checker.getSymbolAtLocation(statement.moduleSpecifier)?.declarations ?? []) {
				if (ts.isSourceFile(declaration)) modules.add(declaration);
			}
		}
	}
	if (modules.size === 0) return [];

	const isMacro = (symbol: ts.Symbol | undefined): boolean => {
		const target = symbol !== undefined && symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
		return target?.declarations?.some(one => !ts.isSourceFile(one) && modules.has(one.getSourceFile())) === true;
	};
	const unsupported = (what: string) =>
		`${what} from ${MACROS} is not compiled by this version of ${NAME}, which does not implement macros yet`;

	const found: ts.Diagnostic[] = [];
	const visit = (node: ts.Node): void => {
		if (ts.isTypeNode(node) || ts.isImportDeclaration(node)) return;
		if (ts.isExportDeclaration(node) && node.exportClause === undefined && isMacrosModule(ts, node.moduleSpecifier)) {
			found.push(nodeDiagnostic(node, `${unsupported("export *")}`));
			return;
		}
		if (ts.isExportSpecifier(node)) {
			const name = node.propertyName ?? node.name;
			if (isMacro(checker.getSymbolAtLocation(name))) found.push(nodeDiagnostic(node, unsupported(`${name.text}, re-exported,`)));
			return;
		}
		if (ts.isIdentifier(node)) {
			const shorthand = ts.isShorthandPropertyAssignment(node.parent) && node.parent.name === node;
			const symbol = shorthand
				? checker.getShorthandAssignmentValueSymbol(node.parent)
				: checker.getSymbolAtLocation(node);
			if (isMacro(symbol)) found.push(nodeDiagnostic(useOf(ts, node), unsupported(node.text)));
			return;
		}
		ts.forEachChild(node, visit);
	};
	for (const file of files) visit(file);
	return found;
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

		return reporting(() => {
			const own = [...configProblems(config), ...macroUses(ts, program)];
			const original = programDiagnostics(ts, program);
			/*
				When this stops the build, roblox-ts shows nothing of its own, so the program's diagnostics
				of every category go with it. When it does not, roblox-ts reports them itself, and adding
				them here would show each twice.
			*/
			const stops = own.length > 0 || original.some(one => one.category === ts.DiagnosticCategory.Error);
			return stops ? [...original, ...own] : [];
		});
	} catch (error) {
		return reporting(() => [textDiagnostic(`${NAME} failed: ${describe(error)}`)]);
	}
}
