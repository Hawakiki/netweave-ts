/* What Step 8 of the tutorial shows that is not in the game it builds (docs/tutorial/step8-types-and-bytes.md). */
import nw from "@rbxts/netweave";
import { schema } from "@rbxts/netweave/macros";

// One of several shapes. Comparing `tag` tells TypeScript which `value` it is.
export type Action = { tag: "move"; value: { x: nw.u8; y: nw.u8 } } | { tag: "wait"; value: nw.u8 };

export const Action = schema<Action>();

export function cost(action: Action): number {
	if (action.tag === "move") return action.value.x + action.value.y;
	return action.value;
}

export interface Shot {
	// Where the map is: each axis is a whole number from -2048 to 2048, in two bytes.
	origin: nw.Vector3<nw.i16<-2048, 2048>>;
	// A direction: a length that is not 1 is refused. Each axis is one byte here.
	aim: nw.UnitVector3<nw.Quantized<-1, 1, 0.007874015748031496>>;
	// Absent reads as 1, and 1 is not sent.
	burst: nw.Default<nw.u8<1, 8>, 1>;
	// Word characters only, 1 to 20 bytes.
	tag: nw.Str<1, 20, { charset: "%w_" }>;
}

export const Shot = schema<Shot>();
