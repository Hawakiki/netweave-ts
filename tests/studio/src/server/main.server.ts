import nw from "@rbxts/netweave";
import { check, tally, waitFor } from "shared/check";
import { scores, studio } from "shared/net";

/*
	The Studio checks of PLAN-M0 (S2, S3), and a measurement of R2. Every client reports here, so the
	server's output holds the whole result: the lines that begin with [STUDIO], and RESULT last.
*/

const Players = game.GetService("Players");

const refusals = new Array<string>();
nw.observe(rejection => {
	refusals.push(`${rejection.channel} at ${rejection.stage} from ${rejection.player?.Name}: ${rejection.reason}`);
});

/* Set before the client's scripts run, so its first packets are waiting for them. */
for (const player of Players.GetPlayers()) scores.set(player, { points: 10 });
Players.PlayerAdded.Connect(player => scores.set(player, { points: 10 }));
Players.PlayerRemoving.Connect(player => scores.delete(player));

const pinged = new Set<Player>();
studio.server.ping.listen((ctx, value) => {
	pinged.add(ctx.player);
	const score = scores.get(ctx.player);
	if (score) score.points = 11;
	studio.server.pong.publish(ctx.player, { n: value.n + 100, at: new Vector3(1, 2, 3) });
});
studio.server.double.handle((_ctx, value) => value * 2);
studio.server.hash.handle(() => nw.protocol().hash);

/* Only here, so the client has no instance to put in the sidecar. */
const hidden = new Instance("Part");
hidden.Name = "OnlyOnTheServer";
hidden.Parent = game.GetService("ServerStorage");

const reports = new Map<Player, { readonly passed: number; readonly failed: ReadonlyArray<string> }>();
studio.server.report.listen((ctx, report) => {
	reports.set(ctx.player, report);
	/* One frame, so one batch: the instance first and a packet behind it. */
	studio.server.lost.publish(ctx.player, hidden);
	studio.server.behind.publish(ctx.player, 5);
});
const measured = new Map<Player, ReadonlyArray<string>>();
studio.server.measured.listen((ctx, notes) => {
	measured.set(ctx.player, notes);
});

check("s2: two players joined", waitFor(() => Players.GetPlayers().size() >= 2, 120), `${Players.GetPlayers().size()} joined`);
check("s2: both reported", waitFor(() => reports.size() >= 2, 120), `${reports.size()} reported`);
check("s2: both commands arrived", pinged.size() === 2, `${pinged.size()} arrived`);
check("s3: nothing refused on the server", refusals.isEmpty(), refusals.join("; "));

const players = Players.GetPlayers().sort((a, b) => a.Name < b.Name);
const clients = new Array<string>();
players.forEach((player, index) => {
	const label = `client ${index + 1}`;
	const report = reports.get(player);
	const failed = report?.failed ?? ["no report"];
	check(`${label}: every check passed`, report !== undefined && failed.isEmpty(), failed.join("; "));
	clients.push(`${label} ${report?.passed ?? 0} passed, ${report === undefined ? "no report" : `${failed.size()} failed`}`);
	for (const line of failed) print(`[STUDIO] ${label} (${player.Name}) FAILED ${line}`);
});

waitFor(() => measured.size() >= 2, 30);
players.forEach((player, index) => {
	print(`[STUDIO] R2 client ${index + 1}: ${(measured.get(player) ?? ["nothing measured"]).join(" | ")}`);
});

const verdict = tally.failed.isEmpty() ? "PASS" : "FAIL";
print(`[STUDIO] RESULT ${verdict}: server ${tally.passed} passed, ${tally.failed.size()} failed; ${clients.join("; ")}`);
for (const line of tally.failed) print(`[STUDIO] server FAILED ${line}`);
print(`SIGNATURE ${nw.protocol().hash}`);
