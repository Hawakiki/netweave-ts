import nw, { types as t } from "@rbxts/netweave";

// X1. Under ServerScriptService: no client can require it.
export const secret = nw.namespace("secret", { ping: nw.signal({ data: t.u8, rate: 1 }) }); // expect: netweave which only the server loads
