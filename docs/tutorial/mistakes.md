# Mistakes

The Luau documentation of netweave lists ten mistakes, ranked by how quietly each fails. This page
takes the same ten, under the same numbers, and says where each stands in roblox-ts. Most are
stopped by the build or by the types, or no longer apply. The last section has five more that only a
roblox-ts project can make.

| # | The mistake | In roblox-ts |
|---|---|---|
| 1 | A namespace declared where only the server loads it | The build stops |
| 2 | An intent sent every frame | Nothing to avoid: the client sends at the declared rate |
| 3 | A server module loaded by a policy | The build stops |
| 4 | A policy reused with `any` | Nothing to avoid: type the request `unknown` |
| 5 | A handler that waits | An `async` handler is a type error. A handler that yields still compiles |
| 6 | A change to the server's state declared as a signal | Still compiles |
| 7 | Writing into a replicated value | A type error, and with a cast it raises |
| 8 | A `ctx` kept after its handler | Still compiles |
| 9 | A namespace passed to a function without a cast | Nothing to avoid: no cast is needed |
| 10 | The small ones | Four are type errors, two still compile |

## Stopped by the build

### 1. A namespace declared where only the server loads it

An admin command, kept away from clients by putting its declaration under `src/server`:

<!-- docs:file src/server/admin.ts -->
```ts
import nw from "@rbxts/netweave";
import { schema } from "@rbxts/netweave/macros";
import { playing } from "shared/policies";

export const admin = nw.namespace("admin", {
	kick: nw.command({ data: schema<Player>(), rate: 1, authorize: playing }),
});
```

<!-- docs:run fails -->
```sh
npx rbxtsc
```

<!-- docs:prints -->
```text
src/server/admin.ts:5:22 - error TS netweave: the namespace "admin" is declared in ServerScriptService.TS.admin, which only the server loads, so the two sides could never agree on the protocol. Declare it in a module both sides load, under ReplicatedStorage
  see https://github.com/Hawakiki/netweave-ts/blob/v0.1.2/docs/reference/build-diagnostics.md#namespace-place

5 export const admin = nw.namespace("admin", {
                       ~~~~~~~~~~~~~~~~~~~~~~~
6  kick: nw.command({ data: schema<Player>(), rate: 1, authorize: playing }),
  ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
7 });
  ~~

src/server/admin.ts:6:2 - warning TS netweave: admin.kick is declared and nothing uses it
  "unused" is "warn" by default; "off" turns these off, "error" stops the build on them
  see https://github.com/Hawakiki/netweave-ts/blob/v0.1.2/docs/reference/build-diagnostics.md#unused-channel

6  kick: nw.command({ data: schema<Player>(), rate: 1, authorize: playing }),
   ~~~~
```

Every channel's id depends on every namespace, so a namespace the clients do not have makes the
two sides disagree about all of them. Declare it under `src/shared` with the rest. What is kept on
the server is the policy's decision and the handler, and a client that sends `kick` without the
right is refused.

### 3. A server module loaded by a policy

A policy's outer function runs on both sides, and a shared module cannot import a server one:
roblox-ts stops the build with `Cannot import a server file from a shared or client location!`.
[The worked example](example-trade.md) shows what to write instead: the type alone is imported, and
the policy's stage takes the module from a table the server script fills.

## Stopped by the types

Each comment is part of what TypeScript says on that line.

<!-- docs:excerpt tests/docs/types/mistakes_reject.ts -->
```ts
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
```

## No longer a mistake

### 2. An intent sent every frame

The client keeps the newest value of an intent and sends at
the declared `rate`, however often `send` is called. Step 7 calls `send` three times in one frame
and the server hears once.

### 4. A policy reused with `any`

A policy that reads nothing of the request types it `unknown`
and goes on any channel. `playing` in Step 3 is one, and Step 7 puts it on a query.

### 9. A namespace passed to a function without a cast

In Luau that took the types off handlers
written earlier in the file. Here a namespace is passed as it is, and typed as
`nw.Views<typeof chat.channels>` where a function takes one. Step 9 does that.

## Still yours to avoid

These compile. The first is the one netweave cannot stop.

<!-- docs:excerpt tests/docs/types/mistakes_ok.ts -->
```ts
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
```

### 6. A change to the server's state declared as a signal

A signal needs no policy, which makes it the shortest thing to declare. Its value is `Untrusted`,
and that only helps where a function asks for `nw.Trusted<T>`. `removeFrom` above takes a plain
number, so the sale goes through unchecked.

Write `nw.Trusted<T>` on every function that changes what the server holds. The signal's value
then stops there, as the type error in the section above shows, and the channel has to become a
command with a policy.

### 5. A handler that waits

A function given to `listen` must not yield. `ctx` is valid until the handler returns and the
record is reused for the player's next request, so what the handler reads from it after waiting
may belong to another request. Copy the fields you need and `task.spawn` the slow part. When the
client needs the answer, declare a query: its handler is the one that may yield.

### 8. A `ctx` kept after its handler

The same record, read later. Keep `ctx.player` and the other fields you need, and let `ctx` go.
netweave has a check for this that runs only in Studio; `contextGuard` of `nw.configure` turns it
on and off.

### 7. Writing into a replicated value

The type stops it. A cast gets past the type, and then the write raises, because the value is
frozen. Here the client of Step 6 with such a write:

<!-- docs:file src/client/vault.client.ts -->
```ts
import { Purse, vault } from "shared/vault";

vault.client.inventory.listen((_id, purse) => {
	if (purse === undefined) return;

	// The cast gets past TypeScript. The value is frozen, so the write raises.
	const [wrote, problem] = pcall(() => {
		(purse as Purse).gold -= 1;
	});
	print(wrote ? "the write went through" : `the write raised: ${problem}`);
});
```

<!-- docs:run -->
```sh
npx rbxtsc
rojo build --output tutorial.rbxl
```

In place of the three lines of Step 6, the client prints

<!-- docs:play client -->
```text
the write raised: StarterPlayer.StarterPlayerScripts.TS.vault:15: attempt to modify a readonly table
the write raised: StarterPlayer.StarterPlayerScripts.TS.vault:15: attempt to modify a readonly table
```

The value a listener is given is what netweave applies the next change to. Copy it before
changing it, as deep as you change it.

### 10. The two small ones that compile

`invoke` yields, so it is called from code that may wait: a script's top level, a `task.spawn`, a
button's handler. Do not call it from a `RenderStepped` callback.

A bare `Vector3` is three floats with no bounds, so any position passes, however far away. Give
the axes a type, as in `nw.Vector3<nw.i16<-2048, 2048>>`, and a position off the map is refused.

## Mistakes of a roblox-ts project

These are about the build, so the Luau list has none of them. Each starts from the finished game of
Step 9.

### `incremental` left on

The roblox-ts template sets it, and Step 1 says to take it out.

<!-- docs:change tsconfig.json -->
```diff
 		"baseUrl": "src",
+		"incremental": true,
 		"experimentalDecorators": true,
```

<!-- docs:run fails -->
```sh
npx rbxtsc
```

<!-- docs:prints -->
```text
error TS netweave: rbxts-transformer-netweave cannot keep its imports right in an incremental build: roblox-ts compiles only the files that changed and what imports them, and a script it skips keeps the declarations of an older build. Set "incremental": false in tsconfig.json
  see https://github.com/Hawakiki/netweave-ts/blob/v0.1.2/docs/reference/build-diagnostics.md#incremental-build
```

### `experimentalDecorators` left out

<!-- docs:change tsconfig.json -->
```diff
 		"baseUrl": "src",
-		"experimentalDecorators": true,
 		"plugins": [{ "transform": "rbxts-transformer-netweave" }]
```

<!-- docs:run fails -->
```sh
npx rbxtsc
```

TypeScript reports every decorator of the project, with errors that do not name the option. One
line among them is netweave's, and it does:

<!-- docs:prints among -->
```text
error TS netweave: @listen and @handle of @rbxts/netweave/macros need "experimentalDecorators": true in compilerOptions of tsconfig.json: roblox-ts compiles the decorators TypeScript calls experimental, and has no types for the others
  see https://github.com/Hawakiki/netweave-ts/blob/v0.1.2/docs/reference/build-diagnostics.md#experimental-decorators
```

### The transformer not in `tsconfig.json`

Without the `plugins` entry the build succeeds and prints nothing. The mistake shows when the game
runs: the first line that imports from `@rbxts/netweave/macros` stops, on the server and on every
client, with

<!-- docs:stub -->
```text
‹name› from @rbxts/netweave/macros needs rbxts-transformer-netweave, which did not run on this build: add { "transform": "rbxts-transformer-netweave" } to compilerOptions.plugins in tsconfig.json
```

### A class with handlers that nothing constructs

The methods of a class attach when the game constructs it. Here the script of Step 7 without its
last line:

<!-- docs:change src/server/lobby.server.ts -->
```diff
 import { Lobby } from "server/lobby";
 
-new Lobby();
```

<!-- docs:run -->
```sh
npx rbxtsc
```

The build succeeds, and warns:

<!-- docs:prints -->
```text
src/server/lobby.ts:5:14 - warning TS netweave: Lobby has handlers that attach when it is constructed, and nothing in the program constructs it: write new Lobby(...) where the game starts, or make the methods static
  "unused" is "warn" by default; "off" turns these off, "error" stops the build on them
  see https://github.com/Hawakiki/netweave-ts/blob/v0.1.2/docs/reference/build-diagnostics.md#unconstructed-class

5 export class Lobby {
               ~~~~~
```

In the game, nothing would hear `aim`, `wave` or `price`.

### A command run from a folder inside the project

`rbxtsc` finds `tsconfig.json` by looking in the folders above, so it builds from anywhere inside
the project. What changes is the path in front of each diagnostic, which is from the folder the
command ran in. The same mistake as above, built from `src/server`:

<!-- docs:change src/server/lobby.server.ts -->
```diff
 import { Lobby } from "server/lobby";
 
-new Lobby();
```

<!-- docs:run -->
```sh
cd src/server && npx rbxtsc
```

<!-- docs:prints -->
```text
lobby.ts:5:14 - warning TS netweave: Lobby has handlers that attach when it is constructed, and nothing in the program constructs it: write new Lobby(...) where the game starts, or make the methods static
  "unused" is "warn" by default; "off" turns these off, "error" stops the build on them
  see https://github.com/Hawakiki/netweave-ts/blob/v0.1.2/docs/reference/build-diagnostics.md#unconstructed-class

5 export class Lobby {
               ~~~~~
```

Run the commands of a project in its own folder, the one with `package.json`, and the paths are
the ones an editor can open.
