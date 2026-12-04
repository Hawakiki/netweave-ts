import nw from "@rbxts/netweave";
import { allowed } from "shared/allowed";
import { check, tally } from "shared/check";

/*
	Sends a value on five of the channels the build lets through: a list of exact length whose
	element costs nothing, a list whose element is one flag, a map whose key costs nothing and whose
	value does not, a list of exact length zero whose element takes a flag, and a map of exactly as
	many entries as its key has values.
*/

const refusals = new Array<string>();
nw.observe(rejection => {
	refusals.push(`${rejection.channel} at ${rejection.stage}: ${rejection.reason}`);
});

allowed.client.exact.send({ kinds: ["drill", "drill", "drill", "drill"] });
allowed.client.absent.send({ rows: [{ kind: "drill" }, {}, { kind: "drill" }] });
allowed.client.counts.send(new Map([["only", 7]]));
allowed.client.none.send({ flags: [], seq: 9 });
allowed.client.bothFlags.send(
	new Map([
		[true, 1],
		[false, 2],
	]),
);

const [theirs, failure] = allowed.client.hash.invoke(true);
check("game: the server is on the same protocol", theirs === nw.protocol().hash, `${theirs ?? failure} against ${nw.protocol().hash}`);
check("game: nothing refused here", refusals.isEmpty(), refusals.join("; "));

allowed.client.report.send({ passed: tally.passed, failed: tally.failed.filter((_, index) => index < 8).map(line => line.sub(1, 160)) });
print(`SIGNATURE ${nw.signature()}`);
