import nw, { types as t } from "@rbxts/netweave";

/*
	Maps and sets, each made when its function is called.

	netweave raises where a map or a set is made with a key it does not take, so one written at the top
	of a module stops the module. The game of `costless-play` calls each of these and makes a channel
	of what it gets, and prints what the runtime said. The same expression is the `data` of the channel
	of the same name in shared/keyed.ts, which the game leaves out, and there the build says what it
	makes of it (tools/check-transformer.mjs `costless`, which also holds the two files to each other).

	Every export of this module is such a function, on one line, and nothing else is exported.
*/

const Kind = t.literal("drill");

// A literal as a key: what netweave 0.1.2 wrote for ReadonlyMap<"drill", nw.u8> and for ReadonlySet<"drill">.
export const literalKey = () => t.map(t.literal("drill"), t.u8);
export const literalSet = () => t.set(t.literal("drill"));
export const namedKey = () => t.map(Kind, t.boolean);
export const numberKey = () => t.map(t.literal(5), t.string(0, 8));
export const trueSet = () => t.set(t.literal(true));
export const inside = () => t.struct({ byKind: t.map(t.literal("drill"), t.u8), seq: t.u8 });
// A key and a value that cost nothing: the key is refused first, where the map is made.
export const bothLiteral = () => t.map(t.literal("a"), t.literal("b"));
// A key the types refuse too, passed as what it is not.
export const vectorKey = () => t.map(t.vector3 as unknown as nw.Type<string>, t.u8);
export const structSet = () => t.set(t.struct({ id: t.u8 }) as unknown as nw.Type<string>);
export const optionalKey = () => t.map(t.optional(t.u8) as unknown as nw.Type<number>, t.u8);

// An enum of one name is a key. A set of it is made, and refused where a channel is made of it, because its entries cost nothing.
export const enumKey = () => t.map(t.enum({ drill: true }), t.u8);
export const enumSet = () => t.set(t.enum({ drill: true }));
// A least count past the values of the key: the map is made, and refused where a channel is made of it, because no table fits it.
export const threeFlags = () => t.map(t.boolean, t.u8, 3);
export const moreNames = () => t.set(t.enum({ drill: true, saw: true }), 3, 8);
export const pastRange = () => t.struct({ bySlot: t.map(t.u8(1, 4), t.u8, 5), seq: t.u8 });
// A count the key reaches. A quantized number and a string are not counted, so any count of them is made and declared.
export const twoFlags = () => t.map(t.boolean, t.u8, 2);
export const fourSlots = () => t.map(t.u8(1, 4), t.u8, 0, 9);
export const steps = () => t.map(t.quantized(0, 1, 0.5), t.u8, 5);
export const blankKeys = () => t.map(t.string(0, 0), t.u8, 2);
// What is a key.
export const twoNames = () => t.set(t.enum({ drill: true, saw: true }));
export const literalValue = () => t.map(t.u8, t.literal("x"));
export const textSet = () => t.set(t.string(0, 8));
export const booleanKey = () => t.map(t.boolean, t.u8);
export const partKey = () => t.map(t.instance("Part"), t.u8);
