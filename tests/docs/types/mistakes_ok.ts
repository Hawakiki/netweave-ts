/* What docs/tutorial/mistakes.md says compiles, and is a mistake all the same. */
import nw from "@rbxts/netweave";
import { schema } from "@rbxts/netweave/macros";
import { combat } from "shared/net";

interface Sale {
	itemId: nw.u16;
}

// 6. A change to what the server holds, declared as a signal so that no policy has to be written.
export const shop = nw.namespace("shop", {
	sell: nw.signal({ data: schema<Sale>(), rate: 5 }),
});

const stock = new Map<Player, Set<number>>();

// Nothing here asks for a trusted value, so nothing stops the signal's value.
function removeFrom(player: Player, itemId: number) {
	stock.get(player)?.delete(itemId);
}

export function sellCarelessly() {
	shop.server.sell.listen((ctx, sale) => removeFrom(ctx.player, sale.itemId));
}

// 5. A handler that waits. `task.wait` is not async to TypeScript, so this compiles.
export function waitInHandler() {
	combat.server.equip.listen((ctx, chosen) => {
		task.wait(1);
		print(ctx.player, chosen.slot);
	});
}

// 8. A `ctx` kept after its handler returned.
let last: nw.Ctx | undefined;
export function keepContext() {
	combat.server.equip.listen(ctx => {
		last = ctx;
	});
	task.delay(1, () => print(last?.player));
}

// 10. A position with no bounds: any three numbers pass.
export const anywhere = schema<{ at: Vector3 }>();
