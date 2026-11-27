/*
	What Step 4 of the tutorial says does not compile (docs/tutorial/step4-send-and-listen.md).
*/
import nw from "@rbxts/netweave";
import { listen } from "@rbxts/netweave/macros";
import { combat, Equip } from "shared/net";
import { shop, Wave } from "./step4_ok";

declare const player: Player;

// Each view has only what its side may do.
combat.server.equip.send({ slot: 1 }); // error: Property 'send' does not exist
combat.client.equip.listen(() => {}); // error: Property 'listen' does not exist
combat.client.loadout.publish(player, { primary: 101 }); // error: Property 'publish' does not exist
combat.server.loadout.broadcast({ primary: 101 }); // error: Property 'broadcast' does not exist

// A payload that is not the channel's.
combat.client.equip.send({ slot: "one" }); // error: Type 'string' is not assignable to type 'number'

// What a signal carries is not what a function that changes state takes.
function grant(_wave: nw.Trusted<Wave>) {}
shop.server.wave.listen((_ctx, wave) => grant(wave)); // error: is not assignable to parameter of type 'Wave & TrustedMark'

// A handler that is async.
combat.server.equip.listen(async () => {}); // error: A handler must not be async.

export class Wrong {
	// The view that sends.
	@listen(combat.client.equip) // error: @listen goes on a view that listens
	private sends(_chosen: Equip) {}

	// A signal's value, claimed as trusted.
	@listen(shop.server.wave) // error: Type 'Wave & UntrustedMark' is not assignable to type 'Wave & TrustedMark'
	private trusts(_ctx: nw.Ctx, _wave: nw.Trusted<Wave>) {}
}
