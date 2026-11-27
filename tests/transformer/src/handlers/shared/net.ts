import nw, { types as t } from "@rbxts/netweave";

/*
	The game `handlers-play` plays (PLAN-M2, criterion 5): every channel of it is heard by a method under
	`@listen` or `@handle`, on the server and on the client. Its schemas are written with `types`, so that
	in a build without the transformer the first thing to need it is a decorator (criterion 6).
*/

const shot = t.struct({ slot: t.u8(0, 9) });
const score = t.struct({ points: t.u16 });

export type Shot = nw.PayloadOf<typeof shot>;
export type Score = nw.PayloadOf<typeof score>;

/* What is checked here is when a handler attaches, so every request is allowed. */
const anyone = nw.policy<unknown>(() => () => nw.allow());

/* The server's: one score per player, replicated to everyone. */
export const scores = new Map<Player, Score>();

export const arena = nw.namespace("arena", {
	fire: nw.command({ data: shot, rate: 10, authorize: anyone }),
	look: nw.intent({ data: t.u8, rate: 10 }),
	stock: nw.query({ args: t.u8, returns: t.u16, rate: 5, timeout: 10, authorize: anyone }),
	over: nw.event({ data: t.u8, audience: nw.audience.everyone }),
	score: nw.replicate({ subject: t.player, data: score, audience: nw.audience.everyone, store: nw.store.of(scores) }),
});
