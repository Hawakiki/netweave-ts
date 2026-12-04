import nw, { types as t } from "@rbxts/netweave";
import { schema } from "@rbxts/netweave/macros";

/*
	A list or a map whose entries cost nothing, and ones that look alike and are fine.

	netweave raises on the first kind where a channel is made of one, and the build has to say so
	first, at the type or the `types.*` call that says the list (tools/check-transformer.mjs
	`costless`). Each schema here is the `data` of the channel of its name: in shared/net.ts, the
	namespace `costless`, for one the build refuses, and in shared/allowed.ts for one it does not. The
	`// |` line above a refused one is the line the build prints under its error.

	Every export of this module is a schema, and nothing else is exported: the game of
	`costless-play` makes a channel of each one as it runs, and what the runtime says of each is held
	against what the build said.
*/

type MachineKind = "drill";
/* A TypeScript enum of one member is one literal. */
enum Tool {
	Drill = "drill",
}
interface Tile {
	kind: "floor";
	tag: nw.Str<0, 0>;
}
/* A list written where what it holds is a type parameter: the error is here, and names what the parameter is in the channel. */
interface Held<T> {
	// | send the count itself, as nw.u16, or give the element something that tells one entry from another; a list of exact length, nw.List<T, 4>, is allowed
	held: T[]; // expect: netweave costless.reached: held is a list of nw.Enum<"only">, which costs nothing
}
const Kind = t.literal("drill");

// Written as types -------------------------------------------------------------------------------

// The report: one kind of machine, and a list of them.
// | send the count itself, as nw.u16, or give the element something that tells one entry from another; a list of exact length, nw.List<T, 4>, is allowed
export const kinds = schema<{ kinds: MachineKind[] }>(); // expect: netweave costless.kinds: kinds is a list of MachineKind ("drill"), which costs nothing on the wire, so 2 bytes from a peer could claim 65535 entries. netweave raises on this declaration when its module loads
// The payload itself, and the other literals.
// | send the count itself, as nw.u16, or give the element something that tells one entry from another; a list of exact length, nw.List<T, 4>, is allowed
export const fives = schema<5[]>(); // expect: netweave costless.fives: data is a list of 5, which costs nothing
// | send the count itself, as nw.u16, or give the element something that tells one entry from another; a list of exact length, nw.List<T, 4>, is allowed
export const trues = schema<{ on: ReadonlyArray<true> }>(); // expect: netweave costless.trues: on is a list of true, which costs nothing
// | send the count itself, as nw.u16, or give the element something that tells one entry from another; a list of exact length, nw.List<T, 4>, is allowed
export const tools = schema<{ tools: Tool[] }>(); // expect: netweave costless.tools: tools is a list of Tool ("drill"), which costs nothing
// An enum of one name, a string and a buffer of no bytes.
// | send the count itself, as nw.u16, or give the element something that tells one entry from another; a list of exact length, nw.List<T, 4>, is allowed
export const only = schema<nw.Enum<"only">[]>(); // expect: netweave costless.only: data is a list of nw.Enum<"only">, which costs nothing
// | send the count itself, as nw.u16, or give the element something that tells one entry from another; a list of exact length, nw.List<T, 4>, is allowed
export const blanks = schema<{ blanks: nw.Str<0, 0>[] }>(); // expect: netweave costless.blanks: blanks is a list of nw.Str<0, 0>, which costs nothing
// | send the count itself, as nw.u16, or give the element something that tells one entry from another; a list of exact length, nw.List<T, 4>, is allowed
export const hollow = schema<{ hollow: nw.Buf<0, 0>[] }>(); // expect: netweave costless.hollow: hollow is a list of nw.Buf<0, 0>, which costs nothing
// A struct, a union of one branch and a list of exact length, each made of those alone.
// | send the count itself, as nw.u16, or give the element something that tells one entry from another; a list of exact length, nw.List<T, 4>, is allowed
export const tiles = schema<{ tiles: Tile[] }>(); // expect: netweave costless.tiles: tiles is a list of Tile, which costs nothing
// | send the count itself, as nw.u16, or give the element something that tells one entry from another; a list of exact length, nw.List<T, 4>, is allowed
export const single = schema<{ single: nw.Union<{ one: "x" }>[] }>(); // expect: netweave costless.single: single is a list of nw.Union<{ one: "x" }>, which costs nothing
// | send the count itself, as nw.u16, or give the element something that tells one entry from another; a list of exact length, nw.List<T, 4>, is allowed
export const fours = schema<{ fours: nw.List<"x", 4>[] }>(); // expect: netweave costless.fours: fours is a list of nw.List<"x", 4>, which costs nothing
// A length range that is not exact: the count is one byte, and says eight at most.
// | send the count itself, as nw.u16, or give the element something that tells one entry from another; a list of exact length, nw.List<T, 4>, is allowed
export const ranged = schema<{ few: nw.List<MachineKind, 0, 8> }>(); // expect: netweave costless.ranged: few is a list of MachineKind ("drill"), which costs nothing on the wire, so 1 byte from a peer could claim 8 entries.
// The way to it: through a struct, a list, an optional and a branch of a union.
// | send the count itself, as nw.u16, or give the element something that tells one entry from another; a list of exact length, nw.List<T, 4>, is allowed
export const nested = schema<{ inventory: { rows: { kinds?: MachineKind[] }[] } }>(); // expect: netweave costless.nested: inventory.rows[].kinds is a list of MachineKind ("drill"), which costs nothing
// | send the count itself, as nw.u16, or give the element something that tells one entry from another; a list of exact length, nw.List<T, 4>, is allowed
export const branch = schema<nw.Union<{ many: MachineKind[]; none: nw.u8 }>>(); // expect: netweave costless.branch: many is a list of "drill", which costs nothing
export const reached = schema<Held<nw.Enum<"only">>>();
// A map and a set, which are always counted.
// | such a map has one entry at most; give the key something that tells one entry from another
export const lookup = schema<{ lookup: Map<nw.Enum<"only">, "x"> }>(); // expect: netweave costless.lookup: lookup is a map of nw.Enum<"only"> to "x", which together cost nothing on the wire, so 2 bytes from a peer could claim 65535 entries.
// | such a set has one entry at most; give the element something that tells one entry from another
export const members = schema<{ members: Set<nw.Str<0, 0>> }>(); // expect: netweave costless.members: members is a set of nw.Str<0, 0>, which costs nothing on the wire, so 2 bytes from a peer could claim 65535 entries.

// Written with types.* ---------------------------------------------------------------------------

// | send the count itself, as t.u16, or give the element something that tells one entry from another; a list of exact length, t.array(x, 4), is allowed
export const byHand = t.struct({ kinds: t.array(t.literal("drill")) }); // expect: netweave costless.byHand: kinds is a list of t.literal("drill"), which costs nothing on the wire, so 2 bytes from a peer could claim 65535 entries. netweave raises on this declaration when its module loads
// A name for the element, and what the name stands for.
// | send the count itself, as t.u16, or give the element something that tells one entry from another; a list of exact length, t.array(x, 4), is allowed
export const named = t.array(Kind); // expect: netweave costless.named: data is a list of Kind (t.literal("drill")), which costs nothing
// | send the count itself, as t.u16, or give the element something that tells one entry from another; a list of exact length, t.array(x, 4), is allowed
export const variant = t.array(t.enum({ only: true })); // expect: netweave costless.variant: data is a list of t.enum({ only: true }), which costs nothing
// | send the count itself, as t.u16, or give the element something that tells one entry from another; a list of exact length, t.array(x, 4), is allowed
export const noText = t.array(t.string(0, 0)); // expect: netweave costless.noText: data is a list of t.string(0, 0), which costs nothing
// | send the count itself, as t.u16, or give the element something that tells one entry from another; a list of exact length, t.array(x, 4), is allowed
export const noBytes = t.array(t.buffer(0, 0), 2, 6); // expect: netweave costless.noBytes: data is a list of t.buffer(0, 0), which costs nothing on the wire, so 1 byte from a peer could claim 6 entries.
// | send the count itself, as t.u16, or give the element something that tells one entry from another; a list of exact length, t.array(x, 4), is allowed
export const records = t.array(t.struct({ e: t.enum({ x: true }), v: t.literal(1) })); // expect: netweave costless.records: data is a list of t.struct({ e: t.enum({ x: true }), v: t.literal(1) }), which costs nothing
// | send the count itself, as t.u16, or give the element something that tells one entry from another; a list of exact length, t.array(x, 4), is allowed
export const unrolled = t.array(t.array(t.literal(true), 3)); // expect: netweave costless.unrolled: data is a list of t.array(t.literal(true), 3), which costs nothing
// | such a map has one entry at most; give the key something that tells one entry from another
export const byName = t.map(t.enum({ only: true }), t.string(0, 0)); // expect: netweave costless.byName: data is a map of t.enum({ only: true }) to t.string(0, 0), which together cost nothing
// | such a set has one entry at most; give the element something that tells one entry from another
export const group = t.struct({ group: t.set(t.enum({ only: true })) }); // expect: netweave costless.group: group is a set of t.enum({ only: true }), which costs nothing
// A list, a map or a set that can only be empty costs nothing, whatever it would hold.
// | send the count itself, as nw.u16, or give the element something that tells one entry from another; a list of exact length, nw.List<T, 4>, is allowed
export const emptied = schema<{ rows: nw.List<string, 0>[] }>(); // expect: netweave costless.emptied: rows is a list of nw.List<string, 0>, which costs nothing
// | send the count itself, as t.u16, or give the element something that tells one entry from another; a list of exact length, t.array(x, 4), is allowed
export const noLists = t.array(t.array(t.string, 0)); // expect: netweave costless.noLists: data is a list of t.array(t.string, 0), which costs nothing
// | send the count itself, as t.u16, or give the element something that tells one entry from another; a list of exact length, t.array(x, 4), is allowed
export const noSets = t.array(t.set(t.u16, 0, 0)); // expect: netweave costless.noSets: data is a list of t.set(t.u16, 0, 0), which costs nothing
// | such a map has one entry at most; give the key something that tells one entry from another
export const noMaps = t.map(t.string(0, 0), t.map(t.u8, t.u8, 0)); // expect: netweave costless.noMaps: data is a map of t.string(0, 0) to t.map(t.u8, t.u8, 0), which together cost nothing on the wire, so 2 bytes from a peer could claim 65535 entries
// A map and a set of an exact count send no count, and entries that cost nothing then leave nothing at all.
// | such a map has one entry at most; give the key something that tells one entry from another
export const onePair = t.map(t.enum({ only: true }), t.literal(1), 1); // expect: netweave costless.onePair: data is a map of t.enum({ only: true }) to t.literal(1), which together cost nothing on the wire, so a map of exactly 1 entry says nothing. netweave raises on this declaration when its module loads
// | such a set has one entry at most; give the element something that tells one entry from another
export const twoBlanks = t.struct({ names: t.set(t.string(0, 0), 2) }); // expect: netweave costless.twoBlanks: names is a set of t.string(0, 0), which costs nothing on the wire, so a set of exactly 2 entries says nothing
// A count that is a range is sent, in one byte here.
// | such a set has one entry at most; give the element something that tells one entry from another
export const fewNames = t.set(t.enum({ only: true }), 0, 8); // expect: netweave costless.fewNames: data is a set of t.enum({ only: true }), which costs nothing on the wire, so 1 byte from a peer could claim 8 entries
// A type inside what is written by hand: the list is the type's.
// | send the count itself, as nw.u16, or give the element something that tells one entry from another; a list of exact length, nw.List<T, 4>, is allowed
export const mixed = t.struct({ inner: schema<MachineKind[]>(), seq: t.u8 }); // expect: netweave costless.mixed: inner is a list of MachineKind ("drill"), which costs nothing

// What netweave declares -------------------------------------------------------------------------

/* An exact length writes no count, so there is nothing for a peer to claim. */
export const exact = schema<{ kinds: nw.List<MachineKind, 4> }>();
export const exactByHand = t.array(t.literal("drill"), 4);
/* Two names take a bit to tell apart, and so does a value that may be absent. */
export const two = schema<{ kinds: ("drill" | "saw")[] }>();
export const absent = schema<{ rows: { kind?: MachineKind }[] }>();
export const absentByHand = t.array(t.struct({ kind: t.optional(t.literal("drill")) }));
/* A boolean is a flag, and an instance is carried beside the bytes. */
export const flags = schema<boolean[]>();
export const parts = schema<Part[]>();
/* A map whose key costs nothing and whose value does not, and a set whose element does. */
export const counts = schema<Map<nw.Enum<"only">, nw.u8>>();
/* The one kind of machine as a key: an enum of its name, where the name alone is refused (shared/keyed.ts). */
export const byKindName = schema<{ byKind: ReadonlyMap<nw.Enum<MachineKind>, nw.u8> }>();
export const ids = t.set(t.u8);
/* A string that may be empty and may not be. */
export const words = t.array(t.string(0, 1));
/* A list of exact length zero is nothing on the wire, with an element that takes a flag too, and nothing counts it here. */
export const none = t.struct({ flags: t.array(t.boolean, 0), seq: t.u8 });
export const noneTyped = schema<{ rows: nw.List<string, 0>; seq: nw.u8 }>();
/* A map that can only be empty is declared where no list or map counts it. */
export const emptyMap = t.map(t.u8, t.u8, 0);
/* A map and a set that say how many entries they hold: an exact count the key reaches, and a range. */
export const bothFlags = t.map(t.boolean, t.u8, 2);
export const someIds = t.set(t.u16, 0, 8);
