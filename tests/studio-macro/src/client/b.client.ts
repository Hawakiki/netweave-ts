import { m1 } from "shared/net";
import { seen } from "shared/seen";

/* A script that only listens. */
m1.client.score.listen((subject, value) => {
	if (value === undefined) {
		seen.scores.delete(subject);
		return;
	}
	if (!seen.first.has(subject)) seen.first.set(subject, value.points);
	seen.scores.set(subject, value.points);
});
seen.scripts.add("b");
