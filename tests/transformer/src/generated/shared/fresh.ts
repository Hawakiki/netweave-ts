import { schema } from "@rbxts/netweave/macros";

/* No import of types here, and the name the transformer would pick first is taken. */
const netweaveTypes = "taken";

export const Fresh = [netweaveTypes, schema<{ a: boolean }>()];
