import { vault } from "shared/vault";

// The listener gets the key and the whole value, never a patch. `undefined` means the key is gone.
vault.client.inventory.listen((id, purse) => {
	if (purse === undefined) {
		print(`purse ${id} is gone`);
		return;
	}
	print(`purse ${id} holds ${purse.gold} gold`);
});
