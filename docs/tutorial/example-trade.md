# A worked example: trading

A trade between two players, with everything the nine steps covered in one game: an offer that has
to be affordable, a decision only the other player may make, a live view of the open trade, a
price lookup, a pointer and an emote. The project is [`examples/trade`](../../examples/trade).

Set up an empty project as [Step 1](step1-install.md) says: the same commands, `tsconfig.json` and
`default.project.json`. Then add five files.

## The declaration

<!-- docs:file src/shared/trade.ts -->
```ts
import nw from "@rbxts/netweave";
import { schema } from "@rbxts/netweave/macros";
import type { Wallet } from "server/wallet";

const Players = game.GetService("Players");

// A player is named by id in everything that is sent or stored, and not by the Player instance:
// an instance of a player who has left does not exist on the other side.
// The id is signed, because the players of a local test in Studio have negative ids.
export type UserId = nw.i53;

export interface Offer {
	to: UserId;
	items: nw.List<nw.u16, 1, 8>;
	gold: nw.u32<0, 1000000>;
}

export interface Decision {
	tradeId: nw.u16;
	accept: boolean;
}

export interface Pending {
	from: UserId;
	to: UserId;
	gold: nw.u32<0, 1000000>;
	state: "offered" | "accepted" | "declined";
}

// Every open trade, by its id. The server writes to it; a client's copy stays empty.
export const pending = new Map<number, Pending>();

// What only the server has. The server script puts the wallet here before the first packet arrives.
export const server: { wallet?: Wallet } = {};

export function nameOf(userId: number): string {
	return Players.GetPlayerByUserId(userId)?.Name ?? "a player who left";
}

// The players of a trade who are still here. An id this does not know reaches nobody.
function partiesOf(tradeId: unknown): Player[] {
	const open = pending.get(tradeId as number);
	const here = new Array<Player>();
	if (open === undefined) return here;
	for (const userId of [open.from, open.to]) {
		const player = Players.GetPlayerByUserId(userId);
		if (player) here.push(player);
	}
	return here;
}

const alive = nw.policy(() => (ctx: nw.Ctx, _request: unknown) => {
	return ctx.humanoid !== undefined ? nw.allow() : nw.deny("dead");
});

const notSelf = nw.policy(() => (ctx: nw.Ctx, offer: Offer) => {
	return offer.to === ctx.player.UserId ? nw.deny("cannot trade with yourself") : nw.allow();
});

// The check needs the wallet, which is a server module, and this file is loaded by clients too.
// So the policy returns a second function, a stage: netweave runs it once on the server, before any
// packet is decoded, and never on a client.
const canAfford = nw.policy(() => {
	let wallet: Wallet | undefined;

	return $tuple(
		(ctx: nw.Ctx, offer: Offer) => {
			const held = wallet!.goldOf(ctx.player.UserId);
			return held < offer.gold ? nw.deny(`offers ${offer.gold} gold and holds ${held}`) : nw.allow();
		},
		() => {
			wallet = server.wallet ?? error("the server script has to set server.wallet before the first packet");
		},
	);
});

// A decision that needs the game's state: only the player the offer went to may decide, and only while it is open.
const party = nw.policy(() => (ctx: nw.Ctx, decision: Decision) => {
	const open = pending.get(decision.tradeId);
	if (open === undefined || open.to !== ctx.player.UserId || open.state !== "offered") {
		return nw.deny("not this player's open offer");
	}
	return nw.allow();
});

export const trade = nw.namespace("trade", {
	offer: nw.command({ data: schema<Offer>(), rate: 1, authorize: nw.all(alive, notSelf, canAfford) }),
	decide: nw.command({ data: schema<Decision>(), rate: 2, authorize: nw.all(alive, party) }),

	// The slot the pointer is over, many times a second. Only the newest matters, and a lost one costs nothing.
	hover: nw.intent({ data: schema<{ slot: nw.u8<0, 7> }>(), rate: 20, unreliable: true }),
	wave: nw.signal({ data: schema<"hello" | "thanks" | "no">(), rate: 1 }),
	priceOf: nw.query({ args: schema<nw.u16>(), returns: schema<nw.u32<0, 1000000>>(), rate: 5, timeout: 5, authorize: alive }),

	// Published for the player who receives the offer, so `owner` sends it to that player.
	incoming: nw.event({ data: schema<{ tradeId: nw.u16; from: UserId }>(), audience: nw.audience.owner }),
	// Published for a trade id. `select` turns the id into the two players it concerns.
	resolved: nw.event({ data: schema<{ tradeId: nw.u16; accepted: boolean }>(), audience: nw.audience.select(partiesOf) }),
	pending: nw.replicate({
		subject: schema<nw.u16>(),
		data: schema<Pending>(),
		audience: nw.audience.select(partiesOf),
		store: nw.store.of(pending),
	}),
});
```

## The server

The wallet is a module only the server has.

<!-- docs:file src/server/wallet.ts -->
```ts
// A server module: the gold each player holds, by the player's id. Clients never load it.
const gold = new Map<number, number>();

export interface Wallet {
	goldOf: (userId: number) => number;
	transfer: (from: number, to: number, amount: number) => void;
}

export const wallet: Wallet = {
	goldOf: userId => gold.get(userId) ?? 1000,

	transfer: (from, to, amount) => {
		gold.set(from, wallet.goldOf(from) - amount);
		gold.set(to, wallet.goldOf(to) + amount);
	},
};
```

<!-- docs:file src/server/trades.ts -->
```ts
import nw from "@rbxts/netweave";
import { handle, listen } from "@rbxts/netweave/macros";
import { wallet } from "server/wallet";
import { Decision, nameOf, Offer, pending, trade } from "shared/trade";

const Players = game.GetService("Players");

export class Trades {
	private nextId = 0;

	@listen(trade.server.offer)
	private offer(ctx: nw.Ctx, offer: nw.Trusted<Offer>) {
		// The id passed the policies. The player it names may have left since it was sent.
		const target = Players.GetPlayerByUserId(offer.to);
		if (target === undefined) return;

		this.nextId += 1;
		pending.set(this.nextId, { from: ctx.player.UserId, to: offer.to, gold: offer.gold, state: "offered" });
		print(`trade ${this.nextId}: ${ctx.player.Name} offers ${target.Name} ${offer.gold} gold`);

		// The details reach both players through `pending`, on the next tick. This only rings the bell.
		trade.server.incoming.publish(target, { tradeId: this.nextId, from: ctx.player.UserId });
	}

	@listen(trade.server.decide)
	private decide(_ctx: nw.Ctx, decision: nw.Trusted<Decision>) {
		// The policy `party` already made sure the sender is the one the offer went to, and that it is open.
		const open = pending.get(decision.tradeId)!;
		open.state = decision.accept ? "accepted" : "declined";
		if (decision.accept) wallet.transfer(open.from, open.to, open.gold);
		print(`trade ${decision.tradeId}: ${open.state}, ${nameOf(open.from)} now holds ${wallet.goldOf(open.from)}`);

		trade.server.resolved.publish(decision.tradeId, { tradeId: decision.tradeId, accepted: decision.accept });
	}

	@listen(trade.server.hover)
	private hover(ctx: nw.Ctx, hover: { slot: number }) {
		print(`${ctx.player.Name} points at slot ${hover.slot}`);
	}

	@listen(trade.server.wave)
	private wave(ctx: nw.Ctx, emote: nw.Untrusted<"hello" | "thanks" | "no">) {
		print(`${ctx.player.Name} waves ${emote}`);
	}

	@handle(trade.server.priceOf)
	private priceOf(_ctx: nw.Ctx, itemId: nw.Trusted<number>) {
		return itemId * 10;
	}
}
```

<!-- docs:file src/server/main.server.ts -->
```ts
import nw from "@rbxts/netweave";
import { Trades } from "server/trades";
import { wallet } from "server/wallet";
import { server } from "shared/trade";

// The wallet goes where the policy's stage looks for it. This runs before the first packet arrives.
server.wallet = wallet;

new Trades();

nw.observe(rejection => {
	print(`refused: ${rejection.channel} at ${rejection.stage}: ${rejection.reason}`);
});
```

## The client

Both players run the same script. The one whose name sorts first makes an offer the other accepts;
the other makes an offer it cannot afford.

<!-- docs:file src/client/main.client.ts -->
```ts
import { nameOf, trade } from "shared/trade";

const Players = game.GetService("Players");
const me = Players.LocalPlayer;

trade.client.incoming.listen(incoming => {
	print(`${nameOf(incoming.from)} offers a trade, number ${incoming.tradeId}`);
	trade.client.decide.send({ tradeId: incoming.tradeId, accept: true });
});

// The whole value each time, read-only. `undefined` when the trade is no longer this player's to see.
trade.client.pending.listen((tradeId, open) => {
	if (open !== undefined) print(`trade ${tradeId} is ${open.state}: ${open.gold} gold from ${nameOf(open.from)} to ${nameOf(open.to)}`);
});

trade.client.resolved.listen(resolved => {
	print(`trade ${resolved.tradeId} was ${resolved.accepted ? "accepted" : "declined"}`);
	trade.client.wave.send("thanks");
});

// A policy reads the sender's character, so wait until there is one, and until there is somebody to trade with.
if (me.Character === undefined) me.CharacterAdded.Wait();
let other = Players.GetPlayers().find(player => player !== me);
while (other === undefined) {
	task.wait();
	other = Players.GetPlayers().find(player => player !== me);
}

// One of the two starts: the one whose name sorts first.
if (me.Name < other.Name) {
	const [price, failure] = trade.client.priceOf.invoke(12);
	print(price !== undefined ? `item 12 costs ${price}` : `no price: ${failure}`);

	trade.client.hover.send({ slot: 3 });
	trade.client.offer.send({ to: other.UserId, items: [12, 40], gold: 500 });
} else {
	// More than this player holds, so the policy `canAfford` denies it.
	trade.client.offer.send({ to: other.UserId, items: [7], gold: 5000 });
}
```

## Build it, and play

<!-- docs:run -->
```sh
npx rbxtsc
rojo build --output trade.rbxl
```

Open `trade.rbxl` in Roblox Studio. This game needs two players: in the Test tab choose Clients and
Servers with 2 players, and start. The server prints

<!-- docs:play server -->
```text
refused: trade.offer at authorize: offers 5000 gold and holds 1000
trade 1: ‹the first player› offers ‹the second player› 500 gold
‹the first player› points at slot 3
trade 1: accepted, ‹the first player› now holds 500
‹the first player› waves thanks
‹the second player› waves thanks
```

the first player's client

<!-- docs:play first -->
```text
item 12 costs 120
trade 1 is offered: 500 gold from ‹the first player› to ‹the second player›
trade 1 was accepted
trade 1 is accepted: 500 gold from ‹the first player› to ‹the second player›
```

and the second player's

<!-- docs:play second -->
```text
‹the first player› offers a trade, number 1
trade 1 is offered: 500 gold from ‹the first player› to ‹the second player›
trade 1 was accepted
trade 1 is accepted: 500 gold from ‹the first player› to ‹the second player›
```

The lines of one window can come in another order.

## Details

### Ids and not instances

Everything that is sent or stored names a player by `UserId`, and not by the `Player` instance. An
instance that does not exist on the receiving side arrives as a hole, and the rest of the batch it
came in is dropped ([netweave issue #5](https://github.com/Hawakiki/netweave/issues/5)). The
instance of a player who left while a trade was open would be one. `nameOf` and `partiesOf` turn an
id back into a player who is still here.

The id is a `nw.i53`. The players of a local test in Studio have negative ids, which `nw.u53`
refuses.

### A policy that needs a server module

`canAfford` reads the wallet, and the wallet is under `src/server`. The declaration is under
`src/shared`, and clients load it. A shared module cannot import a server one: roblox-ts stops the
build with

<!-- docs:shape what roblox-ts prints, which this repository does not build -->
```text
error TS roblox-ts: Cannot import a server file from a shared or client location!
```

So the example does three things.

- `trade.ts` imports the wallet's type only, with `import type`. Nothing of the server module is
  loaded for a type.
- `trade.ts` exports `server`, an empty table, and `main.server.ts` puts the wallet in it.
- The policy returns a second function beside its check, with `$tuple(check, stage)`. netweave
  runs that stage once on the server, before any packet is decoded, and never on a client. The
  stage takes the wallet out of `server`.

When the server script does not set `server.wallet`, the stage raises on the server at the first
packet, with the text the example gives it, and every `offer` after that is refused at stage
`authorize`.

### A policy that needs the game's state

`party` reads `pending`, the table of open trades, so the rule "only the player the offer went to
may decide, and only once" is in the declaration and the handler does not repeat it.

### Who hears what

- `incoming` has the audience `owner` and is published for the player who receives the offer.
- `resolved` and `pending` have the audience `select`, with a function that turns a trade id into
  its two players. For an id it does not know it returns an empty list.
- `pending` is a `replicate` channel. The server writes to the `pending` table and both players are
  sent the change. The server never publishes it.

### The character

The policy `alive` reads `ctx.humanoid`, which is there once the sender has a character. A client
that sends before its character exists is refused with `dead`. The client script waits for
`CharacterAdded` first for that reason.

### The other four channels

`hover` is an intent, declared `unreliable`: a pointer position that is lost costs nothing, because
the next one replaces it. `wave` is a signal, so its handler is given an `Untrusted` value and only
prints it. `priceOf` is a query, answered by a method under `@handle`. The observer in
`main.server.ts` prints what was refused, which is where the offer of 5000 gold shows.
