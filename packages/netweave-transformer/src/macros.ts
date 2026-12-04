/*
	Every use of @rbxts/netweave/macros in a program, and what each call compiles to (PLAN-M1 Phase 2).

	A call of a macro this compiles becomes its expression. Anything else that would read the module at
	run time is an error, because what it would read is the stub (D-3): the module itself as a value, a
	macro that is not called, a re-export, `export *`, and a name this version does not know.

	Where a call cannot be compiled and the program already has an error inside it, that error is the
	one the build reports (D-7), so that a type argument with a mistake in it is reported once.
*/
import type * as ts from "typescript";
import { NAME, nodeDiagnostic, type Ts } from "./diagnostics";
import { Emitter, Unschemable, vocabularyOf, type Origin, type Vocabulary } from "./schema";
import type { Built } from "./static";

export const MACROS_MODULE = "@rbxts/netweave/macros";
const RUNTIME_MODULE = "@rbxts/netweave";

/* The decorators among them, which handlers.ts compiles (PLAN-M2): what attaches a method to a channel. */
export const DECORATORS: readonly string[] = ["listen", "handle"];

/* The macros this version compiles. tools/check-transformer.mjs holds it against macros.d.ts both ways. */
export const MACROS: readonly string[] = ["schema", ...DECORATORS];

/* What one file becomes: the calls replaced, the macros imports removed, and the import the calls use. */
export interface FilePlan {
	readonly calls: ReadonlyMap<ts.Node, ts.Expression>;
	readonly imports: ReadonlySet<ts.Node>;
	/* The `import { types as ... }` to put where the first macros import was, or none when one is reused. */
	readonly added: ts.ImportDeclaration | undefined;
}

export interface Compiled {
	readonly diagnostics: ts.Diagnostic[];
	readonly plans: Map<string, FilePlan>;
	/* What each compiled call stands for, for whatever reads the schema where the call is (static.ts). */
	readonly built: Map<ts.Node, Built>;
	/* The calls of the decorators, which are not compiled here. */
	readonly decorators: MacroUse[];
}

function isMacrosModule(ts: Ts, specifier: ts.Expression | undefined): specifier is ts.StringLiteral {
	return specifier !== undefined && ts.isStringLiteral(specifier) && specifier.text === MACROS_MODULE;
}

/* The netweave index.d.ts that macros.d.ts declares its types with. */
function runtimeOf(ts: Ts, checker: ts.TypeChecker, macros: ts.SourceFile): ts.SourceFile | undefined {
	for (const statement of macros.statements) {
		if (!ts.isImportDeclaration(statement)) continue;
		const declaration = checker.getSymbolAtLocation(statement.moduleSpecifier)?.valueDeclaration;
		if (declaration !== undefined && ts.isSourceFile(declaration)) return declaration;
	}
	return undefined;
}

/* Every name a file spells, so that a name added to it cannot be one the file already uses. */
function namesIn(ts: Ts, file: ts.SourceFile): Set<string> {
	const found = new Set<string>();
	const visit = (node: ts.Node): void => {
		if (ts.isIdentifier(node)) found.add(node.text);
		ts.forEachChild(node, visit);
	};
	visit(file);
	return found;
}

export interface MacroUse {
	readonly node: ts.CallExpression;
	readonly macro: string;
}
type Call = MacroUse;

export function compileMacros(ts: Ts, program: ts.Program, files: readonly ts.SourceFile[], originals: readonly ts.Diagnostic[]): Compiled {
	const checker = program.getTypeChecker();
	const diagnostics: ts.Diagnostic[] = [];
	const plans = new Map<string, FilePlan>();
	const built = new Map<ts.Node, Built>();
	const decorators: MacroUse[] = [];

	const modules = new Set<ts.SourceFile>();
	for (const file of files) {
		for (const statement of file.statements) {
			if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) continue;
			if (!isMacrosModule(ts, statement.moduleSpecifier)) continue;
			const declaration = checker.getSymbolAtLocation(statement.moduleSpecifier)?.valueDeclaration;
			if (declaration !== undefined && ts.isSourceFile(declaration)) modules.add(declaration);
		}
	}
	if (modules.size === 0) return { diagnostics, plans, built, decorators };

	const target = (symbol: ts.Symbol | undefined): ts.Symbol | undefined =>
		symbol !== undefined && symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
	const isMacro = (symbol: ts.Symbol | undefined): boolean =>
		target(symbol)?.declarations?.some(one => !ts.isSourceFile(one) && modules.has(one.getSourceFile())) === true;
	const isModule = (symbol: ts.Symbol | undefined): boolean =>
		target(symbol)?.declarations?.some(one => ts.isSourceFile(one) && modules.has(one)) === true;

	const notValue = `${MACROS_MODULE} is not a value; call its macros, as in schema<T>()`;
	const notCalled = (name: string) =>
		DECORATORS.includes(name)
			? `${name} from ${MACROS_MODULE} is a decorator, and a decorator can only be written above a method: @${name}(view)`
			: `${name} from ${MACROS_MODULE} is a macro, and a macro can only be called: ${name}<T>()`;
	const unknownMacro = (name: string) => `${name} from ${MACROS_MODULE} is not a macro this version of ${NAME} compiles`;
	const loads = (what: string) => `${what} would load the stub of ${MACROS_MODULE} at run time; import the macros where they are called`;

	let vocabulary: Vocabulary | string | undefined;
	const vocabularyFor = (): Vocabulary | string => {
		if (vocabulary !== undefined) return vocabulary;
		const [macros] = modules;
		const runtime = macros === undefined ? undefined : runtimeOf(ts, checker, macros);
		vocabulary = runtime === undefined ? `${MACROS_MODULE} does not import @rbxts/netweave` : vocabularyOf(ts, checker, runtime);
		return vocabulary;
	};

	/* An error the program has inside `node` already, which is then the one to report. */
	const explained = (node: ts.Node): boolean => {
		const file = node.getSourceFile();
		const from = node.getStart();
		return originals.some(one => one.file?.fileName === file.fileName && one.start !== undefined && one.start >= from && one.start < node.end);
	};

	for (const file of files) {
		const calls: Call[] = [];
		const visit = (node: ts.Node): void => {
			if (ts.isTypeNode(node) || ts.isImportDeclaration(node)) return;
			if (ts.isExportDeclaration(node) && node.exportClause === undefined && isMacrosModule(ts, node.moduleSpecifier)) {
				diagnostics.push(nodeDiagnostic(node, loads("export *"), "macro-use"));
				return;
			}
			if (ts.isExportSpecifier(node)) {
				const name = node.propertyName ?? node.name;
				const symbol = checker.getSymbolAtLocation(name);
				if (isMacro(symbol) || isModule(symbol)) diagnostics.push(nodeDiagnostic(node, loads(`${name.text}, re-exported,`), "macro-use"));
				return;
			}
			/* `macros.schema<T>()`, through `import * as macros`. */
			if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression) && isModule(checker.getSymbolAtLocation(node.expression))) {
				const name = node.name.text;
				const parent = node.parent;
				if (!MACROS.includes(name)) diagnostics.push(nodeDiagnostic(node, unknownMacro(name), "macro-use"));
				else if (ts.isCallExpression(parent) && parent.expression === node) calls.push({ node: parent, macro: name });
				else diagnostics.push(nodeDiagnostic(node, notCalled(name), "macro-use"));
				return;
			}
			if (ts.isIdentifier(node)) {
				const shorthand = ts.isShorthandPropertyAssignment(node.parent) && node.parent.name === node;
				const symbol = shorthand ? checker.getShorthandAssignmentValueSymbol(node.parent) : checker.getSymbolAtLocation(node);
				if (isModule(symbol)) {
					diagnostics.push(nodeDiagnostic(node, notValue, "macro-use"));
				} else if (isMacro(symbol)) {
					const name = target(symbol)?.name ?? node.text;
					const parent = node.parent;
					if (!MACROS.includes(name)) diagnostics.push(nodeDiagnostic(node, unknownMacro(name), "macro-use"));
					else if (ts.isCallExpression(parent) && parent.expression === node) calls.push({ node: parent, macro: name });
					else diagnostics.push(nodeDiagnostic(node, notCalled(name), "macro-use"));
				}
				return;
			}
			ts.forEachChild(node, visit);
		};
		visit(file);
		if (calls.length === 0) continue;
		/* A decorator is compiled where its class is (handlers.ts); what is left of it here is its import, to take out. */
		const schemas = calls.filter(call => !DECORATORS.includes(call.macro));
		decorators.push(...calls.filter(call => DECORATORS.includes(call.macro)));

		const compiled = new Map<ts.Node, ts.Expression>();
		let added: ts.ImportDeclaration | undefined;
		if (schemas.length > 0) {
			const found = vocabularyFor();
			if (typeof found === "string") {
				for (const call of schemas) diagnostics.push(nodeDiagnostic(call.node, `${NAME} cannot compile ${call.macro}: ${found}`, "transformer-failure"));
				continue;
			}

			const binding = bindingFor(ts, checker, file, schemas);
			added = binding.added;
			for (const call of schemas) {
				const done = compileCall(ts, checker, found, binding.name, call);
				if ("text" in done) {
					if (!explained(call.node)) diagnostics.push(nodeDiagnostic(call.node, done.text, done.ofType ? "no-schema" : "macro-use"));
					continue;
				}
				compiled.set(call.node, done.typed);
				built.set(call.node, { expression: done.expression, binding: binding.name, origins: done.origins });
			}
		}

		const imports = new Set<ts.Node>();
		for (const statement of file.statements) {
			if (ts.isImportDeclaration(statement) && isMacrosModule(ts, statement.moduleSpecifier) && statement.importClause?.isTypeOnly !== true) {
				imports.add(statement);
			}
		}
		plans.set(file.fileName, { calls: compiled, imports, added });
	}
	return { diagnostics, plans, built, decorators };
}

/*
	The name the file's calls reach `types` of @rbxts/netweave by. An import of it the file has already
	is reused when every call sees it; otherwise one is added under a name the file spells nowhere.
*/
function bindingFor(ts: Ts, checker: ts.TypeChecker, file: ts.SourceFile, calls: readonly Call[]): { name: string; added: ts.ImportDeclaration | undefined } {
	for (const statement of file.statements) {
		if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
		if (statement.moduleSpecifier.text !== RUNTIME_MODULE || statement.importClause?.isTypeOnly === true) continue;
		const bindings = statement.importClause?.namedBindings;
		if (bindings === undefined || !ts.isNamedImports(bindings)) continue;
		for (const element of bindings.elements) {
			if (element.isTypeOnly || (element.propertyName ?? element.name).text !== "types") continue;
			/* What the name means at each call: this import, and not a local that hides it. */
			const visible = calls.every(call =>
				checker
					.getSymbolsInScope(call.node, ts.SymbolFlags.Value | ts.SymbolFlags.Alias)
					.some(one => one.name === element.name.text && one.declarations?.includes(element) === true),
			);
			if (visible) return { name: element.name.text, added: undefined };
		}
	}
	const taken = namesIn(ts, file);
	let name = "netweaveTypes";
	for (let index = 1; taken.has(name); index++) name = `netweaveTypes${index}`;
	const f = ts.factory;
	const added = f.createImportDeclaration(
		undefined,
		f.createImportClause(false, undefined, f.createNamedImports([f.createImportSpecifier(false, f.createIdentifier("types"), f.createIdentifier(name))])),
		f.createStringLiteral(RUNTIME_MODULE),
	);
	return { name, added };
}

/* One call as its `types.*` expression, bare and typed as what the call was, or why it cannot be compiled. */
/* Why a call cannot be compiled, and whether it is the type it is called with that has no schema. */
interface Refused {
	readonly text: string;
	readonly ofType: boolean;
}

function compileCall(
	ts: Ts,
	checker: ts.TypeChecker,
	vocabulary: Vocabulary,
	binding: string,
	call: Call,
): { expression: ts.Expression; typed: ts.Expression; origins: ReadonlyMap<ts.Node, Origin> } | Refused {
	const written = call.node.typeArguments;
	if (written === undefined || written.length === 0) {
		return { text: `${call.macro} needs its type argument written: ${call.macro}<T>(). One TypeScript infers is not checked where it is written`, ofType: false };
	}
	if (written.length > 1) return { text: `${call.macro} takes one type argument, T; the second is T again and is filled in for you`, ofType: false };
	const node = written[0]!;
	const emitter = new Emitter(ts, checker, vocabulary, binding);
	let expression: ts.Expression;
	try {
		expression = emitter.schemaOf(checker.getTypeFromTypeNode(node), node);
	} catch (error) {
		if (error instanceof Unschemable) return { text: error.message, ofType: true };
		throw error;
	}
	/*
		roblox-ts checks the printed result again, so the expression keeps the type the call had: what
		`types.*` infers is the same schema, and not always the same TypeScript type (a ReadonlyMap field
		is a Map there). `as` leaves nothing in the Luau.
	*/
	const f = ts.factory;
	const type = f.createImportTypeNode(f.createLiteralTypeNode(f.createStringLiteral(RUNTIME_MODULE)), undefined, f.createIdentifier("Type"), [node]);
	return { expression, typed: f.createAsExpression(f.createAsExpression(expression, f.createKeywordTypeNode(ts.SyntaxKind.UnknownKeyword)), type), origins: emitter.origins };
}
