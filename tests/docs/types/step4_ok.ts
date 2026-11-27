/*
	What Step 4 of the tutorial shows that is not in the game it builds (docs/tutorial/step4-send-and-listen.md):
	a handler written without a class, a query, a signal, and a value checked without a channel.
*/
import nw from "@rbxts/netweave";
import { handle, listen, schema } from "@rbxts/netweave/macros";
import { combat, Equip } from "shared/net";

export function listenPlainly() {
	// Nothing is annotated: `ctx` and `chosen` get their types from the declaration of `equip`.
	combat.server.equip.listen((ctx, chosen) => {
		combat.server.loadout.publish(ctx.player, { primary: 100 + chosen.slot });
	});
}

export interface Order {
	item: nw.Str<1, 24>;
	count: nw.u8<1, 99>;
}

export interface Quote {
	total: nw.u32;
}

export interface Wave {
	emote: "hello" | "thanks";
}

const anyone = nw.policy(() => () => nw.allow());

export const shop = nw.namespace("shop", {
	// A query: the client asks and waits, and the server answers. `timeout` is how many seconds the client waits.
	price: nw.query({ args: schema<Order>(), returns: schema<Quote>(), rate: 5, timeout: 5, authorize: anyone }),

	// A signal has no policy, so what arrives on it is not trusted.
	wave: nw.signal({ data: schema<Wave>(), rate: 2 }),
});

export class Shop {
	// @handle is for a query. What the method returns is the answer.
	@handle(shop.server.price)
	private price(_ctx: nw.Ctx, order: nw.Trusted<Order>): Quote {
		return { total: 10 * order.count };
	}

	// A signal's value is Untrusted: it can be read, and a parameter that wants Trusted refuses it.
	@listen(shop.server.wave)
	private wave(ctx: nw.Ctx, wave: nw.Untrusted<Wave>) {
		print(`${ctx.player.Name} says ${wave.emote}`);
	}
}

export function ask() {
	// `invoke` waits for the answer. One of the two is undefined: the answer, or why there is none.
	const [quote, failure] = shop.client.price.invoke({ item: "sword", count: 2 });
	print(quote !== undefined ? `costs ${quote.total}` : `no answer: ${failure}`);
}

// A function that changes what the server holds asks for a checked value. A table other code built does not fit.
function equipSaved(player: Player, chosen: nw.Trusted<Equip>) {
	print(`${player.Name} starts with slot ${chosen.slot}`);
}

export function restore(player: Player, row: unknown) {
	// For a value that did not arrive on a channel, such as a saved row. It is checked against the schema, and by no policy.
	const [chosen, failure] = nw.validate(schema<Equip>(), row);
	if (chosen === undefined) {
		warn(`the saved row does not fit: ${failure}`);
		return;
	}
	equipSaved(player, chosen);
}
