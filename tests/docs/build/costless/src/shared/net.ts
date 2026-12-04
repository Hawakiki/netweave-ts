import nw from "@rbxts/netweave";
import { schema } from "@rbxts/netweave/macros";

type MachineKind = "drill";

export const factory = nw.namespace("factory", {
	machines: nw.intent({ data: schema<{ kinds: MachineKind[] }>(), rate: 5 }),
});
