import nw from "@rbxts/netweave";
import { Hud } from "client/hud";
import { check, tally, waitFor } from "shared/check";
import { loaded } from "shared/log";
import { capacityAtDeclare, Loadout, m2 } from "shared/net";
import { seen } from "shared/seen";

const me = game.GetService("Players").LocalPlayer;

/* Before anything is sent, so that what comes back has a handler: its method is attached by now. */
const hud = new Hud();

seen.scripts.add("main");

const sent: Loadout = {
	slot: 3,
	item: "lantern",
	kind: "tool",
	at: new Vector3(1, 2, 3),
	tags: ["lit", "brass"],
	owner: me,
	effect: { tag: "burn", value: { perSecond: 2, seconds: 5 } },
	stats: new Map([
		["power", 40],
		["speed", 7],
	]),
};

/* What the build loaded before anything of this game ran. */
function loadedFirst() {
	check("n1: the settings loaded before the declarations", loaded[0] === "settings" && loaded.includes("net"), `loaded ${loaded.join(", ")}`);
	check("n1: configured when the first namespace was declared", capacityAtDeclare === 512, `queueCapacity was ${capacityAtDeclare}`);
	check("d4: a namespace no script imports is declared", nw.protocol().names.includes("extra.only"), nw.protocol().names.join(", "));
}

/*
	The command waits on the server until both clients have sent theirs and the server has constructed
	what handles it, so the answer is given as long as a second player may take to join.
*/
function roundTrips() {
	m2.client.equip.send(sent);
	m2.client.ready.send(true);
	check("h: the command was handled once the server had constructed its handlers, and the event reached a method here", waitFor(() => hud.equipped.size() > 0, 120), "nothing came back");
	const got = hud.equipped[0];
	check("s1: a range, text and a name", got?.slot === 4 && got?.item === "lantern" && got?.kind === "tool", `got ${got?.slot} ${got?.item} ${got?.kind}`);
	check("s1: an optional left out, and one the server filled", sent.charge === undefined && got?.charge === 900, `got ${got?.charge}`);
	check("s1: a datatype, a list and an instance", got?.at === sent.at && got?.tags.join(" ") === "lit brass" && got?.owner === me, `got ${got?.at}, ${got?.tags.join(" ")}, ${got?.owner}`);
	const effect = got?.effect;
	check("s1: a tagged union", effect?.tag === "burn" && effect.value.perSecond === 2 && effect.value.seconds === 5, `got ${effect?.tag}`);
	check("s1: a map", got?.stats.size() === 2 && got?.stats.get("power") === 40 && got?.stats.get("speed") === 7, `got ${got?.stats.size()} entries`);

	const [quote, failure] = m2.client.price.invoke({ item: "lantern", count: 3 });
	check("h: a query answered by a method of the instance", quote?.each === 25 && quote?.total === 75, `got ${quote?.each} and ${quote?.total}, ${failure}`);

	check("s1: replicate, a score for both players", waitFor(() => seen.scores.size() === 2, 60), `saw ${seen.scores.size()}`);
	check("s1: replicate, the first value", seen.first.get(me) === 10, `got ${seen.first.get(me)}`);
	check("s1: replicate, the change the command made", waitFor(() => seen.scores.get(me) === 11), `got ${seen.scores.get(me)}`);

	/* Slot 10 is a number, which is all the type of a value holds. The range is the schema's, and it is there. */
	const [sentIt, why] = pcall(() => m2.client.equip.send({ ...sent, slot: 10 }));
	check("s1: a value outside the range the type gives is not sent", !sentIt && tostring(why).find("10 is outside the declared range 0..9", 1, true)[0] !== undefined, tostring(why));
}

function scripts() {
	check("s3: every client script ran", waitFor(() => seen.scripts.has("a") && seen.scripts.has("b")), "a or b did not finish");
	const [theirs, failure] = m2.client.hash.invoke(true);
	check("h: a query answered by a static method, with the server's protocol", theirs === nw.protocol().hash, `${theirs ?? failure} against ${nw.protocol().hash}`);
	check("s3: nothing refused here", seen.refusals.isEmpty(), seen.refusals.join("; "));
}

loadedFirst();
roundTrips();
scripts();
m2.client.report.send({ passed: tally.passed, failed: tally.failed.filter((_, index) => index < 8).map(line => line.sub(1, 160)) });
print(`SIGNATURE ${nw.protocol().hash}`);
