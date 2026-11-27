/* What docs/tutorial/mistakes.md says TypeScript refuses. */
import nw, { types as t } from "@rbxts/netweave";
import { schema } from "@rbxts/netweave/macros";
import { combat } from "shared/net";
import { Purse, vault, world } from "shared/vault";

// 5. An async handler.
combat.server.equip.listen(async () => {}); // error: A handler must not be async.

// 6. The same sale, with the function that changes state asking for a trusted value.
interface Sale {
	itemId: nw.u16;
}
export const shop = nw.namespace("shop", { sell: nw.signal({ data: schema<Sale>(), rate: 5 }) });
function removeFrom(_player: Player, _sale: nw.Trusted<Sale>) {}
shop.server.sell.listen((ctx, sale) => removeFrom(ctx.player, sale)); // error: is not assignable to parameter of type 'Sale & TrustedMark'

// 7. Writing into a replicated value.
vault.client.inventory.listen((_id, purse) => {
	if (purse !== undefined) purse.gold -= 1; // error: Cannot assign to 'gold' because it is a read-only property
});

// 10. The small ones.
export const names = t.enum(["hello"]); // error: Type 'string' is not assignable to type 'true'
export const maybe = nw.query({ args: schema<nw.u16>(), returns: schema<nw.u32 | undefined>(), rate: 5, timeout: 5, authorize: nw.policy(() => () => nw.allow()) }); // error: A query cannot return a top-level optional
export const lossy = nw.replicate({ subject: schema<nw.u16>(), data: schema<Purse>(), audience: nw.audience.everyone, store: nw.store.of(world), unreliable: true }); // error: This class has to arrive.
vault.server.inventory.publish(1, { hp: 1, gold: 1 }); // error: Property 'publish' does not exist
