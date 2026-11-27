import nw from "@rbxts/netweave";
import { schema } from "@rbxts/netweave/macros";
import type { Wallet } from "server/wallet";

const Players = game.GetService("Players");

// A player is named by id in everything that is sent or stored, and not by the Player instance:
// an instance of a player who has left does not exist on the other side.
// The id is signed, because the players of a local test in Studio have negative ids.
export type UserId = nw.i53;

export interface Offer {
	to: UserId;
	items: nw.List<nw.u16, 1, 8>;
	gold: nw.u32<0, 1000000>;
}

export interface Decision {
	tradeId: nw.u16;
	accept: boolean;
}

export interface Pending {
	from: UserId;
	to: UserId;
	gold: nw.u32<0, 1000000>;
	state: "offered" | "accepted" | "declined";
}

// Every open trade, by its id. The server writes to it; a client's copy stays empty.
export const pending = new Map<number, Pending>();

// What only the server has. The server script puts the wallet here before the first packet arrives.
export const server: { wallet?: Wallet } = {};

export function nameOf(userId: number): string {
	return Players.GetPlayerByUserId(userId)?.Name ?? "a player who left";
}

// The players of a trade who are still here. An id this does not know reaches nobody.
function partiesOf(tradeId: unknown): Player[] {
	const open = pending.get(tradeId as number);
	const here = new Array<Player>();
	if (open === undefined) return here;
	for (const userId of [open.from, open.to]) {
		const player = Players.GetPlayerByUserId(userId);
		if (player) here.push(player);
	}
	return here;
}

const alive = nw.policy(() => (ctx: nw.Ctx, _request: unknown) => {
	return ctx.humanoid !== undefined ? nw.allow() : nw.deny("dead");
});

const notSelf = nw.policy(() => (ctx: nw.Ctx, offer: Offer) => {
	return offer.to === ctx.player.UserId ? nw.deny("cannot trade with yourself") : nw.allow();
});

// The check needs the wallet, which is a server module, and this file is loaded by clients too.
// So the policy returns a second function, a stage: netweave runs it once on the server, before any
// packet is decoded, and never on a client.
const canAfford = nw.policy(() => {
	let wallet: Wallet | undefined;

	return $tuple(
		(ctx: nw.Ctx, offer: Offer) => {
			const held = wallet!.goldOf(ctx.player.UserId);
			return held < offer.gold ? nw.deny(`offers ${offer.gold} gold and holds ${held}`) : nw.allow();
		},
		() => {
			wallet = server.wallet ?? error("the server script has to set server.wallet before the first packet");
		},
	);
});

// A decision that needs the game's state: only the player the offer went to may decide, and only while it is open.
const party = nw.policy(() => (ctx: nw.Ctx, decision: Decision) => {
	const open = pending.get(decision.tradeId);
	if (open === undefined || open.to !== ctx.player.UserId || open.state !== "offered") {
		return nw.deny("not this player's open offer");
	}
	return nw.allow();
});

export const trade = nw.namespace("trade", {
	offer: nw.command({ data: schema<Offer>(), rate: 1, authorize: nw.all(alive, notSelf, canAfford) }),
	decide: nw.command({ data: schema<Decision>(), rate: 2, authorize: nw.all(alive, party) }),

	// The slot the pointer is over, many times a second. Only the newest matters, and a lost one costs nothing.
	hover: nw.intent({ data: schema<{ slot: nw.u8<0, 7> }>(), rate: 20, unreliable: true }),
	wave: nw.signal({ data: schema<"hello" | "thanks" | "no">(), rate: 1 }),
	priceOf: nw.query({ args: schema<nw.u16>(), returns: schema<nw.u32<0, 1000000>>(), rate: 5, timeout: 5, authorize: alive }),

	// Published for the player who receives the offer, so `owner` sends it to that player.
	incoming: nw.event({ data: schema<{ tradeId: nw.u16; from: UserId }>(), audience: nw.audience.owner }),
	// Published for a trade id. `select` turns the id into the two players it concerns.
	resolved: nw.event({ data: schema<{ tradeId: nw.u16; accepted: boolean }>(), audience: nw.audience.select(partiesOf) }),
	pending: nw.replicate({
		subject: schema<nw.u16>(),
		data: schema<Pending>(),
		audience: nw.audience.select(partiesOf),
		store: nw.store.of(pending),
	}),
});
