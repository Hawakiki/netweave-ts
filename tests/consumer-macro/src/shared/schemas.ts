import nw, { types as t } from "@rbxts/netweave";
import { schema } from "@rbxts/netweave/macros";

/*
	tests/consumer/src/shared/schemas.ts with every schema written as a type (PLAN-M1 T5). The game, its
	assertions and the other modules are that consumer's own; tools/consumer.mjs builds them with these.
	The protocol signature has to be tests/consumer/hand.luau's, byte for byte.
*/

const Workspace = game.GetService("Workspace");

/* Every type in the vocabulary that lives in one value, in every form it can be declared in. */
export interface Everything {
	u8: nw.u8;
	u8In: nw.u8<10, 20>;
	u16: nw.u16;
	u32: nw.u32;
	u53: nw.u53;
	i8: nw.i8;
	i16: nw.i16<-300, 300>;
	i32: nw.i32;
	i53: nw.i53;
	f32: nw.f32<-1000, 1000>;
	f64: nw.f64;
	steps: nw.Quantized<0, 1, 0.25>;
	flag: boolean;
	text: string;
	bounded: nw.Str<1, 16>;
	utf8: nw.Str<1, 24, { utf8: true }>;
	charset: nw.Str<1, 8, { charset: "%w_" }>;
	pattern: nw.Str<1, 8, { pattern: "%a%d" }>;
	blob: buffer;
	blobIn: nw.Buf<0, 16>;
	flat: Vector2;
	flatIn: nw.Vector2<nw.i16<-1024, 1024>>;
	point: Vector3;
	pointIn: nw.Vector3<nw.i16<-2048, 2048>>;
	facing: nw.UnitVector3;
	/* 2 / 254, written as the double it comes to. */
	facingIn: nw.UnitVector3<nw.Quantized<-1, 1, 0.007874015748031496>>;
	frame: CFrame;
	frameIn: nw.CFrame<nw.i16<-2048, 2048>>;
	color: Color3;
	mode: "primary" | "secondary";
	version: "v1";
	answer: 42;
	yes: true;
	present?: nw.u8;
	absent?: nw.u8;
	fallback: nw.Default<nw.u8, 5>;
	fallbackSent: nw.Default<nw.Str<0, 8>, "none">;
	fixed: nw.List<nw.u8, 3>;
	sparse: nw.List<nw.u8 | undefined, 3>;
	list: nw.List<nw.Str<0, 8>, 0, 4>;
	loose: nw.u16[];
	scores: Map<nw.Str<1, 8>, nw.u16>;
	byMode: Map<"primary" | "secondary", { ammo: nw.u8 }>;
	tags: Set<nw.Str<1, 8>>;
	ids: Set<nw.u16>;
	nested: {
		inner: { depth: nw.u8 };
		maybe?: { depth: nw.u8 };
	};
	act: nw.Union<{
		idle: true;
		move: Vector3;
		say: { words: nw.Str<1, 32>; loud: boolean };
	}>;
	onlyAct: nw.Union<{ only: nw.u8 }>;
	onlyMode: nw.Enum<"only">;
}
export const Everything = schema<Everything>();

export type Act = nw.Union<{
	idle: true;
	heal: nw.u8<1, 100>;
	trade: { offer: Map<nw.Str<1, 8>, nw.u8>; note?: nw.Str<1, 16> };
}>;
export const Act = schema<Act>();

export interface Equip {
	slot: nw.u8<0, 9>;
	mode: "primary" | "secondary";
}
export const Equip = schema<Equip>();

/*
	What crosses beside the bytes: any instance, one of a class and inside a container, and a player. The
	container is a value, so that field is types.instance, and the struct around it is types.struct
	(PLAN-M1 §9); tools/consumer.mjs allows types.* here and nowhere else.
*/
export const Touch = t.struct({
	any: schema<Instance>(),
	part: t.instance("Part", { descendantOf: Workspace }),
	who: schema<Player>(),
});
export type Touch = t.PayloadOf<typeof Touch>;

export interface Profile {
	hp: nw.u8;
	gold: nw.u32;
	bag: Map<nw.Str<1, 8>, nw.u16>;
	perks: Set<nw.Str<1, 8>>;
	slots: nw.List<nw.u8, 2>;
	title?: nw.Str<1, 16>;
}
export const Profile = schema<Profile>();

/* One schema of every kind, so that `kind` can be read off it and compared with what is declared. */
export const kinds = new Map<string, [schema: nw.Type<any>, kind: nw.Kind]>([
	["boolean", [schema<boolean>(), "boolean"]],
	["u8", [schema<nw.u8>(), "number"]],
	["quantized", [schema<nw.Quantized<0, 1, 0.5>>(), "number"]],
	["string", [schema<string>(), "string"]],
	["buffer", [schema<buffer>(), "buffer"]],
	["vector2", [schema<Vector2>(), "vector2"]],
	["vector3", [schema<Vector3>(), "vector3"]],
	["unitVector3", [schema<nw.UnitVector3>(), "vector3"]],
	["cframe", [schema<CFrame>(), "cframe"]],
	["color3", [schema<Color3>(), "color3"]],
	["instance", [schema<Instance>(), "instance"]],
	["player", [schema<Player>(), "instance"]],
	["enum", [schema<nw.Enum<"a">>(), "enum"]],
	["literal", [schema<1>(), "literal"]],
	["optional", [schema<nw.u8 | undefined>(), "optional"]],
	["array", [schema<nw.List<nw.u8, 1>>(), "array"]],
	["map", [schema<Map<nw.u8, nw.u8>>(), "map"]],
	["set", [schema<Set<nw.u8>>(), "map"]],
	["struct", [schema<{ a: nw.u8 }>(), "struct"]],
	["union", [schema<nw.Union<{ a: nw.u8 }>>(), "union"]],
]);
