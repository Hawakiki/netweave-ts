import nw from "@rbxts/netweave";
import { seen } from "shared/seen";

/*
	S3: a script that requires netweave and none of the declarations. The server's first packets are
	already waiting when the client's scripts start, so if requiring netweave here let them in before
	the other scripts declared, the numbering would be sealed without the namespace and they would fail.
*/
nw.observe(rejection => {
	seen.refusals.push(`${rejection.channel} at ${rejection.stage}: ${rejection.reason}`);
});
seen.scripts.add("a");
