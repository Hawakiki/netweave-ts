import nw from "@rbxts/netweave";
import { combat, Shot } from "shared/combat";

function applyDamage(_shot: nw.Trusted<Shot>) {}
combat.server.fireWeapon.listen((ctx, shot) => {
	applyDamage(shot);
	const id: number = ctx.player.UserId;
	const origin: Vector3 = shot.origin.add(new Vector3(1, 0, 0));
	print(id, origin);
});
combat.server.getLoadout.handle((_ctx, slot) => ({ primary: slot, secondary: slot + 1 }));
combat.server.playerState.publish(undefined, { entityId: 1, grounded: true });
combat.server.roundOver.broadcast({ winner: 2 });
const stop = nw.observe((r) => print(r.stage));
stop();
