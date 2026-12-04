import nw, { types as t } from "@rbxts/netweave";

export const factory = nw.namespace("factory", {
	doors: nw.intent({ data: t.struct({ open: t.map(t.boolean, t.u8, 3) }), rate: 5 }),
});
