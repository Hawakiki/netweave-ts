// netweave:expect 87
/*
	What must not type-check here and has no case in the original's rejection files: what Luau's
	analyzer accepts in silence, what only TypeScript can get wrong, and every class by name where the
	original tests one.

	The numbers of the P, C, W and E cases are those of the port's spike (reports/spike/types), so a
	gap is a case that moved or that nothing can refuse. The end of the file says which.
*/
import nw, { types as t } from "@rbxts/netweave";

const X = t.struct({ x: t.u8 });
const allow = nw.policy(() => () => nw.allow());
const other = nw.policy(() => (_ctx: nw.Ctx, r: { y: string }) => (r.y === "a" ? nw.allow() : nw.deny("x")));
const held = new Map<number, { x: number }>();
const store = nw.store.of(held);
const everyone = nw.audience.everyone;

const ns = nw.namespace("p", {
	num: nw.signal({ data: t.u8, rate: 1 }),
	sig: nw.signal({ data: X, rate: 1 }),
	cmd: nw.command({ data: X, rate: 1, authorize: allow }),
	wide: nw.command({ data: t.struct({ x: t.u8, y: t.u8 }), rate: 1, authorize: allow }),
	st: nw.state({ data: X, audience: nw.audience.owner }),
	ev: nw.event({ data: X, audience: everyone }),
	rep: nw.replicate({ subject: t.u16, data: X, audience: everyone, store }),
	get: nw.query({ args: t.u8, returns: t.struct({ a: t.u8 }), rate: 1, timeout: 1, authorize: allow }),
});

// Policies -------------------------------------------------------------------------------------

// P1. A policy for another payload. The original does not compare the two.
export const p1 = nw.command({ data: X, rate: 1, authorize: other }); // netweave:reject 'Policy<{ y: string; }>' is not assignable to type 'Configured<

// P1b. The same on a query, whose policy reads `args`.
export const p1b = nw.query({ args: X, returns: X, rate: 1, timeout: 1, authorize: other }); // netweave:reject 'Policy<{ y: string; }>' is not assignable to type 'Configured<

// P2. Something that is not a policy.
export const p2 = nw.command({ data: X, rate: 1, authorize: 5 }); // netweave:reject Type 'number' is not assignable to type 'Configured<

// P21. A check that returns a boolean.
export const p21 = nw.policy(() => () => true); // netweave:reject Type 'boolean' is not assignable to type 'Verdict'

// P25. A denial without a reason.
export const p25 = nw.deny(); // netweave:reject Expected 1 arguments, but got 0

// P33. An inline policy's payload comes from `data`, so a field it does not have is refused.
export const p33 = nw.command({
	data: X,
	rate: 1,
	authorize: nw.policy(() => (_ctx, shot) => (shot.nope ? nw.allow() : nw.deny(""))), // netweave:reject Property 'nope' does not exist on type 'Simplify<{ x: number; } & {}>'
});

// P34. Composed policies ask for the intersection, so one that does not fit is not hidden by one that does.
const reads = nw.policy(() => (_ctx: nw.Ctx, r: { x: number }) => nw.allow(r));
export const p34 = nw.command({ data: X, rate: 1, authorize: nw.all(reads, other) }); // netweave:reject 'Configured<{ x: number; } & { y: string; }>' is not assignable to type 'Configured<

// P37. Composing nothing would authorize everyone.
export const p37 = nw.all(); // netweave:reject Expected at least 1 arguments, but got 0

// P45. Configuring a composition. The original's type allows it, and every such call raises.
export const p45 = nw.all(allow, reads)({}); // netweave:reject This expression is not callable

// E7. An `any` policy inside `nw.all` does not reach the channel: in Luau it erases the namespace's views.
const anyPolicy = nw.policy(() => (_ctx: nw.Ctx, _r: any) => nw.allow());
const withAny = nw.namespace("withAny", {
	a: nw.command({ data: X, rate: 1, authorize: nw.all(allow, anyPolicy) }),
	b: nw.command({ data: X, rate: 1, authorize: allow }),
});
withAny.server.a.listen((_ctx, v) => {
	print(v.nope); // netweave:reject Property 'nope' does not exist on type 'Simplify<{ x: number; } & {}> & TrustedMark'
});

// E7b. Nor the channel beside it.
withAny.server.b.listen((_ctx, v) => {
	print(v.nope); // netweave:reject Property 'nope' does not exist on type 'Simplify<{ x: number; } & {}> & TrustedMark'
});

// E8. A channel that is refused is refused on its own line.
const broken = nw.namespace("broken", {
	bad: nw.command({ data: X, authorize: allow }), // netweave:reject Property 'rate' is missing
	good: nw.command({ data: X, rate: 1, authorize: allow }),
});

// E8b. And the channel beside it keeps its payload.
broken.server.good.listen((_ctx, v) => {
	const _mistyped: string = v.x; // netweave:reject Type 'number' is not assignable to type 'string'
});

// Stores ---------------------------------------------------------------------------------------

// P3. A store without its two functions.
export const p3 = nw.replicate({ subject: t.u16, data: X, audience: everyone, store: {} }); // netweave:reject missing the following properties from type 'Store<number, { readonly x: number; }>': subjects, read

// P4. A store whose values are not the payload.
const wrongValues = nw.store.of(new Map<number, { y: string }>());
export const p4 = nw.replicate({ subject: t.u16, data: X, audience: everyone, store: wrongValues }); // netweave:reject 'Store<number, { y: string; }>' is not assignable to type 'Store<number, { readonly x: number; }>'

// P4b. A store whose keys are not the subject.
const wrongKeys = nw.store.of(new Map<string, { x: number }>());
export const p4b = nw.replicate({ subject: t.u16, data: X, audience: everyone, store: wrongKeys }); // netweave:reject 'Store<string, { x: number; }>' is not assignable to type 'Store<number, { readonly x: number; }>'

// S1. An array as a store: it counts from 0 here and from 1 in Luau, so the subjects would be off by one.
export const s1 = nw.store.of([{ x: 1 }]); // netweave:reject '{ x: number; }[]' is not assignable to parameter of type 'ReadonlyMap<unknown, unknown>'

// Schemas --------------------------------------------------------------------------------------

// P5. A query that returns a top-level optional: `invoke` reports failure as undefined.
export const p5 = nw.query({ args: t.u8, returns: t.optional(t.u8), rate: 1, timeout: 1, authorize: allow }); // netweave:reject Forbidden<"A query cannot return a top-level optional

// P6. A map keyed by a table, which decodes to a fresh one nobody can look up.
export const p6 = t.map(X, t.u8); // netweave:reject Forbidden<"A map key must be

// P6b. By a vector.
export const p6b = t.map(t.vector3, t.u8); // netweave:reject Forbidden<"A map key must be

// P6c. A set of tables.
export const p6c = t.set(X); // netweave:reject Forbidden<"A map key must be

// P7. An optional of an optional.
export const p7: nw.Type<number | undefined> = t.optional(t.optional(t.u8)); // netweave:reject Forbidden<"An optional cannot wrap an optional.">

// P8. An array of optionals without an exact length.
export const p8: nw.Type<(number | undefined)[]> = t.array(t.optional(t.u8)); // netweave:reject Forbidden<"An array of optionals needs an exact length

// P8b. Inside a struct.
export const p8b = t.struct({ a: t.array(t.optional(t.u8)) }); // netweave:reject Forbidden<"An array of optionals needs an exact length

// P10. `charset` and `pattern` together.
export const p10 = t.string(0, 5, { charset: "a", pattern: "b" }); // netweave:reject Type 'string' is not assignable to type 'undefined'

// P11. A misspelt string option.
export const p11 = t.string(0, 5, { utf: true }); // netweave:reject 'utf' does not exist in type 'TextOptions'

// P12. An enum given a list: the runtime takes a table of keys.
export const p12 = t.enum(["a"]); // netweave:reject Type 'string' is not assignable to type 'true'

// P26a. An enum with no variant.
export const p26a = t.enum({}); // netweave:reject Forbidden<"An enum needs at least one variant.">

// P26b. A struct with no field.
export const p26b = t.struct({}); // netweave:reject Forbidden<"A struct needs at least one field.">

// P26c. A union with no branch.
export const p26c = t.union({}); // netweave:reject Forbidden<"A union needs at least one branch.">

// P35. A tag no branch has.
const union = t.union({ move: t.u8, wait: t.boolean });
export const p35: nw.PayloadOf<typeof union> = { tag: "mov", value: 1 }; // netweave:reject '"mov"' is not assignable to type '"move" | "wait"'

// P36. A class that does not exist.
export const p36 = t.instance("Sond"); // netweave:reject '"Sond"' is not assignable to parameter of type 'keyof Instances'

// Trust ----------------------------------------------------------------------------------------

function needsNumber(_n: nw.Trusted<number>) {}
function needsTable(_r: nw.Trusted<{ x: number }>) {}

// P13. A scalar from a signal. The original cannot brand scalars.
ns.server.num.listen((_ctx, n) => {
	needsNumber(n); // netweave:reject 'number & UntrustedMark' is not assignable to parameter of type 'number & TrustedMark'
});

// P14. The mark forged by its Luau name.
const forged = { x: 1, __nwTrusted: true };
needsTable(forged); // netweave:reject Property '[trusted]' is missing in type '{ x: number; __nwTrusted: boolean; }'

// P15. An untrusted payload washed through `validate`.
ns.server.sig.listen((_ctx, v) => {
	nw.validate(X, v); // netweave:reject Forbidden<"nw.validate is not an untrust.
});

// P15b. A scalar one.
ns.server.num.listen((_ctx, n) => {
	nw.validate(t.u8, n); // netweave:reject Forbidden<"nw.validate is not an untrust.
});

// P15c. An optional one, whose mark sits inside a union.
export function launder(v: nw.Untrusted<{ x: number } | undefined>) {
	nw.validate(X, v); // netweave:reject Forbidden<"nw.validate is not an untrust.
}

// Views ----------------------------------------------------------------------------------------

// P16. A field the schema does not have.
ns.client.cmd.send({ x: 1, extra: 2 }); // netweave:reject 'extra' does not exist in type '{ readonly x: number; }'

// P17. A field of the wrong type.
ns.client.cmd.send({ x: "1" }); // netweave:reject Type 'string' is not assignable to type 'number'

// P18. A replicated value is undefined when the subject goes away.
ns.client.rep.listen((_subject, v) => {
	print(v.x); // netweave:reject 'v' is possibly 'undefined'
});

// P19. And frozen, being the client's baseline.
ns.client.rep.listen((_subject, v) => {
	if (v !== undefined) v.x = 3; // netweave:reject Cannot assign to 'x' because it is a read-only property
});

// P20. The context is read-only.
ns.server.cmd.listen(ctx => {
	ctx.channel = "x"; // netweave:reject Cannot assign to 'channel' because it is a read-only property
});

// P27. An answer that is not the declared one.
ns.server.get.handle(() => ({ b: 1 })); // netweave:reject Property 'a' is missing in type '{ b: number; }'

// P28. An answer read before asking whether there is one.
const [answer] = ns.client.get.invoke(1);
print(answer.a); // netweave:reject 'answer' is possibly 'undefined'

// P40. An audience whose scope was widened away has no `broadcast`.
const widened: nw.Audience = nw.audience.owner;
const loose = nw.namespace("loose", { e: nw.event({ data: X, audience: widened }) });
loose.server.e.broadcast({ x: 1 }); // netweave:reject Property 'broadcast' does not exist on type 'Publisher<

// C1. The original's canary: after `Views` is written as an annotation, direction still holds.
const guarded = nw.namespace("guarded", { fire: nw.command({ data: X, rate: 10, authorize: allow }) });
const erased: nw.Views<typeof guarded.channels> = guarded;
erased.server.fire.send({ x: 1 }); // netweave:reject Property 'send' does not exist on type 'Inbound<

// C2. And so does the payload.
erased.server.fire.listen((_ctx, payload) => {
	const _mistyped: string = payload.x; // netweave:reject Type 'number' is not assignable to type 'string'
});

// W1. A sender that needs more fields is not one that needs fewer. Methods are bivariant without `in`.
export const w1: nw.Sender<{ x: number }> = ns.client.wide; // netweave:reject to type 'Sender<{ x: number; }>'

// W2. A channel seen through a mutable type: readonly properties are assignable to mutable ones.
export const w2: { rate?: number } = ns.channels.cmd; // netweave:reject has no properties in common with type '{ rate?: number | undefined; }'

// W4. A signal's server side seen as one that hands out trusted values. Bivariant without `out`.
export const w4: nw.Inbound<nw.Trusted<{ x: number }>> = ns.server.sig; // netweave:reject to type 'Inbound<{ x: number; } & TrustedMark>'

// W5. A publisher that needs more fields is not one that needs fewer.
const wideState = nw.namespace("wideState", {
	st: nw.state({ data: t.struct({ x: t.u8, y: t.u8 }), audience: nw.audience.owner }),
	ev: nw.event({ data: t.struct({ x: t.u8, y: t.u8 }), audience: everyone }),
	get: nw.query({ args: t.struct({ x: t.u8, y: t.u8 }), returns: X, rate: 1, timeout: 1, authorize: allow }),
});
export const w5: nw.Publisher<{ x: number }> = wideState.server.st; // netweave:reject to type 'Publisher<{ x: number; }>'

// W6. Nor a broadcaster.
export const w6: nw.Broadcaster<{ x: number }> = wideState.server.ev; // netweave:reject to type 'Broadcaster<{ x: number; }>'

// W7. Nor an invoker.
export const w7: nw.Invoker<{ x: number }, { x: number }> = wideState.client.get; // netweave:reject to type 'Invoker<{ x: number; }, { x: number; }>'

// W8. A query's server side that answers with fewer fields is not one that answers with more.
export const w8: nw.Handling<{ x: number }, { x: number }> = nw.namespace("w8", { // netweave:reject to type 'Handling<{ x: number; }, { x: number; }>'
	get: nw.query({ args: X, returns: t.struct({ x: t.u8, y: t.u8 }), rate: 1, timeout: 1, authorize: allow }),
}).server.get;

// async: a handler that returns a Promise has already returned ---------------------------------

// P30. A command's handler.
ns.server.cmd.listen(async (_ctx, v) => print(v.x)); // netweave:reject Forbidden<"A handler must not be async.

// P30b. An event's, on the client.
ns.client.ev.listen(async v => print(v.x)); // netweave:reject Forbidden<"A handler must not be async.

// P30c. A replicated channel's.
ns.client.rep.listen(async (_subject, v) => print(v?.x)); // netweave:reject Forbidden<"A handler must not be async.

// P31. A policy's check.
export const p31 = nw.policy(() => async () => nw.allow()); // netweave:reject 'Promise<Verdict>' is missing the following properties from type 'Verdict'

// P32. A query's `handle`.
ns.server.get.handle(async () => ({ a: 1 })); // netweave:reject Property 'a' is missing in type 'Promise<{ a: number; }>'

// Required keys the original's file does not name class by class ---------------------------------

// R1. An intent with no rate, G2.
export const r1 = nw.intent({ data: X }); // netweave:reject Property 'rate' is missing

// R2. A query with no rate, G2.
export const r2 = nw.query({ args: X, returns: X, timeout: 1, authorize: allow }); // netweave:reject Property 'rate' is missing

// R3. A query with no timeout: a request that never resolves is a leaked thread.
export const r3 = nw.query({ args: X, returns: X, rate: 1, authorize: allow }); // netweave:reject Property 'timeout' is missing

// R4. An event with no audience, G3.
export const r4 = nw.event({ data: X }); // netweave:reject Property 'audience' is missing

// R5. A replicated channel with no audience, G3.
export const r5 = nw.replicate({ subject: t.u16, data: X, store }); // netweave:reject Property 'audience' is missing

// R6. A channel with no data.
export const r6 = nw.signal({ rate: 1 }); // netweave:reject Property 'data' is missing

// Keys another class owns, each with its reason --------------------------------------------------

// K1. An audience on an inbound class.
export const k1 = nw.command({ data: X, rate: 1, authorize: allow, audience: everyone }); // netweave:reject Forbidden<"Only state, event and replicate have an audience.

// K2. A reply on a class that does not reply.
export const k2 = nw.command({ data: X, rate: 1, authorize: allow, returns: X }); // netweave:reject Forbidden<"Only a query replies

// K3. `data` on a query.
export const k3 = nw.query({ args: X, returns: X, rate: 1, timeout: 1, authorize: allow, data: X }); // netweave:reject Forbidden<"A query carries args and returns, not data.">

// K4. A subject on a class that names none.
export const k4 = nw.state({ data: X, audience: everyone, subject: t.u16 }); // netweave:reject Forbidden<"Only replicate reads from a store and names a subject.">

// K5. `unreliable` on a command.
export const k5 = nw.command({ data: X, rate: 1, authorize: allow, unreliable: true }); // netweave:reject Forbidden<"This class has to arrive.

// K6. A policy on an outbound class.
export const k6 = nw.state({ data: X, audience: everyone, authorize: allow }); // netweave:reject Forbidden<"A channel that authorizes is a command or a query.

// K7. A budget on a replicated channel.
export const k7 = nw.replicate({ subject: t.u16, data: X, audience: everyone, store, rate: 1 }); // netweave:reject Forbidden<"The server is the sender on this class

// Keys through a variable, where TypeScript's own excess-property check does not look ------------

// P23b. Another class's key.
const borrowed = { data: X, rate: 1, authorize: allow };
export const p23b = nw.signal(borrowed); // netweave:reject Forbidden<"A channel that authorizes is a command or a query.

// V1. A misspelt key on a command.
const v1Spec = { data: X, rate: 1, authorize: allow, maxbytes: 4 };
export const v1 = nw.command(v1Spec); // netweave:reject Forbidden<"nw.command has no `maxbytes`. Did you mean `maxBytes`? It takes data, rate, burst, maxBytes, authorize —

// V2. On an intent.
const v2Spec = { data: X, rate: 1, bursts: 4 };
export const v2 = nw.intent(v2Spec); // netweave:reject Forbidden<"nw.intent has no `bursts`. It takes data, rate, burst, maxBytes, unreliable —

// V3. On a signal, P23 of the spike.
const v3Spec = { data: X, rate: 1, authorise: 1 };
export const v3 = nw.signal(v3Spec); // netweave:reject Forbidden<"nw.signal has no `authorise`. It takes data, rate, burst, maxBytes, unreliable —

// V4. On a query.
const v4Spec = { args: X, returns: X, rate: 1, timeout: 1, authorize: allow, timeOut: 5 };
export const v4 = nw.query(v4Spec); // netweave:reject Forbidden<"nw.query has no `timeOut`. Did you mean `timeout`? It takes args, returns, rate, burst, maxBytes, timeout, authorize —

// V4b. On a query, written inline. TypeScript words that error with R left as any, and `returns`, which is
// right, must not be refused beside it (TS2741): the line has the one error, at the key.
export const v4b = nw.query({ args: X, returns: X, rate: 1, timeOut: 1, authorize: allow }); // netweave:reject Forbidden<"nw.query has no `timeOut`. Did you mean `timeout`?

// V5. On a state.
const v5Spec = { data: X, audience: everyone, Unreliable: true };
export const v5 = nw.state(v5Spec); // netweave:reject Forbidden<"nw.state has no `Unreliable`. Did you mean `unreliable`? It takes data, audience, unreliable —

// V6. On an event.
const v6Spec = { data: X, audience: everyone, ratelimit: 5 };
export const v6 = nw.event(v6Spec); // netweave:reject Forbidden<"nw.event has no `ratelimit`. It takes data, audience, unreliable —

// V7. On a replicated channel.
const v7Spec = { subject: t.u16, data: X, audience: everyone, store, stores: 1 };
export const v7 = nw.replicate(v7Spec); // netweave:reject Forbidden<"nw.replicate has no `stores`. It takes subject, data, audience, store —

// V8. A top-level setting.
const v8Settings = { contextGuards: true };
nw.configure(v8Settings); // netweave:reject Forbidden<"nw.configure: no such setting `contextGuards`. Known settings: contextGuard, limits, rules">

// V9. A rule.
const v9Settings: { rules: { handlers: nw.Severity } } = { rules: { handlers: "warn" } };
nw.configure(v9Settings); // netweave:reject Forbidden<"nw.configure: no such rule `handlers`. Known rules: authorize, budget, direction, handler, parse, protocol, query, queue, rateUnbounded, replicate, send">

// V10. A limit.
const v10Settings = { limits: { queueCapacitiy: 8 } };
nw.configure(v10Settings); // netweave:reject Forbidden<"nw.configure: no such limit `queueCapacitiy`. Known limits: baselinesPerClient, callsInFlight, pendingPerBatch, queueCapacity, repeatsPerDiagnostic, resyncTicks, unreliableBytes">

// V11. A limit in the wrong case, which the refusal names the right one of. A28 and V4 are a command's and a query's.
nw.configure({ limits: { queuecapacity: 8 } }); // netweave:reject Forbidden<"nw.configure: no such limit `queuecapacity`. Did you mean `queueCapacity`? Known limits: baselinesPerClient,

// V12. A rule in the wrong case.
nw.configure({ rules: { RateUnbounded: "off" } }); // netweave:reject Forbidden<"nw.configure: no such rule `RateUnbounded`. Did you mean `rateUnbounded`? Known rules: authorize,

// P9. A severity that is not one of the three. The original only refuses it at startup.
nw.configure({ rules: { parse: "loud" } }); // netweave:reject '"loud"' is not assignable to type 'Severity | undefined'

/*
	Left to the runtime, because no type here can refuse them:

	  - P22, `rate: math.huge`, zero or negative: a number is a number. It raises at declaration.
	  - P24, `publish("nobody", value)`: a subject is `unknown`, because what it may be is the audience's
	    business. `owner` and `nearby` reach nobody for a subject they cannot place.
	  - P41, `{ ... } as never`: a cast asks for no check. The declaration is checked again at runtime.
	  - W3, a frozen struct passed to a parameter with mutable fields: readonly properties are assignable to
	    mutable ones in TypeScript. The value is frozen, so the write raises.
	  - P42, `t.array(t.optional(t.u8, 5))`: an optional with a default carries a plain `number`, so it is not
	    told from `t.u8` here. The same goes for a map key, a set element, another optional, a vector
	    component and a query's `returns`. Each raises at declaration.
	  - P43, `t.map(t.literal("a"), …)`: a literal's payload is an enum's of one variant. It raises at
	    declaration, as a set element too.
	  - P44, `t.unitVector3(t.u8)`: every number schema is a `Type<number>`. It raises at declaration.

	P42, P43 and P44 raise in tests/consumer/src/server/main.server.ts, under "schema".

	P38 and P39 are accepted and live in extra_ok.ts. E6, an unannotated inline policy inside `nw.all`,
	cannot infer its payload: a limit of inference rather than a guarantee, so it is not pinned.
*/
