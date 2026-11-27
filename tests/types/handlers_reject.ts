// netweave:expect 16
/*
	The methods `@listen` and `@handle` refuse where they are written (PLAN-M2 D-6), each on the line of
	its decorator. tests/types/handlers_ok.ts is the positive half. What a type cannot refuse is the
	transformer's, and tests/transformer/src/unbound has those: two handlers on one channel, a
	constructor that returns, a class nothing constructs.
*/
import nw from "@rbxts/netweave";
import { handle, listen } from "@rbxts/netweave/macros";
import { combat, Score, Shot } from "./handlers_ok";

export class Refused {
	// D1. A signal's payload is Untrusted, and a method that wants it Trusted is not its handler.
	@listen(combat.server.ping) // netweave:reject 'Shot & UntrustedMark' is not assignable to type 'Shot & TrustedMark'
	d1(_ctx: nw.Ctx, shot: nw.Trusted<Shot>) {
		return shot;
	}

	// D2. The payload is the channel's.
	@listen(combat.server.fire) // netweave:reject is not assignable to type 'string'
	d2(_ctx: nw.Ctx, shot: string) {
		return shot;
	}

	// D3. A handler is not async.
	@listen(combat.server.look) // netweave:reject A handler must not be async
	async d3(_ctx: nw.Ctx, yaw: number) {
		return yaw;
	}

	// D4. The view that sends has nothing to listen to.
	@listen(combat.client.fire) // netweave:reject @listen goes on a view that listens
	d4(_ctx: nw.Ctx, shot: Shot) {
		return shot;
	}

	// D5. A query is answered, not listened to.
	@listen(combat.server.stock) // netweave:reject @listen goes on a view that listens
	d5(_ctx: nw.Ctx, slot: number): Score {
		return { points: slot };
	}

	// D6. What a query's method returns is the answer.
	@handle(combat.server.stock) // netweave:reject Type 'number' is not assignable to type '{ readonly points:
	d6(_ctx: nw.Ctx, slot: number) {
		return slot;
	}

	// D7. Parameters are not inferred from a decorator.
	@listen(combat.server.fire)
	d7(
		ctx, // netweave:reject Parameter 'ctx' implicitly has an 'any' type
	) {
		return ctx;
	}

	// D8. A handler is handed two values and no third.
	@listen(combat.server.fire) // netweave:reject Target signature provides too few arguments
	d8(_ctx: nw.Ctx, shot: nw.Trusted<Shot>, extra: number) {
		return [shot, extra];
	}

	// D9. A property is not a method, whatever it holds.
	@listen(combat.server.look) // netweave:reject Unable to resolve signature of property decorator
	d9 = (_ctx: nw.Ctx, yaw: number) => yaw;

	// D10. A replicated value is undefined when its subject goes away.
	@listen(combat.client.board) // netweave:reject Type 'undefined' is not assignable to type 'Score'
	d10(name: string, score: Score) {
		return [name, score];
	}

	// D11. Nor is a query's method async.
	@handle(combat.server.stock) // netweave:reject in type 'Promise<{ points: number; }>' but required in type
	async d11(_ctx: nw.Ctx, slot: number) {
		return { points: slot };
	}

	// D12. A namespace is not a view.
	@listen(combat) // netweave:reject @listen goes on a view that listens
	d12(_ctx: nw.Ctx) {}

	// D13. Only a query is handled.
	@handle(combat.server.fire) // netweave:reject @handle goes on the server view of a query
	d13(_ctx: nw.Ctx, shot: Shot) {
		return shot;
	}

	// D14. The server's side of a state publishes.
	@listen(combat.server.health) // netweave:reject @listen goes on a view that listens
	d14(value: number) {
		return value;
	}

	// D15. A client is handed no ctx.
	@listen(combat.client.boom) // netweave:reject Expected 3 or more, but got 2
	d15(ctx: nw.Ctx, shot: Shot) {
		return [ctx, shot];
	}
}

// D16. A class is not a method.
@listen(combat.server.look) // netweave:reject Unable to resolve signature of class decorator
export class OnClass {}
