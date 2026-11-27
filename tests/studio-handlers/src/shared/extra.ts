import nw from "@rbxts/netweave";
import { schema } from "@rbxts/netweave/macros";
import { loaded } from "shared/log";

/*
	A second module that declares, which no file of this game imports either. Both sides have its
	namespace all the same, because the build has every script load it (PLAN-M1 D-4). Held in no name:
	nothing can use it, and the build would say so of a namespace it can follow (N3).
*/
loaded.push("extra");

nw.namespace("extra", {
	only: nw.signal({ data: schema<nw.u8>(), rate: 1 }),
});
