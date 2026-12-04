# Step 2: Declare a namespace

**What you have at the end:** one module, loaded by both sides, that declares two channels.

## The declaration

Channels are declared once, in a module the server and the clients both load. In the layout of
Step 1 that is `src/shared`.

<!-- docs:file src/shared/net.ts -->
```ts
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
```

`authorize` takes a policy. A policy is two functions: `nw.policy` calls the outer one once, and the
one it returns runs on the server for every packet and answers `nw.allow()` or `nw.deny(reason)`.
Step 3 writes the real one, and shows what the outer function is for. For now, a check that always
allows:

<!-- docs:file src/shared/policies.ts -->
```ts
import nw from "@rbxts/netweave";

// Allows everything, until Step 3 writes the real one.
export const mayEquip = nw.policy(() => () => nw.allow());
```

## Build it

<!-- docs:run -->
```sh
npx rbxtsc
```

The build succeeds, and prints two warnings:

<!-- docs:prints -->
```text
src/shared/net.ts:17:2 - warning TS netweave: combat.equip is declared and nothing uses it
  "unused" is "warn" by default; "off" turns these off, "error" stops the build on them
  see https://github.com/Hawakiki/netweave-ts/blob/v0.1.2/docs/reference/build-diagnostics.md#unused-channel

17  equip: nw.command({
    ~~~~~

src/shared/net.ts:24:2 - warning TS netweave: combat.loadout is declared and nothing uses it
  see https://github.com/Hawakiki/netweave-ts/blob/v0.1.2/docs/reference/build-diagnostics.md#unused-channel

24  loadout: nw.event({
    ~~~~~~~
```

They come from the transformer, and they are expected: nothing sends either channel yet, and
nothing listens. They stay through Step 3 and go away in Step 4. `"unused"` in the plugins entry
decides how loud they are, and the line under the first of them says what it is set to:
`"unused": "error"` would make them errors
([Settings and versions](../reference/configuration.md#the-plugins-entry)).

The path at the start of each is from the folder the command ran in. Run from `src/shared`, the
same build prints `net.ts:17:2`.

## Details

The rest of this page is for looking things up. Step 3 does not depend on it.

### A payload written as a type

`schema<Equip>()` is the schema of the type `Equip`. The channel's payload is `Equip` itself: the
handler receives one, and `send` takes one.

To TypeScript a `nw.u8<0, 9>` is a number, so `{ slot: 12 }` compiles. The range is checked when
the game runs: `send` raises on a value outside it, and the receiver refuses one. Step 4 shows
`send` doing that.

Some of the notations, each with the call of `types` that the build writes for it:

<!-- docs:vocabulary -->
| A type | What the build writes |
|---|---|
| `nw.u8<0, 9>` | `t.u8(0, 9)` |
| `nw.f32` | `t.f32` |
| `nw.Str<1, 16>` | `t.string(1, 16)` |
| `"secondary" \| "primary"` | `t.enum({ primary: true, secondary: true })` |
| `nw.u8 \| undefined` | `t.optional(t.u8)` |
| `nw.List<nw.Str<0, 8>, 0, 4>` | `t.array(t.string(0, 8), 0, 4)` |
| `Player` | `t.player` |

[The type vocabulary](../reference/types.md) has all of them. `t` is `types`, imported as
`import nw, { types as t } from "@rbxts/netweave"`, and a schema can also be written with it by
hand: `data: t.struct({ slot: t.u8(0, 9) })`.

### Where a namespace may be declared

Both sides have to declare the same namespaces before the first packet moves. The build sees to
it: every script that loads netweave is made to import every module that declares a namespace,
before anything the script wrote. You do not import a declaring module for that, and the order the
engine starts scripts in does not matter.

So the build has to be able to load each declaration on both sides. It stops with an error on a
declaration that is

- in a module only one side can load, such as one under `src/server` or `src/client`;
- in a script (`*.server.ts`, `*.client.ts`);
- inside a function, a block or a condition;
- under a name that is not a string literal;
- under a name another namespace already has.

`nw.configure`, which sets limits and what the console reports, is placed the same way: call it at
the top of a module of its own, and the build loads that module before the ones that declare.
[Build errors and warnings](../reference/build-diagnostics.md) has the message for each case.

### What does not compile

Each comment is part of what TypeScript says on that line. The editor shows these as you type.

<!-- docs:excerpt tests/docs/types/step2_reject.ts -->
```ts
// A command with no rate, and one with no authorize.
export const unlimited = nw.command({ data: schema<Equip>(), authorize: mayEquip }); // error: Property 'rate' is missing
export const unchecked = nw.command({ data: schema<Equip>(), rate: 5 }); // error: Property 'authorize' is missing

// An event that authorizes, and one with a rate.
export const approved = nw.event({ data: schema<Loadout>(), audience: nw.audience.owner, authorize: mayEquip }); // error: A channel that authorizes is a command or a query.
export const budgeted = nw.event({ data: schema<Loadout>(), audience: nw.audience.owner, rate: 5 }); // error: The server is the sender on this class, so there is nobody to budget.

// A key the class does not have.
export const misspelt = nw.command({ data: schema<Equip>(), rate: 5, authorize: mayEquip, maxbytes: 4 }); // error: nw.command has no `maxbytes`. Did you mean `maxBytes`?

// A type that does not say how it is carried.
export const unsized = schema<{ slot: number }>(); // error: schema<T>: slot is a number without a width; write nw.u8, nw.i16<-300, 300>, nw.f32 or nw.Quantized<0, 1, 0.25>
```

The transformer's own errors and warnings, such as the two above, appear when you build. The
editor does not show them.

**Next:** [Step 3: Write a policy](step3-policies.md)
