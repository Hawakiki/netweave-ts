import nw from "@rbxts/netweave";
import { listen } from "@rbxts/netweave/macros";
import { net } from "shared/net";

/*
	(H2) A channel has one handler, and the second to attach raises when it runs. The build says so at
	each of them, and names where the other is.
*/

export class First {
	// Two decorators, in two files.
	@listen(net.server.l) // expect: netweave unbound.l is given a handler here and at tests/transformer/src/unbound/server/again.ts:7
	static first(_ctx: nw.Ctx) {}

	// A decorator and a call.
	@listen(net.server.m) // expect: netweave unbound.m is given a handler here and at tests/transformer/src/unbound/server/twice.ts:20
	static second(_ctx: nw.Ctx) {}
}

net.server.m.listen(() => {}); // expect: netweave unbound.m is given a handler here and at tests/transformer/src/unbound/server/twice.ts:16

/* Two calls and no decorator are the runtime's to refuse, as they were. One decorator is one handler. */
net.server.n.listen(() => {});
net.server.n.listen(() => {});

export class Once {
	@listen(net.server.o)
	static once(_ctx: nw.Ctx) {}
}

/* Three handlers of one channel: each names the two others. */
export class Thrice {
	@listen(net.server.three) // expect: netweave unbound.three is given a handler here and at tests/transformer/src/unbound/server/twice.ts:37 and tests/transformer/src/unbound/server/twice.ts:38
	static thrice(_ctx: nw.Ctx) {}
}

net.server.three.listen(() => {}); // expect: netweave unbound.three is given a handler here and at tests/transformer/src/unbound/server/twice.ts:33 and tests/transformer/src/unbound/server/twice.ts:38
net.server.three.listen(() => {}); // expect: netweave unbound.three is given a handler here and at tests/transformer/src/unbound/server/twice.ts:33 and tests/transformer/src/unbound/server/twice.ts:37
