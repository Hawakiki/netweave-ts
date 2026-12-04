import nw, { types as t } from "@rbxts/netweave";
import { schema } from "@rbxts/netweave/macros";

/*
	A map or a set keyed by what netweave does not take as a key: a literal, which the types of
	`types.map` and `types.set` let through, and what they refuse when it is passed as itself. And a
	map or a set declared with more entries than its key has values.

	netweave raises where such a map is made, so the module that holds one does not load. The build
	refuses each first, at the call (tools/check-transformer.mjs `costless`). The first namespace has
	the expression of each function of shared/keys.ts as the `data` of the channel of the same name,
	one channel a line, and the game of `costless-play`, which leaves this file out, asks the runtime
	about the same expressions. The second has the same keys written as types, which `schema<T>()`
	refuses where it is called.
*/

type MachineKind = "drill";
enum Tool {
	Drill = "drill",
}
const Kind = t.literal("drill");

export const keyed = nw.namespace("keyed", {
	// | write an optional field instead, or key by t.enum of the names, a number or a string
	literalKey: nw.signal({ data: t.map(t.literal("drill"), t.u8), rate: 5 }), // expect: netweave keyed.literalKey: data is a map keyed by t.literal("drill"), which is one value, so the map holds one entry at most. netweave raises on this t.map when its module loads
	// | write a boolean field instead, or hold t.enum of the names, a number or a string
	literalSet: nw.signal({ data: t.set(t.literal("drill")), rate: 5 }), // expect: netweave keyed.literalSet: data is a set of t.literal("drill"), which is one value, so the set holds one entry at most. netweave raises on this t.set when its module loads
	// | write an optional field instead, or key by t.enum of the names, a number or a string
	namedKey: nw.signal({ data: t.map(Kind, t.boolean), rate: 5 }), // expect: netweave keyed.namedKey: data is a map keyed by Kind (t.literal("drill")), which is one value
	// | write an optional field instead, or key by t.enum of the names, a number or a string
	numberKey: nw.signal({ data: t.map(t.literal(5), t.string(0, 8)), rate: 5 }), // expect: netweave keyed.numberKey: data is a map keyed by t.literal(5), which is one value
	// | write a boolean field instead, or hold t.enum of the names, a number or a string
	trueSet: nw.signal({ data: t.set(t.literal(true)), rate: 5 }), // expect: netweave keyed.trueSet: data is a set of t.literal(true), which is one value
	// | write an optional field instead, or key by t.enum of the names, a number or a string
	inside: nw.signal({ data: t.struct({ byKind: t.map(t.literal("drill"), t.u8), seq: t.u8 }), rate: 5 }), // expect: netweave keyed.inside: byKind is a map keyed by t.literal("drill"), which is one value
	// | write an optional field instead, or key by t.enum of the names, a number or a string
	bothLiteral: nw.signal({ data: t.map(t.literal("a"), t.literal("b")), rate: 5 }), // expect: netweave keyed.bothLiteral: data is a map keyed by t.literal("a"), which is one value
	// | key by an id or a name, and put the rest in the value
	vectorKey: nw.signal({ data: t.map(t.vector3 as unknown as nw.Type<string>, t.u8), rate: 5 }), // expect: netweave keyed.vectorKey: data is a map keyed by t.vector3, which is not a number, a string, a boolean, an enum or an instance, so nobody can look an entry up by it. netweave raises on this t.map when its module loads
	// | key by an id or a name, and put the rest in the value
	structSet: nw.signal({ data: t.set(t.struct({ id: t.u8 }) as unknown as nw.Type<string>), rate: 5 }), // expect: netweave keyed.structSet: data is a set of t.struct({ id: t.u8 }), which is not a number, a string, a boolean, an enum or an instance, so nobody can look an entry up by it. netweave raises on this t.set when its module loads
	// | key by an id or a name, and put the rest in the value
	optionalKey: nw.signal({ data: t.map(t.optional(t.u8) as unknown as nw.Type<number>, t.u8), rate: 5 }), // expect: netweave keyed.optionalKey: data is a map keyed by t.optional(t.u8), which is not a number

	enumKey: nw.signal({ data: t.map(t.enum({ drill: true }), t.u8), rate: 5 }),
	// | such a set has one entry at most; give the element something that tells one entry from another
	enumSet: nw.signal({ data: t.set(t.enum({ drill: true })), rate: 5 }), // expect: netweave keyed.enumSet: data is a set of t.enum({ drill: true }), which costs nothing on the wire
	// | declare 2 entries or fewer, or key by a type with more values
	threeFlags: nw.signal({ data: t.map(t.boolean, t.u8, 3), rate: 5 }), // expect: netweave keyed.threeFlags: data is a map keyed by t.boolean, which has 2 values, and is declared with at least 3 entries, so no table fits it. netweave raises on this declaration when its module loads
	// | declare 2 entries or fewer, or hold a type with more values
	moreNames: nw.signal({ data: t.set(t.enum({ drill: true, saw: true }), 3, 8), rate: 5 }), // expect: netweave keyed.moreNames: data is a set of t.enum({ drill: true, saw: true }), which has 2 values, and is declared with at least 3 entries
	// | declare 4 entries or fewer, or key by a type with more values
	pastRange: nw.signal({ data: t.struct({ bySlot: t.map(t.u8(1, 4), t.u8, 5), seq: t.u8 }), rate: 5 }), // expect: netweave keyed.pastRange: bySlot is a map keyed by t.u8(1, 4), which has 4 values, and is declared with at least 5 entries
	twoFlags: nw.signal({ data: t.map(t.boolean, t.u8, 2), rate: 5 }),
	fourSlots: nw.signal({ data: t.map(t.u8(1, 4), t.u8, 0, 9), rate: 5 }),
	steps: nw.signal({ data: t.map(t.quantized(0, 1, 0.5), t.u8, 5), rate: 5 }),
	blankKeys: nw.signal({ data: t.map(t.string(0, 0), t.u8, 2), rate: 5 }),
	twoNames: nw.signal({ data: t.set(t.enum({ drill: true, saw: true })), rate: 5 }),
	literalValue: nw.signal({ data: t.map(t.u8, t.literal("x")), rate: 5 }),
	textSet: nw.signal({ data: t.set(t.string(0, 8)), rate: 5 }),
	booleanKey: nw.signal({ data: t.map(t.boolean, t.u8), rate: 5 }),
	partKey: nw.signal({ data: t.map(t.instance("Part"), t.u8), rate: 5 }),
});

export const typed = nw.namespace("typed", {
	// The report: a set and a map of the one kind of machine. The types refuse it where it is written, and that is the error a game sees.
	report: nw.intent({ data: schema<{ kinds: ReadonlySet<MachineKind>; byKind: ReadonlyMap<MachineKind, nw.u8> }>(), rate: 5 }), // expect: TS2344

	// With the types silenced the build refuses the same types in the same words (tests/types/macros_reject.ts M39 to M43).
	// @ts-expect-error
	byKind: nw.intent({ data: schema<{ byKind: ReadonlyMap<MachineKind, nw.u8> }>(), rate: 5 }), // expect: netweave schema<T>: byKind.key is one value, so a map keyed by it holds one entry at most; write an optional field instead, or key by nw.Enum of the name, a union of names, a number or a string
	// @ts-expect-error
	kinds: nw.intent({ data: schema<{ kinds: ReadonlySet<MachineKind> }>(), rate: 5 }), // expect: netweave schema<T>: kinds.element is one value, so a set of it holds one entry at most; write a boolean field instead, or hold a union of names, a number or a string
	// @ts-expect-error
	five: nw.intent({ data: schema<Map<5, nw.u8>>(), rate: 5 }), // expect: netweave schema<T>: key is one value
	// @ts-expect-error
	yes: nw.intent({ data: schema<Set<true>>(), rate: 5 }), // expect: netweave schema<T>: element is one value
	// @ts-expect-error
	tool: nw.intent({ data: schema<Map<Tool, nw.u8>>(), rate: 5 }), // expect: netweave schema<T>: key is one value
	// @ts-expect-error
	deep: nw.intent({ data: schema<{ rows: { held: Set<MachineKind> }[] }>(), rate: 5 }), // expect: netweave schema<T>: rows[].held.element is one value
});
