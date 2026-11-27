/* What Step 5 of the tutorial shows that is not in the game it builds (docs/tutorial/step5-refusals.md). */
import nw from "@rbxts/netweave";

// An observer written on its own names the type of what it is given.
function logRefusal(rejection: nw.Rejection) {
	const stage: nw.Stage = rejection.stage;
	print(`${rejection.channel} ${stage} ${rejection.player?.Name} ${rejection.reason} ${rejection.bytes}`);
}

// `observe` returns the function that detaches the observer.
export const stop = nw.observe(logRefusal);

export function report() {
	// What is in force, and every rule with its setting, its default and what it reports.
	print(nw.config.snapshot().rules.authorize);
	for (const row of nw.config.describe()) print(row.rule, row.severity, row.default, row.summary);
}
