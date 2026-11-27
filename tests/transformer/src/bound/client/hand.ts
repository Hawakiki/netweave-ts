import { combat, Shot } from "shared/twin";

export class Hud {
	health = 0;

	constructor() {
		combat.client.health.listen(value => this.onHealth(value));
		combat.client.board.listen((name, score) => this.board(name, score));
	}

	private onHealth(value: number) {
		this.health = value;
	}

	private static boom(shot: Shot) {
		return shot.aim;
	}

	board(name: string, score: { readonly points: number } | undefined) {
		return score === undefined ? name : score.points;
	}

	static {
		combat.client.boom.listen(shot => Hud.boom(shot));
	}
}
