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
