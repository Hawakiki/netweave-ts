import nw from "@rbxts/netweave";
import { Loadouts } from "server/loadouts";
import { check, tally, waitFor } from "shared/check";
import { loaded } from "shared/log";
import { capacityAtDeclare, scores } from "shared/net";

/*
	The Studio check of PLAN-M2 (M2-S1): handlers written as methods under `@listen` and `@handle`, in
	the engine. Every client reports here, so the server's output holds the whole result: the lines that
	begin with [M2-S1], and RESULT last.
*/

const Players = game.GetService("Players");

const refusals = new Array<string>();
nw.observe(rejection => {
	refusals.push(`${rejection.channel} at ${rejection.stage} from ${rejection.player?.Name}: ${rejection.reason}`);
});

check("n1: the settings loaded before the declarations", loaded[0] === "settings" && loaded.includes("net"), `loaded ${loaded.join(", ")}`);
check("d4: a namespace no script imports is declared", nw.protocol().names.includes("extra.only"), nw.protocol().names.join(", "));
check("n1: configured when the first namespace was declared", capacityAtDeclare === 512, `queueCapacity was ${capacityAtDeclare}`);

/* Set before the client's scripts run, so its first packets are waiting for them. */
for (const player of Players.GetPlayers()) scores.set(player, { points: 10 });
Players.PlayerAdded.Connect(player => scores.set(player, { points: 10 }));
Players.PlayerRemoving.Connect(player => scores.delete(player));

check("s1: two players joined", waitFor(() => Players.GetPlayers().size() >= 2, 120), `${Players.GetPlayers().size()} joined`);

/*
	Nothing is constructed yet, and each client has sent a command and then a signal. The signal is heard
	by a static method, attached since its module loaded; and a client's command is ahead of its signal,
	so once both signals are in, both commands are waiting for a handler.
*/
check("h: a static method heard both clients before anything was constructed", waitFor(() => Loadouts.ready.size() >= 2, 120), `heard ${Loadouts.ready.size()}`);

const loadouts = new Loadouts(25);
/* No yield since `new`: the commands were handled inside it, by an object whose constructor's body had run. */
check(
	"h: the commands that waited were handled inside new, after the constructor's body",
	loadouts.equips.size() === 2 && loadouts.order[0] === "constructor body" && loadouts.order.size() === 3,
	loadouts.order.join(" | "),
);
const [again, why] = pcall(() => new Loadouts(1));
check("h: a second instance is refused by the runtime", !again && tostring(why).find("m2.equip already has a handler", 1, true)[0] !== undefined, tostring(why));

check("s1: both reported", waitFor(() => loadouts.reports.size() >= 2, 120), `${loadouts.reports.size()} reported`);
check("h: a static method answered both clients' query", Loadouts.asked >= 2, `answered ${Loadouts.asked}`);
const whole = new Array<string>();
loadouts.equips.forEach((value, player) => {
	const effect = value.effect;
	const burn = effect.tag === "burn" && effect.value.perSecond === 2 && effect.value.seconds === 5;
	if (value.owner === player && value.slot === 3 && value.charge === undefined && value.stats.get("power") === 40 && burn) whole.push(player.Name);
});
check("s1: both commands arrived, each as its type says", loadouts.equips.size() === 2 && whole.size() === 2, `${loadouts.equips.size()} arrived, ${whole.size()} whole`);
check("s3: nothing refused on the server", refusals.isEmpty(), refusals.join("; "));

const players = Players.GetPlayers().sort((a, b) => a.Name < b.Name);
const clients = new Array<string>();
players.forEach((player, index) => {
	const label = `client ${index + 1}`;
	const report = loadouts.reports.get(player);
	const failed = report?.failed ?? ["no report"];
	check(`${label}: every check passed`, report !== undefined && failed.isEmpty(), failed.join("; "));
	clients.push(`${label} ${report?.passed ?? 0} passed, ${report === undefined ? "no report" : `${failed.size()} failed`}`);
	for (const line of failed) print(`[M2-S1] ${label} (${player.Name}) FAILED ${line}`);
});

const verdict = tally.failed.isEmpty() ? "PASS" : "FAIL";
print(`[M2-S1] RESULT ${verdict}: server ${tally.passed} passed, ${tally.failed.size()} failed; ${clients.join("; ")}`);
for (const line of tally.failed) print(`[M2-S1] server FAILED ${line}`);
print(`SIGNATURE ${nw.protocol().hash}`);
