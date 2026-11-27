import nw, { types as t } from "@rbxts/netweave";

/*
	Channels heard through `@listen` and `@handle` (PLAN-M2, criterion 7): a decorator is the `listen`
	or `handle` it stands for, where it is written, so the build warns of these channels as it would
	had the calls been written (PLAN-M1 N3), and of no other.
*/

const anyone = nw.policy<unknown>(() => () => nw.allow());
const scores = new Map<string, { points: number }>();
const everyone = nw.audience.everyone;

export const heard = nw.namespace("heard", {
	/* Heard by a decorator and sent: used from both ends. */
	both: nw.command({ data: t.u8, rate: 1, authorize: anyone }),
	asked: nw.query({ args: t.u8, returns: t.u8, rate: 1, timeout: 1, authorize: anyone }),
	told: nw.event({ data: t.u8, audience: everyone }),
	kept: nw.replicate({ subject: t.string(1, 8), data: t.struct({ points: t.u16 }), audience: everyone, store: nw.store.of(scores) }),
	fixed: nw.signal({ data: t.u8, rate: 1 }),
	idle: nw.signal({ data: t.u8, rate: 1 }),
	given: nw.signal({ data: t.u8, rate: 1 }),

	// N3d: a decorator listens, and nothing sends.
	deaf: nw.signal({ data: t.u8, rate: 1 }), // warn: netweave heard.deaf is listened to and nothing sends it

	// N3c: a decorator on the server's view, in code only a client runs.
	stray: nw.signal({ data: t.u8, rate: 1 }), // warn: netweave heard.stray is listened to on its server view only from code that runs on the client

	// N3b, as it was: sent, and no decorator and no call listens.
	shout: nw.event({ data: t.u8, audience: everyone }), // warn: netweave heard.shout is sent and nothing listens to it
});
