/*
	The schema an expression builds, when the expression says all of it (PLAN-M1 N2): a macro call, a
	`types.*` expression whose arguments are literals, or a `const` that is one of those. Anything else
	is not known before the game runs, and has no answer here.

	Two kinds of expression are read. One the program wrote, where the checker says what a name is. And
	one the transformer made from a macro's type (schema.ts), which the checker has never seen, and whose
	every `types` is the one name it was built on.

	Each schema keeps how it was written (sizes.ts `Written`), and a struct or a union the names of what
	it holds: a diagnostic about a channel's size names the parts of a payload with them (PLAN-M4 D-3).
*/
import type * as ts from "typescript";
import type { Reader } from "./program";
import * as sizes from "./sizes";
import type { Schema } from "./sizes";

/* What a compiled macro call stands for: its expression, and the name `types` has in it. */
export interface Built {
	readonly expression: ts.Expression;
	readonly binding: string;
}

const VECTORS: Readonly<Record<string, number>> = { vector2: 2, vector3: 3, unitVector3: 3 };

export class Schemas {
	private readonly known = new Map<ts.Node, Schema | undefined>();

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

	/* `binding` is the name of `types` in an expression the transformer made, and undefined in the program's own. */
	private read(expression: ts.Expression, binding: string | undefined, depth: number): Schema {
		const ts = this.reader.ts;
		if (depth > 64) throw new sizes.Unsized();
		const node = binding === undefined ? this.reader.resolve(expression) : expression;

		const macro = binding === undefined ? this.built.get(node) : undefined;
		if (macro !== undefined) return this.read(macro.expression, macro.binding, depth + 1);

		const nameOf = (callee: ts.Expression): string | undefined => {
			if (binding === undefined) return this.reader.type(callee);
			const mine = ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression) && callee.expression.text === binding;
			return mine ? callee.name.text : undefined;
		};
		const inner = (argument: ts.Expression | undefined): Schema => {
			if (argument === undefined) throw new sizes.Unsized();
			return this.read(argument, binding, depth + 1);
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
				case "map":
					return sizes.map(inner(args[0]), inner(args[1]));
				case "set":
					/* A set is a map whose value is the literal `true`. */
					return sizes.map(inner(args[0]), { kind: "literal" });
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
		return { ...shape(), written: { name, typed: binding !== undefined } };
	}
}

/* A number as schema.ts writes one: a numeric literal, with a minus in front when it is negative. */
function literal(ts: Reader["ts"], node: ts.Expression): number | undefined {
	if (ts.isNumericLiteral(node)) return Number(node.text);
	if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken && ts.isNumericLiteral(node.operand)) return -Number(node.operand.text);
	return undefined;
}
