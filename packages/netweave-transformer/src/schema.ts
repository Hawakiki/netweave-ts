/*
	A TypeScript type, as the `types.*` expression it stands for (PLAN-M1 D-5): `schema<Equip>()` becomes
	`t.struct({ slot: t.u8(0, 9), mode: t.enum({ primary: true, secondary: true }) })`.

	The output is code a game could have written by hand, and nothing else (D-2). What a type says beyond
	TypeScript's own meaning, its width, its bounds, a default, is read off the marks of the vocabulary in
	@rbxts/netweave's index.d.ts: an intersection with `Mark<[kind, ...]>` or `Fallback<value>`.

	index.d.ts refuses at the call, as a type error, every type this refuses (D-6); this walks the same
	way, with the same words and the same depth, so that whatever the type level lets through by mistake
	is still refused here rather than compiled into something else.
*/
import type * as ts from "typescript";
import type { Ts } from "./diagnostics";

/* How deep a schema may nest, as index.d.ts counts it. */
const LIMIT = 8;

const WIDTHS = new Set(["u8", "u16", "u32", "u53", "i8", "i16", "i32", "i53", "f32", "f64"]);
const VECTORS = new Set(["vector2", "vector3", "unitVector3", "cframe"]);

/* Why a type has no schema, and where in it: `inner.depth`, or "" for the whole type. */
export class Unschemable extends Error {
	constructor(path: string, why: string) {
		super(`schema<T>: ${path === "" ? "T" : path} ${why}`);
	}
}

/* What the emitter compares with: the declarations of @rbxts/netweave's index.d.ts. */
export interface Vocabulary {
	readonly file: ts.SourceFile;
	readonly mark: ts.Symbol;
	readonly fallback: ts.Symbol;
	readonly vector2: ts.Type;
	readonly vector3: ts.Type;
	readonly cframe: ts.Type;
	readonly color3: ts.Type;
	readonly buffer: ts.Type;
	readonly instance: ts.Type;
	readonly player: ts.Type;
	readonly classes: ReadonlySet<string>;
	readonly lists: ReadonlySet<ts.Symbol>;
	readonly maps: ReadonlySet<ts.Symbol>;
	readonly sets: ReadonlySet<ts.Symbol>;
}

/* The vocabulary of `file`, or what is missing from it: an index.d.ts this was not written against. */
export function vocabularyOf(ts: Ts, checker: ts.TypeChecker, file: ts.SourceFile): Vocabulary | string {
	const interfaces = new Map<string, ts.Symbol>();
	for (const statement of file.statements) {
		if (!ts.isInterfaceDeclaration(statement)) continue;
		const symbol = checker.getSymbolAtLocation(statement.name);
		if (symbol !== undefined) interfaces.set(statement.name.text, symbol);
	}
	const mark = interfaces.get("Mark");
	const fallback = interfaces.get("Fallback");
	const known = interfaces.get("Known");
	if (mark === undefined || fallback === undefined || known === undefined) {
		return `${file.fileName} declares no Mark, Fallback and Known, so it is not the @rbxts/netweave this compiles against`;
	}
	const types = new Map<string, ts.Type>();
	for (const property of checker.getPropertiesOfType(checker.getDeclaredTypeOfSymbol(known))) {
		types.set(property.name, checker.getTypeOfSymbol(property));
	}
	const type = (name: string): ts.Type => {
		const found = types.get(name);
		if (found === undefined) throw new Error(`${file.fileName} has no Known.${name}`);
		return found;
	};
	const symbol = (name: string): ts.Symbol => {
		const found = type(name).symbol;
		if (found === undefined) throw new Error(`Known.${name} in ${file.fileName} has no symbol`);
		return found;
	};
	const classes = type("classes");
	return {
		file,
		mark,
		fallback,
		vector2: type("vector2"),
		vector3: type("vector3"),
		cframe: type("cframe"),
		color3: type("color3"),
		buffer: type("buffer"),
		instance: type("instance"),
		player: type("player"),
		classes: new Set((classes.isUnion() ? classes.types : [classes]).flatMap(one => (one.isStringLiteral() ? [one.value] : []))),
		lists: new Set([symbol("array"), symbol("readonlyArray")]),
		maps: new Set([symbol("map"), symbol("readonlyMap")]),
		sets: new Set([symbol("set"), symbol("readonlySet")]),
	};
}

/* A type taken apart: what it is, the mark that says how it is carried, and its default. */
interface Part {
	readonly type: ts.Type;
	readonly base: readonly ts.Type[];
	readonly mark: readonly ts.Type[] | undefined;
	readonly fallback: ts.Type | undefined;
}

const join = (path: string, name: string) => (path === "" ? name : name.startsWith("[") ? `${path}${name}` : `${path}.${name}`);

/*
	Turns types into `types.*` expressions on `binding`, the name the file has `types` of @rbxts/netweave
	under. Throws `Unschemable` for a type that has no schema.
*/
export class Emitter {
	private readonly f: ts.NodeFactory;

	constructor(
		private readonly ts: Ts,
		private readonly checker: ts.TypeChecker,
		private readonly vocabulary: Vocabulary,
		private readonly binding: string,
	) {
		this.f = ts.factory;
	}

	schemaOf(type: ts.Type): ts.Expression {
		return this.emit(type, "", 0, []);
	}

	// Building --------------------------------------------------------------------------------------

	private access(member: string): ts.Expression {
		return this.f.createPropertyAccessExpression(this.f.createIdentifier(this.binding), member);
	}

	private call(member: string, args: readonly ts.Expression[]): ts.Expression {
		return this.f.createCallExpression(this.access(member), undefined, args);
	}

	private number(value: number): ts.Expression {
		if (value < 0 || Object.is(value, -0)) {
			return this.f.createPrefixUnaryExpression(this.ts.SyntaxKind.MinusToken, this.f.createNumericLiteral(String(-value)));
		}
		return this.f.createNumericLiteral(String(value));
	}

	private record(entries: readonly (readonly [string, ts.Expression])[]): ts.Expression {
		return this.f.createObjectLiteralExpression(
			entries.map(([name, value]) =>
				this.f.createPropertyAssignment(
					/^[A-Za-z_$][\w$]*$/.test(name) ? this.f.createIdentifier(name) : this.f.createStringLiteral(name),
					value,
				),
			),
		);
	}

	/* A literal type as the value it is, or undefined for `never`, which is how an absent argument is written. */
	private literal(type: ts.Type, path: string, what: string): ts.Expression | undefined {
		if (type.flags & this.ts.TypeFlags.Never) return undefined;
		if (type.isStringLiteral()) return this.f.createStringLiteral(type.value);
		if (type.isNumberLiteral()) return this.number(type.value);
		if (type.flags & this.ts.TypeFlags.BooleanLiteral) {
			return this.checker.typeToString(type) === "true" ? this.f.createTrue() : this.f.createFalse();
		}
		const kind = type.flags & this.ts.TypeFlags.NumberLike ? "number" : type.flags & this.ts.TypeFlags.StringLike ? "string" : "not a literal";
		throw new Unschemable(path, `has ${what} that is ${type.isUnion() ? "a union" : kind}; write one literal`);
	}

	private required(type: ts.Type, path: string, what: string): ts.Expression {
		const value = this.literal(type, path, what);
		if (value === undefined) throw new Unschemable(path, `has ${what} that is never`);
		return value;
	}

	// Taking apart ----------------------------------------------------------------------------------

	private argumentsOf(type: ts.Type): readonly ts.Type[] {
		return type.flags & this.ts.TypeFlags.Object && (type as ts.ObjectType).objectFlags & this.ts.ObjectFlags.Reference
			? this.checker.getTypeArguments(type as ts.TypeReference)
			: [];
	}

	private split(type: ts.Type): Part {
		const base: ts.Type[] = [];
		let mark: readonly ts.Type[] | undefined;
		let fallback: ts.Type | undefined;
		for (const member of type.isIntersection() ? type.types : [type]) {
			if (member.symbol === this.vocabulary.mark) mark = this.argumentsOf(this.argumentsOf(member)[0] ?? member);
			else if (member.symbol === this.vocabulary.fallback) fallback = this.argumentsOf(member)[0];
			else base.push(member);
		}
		return { type, base, mark, fallback };
	}

	/* A property only the vocabulary declares: a mark's key, which no value has. */
	private isMarkKey(property: ts.Symbol): boolean {
		return (
			String(property.escapedName).startsWith("__@") &&
			(property.declarations ?? []).some(declaration => declaration.getSourceFile() === this.vocabulary.file)
		);
	}

	private derives(type: ts.Type, from: ts.Type): boolean {
		if (type === from) return true;
		if (!(type.flags & this.ts.TypeFlags.Object) || !((type as ts.ObjectType).objectFlags & this.ts.ObjectFlags.ClassOrInterface)) return false;
		return this.checker.getBaseTypes(type as ts.InterfaceType).some(base => this.derives(base, from));
	}

	// Emitting --------------------------------------------------------------------------------------

	private emit(type: ts.Type, path: string, depth: number, seen: readonly ts.Type[]): ts.Expression {
		const flags = this.ts.TypeFlags;
		if (type.flags & flags.Any) throw new Unschemable(path, "is any, which has no schema; name the type");
		if (type.flags & flags.Unknown) throw new Unschemable(path, "is unknown, which has no schema; name the type");
		if (type.flags & flags.Never) throw new Unschemable(path, "is never, which has no schema");
		if (type.flags & (flags.TypeParameter | flags.IndexedAccess | flags.Conditional | flags.Substitution | flags.Index)) {
			throw new Unschemable(path, "is a type parameter, which has no schema until it is a type");
		}
		if (depth >= LIMIT) throw new Unschemable(path, "is nested more than 8 deep, and a schema cannot be recursive");
		if (type.flags & flags.Undefined) throw new Unschemable(path, "is undefined alone; a value that may be absent is T | undefined");
		if (type.flags & flags.Void) throw new Unschemable(path, "is void, which has no schema");

		if (type.isUnion() && type.types.some(member => member.flags & flags.Undefined)) {
			const inner = this.checker.getNonNullableType(type);
			const parts = inner.isUnion() ? inner.types.map(member => this.split(member)) : [this.split(inner)];
			if (parts.some(part => part.fallback !== undefined)) {
				throw new Unschemable(path, "has a default, so it is never absent; drop the ? or the | undefined");
			}
			return this.call("optional", [this.emit(inner, path, depth, seen)]);
		}

		const parts = type.isUnion() ? type.types.map(member => this.split(member)) : [this.split(type)];
		const fallbacks = new Set(parts.map(part => part.fallback));
		if (fallbacks.size > 1) throw new Unschemable(path, "has a default on some of its members only");
		const [fallback] = fallbacks;
		const bare = parts.map(part => ({ ...part, fallback: undefined }));
		const schema = type.isUnion() ? this.union(bare, path, depth, seen) : this.single(bare[0]!, path, depth, seen);
		if (fallback === undefined) return schema;
		return this.call("optional", [schema, this.required(fallback, path, "a default")]);
	}

	private bounded(member: string, args: readonly ts.Type[], path: string, length = false): ts.Expression {
		const [min, max] = [this.literal(args[0]!, path, length ? "a length" : "a bound"), this.literal(args[1]!, path, "a bound")];
		if (min === undefined && max === undefined) return this.access(member);
		if (min === undefined) throw new Unschemable(path, "has a maximum and no minimum; give both bounds");
		if (max === undefined) throw new Unschemable(path, "has a minimum and no maximum; give both bounds");
		return this.call(member, [min, max]);
	}

	private single(part: Part, path: string, depth: number, seen: readonly ts.Type[]): ts.Expression {
		const flags = this.ts.TypeFlags;
		const { base, mark } = part;
		if (mark !== undefined) {
			const [kind, ...args] = mark;
			const name = kind?.isStringLiteral() ? kind.value : "";
			const only = base[0];
			if (WIDTHS.has(name)) return this.bounded(name, args, path);
			if (name === "quantized") {
				return this.call("quantized", [this.required(args[0]!, path, "a bound"), this.required(args[1]!, path, "a bound"), this.required(args[2]!, path, "a step")]);
			}
			if (name === "string") {
				const bounds = [this.required(args[0]!, path, "a bound"), this.required(args[1]!, path, "a bound")];
				const options = args[2]!;
				if (options.flags & flags.Never) return this.call("string", bounds);
				const entries = this.checker.getPropertiesOfType(options).flatMap(option => {
					const value = this.literal(this.checker.getNonNullableType(this.checker.getTypeOfSymbol(option)), path, `a ${option.name} option`);
					return value === undefined ? [] : [[option.name, value] as const];
				});
				return this.call("string", [...bounds, this.record(entries)]);
			}
			if (name === "buffer") return this.call("buffer", [this.required(args[0]!, path, "a bound"), this.required(args[1]!, path, "a bound")]);
			if (VECTORS.has(name)) {
				const component = args[0]!;
				if (component.flags & flags.Never) return this.access(name);
				const at = join(path, "component");
				const parts = this.split(component);
				const kind = parts.mark?.[0];
				if (!(kind?.isStringLiteral() && (WIDTHS.has(kind.value) || kind.value === "quantized"))) {
					throw new Unschemable(at, "is not a number with a width; write nw.f32, nw.i16<-2048, 2048> or nw.Quantized<-1, 1, 0.25>");
				}
				return this.call(name, [this.emit(component, at, depth, seen)]);
			}
			if (name === "array" && only !== undefined && this.checker.isArrayType(only)) {
				const element = this.argumentsOf(only)[0]!;
				const min = this.literal(args[0]!, path, "a length");
				const max = this.literal(args[1]!, path, "a bound");
				if (this.holdsUndefined(element) && (min === undefined || max !== undefined)) {
					throw new Unschemable(path, "holds optionals and has no exact length; write nw.List<T | undefined, 4>");
				}
				if (min === undefined && max !== undefined) throw new Unschemable(path, "has a maximum and no minimum; give both bounds");
				const lengths = [min, max].filter((one): one is ts.Expression => one !== undefined);
				return this.call("array", [this.emit(element, join(path, "[]"), depth + 1, seen), ...lengths]);
			}
			if (name === "enum" && only?.isStringLiteral()) return this.call("enum", [this.record([[only.value, this.f.createTrue()]])]);
			if (name === "union" && only !== undefined) return this.union([part], path, depth, seen);
			throw new Unschemable(path, `is marked ${name === "" ? "with no kind" : `as ${name}`} on a type it does not fit`);
		}

		if (base.length !== 1) return this.struct(part.type, path, depth, seen);
		const type = base[0]!;
		if (type.flags & (flags.StringLiteral | flags.NumberLiteral | flags.BooleanLiteral)) return this.call("literal", [this.required(type, path, "a value")]);
		if (type.flags & flags.String) return this.access("string");
		if (type.flags & (flags.TemplateLiteral | flags.StringMapping)) {
			throw new Unschemable(path, "is a template literal type, which has no schema; write string or nw.Str<Min, Max>");
		}
		if (type.flags & flags.Number) {
			throw new Unschemable(path, "is a number without a width; write nw.u8, nw.i16<-300, 300>, nw.f32 or nw.Quantized<0, 1, 0.25>");
		}
		if (type.flags & flags.Object) return this.object(type, part.type, path, depth, seen);
		throw new Unschemable(path, `is ${this.checker.typeToString(type)}, which has no schema`);
	}

	private holdsUndefined(type: ts.Type): boolean {
		return type.isUnion() ? type.types.some(member => member.flags & this.ts.TypeFlags.Undefined) : (type.flags & this.ts.TypeFlags.Undefined) !== 0;
	}

	private object(type: ts.Type, whole: ts.Type, path: string, depth: number, seen: readonly ts.Type[]): ts.Expression {
		const v = this.vocabulary;
		if (type === v.color3) return this.access("color3");
		if (type === v.vector2) return this.access("vector2");
		if (type === v.vector3) return this.access("vector3");
		if (type === v.cframe) return this.access("cframe");
		if (type === v.buffer) return this.access("buffer");
		if (type === v.player) return this.access("player");
		if (type === v.instance) return this.access("instance");
		if (this.derives(type, v.instance)) {
			const name = type.symbol?.name ?? "";
			if (!v.classes.has(name)) throw new Unschemable(path, `is ${this.checker.typeToString(type)}, which is not a class of Instances`);
			return this.call("instance", [this.f.createStringLiteral(name)]);
		}
		if (this.checker.getSignaturesOfType(type, this.ts.SignatureKind.Call).length > 0) {
			throw new Unschemable(path, "is a function, which cannot cross the network");
		}
		if (this.checker.isTupleType(type)) throw new Unschemable(path, "is a tuple, which has no schema; write nw.List<T, 3> for a fixed length");
		const symbol = type.symbol;
		if (symbol !== undefined && v.lists.has(symbol)) {
			const element = this.argumentsOf(type)[0]!;
			if (this.holdsUndefined(element)) throw new Unschemable(path, "holds optionals and has no exact length; write nw.List<T | undefined, 4>");
			return this.call("array", [this.emit(element, join(path, "[]"), depth + 1, seen)]);
		}
		if (symbol !== undefined && v.maps.has(symbol)) {
			const [key, value] = this.argumentsOf(type);
			return this.call("map", [this.key(key!, join(path, "key"), depth, seen), this.emit(value!, join(path, "value"), depth + 1, seen)]);
		}
		if (symbol !== undefined && v.sets.has(symbol)) {
			return this.call("set", [this.key(this.argumentsOf(type)[0]!, join(path, "element"), depth, seen)]);
		}
		if (this.checker.getPropertiesOfType(type).some(property => property.name.startsWith("_nominal_"))) {
			throw new Unschemable(path, "is a Roblox type that netweave has no schema for");
		}
		return this.struct(whole, path, depth, seen);
	}

	private key(type: ts.Type, path: string, depth: number, seen: readonly ts.Type[]): ts.Expression {
		if (this.holdsUndefined(type)) throw new Unschemable(path, "may be absent, and a Luau table has no nil key");
		const flags = this.ts.TypeFlags;
		const fits = (type.isUnion() ? type.types : [type]).every(member =>
			this.split(member).base.every(one => one.flags & (flags.StringLike | flags.NumberLike | flags.BooleanLike) || this.derives(one, this.vocabulary.instance)),
		);
		if (!fits) {
			throw new Unschemable(
				path,
				"is not a number, a string, a boolean, an enum or an instance. Anything else decodes to a fresh value nobody can look up; key by an id or a name.",
			);
		}
		return this.emit(type, path, depth + 1, seen);
	}

	private struct(type: ts.Type, path: string, depth: number, seen: readonly ts.Type[]): ts.Expression {
		if (seen.includes(type)) throw new Unschemable(path, "is nested more than 8 deep, and a schema cannot be recursive");
		if (this.checker.getIndexInfosOfType(type).length > 0) throw new Unschemable(path, "has an index signature; a record of any keys is a Map");
		const properties = this.checker.getPropertiesOfType(type).filter(property => !this.isMarkKey(property));
		if (properties.length === 0) throw new Unschemable(path, "has no fields, and a struct needs one");
		const entries = properties.map(property => {
			const name = property.name;
			if (String(property.escapedName).startsWith("__@") || /^\d/.test(name)) throw new Unschemable(path, "has a key that is not a name");
			const field = this.checker.getTypeOfSymbol(property);
			const at = join(path, name);
			if (property.flags & this.ts.SymbolFlags.Optional && !this.holdsUndefined(field)) {
				if (this.split(field).fallback !== undefined) throw new Unschemable(at, "has a default, so it is never absent; drop the ? or the | undefined");
				return [name, this.call("optional", [this.emit(field, at, depth + 1, [...seen, type])])] as const;
			}
			return [name, this.emit(field, at, depth + 1, [...seen, type])] as const;
		});
		return this.call("struct", [this.record(entries)]);
	}

	private union(parts: readonly Part[], path: string, depth: number, seen: readonly ts.Type[]): ts.Expression {
		const flags = this.ts.TypeFlags;
		const bases = parts.map(part => (part.base.length === 1 ? part.base[0]! : undefined));
		if (parts.length === 2 && bases.every(one => one !== undefined && one.flags & flags.BooleanLiteral)) return this.access("boolean");
		if (bases.every(one => one?.isStringLiteral())) {
			const names = bases.map(one => (one as ts.StringLiteralType).value).sort();
			return this.call("enum", [this.record(names.map(name => [name, this.f.createTrue()] as const))]);
		}
		const branches = new Map<string, ts.Type>();
		for (const part of parts) {
			const properties = this.checker.getPropertiesOfType(part.type).filter(property => !this.isMarkKey(property));
			const tag = properties.find(property => property.name === "tag");
			const value = properties.find(property => property.name === "value");
			if (tag === undefined || value === undefined || properties.length !== 2) {
				if (bases.every(one => one !== undefined && one.flags & flags.NumberLiteral)) {
					throw new Unschemable(path, "is a union of numbers; use a union of names, which is an enum, or a number with a range");
				}
				if (bases.every(one => one !== undefined && this.derives(one, this.vocabulary.instance))) {
					throw new Unschemable(path, "is a union of instance classes; name a class they share");
				}
				if (parts.every(part => part.base.length > 0 && part.base.every(one => one.flags & flags.Object))) {
					throw new Unschemable(path, "is one of several objects that are not each { tag, value }; write nw.Union<{ a: A; b: B }>");
				}
				throw new Unschemable(
					path,
					"is a union netweave has no schema for: only string literals (an enum) and { tag, value } objects (a union) can be one of several",
				);
			}
			const name = this.checker.getTypeOfSymbol(tag);
			if (!name.isStringLiteral()) throw new Unschemable(path, "has a tag that is not one string literal");
			if (branches.has(name.value)) throw new Unschemable(path, `has the tag "${name.value}" twice`);
			branches.set(name.value, this.checker.getTypeOfSymbol(value));
		}
		const sorted = [...branches.keys()].sort();
		return this.call("union", [this.record(sorted.map(tag => [tag, this.emit(branches.get(tag)!, join(path, tag), depth + 1, seen)] as const))]);
	}
}
