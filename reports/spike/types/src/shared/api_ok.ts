// (b) tests/api_ok.luau + config_ok + trade_ok 를 옮긴 것.
import nw, { types as t } from "@rbxts/netweave";

const allow = nw.policy(() => () => nw.allow());
const agnostic = nw.policy(() => (ctx: nw.Ctx, _request: unknown) => (ctx.character ? nw.allow() : nw.deny("no character")));
const ownsSlot = nw.policy((config: { slots?: number }) => (_ctx: nw.Ctx, request: { x: number }) => (request.x < (config.slots ?? 3) ? nw.allow() : nw.deny("no slot")));
export const asNarrow: nw.Policy<{ x: number }> = agnostic;

// 정책 인라인: shot 이 data 에서 문맥 추론되는가
export const inline = nw.command({
	data: t.struct({ x: t.u8, at: t.vector3 }),
	rate: 5,
	authorize: nw.policy(() => (ctx, shot) => (shot.x > 1 && shot.at.Magnitude > 0 && ctx.player.UserId > 0 ? nw.allow() : nw.deny("x"))),
});

// 서버 스테이지: 다중 반환
export const staged = nw.policy(() => {
	let wallet: { goldOf: (p: Player) => number } | undefined;
	return $tuple(
		(ctx: nw.Ctx, offer: { gold: number }) => (wallet!.goldOf(ctx.player) < offer.gold ? nw.deny("poor") : nw.allow()),
		() => {
			wallet = { goldOf: () => 1 };
		},
	);
});

const Offer = t.struct({ to: t.player, items: t.array(t.u16, 1, 8), gold: t.u32(0, 1_000_000) });
type Offer = nw.PayloadOf<typeof Offer>;
const Pending = t.struct({ from: t.u53, to: t.u53, gold: t.u32(0, 1_000_000), state: t.enum({ offered: true, accepted: true, declined: true }) });
type Pending = nw.PayloadOf<typeof Pending>;
const pending = new Map<number, Pending>();
const Players = game.GetService("Players");

function playersOf(p: Pending): Player[] {
	return [p.from, p.to].mapFiltered((id) => Players.GetPlayerByUserId(id));
}

export const trade = nw.namespace("trade", {
	offer: nw.command({ data: Offer, rate: 1, authorize: nw.all(allow, agnostic, staged) }),
	fired: nw.command({ data: t.struct({ x: t.u8 }), rate: 20, burst: 40, authorize: nw.all(agnostic, ownsSlot({ slots: 3 })) }),
	hover: nw.intent({ data: t.struct({ slot: t.u8(0, 7) }), rate: 20, unreliable: true }),
	wave: nw.signal({ data: t.enum({ hello: true, thanks: true }), rate: 1 }),
	opened: nw.signal({ data: t.struct({ screen: t.u8 }), rate: 1 }),
	maybe: nw.signal({ data: t.optional(t.struct({ screen: t.u8 })), rate: 10 }),
	priceOf: nw.query({ args: t.u16, returns: t.u32, rate: 5, timeout: 5, authorize: allow }),
	incoming: nw.event({ data: t.struct({ tradeId: t.u16, from: t.u53 }), audience: nw.audience.owner }),
	over: nw.event({ data: t.struct({ winner: t.u16 }), audience: nw.audience.everyone }),
	where: nw.state({ data: t.struct({ at: t.vector3 }), audience: nw.audience.nearby(64), unreliable: true }),
	resolved: nw.event({ data: t.struct({ tradeId: t.u16 }), audience: nw.audience.select((subject: number) => { const p = pending.get(subject); return p ? playersOf(p) : []; }) }),
	pending: nw.replicate({ subject: t.u16, data: Pending, audience: nw.audience.everyone, store: nw.store.of(pending) }),
});
export type Trade = nw.Views<typeof trade.channels>;

// 수신 타입
trade.server.offer.listen((ctx, offer) => {
	const who: Player = offer.to;
	const trustedOffer: nw.Trusted<Offer> = offer;
	const plain: Offer = trustedOffer;
	for (const item of offer.items) print(item + 1);
	print(offer.items.size(), who.Name, plain.gold, ctx.player.UserId, ctx.humanoid?.Health);
});
trade.server.hover.listen((_ctx, h) => print(h.slot));
trade.server.wave.listen((_ctx, emote) => print(emote === "hello", emote.size()));
trade.server.maybe.listen((_ctx, request) => {
	const declared: nw.Untrusted<{ screen: number } | undefined> = request;
	if (request !== undefined) {
		const narrowed: nw.Untrusted<{ screen: number }> = request;
		print(narrowed.screen, declared);
	}
});
trade.server.priceOf.handle((_ctx, itemId) => itemId * 5);
trade.client.incoming.listen((e) => print(e.tradeId));
const held = new Map<number, Pending>();
trade.client.pending.listen((id, value) => {
	if (value === undefined) {
		held.delete(id);
		return;
	}
	held.set(id, { ...value });
});
// 송신 타입
trade.client.fired.send({ x: 1 });
trade.client.wave.send("thanks");
trade.client.maybe.send(undefined);
const READONLY: ReadonlyArray<number> = [1, 2];
trade.client.offer.send({ to: Players.LocalPlayer, items: READONLY, gold: 1 });
trade.server.incoming.publish(Players.LocalPlayer, { tradeId: 1, from: 2 });
trade.server.over.publish(undefined, { winner: 2 });
trade.server.over.broadcast({ winner: 2 });
const [price, why] = trade.client.priceOf.invoke(1);
if (price !== undefined) print(price + 1);
else print(why.size());

// 신뢰
function authoritative(_r: nw.Trusted<{ screen: number }>) {}
const [checked, failure] = nw.validate(t.struct({ screen: t.u8 }), { screen: 1 });
if (checked !== undefined) authoritative(checked);
else print(failure);
authoritative({ screen: 3 } as nw.Trusted<{ screen: number }>);
// 스칼라 브랜드: 원본은 number 그대로, TS 는 브랜드가 붙고 산술도 된다
trade.server.priceOf.handle((_ctx, id) => {
	const trustedId: nw.Trusted<number> = id;
	const n: number = trustedId;
	return n + id - 1;
});

// Views 를 파라미터/지역/typeof 로: 원본의 침묵 소거(canary)가 없다
function wire(ns: Trade) {
	ns.server.fired.listen((_ctx, p) => print(p.x));
}
wire(trade);
export const local_: Trade = trade;
local_.client.fired.send({ x: 1 });

// 설정
nw.configure({ rules: { budget: "warn" }, limits: { queueCapacity: 512 } });
nw.configure({});
const settings: nw.Settings = { rules: { budget: "off" }, contextGuard: false };
const snapshot: nw.Snapshot = nw.configure(settings);
const severity: nw.Severity = snapshot.rules.queue;
for (const row of nw.config.describe()) print(row.rule, row.severity, severity);
for (const [channel, stages] of nw.diagnostics().channels) for (const [stage, tally] of stages) print(channel, stage, tally.count);
const check: nw.Check<{ x: number }> = (_ctx, r) => nw.allow(r);
export const made: nw.Policy<{ x: number }> = nw.policy(() => check);
const observer: nw.Observer = (r) => print(r.stage, r.player?.Name);
export const detach: () => void = nw.observe(observer);
print(nw.protocol().names[0], nw.signature(), nw.milestone);
