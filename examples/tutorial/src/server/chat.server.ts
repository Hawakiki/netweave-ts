import nw from "@rbxts/netweave";
import { chat, Line } from "shared/chat";

// A function that is handed a namespace names its type with nw.Views. `chat.channels` is the declaration itself.
function announce(to: nw.Views<typeof chat.channels>, line: Line) {
	to.server.shout.broadcast(line);
}

// A handler written on its own, outside `listen`, has its parameters written out.
function relay(ctx: nw.Ctx, line: nw.Untrusted<Line>) {
	announce(chat, `${ctx.player.Name} says: ${line}`);
}

chat.server.say.listen(relay);
