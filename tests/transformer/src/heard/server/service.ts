import nw from "@rbxts/netweave";
import { handle, listen } from "@rbxts/netweave/macros";
import { heard } from "shared/net";

/* Constructed by the server's script. */
export class Service {
	@listen(heard.server.both)
	both(_ctx: nw.Ctx) {}

	@handle(heard.server.asked)
	asked(_ctx: nw.Ctx, value: nw.Trusted<number>) {
		return value;
	}

	@listen(heard.server.deaf)
	deaf(_ctx: nw.Ctx) {}
}

/* Nothing names it, and nothing has to: a static method attaches when the class is defined. */
export class Fixed {
	@listen(heard.server.fixed)
	static fixed(_ctx: nw.Ctx) {}
}

// H5: its handler attaches when it is constructed, and nothing constructs it.
export class Idle { // warn: netweave Idle has handlers that attach when it is constructed, and nothing in the program constructs it
	@listen(heard.server.idle)
	idle(_ctx: nw.Ctx) {}
}

/* Handed to something else, which may construct it: what becomes of it is not known. */
export class Given {
	@listen(heard.server.given)
	given(_ctx: nw.Ctx) {}
}
