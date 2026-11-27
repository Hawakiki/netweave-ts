import nw from "@rbxts/netweave";
import { schema } from "@rbxts/netweave/macros";

export interface Purse {
	hp: nw.u8;
	gold: nw.u16;
}

// The server's own table: a purse for each id. On a client it stays empty.
export const world = new Map<number, Purse>();

export const vault = nw.namespace("vault", {
	// Each client is sent what changed in the store since it last heard. The server never calls this channel.
	inventory: nw.replicate({
		subject: schema<nw.u16>(), // the type of the key
		data: schema<Purse>(), // the type of the value
		audience: nw.audience.everyone,
		store: nw.store.of(world), // where the values are read from, once a tick
	}),
});
