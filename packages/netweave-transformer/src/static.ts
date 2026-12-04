/*
	The schema an expression builds, when the expression says all of it (PLAN-M1 N2): a macro call, a
	`types.*` expression whose arguments are literals, or a `const` that is one of those. Anything else
	is not known before the game runs, and has no answer here.

	Two kinds of expression are read. One the program wrote, where the checker says what a name is. And
	one the transformer made from a macro's type (schema.ts), which the checker has never seen, and whose
	every `types` is the one name it was built on.

	Each schema keeps how it was written (sizes.ts `Written`), and a struct or a union the names of what
	it holds: a diagnostic about a channel's size names the parts of a payload with them (PLAN-M4 D-3).
	And this keeps where each was written and in what words (`Source`), for a diagnostic that points at
	one part of a schema and says what it is.
*/
import type * as ts from "typescript";
import type { Reader } from "./program";
import type { Origin } from "./schema";
import * as sizes from "./sizes";
import type { Schema } from "./sizes";

/* What a compiled macro call stands for: its expression, the name `types` has in it, and where each part of its type was written. */
export interface Built {
	readonly expression: ts.Expression;
	readonly binding: string;
	readonly origins: ReadonlyMap<ts.Node, Origin>;
}

/* Where a schema was written, and in what words. */
export interface Source {
	/* What to point at: the `types.*` expression, or the type that says it in schema<T>(). */
	readonly node: ts.Node;
	/* As its author wrote it: `t.literal("drill")`, `MachineKind`. */
	readonly said: string;
	/* What that is, where the author wrote a name for it: `"drill"`. */
	readonly is: string | undefined;
}

/* The most of a type or an expression a message quotes. */
const QUOTED = 60;

/* Source text on one line, and cut where it runs long. */
function quoted(text: string): string {
	const line = text.replace(/\s+/g, " ").trim();
	return line.length <= QUOTED ? line : `${line.slice(0, QUOTED - 3)}...`;
}

const VECTORS: Readonly<Record<string, number>> = { vector2: 2, vector3: 3, unitVector3: 3 };

export class Schemas {
	private readonly known = new Map<ts.Node, Schema | undefined>();
	private readonly sources = new WeakMap<Schema, Source>();

	constructor(
		private readonly reader: Reader,
		private readonly built: ReadonlyMap<ts.Node, Built>,
	) {}

	/* The schema `expression` builds, or undefined when the build cannot tell. */
	of(expression: ts.Expression): Schema | undefined {
		const subject = this.reader.resolve(expression);
		if (this.known.has(subject)) return this.known.get(subject);
		let schema: Schema | undefined;
		try {
			schema = this.read(subject, undefined, 0);
		} catch (error) {
			if (!(error instanceof sizes.Unsized)) throw error;
			schema = undefined;
		}
		this.known.set(subject, schema);
		return schema;
	}

	/* Where `schema`, or a schema inside one this gave, was written. Undefined for what nobody wrote, as the `true` a set holds. */
	sourceOf(schema: Schema): Source | undefined {
		return this.sources.get(schema);
	}

	/* An expression of the program's own: where it is, as it was passed, and what a name that was passed stands for. */
	private written(passed: ts.Expression, node: ts.Expression): Source {
		const said = quoted(this.reader.bare(passed).getText());
		const is = quoted(node.getText());
		return { node, said, is: is === said ? undefined : is };
	}

	/* A part of a macro's type: where the type says it, in the words of the type, and what a name there stands for. */
	private typed(origin: Origin): Source {
		const ts = this.reader.ts;
		const { type, node, place } = origin;
		/* The value of a literal, a member of an enum included, and otherwise the type as TypeScript prints it where it is used. */
		const is = quoted(type.isStringLiteral() ? JSON.stringify(type.value) : type.isNumberLiteral() ? String(type.value) : this.reader.checker.typeToString(type, place));
		if (node === undefined) return { node: place, said: is, is: undefined };
		const said = quoted(node.getText());
		/* A name alone stands for something, as `MachineKind` for "drill". Anything longer says what it is. */
		const name = ts.isTypeReferenceNode(node) && node.typeArguments === undefined;
		return { node: place, said, is: name && is !== said ? is : undefined };
	}

	/* `macro` is the compiled call an expression the transformer made is part of, and undefined in the program's own. */
	private read(expression: ts.Expression, macro: Built | undefined, depth: number): Schema {
		const ts = this.reader.ts;
		if (depth > 64) throw new sizes.Unsized();
		/* The name of `types` in an expression the transformer made. */
		const binding = macro?.binding;
		const node = binding === undefined ? this.reader.resolve(expression) : expression;

		const compiled = macro === undefined ? this.built.get(node) : undefined;
		if (compiled !== undefined) return this.read(compiled.expression, compiled, depth + 1);

		const nameOf = (callee: ts.Expression): string | undefined => {
			if (binding === undefined) return this.reader.type(callee);
			const mine = ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression) && callee.expression.text === binding;
			return mine ? callee.name.text : undefined;
		};
		const inner = (argument: ts.Expression | undefined): Schema => {
			if (argument === undefined) throw new sizes.Unsized();
			return this.read(argument, macro, depth + 1);
		};
		const number = (argument: ts.Expression | undefined): number => {
			const value = argument === undefined ? undefined : binding === undefined ? this.reader.number(argument) : literal(ts, argument);
			if (value === undefined) throw new sizes.Unsized();
			return value;
		};
		/* What a table holds, each under the name it is written with. */
		const table = (argument: ts.Expression | undefined): (readonly [string, ts.Expression])[] => {
			const literal = argument === undefined ? undefined : binding === undefined ? this.reader.resolve(argument) : argument;
			if (literal === undefined || !ts.isObjectLiteralExpression(literal)) throw new sizes.Unsized();
			return literal.properties.map(property => {
				const key = this.reader.keyOf(property);
				const value = key === undefined ? undefined : this.reader.valueOf(property);
				if (key === undefined || value === undefined) throw new sizes.Unsized();
				return [key, value] as const;
			});
		};
		const names = (entries: readonly (readonly [string, ts.Expression])[]): string[] => entries.map(([key]) => key);
		const schemas = (entries: readonly (readonly [string, ts.Expression])[]): Schema[] => entries.map(([, value]) => inner(value));

		const args = ts.isCallExpression(node) ? node.arguments : undefined;
		const name = nameOf(args === undefined ? node : (node as ts.CallExpression).expression);
		if (name === undefined) throw new sizes.Unsized();

		const shape = (): Schema => {
			if (sizes.ENCODINGS.includes(name)) {
				if (args === undefined) return sizes.number(name);
				if (args.length !== 2) throw new sizes.Unsized();
				return sizes.number(name, number(args[0]), number(args[1]));
			}
			if (name === "string" || name === "buffer") {
				if (args === undefined) return sizes.text();
				if (args.length < 2) throw new sizes.Unsized();
				return sizes.text(number(args[0]), number(args[1]));
			}
			if (name in VECTORS) {
				const component = args === undefined ? undefined : sizes.component(inner(args[0]));
				return { kind: "vector", axes: VECTORS[name]!, component };
			}
			if (name === "cframe") return { kind: "cframe", component: args === undefined ? undefined : sizes.component(inner(args[0])) };
			if (name === "instance") return { kind: "instance" };

			if (args === undefined) {
				if (name === "boolean" || name === "color3") return { kind: name };
				if (name === "player") return { kind: "instance" };
				throw new sizes.Unsized();
			}
			switch (name) {
				case "quantized":
					return sizes.quantized(number(args[0]), number(args[1]), number(args[2]));
				case "literal":
					return { kind: "literal" };
				case "enum":
					return { kind: "enum", variants: table(args[0]).length };
				case "optional":
					return sizes.optional(inner(args[0]));
				case "array": {
					const bounds = args.slice(1).map(number);
					return sizes.array(inner(args[0]), bounds[0], bounds[1]);
				}
				/* After the key and the value, or the element, come the entries it holds: none, an exact count, or a least and a most. */
				case "map": {
					const bounds = args.slice(2).map(number);
					return sizes.map(inner(args[0]), inner(args[1]), bounds[0], bounds[1]);
				}
				case "set": {
					const bounds = args.slice(1).map(number);
					/* A set is a map whose value is the literal `true`. */
					return sizes.map(inner(args[0]), { kind: "literal" }, bounds[0], bounds[1]);
				}
				case "struct": {
					const fields = table(args[0]);
					return { kind: "struct", fields: schemas(fields), names: names(fields) };
				}
				case "union": {
					const branches = table(args[0]);
					return { kind: "union", branches: schemas(branches), names: names(branches) };
				}
				default:
					throw new sizes.Unsized();
			}
		};
		const schema: Schema = { ...shape(), written: { name, typed: binding !== undefined } };
		const origin = macro?.origins.get(expression);
		if (macro === undefined) this.sources.set(schema, this.written(expression, node));
		else if (origin !== undefined) this.sources.set(schema, this.typed(origin));
		return schema;
	}
}

/* A number as schema.ts writes one: a numeric literal, with a minus in front when it is negative. */
function literal(ts: Reader["ts"], node: ts.Expression): number | undefined {
	if (ts.isNumericLiteral(node)) return Number(node.text);
	if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken && ts.isNumericLiteral(node.operand)) return -Number(node.operand.text);
	return undefined;
}
