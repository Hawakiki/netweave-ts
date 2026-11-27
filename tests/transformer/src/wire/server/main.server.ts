import nw from "@rbxts/netweave";
import { check, tally, waitFor } from "shared/check";
import { loaded } from "shared/log";
import { capacityAtDeclare, wire } from "shared/net";

const Players = game.GetService("Players");

const refusals = new Array<string>();
nw.observe(rejection => {
	refusals.push(`${rejection.channel} at ${rejection.stage} from ${rejection.player?.Name}: ${rejection.reason}`);
});

check("n1: the settings loaded before the declarations", loaded[0] === "settings" && loaded.includes("net"), `loaded ${loaded.join(", ")}`);
check("n1: configured when the first namespace was declared", capacityAtDeclare === 7, `queueCapacity was ${capacityAtDeclare}`);
check("d4: a namespace no script imports is declared", nw.protocol().names.includes("extra.only"), nw.protocol().names.join(", "));

/* What each player sent at the limit, answered with a state at the limit. */
const edges = new Map<Player, number>();
wire.server.edge.listen((ctx, value) => {
	edges.set(ctx.player, buffer.len(value));
	wire.server.brim.broadcast({ on: true, body: string.rep("x", 194) });
});
wire.server.hash.handle(() => nw.protocol().hash);

const reports = new Map<Player, { readonly passed: number; readonly failed: ReadonlyArray<string> }>();
wire.server.report.listen((ctx, report) => {
	reports.set(ctx.player, report);
});

check("n2: an intent at the limit arrived from both", waitFor(() => edges.size() >= 2, 60), `${edges.size()} arrived`);
const sizes = new Array<number>();
edges.forEach(size => sizes.push(size));
check("n2: all of it", sizes.every(size => size === 195), sizes.join(", "));
check("game: both reported", waitFor(() => reports.size() >= 2, 60), `${reports.size()} reported`);
check("game: nothing refused on the server", refusals.isEmpty(), refusals.join("; "));

Players.GetPlayers()
	.sort((a, b) => a.Name < b.Name)
	.forEach((player, index) => {
		const failed = reports.get(player)?.failed ?? ["no report"];
		check(`client ${index + 1}: every check passed`, failed.isEmpty(), failed.join("; "));
	});

print(`server ${tally.passed} passed, ${tally.failed.size()} failed`);
print(`SIGNATURE ${nw.signature()}`);
