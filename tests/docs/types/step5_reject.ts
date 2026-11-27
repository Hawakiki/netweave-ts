/* What Step 5 of the tutorial says does not compile (docs/tutorial/step5-refusals.md). */
import nw from "@rbxts/netweave";

// A rule or a limit that does not exist.
nw.configure({ rules: { authorise: "warn" } }); // error: authorise is not a key of rules
nw.configure({ limits: { queueSize: 512 } }); // error: queueSize is not a key of limits

// A severity that is not one of the three.
nw.configure({ rules: { authorize: "loud" } }); // error: Type '"loud"' is not assignable to type 'Severity
