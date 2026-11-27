import type nw from "@rbxts/netweave";
import { schema } from "@rbxts/netweave/macros";

/* Built without the transformer, this line must not run: the game stops where it imports the macro. */
print("schemas: before the first macro");

export const Score = schema<nw.u8>();
