import nw from "@rbxts/netweave";

// N1a. A second module that configures where both sides load it.
export const applied = nw.configure({ limits: { queueCapacity: 16 } }); // expect: netweave configures netweave when it loads too
