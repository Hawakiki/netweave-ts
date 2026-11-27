import nw, { types as t } from "@rbxts/netweave";

// X1. Under StarterPlayerScripts: the server cannot require it.
export const here = nw.namespace("here", { ping: nw.signal({ data: t.u8, rate: 1 }) }); // expect: netweave which only a client loads

// N1c. After a declaration of the same module.
nw.configure({ limits: { callsInFlight: 4 } }); // expect: netweave nw.configure comes after nw.namespace("here")
