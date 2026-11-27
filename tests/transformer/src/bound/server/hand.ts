import nw, { types as t } from "@rbxts/netweave";
import { combat, Score, Shot } from "shared/twin";
import { tag } from "shared/tag";

/* decorated.ts as a game would write it without the decorators: what the build has to make of that file. */

export class Combat {
	private fired = 0;

	constructor(private readonly step: number) {
		this.fired = step;
		combat.server.fire.listen((ctx, shot) => this.fire(ctx, shot));
		combat.server.stock.handle((_ctx, slot) => this.stock(_ctx, slot));
	}

	private fire(ctx: nw.Ctx, shot: nw.Trusted<Shot>) {
		this.fired += this.step + shot.slot;
		return ctx.player;
	}

	protected stock(_ctx: nw.Ctx, slot: nw.Trusted<number>): Score {
		return { points: slot + this.fired };
	}

	private static look(_ctx: nw.Ctx, yaw: number) {
		Combat.looks += yaw;
	}

	static looks = 0;

	static {
		combat.server.look.listen((_ctx, yaw) => Combat.look(_ctx, yaw));
	}
}

export class Bare {
	constructor() {
		combat.server.ping.listen((a0, a1) => this.ping(a0, a1));
	}

	ping(_ctx: nw.Ctx, { slot }: nw.Untrusted<Shot>) {
		return slot;
	}
}

class Base {
	constructor(readonly step: number) {}
}

export class Derived extends Base {
	constructor(...args: ConstructorParameters<typeof Base>) {
		super(...args);
		combat.server.nudge.listen((_ctx, by) => this.nudge(_ctx, by));
	}

	nudge(_ctx: nw.Ctx, by: number) {
		return by + this.step;
	}
}

export class Own extends Base {
	constructor() {
		super(1);
		combat.server.poke.listen(() => this.poke());
	}

	poke() {
		return this.step;
	}
}

export class Both {
	@tag("kept")
	static either(ctx: nw.Ctx) {
		return ctx.now;
	}

	static {
		combat.server.left.listen(ctx => Both.either(ctx));
		combat.server.right.listen(ctx => Both.either(ctx));
	}
}

export class Odd {
	static odd(Odd: nw.Ctx) {
		return Odd.now;
	}

	static {
		combat.server.odd.listen(a0 => Odd.odd(a0));
	}
}

export class Typed {
	static readonly shape = t.u8;

	constructor() {
		combat.server.typed.listen((_ctx, value) => this.typed(_ctx, value));
	}

	typed(_ctx: nw.Ctx, value: number) {
		return [value, t.u8];
	}
}
