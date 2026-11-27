import nw from "@rbxts/netweave";
import { handle, listen } from "@rbxts/netweave/macros";
import { arena, scores, Shot } from "shared/net";

/*
	The server's handlers, as a class a game constructs when it is ready to. What it was handed is kept
	in the order it came, so the script can tell what ran inside `new`.
*/
export class Combat {
	static looks = 0;
	fired = 0;
	readonly seen = new Array<string>();

	constructor(private readonly step: number) {
		this.seen.push("constructor body");
	}

	@listen(arena.server.fire)
	private fire(ctx: nw.Ctx, shot: nw.Trusted<Shot>) {
		this.fired += this.step + shot.slot;
		this.seen.push(`fire from ${ctx.player.Name}`);
		scores.set(ctx.player, { points: this.step + shot.slot });
	}

	@handle(arena.server.stock)
	private stock(_ctx: nw.Ctx, slot: nw.Trusted<number>) {
		return slot * 100 + this.fired;
	}

	@listen(arena.server.look)
	private static look(_ctx: nw.Ctx, _yaw: number) {
		Combat.looks += 1;
	}
}
