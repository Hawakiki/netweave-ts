import nw from "@rbxts/netweave";
import { listen } from "@rbxts/netweave/macros";
import { combat, Equip } from "shared/net";

export class Loadouts {
	// The slot each player has equipped. Only the handler below writes to it.
	private readonly slots = new Map<Player, number>();

	// @listen makes this method the handler of `equip`. It starts receiving when the game does `new Loadouts()`.
	@listen(combat.server.equip)
	private equip(ctx: nw.Ctx, chosen: nw.Trusted<Equip>) {
		// `ctx.player` is who sent it. `chosen` is Trusted: it fits the schema, came inside the rate, and the policy allowed it.
		this.slots.set(ctx.player, chosen.slot);
		print(`${ctx.player.Name} equipped slot ${chosen.slot}`);

		// The answer. `loadout` goes to the owner of what it is published for, so this reaches the sender only.
		combat.server.loadout.publish(ctx.player, { primary: 100 + chosen.slot });
	}
}
