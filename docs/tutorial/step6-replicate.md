# Step 6: Replicate a store

**What you have at the end:** a table on the server whose changes reach every client, without the
game sending anything.

## Declare it

<!-- docs:file src/shared/vault.ts -->
```ts
import nw from "@rbxts/netweave";
import { schema } from "@rbxts/netweave/macros";

export interface Purse {
	hp: nw.u8;
	gold: nw.u16;
}

// The server's own table: a purse for each id. On a client it stays empty.
export const world = new Map<number, Purse>();

export const vault = nw.namespace("vault", {
	// Each client is sent what changed in the store since it last heard. The server never calls this channel.
	inventory: nw.replicate({
		subject: schema<nw.u16>(), // the type of the key
		data: schema<Purse>(), // the type of the value
		audience: nw.audience.everyone,
		store: nw.store.of(world), // where the values are read from, once a tick
	}),
});
```

## The server writes its own table

<!-- docs:file src/server/vault.server.ts -->
```ts
import { world } from "shared/vault";

const Players = game.GetService("Players");

// Wait for a player, so that somebody is there to see the three changes below.
while (Players.GetPlayers().isEmpty()) task.wait();

// The server writes to its own table and calls nothing. netweave reads the table and sends what changed.
world.set(1, { hp: 10, gold: 500 });
task.wait(1);
world.get(1)!.gold = 480;
task.wait(1);
world.delete(1);
```

## The client listens

<!-- docs:file src/client/vault.client.ts -->
```ts
import { vault } from "shared/vault";

// The listener gets the key and the whole value, never a patch. `undefined` means the key is gone.
vault.client.inventory.listen((id, purse) => {
	if (purse === undefined) {
		print(`purse ${id} is gone`);
		return;
	}
	print(`purse ${id} holds ${purse.gold} gold`);
});
```

## Build it, and play

<!-- docs:run -->
```sh
npx rbxtsc
rojo build --output tutorial.rbxl
```

Beside what it printed before, the client now prints

<!-- docs:play client -->
```text
purse 1 holds 500 gold
purse 1 holds 480 gold
purse 1 is gone
```

over two seconds. The server prints nothing new.

The game now has two scripts on each side. The build made each of them load every declaration
before its own code, so `main.client.ts` declares `vault` too, though it never names it.

## Details

The rest of this page is for looking things up. Step 7 does not depend on it.

### The four fields

- `subject` is the type of the key. The client keeps one value for each key.
- `data` is the type of the value.
- `audience` says who sees each key.
- `store` is where the values are. `nw.store.of` takes a `Map`, or a record with string keys.
  `nw.store.charm` takes a getter that returns the map, for a Charm atom, and `nw.store.replica`
  takes a map of ReplicaService replicas.

The server's view of a `replicate` channel has no method. The store is the only way in, so nothing
can send a client a value that the store does not hold.

### What the client is given

The whole value each time, and `undefined` when the key goes away. The value is read-only to
TypeScript, and it is frozen: a write that gets past the type with a cast raises. Copy the value
before changing it, as deep as you change it.

### What it does not take

`unreliable` is a type error on a `replicate` channel: it has to arrive. Two limits of
`nw.configure` apply to it, `baselinesPerClient` and `resyncTicks`;
[Settings and versions](../reference/configuration.md) has what each bounds.

A value that holds an instance does not reach a client that cannot see the instance, one in
`ServerStorage` or one streamed out. The client refuses that change at `parse` as a
`missing instance`, and its listener keeps the value it last had for the key until a value arrives
whose instances it can all see. Prefer an id or a name to an instance that some clients may not
have.

### What does not compile

<!-- docs:excerpt tests/docs/types/step6_reject.ts -->
```ts
// The value a listener is given is read-only.
vault.client.inventory.listen((_id, purse) => {
	if (purse !== undefined) purse.gold = 0; // error: Cannot assign to 'gold' because it is a read-only property
});

// The server has nothing to call: the store is the only way in.
vault.server.inventory.publish(1, { hp: 1, gold: 1 }); // error: Property 'publish' does not exist

// A replicate channel has to arrive.
export const lossy = nw.replicate({ subject: schema<nw.u16>(), data: schema<Purse>(), audience: nw.audience.everyone, store: nw.store.of(world), unreliable: true }); // error: This class has to arrive.

// A store whose values are not the channel's.
export const wrong = nw.replicate({ subject: schema<nw.u16>(), data: schema<{ name: nw.Str<1, 8> }>(), audience: nw.audience.everyone, store: nw.store.of(world) }); // error: Type 'Store<number, Purse>' is not assignable to type
```

**Next:** [Step 7: The other classes](step7-the-other-classes.md)
