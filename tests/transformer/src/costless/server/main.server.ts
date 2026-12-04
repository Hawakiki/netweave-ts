import nw, { types as t } from "@rbxts/netweave";
import { allowed } from "shared/allowed";
import { check, tally, waitFor } from "shared/check";
import * as keys from "shared/keys";
import * as schemas from "shared/schemas";

/*
	Asks the runtime about every schema of shared/schemas.ts, and says what it answered.

	A channel is made of each one, three times: as the `data` of an intent, as what a query `returns`,
	and as the `subject` of a replicated channel. The runtime raises where it refuses the schema, and
	that is caught and printed as a `CASE` line. Nothing here knows which it refuses:
	tools/check-transformer.mjs `costless-play` holds each line against what the build said of the
	channel of that name. None of these channels is in a namespace, so the build does not read them.

	The schemas the build lets through are the channels of shared/allowed.ts, declared when that
	module loaded, and a value of some of them crosses the wire.

	Then every function of shared/keys.ts is called, and a channel is made of the map or the set it
	makes: a `KEY` line says whether the runtime raised, and the same stage holds it against what the
	build said of the same expression in shared/keyed.ts.
*/

const Players = game.GetService("Players");

const anyone = nw.policy<unknown>(() => () => nw.allow());
const none = new Map<string, number>();

const refusals = new Array<string>();
nw.observe(rejection => {
	refusals.push(`${rejection.channel} at ${rejection.stage} from ${rejection.player?.Name}: ${rejection.reason}`);
});

/* What the runtime says of a declaration: that it is made, or what it raises. */
function tried(declare: () => unknown): string {
	const [made, raised] = pcall(declare);
	return made ? "declared" : `refused ${raised}`;
}

/* Each schema has a type of its own, and only what the runtime says of it is asked here, so one type stands for them all. */
let cases = 0;
for (const [name, made] of pairs(schemas as unknown as Record<string, nw.Type<string>>)) {
	cases += 1;
	print(`CASE ${name} data ${tried(() => nw.intent({ data: made, rate: 5 }))}`);
	print(`CASE ${name} returns ${tried(() => nw.query({ args: t.boolean, returns: made, rate: 5, timeout: 10, authorize: anyone }))}`);
	print(`CASE ${name} subject ${tried(() => nw.replicate({ subject: made, data: t.u8, audience: nw.audience.everyone, store: nw.store.of(none) }))}`);
}
check("cases: a channel was made of every schema", cases > 0, `${cases} schemas`);

let asked = 0;
for (const [name, make] of pairs(keys as unknown as Record<string, () => nw.Type<string>>)) {
	asked += 1;
	print(`KEY ${name} ${tried(() => nw.intent({ data: make(), rate: 5 }))}`);
}
check("keys: a channel was made of every map and set", asked > 0, `${asked} maps and sets`);

const exact = new Array<string>();
allowed.server.exact.listen((_ctx, value) => {
	exact.push((value as { kinds: string[] }).kinds.join(","));
});
const absent = new Array<string>();
allowed.server.absent.listen((_ctx, value) => {
	absent.push((value as { rows: { kind?: string }[] }).rows.map(row => row.kind ?? "none").join(","));
});
const counts = new Array<number>();
allowed.server.counts.listen((_ctx, value) => {
	counts.push((value as Map<string, number>).get("only") ?? -1);
});
const empties = new Array<string>();
allowed.server.none.listen((_ctx, value) => {
	const got = value as { flags: boolean[]; seq: number };
	empties.push(`${got.flags.size()} flags, seq ${got.seq}`);
});
const bothFlags = new Array<string>();
allowed.server.bothFlags.listen((_ctx, value) => {
	const got = value as Map<boolean, number>;
	bothFlags.push(`${got.size()} entries, ${got.get(true)} and ${got.get(false)}`);
});
allowed.server.hash.handle(() => nw.protocol().hash);

const reports = new Map<Player, { readonly passed: number; readonly failed: ReadonlyArray<string> }>();
allowed.server.report.listen((ctx, report) => {
	reports.set(ctx.player, report);
});

check("game: both reported", waitFor(() => reports.size() >= 2, 60), `${reports.size()} reported`);
check("allowed: four of one literal arrived from both, with no count on the wire", exact.size() === 2 && exact.every(one => one === "drill,drill,drill,drill"), exact.join("; "));
check("allowed: a field that may be absent arrived from both, present and absent", absent.size() === 2 && absent.every(one => one === "drill,none,drill"), absent.join("; "));
check("allowed: a map whose key costs nothing arrived from both, with its one entry", counts.size() === 2 && counts.every(one => one === 7), counts.join("; "));
check("allowed: a list of exact length zero arrived from both as an empty list, with the field after it", empties.size() === 2 && empties.every(one => one === "0 flags, seq 9"), empties.join("; "));
check("allowed: a map of exactly two entries, keyed by a boolean, arrived from both", bothFlags.size() === 2 && bothFlags.every(one => one === "2 entries, 1 and 2"), bothFlags.join("; "));
check("game: nothing refused on the server", refusals.isEmpty(), refusals.join("; "));

Players.GetPlayers()
	.sort((a, b) => a.Name < b.Name)
	.forEach((player, index) => {
		const failed = reports.get(player)?.failed ?? ["no report"];
		check(`client ${index + 1}: every check passed`, failed.isEmpty(), failed.join("; "));
	});

print(`server ${tally.passed} passed, ${tally.failed.size()} failed`);
print(`SIGNATURE ${nw.signature()}`);
