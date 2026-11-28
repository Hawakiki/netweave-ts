import nw from "@rbxts/netweave";
import { listen } from "@rbxts/netweave/macros";
import { combat, Score, Shot } from "shared/net";

class Refused {
	@listen(combat.client.board) // expect: TS1241 // note: netweave combat.client.board hands `score` undefined when its subject goes away: take it as Score | undefined.
	board(name: string, score: Score) {
		return [name, score];
	}

	@listen(combat.client.boom) // expect: TS1241 // note: netweave combat.client.boom is a client's view, and a client is handed no ctx: remove `ctx`, so the method is boom(shot: Shot).
	boom(ctx: nw.Ctx, shot: Shot) {
		return [ctx, shot];
	}
}

print(new Refused());
