import nw from "@rbxts/netweave";
import { handle, listen } from "@rbxts/netweave/macros";
import { wallet } from "server/wallet";
import { Decision, nameOf, Offer, pending, trade } from "shared/trade";

const Players = game.GetService("Players");

export class Trades {
	private nextId = 0;

	@listen(trade.server.offer)
	private offer(ctx: nw.Ctx, offer: nw.Trusted<Offer>) {
		// The id passed the policies. The player it names may have left since it was sent.
		const target = Players.GetPlayerByUserId(offer.to);
		if (target === undefined) return;

		this.nextId += 1;
		pending.set(this.nextId, { from: ctx.player.UserId, to: offer.to, gold: offer.gold, state: "offered" });
		print(`trade ${this.nextId}: ${ctx.player.Name} offers ${target.Name} ${offer.gold} gold`);

		// The details reach both players through `pending`, on the next tick. This only rings the bell.
		trade.server.incoming.publish(target, { tradeId: this.nextId, from: ctx.player.UserId });
	}

	@listen(trade.server.decide)
	private decide(_ctx: nw.Ctx, decision: nw.Trusted<Decision>) {
		// The policy `party` already made sure the sender is the one the offer went to, and that it is open.
		const open = pending.get(decision.tradeId)!;
		open.state = decision.accept ? "accepted" : "declined";
		if (decision.accept) wallet.transfer(open.from, open.to, open.gold);
		print(`trade ${decision.tradeId}: ${open.state}, ${nameOf(open.from)} now holds ${wallet.goldOf(open.from)}`);

		trade.server.resolved.publish(decision.tradeId, { tradeId: decision.tradeId, accepted: decision.accept });
	}

	@listen(trade.server.hover)
	private hover(ctx: nw.Ctx, hover: { slot: number }) {
		print(`${ctx.player.Name} points at slot ${hover.slot}`);
	}

	@listen(trade.server.wave)
	private wave(ctx: nw.Ctx, emote: nw.Untrusted<"hello" | "thanks" | "no">) {
		print(`${ctx.player.Name} waves ${emote}`);
	}

	@handle(trade.server.priceOf)
	private priceOf(_ctx: nw.Ctx, itemId: nw.Trusted<number>) {
		return itemId * 10;
	}
}
