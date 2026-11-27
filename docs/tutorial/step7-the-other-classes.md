# Step 7: The other classes: intent, signal, query, state

**What you have at the end:** one channel of each remaining class, used from both ends.

## Declare them

<!-- docs:file src/shared/lobby.ts -->
```ts
import nw from "@rbxts/netweave";
import { schema } from "@rbxts/netweave/macros";
import { playing } from "shared/policies";

export interface Aim {
	yaw: nw.f32<-180, 180>;
}

export interface Wave {
	emote: "hello" | "thanks";
}

export interface Order {
	item: nw.Str<1, 24>;
	count: nw.u8<1, 99>;
}

export interface Quote {
	total: nw.u32;
}

export interface Mood {
	who: Player;
	emote: "hello" | "thanks";
}

export const lobby = nw.namespace("lobby", {
	// Input that only matters while it is new. The server is handed the newest value, at most once a tick.
	aim: nw.intent({ data: schema<Aim>(), rate: 20 }),

	// What a client says about itself. It has no policy, so the handler gets it as Untrusted.
	wave: nw.signal({ data: schema<Wave>(), rate: 2 }),

	// A question with an answer. It is authorized like a command, and `timeout` is how many seconds the client waits.
	price: nw.query({ args: schema<Order>(), returns: schema<Quote>(), rate: 5, timeout: 5, authorize: playing }),

	// The current value of something, sent each time the server publishes it. `everyone` allows `broadcast`.
	mood: nw.state({ data: schema<Mood>(), audience: nw.audience.everyone }),
});
```

## The server

<!-- docs:file src/server/lobby.ts -->
```ts
import nw from "@rbxts/netweave";
import { handle, listen } from "@rbxts/netweave/macros";
import { Aim, lobby, Order, Quote, Wave } from "shared/lobby";

export class Lobby {
	// An intent's value is a plain Aim: nobody approved it, and the server judges it itself.
	@listen(lobby.server.aim)
	private aim(ctx: nw.Ctx, aim: Aim) {
		print(`${ctx.player.Name} aims at ${aim.yaw}`);
	}

	// A signal's value is Untrusted. It can be read and passed on, and a parameter that wants Trusted refuses it.
	@listen(lobby.server.wave)
	private wave(ctx: nw.Ctx, wave: nw.Untrusted<Wave>) {
		print(`${ctx.player.Name} says ${wave.emote}`);
		lobby.server.mood.broadcast({ who: ctx.player, emote: wave.emote });
	}

	// @handle is for a query. What the method returns is the answer the client is waiting for.
	@handle(lobby.server.price)
	private price(_ctx: nw.Ctx, order: nw.Trusted<Order>): Quote {
		return { total: 10 * order.count };
	}
}
```

<!-- docs:file src/server/lobby.server.ts -->
```ts
import { Lobby } from "server/lobby";

new Lobby();
```

## The client

<!-- docs:file src/client/lobby.client.ts -->
```ts
import { lobby } from "shared/lobby";

lobby.client.mood.listen(mood => {
	print(`${mood.who.Name} feels ${mood.emote}`);
});

lobby.client.wave.send({ emote: "hello" });

// Three sends in one frame. An intent keeps the newest, so the server hears 30 and not the other two.
lobby.client.aim.send({ yaw: 10 });
lobby.client.aim.send({ yaw: 20 });
lobby.client.aim.send({ yaw: 30 });

// `invoke` waits for the answer. One of the two is undefined: the answer, or why there is none.
const [quote, failure] = lobby.client.price.invoke({ item: "sword", count: 2 });
print(quote !== undefined ? `2 swords cost ${quote.total}` : `no price: ${failure}`);
```

## Build it, and play

<!-- docs:run -->
```sh
npx rbxtsc
rojo build --output tutorial.rbxl
```

Beside what it printed before, the server now prints

<!-- docs:play server -->
```text
‹your name› says hello
‹your name› aims at 30
```

and the client

<!-- docs:play client -->
```text
‹your name› feels hello
2 swords cost 20
```

The lines of one side can come in another order.

## Details

The rest of this page is for looking things up. Step 8 does not depend on it.

### intent

For input the next value replaces: aim, movement, a held button. It takes no policy. The client
keeps the newest value and sends at the declared `rate` however often `send` is called, and the
handler runs at most once for each player in a tick, with the newest value. `unreliable: true` is
allowed.

### signal

For what a client says about itself. It takes no policy, and its value is `nw.Untrusted<T>`. The
value can be read, logged and sent on. It does not fit a parameter typed `nw.Trusted<T>`, so a
function that changes what the server holds, and says so in its parameter, cannot be handed one.
`unreliable: true` is allowed.

### query

A request that is answered. It is authorized like a command, and its handler is a method under
`@handle`, or a function given to `handle`. That handler may yield; it is the only one that may.

`timeout` is required. `invoke` yields until the answer, a refusal or the timeout, and returns
`[answer, failure]`. The failure is a code, never the policy's reason. `returns` cannot be a value
that may be absent, because `invoke` reports a failure as `undefined`. The limit `callsInFlight`
bounds how many unanswered queries one player may have.

### state and event

Both go from the server to clients with `publish(subject, value)`. A `state` is the current value
of something, sent each time it is published; an `event` is something that happened once. Both may
be `unreliable`.

### Audiences

Every class that goes from the server to clients declares an `audience`.

| Audience | Who receives |
|---|---|
| `nw.audience.everyone` | Every player. It is the only audience that also gives the channel `broadcast(value)`. |
| `nw.audience.owner` | The player the subject belongs to. A player owns itself, and a character its player. |
| `nw.audience.nearby(studs)` | Players within that distance of the subject. |
| `nw.audience.select(chooser)` | The players the function returns for the subject. It runs for every publish, so return a list the game already keeps, and an empty one for a subject it does not know. |

### A policy on more than one channel

`price` is authorized by `playing`, the policy Step 3 wrote for `equip`. It types its request
`unknown`, so it goes on any channel.

### What does not compile

<!-- docs:excerpt tests/docs/types/step7_reject.ts -->
```ts
// An intent and a signal take no policy.
export const approved = nw.intent({ data: schema<Aim>(), rate: 20, authorize: playing }); // error: A channel that authorizes is a command or a query.

// A query has a timeout, has to arrive, and cannot answer with a value that may be absent.
export const endless = nw.query({ args: schema<Order>(), returns: schema<Quote>(), rate: 5, authorize: playing }); // error: Property 'timeout' is missing
export const lossy = nw.query({ args: schema<Order>(), returns: schema<Quote>(), rate: 5, timeout: 5, authorize: playing, unreliable: true }); // error: This class has to arrive.
export const maybe = nw.query({ args: schema<Order>(), returns: schema<nw.u32 | undefined>(), rate: 5, timeout: 5, authorize: playing }); // error: A query cannot return a top-level optional

// `broadcast` is there only when the audience is everyone.
export const near = nw.state({ data: schema<Wave>(), audience: nw.audience.nearby(120) });
export const views = nw.namespace("views", { near });
views.server.near.broadcast({ emote: "hello" }); // error: Property 'broadcast' does not exist

// What a signal carries does not go where a trusted value is asked for.
function remember(_wave: nw.Trusted<Wave>) {}
lobby.server.wave.listen((_ctx, wave) => remember(wave)); // error: is not assignable to parameter of type 'Wave & TrustedMark'

export class Wrong {
	// A signal's value, claimed as trusted by a method.
	@listen(lobby.server.wave) // error: Type 'Wave & UntrustedMark' is not assignable to type 'Wave & TrustedMark'
	private trusts(_ctx: nw.Ctx, _wave: nw.Trusted<Wave>) {}
}
```

**Next:** [Step 8: Types, bytes, and what the decoder refuses](step8-types-and-bytes.md)
