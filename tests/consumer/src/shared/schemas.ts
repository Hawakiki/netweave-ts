import nw, { types as t } from "@rbxts/netweave";

const Workspace = game.GetService("Workspace");

/* Every type in the vocabulary that lives in one value, in every form it can be declared in. */
export const Everything = t.struct({
	u8: t.u8,
	u8In: t.u8(10, 20),
	u16: t.u16,
	u32: t.u32,
	u53: t.u53,
	i8: t.i8,
	i16: t.i16(-300, 300),
	i32: t.i32,
	i53: t.i53,
	f32: t.f32(-1000, 1000),
	f64: t.f64,
	steps: t.quantized(0, 1, 0.25),
	flag: t.boolean,
	text: t.string,
	bounded: t.string(1, 16),
	utf8: t.string(1, 24, { utf8: true }),
	charset: t.string(1, 8, { charset: "%w_" }),
	pattern: t.string(1, 8, { pattern: "%a%d" }),
	blob: t.buffer,
	blobIn: t.buffer(0, 16),
	flat: t.vector2,
	flatIn: t.vector2(t.i16(-1024, 1024)),
	point: t.vector3,
	pointIn: t.vector3(t.i16(-2048, 2048)),
	facing: t.unitVector3,
	facingIn: t.unitVector3(t.quantized(-1, 1, 2 / 254)),
	frame: t.cframe,
	frameIn: t.cframe(t.i16(-2048, 2048)),
	color: t.color3,
	mode: t.enum({ primary: true, secondary: true }),
	version: t.literal("v1"),
	answer: t.literal(42),
	yes: t.literal(true),
	present: t.optional(t.u8),
	absent: t.optional(t.u8),
	fallback: t.optional(t.u8, 5),
	fallbackSent: t.optional(t.string(0, 8), "none"),
	fixed: t.array(t.u8, 3),
	sparse: t.array(t.optional(t.u8), 3),
	list: t.array(t.string(0, 8), 0, 4),
	loose: t.array(t.u16),
	scores: t.map(t.string(1, 8), t.u16),
	byMode: t.map(t.enum({ primary: true, secondary: true }), t.struct({ ammo: t.u8 })),
	tags: t.set(t.string(1, 8)),
	ids: t.set(t.u16),
	nested: t.struct({
		inner: t.struct({ depth: t.u8 }),
		maybe: t.optional(t.struct({ depth: t.u8 })),
	}),
	act: t.union({
		idle: t.literal(true),
		move: t.vector3,
		say: t.struct({ words: t.string(1, 32), loud: t.boolean }),
	}),
	onlyAct: t.union({ only: t.u8 }),
	onlyMode: t.enum({ only: true }),
});
export type Everything = t.PayloadOf<typeof Everything>;

export const Act = t.union({
	idle: t.literal(true),
	heal: t.u8(1, 100),
	trade: t.struct({ offer: t.map(t.string(1, 8), t.u8), note: t.optional(t.string(1, 16)) }),
});
export type Act = t.PayloadOf<typeof Act>;

export const Equip = t.struct({ slot: t.u8(0, 9), mode: t.enum({ primary: true, secondary: true }) });
export type Equip = t.PayloadOf<typeof Equip>;

/* What crosses beside the bytes: any instance, one of a class and inside a container, and a player. */
export const Touch = t.struct({
	any: t.instance,
	part: t.instance("Part", { descendantOf: Workspace }),
	who: t.player,
});
export type Touch = t.PayloadOf<typeof Touch>;

export const Profile = t.struct({
	hp: t.u8,
	gold: t.u32,
	bag: t.map(t.string(1, 8), t.u16),
	perks: t.set(t.string(1, 8)),
	slots: t.array(t.u8, 2),
	title: t.optional(t.string(1, 16)),
});
export type Profile = t.PayloadOf<typeof Profile>;

/* One schema of every kind, so that `kind` can be read off it and compared with what is declared. */
export const kinds = new Map<string, [schema: nw.Type<any>, kind: nw.Kind]>([
	["boolean", [t.boolean, "boolean"]],
	["u8", [t.u8, "number"]],
	["quantized", [t.quantized(0, 1, 0.5), "number"]],
	["string", [t.string, "string"]],
	["buffer", [t.buffer, "buffer"]],
	["vector2", [t.vector2, "vector2"]],
	["vector3", [t.vector3, "vector3"]],
	["unitVector3", [t.unitVector3, "vector3"]],
	["cframe", [t.cframe, "cframe"]],
	["color3", [t.color3, "color3"]],
	["instance", [t.instance, "instance"]],
	["player", [t.player, "instance"]],
	["enum", [t.enum({ a: true }), "enum"]],
	["literal", [t.literal(1), "literal"]],
	["optional", [t.optional(t.u8), "optional"]],
	["array", [t.array(t.u8, 1), "array"]],
	["map", [t.map(t.u8, t.u8), "map"]],
	["set", [t.set(t.u8), "map"]],
	["struct", [t.struct({ a: t.u8 }), "struct"]],
	["union", [t.union({ a: t.u8 }), "union"]],
]);
