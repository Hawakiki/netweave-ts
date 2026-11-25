/*
	What the other `_ok` files assert with. Assigning to an annotated local is not enough: a type that
	collapsed to `any` fits every annotation, so every positive test would pass while nothing is checked.
	These compare for identity, and `any` is identical to nothing else.
*/
import nw from "@rbxts/netweave";

/** Whether `A` and `B` are the same type, `any` and `unknown` and modifiers included. */
export type Equal<A, B> = (<X>() => X extends A ? 1 : 2) extends <X>() => X extends B ? 1 : 2 ? true : false;

/** `same<typeof value, Expected>(true)`. */
export function same<A, B>(_equal: Equal<A, B>) {}

/** `carries<Expected>()(schema, true)`: the payload of a schema written in place. */
export function carries<T>() {
	return <D extends nw.Type<any>>(_schema: D, _equal: Equal<nw.PayloadOf<D>, T>) => {};
}

// The instrument itself, because one that says yes to everything proves nothing.
same<Equal<number, number>, true>(true);
same<Equal<any, number>, false>(true);
same<Equal<number, any>, false>(true);
same<Equal<unknown, number>, false>(true);
same<Equal<any, unknown>, false>(true);
same<Equal<never, any>, false>(true);
same<Equal<{ a: any }, { a: number }>, false>(true);
same<Equal<{ a: number }, { readonly a: number }>, false>(true);
same<Equal<{ a?: number }, { a: number | undefined }>, false>(true);
same<Equal<any[], number[]>, false>(true);
same<Equal<(value: any) => void, (value: number) => void>, false>(true);
same<Equal<nw.Type<any>, nw.Type<number>>, false>(true);
same<Equal<nw.PayloadOf<nw.Type<any>>, number>, false>(true);
