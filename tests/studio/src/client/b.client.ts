import { studio } from "shared/net";
import { seen } from "shared/seen";

/* S3: a script that only listens. */
studio.client.score.listen((subject, value) => {
	if (value === undefined) {
		seen.scores.delete(subject);
		return;
	}
	if (!seen.first.has(subject)) seen.first.set(subject, value.points);
	seen.scores.set(subject, value.points);
});
seen.scripts.add("b");
