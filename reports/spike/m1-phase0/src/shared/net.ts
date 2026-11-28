import nw, { types as t } from "@rbxts/netweave";
import { schema } from "@rbxts/netweave/macros";
export const p0 = nw.namespace("p0", {
	ping: nw.signal({ data: schema<{ n: number }>(), rate: 1 }),
	pong: nw.signal({ data: t.u8, rate: 1 }),
});
