/*
	What Step 2 of the tutorial says does not compile (docs/tutorial/step2-declare.md), each on one line
	with a part of what TypeScript says of it. tools/check-docs.mjs holds every line to its mark.
*/
import nw from "@rbxts/netweave";
import { schema } from "@rbxts/netweave/macros";
import { Equip, Loadout } from "shared/net";
import { mayEquip } from "shared/policies";

// A command with no rate, and one with no authorize.
export const unlimited = nw.command({ data: schema<Equip>(), authorize: mayEquip }); // error: Property 'rate' is missing
export const unchecked = nw.command({ data: schema<Equip>(), rate: 5 }); // error: Property 'authorize' is missing

// An event that authorizes, and one with a rate.
export const approved = nw.event({ data: schema<Loadout>(), audience: nw.audience.owner, authorize: mayEquip }); // error: A channel that authorizes is a command or a query.
export const budgeted = nw.event({ data: schema<Loadout>(), audience: nw.audience.owner, rate: 5 }); // error: The server is the sender on this class, so there is nobody to budget.

// A key the class does not have.
export const misspelt = nw.command({ data: schema<Equip>(), rate: 5, authorize: mayEquip, maxbytes: 4 }); // error: nw.command has no `maxbytes`. Did you mean `maxBytes`?

// A type that does not say how it is carried.
export const unsized = schema<{ slot: number }>(); // error: schema<T>: slot is a number without a width; write nw.u8, nw.i16<-300, 300>, nw.f32 or nw.Quantized<0, 1, 0.25>
