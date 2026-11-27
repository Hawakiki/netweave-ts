import { listen } from "@rbxts/netweave/macros";
import { arena } from "shared/net";

/* The client's handlers: one that needs no instance, and one that keeps what it is handed. */
export class Hud {
	static overs = 0;
	readonly points = new Map<Player, number>();

	@listen(arena.client.over)
	private static over(_value: number) {
		Hud.overs += 1;
	}

	@listen(arena.client.score)
	private score(player: Player, score: { readonly points: number } | undefined) {
		if (score !== undefined) this.points.set(player, score.points);
	}
}
