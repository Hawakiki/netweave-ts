import nw from "@rbxts/netweave";
import { schema } from "@rbxts/netweave/macros";
import { mayEquip } from "shared/policies";

// What each channel carries, written as a type. `nw.u8<0, 9>` is a whole number from 0 to 9, sent as one byte.
export interface Equip {
	slot: nw.u8<0, 9>;
}

export interface Loadout {
	primary: nw.u16;
}

// A namespace holds channels. The server and the clients both load this module, so both declare the same ones.
export const combat = nw.namespace("combat", {
	// A command goes from a client to the server and changes what the server holds, so it needs a rate and a policy.
	equip: nw.command({
		data: schema<Equip>(), // the build turns the type into a schema
		rate: 5, // one player may send it five times a second
		authorize: mayEquip, // who may send it
	}),

	// An event goes from the server to clients. `owner` sends it only to the player it is published for.
	loadout: nw.event({
		data: schema<Loadout>(),
		audience: nw.audience.owner,
	}),
});
