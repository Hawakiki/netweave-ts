import nw from "@rbxts/netweave";
import { listen } from "@rbxts/netweave/macros";
import { net } from "shared/net";

/* (H2) The other handler of unbound.l, which twice.ts gives its first. */
export class Again {
	@listen(net.server.l) // expect: netweave unbound.l is given a handler here and at tests/transformer/src/unbound/server/twice.ts:12
	again(_ctx: nw.Ctx) {}
}

export const again = new Again();
