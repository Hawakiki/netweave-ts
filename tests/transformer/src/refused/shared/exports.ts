import { schema } from "@rbxts/netweave/macros";

/* A re-export is read at run time, and what it reads is the stub. */

// X4l. Re-exported from the module.
export { schema as again } from "@rbxts/netweave/macros"; // expect: netweave would load the stub

// X4m. Re-exported from here.
export { schema }; // expect: netweave would load the stub

// X4n. All of it.
export * from "@rbxts/netweave/macros"; // expect: netweave would load the stub
