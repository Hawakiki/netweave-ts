import nw from "@rbxts/netweave";
import { handle, listen } from "@rbxts/netweave/macros";
import { Aim, lobby, Order, Quote, Wave } from "shared/lobby";

export class Lobby {
	// An intent's value is a plain Aim: nobody approved it, and the server judges it itself.
	@listen(lobby.server.aim)
	private aim(ctx: nw.Ctx, aim: Aim) {
		print(`${ctx.player.Name} aims at ${aim.yaw}`);
	}

	// A signal's value is Untrusted. It can be read and passed on, and a parameter that wants Trusted refuses it.
	@listen(lobby.server.wave)
	private wave(ctx: nw.Ctx, wave: nw.Untrusted<Wave>) {
		print(`${ctx.player.Name} says ${wave.emote}`);
		lobby.server.mood.broadcast({ who: ctx.player, emote: wave.emote });
	}

	// @handle is for a query. What the method returns is the answer the client is waiting for.
	@handle(lobby.server.price)
	private price(_ctx: nw.Ctx, order: nw.Trusted<Order>): Quote {
		return { total: 10 * order.count };
	}
}
