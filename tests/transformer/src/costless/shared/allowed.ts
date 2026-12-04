import nw, { types as t } from "@rbxts/netweave";
import { absent, absentByHand, bothFlags, byKindName, counts, emptyMap, exact, exactByHand, flags, ids, none, noneTyped, parts, someIds, two, words } from "shared/schemas";

/*
	A channel for each schema of shared/schemas.ts that looks like a refused one and is not: the build
	says nothing of any of them, and the game of `costless-play` declares them all when this module
	loads and sends a value on some.
*/

const anyone = nw.policy<unknown>(() => () => nw.allow());

export const allowed = nw.namespace("allowed", {
	hash: nw.query({ args: t.boolean, returns: t.u32, rate: 5, timeout: 10, authorize: anyone }),
	report: nw.command({ data: t.struct({ passed: t.u8, failed: t.array(t.string(0, 160), 0, 8) }), rate: 5, authorize: anyone }),

	exact: nw.signal({ data: exact, rate: 5 }),
	exactByHand: nw.signal({ data: exactByHand, rate: 5 }),
	two: nw.signal({ data: two, rate: 5 }),
	absent: nw.signal({ data: absent, rate: 5 }),
	absentByHand: nw.signal({ data: absentByHand, rate: 5 }),
	flags: nw.signal({ data: flags, rate: 5 }),
	parts: nw.signal({ data: parts, rate: 5 }),
	counts: nw.signal({ data: counts, rate: 5 }),
	byKindName: nw.signal({ data: byKindName, rate: 5 }),
	ids: nw.signal({ data: ids, rate: 5 }),
	words: nw.signal({ data: words, rate: 5 }),
	none: nw.signal({ data: none, rate: 5 }),
	noneTyped: nw.signal({ data: noneTyped, rate: 5 }),
	emptyMap: nw.signal({ data: emptyMap, rate: 5 }),
	bothFlags: nw.signal({ data: bothFlags, rate: 5 }),
	someIds: nw.signal({ data: someIds, rate: 5 }),
});
