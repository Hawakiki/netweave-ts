import nw, { types as t } from "@rbxts/netweave";

const allow = nw.policy<unknown>(() => () => nw.allow());

nw.configure({ rules: { handlers: "warn" } }); // expect: TS2322 // note: netweave nw.configure has no rule `handlers`. Did you mean `handler`?
nw.configure({ limits: { queueCapacitiy: 8 } }); // expect: TS2322 // note: netweave nw.configure has no limit `queueCapacitiy`. Did you mean `queueCapacity`?

export const net = nw.namespace("net", {
	fire: nw.command({ data: t.u8, rates: 10, authorize: allow }), // expect: TS2322 // note: netweave nw.command has no `rates`. Did you mean `rate`?
	look: nw.intent({ data: t.u8, rate: 10, maxbytes: 4 }), // expect: TS2322 // note: netweave nw.intent has no `maxbytes`. Did you mean `maxBytes`?
	// The wrong key also costs the inference of `returns`, which is then refused as well (TS2741), with no line after it.
	stock: nw.query({ args: t.u8, returns: t.u8, rate: 1, timeOut: 1, authorize: allow }), // expect: TS2741 // expect: TS2322 // note: netweave nw.query has no `timeOut`. Did you mean `timeout`?
	boom: nw.event({ data: t.u8, audience: nw.audience.everyone, ratelimit: 5 }), // expect: TS2322 // note: netweave nw.event has no `ratelimit`. It takes data, audience, unreliable.
});
