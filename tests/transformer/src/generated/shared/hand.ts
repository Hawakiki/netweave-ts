import nw, { types as t } from "@rbxts/netweave";

/* macro.ts, written by hand with types.*: the code a game would have had without the macros. */

// N1
export const N1 = [t.u8, t.u16, t.u32, t.u53, t.i8];
export const N1b = [t.i16, t.i32, t.i53, t.f32, t.f64];
// N2
export const N2 = [t.u8(0, 9), t.i16(-300, 300), t.f32(-1000, 1000.5), t.u53(0, 9007199254740992)];
// N3
export const N3 = [t.quantized(0, 1, 0.25), t.quantized(-1, 1, 0.007874015748031496)];
// B1
export const B1 = t.boolean;
// S1
export const S1 = t.string;
// S2
export const S2 = t.string(1, 16);
// S3
export const S3 = [t.string(1, 24, { utf8: true }), t.string(1, 8, { charset: "%w_" }), t.string(1, 8, { pattern: "%a%d", utf8: true })];
// F1
export const F1 = [t.buffer, t.buffer(0, 16)];
// V1
export const V1 = [t.vector2, t.vector3, t.cframe, t.color3, t.vector3];
// V2
export const V2 = [t.vector2(t.i16(-1024, 1024)), t.vector3(t.f32), t.cframe(t.i16(-2048, 2048))];
// V3
export const V3 = [t.unitVector3, t.unitVector3(t.quantized(-1, 1, 0.007874015748031496))];
// I1
export const I1 = t.instance;
// I2
export const I2 = [t.instance("Part"), t.instance("BasePart"), t.instance("Sound")];
// I3
export const I3 = t.player;
// L1
export const L1 = [t.literal("v1"), t.literal(42), t.literal(-0.5), t.literal(true), t.literal(false)];
// E1
export const E1 = t.enum({ primary: true, secondary: true });
// E2
export const E2 = [t.enum({ only: true }), t.enum({ a: true, b: true })];
// O1
export const O1 = [t.optional(t.u8), t.struct({ a: t.optional(t.u8), b: t.optional(t.player) })];
// O2
export const O2 = [t.optional(t.u8, 5), t.optional(t.string(0, 8), "none"), t.optional(t.enum({ a: true, b: true }), "b"), t.optional(t.boolean, true)];
// A1
export const A1 = [t.array(t.u16), t.array(t.string)];
// A2
export const A2 = [t.array(t.u8, 3), t.array(t.optional(t.u8), 3), t.array(t.string(0, 8), 0, 4)];
// M1
export const M1 = [t.map(t.string(1, 8), t.u16), t.map(t.instance("Part"), t.boolean), t.set(t.u16), t.set(t.enum({ a: true, b: true }))];
// R1
export const R1 = t.struct({ slot: t.u8(0, 9), mode: t.enum({ primary: true, secondary: true }) });
// U1
export const U1 = t.union({ heal: t.u8(1, 100), idle: t.literal(true) });
// U2
export const U2 = [t.union({ move: t.vector3, say: t.struct({ words: t.string(1, 32), loud: t.boolean }) }), t.union({ only: t.u8 })];
