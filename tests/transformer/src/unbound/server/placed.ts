import nw from "@rbxts/netweave";
import { listen } from "@rbxts/netweave/macros";
import { net } from "shared/net";

/*
	(H1) A decorator where the build cannot write the call it stands for. Each is refused once, on its
	line; where TypeScript refuses it first, TypeScript's is the one diagnostic (PLAN-M1 D-7).
*/

// Called, and on nothing.
export const loose = listen(net.server.a); // expect: netweave is a decorator, and what it attaches is the method under it

// Not called at all.
export const named = listen; // expect: netweave is a decorator, and a decorator can only be written above a method

function pick() {
	return net.server.b;
}

export class Placed {
	// A property, which TypeScript refuses.
	@listen(net.server.c) // expect: TS1240 // note: netweave goes on a method, and `held` is a property that holds a function: write it as a method
	held = (_ctx: nw.Ctx) => {};

	// A name that is not a plain one.
	@listen(net.server.d) // expect: netweave goes on a method with a plain name
	"quoted"(_ctx: nw.Ctx) {}

	// A rest parameter.
	@listen(net.server.e) // expect: netweave cannot attach a method with a rest parameter
	rest(...all: [nw.Ctx, number]) {
		return all;
	}

	// A view that is a call.
	@listen(pick()) // expect: netweave takes the view as a name and its properties
	called(_ctx: nw.Ctx) {}

	// A view through a computed key.
	@listen(net.server["f"]) // expect: netweave takes the view as a name and its properties
	keyed(_ctx: nw.Ctx) {}

	// Two arguments, which TypeScript refuses.
	@listen(net.server.g, 1) // expect: TS2554
	two(_ctx: nw.Ctx) {}

	// A parameter, which TypeScript refuses.
	onParameter(
		@listen(net.server.h) _ctx: nw.Ctx, // expect: TS1239
	) {}
}

// A class, which TypeScript refuses.
@listen(net.server.i) // expect: TS1238 // note: netweave goes on a method of the class, not on the class
export class OnClass {}

// A class without a name.
export default class {
	@listen(net.server.j) // expect: netweave goes on a method of a class declared with a name
	unnamed(_ctx: nw.Ctx) {}
}

// A method with no body, which TypeScript refuses.
export abstract class Later {
	@listen(net.server.x) // expect: TS1249
	abstract later(_ctx: nw.Ctx): void;
}

// A class that is an expression, which TypeScript refuses.
export const Anon = class {
	@listen(net.server.y) // expect: TS1206
	anon(_ctx: nw.Ctx) {}
};

export class Runs {
	// A generator, which runs nothing when it is called.
	@listen(net.server.z) // expect: netweave cannot attach a generator
	*runs(_ctx: nw.Ctx) {}
}

/* What is right, among them: nothing is said of it. */
export class Right {
	@listen(net.server.k)
	static right(_ctx: nw.Ctx) {}
}
