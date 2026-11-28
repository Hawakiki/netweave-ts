import nw from "@rbxts/netweave";
import { schema } from "@rbxts/netweave/macros";

/*
	The `plain` fixture of tests/transformer with its schemas written as types. A build without the
	transformer imports the stub of the macros here, and a build with `incremental` on stops, because
	the scripts have a declaration to load.
*/
const anyone = nw.policy<unknown>(() => () => nw.allow());

export const plain = nw.namespace("plain", {
	ping: nw.command({ data: schema<{ n: nw.u8 }>(), rate: 10, authorize: anyone }),
	pong: nw.event({ data: schema<nw.u16>(), audience: nw.audience.owner }),
});
