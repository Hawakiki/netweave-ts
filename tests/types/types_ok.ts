/*
	Every schema the original's tests/types_ok.luau writes, with the payload it has to have. The negative
	controls are in types_reject.ts.

	Not carried over, with the reason:

	  - `t.MapPayload`, `t.OptionalPayload`, `t.ArrayPayload`, `t.StructPayload`, `t.EnumPayload`,
	    `t.UnionPayload`: not public here. TypeScript infers what Luau needs those type functions for, so
	    the values they annotate are annotated with `t.PayloadOf` instead.
	  - `t.Descriptor` and `t.Encoding`: a schema is opaque here, so there is no record to compare.
	  - Using the union alias as a parameter before annotating a literal with it: a Luau solver order.
	    The order is the other way round below and checks the same.

	Where the payload is narrower than the original's, the line says so.
*/
import nw, { types as t } from "@rbxts/netweave";
import { carries, same } from "./equal_ok";

type Type<T> = t.Type<T>;

// Scalars, bare and constrained ----------------------------------------------------------------

export const u8: Type<number> = t.u8;
export const u8Ranged: Type<number> = t.u8(0, 10);
export const i16: Type<number> = t.i16(-500, 500);
export const f32: Type<number> = t.f32(-90, 90);
export const bool: Type<boolean> = t.boolean;
export const str: Type<string> = t.string;
export const strBounded: Type<string> = t.string(0, 64);
export const buf: Type<buffer> = t.buffer(0, 900);

carries<number>()(t.u8, true);
carries<number>()(t.u16, true);
carries<number>()(t.u32, true);
carries<number>()(t.u53, true);
carries<number>()(t.i8, true);
carries<number>()(t.i16, true);
carries<number>()(t.i32, true);
carries<number>()(t.i53, true);
carries<number>()(t.f32, true);
carries<number>()(t.f64, true);
carries<number>()(t.u8(0, 10), true);
carries<number>()(t.f32(-90, 90), true);
carries<boolean>()(t.boolean, true);
carries<string>()(t.string, true);
carries<string>()(t.string(0, 64), true);
carries<buffer>()(t.buffer, true);
carries<buffer>()(t.buffer(0, 900), true);

// Roblox datatypes -----------------------------------------------------------------------------

export const vec2: Type<Vector2> = t.vector2;
export const vec3: Type<Vector3> = t.vector3;
export const unit: Type<Vector3> = t.unitVector3;
export const cf: Type<CFrame> = t.cframe;
export const colour: Type<Color3> = t.color3;
export const inst: Type<Instance> = t.instance;
// Narrower than the original, whose payload stays `Instance`.
export const sound: Type<Sound> = t.instance("Sound");

carries<Vector2>()(t.vector2, true);
carries<Vector3>()(t.vector3, true);
carries<Vector3>()(t.unitVector3, true);
carries<CFrame>()(t.cframe, true);
carries<Color3>()(t.color3, true);
carries<Instance>()(t.instance, true);
carries<Sound>()(t.instance("Sound"), true);

// Composites -----------------------------------------------------------------------------------

export const list: Type<number[]> = t.array(t.u8);
export const exact: Type<number[]> = t.array(t.u8, 100);
export const bounded: Type<string[]> = t.array(t.string, 0, 8);
export const optional: Type<number | undefined> = t.optional(t.u16);
export const map: Type<Map<string, number>> = t.map(t.string, t.u8);

carries<number[]>()(t.array(t.u8), true);
carries<number[]>()(t.array(t.u8, 100), true);
carries<string[]>()(t.array(t.string, 0, 8), true);
carries<number | undefined>()(t.optional(t.u16), true);
carries<(number | undefined)[]>()(t.array(t.optional(t.u8), 4), true);
carries<Map<string, number>>()(t.map(t.string, t.u8), true);

const weapon = t.enum({ primary: true, secondary: true, melee: true });
type Weapon = "primary" | "secondary" | "melee";
carries<Weapon>()(weapon, true);

// Structs, including the shapes the original's DESIGN-API uses ---------------------------------

const entity = t.struct({ id: t.u8, x: t.u8, y: t.u8, z: t.u8, orientation: t.u8, animation: t.u8 });
interface Entity {
	id: number;
	x: number;
	y: number;
	z: number;
	orientation: number;
	animation: number;
}
carries<Entity>()(entity, true);

// The canonical replicated-state schema, and a struct inside every composite.
export const entities: Type<Map<number, Entity>> = t.map(t.u16, entity);
export const byName: Type<Map<string, Entity>> = t.map(t.string(1, 32), entity);
export const byWeapon: Type<Map<Weapon, number>> = t.map(weapon, t.u8);
export const maybeEntity: Type<Entity | undefined> = t.optional(entity);
export const maybeWeapon: Type<Weapon | undefined> = t.optional(weapon);
export const entityList: Type<Entity[]> = t.array(entity);
export const entityFixed: Type<Entity[]> = t.array(entity, 100);

carries<Map<number, Entity>>()(t.map(t.u16, entity), true);
carries<Map<string, Entity>>()(t.map(t.string(1, 32), entity), true);
carries<Map<Weapon, number>>()(t.map(weapon, t.u8), true);
carries<Entity | undefined>()(t.optional(entity), true);
carries<Weapon | undefined>()(t.optional(weapon), true);
carries<Entity[]>()(t.array(entity), true);
carries<Entity[]>()(t.array(entity, 100), true);

const mapPayload: t.PayloadOf<typeof entities> = new Map<number, Entity>([
	[1, { id: 1, x: 0, y: 0, z: 0, orientation: 0, animation: 0 }],
]);
const optionalPayload: t.PayloadOf<typeof maybeEntity> = undefined;
print(mapPayload, optionalPayload);

// Literals, sets and defaults. A number literal keeps its singleton, where Luau widens it.
export const version: Type<"v3"> = t.literal("v3");
export const ready: Type<true> = t.literal(true);
export const seven: Type<7> = t.literal(7);
export const unlocked: Type<Set<string>> = t.set(t.string(1, 32));
export const byId: Type<Set<number>> = t.set(t.u16);
// How many entries a map or a set holds: one number is exactly that many, two are a least and a most. The payload is the same.
export const loadout: Type<Map<Weapon, number>> = t.map(weapon, t.u8, 2);
export const nearby: Type<Map<number, Entity>> = t.map(t.u16, entity, 0, 32);
export const equipped: Type<Set<number>> = t.set(t.u16, 0, 8);
export const pair: Type<Set<number>> = t.set(t.u16, 2);
export const speed: Type<number> = t.optional(t.u8, 16);
const teamSchema = t.enum({ red: true, blue: true });
export const team: Type<"red" | "blue"> = t.optional(teamSchema, "red");
export const nick: Type<string> = t.optional(t.string(0, 16), "anon");
export const muted: Type<boolean> = t.optional(t.boolean, false);

carries<"v3">()(t.literal("v3"), true);
carries<true>()(t.literal(true), true);
carries<7>()(t.literal(7), true);
carries<Set<string>>()(t.set(t.string(1, 32)), true);
carries<Set<number>>()(t.set(t.u16), true);
carries<number>()(t.optional(t.u8, 16), true);
carries<"red" | "blue">()(t.optional(teamSchema, "red"), true);
carries<string>()(t.optional(t.string(0, 16), "anon"), true);
carries<boolean>()(t.optional(t.boolean, false), true);

const defaulted: t.PayloadOf<typeof speed> = 3;
const weapons = t.array(weapon);
const arrayPayload: t.PayloadOf<typeof weapons> = ["primary", "melee"];
print(defaulted, arrayPayload);

// Nesting: a struct inside an array inside a struct.
const snapshot = t.struct({ tick: t.u32, entities: t.array(entity, 100) });
export const snapshotType: Type<{ tick: number; entities: Entity[] }> = snapshot;
carries<{ tick: number; entities: Entity[] }>()(snapshot, true);

// An optional field may be left out, which is what `?` says and `| undefined` does not.
const flags = t.struct({
	f1: t.boolean,
	f2: t.boolean,
	weapon,
	team: teamSchema,
	targetId: t.optional(t.u16),
	combo: t.optional(t.u8),
});
carries<{
	f1: boolean;
	f2: boolean;
	weapon: Weapon;
	team: "red" | "blue";
	targetId?: number;
	combo?: number;
}>()(flags, true);
export const flagsValue: t.PayloadOf<typeof flags> = { f1: true, f2: false, weapon: "melee", team: "red" };

const shot = t.struct({ origin: t.vector3, direction: t.unitVector3, seq: t.u16 });
export const shotType: Type<{ origin: Vector3; direction: Vector3; seq: number }> = shot;
carries<{ origin: Vector3; direction: Vector3; seq: number }>()(shot, true);

// PayloadOf, the way its docstring prescribes --------------------------------------------------

const Shot = t.struct({ origin: t.vector3, seq: t.u16 });
type Shot = t.PayloadOf<typeof Shot>;
same<Shot, { origin: Vector3; seq: number }>(true);
export const shotValue: Shot = { origin: new Vector3(1, 2, 3), seq: 4 };

function handle(payload: Shot): number {
	return payload.seq;
}
export const seq: number = handle({ origin: Vector3.zero, seq: 9 });

// `t.quantized` carries a plain number.
const Aim = t.struct({ normal: t.quantized(-1, 1, 2 / 254), yaw: t.quantized(-180, 180, 0.25) });
carries<number>()(t.quantized(-1, 1, 2 / 254), true);
carries<{ normal: number; yaw: number }>()(Aim, true);
const aim: t.PayloadOf<typeof Aim> = { normal: -0.5, yaw: 90 };
function heading(payload: { normal: number; yaw: number }): number {
	return payload.yaw;
}
export const headingValue: number = heading(aim);

// `t.string`'s options, and the callable that carries the parameter.
const options: t.TextOptions = { utf8: true, pattern: "[%w_]+" };
export const named: t.Type<string> = t.string(1, 20, options);
const setOptions: t.TextOptions = { charset: "%w_" };
export const word: t.Type<string> = t.string(1, 65535, setOptions);
const text: t.Text = t.string;
export const plain: t.Type<string> = text(0, 8);

// `t.union` narrows ----------------------------------------------------------------------------

const Action = t.union({ move: t.struct({ x: t.u8, y: t.u8 }), wait: t.u8 });
type Action = t.PayloadOf<typeof Action>;
same<Action, { tag: "move"; value: { x: number; y: number } } | { tag: "wait"; value: number }>(true);

// Built as a local, before any function has taken the alias.
export const wait: Action = { tag: "wait", value: 3 };
export const move: Action = { tag: "move", value: { x: 4, y: 5 } };

function cost(action: Action): number {
	if (action.tag === "move") {
		same<typeof action.value, { x: number; y: number }>(true);
		return action.value.x + action.value.y;
	}
	same<typeof action.value, number>(true);
	return action.value;
}
export const waitCost: number = cost({ tag: "wait", value: 3 });
export const moveCost: number = cost({ tag: "move", value: { x: 1, y: 2 } });

// Components, and the callable types that carry them -------------------------------------------

const componented: t.Componented<Vector3> = t.vector3;
export const narrowVector: t.Type<Vector3> = componented(t.i16(-2048, 2048));
export const flatVector: t.Type<Vector2> = t.vector2(t.i16(-1024, 1024));
export const direction: t.Type<Vector3> = t.unitVector3(t.quantized(-1, 1, 2 / 254));
const posed: t.Componented<CFrame> = t.cframe;
export const pose: t.Type<CFrame> = posed(t.i16(-2048, 2048));

// The accepted twin of every types_reject case 18 to 24.
carries<number>()(t.u8(0, 5), true);
carries<buffer>()(t.buffer(0, 8), true);
carries<string>()(t.string(0, 5, { utf8: true }), true);
carries<Vector3>()(t.vector3(t.i16(-2048, 2048)), true);
carries<CFrame>()(t.cframe(t.f32), true);
carries<Sound>()(t.instance("Sound"), true);
carries<BasePart>()(t.instance("BasePart", { descendantOf: game.Workspace }), true);

// A payload projected through a callable schema.
same<t.PayloadOf<typeof t.u8>, number>(true);
same<t.PayloadOf<typeof t.string>, string>(true);
same<t.PayloadOf<typeof t.vector3>, Vector3>(true);
same<t.PayloadOf<typeof t.instance>, Instance>(true);
const bareFields = t.struct({ n: t.u8, s: t.string });
export const insideStruct: t.PayloadOf<typeof bareFields> = { n: 1, s: "x" };

// `t.player` is a `Player`.
export const player: t.Type<Player> = t.player;
carries<Player>()(t.player, true);
function userIdOf(payload: t.PayloadOf<typeof t.player>): number {
	return payload.UserId;
}
export const userId: (player: Player) => number = userIdOf;

const where: t.InstanceOptions = { descendantOf: game.Workspace };
export const contained: t.Type<BasePart> = t.instance("BasePart", where);

// The rest of the names, under both spellings --------------------------------------------------

export const ranged: t.Ranged<number> = t.u8;
export const classed: t.Classed = t.instance;
export const kind: t.Kind = "vector3";
export const schemaKind: nw.Kind = t.u8.kind;
export const vocabulary: nw.Types = t;
same<t.Type<number>, nw.Type<number>>(true);
same<t.PayloadOf<typeof Shot>, nw.PayloadOf<typeof Shot>>(true);
same<t.Kind, nw.Kind>(true);
same<t.Ranged<number>, nw.Ranged<number>>(true);
same<t.Text, nw.Text>(true);
same<t.TextOptions, nw.TextOptions>(true);
same<t.Componented<CFrame>, nw.Componented<CFrame>>(true);
same<t.Classed, nw.Classed>(true);
same<t.InstanceOptions, nw.InstanceOptions>(true);

const payloads = t.struct({ hp: t.u8, name: t.string });
export const structPayload: t.PayloadOf<typeof payloads> = { hp: 1, name: "x" };
export const enumPayload: t.PayloadOf<typeof teamSchema> = "red";

const UnionShape = t.union({ move: t.struct({ x: t.u8 }), wait: t.u8 });
type UnionShape = t.PayloadOf<typeof UnionShape>;
function takeUnion(action: UnionShape): number {
	if (action.tag === "move") return action.value.x;
	return action.value;
}
export const took: number = takeUnion({ tag: "wait", value: 3 });
export const unionPayload: UnionShape = { tag: "move", value: { x: 1 } };

// The payload shapes are roblox-ts collections, so they are built and read as ones --------------

const holes = t.array(t.optional(t.u8), 4);
const holesValue: t.PayloadOf<typeof holes> = [1, undefined, 3, undefined];
print(holesValue.size(), holesValue[1]);

const members: t.PayloadOf<typeof unlocked> = new Set<string>(["a"]);
members.add("b");
for (const [id, one] of mapPayload) print(id, one.x, members.has("a"));

// Names that are reserved in Luau, and one that is not an identifier at all.
const reserved = t.struct({ end: t.u8, nil: t.u8, local: t.boolean, "with-dash": t.u8 });
const reservedValue: t.PayloadOf<typeof reserved> = { end: 1, nil: 2, local: true, "with-dash": 3 };
same<typeof reservedValue, { end: number; nil: number; local: boolean; "with-dash": number }>(true);
print(reservedValue.end, reservedValue["with-dash"]);

// Map keys: everything the constraint lets through.
carries<Map<Player, number>>()(t.map(t.player, t.u8), true);
carries<Map<boolean, number>>()(t.map(t.boolean, t.u8), true);
carries<Set<Weapon>>()(t.set(weapon), true);
