import { listen } from "@rbxts/netweave/macros";
import { Loadout, m2 } from "shared/net";

/* What the client's main script receives, as a method of an object it constructs before it sends anything. */
export class Hud {
	readonly equipped = new Array<Loadout>();

	@listen(m2.client.equipped)
	private onEquipped(value: Loadout) {
		this.equipped.push(value);
	}
}
