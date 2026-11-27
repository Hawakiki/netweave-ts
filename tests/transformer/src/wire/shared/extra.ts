import nw, { types as t } from "@rbxts/netweave";

/*
	A second module that declares, which no file of this game imports either. Both sides have its
	namespace all the same, because the build has every script load it (PLAN-M1 D-4). Nothing can use
	it, which the build says (N3) and goes on.
*/
export const extra = nw.namespace("extra", {
	only: nw.signal({ data: t.u8, rate: 1 }), // warn: netweave extra.only is declared and nothing uses it
});
