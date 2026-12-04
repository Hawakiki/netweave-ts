import nw, { types as t } from "@rbxts/netweave";

/*
	One unreliable channel over the limit, with one part that has no upper bound, for the bound the
	build names under its error (PLAN-M4 N1, tools/check-transformer.mjs limits-play).

	tests/transformer/edge declares these channels again in Luau, under the same names and so with the
	same ids, once with that bound on `text` and once with one more, and each game is played: the first
	sends its longest value, and the second is refused at the send stage. Nothing compiles this file
	into a game. The build only reads it.
*/

const anyone = nw.policy<unknown>(() => () => nw.allow());

export const edge = nw.namespace("edge", {
	hash: nw.query({ args: t.boolean, returns: t.u32, rate: 5, timeout: 10, authorize: anyone }),
	line: nw.intent({ data: t.struct({ text: t.string, target: t.u16 }), rate: 60, unreliable: true }), // expect: netweave edge.line is unreliable and a value of it can be 65544 bytes on the wire, over the 908 an unreliable packet may be. netweave does not send a packet over the limit
	report: nw.command({ data: t.struct({ passed: t.u8, failed: t.array(t.string(0, 160), 0, 8) }), rate: 5, authorize: anyone }),
});
