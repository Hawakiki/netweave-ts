/*
	The schema vocabulary of PLAN-M1 D-5 and `schema<T>()`, as a game writes them: every row of the
	table has a schema here, and the payload of each is `T` itself. tests/types/macros_reject.ts is the
	other half: what `schema<T>()` refuses where it is written.

	A type here is never compiled; rbxts-transformer-netweave does that, and tests/transformer checks it.
	What this checks is the half the editor sees: that the types accept the values a game has, and
	that a type with a schema is not refused.
*/
import nw from "@rbxts/netweave";
import { schema } from "@rbxts/netweave/macros";
import { same } from "./equal_ok";

const Workspace = game.GetService("Workspace");

// The payload is T, so the interface is the payload and goes wherever a payload goes.
export interface Equip {
	slot: nw.u8<0, 9>;
	mode: "primary" | "secondary";
}
export const Equip = schema<Equip>();
same<nw.PayloadOf<typeof Equip>, Equip>(true);
same<typeof Equip, nw.Type<Equip>>(true);

// A plain value goes into a marked type, and a marked value is the number or string it marks.
const equipped: Equip = { slot: 3, mode: "primary" };
const slot: number = equipped.slot;
const next: nw.u8<0, 9> = slot + 1;
const wider: nw.u16 = equipped.slot;
const anyWidth: nw.f64<0, 100> = wider;
export const used = [slot, next, wider, anyWidth];

// The same interface on a handler and on a function, as it arrives: Trusted<Equip>.
function equip(request: Equip) {
	return request.slot;
}
const anyone = nw.policy<unknown>(() => () => nw.allow());
const ownsSlot = nw.policy((_config: { slots?: number }) => (_ctx: nw.Ctx, request: Equip) =>
	request.slot < 4 ? nw.allow() : nw.deny("no such slot"),
);
const net = nw.namespace("macros", {
	equip: nw.command({ data: Equip, rate: 10, authorize: nw.all(anyone, ownsSlot) }),
	mood: nw.event({ data: schema<"calm" | "angry">(), audience: nw.audience.everyone }),
});
net.server.equip.listen((_ctx, value) => {
	same<typeof value, nw.Trusted<Equip>>(true);
	equip(value);
});
net.client.equip.send(equipped);
net.client.equip.send({ slot: 1, mode: "secondary" });

// N1, N2. Every width, bare and ranged.
export interface Numbers {
	u8: nw.u8;
	u8In: nw.u8<10, 20>;
	u16: nw.u16;
	u32: nw.u32<0, 1000>;
	u53: nw.u53;
	i8: nw.i8<-1, 1>;
	i16: nw.i16<-300, 300>;
	i32: nw.i32;
	i53: nw.i53;
	f32: nw.f32<-1000, 1000>;
	f64: nw.f64;
}
export const Numbers = schema<Numbers>();
same<nw.PayloadOf<typeof Numbers>, Numbers>(true);

// N3. A quotient step is the double it comes to.
export const Steps = schema<nw.Quantized<0, 1, 0.25>>();
export const Normal = schema<nw.Quantized<-1, 1, 0.007874015748031496>>();
same<nw.PayloadOf<typeof Normal>, nw.Quantized<-1, 1, 0.007874015748031496>>(true);
const step: nw.Quantized<0, 1, 0.25> = 0.75;

// B1, S1, S2, S3, F1. Booleans, strings with and without bounds and options, buffers.
export interface Texts {
	flag: boolean;
	text: string;
	bounded: nw.Str<1, 16>;
	utf8: nw.Str<1, 24, { utf8: true }>;
	charset: nw.Str<1, 8, { charset: "%w_" }>;
	pattern: nw.Str<1, 8, { pattern: "%a%d"; utf8: true }>;
	blob: buffer;
	blobIn: nw.Buf<0, 16>;
}
export const Texts = schema<Texts>();
const texts: Texts = {
	flag: true,
	text: "",
	bounded: "x",
	utf8: "한글",
	charset: "a_1",
	pattern: "b7",
	blob: buffer.create(0),
	blobIn: buffer.create(1),
};

// V1, V2, V3. Datatypes, bare and with a component.
export interface Spatial {
	flat: Vector2;
	flatIn: nw.Vector2<nw.i16<-1024, 1024>>;
	point: Vector3;
	pointIn: nw.Vector3<nw.i16<-2048, 2048>>;
	bare: nw.Vector3;
	facing: nw.UnitVector3;
	facingIn: nw.UnitVector3<nw.Quantized<-1, 1, 0.007874015748031496>>;
	frame: CFrame;
	frameIn: nw.CFrame<nw.i16<-2048, 2048>>;
	color: Color3;
}
export const Spatial = schema<Spatial>();
same<nw.Vector3, Vector3>(true);
same<nw.Vector2, Vector2>(true);
same<nw.CFrame, CFrame>(true);
const spatial: Spatial = {
	flat: new Vector2(),
	flatIn: new Vector2(1, 2),
	point: new Vector3(),
	pointIn: Vector3.one,
	bare: Vector3.zero,
	facing: new Vector3(0, 1, 0),
	facingIn: new Vector3(1, 0, 0),
	frame: new CFrame(),
	frameIn: CFrame.identity,
	color: new Color3(),
};

// I1, I2, I3. Any instance, a class, a player.
export interface Things {
	any: Instance;
	part: Part;
	sound: Sound;
	who: Player;
}
export const Things = schema<Things>();

// L1, E1, E2. Literals, an enum, an enum of one name.
export interface Names {
	version: "v1";
	answer: 42;
	yes: true;
	mode: "primary" | "secondary";
	only: nw.Enum<"only">;
	two: nw.Enum<"a" | "b">;
}
export const Names = schema<Names>();
const names: Names = { version: "v1", answer: 42, yes: true, mode: "primary", only: "only", two: "b" };

// O1, O2. Absent, and absent as a default.
export interface Absent {
	present?: nw.u8;
	maybe: nw.u8 | undefined;
	fallback: nw.Default<nw.u8, 5>;
	fallbackText: nw.Default<nw.Str<0, 8>, "none">;
	fallbackMode: nw.Default<"a" | "b", "a">;
	fallbackFlag: nw.Default<boolean, true>;
}
export const Absent = schema<Absent>();
const absent: Absent = { maybe: undefined, fallback: 1, fallbackText: "x", fallbackMode: "b", fallbackFlag: false };

// A1, A2, M1. Lists, maps, sets.
export interface Collections {
	loose: nw.u16[];
	readonlyLoose: ReadonlyArray<nw.u8>;
	fixed: nw.List<nw.u8, 3>;
	sparse: nw.List<nw.u8 | undefined, 3>;
	list: nw.List<nw.Str<0, 8>, 0, 4>;
	scores: Map<nw.Str<1, 8>, nw.u16>;
	byMode: ReadonlyMap<"primary" | "secondary", { ammo: nw.u8 }>;
	tags: Set<nw.Str<1, 8>>;
	ids: ReadonlySet<nw.u16>;
	byPart: Map<Part, nw.u8>;
}
export const Collections = schema<Collections>();

// A key of one value is refused (macros_reject.ts M39), and these, each next to it, are keys.
enum Mode {
	Primary = "primary",
	Secondary = "secondary",
}
export interface Keys {
	oneName: Map<nw.Enum<"drill">, nw.u8>;
	twoNames: Set<"drill" | "saw">;
	twoMembers: Map<Mode, nw.u8>;
	either: Set<boolean>;
	anyText: Map<string, nw.u8>;
	ranged: Set<nw.u8<5, 5>>;
}
export const Keys = schema<Keys>();
// A template literal type is many values. The types say nothing of it, here or elsewhere; the build refuses it in its own words.
export const Shaped = schema<Map<`id-${string}`, nw.u8>>();
const collections: Collections = {
	loose: [],
	readonlyLoose: [1],
	fixed: [1, 2, 3],
	sparse: [4, undefined, 6],
	list: ["a"],
	scores: new Map([["red", 3]]),
	byMode: new Map([["primary", { ammo: 1 }]]),
	tags: new Set(["x"]),
	ids: new Set([1]),
	byPart: new Map(),
};
const first: number = collections.fixed[0];
const count: number = collections.loose.size();

// R1. Structs: nested, intersected, generic, from an alias.
interface Inner {
	depth: nw.u8;
}
type Both = { a: nw.u8 } & { b: nw.Str<0, 4> };
interface Box<T> {
	value: T;
	inner: Inner;
	maybe?: Inner;
}
export const Nested = schema<Box<Both>>();
same<nw.PayloadOf<typeof Nested>, Box<Both>>(true);

// U1, U2. Unions of { tag, value }, written out or as nw.Union, and one of one branch.
export type Act =
	| { tag: "idle"; value: true }
	| { tag: "heal"; value: nw.u8<1, 100> }
	| { tag: "trade"; value: { offer: Map<nw.Str<1, 8>, nw.u8>; note?: nw.Str<1, 16> } };
export const Act = schema<Act>();
export type Move = nw.Union<{ idle: true; move: Vector3 }>;
export const Move = schema<Move>();
export const OnlyAct = schema<nw.Union<{ only: nw.u8 }>>();
const act: Act = { tag: "heal", value: 5 };
if (act.tag === "heal") {
	const healed: number = act.value;
}
const move: Move = { tag: "move", value: new Vector3() };

// Top-level forms, as a channel's data.
export const Optional = schema<nw.u8 | undefined>();
same<nw.PayloadOf<typeof Optional>, nw.u8 | undefined>(true);
export const Bool = schema<boolean>();
export const Literal = schema<42>();

// What cannot be a type stays a value beside the others (PLAN-M1 §9).
export const Touch = nw.types.struct({
	any: schema<Instance>(),
	part: nw.types.instance("Part", { descendantOf: Workspace }),
	who: schema<Player>(),
});
same<nw.PayloadOf<typeof Touch>, { any: Instance; part: Part; who: Player }>(true);

// Schemable is unknown for a type with a schema, so it constrains nothing.
same<nw.Schemable<Equip>, unknown>(true);

export const values = [step, texts, spatial, names, absent, first, count, move];
