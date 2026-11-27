# Step 9: Naming the types in your own code

**What you have at the end:** the chat of Step 8 working, through two functions of your own whose
parameters name netweave's types.

Inside a function given to `listen`, nothing is annotated: the types come from the declaration. A
function of your own, written elsewhere, has to say what it takes.

## The server

<!-- docs:file src/server/chat.server.ts -->
```ts
import nw from "@rbxts/netweave";
import { chat, Line } from "shared/chat";

// A function that is handed a namespace names its type with nw.Views. `chat.channels` is the declaration itself.
function announce(to: nw.Views<typeof chat.channels>, line: Line) {
	to.server.shout.broadcast(line);
}

// A handler written on its own, outside `listen`, has its parameters written out.
function relay(ctx: nw.Ctx, line: nw.Untrusted<Line>) {
	announce(chat, `${ctx.player.Name} says: ${line}`);
}

chat.server.say.listen(relay);
```

## The client

<!-- docs:file src/client/chat.client.ts -->
```ts
import { chat } from "shared/chat";

chat.client.shout.listen(line => {
	print(`heard: ${line}`);
});

chat.client.say.send("is anybody here?");
```

## Build it, and play

<!-- docs:run -->
```sh
npx rbxtsc
rojo build --output tutorial.rbxl
```

The two warnings of Step 8 are gone. Beside what it printed before, the client now prints

<!-- docs:play client -->
```text
heard: ‹your name› says: is anybody here?
```

## Details

The rest of this page is for looking things up.

### The type of a payload

With `schema<T>()` the payload has a name already: the interface or the type alias, such as `Line`
above and `Equip` in Step 2. Import it where it is needed.

A schema written by hand with `types.*` has no such name. `nw.PayloadOf` gets the type from the
schema:

<!-- docs:excerpt tests/docs/types/step9_ok.ts -->
```ts
// A schema written by hand has no interface to name. `PayloadOf` gets the type from the schema.
export const Shot = t.struct({ origin: t.vector3, seq: t.u16 });
export type Shot = nw.PayloadOf<typeof Shot>;

export function describe(shot: Shot): string {
	return `shot ${shot.seq} from ${shot.origin}`;
}
```

### Trusted and Untrusted

`nw.Trusted<T>` is what the handler of a `command` or a `query` is given, and what `nw.validate`
returns. `nw.Untrusted<T>` is what the handler of a `signal` is given. An `intent`, a `state` and
an `event` give a plain `T`.

Write `nw.Trusted<T>` on a function that changes what the server holds. A signal's value then
stops at that function, as a type error:

<!-- docs:excerpt tests/docs/types/step9_ok.ts -->
```ts
// A function that changes what the server holds asks for a checked value.
function equipFor(player: Player, chosen: nw.Trusted<Equip>) {
	print(`${player.Name} takes slot ${chosen.slot}`);
}

export function wire() {
	// A command's value is Trusted, so it goes in.
	combat.server.equip.listen((ctx, chosen) => equipFor(ctx.player, chosen));

	// A signal's value is Untrusted. Reading it is fine; `equipFor` would refuse it.
	lobby.server.wave.listen((_ctx, wave: nw.Untrusted<Wave>) => print(wave.emote));
}
```

The protection reaches as far as the annotations do. A function that takes a bare `T` accepts all
three.

### The context

`nw.Ctx` is the type of `ctx`, for a helper that reads it:

<!-- docs:excerpt tests/docs/types/step9_ok.ts -->
```ts
// A helper that reads the context of a request.
export function nameOf(ctx: nw.Ctx): string {
	return `${ctx.player.Name} on ${ctx.channel}`;
}
```

A helper is called while the handler runs. `ctx` is not kept: it is valid until the handler
returns.

### A namespace as a parameter

`nw.Views<typeof chat.channels>` is the type of what `nw.namespace` returns, as `announce` uses it
above. `chat` is passed as it is, with no cast.

The build does not follow a namespace that is passed to a function. It counts every channel of
that namespace as used, and says nothing of them.

### The rest

| Type | What it names |
|---|---|
| `nw.Rejection`, `nw.Stage` | What an observer is given, and the stage in it (Step 5). |
| `nw.Settings`, `nw.Severity` | What `nw.configure` takes, and the value of a rule. |
| `nw.Diagnostics` | What `nw.diagnostics()` returns. |
| `nw.Verdict` | What a policy's check returns. |
| `nw.Type<T>` | A schema whose payload is `T`. |

<!-- docs:excerpt tests/docs/types/step9_ok.ts -->
```ts
// The names of what `nw.configure` and `nw.diagnostics` deal in.
export const quiet: nw.Settings = { rules: { budget: "off" } };
export const level: nw.Severity = "warn";
export function total(seen: nw.Diagnostics): number {
	return seen.total;
}
```

Every public type has a comment that the editor shows on hover.

That is the last step. [A worked example: trading](example-trade.md) puts the nine steps together
in one game for two players, and [Mistakes](mistakes.md) lists what goes wrong and how each one
shows.

**Back to:** [the tutorial's contents](README.md)
