import nw, { types as t } from "@rbxts/netweave";

const allow = nw.policy<unknown>(() => () => nw.allow());
const X = t.struct({ x: t.u8 });
const store = nw.store.of(new Map<number, { x: number }>());
const everyone = nw.audience.everyone;

/* A value of the wrong kind for a setting: a rule, a limit, a setting of the top level, written there. */
nw.configure({ rules: { parse: 2 } }); // expect: TS2322 // note: netweave nw.configure takes `rules.parse` as "off", "warn" or "error", and this is a number
nw.configure({ rules: { parse: "loud" } }); // expect: TS2322 // note: netweave nw.configure takes `rules.parse` as "off", "warn" or "error"
nw.configure({ limits: { queueCapacity: "512" } }); // expect: TS2322 // note: netweave nw.configure takes `limits.queueCapacity` as a number, and this is a string
nw.configure({ contextGuard: "on" }); // expect: TS2322 // note: netweave nw.configure takes `contextGuard` as a boolean, and this is a string
nw.configure({ rules: "warn" }); // expect: TS2322 // note: netweave nw.configure takes `rules` as an object such as { parse: "warn" }, and this is a string
nw.configure({ limits: 512 }); // expect: TS2322 // note: netweave nw.configure takes `limits` as an object such as { queueCapacity: 512 }, and this is a number

/* The same through a variable, where TypeScript's error is a chain that goes into each key. */
const loudRule = { rules: { parse: 2 } };
nw.configure(loudRule); // expect: TS2345 // note: netweave nw.configure takes `rules.parse` as "off", "warn" or "error", and this is a number
const wideRule = { rules: { parse: "warn" } };
nw.configure(wideRule); // expect: TS2345 // note: netweave nw.configure takes `rules.parse` as "off", "warn" or "error", and this is a string
const textLimit = { limits: { queueCapacity: "512" } };
nw.configure(textLimit); // expect: TS2345 // note: netweave nw.configure takes `limits.queueCapacity` as a number, and this is a string
const textGuard = { contextGuard: "on" };
nw.configure(textGuard); // expect: TS2345 // note: netweave nw.configure takes `contextGuard` as a boolean, and this is a string
const limits = { resyncTicks: true };
nw.configure({ limits }); // expect: TS2322 // note: netweave nw.configure takes `limits.resyncTicks` as a number, and this is a boolean

/* A key the class needs is left out: every key of every class. */
export const needs = nw.namespace("needs", {
	commandData: nw.command({ rate: 1, authorize: allow }), // expect: TS2345 // note: netweave nw.command needs `data`: the schema of the value it carries
	commandRate: nw.command({ data: X, authorize: allow }), // expect: TS2345 // note: netweave nw.command needs `rate`: how many times a second one player may send it
	commandAuthorize: nw.command({ data: X, rate: 1 }), // expect: TS2345 // note: netweave nw.command needs `authorize`: who may send it, as a policy made with nw.policy
	intentData: nw.intent({ rate: 1 }), // expect: TS2345 // note: netweave nw.intent needs `data`: the schema of the value it carries
	intentRate: nw.intent({ data: X }), // expect: TS2345 // note: netweave nw.intent needs `rate`: how many times a second one player may send it
	signalData: nw.signal({ rate: 1 }), // expect: TS2345 // note: netweave nw.signal needs `data`: the schema of the value it carries
	signalRate: nw.signal({ data: X }), // expect: TS2345 // note: netweave nw.signal needs `rate`: how many times a second one player may send it
	queryArgs: nw.query({ returns: X, rate: 1, timeout: 1, authorize: allow }), // expect: TS2345 // note: netweave nw.query needs `args`: the schema of what the client asks
	queryReturns: nw.query({ args: X, rate: 1, timeout: 1, authorize: allow }), // expect: TS2345 // note: netweave nw.query needs `returns`: the schema of what the server answers
	queryRate: nw.query({ args: X, returns: X, timeout: 1, authorize: allow }), // expect: TS2345 // note: netweave nw.query needs `rate`: how many times a second one player may send it
	queryTimeout: nw.query({ args: X, returns: X, rate: 1, authorize: allow }), // expect: TS2345 // note: netweave nw.query needs `timeout`: how many seconds the client waits for the answer
	queryAuthorize: nw.query({ args: X, returns: X, rate: 1, timeout: 1 }), // expect: TS2345 // note: netweave nw.query needs `authorize`: who may send it, as a policy made with nw.policy
	stateData: nw.state({ audience: everyone }), // expect: TS2345 // note: netweave nw.state needs `data`: the schema of the value it carries
	stateAudience: nw.state({ data: X }), // expect: TS2345 // note: netweave nw.state needs `audience`: which players it reaches, as in nw.audience.everyone
	eventData: nw.event({ audience: everyone }), // expect: TS2345 // note: netweave nw.event needs `data`: the schema of the value it carries
	eventAudience: nw.event({ data: X }), // expect: TS2345 // note: netweave nw.event needs `audience`: which players it reaches, as in nw.audience.everyone
	replicateSubject: nw.replicate({ data: X, audience: everyone, store }), // expect: TS2345 // note: netweave nw.replicate needs `subject`: the schema of the key, and the client keeps one value for each key
	replicateData: nw.replicate({ subject: t.u16, audience: everyone, store }), // expect: TS2345 // note: netweave nw.replicate needs `data`: the schema of the value it carries
	replicateAudience: nw.replicate({ subject: t.u16, data: X, store }), // expect: TS2345 // note: netweave nw.replicate needs `audience`: which players it reaches, as in nw.audience.everyone
	replicateStore: nw.replicate({ subject: t.u16, data: X, audience: everyone }), // expect: TS2345 // note: netweave nw.replicate needs `store`: where the values are, as in nw.store.of(map)
});

/* Several left out at once, which TypeScript lists in the order of its own declarations: named in the order the class takes them. */
export const two = nw.command({ data: X }); // expect: TS2345 // note: netweave nw.command needs `rate` and `authorize`
export const five = nw.query({}); // expect: TS2345 // note: netweave nw.query needs `args`, `returns`, `rate`, `timeout` and `authorize`
export const three = nw.replicate({ data: X }); // expect: TS2345 // note: netweave nw.replicate needs `subject`, `audience` and `store`

/* The spec in a variable, and spread from one: the keys are read off its type. */
const rateless = { data: X, authorize: allow };
export const passed = nw.command(rateless); // expect: TS2345 // note: netweave nw.command needs `rate`: how many times a second one player may send it
const bare = { data: X };
export const passedTwo = nw.command(bare); // expect: TS2345 // note: netweave nw.command needs `rate` and `authorize`
export const spread = nw.command({ ...bare, authorize: allow }); // expect: TS2345 // note: netweave nw.command needs `rate`: how many times a second one player may send it

/* A value of the wrong kind for a key of a channel, written there: every key that takes a number or a boolean. */
const burst = "4";
export const kinds = nw.namespace("kinds", {
	commandRate: nw.command({ data: X, rate: "20", authorize: allow }), // expect: TS2322 // note: netweave nw.command takes `rate` as a number, and this is a string
	commandBurst: nw.command({ data: X, rate: 20, burst: true, authorize: allow }), // expect: TS2322 // note: netweave nw.command takes `burst` as a number, and this is a boolean
	commandMaxBytes: nw.command({ data: X, rate: 20, authorize: allow, maxBytes: "4" }), // expect: TS2322 // note: netweave nw.command takes `maxBytes` as a number, and this is a string
	intentBurst: nw.intent({ data: X, rate: 60, burst: "60" }), // expect: TS2322 // note: netweave nw.intent takes `burst` as a number, and this is a string
	intentUnreliable: nw.intent({ data: X, rate: 60, unreliable: 1 }), // expect: TS2322 // note: netweave nw.intent takes `unreliable` as a boolean, and this is a number
	signalRate: nw.signal({ data: X, rate: undefined }), // expect: TS2322 // note: netweave nw.signal takes `rate` as a number, and this is undefined
	signalMaxBytes: nw.signal({ data: X, rate: 1, maxBytes: { bytes: 4 } }), // expect: TS2322 // note: netweave nw.signal takes `maxBytes` as a number
	signalUnreliable: nw.signal({ data: X, rate: 1, unreliable: "yes" }), // expect: TS2322 // note: netweave nw.signal takes `unreliable` as a boolean, and this is a string
	queryTimeout: nw.query({ args: X, returns: X, rate: 1, timeout: "5", authorize: allow }), // expect: TS2322 // note: netweave nw.query takes `timeout` as a number, and this is a string
	queryRate: nw.query({ args: X, returns: X, rate: "1", timeout: 5, authorize: allow }), // expect: TS2322 // note: netweave nw.query takes `rate` as a number, and this is a string
	stateUnreliable: nw.state({ data: X, audience: everyone, unreliable: "yes" }), // expect: TS2322 // note: netweave nw.state takes `unreliable` as a boolean, and this is a string
	eventUnreliable: nw.event({ data: X, audience: everyone, unreliable: 0 }), // expect: TS2322 // note: netweave nw.event takes `unreliable` as a boolean, and this is a number
	shorthand: nw.intent({ data: X, rate: 60, burst }), // expect: TS2322 // note: netweave nw.intent takes `burst` as a number, and this is a string
	quoted: nw.intent({ data: X, rate: 60, "burst": "4" }), // expect: TS2322 // note: netweave nw.intent takes `burst` as a number, and this is a string
});

/* The same through a variable. */
const textBurst = { data: X, rate: 60, burst: "60" };
export const passedBurst = nw.intent(textBurst); // expect: TS2345 // note: netweave nw.intent takes `burst` as a number, and this is a string
const textTimeout = { args: X, returns: X, rate: 1, timeout: "5", authorize: allow };
export const passedTimeout = nw.query(textTimeout); // expect: TS2345 // note: netweave nw.query takes `timeout` as a number, and this is a string
const textUnreliable = { data: X, audience: everyone, unreliable: "yes" };
export const passedUnreliable = nw.event(textUnreliable); // expect: TS2345 // note: netweave nw.event takes `unreliable` as a boolean, and this is a string

/*
	What gets no line. A key that takes a schema, a policy, an audience or a store: TypeScript names the
	two types, and which is wrong is the game's to say.
*/
const other = nw.policy((_config: object) => (_ctx: nw.Ctx, _payload: { y: string }) => nw.allow());
const wrongValues = nw.store.of(new Map<number, { y: string }>());
export const policyOfAnother = nw.command({ data: X, rate: 1, authorize: other }); // expect: TS2322
export const notAPolicy = nw.command({ data: X, rate: 1, authorize: 5 }); // expect: TS2322
export const storeOfAnother = nw.replicate({ subject: t.u16, data: X, audience: everyone, store: wrongValues }); // expect: TS2322
export const notASchema = nw.intent({ data: 5, rate: 1 }); // expect: TS2322
export const notAnAudience = nw.state({ data: X, audience: "everyone" }); // expect: TS2322
/* A key the class forbids has netweave's own refusal, whatever its value is. */
export const forbidden = nw.state({ data: X, audience: everyone, rate: "5" }); // expect: TS2322
/* What is not a spec or the settings at all. */
nw.configure(7); // expect: TS2345
/* The same two errors outside any declaration: a call of the game's own, and a variable. */
function limited(spec: { rate: number; burst?: number }) {
	return spec.rate;
}
export const ownKind = limited({ rate: "20" }); // expect: TS2322
export const ownNeed = limited({ burst: 1 }); // expect: TS2345
const ownSpec = { rate: 1, burst: "4" };
export const ownPassed = limited(ownSpec); // expect: TS2345
export const count: number = "three"; // expect: TS2322
