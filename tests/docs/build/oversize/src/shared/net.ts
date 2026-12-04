import nw from "@rbxts/netweave";
import { schema } from "@rbxts/netweave/macros";

export const combat = nw.namespace("combat", {
	aim: nw.intent({ data: schema<{ text: string; target: nw.u16 }>(), rate: 20, unreliable: true }),
});
