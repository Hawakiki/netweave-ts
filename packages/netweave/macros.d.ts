import nw from "./index";

/*
	The macros of @rbxts/netweave-transformer (PLAN-M1 D-3). The transformer replaces each call with the
	code it stands for; a build without it gets macros.luau, which stops the game where it imports one.
*/

/**
 * The schema of `T`, written as a TypeScript type instead of with `types.*`.
 *
 * Needs `{ "transform": "@rbxts/netweave-transformer" }` in `compilerOptions.plugins` of tsconfig.json.
 */
export declare function schema<T>(): nw.Type<T>;
