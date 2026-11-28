// (a) tests/types_ok.luau 를 옮긴 것: 모든 줄이 타입 체크를 통과해야 한다.
import nw, { types as t } from "@rbxts/netweave";

type P<D extends nw.Type<any>> = nw.PayloadOf<D>;
type Equal<A, B> = (<X>() => X extends A ? 1 : 2) extends <X>() => X extends B ? 1 : 2 ? true : false;
function same<A, B>(_: Equal<A, B>) {}

// 1-4 스칼라
export const u8: nw.Type<number> = t.u8;
export const u8r: nw.Type<number> = t.u8(0, 10);
export const str: nw.Type<string> = t.string;
export const strB: nw.Type<string> = t.string(0, 64);
export const buf: nw.Type<buffer> = t.buffer(0, 900);
export const q: nw.Type<number> = t.quantized(-1, 1, 2 / 254);
// 5 데이터타입
export const v3: nw.Type<Vector3> = t.vector3(t.i16(-2048, 2048));
export const cf: nw.Type<CFrame> = t.cframe(t.f32);
export const inst: nw.Type<Instance> = t.instance;
// 원본보다 좁다: Type<Instance> 가 아니라 Type<Sound>
export const sound: nw.Type<Sound> = t.instance("Sound");
export const base: nw.Type<BasePart> = t.instance("BasePart", { descendantOf: game.GetService("Workspace") });
export const player: nw.Type<Player> = t.player;
// 6-9 복합
export const arr: nw.Type<number[]> = t.array(t.u8);
export const exact: nw.Type<number[]> = t.array(t.u8, 100);
export const bounded: nw.Type<string[]> = t.array(t.string, 0, 8);
export const opt: nw.Type<number | undefined> = t.optional(t.u16);
export const map: nw.Type<Map<string, number>> = t.map(t.string, t.u8);
export const holes: nw.Type<(number | undefined)[]> = t.array(t.optional(t.u8), 4);
export const weapon = t.enum({ primary: true, secondary: true, melee: true });
same<P<typeof weapon>, "primary" | "secondary" | "melee">(true);

export const entity = t.struct({ id: t.u8, x: t.u8, y: t.u8, z: t.u8, orientation: t.u8, animation: t.u8 });
type Entity = { id: number; x: number; y: number; z: number; orientation: number; animation: number };
same<P<typeof entity>, Entity>(true);
export const entities: nw.Type<Map<number, Entity>> = t.map(t.u16, entity);
export const byWeapon: nw.Type<Map<"primary" | "secondary" | "melee", number>> = t.map(weapon, t.u8);
export const byPlayer: nw.Type<Map<Player, number>> = t.map(t.player, t.u8);
export const maybeEntity: nw.Type<Entity | undefined> = t.optional(entity);
export const list: nw.Type<Entity[]> = t.array(entity, 100);

// 10 리터럴/세트/기본값
const version = t.literal("v3");
same<P<typeof version>, "v3">(true);
const seven = t.literal(7);
same<P<typeof seven>, 7>(true); // 원본은 number 로 넓어진다
export const unlocked: nw.Type<Set<string>> = t.set(t.string(1, 32));
export const speed: nw.Type<number> = t.optional(t.u8, 16);
export const team: nw.Type<"red" | "blue"> = t.optional(t.enum({ red: true, blue: true }), "red");
export const muted: nw.Type<boolean> = t.optional(t.boolean, false);

// 11 중첩
const snapshot = t.struct({ tick: t.u32, entities: t.array(entity, 100) });
same<P<typeof snapshot>, { tick: number; entities: Entity[] }>(true);
const flags = t.struct({ f1: t.boolean, weapon, team: t.enum({ red: true, blue: true }), targetId: t.optional(t.u16), combo: t.optional(t.u8) });
same<P<typeof flags>, { f1: boolean; weapon: "primary" | "secondary" | "melee"; team: "red" | "blue"; targetId?: number; combo?: number }>(true);
// 옵셔널 필드는 생략 가능
export const flagsValue: P<typeof flags> = { f1: true, weapon: "melee", team: "red" };

// 12 유니언과 좁히기
const Action = t.union({ move: t.struct({ x: t.u8, y: t.u8 }), wait: t.u8 });
type Action = P<typeof Action>;
same<Action, { tag: "move"; value: { x: number; y: number } } | { tag: "wait"; value: number }>(true);
export function cost(action: Action): number {
	if (action.tag === "move") return action.value.x + action.value.y;
	return action.value;
}
cost({ tag: "wait", value: 3 });
// 원본은 별칭을 파라미터로 먼저 쓰지 않으면 실패한다. TS 는 순서와 무관.
export const move: Action = { tag: "move", value: { x: 1, y: 2 } };

// 13 Kind/options 이름
export const textOptions: nw.TextOptions = { utf8: true, charset: "%w_" };
export const named: nw.Type<string> = t.string(1, 20, textOptions);
export const ranged: nw.Ranged<number> = t.u16;
export const kind: nw.Kind = "vector3";
// Luau 예약어 필드명
const reserved = t.struct({ end: t.u8, nil: t.u8, local: t.boolean, "with-dash": t.u8 });
export const reservedValue: P<typeof reserved> = { end: 1, nil: 2, local: true, "with-dash": 3 };
print(reservedValue.end);

// 14 맵/세트/배열의 런타임 모양
const m: P<typeof entities> = new Map<number, Entity>();
m.set(5, { id: 1, x: 0, y: 0, z: 0, orientation: 0, animation: 0 });
const s: P<typeof unlocked> = new Set<string>(["a"]);
s.add("b");
for (const [id, e] of m) print(id, e.x);
const holesValue: P<typeof holes> = [1, undefined, 3, undefined];
print(holesValue.size(), holesValue[1]);
