import nw from "./index";

/*
	The macros of rbxts-transformer-netweave (PLAN-M1 D-3). The transformer replaces each call with the
	code it stands for; a build without it gets macros.luau, which stops the game where it imports one.
*/

/**
 * The schema of `T`, written as a TypeScript type instead of with `types.*`: `schema<Equip>()` is the
 * `types.struct({ ... })` that `Equip` describes, and its payload is `Equip` itself. The vocabulary is
 * `nw.u8<0, 9>`, `nw.Str<1, 16>`, `nw.List<T, 3>`, `nw.Default<T, V>` and the rest of the types next to
 * `nw.Schemable`.
 *
 * `Checked` is `T`; it is there because a type parameter cannot be constrained by a type of itself.
 * Pass `T` alone.
 *
 * Needs `{ "transform": "rbxts-transformer-netweave" }` in `compilerOptions.plugins` of tsconfig.json.
 */
export declare function schema<T extends nw.Schemable<Checked>, Checked = T>(): nw.Type<T>;
