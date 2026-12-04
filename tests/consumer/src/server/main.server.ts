import nw, { types as t } from "@rbxts/netweave";
import { check, equal, frozen, keys, near, raises, waitFor } from "shared/check";
import { combat, declareAnother, session, world } from "shared/net";
import { alive, ran } from "shared/policies";
import { kinds, type Act, type Equip, type Everything, type Touch } from "shared/schemas";
import { applied } from "shared/settings";
import { everything, profile } from "shared/values";
import { beacons, doors, flags, moods, profiles, setWallets, tallies, teams } from "shared/world";

const Players = game.GetService("Players");
const Workspace = game.GetService("Workspace");

/*
	The turns, announced on `session.step`:

	    0  both clients are here, and Alice sends
	    1  Alice has sent, and the server publishes
	    2  what is replicated changes
	    3  what is replicated goes away
	    4  everybody says what they heard
*/

// What arrived -------------------------------------------------------------------------------------

type Refused = { channel: string; player?: Player; stage: nw.Stage; reason: string; bytes: number };
const refusals = new Array<Refused>();
nw.observe(({ channel, player, stage, reason, bytes }) => {
	refusals.push({ channel, player, stage, reason, bytes });
});

function refusal(channel: string, stage: nw.Stage): Refused[] {
	return refusals.filter(one => one.channel === channel && one.stage === stage);
}

const asked = new Set<Player>();
const heard = new Set<Player>();
const ready = new Set<Player>();
session.server.ready.listen(ctx => {
	ready.add(ctx.player);
});
session.server.asked.listen(ctx => {
	asked.add(ctx.player);
});
session.server.heard.listen(ctx => {
	heard.add(ctx.player);
});
session.server.hash.handle(() => nw.protocol().hash);

const got = {
	everything: new Array<Everything>(),
	acts: new Array<Act>(),
	touches: new Array<Touch>(),
	equipped: new Array<Equip>(),
	equippedBare: new Array<Equip>(),
	spent: new Array<number>(),
	bought: new Array<number>(),
	refused: 0,
	aims: new Array<{ pitch: number }>(),
	leans: new Array<number>(),
	menus: new Array<{ screen: number }>(),
	floods: new Array<number>(),
	late: new Array<number>(),
	steps: new Array<number[]>(),
	maybe: new Array<{ a: number } | "nothing">(),
};

type Kept = { player: Player; channel: string; character?: Model; humanoid?: Humanoid; now: number };
let ctxKept: nw.Ctx | undefined;
let ctxCopy: Kept | undefined;
let ctxMissing: unknown;

/* A function that changes authoritative state says so, and only an authorized value fits it. */
function equip(request: nw.Trusted<Equip>) {
	got.equipped.push(request);
}

combat.server.everything.listen((_ctx, value) => {
	got.everything.push(value);
});
combat.server.act.listen((ctx, value) => {
	got.acts.push(value);
	ctxKept = ctx;
	ctxMissing = (ctx as unknown as { missing?: unknown }).missing;
	const { player, channel, character, humanoid, now } = ctx;
	ctxCopy = { player, channel, character, humanoid, now };
});
combat.server.touch.listen((_ctx, value) => {
	got.touches.push(value);
});
combat.server.equip.listen((_ctx, value) => equip(value));
combat.server.equipBare.listen((_ctx, value) => {
	got.equippedBare.push(value);
});
combat.server.spend.listen((_ctx, value) => {
	got.spent.push(value);
});
combat.server.buy.listen((_ctx, value) => {
	got.bought.push(value);
});
combat.server.refused.listen(() => {
	got.refused += 1;
});
combat.server.aim.listen((_ctx, value) => {
	got.aims.push(value);
});
combat.server.lean.listen((_ctx, value) => {
	got.leans.push(value);
});
combat.server.menu.listen((_ctx, value) => {
	got.menus.push(value);
});
combat.server.flood.listen((_ctx, value) => {
	got.floods.push(value);
});
combat.server.broken.listen(() => error("the handler's own mistake"));
combat.server.steps.listen((_ctx, value) => {
	got.steps.push(value);
});
combat.server.maybe.listen((_ctx, value) => {
	got.maybe.push(value ?? "nothing");
});

let slowCtx: Kept | undefined;
combat.server.price.handle((_ctx, id) => id * 100);
combat.server.echo.handle((_ctx, value) => value);
combat.server.distinct.handle((_ctx, values) => new Set(values));
combat.server.slow.handle((ctx, seconds) => {
	task.wait(seconds);
	const { player, channel, character, humanoid, now } = ctx;
	slowCtx = { player, channel, character, humanoid, now };
	return `${ctx.player.Name} waited ${seconds}`;
});
combat.server.breaks.handle((_ctx, raise) => {
	if (raise) error("the answer's own mistake");
	return 99;
});

// Before anybody is here ---------------------------------------------------------------------------

/* Every rule and limit, once. A name that netweave gains or loses fails to compile or fails here. */
const everyRule: Record<keyof nw.Rules, true> = {
	parse: true,
	budget: true,
	authorize: true,
	handler: true,
	queue: true,
	send: true,
	protocol: true,
	query: true,
	direction: true,
	replicate: true,
	rateUnbounded: true,
};
const everyLimit: Record<keyof nw.Limits, true> = {
	queueCapacity: true,
	pendingPerBatch: true,
	unreliableBytes: true,
	repeatsPerDiagnostic: true,
	callsInFlight: true,
	baselinesPerClient: true,
	resyncTicks: true,
};
function names(of: object): string[] {
	const found = new Array<string>();
	for (const [key] of pairs(of as ReadonlyMap<string, unknown>)) found.push(key);
	return found;
}

function settings() {
	const snapshot = nw.config.snapshot();
	equal("config: configure returns the snapshot", applied, snapshot);
	keys("config: a snapshot's fields", snapshot, ["rules", "limits", "contextGuard"]);
	keys("config: the rules of a snapshot", snapshot.rules, names(everyRule));
	keys("config: the limits of a snapshot", snapshot.limits, names(everyLimit));
	frozen("config: the snapshot is frozen", applied);
	frozen("config: its rules are frozen", applied.rules);
	frozen("config: its limits are frozen", applied.limits);
	equal("config: a rule that was set", snapshot.rules.authorize, "warn");
	equal("config: a rule that was left alone", snapshot.rules.direction, "error");
	equal("config: a limit that was set", snapshot.limits.queueCapacity, 2);
	equal("config: a limit that was left alone", snapshot.limits.resyncTicks, 30);
	equal("config: contextGuard", snapshot.contextGuard, true);
	raises("config: an unknown rule is refused", "no such rule", () => {
		nw.configure({ rules: { handlers: "warn" } as unknown as nw.Rules });
	});

	const rows = nw.config.describe();
	equal("config: describe has a row per rule", rows.size(), names(everyRule).size());
	check(
		"config: every row is the shape that is declared",
		rows.every(
			row =>
				typeIs(row.rule, "string") &&
				(["off", "warn", "error"] as nw.Severity[]).includes(row.severity) &&
				(["off", "warn", "error"] as nw.Severity[]).includes(row.default) &&
				typeIs(row.wire, "boolean") &&
				typeIs(row.summary, "string"),
		),
	);
	for (const row of rows.filter(one => one.rule === "authorize")) {
		keys("config: the fields of a row", row, ["rule", "severity", "default", "wire", "summary"]);
		equal("config: a row's severity is the one in force", row.severity, "warn");
		equal("config: a row's default is not", row.default, "off");
	}
}

function schemas() {
	for (const [name, [schema, kind]] of kinds) equal(`schema: the kind of ${name}`, schema.kind, kind);
	equal("schema: an audience's scope", nw.audience.everyone.scope, "everyone");
	equal("schema: a subset audience's scope", nw.audience.nearby(5).scope, "subset");
	equal("schema: the kind of everyone", nw.audience.everyone.kind, "everyone");
	equal("schema: the kind of owner", nw.audience.owner.kind, "owner");
	equal("schema: the kind of nearby", nw.audience.nearby(5).kind, "nearby");
	equal("schema: the kind of select", nw.audience.select(() => []).kind, "select");

	const verdict = nw.allow(3);
	equal("schema: allow's verdict is ok", verdict.ok, true);
	equal("schema: allow's verdict holds the value", verdict.value, 3 as unknown);
	const denial = nw.deny("because");
	equal("schema: deny's verdict is not ok", denial.ok, false);
	equal("schema: deny's verdict holds the reason", denial.reason, "because");

	equal("schema: a namespace's name", combat.name, "combat");
	keys("schema: a namespace's fields", combat, ["name", "channels", "server", "client"]);
	frozen("schema: a namespace's channels are frozen", combat.channels);
	/* What no type here can refuse (the end of tests/types/extra_reject.ts), the runtime does. */
	raises("schema: a literal is not a map key", "map key", () => t.map(t.literal(1), t.u8));
	raises("schema: an optional with a default is not a map key", "map key", () => t.map(t.optional(t.u8, 5), t.u8));
	raises("schema: nor an element of a list", "exact length", () => t.array(t.optional(t.u8, 5)));
	raises("schema: nor optional again", "wrap an optional", () => t.optional(t.optional(t.u8, 5)));
	raises("schema: nor a component", "component", () => t.vector3(t.optional(t.u8, 5)));
	raises("schema: nor an answer", "at the top level", () =>
		nw.query({ args: t.u8, returns: t.optional(t.u8, 5), rate: 1, timeout: 1, authorize: alive }),
	);
	raises("schema: a direction has no whole components", "whole numbers", () => t.unitVector3(t.i8));
	/* Nor does the type allow it. */
	raises("schema: a composed policy cannot be configured", "takes no configuration", () => {
		(nw.all(alive) as nw.Policy<unknown>)({});
	});

	const held = new Map([[1, "one"]]);
	const store = nw.store.of(held);
	equal("schema: a store lists its subjects", store.subjects(), [1]);
	equal("schema: a store reads a subject", store.read(1), "one");
	equal("schema: a store reads nothing for another", store.read(2), undefined);
	check("schema: milestone is a name", nw.milestone.match("^M%d+$")[0] !== undefined, nw.milestone);
}

function validation() {
	const Row = t.struct({ hp: t.u8(0, 100), tags: t.set(t.string(1, 4)) });
	const stored: unknown = { hp: 7, tags: new Set(["a"]), admin: true };
	const [row, failure] = nw.validate(Row, stored);
	equal<t.PayloadOf<typeof Row> | undefined>("validate: a value that fits", row, { hp: 7, tags: new Set(["a"]) });
	equal("validate: and no failure", failure, undefined);
	check("validate: what comes back is a copy", row !== stored);

	const [bad, why] = nw.validate(Row, { hp: 101, tags: new Set<string>() });
	equal("validate: a value out of range is undefined", bad, undefined);
	check("validate: and says why", typeIs(why, "string") && why.size() > 0, tostring(why));
	const [missing, absence] = nw.validate(Row, undefined);
	equal("validate: no value is undefined", missing, undefined);
	check("validate: and says so", typeIs(absence, "string"), tostring(absence));
	const [scalar] = nw.validate(t.u8, 5);
	equal<number | undefined>("validate: a scalar", scalar, 5);
	const [optional, accepted] = nw.validate(t.optional(t.u8), undefined);
	equal("validate: an absent optional is undefined", optional, undefined);
	equal("validate: and is no failure", accepted, undefined);
}

// The run ------------------------------------------------------------------------------------------

function step(index: number) {
	session.server.step.broadcast(index);
	task.wait(1);
}

function received(alice: Player) {
	equal("vocabulary: every type at once", got.everything, [everything()]);
	equal<Act[]>("vocabulary: every branch of a union", got.acts, [
		{ tag: "idle", value: true },
		{ tag: "heal", value: 30 },
		{ tag: "trade", value: { offer: new Map([["gem", 2]]) } },
		{ tag: "trade", value: { offer: new Map(), note: "please" } },
	]);
	const touched = got.touches[0];
	equal("vocabulary: one touch arrived", got.touches.size(), 1);
	equal<Instance | undefined>("vocabulary: any instance", touched?.any, Workspace);
	equal<Instance | undefined>("vocabulary: an instance of a class", touched?.part, alice.Character?.PrimaryPart);
	equal<Instance | undefined>("vocabulary: a player", touched?.who, alice);
	equal("vocabulary: an array on an unreliable signal", got.steps, [[1, 2, 3], []]);
	equal<unknown>("vocabulary: an optional on its own", got.maybe, ["nothing", { a: 1 }]);

	equal<Equip[]>("policy: a composition allows and denies", got.equipped, [{ slot: 3, mode: "primary" }]);
	equal<Equip[]>("policy: a bare policy has its own default", got.equippedBare, [{ slot: 1, mode: "secondary" }]);
	equal("policy: the factory ran once per use", ran.factories, 2);
	equal("policy: a narrowed value reaches the next policy and the handler", got.spent, [8, 6]);
	equal("policy: a check that its server stage filled", got.bought, [7]);
	equal("policy: the stage ran once for two channels", ran.stages, 1);
	equal("policy: a policy that never allows", got.refused, 0);

	equal("ctx: player", ctxCopy?.player, alice);
	equal("ctx: channel", ctxCopy?.channel, "combat.act");
	equal("ctx: character", ctxCopy?.character, alice.Character);
	equal("ctx: humanoid", ctxCopy?.humanoid, alice.Character?.FindFirstChildOfClass("Humanoid"));
	check("ctx: now is a clock reading", ctxCopy !== undefined && ctxCopy.now > 0 && ctxCopy.now <= os.clock());
	equal("ctx: nothing else is there", ctxMissing, undefined);
	raises("ctx: it has expired by now", "expired", () => print(ctxKept?.player));
	raises("ctx: it cannot be written to", "read-only", () => {
		(ctxKept as unknown as { player: unknown }).player = undefined;
	});
	equal("ctx: a query's outlives its yield", slowCtx?.player, alice);
	equal("ctx: and is still that channel's", slowCtx?.channel, "combat.slow");
	equal("ctx: and that player's character", slowCtx?.character, alice.Character);
	equal("ctx: and that player's humanoid", slowCtx?.humanoid, alice.Character?.FindFirstChildOfClass("Humanoid"));

	const pitches = got.aims.map(aim => aim.pitch);
	check("intent: fewer deliveries than sends", pitches.size() > 0 && pitches.size() < 5, `${pitches.size()}`);
	equal("intent: the newest value is the last", pitches[pitches.size() - 1], 5);
	check("intent: nothing was refused", refusal("combat.aim", "budget").isEmpty());
	equal("intent: two in one tick are one delivery, unreliable too", got.leans, [1]);
	equal("signal: what a signal carries", got.menus, [{ screen: 4 }]);
}

function refused(alice: Player) {
	const denied = refusal("combat.equip", "authorize");
	equal("reject: a denial is one record", denied.size(), 1);
	if (!denied.isEmpty()) {
		keys("reject: the fields of a record", denied[0], ["channel", "player", "stage", "reason", "bytes"]);
		equal("reject: it names the player", denied[0].player, alice);
		equal("reject: it has the policy's reason", denied[0].reason, "only 4 slots");
		check("reject: it counts the payload", denied[0].bytes > 0);
	}
	const reasons = (channel: string) => refusal(channel, "authorize").map(one => one.reason);
	equal("reject: a bare policy's reason", reasons("combat.equipBare"), ["only 2 slots"]);
	equal("reject: the second of two policies", reasons("combat.spend"), ["odd"]);
	equal("reject: a staged policy's reason", reasons("combat.buy"), ["nothing costs 9"]);
	equal("reject: a query is authorized too", reasons("combat.price"), ["nothing costs 8"]);
	equal("reject: never", reasons("combat.refused"), ["never"]);

	equal("reject: over the rate", refusal("combat.flood", "budget").size(), 3);
	equal("reject: the rest went through", got.floods, [1, 2]);
	equal("reject: an instance that is not here does not parse", refusal("combat.touch", "parse").size(), 1);
	const raised = refusal("combat.broken", "handler");
	equal("reject: a handler that raises", raised.size(), 1);
	check("reject: with its message", raised[0]?.reason.find("own mistake", 1, true)[0] !== undefined);
	equal("reject: a query handler that raises or answers out of bounds", refusal("combat.breaks", "handler").size(), 2);
	equal("reject: nobody is listening", refusal("combat.late", "queue").size(), 3);
	/* A query no handler answers is reported where a channel without a listener is, once for each call (netweave#6). */
	const unanswered = refusal("combat.nobody", "queue");
	equal("reject: a query nobody answers", unanswered.size(), 1);
	equal("reject: it names who asked", unanswered[0]?.player, alice);
	check("reject: and says no handler is attached", unanswered[0]?.reason.find("no handler is attached", 1, true)[0] !== undefined);
	equal("reject: an unreliable payload over the limit", refusal("world.heavy", "send").size(), 1);
	equal("reject: the server's own refusal names no player", refusal("world.heavy", "send")[0]?.player, undefined);

	const all = new Map<string, number>();
	for (const { channel, stage } of refusals) all.set(`${channel} ${stage}`, (all.get(`${channel} ${stage}`) ?? 0) + 1);
	equal(
		"reject: these, and nothing else",
		all,
		new Map([
			["combat.equip authorize", 1],
			["combat.equipBare authorize", 1],
			["combat.spend authorize", 1],
			["combat.buy authorize", 1],
			["combat.refused authorize", 1],
			["combat.price authorize", 1],
			["combat.flood budget", 3],
			["combat.touch parse", 1],
			["combat.broken handler", 1],
			["combat.breaks handler", 2],
			["combat.late queue", 3],
			["combat.nobody queue", 1],
			["world.heavy send", 1],
		]),
	);

	combat.server.late.listen((_ctx, value) => {
		got.late.push(value);
	});
	task.wait(0.1);
	equal("reject: the newest that were queued are delivered when somebody listens", got.late, [4, 5]);
	raises("reject: a second handler is refused", "already has a handler", () => combat.server.late.listen(() => {}));

	let seen = 0;
	const detach = nw.observe(() => {
		seen += 1;
	});
	const heavy = "x".rep(100);
	world.server.heavy.broadcast(heavy);
	detach();
	world.server.heavy.broadcast(heavy);
	equal("reject: an observer that detached hears no more", seen, 1);

	const counts = nw.diagnostics();
	keys("diagnostics: its fields", counts, ["since", "total", "channels", "paced"]);
	equal("diagnostics: the total is what the observer saw", counts.total, refusals.size());
	check("diagnostics: since is a clock reading", counts.since > 0 && counts.since <= os.clock());
	const flood = counts.channels.get("combat.flood");
	const tally = flood?.get("budget");
	equal("diagnostics: by channel and stage", tally?.count, 3);
	equal(
		"diagnostics: the bytes are added up",
		tally?.bytes,
		refusal("combat.flood", "budget").reduce((sum, one) => sum + one.bytes, 0),
	);
	equal("diagnostics: a stage that did not happen", flood?.get("parse"), undefined);
	equal("diagnostics: a channel that refused nothing", counts.channels.get("combat.menu"), undefined);
	let sum = 0;
	for (const [, stages] of counts.channels) {
		for (const [, one] of stages) sum += one.count;
	}
	equal("diagnostics: the maps can be walked", sum, counts.total);
	equal("diagnostics: the server paces nothing", counts.paced.size(), 0);
	frozen("diagnostics: frozen", counts);
	frozen("diagnostics: its channels are frozen", counts.channels);
	frozen("diagnostics: a channel is frozen", flood);
	frozen("diagnostics: a tally is frozen", tally);
	frozen("diagnostics: paced is frozen", counts.paced);
}

function agreed() {
	const protocol = nw.protocol();
	keys("protocol: its fields", protocol, ["hash", "count", "names", "namespaces"]);
	equal("protocol: a name per channel", protocol.names.size(), protocol.count);
	const sorted = [...protocol.names];
	sorted.sort((a, b) => a < b);
	equal("protocol: names[0] is the first, and they are sorted", protocol.names[0], "combat.act");
	equal("protocol: in the order of the ids", protocol.names, sorted);
	equal(
		"protocol: the signature lists them in that order",
		nw
			.signature()
			.split("\n")
			.filter(line => line.match("^[%a]+%.[%a]+|")[0] !== undefined)
			.map(line => line.split("|")[0]),
		protocol.names,
	);
	equal(
		"protocol: a digest per namespace",
		protocol.namespaces.map(one => one.name),
		["combat", "session", "world"],
	);
	check(
		"protocol: a digest is a name and a hash",
		protocol.namespaces.every(one => typeIs(one.name, "string") && typeIs(one.hash, "number")),
	);
	raises("protocol: nothing can be declared after it", "after the protocol was sealed", declareAnother);
}

function main() {
	settings();
	schemas();
	validation();
	raises("namespace: a server module cannot declare one", "ServerScriptService", () => {
		/* By its key, which rbxts-transformer-netweave does not follow: built with it, `nw.namespace` here does not build (PLAN-M1 X2). */
		nw["namespace"]("hidden", { one: nw.signal({ data: t.u8, rate: 1 }) });
	});

	check("session: both clients are here", waitFor(() => ready.size() === 2));
	const alice = Players.GetPlayers().find(player => player.Name === "Alice");
	const bob = Players.GetPlayers().find(player => player.Name === "Bob");
	if (!alice || !bob) error("the runner makes an Alice and a Bob");

	step(0);
	check("session: Alice has sent", waitFor(() => asked.has(alice)));

	world.server.clock.broadcast({ round: 1 });
	world.server.clock.publish(undefined, { round: 2 });
	world.server.notice.broadcast("to everyone");
	world.server.notice.publish(alice, "also to everyone");
	world.server.wallet.publish(alice, 100);
	world.server.wallet.publish(bob.Character, 200);
	world.server.wallet.publish(Workspace, 300);
	world.server.where.publish(alice.Character, { at: new Vector3(1, 2, 3) });
	world.server.where.publish(bob, { at: new Vector3(4, 5, 6) });
	world.server.where.publish("nowhere", { at: new Vector3(7, 8, 9) });
	teams.set("red", [alice]);
	teams.set("all", [alice, bob]);
	world.server.whisper.publish("red", { tag: "heal", value: 1 });
	world.server.whisper.publish("all", { tag: "trade", value: { offer: new Map([["gem", 1]]) } });
	world.server.whisper.publish("unknown", { tag: "idle", value: true });
	world.server.loot.broadcast(new Map([["coin", 3]]));
	world.server.guest.broadcast(bob);
	world.server.guest.broadcast(undefined);
	world.server.heavy.broadcast("x".rep(100));
	raises("outbound: a value out of bounds raises where it is sent", "64", () => {
		world.server.notice.broadcast("x".rep(65));
	});
	raises("outbound: a branch that is not one raises too", "cast", () => {
		world.server.whisper.publish("all", { tag: "cast", value: 1 } as unknown as Act);
	});

	profiles.set(1, profile());
	profiles.set(2, { ...profile(), title: "lord" });
	setWallets(
		new Map([
			[alice, { gold: 10 }],
			[bob, { gold: 20 }],
		]),
	);
	doors.set("red", { Data: { open: false } });
	doors.set("all", { Data: { open: false } });
	flags.night = { on: true };
	beacons.push("north");
	tallies.set("red", 1);
	moods.set(false, { tag: "heal", value: 7 });
	step(1);

	const first = profiles.get(1);
	if (first) {
		first.gold = 501;
		first.bag.set("potion", 3);
		first.bag.delete("arrow");
		first.perks.add("strong");
		first.slots[1] = 9;
		first.title = "knight";
	}
	setWallets(
		new Map([
			[alice, { gold: 11 }],
			[bob, { gold: 20 }],
		]),
	);
	doors.set("red", { Data: { open: true } });
	flags.night = { on: false };
	tallies.set("red", 0);
	moods.set(false, { tag: "trade", value: { offer: new Map([["gem", 1]]) } });
	step(2);

	profiles.delete(1);
	setWallets(new Map([[bob, { gold: 20 }]]));
	doors.delete("red");
	delete flags.night;
	beacons.clear();
	tallies.clear();
	moods.clear();
	step(3);

	step(4);
	check("session: both clients have heard", waitFor(() => heard.size() === 2));

	received(alice);
	refused(alice);
	agreed();
	near("session: the server's clock is the runner's", os.clock(), 1000, 60);
	print(`SIGNATURE ${nw.signature()}`);
}

main();
