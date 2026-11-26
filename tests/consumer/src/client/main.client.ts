import nw from "@rbxts/netweave";
import { check, equal, frozen, near, raises, waitFor } from "shared/check";
import { combat, session, world } from "shared/net";
import { ran } from "shared/policies";
import type { Act, Profile } from "shared/schemas";
import { everything, profile } from "shared/values";

const Workspace = game.GetService("Workspace");
const me = game.GetService("Players").LocalPlayer;
const isAlice = me.Name === "Alice";

// What arrived -------------------------------------------------------------------------------------

/* The turns main.server.ts announces. */
const turns = new Array<number>();
session.client.step.listen(index => {
	turns.push(index);
});

const got = {
	clock: new Array<{ round: number }>(),
	where: new Array<{ at: Vector3 }>(),
	wallet: new Array<number>(),
	heavy: new Array<string>(),
	notice: new Array<string>(),
	whisper: new Array<Act>(),
	loot: new Array<Map<string, number>>(),
	guest: new Array<Player | "nobody">(),
};
world.client.clock.listen(value => {
	got.clock.push(value);
});
world.client.where.listen(value => {
	got.where.push(value);
});
world.client.wallet.listen(value => {
	got.wallet.push(value);
});
world.client.heavy.listen(value => {
	got.heavy.push(value);
});
world.client.notice.listen(value => {
	got.notice.push(value);
});
world.client.whisper.listen(value => {
	got.whisper.push(value);
});
world.client.loot.listen(value => {
	got.loot.push(value);
});
world.client.guest.listen(value => {
	got.guest.push(value ?? "nobody");
});

type Mirrored<S, V> = Array<[subject: S, value: V | "gone"]>;
type SeenProfile = Parameters<Parameters<typeof world.client.profiles.listen>[0]>[1];
const profiles: Mirrored<number, NonNullable<SeenProfile>> = [];
const wallets: Mirrored<Player, { readonly gold: number }> = [];
const doors: Mirrored<string, { readonly open: boolean }> = [];
const flags: Mirrored<string, { readonly on: boolean }> = [];
const beacons: Mirrored<string, { readonly lit: boolean }> = [];
const tallies: Mirrored<"red" | "blue", number> = [];
const moods = new Array<[subject: boolean, value: unknown]>();
world.client.profiles.listen((subject, value) => {
	profiles.push([subject, value ?? "gone"]);
});
world.client.wallets.listen((subject, value) => {
	wallets.push([subject, value ?? "gone"]);
});
world.client.doors.listen((subject, value) => {
	doors.push([subject, value ?? "gone"]);
});
world.client.flags.listen((subject, value) => {
	flags.push([subject, value ?? "gone"]);
});
world.client.beacons.listen((subject, value) => {
	beacons.push([subject, value ?? "gone"]);
});
world.client.tallies.listen((subject, value) => {
	tallies.push([subject, value ?? "gone"]);
});
world.client.moods.listen((subject, value) => {
	moods.push([subject, value === undefined ? "gone" : value.tag === "heal" ? value.value : value]);
});

const refusals = new Array<{ channel: string; stage: nw.Stage; player?: Player; reason: string }>();
nw.observe(({ channel, stage, player, reason }) => {
	refusals.push({ channel, stage, player, reason });
});

// What Alice sends ---------------------------------------------------------------------------------

function send() {
	combat.client.everything.send(everything());
	combat.client.act.send({ tag: "idle", value: true });
	combat.client.act.send({ tag: "heal", value: 30 });
	combat.client.act.send({ tag: "trade", value: { offer: new Map([["gem", 2]]) } });
	combat.client.act.send({ tag: "trade", value: { offer: new Map(), note: "please" } });

	const root = me.Character?.PrimaryPart as Part;
	combat.client.touch.send({ any: Workspace, part: root, who: me });

	combat.client.equip.send({ slot: 3, mode: "primary" });
	combat.client.equip.send({ slot: 4, mode: "primary" });
	combat.client.equipBare.send({ slot: 1, mode: "secondary" });
	combat.client.equipBare.send({ slot: 2, mode: "secondary" });
	for (const amount of [100, 6, 5]) combat.client.spend.send(amount);
	combat.client.buy.send(7);
	combat.client.buy.send(9);
	combat.client.refused.send(1);

	for (const pitch of [1, 2, 3, 4, 5]) combat.client.aim.send({ pitch });
	combat.client.lean.send(-1);
	combat.client.lean.send(1);
	combat.client.menu.send({ screen: 4 });
	for (const value of [1, 2, 3, 4, 5]) combat.client.flood.send(value);
	combat.client.broken.send(1);
	for (const value of [1, 2, 3, 4, 5]) combat.client.late.send(value);
	combat.client.steps.send([1, 2, 3]);
	combat.client.steps.send([]);
	combat.client.maybe.send(undefined);
	combat.client.maybe.send({ a: 1 });

	raises("send: a number out of bounds", "9", () => combat.client.equip.send({ slot: 10, mode: "primary" }));
	raises("send: a fraction where a whole number goes", "whole", () => combat.client.buy.send(1.5));
	raises("send: a byte outside the charset", "no-dash", () => {
		combat.client.everything.send({ ...everything(), charset: "no-dash" });
	});
	raises("send: a variant that is not one", "third", () => {
		combat.client.equip.send({ slot: 1, mode: "third" as "primary" });
	});
	raises("send: a field that is missing", "slot", () => {
		combat.client.equip.send({ mode: "primary" } as unknown as { slot: number; mode: "primary" });
	});
	raises("send: an invoke of another type", "was given number", () => {
		combat.client.breaks.invoke(9 as unknown as boolean);
	});

	/* In a batch of its own: the server has no such part, and what it makes of that stops the batch. */
	task.wait(0.1);
	const mine = new Instance("Part");
	mine.Name = "OnlyHere";
	mine.Parent = Workspace;
	combat.client.touch.send({ any: Workspace, part: mine, who: me });
	task.wait(0.1);
}

function ask() {
	const [price, priceFailure] = combat.client.price.invoke(7);
	equal("query: an answer", price, 700);
	equal("query: and no failure", priceFailure, undefined);
	const [denied, reason] = combat.client.price.invoke(8);
	equal("query: a refusal is undefined", denied, undefined);
	equal("query: with a code, and not the policy's reason", reason, "the server refused it");

	const [echoed, echoFailure] = combat.client.echo.invoke(everything());
	equal("query: every type at once, there and back", echoed, everything());
	equal("query: and back without a failure", echoFailure, undefined);

	const [set] = combat.client.distinct.invoke([3, 1, 3]);
	equal("query: an array there and a set back", set, new Set([1, 3]));
	const [waited] = combat.client.slow.invoke(0);
	equal("query: a handler that yields", waited, `${me.Name} waited 0`);
	const started = os.clock();
	const [late, lateFailure] = combat.client.slow.invoke(2);
	equal("query: nothing in time is undefined", late, undefined);
	equal("query: and says so", lateFailure, "no answer within 1s");
	near("query: at the timeout", os.clock() - started, 1, 0.1);
	/* The server's handler is still holding its call. */
	task.wait(2);

	const [raised, raisedFailure] = combat.client.breaks.invoke(true);
	equal("query: a handler that raises is undefined", raised, undefined);
	equal("query: and a code", raisedFailure, "the handler failed");
	const [wrong, wrongFailure] = combat.client.breaks.invoke(false);
	equal("query: an answer out of bounds is undefined", wrong, undefined);
	equal("query: and the same code", wrongFailure, "the handler failed");
	const [unhandled, unhandledFailure] = combat.client.nobody.invoke(1);
	equal("query: no handler is undefined", unhandled, undefined);
	equal("query: and its own code", unhandledFailure, "no handler is attached on the server");

	const strings = new Array<string>();
	for (let index = 0; index < 3; index++) {
		task.spawn(() => {
			const [value, failure] = combat.client.slow.invoke(0);
			strings.push(value ?? failure);
		});
	}
	check("query: three at once all come back", waitFor(() => strings.size() === 3));
	equal("query: past callsInFlight the caller refuses itself", strings[0], "2 calls already waiting, the limit is 2");
	equal("query: and the two before it are answered", [strings[1], strings[2]], [`${me.Name} waited 0`, `${me.Name} waited 0`]);

	const [theirs] = session.client.hash.invoke(true);
	equal("protocol: both sides compute one hash", nw.protocol().hash, theirs);
}

// What everybody heard -----------------------------------------------------------------------------

function changed(): Profile {
	return {
		hp: 100,
		gold: 501,
		bag: new Map([["potion", 3]]),
		perks: new Set(["swift", "strong"]),
		slots: [1, 9],
		title: "knight",
	};
}

function mirrored() {
	const one = profiles.filter(([subject]) => subject === 1).map(([, value]) => value);
	const two = profiles.filter(([subject]) => subject === 2).map(([, value]) => value);
	equal<unknown>("replicate: the first value, then the whole changed value, then gone", one, [profile(), changed(), "gone"]);
	equal<unknown>("replicate: a subject that did not change is sent once", two, [{ ...profile(), title: "lord" }]);
	const first = one[0];
	const second = one[1];
	if (first !== undefined && first !== "gone" && second !== undefined && second !== "gone") {
		frozen("replicate: a value is frozen", first);
		frozen("replicate: a map in it is frozen", first.bag);
		frozen("replicate: a set in it is frozen", first.perks);
		frozen("replicate: an array in it is frozen", first.slots);
		frozen("replicate: a changed value is frozen too", second);
		frozen("replicate: and what changed in it", second.bag);
		equal("replicate: a map reads as one", second.bag.get("potion"), 3);
		equal("replicate: a set reads as one", second.perks.has("strong"), true);
		equal("replicate: an array reads from 0", second.slots[1], 9);
		equal("replicate: an optional that was absent", first.title, undefined);
		equal("replicate: an optional that came", second.title, "knight");
		equal("replicate: a change does not reach into the value before it", first.gold, 500);
	}
}

function audiences() {
	equal("audience: everyone, broadcast and published", got.clock, [{ round: 1 }, { round: 2 }]);
	equal("audience: everyone, for an event", got.notice, ["to everyone", "also to everyone"]);
	equal("audience: the owner, by player and by character", got.wallet, isAlice ? [100] : [200]);
	equal("audience: only who is nearby", got.where, [{ at: isAlice ? new Vector3(1, 2, 3) : new Vector3(4, 5, 6) }]);
	const trade: Act = { tag: "trade", value: { offer: new Map([["gem", 1]]) } };
	equal<Act[]>("audience: whom select returns", got.whisper, isAlice ? [{ tag: "heal", value: 1 }, trade] : [trade]);
	equal("audience: what was too large reached nobody", got.heavy, []);
	equal("outbound: a map on its own", got.loot, [new Map([["coin", 3]])]);
	equal("outbound: an optional on its own, there and not", got.guest, [me.Parent?.FindFirstChild("Bob") as Player, "nobody"]);

	equal<unknown>(
		"store: charm, to the owner",
		wallets,
		isAlice
			? [
					[me, { gold: 10 }],
					[me, { gold: 11 }],
					[me, "gone"],
				]
			: [[me, { gold: 20 }]],
	);
	const red = doors.filter(([name]) => name === "red").map(([, value]) => value);
	const all = doors.filter(([name]) => name === "all").map(([, value]) => value);
	equal<unknown>("store: replica, to whom select returns", red, isAlice ? [{ open: false }, { open: true }, "gone"] : []);
	equal<unknown>("store: replica, to both", all, [{ open: false }]);
	equal<unknown>("store: of, with a record", flags, [
		["night", { on: true }],
		["night", { on: false }],
		["night", "gone"],
	]);
	equal<unknown>("store: one the game wrote", beacons, [
		["north", { lit: true }],
		["north", "gone"],
	]);
	equal<unknown>("replicate: a number on its own, by an enum", tallies, [
		["red", 1],
		["red", 0],
		["red", "gone"],
	]);
	equal<unknown>("replicate: a union on its own, by a boolean", moods, [
		[false, 7],
		[false, { tag: "trade", value: { offer: new Map([["gem", 1]]) } }],
		[false, "gone"],
	]);
}

function own() {
	equal("policy: no stage runs on a client", ran.stages, 0);
	equal("reject: the caller's side of a query", refusals.filter(one => one.stage === "query").size(), isAlice ? 6 : 0);
	check("reject: a client's record names no player", refusals.every(one => one.player === undefined));
	equal("reject: nothing else was refused here", refusals.filter(one => one.stage !== "query").size(), 0);
	const counts = nw.diagnostics();
	equal("diagnostics: what the client held back", counts.paced.get("combat.aim"), isAlice ? 3 : undefined);
	equal("diagnostics: the client counts its own", counts.total, refusals.size());
}

function main() {
	/*
		Bob asks for the protocol before his first packet, the way a game that prints its hash at
		startup does. tools/place.luau fails unless his first batch still opens with the hello
		(packages/netweave/patches/0001).
	*/
	if (!isAlice) nw.protocol();
	session.client.ready.send(true);
	check("session: the server began", waitFor(() => turns.size() > 0));
	if (isAlice) {
		send();
		ask();
		session.client.asked.send(true);
	}
	check("session: the server finished", waitFor(() => turns.size() === 5, 30));
	equal("session: and took its turns", turns, [0, 1, 2, 3, 4]);
	mirrored();
	audiences();
	own();
	session.client.heard.send(true);
	task.wait(0.5);
	print(`SIGNATURE ${nw.signature()}`);
}

main();
