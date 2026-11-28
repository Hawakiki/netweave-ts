// netweave:expect 8
/*
	Settings that must not type-check, one for one with the original's tests/config_reject.luau. A
	misspelt rule is the case that matters: it reads as "I configured this" while the default stays in
	force. tests/types/config_ok.ts is the positive half.
*/
import nw from "@rbxts/netweave";

// G1. A rule that does not exist.
nw.configure({ rules: { handlers: "warn" } }); // netweave:reject Forbidden<"nw.configure: no such rule `handlers`. Known rules: authorize, budget, direction, handler, parse, protocol, query, queue, rateUnbounded, replicate, send">

// G2. A severity that is not a string at all.
nw.configure({ rules: { parse: 2 } }); // netweave:reject Type 'number' is not assignable to type 'Severity | undefined'

// G3. A limit that does not exist.
nw.configure({ limits: { queueCapacitiy: 8 } }); // netweave:reject Forbidden<"nw.configure: no such limit `queueCapacitiy`. Known limits: baselinesPerClient, callsInFlight, pendingPerBatch, queueCapacity, repeatsPerDiagnostic, resyncTicks, unreliableBytes">

// G4. A limit that is not a number.
nw.configure({ limits: { queueCapacity: "512" } }); // netweave:reject Type 'string' is not assignable to type 'number'

// G5. A top-level setting that does not exist.
nw.configure({ rule: {} }); // netweave:reject Forbidden<"nw.configure: no such setting `rule`. Known settings: contextGuard, limits, rules">

// G6. `contextGuard` is a boolean.
nw.configure({ contextGuard: "on" }); // netweave:reject Type 'string' is not assignable to type 'boolean | undefined'

// G7. Settings are a table.
nw.configure(7); // netweave:reject Argument of type 'number' is not assignable to parameter of type '{ readonly rules?

// G8. The snapshot is not a way to set anything.
nw.config.snapshot().rules.parse = "off"; // netweave:reject Cannot assign to 'parse' because it is a read-only property
