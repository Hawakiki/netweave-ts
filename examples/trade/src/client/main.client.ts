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
