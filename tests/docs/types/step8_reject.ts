/* What Step 8 of the tutorial says does not compile (docs/tutorial/step8-types-and-bytes.md). */
import nw from "@rbxts/netweave";
import { schema } from "@rbxts/netweave/macros";

export const half = schema<nw.u8<0>>(); // error: has a minimum and no maximum; give both bounds
export const holes = schema<(nw.u8 | undefined)[]>(); // error: holds optionals and has no exact length; write nw.List<T | undefined, 4>
export const pair = schema<[nw.u8, nw.u8]>(); // error: is a tuple, which has no schema; write nw.List<T, 3> for a fixed length
export const keyed = schema<Map<Vector3, nw.u8>>(); // error: key is not a number, a string, a boolean, an enum or an instance
export const mixed = schema<nw.u8 | string>(); // error: is a union netweave has no schema for
export const udim = schema<UDim2>(); // error: is a Roblox type that netweave has no schema for
export const twice = schema<{ a?: nw.Default<nw.u8, 5> }>(); // error: a has a default, so it is never absent; drop the ? or the | undefined
