# Step 4: Send, listen, publish

**What you have at the end:** a client that sends `equip`, a server that handles it and answers on
`loadout`, and a client that hears the answer.

## The server

The code that receives is a class. A handler is a method with its channel written above it.

<!-- docs:file src/server/loadouts.ts -->
```ts
import nw from "@rbxts/netweave";
import { listen } from "@rbxts/netweave/macros";
import { combat, Equip } from "shared/net";

export class Loadouts {
	// The slot each player has equipped. Only the handler below writes to it.
	private readonly slots = new Map<Player, number>();

	// @listen makes this method the handler of `equip`. It starts receiving when the game does `new Loadouts()`.
	@listen(combat.server.equip)
	private equip(ctx: nw.Ctx, chosen: nw.Trusted<Equip>) {
		// `ctx.player` is who sent it. `chosen` is Trusted: it fits the schema, came inside the rate, and the policy allowed it.
		this.slots.set(ctx.player, chosen.slot);
		print(`${ctx.player.Name} equipped slot ${chosen.slot}`);

		// The answer. `loadout` goes to the owner of what it is published for, so this reaches the sender only.
		combat.server.loadout.publish(ctx.player, { primary: 100 + chosen.slot });
	}
}
```

<!-- docs:file src/server/main.server.ts -->
```ts
import { Loadouts } from "server/loadouts";

// The handlers of Loadouts attach when it is constructed. Construct it once: a second one raises.
new Loadouts();
```

`combat.server` is the server's view of the namespace and `combat.client` the client's. Each has
only the methods its side may call: on `equip` the server has `listen` and the client has `send`,
and on `loadout` the server has `publish` and the client has `listen`.

## The client

<!-- docs:file src/client/main.client.ts -->
```ts
import { combat } from "shared/net";

// What the server answers an `equip` with arrives here.
combat.client.loadout.listen(loadout => {
	print(`equipped primary ${loadout.primary}`);
});

// Slot 1 is inside the schema's range and the policy allows it, so the server answers.
combat.client.equip.send({ slot: 1 });

// Slot 7 is inside the schema's range, and the policy denies it on the server. Nothing comes back.
combat.client.equip.send({ slot: 7 });

// Slot 12 is outside the schema's range, so `send` raises here, before anything is sent.
const [sent, problem] = pcall(() => combat.client.equip.send({ slot: 12 }));
print(`slot 12 was ${sent ? "sent" : `not sent: ${problem}`}`);
```

## Build it, and play

<!-- docs:run -->
```sh
npx rbxtsc
rojo build --output tutorial.rbxl
```

The warnings of Steps 2 and 3 are gone, because both channels are now used from both ends. What is
printed is Rojo's:

<!-- docs:prints -->
```text
Building project 'netweave-tutorial'
Built project to tutorial.rbxl
```

Open `tutorial.rbxl` in Roblox Studio and press Play. The server prints

<!-- docs:play server -->
```text
‹your name› equipped slot 1
```

and the client

<!-- docs:play client -->
```text
slot 12 was not sent: ReplicatedStorage.rbxts_include.node_modules.@rbxts.netweave.src.codec.Serdes:665: [netweave] 12 is outside the declared range 0..9
equipped primary 101
```

Slot 1 was handled and answered. Slot 7 was denied by `ownsSlot`, so the server printed nothing for
it and the client was told nothing; reading refusals on the server is Step 5. Slot 12 never left
the client.

## Details

The rest of this page is for looking things up.

### When a handler attaches

The build turns `@listen(combat.server.equip)` into the call it stands for,
`combat.server.equip.listen((ctx, chosen) => this.equip(ctx, chosen))`, at the end of the
constructor of `Loadouts`.

- A class with handlers that nothing constructs gets a build warning.
- A channel has one handler and nothing detaches it, so the class is constructed once.
- A `static` method attaches when its class is defined, and needs no instance.
- Packets that arrived before the handler attached were kept, up to the `queueCapacity` limit, and
  are handled as it attaches.
- The parameters of the method are written out. TypeScript does not infer them from a decorator;
  the decorator checks them against the channel, and a method that does not fit is a type error.
- A handler must not be `async`.

### A handler without a class

`listen` also takes a function. The client above does that, and the server can too:

<!-- docs:excerpt tests/docs/types/step4_ok.ts -->
```ts
// Nothing is annotated: `ctx` and `chosen` get their types from the declaration of `equip`.
combat.server.equip.listen((ctx, chosen) => {
	combat.server.loadout.publish(ctx.player, { primary: 100 + chosen.slot });
});
```

A channel has one handler, written one way or the other. The build refuses a channel that has a
method under a decorator and another handler besides, and in a running game a second handler
raises however it was written.

### The other classes

What a method takes depends on the class of its channel:

| Channel | On the view | The method |
|---|---|---|
| `command` | `server` | `(ctx: nw.Ctx, value: nw.Trusted<T>) => void` |
| `intent` | `server` | `(ctx: nw.Ctx, value: T) => void` |
| `signal` | `server` | `(ctx: nw.Ctx, value: nw.Untrusted<T>) => void` |
| `query` | `server`, under `@handle` | `(ctx: nw.Ctx, args: nw.Trusted<A>) => R` |
| `state`, `event` | `client` | `(value: T) => void` |
| `replicate` | `client` | `(subject: U, value: DeepReadonly<T> \| undefined) => void` |

A query and a signal, as an example:

<!-- docs:excerpt tests/docs/types/step4_ok.ts -->
```ts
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
```

The client asks with `invoke`:

<!-- docs:excerpt tests/docs/types/step4_ok.ts -->
```ts
// `invoke` waits for the answer. One of the two is undefined: the answer, or why there is none.
const [quote, failure] = shop.client.price.invoke({ item: "sword", count: 2 });
print(quote !== undefined ? `costs ${quote.total}` : `no answer: ${failure}`);
```

### A trusted value that did not arrive on a channel

Two things produce a `nw.Trusted` value: the handler of a `command` or a `query`, and
`nw.validate`.

<!-- docs:excerpt tests/docs/types/step4_ok.ts -->
```ts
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
```

### What does not compile

<!-- docs:excerpt tests/docs/types/step4_reject.ts -->
```ts
// Each view has only what its side may do.
combat.server.equip.send({ slot: 1 }); // error: Property 'send' does not exist
combat.client.equip.listen(() => {}); // error: Property 'listen' does not exist
combat.client.loadout.publish(player, { primary: 101 }); // error: Property 'publish' does not exist
combat.server.loadout.broadcast({ primary: 101 }); // error: Property 'broadcast' does not exist

// A payload that is not the channel's.
combat.client.equip.send({ slot: "one" }); // error: Type 'string' is not assignable to type 'number'

// What a signal carries is not what a function that changes state takes.
function grant(_wave: nw.Trusted<Wave>) {}
shop.server.wave.listen((_ctx, wave) => grant(wave)); // error: is not assignable to parameter of type 'Wave & TrustedMark'

// A handler that is async.
combat.server.equip.listen(async () => {}); // error: A handler must not be async.

export class Wrong {
	// The view that sends.
	@listen(combat.client.equip) // error: @listen goes on a view that listens
	private sends(_chosen: Equip) {}

	// A signal's value, claimed as trusted.
	@listen(shop.server.wave) // error: Type 'Wave & UntrustedMark' is not assignable to type 'Wave & TrustedMark'
	private trusts(_ctx: nw.Ctx, _wave: nw.Trusted<Wave>) {}
}
```

`broadcast` exists only where the audience is everyone, and `loadout` declared `owner`.

Steps 5 to 9 are in preparation. Until then the Luau tutorial of netweave covers the same ground,
and [Coming from Luau](../from-luau.md) says how its code reads in roblox-ts.

**Back to:** [the tutorial's contents](README.md)
