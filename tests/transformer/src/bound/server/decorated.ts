import nw, { types as t } from "@rbxts/netweave";
import { handle, listen, schema } from "@rbxts/netweave/macros";
import { combat, Score, Shot } from "shared/net";
import { tag } from "shared/tag";

/*
	Every way a method is attached on the server (PLAN-M2 D-4, D-10). hand.ts is this file with each
	decorator written out as the call it stands for, and the Luau of the two has to be the same.
*/

/* A constructor of its own: the handlers attach after its body. A static method attaches in a block that is the last member. */
export class Combat {
	private fired = 0;

	constructor(private readonly step: number) {
		this.fired = step;
	}

	@listen(combat.server.fire)
	private fire(ctx: nw.Ctx, shot: nw.Trusted<Shot>) {
		this.fired += this.step + shot.slot;
		return ctx.player;
	}

	@handle(combat.server.stock)
	protected stock(_ctx: nw.Ctx, slot: nw.Trusted<number>): Score {
		return { points: slot + this.fired };
	}

	@listen(combat.server.look)
	private static look(_ctx: nw.Ctx, yaw: number) {
		Combat.looks += yaw;
	}

	static looks = 0;
}

/* No constructor, and a parameter that is not a name. */
export class Bare {
	@listen(combat.server.ping)
	ping(_ctx: nw.Ctx, { slot }: nw.Untrusted<Shot>) {
		return slot;
	}
}

class Base {
	constructor(readonly step: number) {}
}

/* No constructor of its own, and a base that takes arguments. */
export class Derived extends Base {
	@listen(combat.server.nudge)
	nudge(_ctx: nw.Ctx, by: number) {
		return by + this.step;
	}
}

/* A constructor of its own that calls super, and a method that takes nothing. */
export class Own extends Base {
	constructor() {
		super(1);
	}

	@listen(combat.server.poke)
	poke() {
		return this.step;
	}
}

/* One method for two channels, under a decorator of the game's own, which stays. */
export class Both {
	@tag("kept")
	@listen(combat.server.left)
	@listen(combat.server.right)
	static either(ctx: nw.Ctx) {
		return ctx.now;
	}
}

/* A parameter with the name of its class, which the handler cannot take over. */
export class Odd {
	@listen(combat.server.odd)
	static odd(Odd: nw.Ctx) {
		return Odd.now;
	}
}

/* A class that holds a macro as well: the macro is compiled first, and the class is then not the node that was written. */
export class Typed {
	static readonly shape = schema<nw.u8>();

	@listen(combat.server.typed)
	typed(_ctx: nw.Ctx, value: number) {
		return [value, t.u8];
	}
}
