import nw from "@rbxts/netweave";
import { schema } from "@rbxts/netweave/macros";

// At most 200 bytes. The bound is what lets `shout` be unreliable: an unreliable packet has a size limit.
export type Line = nw.Str<1, 200>;

export const chat = nw.namespace("chat", {
	say: nw.signal({ data: schema<Line>(), rate: 2 }),
	shout: nw.event({ data: schema<Line>(), audience: nw.audience.everyone, unreliable: true }),
});
