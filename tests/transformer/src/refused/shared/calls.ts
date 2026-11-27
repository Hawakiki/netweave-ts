import nw from "@rbxts/netweave";
import * as macros from "@rbxts/netweave/macros";
import { schema } from "@rbxts/netweave/macros";

/*
	What the type of schema<T>() cannot refuse, so that the transformer does (X4), each once and where
	it is written. tests/types/macros_reject.ts has everything the type refuses.
*/

// X4a. No type argument, though one is inferred from where the result goes.
export const inferred: nw.Type<nw.u8> = schema(); // expect: netweave needs its type argument written

// X4b. No type argument at all.
export const nothing = schema(); // expect: netweave needs its type argument written

// X4c. any satisfies any constraint.
export const anything = schema<any>(); // expect: netweave schema<T>: T is any, which has no schema

// X4d. So does never.
export const nobody = schema<never>(); // expect: netweave schema<T>: T is never, which has no schema

// X4e. The second type argument is the first one again.
export const twice = schema<nw.u8, nw.u8>(); // expect: netweave takes one type argument

// X4f. A template literal type is a string with a shape no schema checks.
export const shaped = schema<`id-${string}`>(); // expect: netweave is a template literal type

// X4g. Inside a struct, the path says where.
export const deep = schema<{ inner: { id: `id-${string}` } }>(); // expect: netweave schema<T>: inner.id is a template literal type

// X4h. A macro is called, not passed around.
export const passed = schema; // expect: netweave is a macro, and a macro can only be called

// X4i. Nor is the module a value.
export const whole = macros; // expect: netweave @rbxts/netweave/macros is not a value

// X4j. Nor one of its macros through it, uncalled.
export const member = macros.schema; // expect: netweave is a macro, and a macro can only be called

// X4k. Not X4: a type parameter, even a constrained one, is refused by the type, and that error is the one.
export function generic<T extends nw.u8>() {
	return schema<T>(); // expect: TS2344
}
