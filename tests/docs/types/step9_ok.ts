/* What Step 9 of the tutorial shows that is not in the game it builds (docs/tutorial/step9-naming-the-types.md). */
import nw, { types as t } from "@rbxts/netweave";
import { combat, Equip } from "shared/net";
import { lobby, Wave } from "shared/lobby";

// A function that changes what the server holds asks for a checked value.
function equipFor(player: Player, chosen: nw.Trusted<Equip>) {
	print(`${player.Name} takes slot ${chosen.slot}`);
}

export function wire() {
	// A command's value is Trusted, so it goes in.
	combat.server.equip.listen((ctx, chosen) => equipFor(ctx.player, chosen));

	// A signal's value is Untrusted. Reading it is fine; `equipFor` would refuse it.
	lobby.server.wave.listen((_ctx, wave: nw.Untrusted<Wave>) => print(wave.emote));
}

// A helper that reads the context of a request.
export function nameOf(ctx: nw.Ctx): string {
	return `${ctx.player.Name} on ${ctx.channel}`;
}

// A schema written by hand has no interface to name. `PayloadOf` gets the type from the schema.
export const Shot = t.struct({ origin: t.vector3, seq: t.u16 });
export type Shot = nw.PayloadOf<typeof Shot>;

export function describe(shot: Shot): string {
	return `shot ${shot.seq} from ${shot.origin}`;
}

// The names of what `nw.configure` and `nw.diagnostics` deal in.
export const quiet: nw.Settings = { rules: { budget: "off" } };
export const level: nw.Severity = "warn";
export function total(seen: nw.Diagnostics): number {
	return seen.total;
}
