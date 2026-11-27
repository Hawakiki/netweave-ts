/* What Step 6 of the tutorial says does not compile (docs/tutorial/step6-replicate.md). */
import nw from "@rbxts/netweave";
import { schema } from "@rbxts/netweave/macros";
import { Purse, vault, world } from "shared/vault";

// The value a listener is given is read-only.
vault.client.inventory.listen((_id, purse) => {
	if (purse !== undefined) purse.gold = 0; // error: Cannot assign to 'gold' because it is a read-only property
});

// The server has nothing to call: the store is the only way in.
vault.server.inventory.publish(1, { hp: 1, gold: 1 }); // error: Property 'publish' does not exist

// A replicate channel has to arrive.
export const lossy = nw.replicate({ subject: schema<nw.u16>(), data: schema<Purse>(), audience: nw.audience.everyone, store: nw.store.of(world), unreliable: true }); // error: This class has to arrive.

// A store whose values are not the channel's.
export const wrong = nw.replicate({ subject: schema<nw.u16>(), data: schema<{ name: nw.Str<1, 8> }>(), audience: nw.audience.everyone, store: nw.store.of(world) }); // error: Type 'Store<number, Purse>' is not assignable to type
