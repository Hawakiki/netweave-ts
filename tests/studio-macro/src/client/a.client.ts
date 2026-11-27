import nw from "@rbxts/netweave";
import { check } from "shared/check";
import { seen } from "shared/seen";

/*
	A script that imports netweave and none of the declarations, and that may start before every other
	(the race PLAN-M0 calls S3). The build has it load the settings and every declaration first, so the
	numbering it could seal is the whole one.
*/
nw.observe(rejection => {
	seen.refusals.push(`${rejection.channel} at ${rejection.stage}: ${rejection.reason}`);
});
const names = nw.protocol().names;
check("d4: a script that imports only netweave has every namespace", names.includes("m1.equip") && names.includes("extra.only"), names.join(", "));
seen.scripts.add("a");
