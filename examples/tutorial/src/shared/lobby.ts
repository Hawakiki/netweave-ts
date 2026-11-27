import nw from "@rbxts/netweave";
import { schema } from "@rbxts/netweave/macros";
import { playing } from "shared/policies";

export interface Aim {
	yaw: nw.f32<-180, 180>;
}

export interface Wave {
	emote: "hello" | "thanks";
}

export interface Order {
	item: nw.Str<1, 24>;
	count: nw.u8<1, 99>;
}

export interface Quote {
	total: nw.u32;
}

export interface Mood {
	who: Player;
	emote: "hello" | "thanks";
}

export const lobby = nw.namespace("lobby", {
	// Input that only matters while it is new. The server is handed the newest value, at most once a tick.
	aim: nw.intent({ data: schema<Aim>(), rate: 20 }),

	// What a client says about itself. It has no policy, so the handler gets it as Untrusted.
	wave: nw.signal({ data: schema<Wave>(), rate: 2 }),

	// A question with an answer. It is authorized like a command, and `timeout` is how many seconds the client waits.
	price: nw.query({ args: schema<Order>(), returns: schema<Quote>(), rate: 5, timeout: 5, authorize: playing }),

	// The current value of something, sent each time the server publishes it. `everyone` allows `broadcast`.
	mood: nw.state({ data: schema<Mood>(), audience: nw.audience.everyone }),
});
