import nw from "@rbxts/netweave";
import { check, tally, waitFor } from "shared/check";
import { loaded } from "shared/log";
import { capacityAtDeclare, wire } from "shared/net";

const refusals = new Array<string>();
nw.observe(rejection => {
	refusals.push(`${rejection.channel} at ${rejection.stage}: ${rejection.reason}`);
});

const brims = new Array<{ readonly on: boolean; readonly body: string }>();
wire.client.brim.listen(value => {
	brims.push(value);
});

check("n1: the settings loaded before the declarations", loaded[0] === "settings" && loaded.includes("net"), `loaded ${loaded.join(", ")}`);
check("n1: configured when the first namespace was declared", capacityAtDeclare === 7, `queueCapacity was ${capacityAtDeclare}`);
check("d4: a namespace no script imports is declared", nw.protocol().names.includes("extra.only"), nw.protocol().names.join(", "));

/* As large as an unreliable packet may be here, and no larger. */
wire.client.edge.send(buffer.create(195));

const [theirs, failure] = wire.client.hash.invoke(true);
check("d4: the server is on the same protocol", theirs === nw.protocol().hash, `${theirs ?? failure} against ${nw.protocol().hash}`);

check("n2: a state at the limit arrived", waitFor(() => brims.size() > 0, 60), "none came");
check("n2: all of it", brims[0]?.body.size() === 194 && brims[0]?.on === true, `${brims[0]?.body.size()} bytes`);
check("game: nothing refused here", refusals.isEmpty(), refusals.join("; "));

wire.client.report.send({ passed: tally.passed, failed: tally.failed.filter((_, index) => index < 8).map(line => line.sub(1, 160)) });
print(`SIGNATURE ${nw.signature()}`);
