/*
	What Step 3 of the tutorial says does not compile (docs/tutorial/step3-policies.md).
*/
import nw from "@rbxts/netweave";
import { schema } from "@rbxts/netweave/macros";
import { Equip, Loadout } from "shared/net";
import { mayEquip, ownsSlot, playing } from "shared/policies";

// A composition of nothing.
export const nobody = nw.all(); // error: Expected at least 1 arguments, but got 0

// A composition is not configured; its members are.
export const twice = nw.all(playing, ownsSlot)({ slots: 3 }); // error: This expression is not callable

// A policy that reads an Equip, on a channel that carries something else.
export const wrong = nw.command({ data: schema<Loadout>(), rate: 5, authorize: ownsSlot }); // error: Property 'slot' is missing in type 'Loadout'

// A verdict is not a policy.
export const verdict = nw.command({ data: schema<Equip>(), rate: 5, authorize: nw.allow() }); // error: Property '[policyOf]' is missing in type 'Verdict'

// A signal that authorizes.
export const waved = nw.signal({ data: schema<Equip>(), rate: 5, authorize: mayEquip }); // error: A channel that authorizes is a command or a query. If you need to approve it, it is a command.
