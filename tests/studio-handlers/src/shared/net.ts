import nw from "@rbxts/netweave";
import { schema } from "@rbxts/netweave/macros";
import { loaded } from "shared/log";

/*
	The place for the Studio check of PLAN-M2 (M2-S1): the game of tests/studio-macro, with everything
	that receives written as a method under `@listen` or `@handle` (server/loadouts.ts, client/hud.ts).
	It is built with the transformer; without it, it stops on the line above.
*/

loaded.push("net");

/* What netweave held packets at when this module declared: settings.ts says 512, and netweave starts at 256. */
export const capacityAtDeclare = nw.config.snapshot().limits.queueCapacity;

/* What is checked here is the transport, so every request is allowed. */
const anyone = nw.policy<unknown>(() => () => nw.allow());

/* The server's: one score per player, replicated to everyone. */
export const scores = new Map<Player, { points: number }>();

export interface Loadout {
	slot: nw.u8<0, 9>;
	item: nw.Str<1, 24>;
	kind: "tool" | "armor" | "trinket";
	charge?: nw.u16;
	at: Vector3;
	tags: nw.List<nw.Str<1, 12>, 0, 4>;
	owner: Player;
	effect: { tag: "heal"; value: nw.u8 } | { tag: "burn"; value: { perSecond: nw.u8; seconds: nw.u8 } };
	stats: Map<"power" | "speed", nw.u16>;
}

export interface Order {
	item: nw.Str<1, 24>;
	count: nw.u8<1, 99>;
}

export interface Quote {
	each: nw.u16;
	total: nw.u32;
}

export interface Report {
	passed: nw.u8;
	failed: nw.List<nw.Str<0, 160>, 0, 8>;
}

export const m2 = nw.namespace("m2", {
	/* One round trip of each class a game leans on, as in tests/studio-macro. */
	equip: nw.command({ data: schema<Loadout>(), rate: 10, authorize: anyone }),
	equipped: nw.event({ data: schema<Loadout>(), audience: nw.audience.owner }),
	price: nw.query({ args: schema<Order>(), returns: schema<Quote>(), rate: 10, timeout: 10, authorize: anyone }),
	score: nw.replicate({
		subject: schema<Player>(),
		data: schema<{ points: nw.u16 }>(),
		audience: nw.audience.everyone,
		store: nw.store.of(scores),
	}),

	/* Sent by a client right after its command, and heard by a static method: how the server knows the command is waiting. */
	ready: nw.signal({ data: schema<boolean>(), rate: 5 }),

	/* The hash the server computed, to compare with the client's own. */
	hash: nw.query({ args: schema<boolean>(), returns: schema<nw.u32>(), rate: 5, timeout: 10, authorize: anyone }),

	/* What each client found, so the server's output is the only one to read. */
	report: nw.command({ data: schema<Report>(), rate: 5, authorize: anyone }),
});
