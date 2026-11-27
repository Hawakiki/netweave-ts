import { listen } from "@rbxts/netweave/macros";
import * as macros from "@rbxts/netweave/macros";
import { combat, Shot } from "shared/net";

/* The views a client receives on. hand.ts is this file by hand. */
export class Hud {
	health = 0;

	@listen(combat.client.health)
	private onHealth(value: number) {
		this.health = value;
	}

	@listen(combat.client.boom)
	private static boom(shot: Shot) {
		return shot.aim;
	}

	/* Through the module, as `import * as` has it. */
	@macros.listen(combat.client.board)
	board(name: string, score: { readonly points: number } | undefined) {
		return score === undefined ? name : score.points;
	}
}
