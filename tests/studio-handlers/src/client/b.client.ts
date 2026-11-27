import { listen } from "@rbxts/netweave/macros";
import { m2 } from "shared/net";
import { seen } from "shared/seen";

/* A script that only listens, with a static method: it is attached when the class is defined, and the class is never named again. */
class Scores {
	@listen(m2.client.score)
	private static score(subject: Player, value: { readonly points: number } | undefined) {
		if (value === undefined) {
			seen.scores.delete(subject);
			return;
		}
		if (!seen.first.has(subject)) seen.first.set(subject, value.points);
		seen.scores.set(subject, value.points);
	}
}

seen.scripts.add("b");
