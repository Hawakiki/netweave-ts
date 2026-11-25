/*
	The original's tests/trade_ok.luau, which is its docs/tutorial/example-trade.md as one file: a
	server-only dependency behind a stage, policies that close over game state, a select audience keyed
	by a trade id, a replicated table, an intent sent at its declared rate. The shared, server and client
	scripts are concatenated and the two server modules stubbed, as there.

	Written in TypeScript's spelling and otherwise unchanged: tables keyed by number are Maps, a policy
	with a stage returns `$tuple(check, stage)`, `table.clone` is a spread, and the subject of a `select`
	is annotated where Luau casts it.
*/
import nw, { types as t } from "@rbxts/netweave";
import { same } from "./equal_ok";

const Players = game.GetService("Players");
const RunService = game.GetService("RunService");

// shared/net/trade.ts --------------------------------------------------------------------------

const Offer = t.struct({ to: t.player, items: t.array(t.u16, 1, 8), gold: t.u32(0, 1_000_000) });
const Decision = t.struct({ tradeId: t.u16, accept: t.boolean });
const Pending = t.struct({
	from: t.u53,
	to: t.u53,
	gold: t.u32(0, 1_000_000),
	state: t.enum({ offered: true, accepted: true, declined: true }),
});

type Offer = t.PayloadOf<typeof Offer>;
type Decision = t.PayloadOf<typeof Decision>;
type Pending = t.PayloadOf<typeof Pending>;

same<Offer, { to: Player; items: number[]; gold: number }>(true);
same<Decision, { tradeId: number; accept: boolean }>(true);
same<Pending, { from: number; to: number; gold: number; state: "offered" | "accepted" | "declined" }>(true);

interface Wallet {
	goldOf: (player: Player) => number;
	transfer: (from: number, to: number, gold: number) => void;
}

const WalletModule: Wallet = {
	goldOf: () => 1000,
	transfer: () => {},
};

const Market = {
	price: (_itemId: number): number => 5,
};

const pending = new Map<number, Pending>();

function playersOf(p: Pending): Player[] {
	return [p.from, p.to].mapFiltered(id => Players.GetPlayerByUserId(id));
}

const alive = nw.policy(
	() => (ctx: nw.Ctx, _request: unknown) => (ctx.humanoid !== undefined ? nw.allow() : nw.deny("dead")),
);
same<typeof alive, nw.Policy<unknown>>(true);

const policy = {
	notSelf: nw.policy(
		() => (ctx: nw.Ctx, offer: Offer) =>
			offer.to === ctx.player ? nw.deny("cannot trade with yourself") : nw.allow(),
	),

	canAfford: nw.policy(() => {
		let wallet: Wallet | undefined;
		return $tuple(
			(ctx: nw.Ctx, offer: Offer) => {
				const balance = wallet!.goldOf(ctx.player);
				return balance < offer.gold ? nw.deny(`offers ${offer.gold}, holds ${balance}`) : nw.allow();
			},
			() => {
				wallet = WalletModule;
			},
		);
	}),

	party: nw.policy(() => (ctx: nw.Ctx, d: Decision) => {
		const p = pending.get(d.tradeId);
		if (!p || p.to !== ctx.player.UserId || p.state !== "offered") {
			return nw.deny("not this player's open offer");
		}
		return nw.allow();
	}),
};
same<typeof policy.notSelf, nw.Policy<Offer>>(true);
same<typeof policy.canAfford, nw.Policy<Offer>>(true);
same<typeof policy.party, nw.Policy<Decision>>(true);

const inTrade = nw.audience.select((subject: number) => {
	const p = pending.get(subject);
	return p ? playersOf(p) : [];
});

const trade = nw.namespace("trade", {
	offer: nw.command({ data: Offer, rate: 1, authorize: nw.all(alive, policy.notSelf, policy.canAfford) }),
	decide: nw.command({ data: Decision, rate: 2, authorize: nw.all(alive, policy.party) }),
	hover: nw.intent({ data: t.struct({ slot: t.u8(0, 7) }), rate: 20, unreliable: true }),
	wave: nw.signal({ data: t.enum({ hello: true, thanks: true, no: true }), rate: 1 }),
	priceOf: nw.query({ args: t.u16, returns: t.u32(0, 1_000_000), rate: 5, timeout: 5, authorize: alive }),

	incoming: nw.event({ data: t.struct({ tradeId: t.u16, from: t.u53 }), audience: nw.audience.owner }),
	resolved: nw.event({
		data: t.struct({ tradeId: t.u16, accepted: t.boolean }),
		audience: nw.audience.select((subject: number): Player[] => {
			const p = pending.get(subject);
			return p ? playersOf(p) : [];
		}),
	}),
	pending: nw.replicate({ subject: t.u16, data: Pending, audience: inTrade, store: nw.store.of(pending) }),
});

export type Trade = nw.Views<typeof trade.channels>;

// server/trade.server.ts -----------------------------------------------------------------------

let nextId = 0;

function openTrade(from: Player, offer: nw.Trusted<Offer>): number {
	nextId += 1;
	pending.set(nextId, { from: from.UserId, to: offer.to.UserId, gold: offer.gold, state: "offered" });
	return nextId;
}

trade.server.offer.listen((ctx, offer) => {
	same<typeof offer, nw.Trusted<Offer>>(true);
	const from = ctx.player;
	const id = openTrade(from, offer);
	trade.server.incoming.publish(offer.to, { tradeId: id, from: from.UserId });
});

trade.server.decide.listen((_ctx, d) => {
	same<typeof d, nw.Trusted<Decision>>(true);
	const p = pending.get(d.tradeId)!;
	p.state = d.accept ? "accepted" : "declined";
	if (d.accept) WalletModule.transfer(p.from, p.to, p.gold);
	trade.server.resolved.publish(d.tradeId, { tradeId: d.tradeId, accepted: d.accept });
});

trade.server.hover.listen((_ctx, h) => {
	same<typeof h, { slot: number }>(true);
	const slot: number = h.slot;
	print(slot);
});

trade.server.wave.listen((_ctx, emote) => {
	same<typeof emote, nw.Untrusted<"hello" | "thanks" | "no">>(true);
	print(emote);
});

trade.server.priceOf.handle((_ctx, itemId) => {
	same<typeof itemId, nw.Trusted<number>>(true);
	return Market.price(itemId);
});

nw.observe(r => {
	same<typeof r, nw.Rejection>(true);
	if (r.stage === "authorize" || r.stage === "budget") {
		warn(`[trade] ${r.channel} refused at ${r.stage}: ${r.reason}`);
	}
});

// client/trade.client.ts -----------------------------------------------------------------------

const held = new Map<number, Pending>();

trade.client.incoming.listen(e => {
	same<typeof e, { tradeId: number; from: number }>(true);
	const tradeId: number = e.tradeId;
	print(tradeId);
});

trade.client.pending.listen((tradeId, value) => {
	same<typeof tradeId, number>(true);
	if (value === undefined) {
		held.delete(tradeId);
		return;
	}
	same<typeof value, Readonly<Pending>>(true);
	held.set(tradeId, { ...value });
});

trade.client.resolved.listen(e => {
	const accepted: boolean = e.accepted;
	print(accepted);
});

export function offerTo(target: Player) {
	trade.client.offer.send({ to: target, items: [12, 40], gold: 500 });
}

export function decide(id: number, accept: boolean) {
	trade.client.decide.send({ tradeId: id, accept });
}

trade.client.wave.send("thanks");

const hoverSlot: number | undefined = undefined as number | undefined;
let acc = 0;
RunService.Heartbeat.Connect(dt => {
	acc += dt;
	if (acc >= 1 / 20 && hoverSlot !== undefined) {
		acc = 0;
		trade.client.hover.send({ slot: hoverSlot });
	}
});

export function showPrice(itemId: number) {
	task.spawn(() => {
		const [price, why] = trade.client.priceOf.invoke(itemId);
		if (price !== undefined) {
			same<typeof price, number>(true);
			print(price);
		} else {
			same<typeof why, string>(true);
			warn(why);
		}
	});
}
