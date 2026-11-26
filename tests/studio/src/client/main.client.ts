import nw from "@rbxts/netweave";
import { check, tally, waitFor } from "shared/check";
import { studio } from "shared/net";
import { seen } from "shared/seen";

const me = game.GetService("Players").LocalPlayer;

const pongs = new Array<{ readonly n: number; readonly at: Vector3 }>();
studio.client.pong.listen(value => {
	pongs.push(value);
});

let lost: string | undefined;
let behind: number | undefined;
studio.client.lost.listen(value => {
	/* Typed as an instance, and this is what checks whether one came. */
	lost = typeIs(value, "Instance") ? value.GetFullName() : `${typeOf(value)} ${tostring(value)}`;
});
studio.client.behind.listen(value => {
	behind = value;
});

seen.scripts.add("main");

function roundTrips() {
	studio.client.ping.send({ n: 7 });
	check("s2: command, then the event it provoked", waitFor(() => pongs.size() > 0), "no pong came back");
	check("s2: the event's payload", pongs[0]?.n === 107 && pongs[0]?.at === new Vector3(1, 2, 3), `got ${pongs[0]?.n} at ${pongs[0]?.at}`);

	const [doubled, failure] = studio.client.double.invoke(21);
	check("s2: query", doubled === 42, `got ${doubled}, ${failure}`);

	check("s2: replicate, a score for both players", waitFor(() => seen.scores.size() === 2, 60), `saw ${seen.scores.size()}`);
	check("s2: replicate, the first value", seen.first.get(me) === 10, `got ${seen.first.get(me)}`);
	check("s2: replicate, the change the command made", waitFor(() => seen.scores.get(me) === 11), `got ${seen.scores.get(me)}`);
}

function scripts() {
	check("s3: every client script ran", waitFor(() => seen.scripts.has("a") && seen.scripts.has("b")), "a or b did not finish");
	const [theirs, failure] = studio.client.hash.invoke(true);
	check("s3: the server's protocol", theirs === nw.protocol().hash, `${theirs ?? failure} against ${nw.protocol().hash}`);
	check("s3: nothing refused here", seen.refusals.isEmpty(), seen.refusals.join("; "));
}

/* After every check, because it may cost the rest of the batch it arrives in. */
function measure(): Array<string> {
	waitFor(() => behind !== undefined, 5);
	const refused = seen.refusals.map(line => line.sub(1, 150));
	return [
		`lost: ${lost ?? "did not arrive"}`,
		`behind it: ${behind === undefined ? "did not arrive" : `arrived (${behind})`}`,
		...refused.filter((_, index) => index < 2),
	];
}

roundTrips();
scripts();
studio.client.report.send({ passed: tally.passed, failed: tally.failed.filter((_, index) => index < 8).map(line => line.sub(1, 160)) });
studio.client.measured.send(measure());
print(`SIGNATURE ${nw.protocol().hash}`);
