import nw from "@rbxts/netweave";
import { listen } from "@rbxts/netweave/macros";
import { net } from "shared/net";

/*
	(H3, H4) A method that is not static attaches at the end of its class's constructor, so the build
	refuses what would keep it from attaching there, or have it attach to something else.
*/

// H3: a constructor that returns before its end.
export class Leaves {
	constructor(early: boolean) {
		if (early) return; // expect: netweave the constructor of Leaves returns here
		const later = () => {
			return 1;
		};
		later();
		return; // expect: netweave the constructor of Leaves returns here
	}

	@listen(net.server.p)
	left(_ctx: nw.Ctx) {}
}

// H3: a class that extends one whose handlers attach in its constructor.
export class Holds {
	@listen(net.server.q)
	held(_ctx: nw.Ctx) {}
}

export class Extends extends Holds { // expect: netweave Holds attaches its handlers at the end of its own constructor
	readonly late = 1;
}

// H3: no constructor, and a base the build cannot write one for.
class Generic<T> {
	constructor(readonly value: T) {}
}

export class Narrow extends Generic<number> { // expect: netweave Narrow has no constructor of its own
	@listen(net.server.r)
	narrow(_ctx: nw.Ctx) {}
}

// H4: a parameter of the constructor has the name the view begins with.
export class Hidden {
	constructor(net: number) {
		print(net);
	}

	@listen(net.server.s) // expect: netweave net means something else inside the constructor of Hidden
	hidden(_ctx: nw.Ctx) {}
}

// H4: and so has a local of it.
export class Local {
	constructor() {
		const net = 1;
		print(net);
	}

	@listen(net.server.u) // expect: netweave net means something else inside the constructor of Local
	local(_ctx: nw.Ctx) {}
}

/* What is right, among them: a static method has no constructor to wait for, and a base with handlers that are static is a base like any other. */
export class Fixed {
	constructor(net: number) {
		print(net);
	}

	@listen(net.server.v)
	static fixed(_ctx: nw.Ctx) {}
}

export class Under extends Fixed {
	constructor() {
		super(1);
		const done = [1].map(value => {
			return value;
		});
		print(done);
	}

	@listen(net.server.w)
	under(_ctx: nw.Ctx) {}
}

export const made = [new Leaves(false), new Holds(), new Narrow(1), new Hidden(1), new Local(), new Under()];
