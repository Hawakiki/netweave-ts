/*
	Settings that must type-check: every shape the original's tests/config_ok.luau writes. A rejection
	file is only half a test, and the original shipped a `configure` that refused every call because the
	other half was missing.

	Not carried over: `nw.config.reset()`, which is the library's own seam and not public here.
*/
import nw from "@rbxts/netweave";
import { same } from "./equal_ok";

// Each section on its own.
nw.configure({ rules: { budget: "warn" } });
nw.configure({ limits: { queueCapacity: 512 } });
nw.configure({ contextGuard: false });

// Several fields in one section.
nw.configure({ rules: { parse: "error", authorize: "off", handler: "warn" } });
nw.configure({ limits: { queueCapacity: 512, pendingPerBatch: 64, callsInFlight: 32 } });

// Every rule and every limit by name.
nw.configure({
	rules: {
		parse: "warn",
		budget: "warn",
		authorize: "off",
		handler: "error",
		queue: "warn",
		send: "warn",
		protocol: "error",
		query: "warn",
		direction: "error",
		replicate: "warn",
		rateUnbounded: "warn",
	},
	limits: {
		queueCapacity: 256,
		pendingPerBatch: 256,
		unreliableBytes: 908,
		repeatsPerDiagnostic: 3,
		callsInFlight: 16,
		baselinesPerClient: 512,
		resyncTicks: 30,
	},
	contextGuard: true,
});

// Nothing at all, which reads the settings back.
nw.configure({});

// A severity held in a variable arrives as the union of the three.
const level: nw.Severity = game.PlaceId > 0 ? "warn" : "off";
nw.configure({ rules: { budget: level } });
same<nw.Severity, "off" | "warn" | "error">(true);

// The snapshot is readable, at exactly these types.
const snapshot = nw.configure({ rules: { queue: "off" } });
same<typeof snapshot, nw.Snapshot>(true);
same<typeof snapshot.rules.queue, nw.Severity>(true);
same<typeof snapshot.limits.queueCapacity, number>(true);
same<typeof snapshot.contextGuard, boolean | undefined>(true);
same<keyof nw.Rules, nw.Stage | "rateUnbounded">(true);
export const severity: string = snapshot.rules.queue;
export const capacity: number = snapshot.limits.queueCapacity;

// The exported type builds the argument it names.
const declared: nw.Settings = {
	rules: { budget: "warn" },
	limits: { queueCapacity: 64 },
	contextGuard: false,
};
nw.configure(declared);

// And the sections on their own, which is what a game assembling settings from parts holds.
const limits: nw.Settings = { limits: { pendingPerBatch: 128, baselinesPerClient: 512 } };
nw.configure(limits);
const onlyRules: nw.Rules = { parse: "error" };
const onlyLimits: nw.Limits = { resyncTicks: 60 };
nw.configure({ rules: onlyRules, limits: onlyLimits });
nw.configure({ ...declared, contextGuard: true });

// A plain variable, whose keys are checked one by one rather than as a literal.
const untyped = { limits: { queueCapacity: 64 }, contextGuard: false };
nw.configure(untyped);

same<ReturnType<typeof nw.config.snapshot>, nw.Snapshot>(true);
same<ReturnType<typeof nw.config.describe>, nw.Described[]>(true);
for (const row of nw.config.describe()) {
	same<typeof row, nw.Described>(true);
	same<typeof row.severity, nw.Severity>(true);
	print(row.rule, row.severity, row.default, row.wire, row.summary);
}
