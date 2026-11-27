import nw from "@rbxts/netweave";
import { listen } from "@rbxts/netweave/macros";
import { heard } from "shared/net";

/* The client's views, heard where a client runs. */
export class Hud {
	@listen(heard.client.told)
	static told(_value: number) {}

	@listen(heard.client.kept)
	kept(_name: string, _score: { readonly points: number } | undefined) {}
}

/* The server's view, under StarterPlayerScripts: it attaches, and nothing ever arrives. */
export class Wrong {
	@listen(heard.server.stray)
	static stray(_ctx: nw.Ctx) {}
}
