import nw from "@rbxts/netweave";
import { handle, listen } from "@rbxts/netweave/macros";
import { Loadout, m2, Order, Quote, Report, scores } from "shared/net";

/*
	Everything the server receives, as methods (PLAN-M2). The static ones are attached when this module
	loads; the others when the script constructs a Loadouts, which it does late on purpose.
*/
export class Loadouts {
	/* The clients a static handler heard from, and how often one answered. */
	static readonly ready = new Set<Player>();
	static asked = 0;

	readonly equips = new Map<Player, Loadout>();
	readonly reports = new Map<Player, Report>();
	/* What happened to this object, in order: its constructor's body, then each command it was handed. */
	readonly order = new Array<string>();

	constructor(private readonly each: number) {
		this.order.push("constructor body");
	}

	@listen(m2.server.equip)
	private equip(ctx: nw.Ctx, value: nw.Trusted<Loadout>) {
		this.order.push(`equip from ${ctx.player.Name}`);
		this.equips.set(ctx.player, value);
		const score = scores.get(ctx.player);
		if (score) score.points = 11;
		m2.server.equipped.publish(ctx.player, { ...value, slot: value.slot + 1, charge: 900 });
	}

	@handle(m2.server.price)
	private price(_ctx: nw.Ctx, order: nw.Trusted<Order>): Quote {
		return { each: this.each, total: this.each * order.count };
	}

	@listen(m2.server.report)
	private report(ctx: nw.Ctx, report: nw.Trusted<Report>) {
		this.reports.set(ctx.player, report);
	}

	@listen(m2.server.ready)
	private static heard(ctx: nw.Ctx) {
		Loadouts.ready.add(ctx.player);
	}

	@handle(m2.server.hash)
	private static hash() {
		Loadouts.asked += 1;
		return nw.protocol().hash;
	}
}
