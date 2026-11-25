// netweave:expect 24
/*
	The schemas that must not type-check, one for one with the original's tests/types_reject.luau.
	tests/types/types_ok.ts is the positive half. Neither is useful without the other: a type system
	that accepts everything passes every positive test.
*/
import nw, { types as t } from "@rbxts/netweave";

const entity = t.struct({ id: t.u8, name: t.string });

// T1. A struct field's type is not interchangeable with another.
export const wrongField: nw.Type<{ id: string; name: string }> = entity; // netweave:reject to type 'Type<{ id: string; name: string; }>'

// T2. A field cannot be dropped from the payload: a schema is invariant in it.
export const missingField: nw.Type<{ id: number }> = entity; // netweave:reject to type 'Type<{ id: number; }>'

// T3. A field cannot be invented.
export const extraField: nw.Type<{ id: number; name: string; health: number }> = entity; // netweave:reject to type 'Type<{ id: number; name: string; health: number; }>'

// T4. An array's element type is checked.
export const wrongElement: nw.Type<string[]> = t.array(t.u8); // netweave:reject 'Type<number[]>' is not assignable to type 'Type<string[]>'

// T5. An optional is not the same type as its inner.
export const optionalDropped: nw.Type<number> = t.optional(t.u16); // netweave:reject 'Type<number | undefined>' is not assignable to type 'Type<number>'

// T6. An enum only admits the variants that were declared.
const weapon = t.enum({ primary: true, secondary: true });
export const undeclaredVariant: nw.Type<"primary" | "grenade"> = weapon; // netweave:reject to type 'Type<"primary" | "grenade">'

// T7. Nesting is checked all the way down.
const nested = t.struct({ entities: t.array(entity, 4) });
export const wrongNested: nw.Type<{ entities: { id: string; name: string }[] }> = nested; // netweave:reject to type 'Type<{ entities: { id: string; name: string; }[]; }>'

// T8. A struct field has to be a netweave type at all.
export const notAType = t.struct({ id: 5 }); // netweave:reject Type 'number' is not assignable to type 'AnyType'

// T9. `PayloadOf` reduces, so a payload that does not match the schema is refused.
const shot = t.struct({ seq: t.u16 });
export const mistypedPayload: t.PayloadOf<typeof shot> = { seq: "not a number" }; // netweave:reject Type 'string' is not assignable to type 'number'

// T10. `PayloadOf` takes a netweave type.
export type NotASchema = t.PayloadOf<number>; // netweave:reject 'number' does not satisfy the constraint 'AnyType'

// T11. A union branch's value has to match its tag.
const action = t.union({ move: t.struct({ x: t.u8 }), wait: t.u8 });
export const crossed: t.PayloadOf<typeof action> = { tag: "wait", value: { x: 1 } }; // netweave:reject Types of property 'value' are incompatible. Type '{ x: number; }' is not assignable to type 'number'

// T12. A `charset` is a string.
export const badSet: t.TextOptions = { charset: 5 }; // netweave:reject Type 'number' is not assignable to type 'string'

// T13. A literal is a string, a boolean or a number; a table is refused at the call.
export const tableLiteral = t.literal({}); // netweave:reject parameter of type 'Primitive'

// T14. A literal carries its singleton, so another singleton is not the same type.
const v3 = t.literal("v3");
export const otherVersion: nw.Type<"v4"> = v3; // netweave:reject 'Type<"v3">' is not assignable to type 'Type<"v4">'

// T15. A set's entries are not a map to boolean. The original's payload is `{ [E]: true }`.
export const looseSet: nw.Type<Map<string, boolean>> = t.set(t.string(1, 8)); // netweave:reject 'Type<Set<string>>' is not assignable to type 'Type<Map<string, boolean>>'

// T16. A default has to be a value of the inner type.
export const wrongDefault = t.optional(t.u8, "fast"); // netweave:reject Argument of type 'string' is not assignable to parameter of type 'number'

// T17. A table field takes no default: it would be a fresh table on every read.
export const tableDefault = t.optional(t.struct({ x: t.u8 }), 5); // netweave:reject Forbidden<"t.optional takes a default only for

// T18. A constructor's arguments are checked by type: the upper bound of a number.
export const wrongBound = t.u8(0, "b"); // netweave:reject Argument of type 'string' is not assignable to parameter of type 'number'

// T19. And the lower one.
export const wrongLow = t.u8("a", 3); // netweave:reject Argument of type 'string' is not assignable to parameter of type 'number'

// T20. A buffer's length.
export const wrongLength = t.buffer(0, "x"); // netweave:reject Argument of type 'string' is not assignable to parameter of type 'number'

// T21. A string option.
export const wrongOption = t.string(0, 5, { utf8: 1 }); // netweave:reject Type 'number' is not assignable to type 'boolean | undefined'

// T22. A vector's component is a numeric schema.
export const wrongComponent = t.vector3(t.boolean); // netweave:reject 'Type<boolean>' is not assignable to parameter of type 'Type<number>'

// T23. So is a cframe's.
export const wrongPose = t.cframe(t.boolean); // netweave:reject 'Type<boolean>' is not assignable to parameter of type 'Type<number>'

// T24. A class name is a string.
export const wrongClass = t.instance(5); // netweave:reject '5' is not assignable to parameter of type 'keyof Instances'
