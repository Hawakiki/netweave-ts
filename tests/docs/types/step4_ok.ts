/*
	What Step 4 of the tutorial shows that is not in the game it builds (docs/tutorial/step4-send-and-listen.md):
	a handler written without a class, and a value checked without a channel.
*/
import nw from "@rbxts/netweave";
import { schema } from "@rbxts/netweave/macros";
import { combat, Equip } from "shared/net";

export function listenPlainly() {
	// Nothing is annotated: `ctx` and `chosen` get their types from the declaration of `equip`.
	combat.server.equip.listen((ctx, chosen) => {
		combat.server.loadout.publish(ctx.player, { primary: 100 + chosen.slot });
	});
}

// A function that changes what the server holds asks for a checked value. A table other code built does not fit.
function equipSaved(player: Player, chosen: nw.Trusted<Equip>) {
	print(`${player.Name} starts with slot ${chosen.slot}`);
}

export function restore(player: Player, row: unknown) {
	// For a value that did not arrive on a channel, such as a saved row. It is checked against the schema, and by no policy.
	const [chosen, failure] = nw.validate(schema<Equip>(), row);
	if (chosen === undefined) {
		warn(`the saved row does not fit: ${failure}`);
		return;
	}
	equipSaved(player, chosen);
}
