/*
	How large each channel can be, and the unreliable channels that can be larger than an unreliable
	packet may (PLAN-M1 N2).

	netweave does not look at this when a channel is declared. It looks each time one is sent
	(Outbound.luau pushUnreliable): the whole batch of one, against `limits.unreliableBytes` or 908,
	whichever is lower, and a packet over it is not sent and is reported at the `send` stage. Roblox
	would drop it without a word. So a channel that can be too large works until the day a value is,
	and this says so when the game is built.

	Only what the build can read is judged: `unreliable: true` written out, a schema static.ts can
	read, and a limit that is a number where a module configures at load. Anything else is left to the
	runtime, which still checks every send.

	Under the error come the parts of the payload with what each takes, largest first, and one line
	that says what to change (PLAN-M4 N1). Where one string, buffer or array has no upper bound, or one
	map or set written with `types.*`, that line gives the longest it can be declared, found by
	measuring the schema again with that bound and never by a formula, so the number is the one the
	runtime holds a send to (tools/check-transformer.mjs `limits` and `limits-play`).
*/
import type * as ts from "typescript";
import { nodeDiagnostic, type Related } from "./diagnostics";
import { shortOf } from "./places";
import type { Channel, Class, Configured, Declared, Model, Reader, Side } from "./program";
import { array, keySpace, layoutOf, map, MAX_LENGTH, optional, packetOf, refusedOf, text, Unsized, weightOf, type Costless, type Layout, type Schema, type Short, type Unkeyed, type Weight } from "./sizes";
import type { Schemas } from "./static";

/* Roblox's own ceiling on an unreliable payload, which `limits.unreliableBytes` can only lower: Outbound.luau. */
const UNRELIABLE_CEILING = 908;

/* The classes that may be unreliable, and the side that sends each. */
const SENDER: Partial<Record<Class, Side>> = { intent: "client", signal: "client", state: "server", event: "server" };

/*
	A schema of a channel that the runtime would refuse: the key of the declaration it is under, each
	part it refuses to declare for what it counts, each map in it that it refuses to make for its key,
	and each map it refuses to declare for a count its key cannot reach.
*/
export interface Refused {
	readonly key: string;
	readonly parts: readonly Costless[];
	readonly keys: readonly Unkeyed[];
	readonly counts: readonly Short[];
}

/* A channel as the build measures it. */
export interface Measured {
	/* `combat.fire`, as the runtime names it. */
	readonly name: string;
	readonly klass: Class | undefined;
	/* Its wire id: its place among every channel of the program, in name order. */
	readonly id: number;
	/* Whether `id` is the id, or the least it can be because some declaration could not be read. */
	readonly exact: boolean;
	/* What `unreliable` is, when the declaration writes it out. */
	readonly unreliable: boolean | undefined;
	/* The layouts `nw.signature()` prints for it, each where its schema could be read. */
	readonly layouts: { data?: Layout; returns?: Layout; subject?: Layout };
	/* The schema `layouts.data` is of. */
	readonly schema: Schema | undefined;
	/* Its schemas that have no layout because a list or a map in them holds entries that cost nothing (costless.ts), is keyed by what is not a key (keys.ts), or has to hold more entries than its key has values (counts.ts). */
	readonly refused: readonly Refused[];
	readonly channel: Channel;
	readonly declared: Declared;
}

/* Name order as Luau's `table.sort` has it: by byte, which for UTF-8 is by code point. */
function byBytes(a: string, b: string): number {
	const left = Array.from(a, one => one.codePointAt(0)!);
	const right = Array.from(b, one => one.codePointAt(0)!);
	for (let index = 0; index < Math.min(left.length, right.length); index++) {
		if (left[index] !== right[index]) return left[index]! - right[index]!;
	}
	return left.length - right.length;
}

export function measure(reader: Reader, model: Model, schemas: Schemas): Measured[] {
	const ts = reader.ts;
	const named = model.declared.filter(one => one.name !== undefined);
	const names = named.flatMap(one => one.channels.map(channel => `${one.name}.${channel.key}`)).sort(byBytes);
	const exact = model.strays.length === 0 && model.declared.every(one => one.name !== undefined && one.complete);

	const sized = (schema: Schema): Layout | undefined => {
		try {
			return layoutOf(schema);
		} catch (error) {
			if (error instanceof Unsized) return undefined;
			throw error;
		}
	};
	/* The parts of a schema the runtime refuses for what they count, for their key or for their least count, or none when it has no size for another reason. */
	const refusals = (schema: Schema): { parts: Costless[]; keys: Unkeyed[]; counts: Short[] } => {
		try {
			const { costless, unkeyed, short } = refusedOf(schema);
			return { parts: costless, keys: unkeyed, counts: short };
		} catch (error) {
			if (error instanceof Unsized) return { parts: [], keys: [], counts: [] };
			throw error;
		}
	};
	const flag = (expression: ts.Expression | undefined): boolean | undefined => {
		if (expression === undefined) return false;
		const value = reader.resolve(expression);
		if (value.kind === ts.SyntaxKind.TrueKeyword) return true;
		if (value.kind === ts.SyntaxKind.FalseKeyword) return false;
		const said = reader.checker.typeToString(reader.checker.getTypeAtLocation(value));
		return said === "true" ? true : said === "false" ? false : undefined;
	};

	const found: Measured[] = [];
	for (const declared of named) {
		for (const channel of declared.channels) {
			const name = `${declared.name}.${channel.key}`;
			const spec = channel.spec;
			const layouts: Measured["layouts"] = {};
			const refused: Refused[] = [];
			/* The schema a key of the declaration gives, where the class has that key and the build can read it. */
			const read = (key: string, has = true): Schema | undefined => {
				const expression = has ? spec?.get(key) : undefined;
				const schema = expression === undefined ? undefined : schemas.of(expression);
				const { parts, keys, counts } = schema === undefined ? { parts: [], keys: [], counts: [] } : refusals(schema);
				if (parts.length > 0 || keys.length > 0 || counts.length > 0) refused.push({ key, parts, keys, counts });
				return schema;
			};
			const layout = (schema: Schema | undefined): Layout | undefined => (schema === undefined ? undefined : sized(schema));
			/* A query's request is its `args`, and the runtime calls that layout `data` like any other. */
			const schema = read(channel.klass === "query" ? "args" : "data");
			const data = layout(schema);
			const returns = layout(read("returns", channel.klass === "query"));
			const subject = layout(read("subject", channel.klass === "replicate"));
			if (data !== undefined) layouts.data = data;
			if (returns !== undefined) layouts.returns = returns;
			if (subject !== undefined) layouts.subject = subject;
			found.push({
				name,
				klass: channel.klass,
				id: names.indexOf(name) + 1,
				exact,
				unreliable: spec === undefined ? undefined : flag(spec.get("unreliable")),
				layouts,
				schema: data === undefined ? undefined : schema,
				refused,
				channel,
				declared,
			});
		}
	}
	return found;
}

/* What sets the limit of a side: the module, and the setting where it is written. */
interface Limit {
	readonly limit: number;
	readonly from: ts.SourceFile | undefined;
	readonly at: ts.Node | undefined;
}

/*
	The most an unreliable packet may be on a side, as far as the build can read it: what the modules
	that configure at load set `limits.unreliableBytes` to, the last of them deciding, and 908 wherever
	one of them says it in a way the build cannot read.
*/
function limitOf(reader: Reader, calls: readonly Configured[]): Limit {
	const ts = reader.ts;
	let found: Limit = { limit: UNRELIABLE_CEILING, from: undefined, at: undefined };
	for (const { call, file } of calls) {
		const settings = call.arguments[0] === undefined ? undefined : reader.fields(call.arguments[0]);
		const limits = settings?.get("limits");
		if (settings !== undefined && limits === undefined) continue;
		const given = limits === undefined ? undefined : reader.fields(limits);
		const bytes = given?.get("unreliableBytes");
		if (given !== undefined && bytes === undefined) continue;
		const value = bytes === undefined ? undefined : reader.number(bytes);
		if (bytes === undefined || value === undefined || value >= UNRELIABLE_CEILING) {
			found = { limit: UNRELIABLE_CEILING, from: undefined, at: undefined };
			continue;
		}
		/* The setting as it is written, `unreliableBytes: 50`, when this module writes it; the call, when it takes it from another. */
		const written = ts.isPropertyAssignment(bytes.parent) || ts.isShorthandPropertyAssignment(bytes.parent) ? bytes.parent : bytes;
		found = { limit: value, from: file, at: written.getSourceFile() === file ? written : call };
	}
	return found;
}

// What takes the bytes ----------------------------------------------------------------------------------

/* What a length or a count can be declared for. A map or a set has that only where it is written with `types.*`: a type says none. */
type Ranged = Extract<Schema, { kind: "text" | "array" | "map" }>;

const isTyped = (schema: Schema): boolean => schema.written?.typed === true;

/* The type that says a member of `types` in schema<T>(), where it is not `nw.` and the member's name. */
const TYPED: Readonly<Record<string, string>> = {
	string: "string",
	buffer: "buffer",
	boolean: "boolean",
	vector2: "Vector2",
	vector3: "Vector3",
	unitVector3: "nw.UnitVector3",
	cframe: "CFrame",
	color3: "Color3",
	instance: "Instance",
	player: "Player",
	quantized: "nw.Quantized",
	literal: "literal",
	enum: "enum",
	array: "array",
	map: "Map",
	set: "Set",
	union: "union",
};

/* What a schema is, in the notation it was written in: `nw.u16` in a type, `t.u16` by hand. */
export function nameOf(schema: Schema): string {
	const written = schema.written;
	if (written === undefined) return schema.kind;
	if (!written.typed) return `t.${written.name}`;
	return TYPED[written.name] ?? `nw.${written.name}`;
}

/* A string, a buffer or an array with a length range, or a map or a set with a range of entries, in the notation it was written in. */
export function ranged(schema: Ranged, min: number, max: number): string {
	const typed = isTyped(schema);
	if (schema.kind === "array") {
		const lengths = min === max ? `${max}` : `${min}, ${max}`;
		return typed ? `nw.List<T, ${lengths}>` : `t.array(x, ${lengths})`;
	}
	if (schema.kind === "map") {
		const entries = min === max ? `${max}` : `${min}, ${max}`;
		return schema.written?.name === "set" ? `t.set(x, ${entries})` : `t.map(k, v, ${entries})`;
	}
	const buffer = schema.written?.name === "buffer";
	return typed ? `nw.${buffer ? "Buf" : "Str"}<${min}, ${max}>` : `t.${buffer ? "buffer" : "string"}(${min}, ${max})`;
}

/*
	Whether nothing says how long it can be: a string, a buffer or an array left at the longest there
	is, or a map or a set left at the most entries there are whose key has that many values.
*/
function isOpen(schema: Schema): boolean {
	if (schema.kind !== "text" && schema.kind !== "array" && schema.kind !== "map") return false;
	if (schema.min === schema.max || schema.max !== MAX_LENGTH) return false;
	return schema.kind !== "map" || keySpace(schema.key) >= MAX_LENGTH;
}

function describe(schema: Schema): string {
	if (schema.kind === "optional") return describe(schema.inner);
	if (isOpen(schema)) return `${nameOf(schema)}, no upper bound`;
	if (schema.kind === "text" || schema.kind === "array") return ranged(schema, schema.min, schema.max);
	/* A map or a set is shown with its entries where its author declared them. */
	const counted = schema.kind === "map" && !isTyped(schema) && (schema.min !== 0 || schema.max !== MAX_LENGTH);
	return counted ? ranged(schema, schema.min, schema.max) : nameOf(schema);
}

export const join = (base: string, name: string): string => (base === "" ? name : `${base}.${name}`);

/* How a part is named: by its fields from the payload down, `inventory.items[]` for an array and `tags{}` for a map, and `data` for the payload itself. */
export function pathOf(schema: Schema, base: string): string {
	const named = base === "" ? "data" : base;
	return schema.kind === "array" ? `${named}[]` : schema.kind === "map" ? `${named}{}` : named;
}

/* One line of the breakdown: a part of the payload that has a name, and what it takes. */
interface Row extends Weight {
	readonly path: string;
	readonly what: string;
}

/* The named parts of a payload: the fields of its structs, however nested, or the payload itself when it is no struct. */
function rowsOf(schema: Schema): Row[] {
	const rows: Row[] = [];
	/* `whole` is the part with the optional around it, which is what takes its flag. */
	const add = (part: Schema, base: string, whole: Schema = part): void => {
		if (part.kind === "optional") add(part.inner, base, whole);
		else if (part.kind === "struct") part.fields.forEach((field, index) => add(field, join(base, part.names[index]!)));
		else rows.push({ path: pathOf(part, base), what: describe(part), ...weightOf(whole) });
	};
	add(schema, "");
	return rows;
}

/* How many of them a breakdown shows before it sums the rest. */
const SHOWN = 5;

export const counted = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`;

/*
	The lines under the error: the named parts with what each takes, largest first, then the flags of
	the payload and the frame around it. The numbers add up to the packet.
*/
function breakdownOf(schema: Schema, layout: Layout, packet: number): string[] {
	const rows = rowsOf(schema).sort((a, b) => b.bytes - a.bytes || b.bits - a.bits);
	const [shown, rest] = [rows.slice(0, SHOWN), rows.slice(SHOWN)];
	const whole = weightOf(schema);
	/* The bitfield in front of the payload, in whole bytes: every boolean, enum and optional has its flags there. */
	const flags = layout.maxSize - whole.bytes;
	const amount = (row: Row): string => (row.bytes === 0 && row.bits > 0 ? counted(row.bits, "bit", "bits") : row.varies ? `up to ${row.bytes}` : `${row.bytes}`);

	const cells = shown.map(row => [row.path, row.what, amount(row)] as const);
	const after = [...(flags > 0 ? [["flags", counted(whole.bits, "bit", "bits"), `${flags}`] as const] : []), ["frame", "", `${packet - layout.maxSize}`] as const];
	const width = (column: 0 | 1): number => Math.max(...[...cells, ...after].map(cell => cell[column].length));
	const line = (cell: readonly [string, string, string]): string => `${cell[0].padEnd(width(0))}   ${cell[1].padEnd(width(1))}   ${cell[2]}`;
	const more = rest.reduce((sum, row) => sum + row.bytes, 0);
	return [...cells.map(line), ...(rest.length > 0 ? [`and ${rest.length} more, ${counted(more, "byte", "bytes")}`] : []), ...after.map(line)];
}

// What to change ------------------------------------------------------------------------------------------

/* A string, a buffer, an array or a map that nothing bounds, and the path that names it. */
interface Open {
	readonly path: string;
	readonly schema: Ranged;
}

/* Every part of a schema that nothing bounds, wherever it is: inside an array, a map or a union too. */
function openOf(schema: Schema): Open[] {
	const found: Open[] = [];
	/* `each` is how what an array or a map holds is told from the array or the map: `each of names[]`. */
	const visit = (part: Schema, base: string, each: string): void => {
		const path = pathOf(part, base);
		switch (part.kind) {
			case "optional":
				return visit(part.inner, base, each);
			case "struct":
				return part.fields.forEach((field, index) => visit(field, join(base, part.names[index]!), ""));
			case "union":
				return part.branches.forEach((branch, index) => visit(branch, join(base, part.names[index]!), ""));
			case "array":
				if (isOpen(part)) found.push({ path, schema: part });
				return visit(part.element, path, "each of ");
			case "map":
				if (isOpen(part)) found.push({ path, schema: part });
				visit(part.key, path, "each key of ");
				return visit(part.value, path, "each value of ");
			case "text":
				if (isOpen(part)) found.push({ path: `${each}${path}`, schema: part });
				return;
			default:
				return;
		}
	};
	visit(schema, "", "");
	return found;
}

/* The same schema, with each string, buffer, array and map of `to` no longer than it says there. */
function bounded(schema: Schema, to: ReadonlyMap<Schema, number>): Schema {
	const as = (made: Schema): Schema => (schema.written === undefined ? made : { ...made, written: schema.written });
	const longest = to.get(schema);
	switch (schema.kind) {
		case "text":
			return longest === undefined ? schema : as(text(schema.min, longest));
		case "array":
			return as(array(bounded(schema.element, to), schema.min, longest ?? schema.max));
		case "optional":
			return as(optional(bounded(schema.inner, to)));
		case "map":
			return as(map(bounded(schema.key, to), bounded(schema.value, to), schema.min, longest ?? schema.max));
		case "struct":
			return { ...schema, fields: schema.fields.map(field => bounded(field, to)) };
		case "union":
			return { ...schema, branches: schema.branches.map(branch => bounded(branch, to)) };
		default:
			return schema;
	}
}

const listed = (names: readonly string[]): string => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/*
	The line that says what to change (PLAN-M4 D-2).

	Every size in it is `packetOf` of `layoutOf` of the schema with other bounds, which is how the
	packet in the error was reached: the prefix of a length, the varint of the frame and the flags are
	all in it, and nothing here says them a second time.
*/
function adviceOf(schema: Schema, id: number, exact: boolean, limit: number, packet: number): string {
	const open = openOf(schema);
	/* A map or a set written as a type has no notation for how many entries it holds, so only its key bounds it. */
	const maps = open.filter(part => part.schema.kind === "map" && isTyped(part.schema));
	const lengths = open.filter(part => !maps.includes(part));
	const over = `${counted(packet - limit, "byte", "bytes")} over the limit; carry less, or leave unreliable out`;
	if (maps.length > 0) {
		return `${listed(maps.map(part => part.path))} cannot be given a length: a map written as a type has as many entries as its key has values; give the key fewer values, or leave unreliable out`;
	}
	if (lengths.length === 0) return over;

	const packetWith = (to: ReadonlyMap<Schema, number>, as: number): number | undefined => {
		try {
			return packetOf(layoutOf(bounded(schema, to)), as);
		} catch (error) {
			if (error instanceof Unsized) return undefined;
			throw error;
		}
	};
	/* Every unbounded part as short as it can be declared: its least length, or one more where the runtime refuses an element that can only be empty. */
	const shortest = (step: number, as: number): number | undefined => packetWith(new Map(lengths.map(part => [part.schema, part.schema.min + step])), as);
	const step = [0, 1].find(one => shortest(one, id) !== undefined);
	if (step === undefined) return over;
	const names = listed(lengths.map(part => part.path));
	const least = shortest(step, id)!;
	if (least > limit) {
		const empty = step === 0 && lengths.every(part => part.schema.min === 0);
		return empty
			? `everything but ${names} takes ${least} bytes, over the ${limit}; carry less, or leave unreliable out`
			: `with ${names} as short as can be the packet is ${least} bytes, over the ${limit}; carry less, or leave unreliable out`;
	}

	/* An id the build is not sure of is the least it can be, and a larger one takes a byte more. What is said to fit has to fit then too. */
	const wide = exact ? id : Math.max(id, 128);
	const room = shortest(step, wide);
	if (room === undefined || room > limit) return over;
	if (lengths.length > 1) {
		return `${names} have no upper bound, and ${limit - room} of the ${limit} bytes are left for them, each with its length in front; or leave unreliable out`;
	}

	/* One part: the longest it can be declared, by bisection between a length that fits and the one declared, which does not. */
	const part = lengths[0]!;
	const sizeAt = (length: number): number | undefined => packetWith(new Map([[part.schema, length]]), wide);
	let [fits, fails] = [part.schema.min + step, part.schema.max];
	while (fails - fits > 1) {
		const middle = Math.floor((fits + fails) / 2);
		const size = sizeAt(middle);
		if (size !== undefined && size <= limit) fits = middle;
		else fails = middle;
	}
	const bound = ranged(part.schema, part.schema.min, fits);
	return exact
		? `${part.path} fits up to ${bound}, which makes the packet ${sizeAt(fits)} bytes; or leave unreliable out`
		: `${part.path} fits up to ${bound}, which keeps the packet within the ${limit} bytes; or leave unreliable out`;
}

export function checkLimits(program: ts.Program, reader: Reader, measured: readonly Measured[], configuring: Record<Side, Configured[]>): ts.Diagnostic[] {
	const diagnostics: ts.Diagnostic[] = [];
	const limits: Record<Side, Limit> = {
		server: limitOf(reader, configuring.server),
		client: limitOf(reader, configuring.client),
	};
	for (const one of measured) {
		const sender = one.klass === undefined ? undefined : SENDER[one.klass];
		const data = one.layouts.data;
		if (sender === undefined || one.unreliable !== true || data === undefined || one.schema === undefined) continue;
		const { limit, from, at } = limits[sender];
		const packet = packetOf(data, one.id);
		if (packet <= limit) continue;
		const set = from === undefined ? "" : `, which ${shortOf(program, from)} sets as limits.unreliableBytes`;
		const related: Related[] = at === undefined ? [] : [{ node: at, text: "where the limit is set" }];
		diagnostics.push(
			nodeDiagnostic(
				one.channel.at,
				`${one.name} is unreliable and a value of it can be ${packet} bytes on the wire, over the ${limit} an unreliable packet may be${set}. netweave does not send a packet over the limit`,
				"unreliable-size",
				"error",
				{ notes: [...breakdownOf(one.schema, data, packet), adviceOf(one.schema, one.id, one.exact, limit, packet)], related },
			),
		);
	}
	return diagnostics;
}
