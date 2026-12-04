English | [한국어](README.ko.md)

<p align="center"><img src="docs/assets/logo.svg" width="96" alt="netweave"></p>

<h1 align="center">netweave-ts</h1>

[netweave](https://github.com/Hawakiki/netweave) is a networking library for Roblox, written in
Luau. A channel is declared once, with its payload, its rate and who may send it, and both sides
are typed from that declaration. This repository is netweave for roblox-ts, as two packages: the
library with TypeScript types, and a transformer that runs in the roblox-ts build.

Try it first: [Quick start](#quick-start).

## Why

- On the server, the handler of a `command` runs only for a packet that fits the channel's schema,
  came within the sender's rate and was allowed by the policy, and it receives the value as
  `nw.Trusted<T>`. A `command` declared without `rate` or `authorize` is a type error.
- The client's `send` and the server's handler take their types from the same declaration.
- A refused packet raises no error. It becomes a record of its channel, player, stage and reason,
  which a function given to `nw.observe` receives and `nw.diagnostics()` counts.
- The build stops on a namespace that one side cannot load, on an unreliable channel that can be
  larger than a packet and on two handlers for one channel.

In return the build needs exact versions of roblox-ts and TypeScript, the transformer, and
`"incremental"` turned off.

## What a mistake looks like

`aim` is declared unreliable, and its `text` is a `string` with no upper bound. The build stops, and
prints what takes the bytes and the longest bound that fits:

<!-- docs:build tests/docs/build/oversize -->
```text
src/shared/net.ts:5:2 - error TS netweave: combat.aim is unreliable and a value of it can be 65544 bytes on the wire, over the 908 an unreliable packet may be. netweave does not send a packet over the limit
  text     string, no upper bound   up to 65537
  target   nw.u16                   2
  frame                             5
  text fits up to nw.Str<0, 900>, which makes the packet 908 bytes; or leave unreliable out
  see https://github.com/Hawakiki/netweave-ts/blob/v0.1.2/docs/reference/build-diagnostics.md#unreliable-size

5  aim: nw.intent({ data: schema<{ text: string; target: nw.u16 }>(), rate: 20, unreliable: true }),
   ~~~
```

Every error and warning of the build, with what to do about it, is in
[Build errors and warnings](docs/reference/build-diagnostics.md).

## Packages

| Package | What it is | Install as |
|---|---|---|
| [`@rbxts/netweave`](https://www.npmjs.com/package/@rbxts/netweave) | The Luau of netweave, which runs in the game, and its types | dependency |
| [`rbxts-transformer-netweave`](https://www.npmjs.com/package/rbxts-transformer-netweave) | A roblox-ts transformer: it turns payload types into schemas and handler methods into `listen` and `handle` calls, loads the declarations first in every script, and reports mistakes at build time | dev dependency |

The two are released with the same version. Install the same minor version of both, 0.1.x with 0.1.x.

## Quick start

In an empty folder:

<!-- docs:excerpt docs/tutorial/step1-install.md -->
```sh
npm init -y
npm install --save-dev --save-exact roblox-ts@3.0.0 @rbxts/compiler-types@3.0.0-types.0 @rbxts/types@1.0.963
npm install @rbxts/netweave
npm install --save-dev rbxts-transformer-netweave
```

Write `tsconfig.json` with the options roblox-ts needs, as
[Step 1 of the tutorial](docs/tutorial/step1-install.md#tsconfigjson) gives them. Then the
transformer adds `plugins`, which runs it, and `experimentalDecorators`, which `@listen` needs:

<!-- docs:excerpt docs/tutorial/step1-install.md -->
```sh
npx rbxts-transformer-netweave init
```

In a roblox-ts project you already have, such as one made with `npm create roblox-ts`, run in its
folder:

<!-- docs:excerpt docs/tutorial/step1-install.md -->
```sh
npm install @rbxts/netweave
npm install --save-dev rbxts-transformer-netweave
npx rbxts-transformer-netweave init
```

`init` also turns `"incremental"` off, and prints the `npm install` command for a package whose
version is not one the transformer runs on.

Declare the channels in a module that the server and the clients both load, `src/shared/net.ts`.
`mayEquip` is a policy, written in [Step 3 of the tutorial](docs/tutorial/step3-policies.md).

<!-- docs:excerpt examples/tutorial/src/shared/net.ts -->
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

The server receives `equip` in a method and answers. A server script starts it with `new Loadouts()`.

<!-- docs:excerpt examples/tutorial/src/server/loadouts.ts -->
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

The client sends, and hears the answer:

<!-- docs:excerpt examples/tutorial/src/client/main.client.ts -->
```ts
import { combat } from "shared/net";

// What the server answers an `equip` with arrives here.
combat.client.loadout.listen(loadout => {
	print(`equipped primary ${loadout.primary}`);
});

// Slot 1 is inside the schema's range and the policy allows it, so the server answers.
combat.client.equip.send({ slot: 1 });
```

The rest of the setup, the whole `tsconfig.json`, the Rojo project and the folder layout, is in
[Step 1 of the tutorial](docs/tutorial/step1-install.md). From there the
[tutorial](docs/tutorial/README.md) builds this game step by step, and the finished project is
[`examples/tutorial`](examples/tutorial).

## Documentation

- [Tutorial](docs/tutorial/README.md): nine steps from an empty folder, a worked example for two
  players, and the mistakes list of the Luau tutorial
- [Reference](docs/reference/README.md): the type vocabulary, build errors and warnings, settings
  and versions, known limitations
- [Coming from Luau](docs/from-luau.md)

## Status

Version 0.1.3. `@rbxts/netweave` carries netweave at commit
[`d9f6185`](https://github.com/Hawakiki/netweave/tree/d9f6185) with two patches, the fixes for
[netweave#10](https://github.com/Hawakiki/netweave/issues/10) and
[netweave#15](https://github.com/Hawakiki/netweave/issues/15). What does not work yet is in the
[known limitations](docs/reference/limitations.md).

## License

MIT ([`LICENSE`](LICENSE)). The Luau under `packages/netweave/src` is netweave's, under the same
license.

Working on this repository: [`docs/development.md`](docs/development.md), in Korean.
