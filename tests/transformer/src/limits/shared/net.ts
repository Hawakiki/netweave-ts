import nw, { types as t } from "@rbxts/netweave";
import { schema } from "@rbxts/netweave/macros";

/*
	Unreliable channels that can be larger than an unreliable packet may be (N2), each refused once at
	its key, between ones that cannot and say nothing. What is on the wire is the version byte, the id
	of the channel, a length where the size varies, and the payload.
*/

/* What the build cannot read is left to the runtime, which checks every send. */
const lossy = (): boolean => true;
const built = (): nw.Type<number[]> => t.array(t.u8);

export const limits = nw.namespace("limits", {
	// A client sends an intent or a signal, and here its limit is 908: 1 + 1 + 2 + (2 + 902) is 908.
	fits: nw.intent({ data: t.buffer(0, 902), rate: 1, unreliable: true }),
	over: nw.intent({ data: t.buffer(0, 903), rate: 1, unreliable: true }), // expect: netweave limits.over is unreliable and a value of it can be 909 bytes on the wire, over the 908

	// The server sends a state or an event, and settings.ts lowers its limit to 50: 1 + 1 + 1 + (1 + 46).
	snug: nw.state({ data: schema<nw.Str<0, 46>>(), audience: nw.audience.everyone, unreliable: true }),
	wide: nw.state({ data: schema<nw.Str<0, 47>>(), audience: nw.audience.everyone, unreliable: true }), // expect: netweave limits.wide is unreliable and a value of it can be 51 bytes on the wire, over the 50 an unreliable packet may be, which tests/transformer/src/limits/server/settings.ts sets
	fixed: nw.event({ data: t.struct({ at: t.cframe, on: t.boolean }), audience: nw.audience.everyone, unreliable: true }),
	long: nw.event({ data: t.array(t.vector3, 5), audience: nw.audience.everyone, unreliable: true }), // expect: netweave limits.long is unreliable and a value of it can be 62 bytes

	// Nothing says how long.
	open: nw.signal({ data: t.array(t.u8), rate: 1, unreliable: true }), // expect: netweave Something in it has no upper bound
	text: nw.signal({ data: schema<{ note: string }>(), rate: 1, unreliable: true }), // expect: netweave limits.text is unreliable

	// A map has no length to declare, and is as long as its keys are many: two here, and any number there.
	flags: nw.signal({ data: t.map(t.boolean, t.u8), rate: 1, unreliable: true }),
	kinds: nw.signal({ data: schema<Map<"a" | "b" | "c", nw.u16>>(), rate: 1, unreliable: true }),
	tags: nw.signal({ data: t.map(t.string(1, 8), t.u8), rate: 1, unreliable: true }), // expect: netweave limits.tags is unreliable

	// Not unreliable, or not for the build to say.
	reliable: nw.signal({ data: t.array(t.u8), rate: 1 }),
	unsaid: nw.signal({ data: t.array(t.u8), rate: 1, unreliable: lossy() }),
	unread: nw.signal({ data: built(), rate: 1, unreliable: true }),
});
