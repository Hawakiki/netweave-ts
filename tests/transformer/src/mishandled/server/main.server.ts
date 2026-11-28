import nw from "@rbxts/netweave";
import { handle, listen } from "@rbxts/netweave/macros";
import { combat, Score, Shot } from "shared/net";

class Refused {
	@listen(combat.server.ping) // expect: TS1241 // note: netweave combat.server.ping is a signal's view, whose payload is nw.Untrusted<T>: take `shot` as nw.Untrusted<Shot>
	ping(_ctx: nw.Ctx, shot: nw.Trusted<Shot>) {
		return shot;
	}

	@listen(combat.server.look) // expect: TS1241 // note: netweave `look` is async, and a handler must not be: ctx is recycled the moment it returns.
	async look(_ctx: nw.Ctx, yaw: number) {
		return yaw;
	}

	@listen(combat.server.fire) // expect: TS1241 // note: netweave combat.server.fire hands the method 2 values and no more: remove `extra`.
	fire(_ctx: nw.Ctx, shot: nw.Trusted<Shot>, extra: number) {
		return [shot, extra];
	}

	@handle(combat.server.stock) // expect: TS1241 // note: netweave `stock` is async, and what it returns is the answer itself, not a Promise of one
	async stock(_ctx: nw.Ctx, slot: number) {
		return { points: slot };
	}

	@listen(combat.server.look) // expect: TS1240 // note: netweave goes on a method, and `held` is a property that holds a function: write it as a method, held(_ctx: nw.Ctx, yaw: number) { ... }.
	held = (_ctx: nw.Ctx, yaw: number) => yaw;

	// Mistakes this has nothing to add to: a payload of another type, an answer of another type.
	@listen(combat.server.aim) // expect: TS1241
	other(_ctx: nw.Ctx, shot: string) {
		return shot;
	}

	@handle(combat.server.price) // expect: TS1241
	wrong(_ctx: nw.Ctx, slot: number) {
		return slot;
	}
}

@listen(combat.server.look) // expect: TS1238 // note: netweave goes on a method of the class, not on the class: move it above the method that handles combat.server.look.
class OnClass {}

print(new Refused(), OnClass);
