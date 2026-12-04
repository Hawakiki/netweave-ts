# Step 3: Write a policy

**What you have at the end:** the `equip` command of Step 2 checked by two policies.

## The policies

A policy decides who may send a command. Replace the placeholder of Step 2 with this:

<!-- docs:file src/shared/policies.ts -->
```ts
import nw from "@rbxts/netweave";
import type { Equip } from "shared/net";

// Players sitting this round out. The server fills this set. On a client it stays empty, and no check runs there.
export const benched = new Set<Player>();

// A policy is two functions. The outer one runs once. The one it returns is the check:
// it runs on the server for every request, and answers with nw.allow() or nw.deny(reason).
export const playing = nw.policy(() => {
	// `unknown`, because this check does not read the request. That lets the policy go on any channel.
	return (ctx: nw.Ctx, _request: unknown) => {
		return benched.has(ctx.player) ? nw.deny("benched") : nw.allow();
	};
});

// The outer function receives what the policy is called with, as in ownsSlot({ slots: 3 }).
export const ownsSlot = nw.policy((config: { slots?: number }) => {
	const slots = config.slots ?? 3;

	// This check reads `request.slot`, so the policy goes on a channel that carries an Equip.
	return (_ctx: nw.Ctx, request: Equip) => {
		if (request.slot > slots) return nw.deny(`slot ${request.slot} is past the ${slots} this player owns`);
		return nw.allow();
	};
});

// Both have to allow, from left to right. The first one that denies ends it.
export const mayEquip = nw.all(playing, ownsSlot({ slots: 3 }));
```

`net.ts` stays as it is. It imports `mayEquip`, and `mayEquip` is now the real policy.

A request that every policy allows goes on to the handler, which Step 4 writes. A request that one
denies stops there. The reason given to `nw.deny` stays on the server and is never sent to the
client.

## Build it

<!-- docs:run -->
```sh
npx rbxtsc
```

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

The same two warnings as in Step 2. The policies are in place, and still nothing uses the
channels.

## Details

The rest of this page is for looking things up. Step 4 does not depend on it.

### What a check can see

| Field | What it is |
|---|---|
| `ctx.player` | the sender |
| `ctx.channel` | the name of the channel with its namespace, `combat.equip` |
| `ctx.now` | `os.clock()` when the packet was dispatched |
| `ctx.character`, `ctx.humanoid` | looked up the first time something reads them; `undefined` when the player has none |

`ctx` is valid until the handler returns. The record is reused for the player's next request, so
copy the fields you need to keep.

### Rules for a policy

- A check must not yield.
- The outer function runs on both sides, because both load the module. The check runs only on the
  server. A check that needs a module only the server has returns a second function beside the
  check, which netweave runs once on the server before any packet is decoded. The trading example
  will show one.
- A policy used without arguments, as `playing` is, has its outer function called with an empty
  table. That is why the fields of `config` are optional.
- `nw.allow(value)` approves and hands `value` on: the next policy and the handler receive it in
  place of the request.
- `nw.all` is not configured. Configure its members, as `ownsSlot({ slots: 3 })` does above.
- netweave has no ready-made policy that allows everything. A channel you are still working on
  takes one you wrote, as in Step 2.

### What does not compile

<!-- docs:excerpt tests/docs/types/step3_reject.ts -->
```ts
// A composition of nothing.
export const nobody = nw.all(); // error: Expected at least 1 arguments, but got 0

// A composition is not configured; its members are.
export const twice = nw.all(playing, ownsSlot)({ slots: 3 }); // error: This expression is not callable

// A policy that reads an Equip, on a channel that carries something else.
export const wrong = nw.command({ data: schema<Loadout>(), rate: 5, authorize: ownsSlot }); // error: Property 'slot' is missing in type 'Loadout'

// A verdict is not a policy.
export const verdict = nw.command({ data: schema<Equip>(), rate: 5, authorize: nw.allow() }); // error: Property '[policyOf]' is missing in type 'Verdict'

// A signal that authorizes.
export const waved = nw.signal({ data: schema<Equip>(), rate: 5, authorize: mayEquip }); // error: A channel that authorizes is a command or a query. If you need to approve it, it is a command.
```

**Next:** [Step 4: Send, listen, publish](step4-send-and-listen.md)
