import nw, { types as t } from "@rbxts/netweave";
import { schema } from "@rbxts/netweave/macros";
import {
	blanks,
	branch,
	byHand,
	byName,
	emptied,
	fewNames,
	fives,
	fours,
	group,
	hollow,
	kinds,
	lookup,
	members,
	mixed,
	named,
	nested,
	noBytes,
	noLists,
	noMaps,
	noSets,
	noText,
	onePair,
	only,
	ranged,
	reached,
	records,
	single,
	tiles,
	tools,
	trues,
	twoBlanks,
	unrolled,
	variant,
} from "shared/schemas";

/*
	Channels netweave raises on when this module loads, each refused by the build first, once, where
	its list or its map is written (tools/check-transformer.mjs `costless`).

	The first namespace has a channel for each refused schema of shared/schemas.ts, under the schema's
	name, and its errors are on the lines of that file. The second has the declaration a game
	reported, as it was written, and then every other schema a channel has: what a query asks and
	answers, and what a replicated channel names its values with. The game of `costless-play` is this
	folder without this file and without shared/keyed.ts, which has the maps and sets refused for
	their key.
*/

const anyone = nw.policy<unknown>(() => () => nw.allow());
const everyone = nw.audience.everyone;
const stock = new Map<string, number>();

export const costless = nw.namespace("costless", {
	kinds: nw.intent({ data: kinds, rate: 5 }),
	fives: nw.intent({ data: fives, rate: 5 }),
	trues: nw.intent({ data: trues, rate: 5 }),
	tools: nw.intent({ data: tools, rate: 5 }),
	only: nw.intent({ data: only, rate: 5 }),
	blanks: nw.intent({ data: blanks, rate: 5 }),
	hollow: nw.intent({ data: hollow, rate: 5 }),
	tiles: nw.intent({ data: tiles, rate: 5 }),
	single: nw.intent({ data: single, rate: 5 }),
	fours: nw.intent({ data: fours, rate: 5 }),
	ranged: nw.intent({ data: ranged, rate: 5 }),
	nested: nw.intent({ data: nested, rate: 5 }),
	branch: nw.intent({ data: branch, rate: 5 }),
	reached: nw.intent({ data: reached, rate: 5 }),
	lookup: nw.intent({ data: lookup, rate: 5 }),
	members: nw.intent({ data: members, rate: 5 }),
	byHand: nw.intent({ data: byHand, rate: 5 }),
	named: nw.intent({ data: named, rate: 5 }),
	variant: nw.intent({ data: variant, rate: 5 }),
	noText: nw.intent({ data: noText, rate: 5 }),
	noBytes: nw.intent({ data: noBytes, rate: 5 }),
	records: nw.intent({ data: records, rate: 5 }),
	unrolled: nw.intent({ data: unrolled, rate: 5 }),
	byName: nw.intent({ data: byName, rate: 5 }),
	group: nw.intent({ data: group, rate: 5 }),
	emptied: nw.intent({ data: emptied, rate: 5 }),
	noLists: nw.intent({ data: noLists, rate: 5 }),
	noSets: nw.intent({ data: noSets, rate: 5 }),
	noMaps: nw.intent({ data: noMaps, rate: 5 }),
	onePair: nw.intent({ data: onePair, rate: 5 }),
	twoBlanks: nw.intent({ data: twoBlanks, rate: 5 }),
	fewNames: nw.intent({ data: fewNames, rate: 5 }),
	mixed: nw.intent({ data: mixed, rate: 5 }),
});

type MachineKind = "drill";

export const factory = nw.namespace("factory", {
	// The report, as the game had it.
	// | send the count itself, as nw.u16, or give the element something that tells one entry from another; a list of exact length, nw.List<T, 4>, is allowed
	machines: nw.intent({ data: schema<{ kinds: MachineKind[] }>(), rate: 5 }), // expect: netweave factory.machines: kinds is a list of MachineKind ("drill"), which costs nothing on the wire, so 2 bytes from a peer could claim 65535 entries. netweave raises on this declaration when its module loads

	// What a query asks and what it answers are schemas of the channel too, each named from its key.
	find: nw.query({
		// | send the count itself, as nw.u16, or give the element something that tells one entry from another; a list of exact length, nw.List<T, 4>, is allowed
		args: schema<{ kinds: MachineKind[] }>(), // expect: netweave factory.find: args.kinds is a list of MachineKind ("drill"), which costs nothing
		// | send the count itself, as t.u16, or give the element something that tells one entry from another; a list of exact length, t.array(x, 4), is allowed
		returns: t.array(t.literal(true)), // expect: netweave factory.find: returns is a list of t.literal(true), which costs nothing
		rate: 5,
		timeout: 10,
		authorize: anyone,
	}),
	// A server's channels, and what a replicated one names its values with.
	// | such a set has one entry at most; give the element something that tells one entry from another
	placed: nw.state({ data: schema<{ at: Set<nw.Enum<"here">> }>(), audience: everyone }), // expect: netweave factory.placed: at is a set of nw.Enum<"here">, which costs nothing
	stock: nw.replicate({
		// | send the count itself, as nw.u16, or give the element something that tells one entry from another; a list of exact length, nw.List<T, 4>, is allowed
		subject: schema<MachineKind[]>(), // expect: netweave factory.stock: subject is a list of MachineKind ("drill"), which costs nothing
		data: t.u16,
		audience: everyone,
		store: nw.store.of(stock as unknown as Map<MachineKind[], number>),
	}),
	// Two lists in one schema are two errors, each where its list is written.
	both: nw.signal({
		data: t.struct({
			// | send the count itself, as t.u16, or give the element something that tells one entry from another; a list of exact length, t.array(x, 4), is allowed
			first: t.array(t.literal("a")), // expect: netweave factory.both: first is a list of t.literal("a"), which costs nothing
			// | send the count itself, as t.u16, or give the element something that tells one entry from another; a list of exact length, t.array(x, 4), is allowed
			second: t.array(t.literal("b")), // expect: netweave factory.both: second is a list of t.literal("b"), which costs nothing
		}),
		rate: 5,
	}),

	// Not for the build to say: a schema it cannot read is left to the runtime.
	unread: nw.signal({ data: built(), rate: 5 }),
});

function built(): nw.Type<"drill"[]> {
	return t.array(t.literal("drill"));
}
