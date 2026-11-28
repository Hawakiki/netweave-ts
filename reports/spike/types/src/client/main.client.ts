import { combat } from "shared/combat";
combat.client.fireWeapon.send({ origin: Vector3.zero, direction: Vector3.zAxis, seq: 1 });
const [loadout, failure] = combat.client.getLoadout.invoke(0);
if (loadout !== undefined) {
	print(loadout.primary);
} else {
	const why: string = failure;
	print(why);
}
combat.client.roundOver.listen((over) => print(over.winner));
