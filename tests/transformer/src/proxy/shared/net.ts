import nw from "@rbxts/netweave";
import { schema } from "@rbxts/netweave/macros";

/*
	A module the transformer changes: its macro becomes the types.* call it stands for. roblox-ts
	compiles it from the text the transformer printed, so this comment is as the printer indents it.
*/
interface Move {
	x: nw.u8;
	y: nw.u8;
}

const anyone = nw.policy<unknown>(() => () => nw.allow());

export const proxy = nw.namespace("proxy", {
	move: nw.command({ data: schema<Move>(), rate: 10, authorize: anyone }),
});
