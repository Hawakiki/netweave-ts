/*
	`@listen` and `@handle` as a game writes them (PLAN-M2 D-6): a method for every view that receives,
	with the parameters the function `listen` or `handle` takes would have. tests/types/handlers_reject.ts
	is the other half: the methods a channel refuses.

	Nothing here is compiled; rbxts-transformer-netweave does that, and tests/transformer checks it. What
	this checks is the half the editor sees.
*/
import nw from "@rbxts/netweave";
import { handle, listen, schema } from "@rbxts/netweave/macros";

export interface Shot {
	slot: nw.u8<0, 9>;
	aim: Vector3;
}

export interface Score {
	points: nw.u16;
}

const anyone = nw.policy<unknown>(() => () => nw.allow());
const scores = new Map<string, Score>();
const everyone = nw.audience.everyone;

export const combat = nw.namespace("combat", {
	fire: nw.command({ data: schema<Shot>(), rate: 10, authorize: anyone }),
	look: nw.intent({ data: schema<nw.u8>(), rate: 10 }),
	ping: nw.signal({ data: schema<Shot>(), rate: 1 }),
	stock: nw.query({ args: schema<nw.u8>(), returns: schema<Score>(), rate: 1, timeout: 1, authorize: anyone }),
	health: nw.state({ data: schema<nw.u8>(), audience: nw.audience.owner }),
	boom: nw.event({ data: schema<Shot>(), audience: everyone }),
	board: nw.replicate({ subject: schema<nw.Str<1, 8>>(), data: schema<Score>(), audience: everyone, store: nw.store.of(scores) }),
});

/* What a command's payload is for: a function that changes state takes it Trusted. */
function apply(shot: nw.Trusted<Shot>) {
	return shot.slot;
}

// The server's views, one method each, with what each class hands its handler.
export class Combat {
	private fired = 0;

	constructor(private readonly step: number) {}

	// A command arrives Trusted.
	@listen(combat.server.fire)
	fire(ctx: nw.Ctx, shot: nw.Trusted<Shot>) {
		this.fired += this.step + apply(shot);
		return ctx.player;
	}

	// An intent arrives as its payload.
	@listen(combat.server.look)
	look(_ctx: nw.Ctx, yaw: number) {
		this.fired += yaw;
	}

	// A signal arrives Untrusted.
	@listen(combat.server.ping)
	ping(_ctx: nw.Ctx, shot: nw.Untrusted<Shot>) {
		return shot.aim;
	}

	// A query's arguments arrive Trusted, and what the method returns is the answer.
	@handle(combat.server.stock)
	stock(_ctx: nw.Ctx, slot: nw.Trusted<number>): Score {
		return { points: slot + this.fired };
	}
}

// A method may take less than it is handed, and take it wider, as a function passed to `listen` may.
export class Loose {
	@listen(combat.server.fire)
	static fire(ctx: nw.Ctx) {
		return ctx.now;
	}

	@listen(combat.server.ping)
	static ping(_ctx: nw.Ctx, shot: Shot) {
		return shot.slot;
	}

	@listen(combat.server.look)
	static look() {}

	@handle(combat.server.stock)
	static stock(): Score {
		return { points: 0 };
	}
}

// The client's views: the payload alone, and for a replicate the subject and a value that may be gone.
export class Hud {
	@listen(combat.client.health)
	health(value: number) {
		return value;
	}

	@listen(combat.client.boom)
	boom(shot: Shot) {
		return shot.aim;
	}

	@listen(combat.client.board)
	board(name: string, score: { readonly points: number } | undefined) {
		return score === undefined ? name : score.points;
	}
}

// Private, protected and static methods are handlers like any other, and one method may hear two channels.
export class Hidden {
	@listen(combat.server.fire)
	private fire(_ctx: nw.Ctx, shot: nw.Trusted<Shot>) {
		return shot;
	}

	@listen(combat.server.look)
	protected look(_ctx: nw.Ctx, yaw: number) {
		return yaw;
	}

	@listen(combat.server.ping)
	private static ping(_ctx: nw.Ctx, shot: nw.Untrusted<Shot>) {
		return shot;
	}

	@listen(combat.client.boom)
	@listen(combat.server.ping)
	private static either(first: unknown) {
		return first;
	}
}
