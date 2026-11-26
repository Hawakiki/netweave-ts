import nw, { types as t } from "@rbxts/netweave";

/* What is checked here is the transport, so every request is allowed. */
const anyone = nw.policy<unknown>(() => () => nw.allow());

/* The server's: one score per player, replicated to everyone. */
export const scores = new Map<Player, { points: number }>();

const Report = t.struct({
	passed: t.u8,
	failed: t.array(t.string(0, 160), 0, 8),
});

export const studio = nw.namespace("studio", {
	/* S2: one round trip of each class a game leans on. */
	ping: nw.command({ data: t.struct({ n: t.u8 }), rate: 10, authorize: anyone }),
	pong: nw.event({ data: t.struct({ n: t.u16, at: t.vector3 }), audience: nw.audience.owner }),
	double: nw.query({ args: t.u16, returns: t.u32, rate: 10, timeout: 10, authorize: anyone }),
	score: nw.replicate({
		subject: t.player,
		data: t.struct({ points: t.u16 }),
		audience: nw.audience.everyone,
		store: nw.store.of(scores),
	}),

	/* S3: the hash the server computed, to compare with the client's own. */
	hash: nw.query({ args: t.boolean, returns: t.u32, rate: 5, timeout: 10, authorize: anyone }),

	/* What each client found, so the server's output is the only one to read. */
	report: nw.command({ data: Report, rate: 5, authorize: anyone }),

	/* R2, measured rather than checked: an instance the client does not have, and a packet behind it. */
	lost: nw.event({ data: t.instance, audience: nw.audience.owner }),
	behind: nw.event({ data: t.u8, audience: nw.audience.owner }),
	measured: nw.command({ data: t.array(t.string(0, 160), 0, 4), rate: 5, authorize: anyone }),
});
