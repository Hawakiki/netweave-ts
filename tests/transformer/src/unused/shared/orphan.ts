import { use } from "shared/net";

/* No script imports this module. Something may still load it, on either side, so both of these count. */
export function start() {
	use.server.orphan.listen(() => {});
	use.client.orphan.send(1);
}
