import { schema } from "@rbxts/netweave/macros";

/* The transformer stops the build here, so roblox-ts does not check the program itself. */
export const Score = schema(); // expect: netweave needs its type argument written
