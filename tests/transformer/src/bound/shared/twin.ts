import nw from "@rbxts/netweave";
import { schema } from "@rbxts/netweave/macros";

/* The table of net.ts under another name: what the hand.ts files attach to, since a channel has one handler. */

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

export const combat = nw.namespace("twin", {
	fire: nw.command({ data: schema<Shot>(), rate: 10, authorize: anyone }),
	look: nw.intent({ data: schema<nw.u8>(), rate: 10 }),
	ping: nw.signal({ data: schema<Shot>(), rate: 1 }),
	nudge: nw.signal({ data: schema<nw.u8>(), rate: 1 }),
	poke: nw.signal({ data: schema<nw.u8>(), rate: 1 }),
	left: nw.signal({ data: schema<nw.u8>(), rate: 1 }),
	right: nw.signal({ data: schema<nw.u8>(), rate: 1 }),
	odd: nw.signal({ data: schema<nw.u8>(), rate: 1 }),
	typed: nw.signal({ data: schema<nw.u8>(), rate: 1 }),
	stock: nw.query({ args: schema<nw.u8>(), returns: schema<Score>(), rate: 1, timeout: 1, authorize: anyone }),
	health: nw.state({ data: schema<nw.u8>(), audience: nw.audience.owner }),
	boom: nw.event({ data: schema<Shot>(), audience: everyone }),
	board: nw.replicate({ subject: schema<nw.Str<1, 8>>(), data: schema<Score>(), audience: everyone, store: nw.store.of(scores) }),
});
