import nw, { types as t } from "@rbxts/netweave";

/*
	Channels the program does not use from both ends (N3): each warned of once, at its key, and the build
	goes on. Between them are channels it does use, and at the end ones used in ways the build cannot
	follow, which it has to take for used. None of those may be warned of.
*/

const anyone = nw.policy<unknown>(() => () => nw.allow());
const scores = new Map<string, { points: number }>();
const everyone = nw.audience.everyone;

export const use = nw.namespace("use", {
	/* Used from both ends, each in its own way. */
	both: nw.command({ data: t.u8, rate: 1, authorize: anyone }),
	asked: nw.query({ args: t.u8, returns: t.u8, rate: 1, timeout: 1, authorize: anyone }),
	told: nw.event({ data: t.u8, audience: everyone }),
	star: nw.signal({ data: t.u8, rate: 1 }),
	/* Sent by its store, which is no call anybody writes: listening is all the use there is. */
	kept: nw.replicate({ subject: t.string(1, 8), data: t.struct({ points: t.u16 }), audience: everyone, store: nw.store.of(scores) }),
	/* Used from a module no script loads, so from either side as far as the build knows. */
	orphan: nw.signal({ data: t.u8, rate: 1 }),

	// N3a
	idle: nw.signal({ data: t.u8, rate: 1 }), // warn: netweave use.idle is declared and nothing uses it

	// N3b
	shout: nw.event({ data: t.u8, audience: everyone }), // warn: netweave use.shout is sent and nothing listens to it
	ask: nw.query({ args: t.u8, returns: t.u8, rate: 1, timeout: 1, authorize: anyone }), // warn: netweave use.ask is sent and nothing listens to it
	mirror: nw.replicate({ subject: t.string(1, 8), data: t.struct({ points: t.u16 }), audience: everyone, store: nw.store.of(scores) }), // warn: netweave use.mirror is replicated and no client listens to it

	// N3c
	lost: nw.event({ data: t.u8, audience: everyone }), // warn: netweave use.lost is listened to on its client view only from code that runs on the server
	stray: nw.signal({ data: t.u8, rate: 1 }), // warn: netweave use.stray is listened to on its server view only from code that runs on the client

	// N3d
	deaf: nw.signal({ data: t.u8, rate: 1 }), // warn: netweave use.deaf is listened to and nothing sends it

	/* A channel handed on, and one kept under another name: what becomes of them is not known. */
	passed: nw.signal({ data: t.u8, rate: 1 }),
	bound: nw.signal({ data: t.u8, rate: 1 }),
});

/* Namespaces the build loses sight of, whole: nothing in them is used as far as it can see. */
export const handed = nw.namespace("handed", { a: nw.signal({ data: t.u8, rate: 1 }) });
export const viewed = nw.namespace("viewed", { a: nw.signal({ data: t.u8, rate: 1 }) });
export const opened = nw.namespace("opened", { a: nw.signal({ data: t.u8, rate: 1 }) });
export const keyed = nw.namespace("keyed", { a: nw.signal({ data: t.u8, rate: 1 }) });
export const again = nw.namespace("again", { a: nw.signal({ data: t.u8, rate: 1 }) });

/* Declarations the build cannot list the channels or the uses of. */
const common = { a: nw.signal({ data: t.u8, rate: 1 }) };
export const spread = nw.namespace("spread", { ...common, b: nw.signal({ data: t.u8, rate: 1 }) });
nw.namespace("loose", { a: nw.signal({ data: t.u8, rate: 1 }) });
