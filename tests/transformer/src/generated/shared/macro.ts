import nw, { types as t } from "@rbxts/netweave";
import { schema } from "@rbxts/netweave/macros";

/*
	One schema per row of PLAN-M1 D-5, written as a type. hand.ts writes each again with types.*, line for
	line, and the check compares the Luau of the two files after their imports.
*/

interface Equip {
	slot: nw.u8<0, 9>;
	mode: "primary" | "secondary";
}

// N1
export const N1 = [schema<nw.u8>(), schema<nw.u16>(), schema<nw.u32>(), schema<nw.u53>(), schema<nw.i8>()];
export const N1b = [schema<nw.i16>(), schema<nw.i32>(), schema<nw.i53>(), schema<nw.f32>(), schema<nw.f64>()];
// N2
export const N2 = [schema<nw.u8<0, 9>>(), schema<nw.i16<-300, 300>>(), schema<nw.f32<-1000, 1000.5>>(), schema<nw.u53<0, 9007199254740992>>()];
// N3
export const N3 = [schema<nw.Quantized<0, 1, 0.25>>(), schema<nw.Quantized<-1, 1, 0.007874015748031496>>()];
// B1
export const B1 = schema<boolean>();
// S1
export const S1 = schema<string>();
// S2
export const S2 = schema<nw.Str<1, 16>>();
// S3
export const S3 = [schema<nw.Str<1, 24, { utf8: true }>>(), schema<nw.Str<1, 8, { charset: "%w_" }>>(), schema<nw.Str<1, 8, { pattern: "%a%d"; utf8: true }>>()];
// F1
export const F1 = [schema<buffer>(), schema<nw.Buf<0, 16>>()];
// V1
export const V1 = [schema<Vector2>(), schema<Vector3>(), schema<CFrame>(), schema<Color3>(), schema<nw.Vector3>()];
// V2
export const V2 = [schema<nw.Vector2<nw.i16<-1024, 1024>>>(), schema<nw.Vector3<nw.f32>>(), schema<nw.CFrame<nw.i16<-2048, 2048>>>()];
// V3
export const V3 = [schema<nw.UnitVector3>(), schema<nw.UnitVector3<nw.Quantized<-1, 1, 0.007874015748031496>>>()];
// I1
export const I1 = schema<Instance>();
// I2
export const I2 = [schema<Part>(), schema<BasePart>(), schema<Sound>()];
// I3
export const I3 = schema<Player>();
// L1
export const L1 = [schema<"v1">(), schema<42>(), schema<-0.5>(), schema<true>(), schema<false>()];
// E1
export const E1 = schema<"secondary" | "primary">();
// E2
export const E2 = [schema<nw.Enum<"only">>(), schema<nw.Enum<"b" | "a">>()];
// O1
export const O1 = [schema<nw.u8 | undefined>(), schema<{ a?: nw.u8; b: Player | undefined }>()];
// O2
export const O2 = [schema<nw.Default<nw.u8, 5>>(), schema<nw.Default<nw.Str<0, 8>, "none">>(), schema<nw.Default<"a" | "b", "b">>(), schema<nw.Default<boolean, true>>()];
// A1
export const A1 = [schema<nw.u16[]>(), schema<ReadonlyArray<string>>()];
// A2
export const A2 = [schema<nw.List<nw.u8, 3>>(), schema<nw.List<nw.u8 | undefined, 3>>(), schema<nw.List<nw.Str<0, 8>, 0, 4>>()];
// M1
export const M1 = [schema<Map<nw.Str<1, 8>, nw.u16>>(), schema<ReadonlyMap<Part, boolean>>(), schema<Set<nw.u16>>(), schema<ReadonlySet<"a" | "b">>()];
// R1
export const R1 = schema<Equip>();
// U1
export const U1 = schema<{ tag: "idle"; value: true } | { tag: "heal"; value: nw.u8<1, 100> }>();
// U2
export const U2 = [schema<nw.Union<{ move: Vector3; say: { words: nw.Str<1, 32>; loud: boolean } }>>(), schema<nw.Union<{ only: nw.u8 }>>()];
