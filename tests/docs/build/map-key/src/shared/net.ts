import nw, { types as t } from "@rbxts/netweave";

export const factory = nw.namespace("factory", {
	counts: nw.intent({ data: t.struct({ byKind: t.map(t.literal("drill"), t.u8) }), rate: 5 }),
});
