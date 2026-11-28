# @rbxts/netweave

[netweave](https://github.com/Hawakiki/netweave) for roblox-ts: a networking library for Roblox in
which a channel is declared once, with its payload, its rate and who may send it, and both sides
are typed from that declaration.

This package is the Luau of netweave itself, at commit `d9f6185` with one patch, and TypeScript
types for it. Its companion `rbxts-transformer-netweave` runs in the roblox-ts build: it lets a
payload be written as a type and a handler as a method, loads the declarations before anything
else in every script, and reports at build time what would otherwise fail in a running game.

## Install

<!-- docs:excerpt docs/tutorial/step1-install.md -->
```sh
npm install --save-dev --save-exact roblox-ts@3.0.0 @rbxts/compiler-types@3.0.0-types.0 @rbxts/types@1.0.963
npm install @rbxts/netweave
npm install --save-dev rbxts-transformer-netweave
```

and in `compilerOptions` of `tsconfig.json`:

<!-- docs:excerpt examples/tutorial/tsconfig.json -->
```json
"experimentalDecorators": true,
"plugins": [{ "transform": "rbxts-transformer-netweave" }]
```

The versions are exact because the transformer runs on exactly TypeScript 5.5.3 and roblox-ts
3.0.0. `"incremental"` has to be off. Step 1 of the tutorial has the whole setup.

## A declaration, a server and a client

One module, which both sides load, declares the channels:

<!-- docs:excerpt examples/tutorial/src/shared/net.ts -->
```ts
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

The server handles the command in a method, and answers:

<!-- docs:excerpt examples/tutorial/src/server/loadouts.ts -->
```ts
// @listen makes this method the handler of `equip`. It starts receiving when the game does `new Loadouts()`.
@listen(combat.server.equip)
private equip(ctx: nw.Ctx, chosen: nw.Trusted<Equip>) {
	// `ctx.player` is who sent it. `chosen` is Trusted: it fits the schema, came inside the rate, and the policy allowed it.
	this.slots.set(ctx.player, chosen.slot);
	print(`${ctx.player.Name} equipped slot ${chosen.slot}`);

	// The answer. `loadout` goes to the owner of what it is published for, so this reaches the sender only.
	combat.server.loadout.publish(ctx.player, { primary: 100 + chosen.slot });
}
```

The client sends, and hears the answer:

<!-- docs:excerpt examples/tutorial/src/client/main.client.ts -->
```ts
// What the server answers an `equip` with arrives here.
combat.client.loadout.listen(loadout => {
	print(`equipped primary ${loadout.primary}`);
});

// Slot 1 is inside the schema's range and the policy allows it, so the server answers.
combat.client.equip.send({ slot: 1 });
```

The whole project is [`examples/tutorial`](https://github.com/Hawakiki/netweave-ts/tree/main/examples/tutorial) in the repository.

## Documentation

- [Tutorial](https://github.com/Hawakiki/netweave-ts/blob/main/docs/tutorial/README.md), from an empty folder
- [Reference](https://github.com/Hawakiki/netweave-ts/blob/main/docs/reference/README.md): the type vocabulary, build errors and warnings,
  settings and versions, known limitations
- [Coming from Luau](https://github.com/Hawakiki/netweave-ts/blob/main/docs/from-luau.md)

Every public name has a comment that the editor shows on hover.

## Licence

MIT. The Luau under `src` is netweave's, under the same licence.
