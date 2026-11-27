import nw from "@rbxts/netweave";
import { check, tally, waitFor } from "shared/check";
import { loaded } from "shared/log";
import { capacityAtDeclare, Loadout, m1, scores } from "shared/net";

/*
	The Studio check of PLAN-M1 (M1-S1): schemas written as types, declarations the build registers and
	settings it loads first, in the engine. Every client reports here, so the server's output holds the
	whole result: the lines that begin with [M1-S1], and RESULT last.
*/

const Players = game.GetService("Players");

const refusals = new Array<string>();
nw.observe(rejection => {
	refusals.push(`${rejection.channel} at ${rejection.stage} from ${rejection.player?.Name}: ${rejection.reason}`);
});

check("n1: the settings loaded before the declarations", loaded[0] === "settings" && loaded.includes("net"), `loaded ${loaded.join(", ")}`);
check("n1: configured when the first namespace was declared", capacityAtDeclare === 512, `queueCapacity was ${capacityAtDeclare}`);
check("d4: a namespace no script imports is declared", nw.protocol().names.includes("extra.only"), nw.protocol().names.join(", "));

/* Set before the client's scripts run, so its first packets are waiting for them. */
for (const player of Players.GetPlayers()) scores.set(player, { points: 10 });
Players.PlayerAdded.Connect(player => scores.set(player, { points: 10 }));
Players.PlayerRemoving.Connect(player => scores.delete(player));

const equips = new Map<Player, Loadout>();
m1.server.equip.listen((ctx, value) => {
	equips.set(ctx.player, value);
	const score = scores.get(ctx.player);
	if (score) score.points = 11;
	m1.server.equipped.publish(ctx.player, { ...value, slot: value.slot + 1, charge: 900 });
});
m1.server.price.handle((_ctx, order) => ({ each: 25, total: 25 * order.count }));
m1.server.hash.handle(() => nw.protocol().hash);

const reports = new Map<Player, { readonly passed: number; readonly failed: ReadonlyArray<string> }>();
m1.server.report.listen((ctx, report) => {
	reports.set(ctx.player, report);
});

check("s1: two players joined", waitFor(() => Players.GetPlayers().size() >= 2, 120), `${Players.GetPlayers().size()} joined`);
check("s1: both reported", waitFor(() => reports.size() >= 2, 120), `${reports.size()} reported`);
const whole = new Array<string>();
equips.forEach((value, player) => {
	const effect = value.effect;
	const burn = effect.tag === "burn" && effect.value.perSecond === 2 && effect.value.seconds === 5;
	if (value.owner === player && value.slot === 3 && value.charge === undefined && value.stats.get("power") === 40 && burn) whole.push(player.Name);
});
check("s1: both commands arrived, each as its type says", equips.size() === 2 && whole.size() === 2, `${equips.size()} arrived, ${whole.size()} whole`);
check("s3: nothing refused on the server", refusals.isEmpty(), refusals.join("; "));

const players = Players.GetPlayers().sort((a, b) => a.Name < b.Name);
const clients = new Array<string>();
players.forEach((player, index) => {
	const label = `client ${index + 1}`;
	const report = reports.get(player);
	const failed = report?.failed ?? ["no report"];
	check(`${label}: every check passed`, report !== undefined && failed.isEmpty(), failed.join("; "));
	clients.push(`${label} ${report?.passed ?? 0} passed, ${report === undefined ? "no report" : `${failed.size()} failed`}`);
	for (const line of failed) print(`[M1-S1] ${label} (${player.Name}) FAILED ${line}`);
});

const verdict = tally.failed.isEmpty() ? "PASS" : "FAIL";
print(`[M1-S1] RESULT ${verdict}: server ${tally.passed} passed, ${tally.failed.size()} failed; ${clients.join("; ")}`);
for (const line of tally.failed) print(`[M1-S1] server FAILED ${line}`);
print(`SIGNATURE ${nw.protocol().hash}`);
