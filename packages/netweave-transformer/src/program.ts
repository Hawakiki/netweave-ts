/*
	What a program says to netweave, read once for everything that looks at the whole of it (PLAN-M1
	Phase 3): where it declares namespaces and with which channels, where it configures, which files are
	scripts, and which file loads which.

	Nothing here judges. declarations.ts, limits.ts and unused.ts do, each from this one reading.
*/
import type * as ts from "typescript";
import type { Ts } from "./diagnostics";

export const RUNTIME_MODULE = "@rbxts/netweave";

export const CLASSES = ["command", "intent", "signal", "query", "state", "event", "replicate"] as const;
export type Class = (typeof CLASSES)[number];
export type Side = "server" | "client";

/* A script, which the engine starts, and not a module, which something requires: roblox-ts tells by the name. */
export function sideOfScript(file: ts.SourceFile): Side | undefined {
	const match = /\.(server|client)\.tsx?$/.exec(file.fileName);
	return match === null ? undefined : (match[1] as Side);
}

/* Reads expressions the way the checker understands them. */
export class Reader {
	/* The declaration files `@rbxts/netweave` resolves to. */
	private readonly runtime = new Set<ts.SourceFile>();

	constructor(
		readonly ts: Ts,
		readonly checker: ts.TypeChecker,
		files: readonly ts.SourceFile[],
	) {
		for (const file of files) {
			for (const statement of file.statements) {
				if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) continue;
				const specifier = statement.moduleSpecifier;
				if (specifier === undefined || !ts.isStringLiteral(specifier) || specifier.text !== RUNTIME_MODULE) continue;
				const declaration = checker.getSymbolAtLocation(specifier)?.valueDeclaration;
				if (declaration !== undefined && ts.isSourceFile(declaration)) this.runtime.add(declaration);
			}
		}
	}

	/* The symbol a name stands for, through whatever imports it. */
	symbolOf(node: ts.Node): ts.Symbol | undefined {
		const shorthand = this.ts.isShorthandPropertyAssignment(node.parent) && node.parent.name === node;
		const symbol = shorthand ? this.checker.getShorthandAssignmentValueSymbol(node.parent) : this.checker.getSymbolAtLocation(node);
		return symbol !== undefined && symbol.flags & this.ts.SymbolFlags.Alias ? this.checker.getAliasedSymbol(symbol) : symbol;
	}

	/* The name `node` has in netweave's declarations, directly inside `container`: "namespace" in `nw`, "u8" in `Types`. */
	private declaredIn(node: ts.Node, container: string): string | undefined {
		const ts = this.ts;
		for (const declaration of this.symbolOf(node)?.declarations ?? []) {
			if (!this.runtime.has(declaration.getSourceFile())) continue;
			let owner: ts.Node = declaration.parent;
			while (ts.isVariableDeclarationList(owner) || ts.isVariableStatement(owner) || ts.isModuleBlock(owner)) owner = owner.parent;
			const named = ts.isModuleDeclaration(owner) || ts.isInterfaceDeclaration(owner) ? owner.name.text : undefined;
			const name = (declaration as ts.NamedDeclaration).name;
			if (named === container && name !== undefined && ts.isIdentifier(name)) return name.text;
		}
		return undefined;
	}

	/* "namespace", "configure", "command" ... for an expression that is that member of netweave. */
	member(expression: ts.Expression): string | undefined {
		const ts = this.ts;
		if (ts.isPropertyAccessExpression(expression)) return this.declaredIn(expression.name, "nw");
		return ts.isIdentifier(expression) ? this.declaredIn(expression, "nw") : undefined;
	}

	/* "u8", "struct" ... for an expression that is that member of netweave's `types`. */
	type(expression: ts.Expression): string | undefined {
		return this.ts.isPropertyAccessExpression(expression) ? this.declaredIn(expression.name, "Types") : undefined;
	}

	/* An expression without what TypeScript wraps around it and Luau never sees. */
	bare(expression: ts.Expression): ts.Expression {
		const ts = this.ts;
		let current = expression;
		while (
			ts.isParenthesizedExpression(current) ||
			ts.isAsExpression(current) ||
			ts.isSatisfiesExpression(current) ||
			ts.isNonNullExpression(current) ||
			ts.isTypeAssertionExpression(current)
		) {
			current = current.expression;
		}
		return current;
	}

	/* What a name was given once and for all: the initializer of the `const` it is, however imported. */
	private initializerOf(name: ts.Identifier): ts.Expression | undefined {
		const ts = this.ts;
		const declaration = this.symbolOf(name)?.valueDeclaration;
		if (declaration === undefined || !ts.isVariableDeclaration(declaration) || declaration.initializer === undefined) return undefined;
		if (!ts.isVariableDeclarationList(declaration.parent) || !(declaration.parent.flags & ts.NodeFlags.Const)) return undefined;
		return declaration.initializer;
	}

	/* The expression a value was written as, followed through `const` names. */
	resolve(expression: ts.Expression): ts.Expression {
		let current = this.bare(expression);
		for (let hops = 0; hops < 16 && this.ts.isIdentifier(current); hops++) {
			const initializer = this.initializerOf(current);
			if (initializer === undefined) break;
			current = this.bare(initializer);
		}
		return current;
	}

	/*
		A number the build can work out: a literal, arithmetic on such numbers (`2 / 254`, which is the
		same double in Luau), or a name whose type is one number.
	*/
	number(expression: ts.Expression): number | undefined {
		const ts = this.ts;
		const current = this.bare(expression);
		if (ts.isNumericLiteral(current)) return Number(current.text);
		if (ts.isPrefixUnaryExpression(current) && current.operator === ts.SyntaxKind.MinusToken) {
			const operand = this.number(current.operand);
			return operand === undefined ? undefined : -operand;
		}
		if (ts.isBinaryExpression(current)) {
			const left = this.number(current.left);
			const right = this.number(current.right);
			if (left === undefined || right === undefined) return undefined;
			switch (current.operatorToken.kind) {
				case ts.SyntaxKind.PlusToken:
					return left + right;
				case ts.SyntaxKind.MinusToken:
					return left - right;
				case ts.SyntaxKind.AsteriskToken:
					return left * right;
				case ts.SyntaxKind.SlashToken:
					return left / right;
				case ts.SyntaxKind.AsteriskAsteriskToken:
					return left ** right;
				default:
					return undefined;
			}
		}
		const type = this.checker.getTypeAtLocation(current);
		return type.isNumberLiteral() ? type.value : undefined;
	}

	/* The name a property is written under, when it is written out. */
	keyOf(property: ts.ObjectLiteralElementLike): string | undefined {
		const ts = this.ts;
		if (ts.isShorthandPropertyAssignment(property)) return property.name.text;
		if (!ts.isPropertyAssignment(property)) return undefined;
		const name = property.name;
		return ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNoSubstitutionTemplateLiteral(name) ? name.text : undefined;
	}

	/* The value of a property, as an expression. */
	valueOf(property: ts.ObjectLiteralElementLike): ts.Expression | undefined {
		const ts = this.ts;
		if (ts.isPropertyAssignment(property)) return property.initializer;
		return ts.isShorthandPropertyAssignment(property) ? property.name : undefined;
	}

	/*
		The properties of an object literal by name, or undefined when one of them is not written out: a
		spread, a computed key, a method. Then what the object holds is not known from here.
	*/
	fields(expression: ts.Expression): Map<string, ts.Expression> | undefined {
		const literal = this.resolve(expression);
		if (!this.ts.isObjectLiteralExpression(literal)) return undefined;
		const found = new Map<string, ts.Expression>();
		for (const property of literal.properties) {
			const key = this.keyOf(property);
			const value = this.valueOf(property);
			if (key === undefined || value === undefined) return undefined;
			found.set(key, value);
		}
		return found;
	}
}

/* One channel of a declaration. */
export interface Channel {
	readonly key: string;
	/* Where a diagnostic about it goes: its name in the declaration. */
	readonly at: ts.Node;
	/* Which class it is, when it is written as `nw.command({ ... })` or a `const` that is. */
	readonly klass: Class | undefined;
	/* What its declaration says, by key, when all of it is written out. */
	readonly spec: ReadonlyMap<string, ts.Expression> | undefined;
}

/* One `nw.namespace(...)` that runs when its module loads. */
export interface Declared {
	readonly call: ts.CallExpression;
	readonly file: ts.SourceFile;
	/* The name, when it is a string literal. */
	readonly name: string | undefined;
	readonly channels: readonly Channel[];
	/* Whether `channels` is all of them: the table is an object literal with every key written out. */
	readonly complete: boolean;
	/* The `const` the views are held in, which is how the rest of the program reaches them. */
	readonly symbol: ts.Symbol | undefined;
}

export interface Configured {
	readonly call: ts.CallExpression;
	readonly file: ts.SourceFile;
}

export interface Model {
	readonly files: readonly ts.SourceFile[];
	/* Declarations and configurations that run when their module loads, in the order they are written. */
	readonly declared: readonly Declared[];
	readonly configured: readonly Configured[];
	/* `nw.namespace` where it does not run at load, or not called at all. */
	readonly strays: readonly { readonly node: ts.Node; readonly called: boolean }[];
	/* The scripts, and the side each runs on. */
	readonly scripts: ReadonlyMap<ts.SourceFile, Side>;
	/* What each file imports of the program's own, and whether the import survives into Luau. */
	readonly imports: ReadonlyMap<ts.SourceFile, readonly { readonly file: ts.SourceFile; readonly runs: boolean }[]>;
	/* The files that require netweave themselves. */
	readonly direct: ReadonlySet<ts.SourceFile>;
}

/* Whether `node` runs once, unconditionally, when its module loads. */
function runsAtLoad(ts: Ts, node: ts.Node): boolean {
	for (let current = node.parent; !ts.isSourceFile(current); current = current.parent) {
		if (
			ts.isFunctionLike(current) ||
			ts.isClassLike(current) ||
			ts.isBlock(current) ||
			ts.isModuleBlock(current) ||
			ts.isIfStatement(current) ||
			ts.isIterationStatement(current, false) ||
			ts.isSwitchStatement(current) ||
			ts.isTryStatement(current) ||
			ts.isConditionalExpression(current)
		) {
			return false;
		}
		if (ts.isBinaryExpression(current)) {
			const operator = current.operatorToken.kind;
			const short = operator === ts.SyntaxKind.AmpersandAmpersandToken || operator === ts.SyntaxKind.BarBarToken || operator === ts.SyntaxKind.QuestionQuestionToken;
			if (short) return false;
		}
	}
	return true;
}

/* An import the output keeps: one that is not written `import type`, nor made of `type` names only. */
function importRuns(ts: Ts, statement: ts.ImportDeclaration | ts.ExportDeclaration): boolean {
	if (ts.isExportDeclaration(statement)) return !statement.isTypeOnly;
	const clause = statement.importClause;
	if (clause === undefined) return true;
	if (clause.isTypeOnly) return false;
	const bindings = clause.namedBindings;
	if (clause.name !== undefined || bindings === undefined || !ts.isNamedImports(bindings)) return true;
	return bindings.elements.length === 0 || bindings.elements.some(element => !element.isTypeOnly);
}

function channelsOf(reader: Reader, table: ts.Expression | undefined): { channels: Channel[]; complete: boolean } {
	const ts = reader.ts;
	const literal = table === undefined ? undefined : reader.resolve(table);
	if (literal === undefined || !ts.isObjectLiteralExpression(literal)) return { channels: [], complete: false };
	const channels: Channel[] = [];
	let complete = true;
	for (const property of literal.properties) {
		const key = reader.keyOf(property);
		const value = reader.valueOf(property);
		if (key === undefined || value === undefined) {
			complete = false;
			continue;
		}
		const made = reader.resolve(value);
		const name = ts.isCallExpression(made) ? reader.member(made.expression) : undefined;
		const klass = CLASSES.find(one => one === name);
		const spec = klass !== undefined && ts.isCallExpression(made) && made.arguments[0] !== undefined ? reader.fields(made.arguments[0]) : undefined;
		channels.push({ key, at: property.name ?? property, klass, spec });
	}
	return { channels, complete };
}

export function readProgram(reader: Reader, program: ts.Program, files: readonly ts.SourceFile[]): Model {
	const ts = reader.ts;
	const checker = reader.checker;
	const declared: Declared[] = [];
	const configured: Configured[] = [];
	const strays: { node: ts.Node; called: boolean }[] = [];
	const scripts = new Map<ts.SourceFile, Side>();
	const imports = new Map<ts.SourceFile, { file: ts.SourceFile; runs: boolean }[]>();
	const direct = new Set<ts.SourceFile>();
	const own = new Set(files);

	for (const file of files) {
		const side = sideOfScript(file);
		if (side !== undefined) scripts.set(file, side);

		const imported: { file: ts.SourceFile; runs: boolean }[] = [];
		imports.set(file, imported);
		for (const statement of file.statements) {
			if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) continue;
			const specifier = statement.moduleSpecifier;
			if (specifier === undefined || !ts.isStringLiteral(specifier)) continue;
			const runs = importRuns(ts, statement);
			if (runs && (specifier.text === RUNTIME_MODULE || specifier.text.startsWith(`${RUNTIME_MODULE}/`))) direct.add(file);
			let target = checker.getSymbolAtLocation(specifier)?.valueDeclaration;
			if (target === undefined) {
				const resolved = ts.resolveModuleName(specifier.text, file.fileName, program.getCompilerOptions(), ts.sys).resolvedModule;
				target = resolved === undefined ? undefined : program.getSourceFile(resolved.resolvedFileName);
			}
			if (target !== undefined && ts.isSourceFile(target) && own.has(target)) imported.push({ file: target, runs });
		}

		const visit = (node: ts.Node): void => {
			if (ts.isTypeNode(node) || ts.isImportDeclaration(node)) return;
			if (ts.isCallExpression(node)) {
				const name = reader.member(node.expression);
				if (name === "namespace") {
					if (!runsAtLoad(ts, node)) {
						strays.push({ node, called: true });
					} else {
						const first = node.arguments[0] === undefined ? undefined : reader.bare(node.arguments[0]);
						const literal = first !== undefined && (ts.isStringLiteral(first) || ts.isNoSubstitutionTemplateLiteral(first));
						const holder = node.parent;
						const held = ts.isVariableDeclaration(holder) && holder.initializer === node && ts.isIdentifier(holder.name);
						declared.push({
							call: node,
							file,
							name: literal ? first.text : undefined,
							...channelsOf(reader, node.arguments[1]),
							symbol: held ? checker.getSymbolAtLocation(holder.name) : undefined,
						});
					}
					node.arguments.forEach(visit);
					return;
				}
				if (name === "configure" && runsAtLoad(ts, node)) configured.push({ call: node, file });
			} else if ((ts.isPropertyAccessExpression(node) || ts.isIdentifier(node)) && reader.member(node) === "namespace") {
				/* Named and not called: what is done with it cannot be followed, so it may declare anywhere. */
				strays.push({ node, called: false });
				return;
			}
			ts.forEachChild(node, visit);
		};
		visit(file);
	}
	return { files, declared, configured, strays, scripts, imports, direct };
}

/* Every file `from` loads when it runs, itself included; with `types`, also what it only reads types from. */
export function closureOf(model: Model, from: ts.SourceFile, types = false): Set<ts.SourceFile> {
	const seen = new Set<ts.SourceFile>([from]);
	const queue = [from];
	for (let next = queue.pop(); next !== undefined; next = queue.pop()) {
		for (const { file, runs } of model.imports.get(next) ?? []) {
			if ((runs || types) && !seen.has(file)) {
				seen.add(file);
				queue.push(file);
			}
		}
	}
	return seen;
}
