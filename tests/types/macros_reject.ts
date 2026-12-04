// netweave:expect 45
/*
	The types `schema<T>()` refuses where it is written, each with what is wrong and where (PLAN-M1 D-6).
	tests/types/macros_ok.ts is the positive half. What a type cannot refuse is the transformer's, and
	tests/transformer/src/refused has those: no type argument, a top-level any, a template literal.
*/
import nw from "@rbxts/netweave";
import { schema } from "@rbxts/netweave/macros";

// M1. A number needs a width.
schema<number>(); // netweave:reject schema<T>: T is a number without a width

// M2. Wherever it is, and the path says where.
schema<{ inner: { depth: number } }>(); // netweave:reject schema<T>: inner.depth is a number without a width

// M3. unknown has no schema.
schema<unknown>(); // netweave:reject T is unknown, which has no schema

// M4. Nor does any, inside something.
schema<{ a: any }>(); // netweave:reject a is any, which has no schema

// M5. undefined alone is not a value.
schema<undefined>(); // netweave:reject T is undefined alone

// M6. Nor is void.
schema<{ a: void }>(); // netweave:reject a is void, which has no schema

// M7. A function cannot cross the network.
schema<() => void>(); // netweave:reject T is a function

// M8. Nor can a method.
interface WithMethod {
	n: nw.u8;
	go(): void;
}
schema<WithMethod>(); // netweave:reject go is a function

// M9. A recursive type has no end to write a schema to.
interface Chain {
	value: nw.u8;
	next?: Chain;
}
schema<Chain>(); // netweave:reject is nested more than 8 deep

// M10. An index signature is a Map.
schema<Record<string, nw.u8>>(); // netweave:reject T has an index signature

// M11. A struct needs a field.
schema<{}>(); // netweave:reject T has no fields

// M12. A key is a name.
schema<{ 1: nw.u8 }>(); // netweave:reject T has a key that is not a name

// M13. A union of numbers is not an enum.
schema<1 | 2>(); // netweave:reject T is a union of numbers

// M14. Nor is a union of kinds.
schema<"a" | 1>(); // netweave:reject T is a union netweave has no schema for

// M15. Objects in a union are { tag, value }.
schema<{ x: nw.u8 } | { y: nw.u8 }>(); // netweave:reject and { tag, value } objects (a union) can be one of several

// M15b. And nothing besides.
schema<{ tag: "a"; value: nw.u8; extra: nw.u8 } | { tag: "b"; value: nw.u8 }>(); // netweave:reject are not each { tag, value }

// M16. A tag is one string literal.
schema<{ tag: string; value: nw.u8 } | { tag: "b"; value: nw.u8 }>(); // netweave:reject has a tag that is string

// M17. A union of instance classes is their common class.
schema<Part | MeshPart>(); // netweave:reject T is a union of instance classes

// M18. A union of datatypes is not one.
schema<Vector2 | Vector3>(); // netweave:reject T is a union of datatypes

// M19. A tuple is a fixed list.
schema<[nw.u8, nw.u8]>(); // netweave:reject T is a tuple

// M20. A Roblox type netweave does not carry.
schema<UDim2>(); // netweave:reject T is a Roblox type that netweave has no schema for

// M21. A default is never absent.
schema<{ a?: nw.Default<nw.u8, 5> }>(); // netweave:reject a has a default, so it is never absent

// M22. A default goes on a number with a width.
schema<nw.Default<number, 5>>(); // netweave:reject T has a default on a number without a width

// M23. A default is a literal.
schema<nw.Default<nw.u8, number>>(); // netweave:reject T has a default that is number

// M24. A default on a literal says nothing.
schema<nw.Default<"a", "a">>(); // netweave:reject T has a default on a literal

// M25. A range has both bounds.
schema<nw.u8<0>>(); // netweave:reject T has a minimum and no maximum

// M26. A bound is a literal.
schema<nw.u8<number, 9>>(); // netweave:reject T has a bound that is number

// M27. A step is a literal.
schema<nw.Quantized<0, 1, number>>(); // netweave:reject T has a step that is number

// M28. A text option is a literal.
schema<nw.Str<1, 8, { utf8: boolean }>>(); // netweave:reject T has a utf8 option that is boolean

// M29. An enum's names are literals.
schema<nw.Enum<string>>(); // netweave:reject T is an enum of string

// M30. A component is a number with a width.
schema<nw.Vector3<number>>(); // netweave:reject component is not a number with a width

// M31. A map key is looked up by value.
schema<Map<{ id: nw.u8 }, nw.u8>>(); // netweave:reject key is not a number, a string, a boolean, an enum or an instance

// M32. And is never absent.
schema<Map<nw.u8 | undefined, nw.u8>>(); // netweave:reject key may be absent

// M33. A set's elements are keys too.
schema<Set<Vector3>>(); // netweave:reject element is not a number, a string, a boolean, an enum or an instance

// M34. A list of optionals has an exact length.
schema<(nw.u8 | undefined)[]>(); // netweave:reject T holds optionals and has no exact length

// M35. A range is not an exact length.
schema<nw.List<nw.u8 | undefined, 0, 4>>(); // netweave:reject T holds optionals and has no exact length

// M36. A list's elements are checked.
schema<{ list: number[] }>(); // netweave:reject list[] is a number without a width

// M37. A type parameter has no schema until it is a type.
export function generic<T>() {
	return schema<T>(); // netweave:reject Type 'T' does not satisfy the constraint
}

// M38. Nor does a struct of an untyped value.
schema<{ a: unknown }>(); // netweave:reject a is unknown

// M39. One literal is no key: the runtime takes no literal as one, and a map keyed by one value holds one entry.
type MachineKind = "drill";
schema<{ byKind: ReadonlyMap<MachineKind, nw.u8> }>(); // netweave:reject schema<T>: byKind.key is one value, so a map keyed by it holds one entry at most; write an optional field instead, or key by nw.Enum of the name, a union of names, a number or a string

// M40. Nor is it an element of a set, in the words of a set.
schema<{ kinds: ReadonlySet<MachineKind> }>(); // netweave:reject schema<T>: kinds.element is one value, so a set of it holds one entry at most; write a boolean field instead, or hold a union of names, a number or a string

// M41. A number is one value too.
schema<Map<5, nw.u8>>(); // netweave:reject key is one value

// M42. And true.
schema<Set<true>>(); // netweave:reject element is one value

// M43. And an enum of TypeScript's with one member.
enum Tool {
	Drill = "drill",
}
schema<Map<Tool, nw.u8>>(); // netweave:reject key is one value

// M44. Wherever the map is.
schema<{ rows: { held: Set<"a"> }[] }>(); // netweave:reject rows[].held.element is one value
