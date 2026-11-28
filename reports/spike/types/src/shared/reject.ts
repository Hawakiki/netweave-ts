// (c) tests/{types,api,config}_reject.luau 69건. 번호는 원본 파일의 사례 번호.
import nw, { types as t } from "@rbxts/netweave";
const allow = nw.policy(() => () => nw.allow());
const ShotSchema = t.struct({ origin: t.vector3, seq: t.u16 });
const StateSchema = t.struct({ entityId: t.u16 });
const entity = t.struct({ id: t.u8, name: t.string });
const weapon = t.enum({ primary: true, secondary: true });
const action = t.union({ move: t.struct({ x: t.u8 }), wait: t.u8 });

// ===== types_reject (24) =====
// @ts-expect-error T1
export const t1: nw.Type<{ id: string; name: string }> = entity;
// @ts-expect-error T2
export const t2: nw.Type<{ id: number }> = entity;
// @ts-expect-error T3
export const t3: nw.Type<{ id: number; name: string; health: number }> = entity;
// @ts-expect-error T4
export const t4: nw.Type<string[]> = t.array(t.u8);
// @ts-expect-error T5
export const t5: nw.Type<number> = t.optional(t.u16);
// @ts-expect-error T6
export const t6: nw.Type<"primary" | "grenade"> = weapon;
// @ts-expect-error T7
export const t7: nw.Type<{ entities: { id: string; name: string }[] }> = t.struct({ entities: t.array(entity, 4) });
// @ts-expect-error T8
export const t8 = t.struct({ id: 5 });
// @ts-expect-error T9
export const t9: nw.PayloadOf<typeof StateSchema> = { entityId: "no" };
// @ts-expect-error T10
export type T10 = nw.PayloadOf<number>;
// @ts-expect-error T11
export const t11: nw.PayloadOf<typeof action> = { tag: "wait", value: { x: 1 } };
// @ts-expect-error T12
export const t12: nw.TextOptions = { charset: 5 };
// @ts-expect-error T13
export const t13 = t.literal({});
// @ts-expect-error T14
export const t14: nw.Type<"v4"> = t.literal("v3");
// @ts-expect-error T15
export const t15: nw.Type<Map<string, boolean>> = t.set(t.string(1, 8));
// @ts-expect-error T16
export const t16 = t.optional(t.u8, "fast");
// @ts-expect-error T17
export const t17 = t.optional(t.struct({ x: t.u8 }), 5);
// @ts-expect-error T18
export const t18 = t.u8(0, "b");
// @ts-expect-error T19
export const t19 = t.u8("a", 3);
// @ts-expect-error T20
export const t20 = t.buffer(0, "x");
// @ts-expect-error T21
export const t21 = t.string(0, 5, { utf8: 1 });
// @ts-expect-error T22
export const t22 = t.vector3(t.boolean);
// @ts-expect-error T23
export const t23 = t.cframe(t.boolean);
// @ts-expect-error T24
export const t24 = t.instance(5);

// ===== api_reject (37) =====
// @ts-expect-error A1 command rate 없음
export const a1 = nw.command({ data: ShotSchema, authorize: allow });
// @ts-expect-error A2 signal rate 없음
export const a2 = nw.signal({ data: ShotSchema });
// @ts-expect-error A3 command authorize 없음
export const a3 = nw.command({ data: ShotSchema, rate: 20 });
// @ts-expect-error A4 query authorize 없음
export const a4 = nw.query({ args: t.u8(0, 2), returns: StateSchema, rate: 2, timeout: 5 });
// @ts-expect-error A5 intent authorize
export const a5 = nw.intent({ data: ShotSchema, rate: 60, authorize: allow });
// @ts-expect-error A6 signal authorize
export const a6 = nw.signal({ data: ShotSchema, rate: 2, authorize: allow });
// @ts-expect-error A7 state audience 없음
export const a7 = nw.state({ data: StateSchema });
// @ts-expect-error A8 event rate
export const a8 = nw.event({ data: StateSchema, audience: nw.audience.owner, rate: 10 });
const combat = nw.namespace("rejects", {
	fireWeapon: nw.command({ data: ShotSchema, rate: 20, authorize: allow }),
	openedMenu: nw.signal({ data: t.struct({ screen: t.u8 }), rate: 2 }),
	playerState: nw.state({ data: StateSchema, audience: nw.audience.nearby(120) }),
	roundOver: nw.event({ data: StateSchema, audience: nw.audience.everyone }),
});
// @ts-expect-error A9
combat.server.fireWeapon.send({ origin: Vector3.zero, seq: 1 });
// @ts-expect-error A10
combat.client.fireWeapon.listen(() => {});
// @ts-expect-error A11
combat.client.playerState.publish(undefined, { entityId: 1 });
// @ts-expect-error A12
combat.server.playerState.broadcast({ entityId: 1 });
function giveItem(_request: nw.Trusted<{ screen: number }>) {}
combat.server.openedMenu.listen((_ctx, opened) => {
	// @ts-expect-error A13
	giveItem(opened);
});
// @ts-expect-error A14 event maxBytes
export const a14 = nw.event({ data: t.struct({ seq: t.u16 }), audience: nw.audience.everyone, maxBytes: 4 });
// @ts-expect-error A15 event burst
export const a15 = nw.event({ data: t.struct({ seq: t.u16 }), audience: nw.audience.everyone, burst: 30 });
// @ts-expect-error A16 리터럴이 Trusted 행세
giveItem({ screen: 1 });
combat.server.openedMenu.listen((_ctx, opened) => {
	// @ts-expect-error A17 풀었다 다시 묶기
	giveItem({ screen: opened.screen });
});
function sanitise(_wire: nw.Untrusted<{ screen: number }>) {}
// @ts-expect-error A18
sanitise({ screen: 1 });
// @ts-expect-error A19 validate(policy)
export const a19 = nw.validate(allow, { screen: 1 });
// @ts-expect-error A20 replicate store 없음
export const a20 = nw.replicate({ subject: t.u16, data: t.struct({ hp: t.u8 }), audience: nw.audience.everyone });
const hpStore = nw.store.of(new Map<number, { hp: number }>());
// @ts-expect-error A21 replicate subject 없음
export const a21 = nw.replicate({ data: t.struct({ hp: t.u8 }), audience: nw.audience.everyone, store: hpStore });
// @ts-expect-error A22 replicate unreliable
export const a22 = nw.replicate({ subject: t.u16, data: t.struct({ hp: t.u8 }), audience: nw.audience.everyone, store: hpStore, unreliable: true });
const world = nw.namespace("world", { inventory: nw.replicate({ subject: t.u16, data: t.struct({ hp: t.u8 }), audience: nw.audience.everyone, store: hpStore }) });
// @ts-expect-error A23
world.server.inventory.publish(1, { hp: 1 });
function authoritativeOptional(_request: nw.Trusted<{ screen: number } | undefined>) {}
const menus = nw.namespace("menus", { open: nw.signal({ data: t.optional(t.struct({ screen: t.u8 })), rate: 10 }) });
menus.server.open.listen((_ctx, request) => {
	// @ts-expect-error A24
	authoritativeOptional(request);
});
// @ts-expect-error A25
export const a25: nw.Policy<{ x: number }> = () => {};
// @ts-expect-error A26
export const a26: nw.Snapshot = { rules: "quiet", limits: {} };
// @ts-expect-error A27
export const a27: nw.Observer = (_rejection: number) => {};
// @ts-expect-error A28 오타 maxbytes
export const a28 = nw.command({ data: t.struct({ x: t.u8 }), rate: 20, authorize: allow, maxbytes: 4 });
// @ts-expect-error A29 다른 클래스의 키 store
export const a29 = nw.command({ data: t.struct({ x: t.u8 }), rate: 20, authorize: allow, store: hpStore });
// @ts-expect-error A30
export const a30 = nw.command({ data: t.struct({ x: t.u8 }), rate: 20, authorize: allow, maxBytes: "4" });
// @ts-expect-error A31
export const a31 = nw.intent({ data: t.struct({ x: t.u8 }), rate: 60, burst: "60" });
// @ts-expect-error A32
export const a32 = nw.event({ data: t.struct({ x: t.u8 }), audience: nw.audience.everyone, unreliable: "yes" });
// @ts-expect-error A33
export const a33 = nw.event({ data: t.struct({ x: t.u8 }), audience: nw.audience.everyone, ratelimit: 5 });
const guarded = nw.namespace("guarded", { fire: nw.command({ data: t.struct({ x: t.u8 }), rate: 10, authorize: allow }) });
// @ts-expect-error A34
guarded.channels.fire.authorize = undefined;
// @ts-expect-error A35
guarded.channels.fire.rate = 1000000000;
// @ts-expect-error A36
guarded.channels.fire.maxBytes = 1000000000;
// @ts-expect-error A37 네임스페이스에 스키마
export const a37 = nw.namespace("bad", { hp: StateSchema });
// 원본 canary 2건(원본은 침묵): TS 에서는 둘 다 잡힌다
const erased: nw.Views<typeof guarded.channels> = guarded;
// @ts-expect-error C1
erased.server.fire.send({ x: 1 });
erased.server.fire.listen((_ctx, payload) => {
	// @ts-expect-error C2
	const _mistyped: string = payload.x;
});

// ===== config_reject (8) =====
// @ts-expect-error G1
nw.configure({ rules: { handlers: "warn" } });
// @ts-expect-error G2
nw.configure({ rules: { parse: 2 } });
// @ts-expect-error G3
nw.configure({ limits: { queueCapacitiy: 8 } });
// @ts-expect-error G4
nw.configure({ limits: { queueCapacity: "512" } });
// @ts-expect-error G5
nw.configure({ rule: {} });
// @ts-expect-error G6
nw.configure({ contextGuard: "on" });
// @ts-expect-error G7
nw.configure(7);
// @ts-expect-error G8
nw.config.snapshot().rules.parse = "off";
