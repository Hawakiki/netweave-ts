/*
	How many bytes a schema can take on the wire, worked out the way netweave works it out when the game
	starts (PLAN-M1 N2). This says a second time what packages/netweave/src/types/init.luau (the bounds
	a constructor fills in) and src/codec/Ir.luau (`lower`, `ceiling`) say, because a build has no
	runtime to ask; tools/check-transformer.mjs `sizes` holds the two together, channel by channel,
	against what `nw.signature()` prints in a played game.

	A schema the runtime would refuse to declare has no size here either: `Unsized` is thrown, and the
	caller leaves the channel alone. Three of those refusals the build reports itself: an array or a map
	whose entries cost nothing (costless.ts), a map or a set keyed by a kind that is not a key (keys.ts),
	and a map or a set declared with more entries than its key has values (counts.ts). The rules are in
	`lower`, and `refusedOf` gives every part of a schema they refuse with the way to it.
*/

/* What a declaration raises on at run time, or what this does not know how to measure. */
export class Unsized extends Error {}

/*
	How a schema was written: the member of `types` it is, and whether a type said it, through
	schema<T>(). No size depends on it. A diagnostic names a part by it, in the notation its author used
	(PLAN-M4 D-2, D-3).
*/
export interface Written {
	readonly name: string;
	readonly typed: boolean;
}

/* The fields of a struct and the branches of a union keep their names, in the order they are written, for the same reason. */
type Shape =
	| { readonly kind: "boolean" | "color3" | "literal" | "instance" }
	/* `values` is how many values a map counts a key of it to have: a whole number's range, and no count for any other. */
	| { readonly kind: "number"; readonly bytes: number; readonly values: number }
	| { readonly kind: "text"; readonly min: number; readonly max: number }
	| { readonly kind: "vector"; readonly axes: number; readonly component: Schema | undefined }
	| { readonly kind: "cframe"; readonly component: Schema | undefined }
	| { readonly kind: "enum"; readonly variants: number }
	| { readonly kind: "optional"; readonly inner: Schema }
	| { readonly kind: "array"; readonly element: Schema; readonly min: number; readonly max: number }
	/* A set is a map whose value is the literal `true`. `min` and `max` are the entries it is declared to hold. */
	| { readonly kind: "map"; readonly key: Schema; readonly value: Schema; readonly min: number; readonly max: number }
	| { readonly kind: "struct"; readonly fields: readonly Schema[]; readonly names: readonly string[] }
	| { readonly kind: "union"; readonly branches: readonly Schema[]; readonly names: readonly string[] };

export type Schema = Shape & { readonly written?: Written };

/* One step into a schema: a field of a struct or a branch of a union by its name, or what an array or a map holds. An optional is no step. */
export type Step = { readonly name: string } | "element" | "key" | "value";

/*
	An array or a map the runtime refuses to declare (Ir.luau lowerArray, lowerMap): what it holds can
	never cost a byte, a flag or an instance. Where its length is counted, a peer could claim any number
	of entries with the count alone. A map is refused with an exact count too, where it has no count on
	the wire and so says nothing at all.
*/
export interface Costless {
	readonly schema: Extract<Schema, { readonly kind: "array" | "map" }>;
	/* The way to it from the schema that was measured. */
	readonly path: readonly Step[];
	/* The bytes its count takes, none when the count is exact, and the most entries it is declared to hold. */
	readonly prefix: number;
	readonly most: number;
}

/*
	A map or a set the runtime refuses to declare (Ir.luau lowerMap): it is declared with at least
	`least` entries, and its key has only `space` values, so no table can hold that many.
*/
export interface Short {
	readonly schema: Extract<Schema, { readonly kind: "map" }>;
	/* The way to it from the schema that was measured. */
	readonly path: readonly Step[];
	readonly least: number;
	readonly space: number;
}

/*
	A map or a set the runtime refuses to make (types/init.luau t.map, t.set): its key is a kind
	MAP_KEYS does not have. A literal is one, and so is everything that is a table or may be absent.
*/
export interface Unkeyed {
	readonly schema: Extract<Schema, { readonly kind: "map" }>;
	/* The way to it from the schema that was measured. */
	readonly path: readonly Step[];
}

/* What `lower` refuses in one schema, in the order the schema is written. */
export interface Refusals {
	readonly costless: Costless[];
	readonly unkeyed: Unkeyed[];
	readonly short: Short[];
}

const nothingRefused = (): Refusals => ({ costless: [], unkeyed: [], short: [] });

/* The longest a string, a buffer, an array or a map may be when nothing says: types/init.luau MAX_LENGTH. */
export const MAX_LENGTH = 65535;

const MAX_F32 = 3.4028234663852886e38;
const MAX_F64 = 1.7976931348623157e308;

/* types/init.luau ENCODING_RANGE. */
const RANGES: Readonly<Record<string, readonly [number, number]>> = {
	u8: [0, 255],
	u16: [0, 65535],
	u32: [0, 4294967295],
	u53: [0, 2 ** 53],
	i8: [-128, 127],
	i16: [-32768, 32767],
	i32: [-2147483648, 2147483647],
	i53: [-(2 ** 53), 2 ** 53],
	f32: [-MAX_F32, MAX_F32],
	f64: [-MAX_F64, MAX_F64],
};

export const ENCODINGS: readonly string[] = Object.keys(RANGES);

function need(holds: boolean): asserts holds {
	if (!holds) throw new Unsized();
}

/* Ir.luau storageFor: the smallest unsigned integer that holds `span`. */
function storage(span: number): number {
	return span <= 255 ? 1 : span <= 65535 ? 2 : 4;
}

/* `t.u8`, `t.i16(-300, 300)`, `t.f32`. */
export function number(encoding: string, min?: number, max?: number): Schema {
	const range = RANGES[encoding];
	need(range !== undefined);
	const low = min ?? range[0];
	const high = max ?? range[1];
	const fractional = encoding === "f32" || encoding === "f64";
	need(low <= high && low >= range[0] && high <= range[1]);
	need(fractional || (Number.isInteger(low) && Number.isInteger(high)));
	if (fractional) return { kind: "number", bytes: encoding === "f32" ? 4 : 8, values: Infinity };
	const span = high - low;
	/* A whole number past four bytes travels as an f64 (Ir.luau lowerNumber). */
	const wide = (encoding === "u53" || encoding === "i53") && span > 4294967295;
	return { kind: "number", bytes: wide ? 8 : storage(span), values: span + 1 };
}

/*
	`t.quantized(min, max, step)`: a count of steps. As a map key it is not counted, though its steps
	could be (Ir.luau keySpace): the writer rounds, so two keys a game holds apart can be one on the wire.
*/
export function quantized(min: number, max: number, step: number): Schema {
	need(min < max && step > 0 && step <= max - min);
	const levels = Math.floor((max - min) / step + 0.5);
	need(Math.abs((max - min) / step - levels) <= 1e-9 * Math.max(1, levels) && levels <= 4294967295);
	return { kind: "number", bytes: storage(levels), values: Infinity };
}

/* `t.string`, `t.buffer`, and either with a length range. */
export function text(min = 0, max = MAX_LENGTH): Schema {
	need(Number.isInteger(min) && Number.isInteger(max) && min >= 0 && min <= max && max <= MAX_LENGTH);
	return { kind: "text", min, max };
}

/* `t.array(element)`, `t.array(element, 4)`, `t.array(element, 0, 8)`. */
export function array(element: Schema, min?: number, max?: number): Schema {
	need(element.kind !== "optional" || (min !== undefined && (max === undefined || max === min)));
	const low = min ?? 0;
	const high = max ?? min ?? MAX_LENGTH;
	need(Number.isInteger(low) && Number.isInteger(high) && low >= 0 && low <= high && high <= MAX_LENGTH);
	return { kind: "array", element, min: low, max: high };
}

/* What a map key may be: types/init.luau MAP_KEYS. Vectors, tables, optionals and literals may not. */
function isKey(schema: Schema): boolean {
	return schema.kind === "number" || schema.kind === "text" || schema.kind === "boolean" || schema.kind === "enum" || schema.kind === "instance";
}

/*
	`t.map(key, value)`, `t.map(key, value, 6)`, `t.map(key, value, 0, 32)`, and `t.set` the same after
	its element: no count is 0 to 65535 entries, one is exactly that many, two are a range
	(types/init.luau entryRange). A key that is not one is refused in `lower`, with the way to the map,
	so that the build can say where.
*/
export function map(key: Schema, value: Schema, min?: number, max?: number): Schema {
	const low = min ?? 0;
	const high = max ?? min ?? MAX_LENGTH;
	need(Number.isInteger(low) && Number.isInteger(high) && low >= 0 && low <= high && high <= MAX_LENGTH);
	return { kind: "map", key, value, min: low, max: high };
}

export function optional(inner: Schema): Schema {
	need(inner.kind !== "optional");
	return { kind: "optional", inner };
}

/* A vector or a cframe takes a number for its components and nothing else. */
export function component(schema: Schema | undefined): Schema | undefined {
	need(schema === undefined || schema.kind === "number");
	return schema;
}

/* What Ir.luau `lower` knows of one node, and the sums `ceiling` makes of it. */
interface Node {
	/* Flags in the bitfield of whatever encloses it. */
	readonly bits: number;
	/* Bytes always taken, or undefined when that depends on the value. */
	readonly fixed: number | undefined;
	/* Instances always carried, or undefined when that depends on the value. */
	readonly instances: number | undefined;
	/* The most bytes: Ir.luau `ceiling`, less a bitfield of the node's own. */
	readonly ceiling: number;
	/* The most instances a value can carry: Ir.luau `mostInstances`. */
	readonly most: number;
	/* Whether its largest value in bytes may not be its largest in instances: a union chooses. */
	readonly forks: boolean;
}

/* Ir.luau bitsToIndex: the fewest bits that tell `count` values apart. One value needs none. */
function bitsToIndex(count: number): number {
	let bits = 0;
	for (let capacity = 1; capacity < count; capacity *= 2) bits += 1;
	return bits;
}

const flagBytes = (bits: number): number => Math.ceil(bits / 8);
const plain = (fixed: number, bits = 0): Node => ({ bits, fixed, instances: 0, ceiling: fixed, most: 0, forks: false });

/*
	Ir.luau carriesNothing: a value of it can never put anything on the wire. That is asked of the most
	it can take and not of what it always takes, so a list, a map or a set that can only be empty
	carries nothing, as a string of no length does.
*/
const carriesNothing = (node: Node): boolean => node.bits === 0 && node.ceiling === 0 && node.most === 0;

/*
	Ir.luau keySpace: how many entries a key can tell apart, where the runtime counts them. Two for a
	boolean, one for each variant of an enum, and the range of a whole number. Nothing else is counted,
	and a map of it is bounded by its declared count alone.
*/
export function keySpace(schema: Schema): number {
	if (schema.kind === "boolean") return 2;
	if (schema.kind === "enum") return schema.variants;
	if (schema.kind === "number") return schema.values;
	return Infinity;
}

/* `path` is the way to `schema` from the one that is measured, and `refused` takes each part of it the runtime would not declare. */
function lower(schema: Schema, path: readonly Step[], refused: Refusals): Node {
	switch (schema.kind) {
		case "boolean":
			return plain(0, 1);
		case "literal":
			return plain(0);
		case "color3":
			return plain(3);
		case "instance":
			return { bits: 0, fixed: 0, instances: 1, ceiling: 0, most: 1, forks: false };
		case "number":
			return plain(schema.bytes);
		case "enum":
			need(schema.variants > 0);
			return plain(0, bitsToIndex(schema.variants));
		case "text": {
			if (schema.min === schema.max) return plain(schema.max);
			const most = storage(schema.max - schema.min) + schema.max;
			return { bits: 0, fixed: undefined, instances: 0, ceiling: most, most: 0, forks: false };
		}
		case "vector": {
			const each = schema.component === undefined ? 4 : lower(schema.component, path, refused).ceiling;
			return plain(each * schema.axes);
		}
		case "cframe": {
			/* Named, the rotation is three i16 and a two-bit index; bare, position and an axis-angle vector. */
			if (schema.component === undefined) return plain(24);
			return plain(lower(schema.component, path, refused).ceiling * 3 + 6, 2);
		}
		case "optional": {
			const inner = lower(schema.inner, path, refused);
			return {
				bits: 1 + inner.bits,
				fixed: inner.fixed === 0 ? 0 : undefined,
				instances: inner.instances === 0 ? 0 : undefined,
				ceiling: inner.ceiling,
				most: inner.most,
				forks: inner.forks,
			};
		}
		case "array": {
			const element = lower(schema.element, [...path, "element"], refused);
			if (schema.min === schema.max) {
				/* An exact length unrolls: its flags join the enclosing bitfield, and nothing is counted. A length of zero is nothing at all. */
				const count = schema.max;
				return {
					bits: element.bits * count,
					fixed: element.fixed === undefined ? undefined : element.fixed * count,
					instances: element.instances === undefined ? undefined : element.instances * count,
					ceiling: element.ceiling * count,
					most: element.most * count,
					forks: element.forks,
				};
			}
			/* Each element of a counted array carries its own flags, in whole bytes. */
			const own = flagBytes(element.bits);
			const prefix = storage(schema.max - schema.min);
			/* Refused, and measured all the same, so that one pass finds every such part of a schema. */
			if (carriesNothing(element)) refused.costless.push({ schema, path, prefix, most: schema.max });
			return {
				bits: 0,
				fixed: undefined,
				instances: element.instances === 0 ? 0 : undefined,
				ceiling: prefix + schema.max * (own + element.ceiling),
				most: schema.max * element.most,
				forks: element.forks,
			};
		}
		case "map": {
			const key = lower(schema.key, [...path, "key"], refused);
			const value = lower(schema.value, [...path, "value"], refused);
			const own = flagBytes(key.bits) + flagBytes(value.bits);
			/* The declared range says how the count is written, and an exact count is not written. */
			const prefix = schema.min === schema.max ? 0 : storage(schema.max - schema.min);
			const space = keySpace(schema.key);
			/*
				The runtime refuses the key where the map is made, before anything is lowered, so a map with
				such a key is refused for that alone. Then, in the order lowerMap raises: entries that carry
				nothing, whatever the count, and a least count its key cannot reach.
			*/
			if (!isKey(schema.key)) refused.unkeyed.push({ schema, path });
			else if (carriesNothing(key) && carriesNothing(value)) refused.costless.push({ schema, path, prefix, most: schema.max });
			else if (space < schema.min) refused.short.push({ schema, path, least: schema.min, space });
			/* The key says how many entries there can be, when that is fewer than the count declared. The prefix stays as declared. */
			const entries = Math.min(schema.max, space);
			return {
				bits: 0,
				/* A map has no fixed size, with an exact count too: lowerMap gives it none. */
				fixed: undefined,
				instances: key.instances === 0 && value.instances === 0 ? 0 : undefined,
				ceiling: prefix + entries * (own + key.ceiling + value.ceiling),
				most: entries * (key.most + value.most),
				forks: key.forks || value.forks,
			};
		}
		case "struct": {
			need(schema.fields.length > 0);
			const fields = schema.fields.map((field, index) => lower(field, [...path, { name: schema.names[index]! }], refused));
			const sum = (pick: (node: Node) => number): number => fields.reduce((total, node) => total + pick(node), 0);
			return {
				bits: sum(node => node.bits),
				fixed: fields.some(node => node.fixed === undefined) ? undefined : sum(node => node.fixed ?? 0),
				instances: fields.some(node => node.instances === undefined) ? undefined : sum(node => node.instances ?? 0),
				ceiling: sum(node => node.ceiling),
				most: sum(node => node.most),
				forks: fields.some(node => node.forks),
			};
		}
		case "union": {
			need(schema.branches.length > 0);
			const branches = schema.branches.map((branch, index) => lower(branch, [...path, { name: schema.names[index]! }], refused));
			const first = branches[0]!;
			const widest = (pick: (node: Node) => number): number => Math.max(...branches.map(pick));
			return {
				/* One branch arrives, so the branches share their flags and the widest decides. */
				bits: bitsToIndex(branches.length) + widest(node => node.bits),
				fixed: branches.every(node => node.fixed === first.fixed) ? first.fixed : undefined,
				instances: branches.every(node => node.instances === first.instances) ? first.instances : undefined,
				ceiling: widest(node => node.ceiling),
				most: widest(node => node.most),
				forks: true,
			};
		}
	}
}

/*
	Every array and map of `schema` the runtime would refuse: the ones whose entries cost nothing and
	the maps that have to hold more entries than their key has values, which it refuses where a channel
	is made of the schema, and the maps whose key is not a key, which it refuses where the map itself
	is made.
*/
export function refusedOf(schema: Schema): Refusals {
	const refused = nothingRefused();
	lower(schema, [], refused);
	return refused;
}

/* What `lower` knows of a schema the runtime declares. One it refuses has no size. */
function declared(schema: Schema): Node {
	const refused = nothingRefused();
	const node = lower(schema, [], refused);
	need(refused.costless.length === 0 && refused.unkeyed.length === 0 && refused.short.length === 0);
	return node;
}

/* What one part of a schema takes, wherever in a payload it is. */
export interface Weight {
	/* Flags in the bitfield of whatever encloses it. */
	readonly bits: number;
	/* The most bytes a value of it can be. */
	readonly bytes: number;
	/* Whether how many it takes depends on the value. */
	readonly varies: boolean;
}

/* The same numbers `layoutOf` sums, of one part, so that the parts of a payload add up to it. */
export function weightOf(schema: Schema): Weight {
	const node = declared(schema);
	return { bits: node.bits, bytes: node.ceiling, varies: node.fixed === undefined };
}

/* What `nw.signature()` prints of a schema: `data=counted/nil/201/0:`. */
export interface Layout {
	readonly framing: "static" | "counted";
	readonly fixedSize: number | undefined;
	readonly maxSize: number;
	readonly instances: number | undefined;
	/* The most instances a value can carry, and whether a union makes that a different value. */
	readonly most: number;
	readonly forks: boolean;
}

/* Ir.luau `Ir.lower`: the root's flags are a bitfield in front of the payload. */
export function layoutOf(schema: Schema): Layout {
	const root = declared(schema);
	const flags = flagBytes(root.bits);
	const fixedSize = root.fixed === undefined ? undefined : flags + root.fixed;
	return {
		framing: fixedSize === undefined ? "counted" : "static",
		fixedSize,
		maxSize: flags + root.ceiling,
		instances: root.instances,
		most: root.most,
		forks: root.forks,
	};
}

/* Buffer.luau writeVarint: LEB128. */
function varint(value: number): number {
	let bytes = 1;
	for (let rest = Math.floor(value / 128); rest > 0; rest = Math.floor(rest / 128)) bytes += 1;
	return bytes;
}

/*
	The longest batch of one a channel can put on an unreliable remote, which is what Outbound.luau
	holds against the limit: the version byte, the channel's id, the frame, the payload (Batch.luau
	writePacket). The length in the frame is a varint as wide as the payload needs. Where a count cannot
	be known to be large, it is taken to be one byte, so that this is never more than what a game can in
	fact send.
*/
export function packetOf(layout: Layout, id: number): number {
	const length = layout.framing === "counted" ? varint(layout.maxSize) : 0;
	const instances = layout.instances !== undefined ? 0 : layout.forks ? 1 : varint(layout.most);
	return 1 + varint(id) + length + instances + layout.maxSize;
}
