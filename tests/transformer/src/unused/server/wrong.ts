import { use } from "shared/net";

/* Under ServerScriptService, so on the server: the client view of an event never hears anything here. */
export function listen() {
	use.client.lost.listen(() => {});
}
