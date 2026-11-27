import nw, { types as t } from "@rbxts/netweave";
import { schema } from "@rbxts/netweave/macros";

/* `t` is the import at the top and something else inside the function, so it cannot be reused. */
export const Outer = t.u8;

export function inner() {
	const t = "shadowed";
	return [t, schema<nw.u16>()];
}
