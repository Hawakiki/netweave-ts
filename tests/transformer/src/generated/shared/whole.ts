import nw, { types as t } from "@rbxts/netweave";
import * as macros from "@rbxts/netweave/macros";

/* The macros through the module, and the types import reused. */
export const Whole = [t.boolean, macros.schema<nw.Str<1, 8>>()];
