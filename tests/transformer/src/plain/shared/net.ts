import nw, { types as t } from "@rbxts/netweave";

/* Ordinary netweave, with nothing for the transformer to change. */
const anyone = nw.policy<unknown>(() => () => nw.allow());

export const plain = nw.namespace("plain", {
	ping: nw.command({ data: t.struct({ n: t.u8 }), rate: 10, authorize: anyone }),
	pong: nw.event({ data: t.u16, audience: nw.audience.owner }),
});
