/*
	What has to keep compiling here and has no case in the original's `_ok` files: branded values used as
	what they are, the ways a spec reaches a declaration other than as a literal, the stores and audiences
	whose types are ours. It is the other half of extra_reject.ts: whatever that file refuses, this one
	says the refusal did not take the ordinary spelling with it.
*/
import nw, { types as t } from "@rbxts/netweave";
import { same } from "./equal_ok";

const allow = nw.policy(() => () => nw.allow());
const X = t.struct({ x: t.u8 });
interface X {
	x: number;
}
const everyone = nw.audience.everyone;

// Branded values are still what they are -------------------------------------------------------

const shapes = nw.namespace("shapes", {
	list: nw.command({ data: t.array(t.u8), rate: 1, authorize: allow }),
	dict: nw.command({ data: t.map(t.string, t.u8), rate: 1, authorize: allow }),
	bag: nw.command({ data: t.set(t.u16), rate: 1, authorize: allow }),
	text: nw.command({ data: t.string, rate: 1, authorize: allow }),
	vec: nw.command({ data: t.vector3, rate: 1, authorize: allow }),
	num: nw.command({ data: t.u8, rate: 1, authorize: allow }),
	flag: nw.command({ data: t.boolean, rate: 1, authorize: allow }),
	part: nw.command({ data: t.instance("BasePart"), rate: 1, authorize: allow }),
	bytes: nw.command({ data: t.buffer, rate: 1, authorize: allow }),
	act: nw.command({ data: t.union({ move: X, wait: t.u8 }), rate: 1, authorize: allow }),
	raw: nw.signal({ data: t.u8, rate: 1 }),
});

shapes.server.list.listen((_ctx, v) => {
	same<typeof v, nw.Trusted<number[]>>(true);
	for (const x of v) {
		same<typeof x, number>(true);
		print(x + 1);
	}
	const doubled = v.map(x => x * 2);
	same<typeof doubled, number[]>(true);
	print(v.size(), v[0], doubled, [...v]);
	const [first] = v;
	print(first);
});
shapes.server.dict.listen((_ctx, v) => {
	for (const [k, x] of v) {
		same<typeof k, string>(true);
		same<typeof x, number>(true);
		print(k, x);
	}
	print(v.get("a"), v.size(), v.has("b"));
});
shapes.server.bag.listen((_ctx, v) => {
	for (const x of v) same<typeof x, number>(true);
	print(v.has(3), v.size());
});
shapes.server.text.listen((_ctx, v) => print(v.size(), v + "!", `${v}`, v.upper(), v === "a"));
shapes.server.vec.listen((_ctx, v) => print(v.add(Vector3.one).Magnitude, v.mul(2), v.X));
shapes.server.num.listen((_ctx, v) => {
	const sum = v + 1;
	same<typeof sum, number>(true);
	print(sum, v * 2, -v, v > 3, v === 4, math.floor(v), `${v}`);
	const names = new Map<number, string>();
	names.set(v, "x");
	print([1, 2, 3][v]);
});
shapes.server.flag.listen((_ctx, v) => {
	if (v) print("on");
	else print("off");
});
shapes.server.part.listen((_ctx, v) => {
	const part: BasePart = v;
	print(part.Position, v.IsA("Part"));
});
shapes.server.bytes.listen((_ctx, v) => print(buffer.len(v)));
shapes.server.act.listen((_ctx, v) => {
	switch (v.tag) {
		case "move":
			same<typeof v.value, X>(true);
			return print(v.value.x);
		case "wait":
			same<typeof v.value, number>(true);
			return print(v.value + 1);
	}
});
shapes.server.raw.listen((_ctx, v) => {
	same<typeof v, nw.Untrusted<number>>(true);
	print(v + 1);
});

// Stores ---------------------------------------------------------------------------------------

// A record is a store keyed by string, whichever way it was typed.
const record: Record<string, X> = { a: { x: 1 } };
const fromRecord = nw.store.of(record);
same<typeof fromRecord, nw.Store<string, X>>(true);
const literal: { a: X; b: X } = { a: { x: 1 }, b: { x: 2 } };
const fromLiteral = nw.store.of(literal);
same<typeof fromLiteral, nw.Store<string, X>>(true);
const fromReadonly = nw.store.of(new ReadonlyMap<number, X>([[1, { x: 1 }]]));
same<typeof fromReadonly, nw.Store<number, X>>(true);

// Replicas, read at `Data`.
const replicas = new Map<Player, { readonly Data: X }>();
const fromReplicas = nw.store.replica(replicas);
same<typeof fromReplicas, nw.Store<Player, X>>(true);

// The game's own, with nothing from netweave but the type.
const own: nw.Store<string, X> = {
	subjects: () => ["a", "b"],
	read: subject => (subject === "a" ? { x: 1 } : undefined),
};

const replicated = nw.namespace("replicated", {
	record: nw.replicate({ subject: t.string(1, 8), data: X, audience: everyone, store: fromRecord }),
	own: nw.replicate({ subject: t.string(1, 8), data: X, audience: everyone, store: own }),
	replicas: nw.replicate({ subject: t.player, data: X, audience: nw.audience.owner, store: fromReplicas }),
	inline: nw.replicate({
		subject: t.u16,
		data: t.struct({ tags: t.set(t.string(1, 8)), bag: t.array(t.u8), by: t.map(t.u8, X) }),
		audience: everyone,
		store: {
			subjects: () => [1, 2],
			read: () => ({ tags: new Set<string>(), bag: [1], by: new Map<number, X>() }),
		},
	}),
});

replicated.client.replicas.listen((subject, value) => {
	same<typeof subject, Player>(true);
	same<typeof value, Readonly<X> | undefined>(true);
});

// What arrives is frozen at every level.
replicated.client.inline.listen((subject, value) => {
	same<typeof subject, number>(true);
	if (value === undefined) return;
	same<typeof value.tags, ReadonlySet<string>>(true);
	same<typeof value.bag, ReadonlyArray<number>>(true);
	same<typeof value.by, ReadonlyMap<number, Readonly<X>>>(true);
	for (const one of value.bag) print(one);
});

// Audiences ------------------------------------------------------------------------------------

const roster: ReadonlyArray<Player> = [];
const bySubject = nw.audience.select((subject: { team: number }) => (subject.team > 0 ? roster : []));
const byNothing = nw.audience.select(subject => {
	same<typeof subject, unknown>(true);
	return roster;
});
const byArgument = nw.audience.select<Player>(subject => [subject]);
same<typeof bySubject, nw.Audience<"subset">>(true);
same<typeof byNothing, nw.Audience<"subset">>(true);
same<typeof byArgument, nw.Audience<"subset">>(true);

// Specs that are not literals ------------------------------------------------------------------

const held = { data: X, rate: 5 };
const heldCommand = { ...held, authorize: allow, burst: 10 };
const heldState = { data: X, audience: everyone, unreliable: true };
const heldQuery = { args: t.u8, returns: X, rate: 1, timeout: 1, authorize: allow };
const frozen = { data: X, rate: 5 } as const;

const declared = nw.namespace("declared", {
	variable: nw.signal(held),
	spread: nw.intent({ ...held, unreliable: true }),
	command: nw.command(heldCommand),
	state: nw.state(heldState),
	event: nw.event({ ...heldState, unreliable: false }),
	query: nw.query(heldQuery),
	frozen: nw.signal(frozen),
	explicit: nw.signal<typeof X>({ data: X, rate: 1 }),
	explicitCommand: nw.command<typeof X>({ data: X, rate: 1, authorize: allow }),
	explicitQuery: nw.query<typeof t.u8, typeof X>({
		args: t.u8,
		returns: X,
		rate: 1,
		timeout: 1,
		authorize: allow,
	}),
	explicitEvent: nw.event<typeof X, "everyone">({ data: X, audience: everyone }),
	maybe: nw.signal({ data: X, rate: 1, burst: undefined }),
});

same<typeof declared.server.variable, nw.Inbound<nw.Untrusted<X>>>(true);
same<typeof declared.server.spread, nw.Inbound<X>>(true);
same<typeof declared.server.command, nw.Inbound<nw.Trusted<X>>>(true);
same<typeof declared.server.state, nw.Broadcaster<X>>(true);
same<typeof declared.server.event, nw.Broadcaster<X>>(true);
same<typeof declared.server.query, nw.Handling<nw.Trusted<number>, X>>(true);
same<typeof declared.server.frozen, nw.Inbound<nw.Untrusted<X>>>(true);
same<typeof declared.server.explicit, nw.Inbound<nw.Untrusted<X>>>(true);
same<typeof declared.server.explicitCommand, nw.Inbound<nw.Trusted<X>>>(true);
same<typeof declared.server.explicitQuery, nw.Handling<nw.Trusted<number>, X>>(true);
same<typeof declared.server.explicitEvent, nw.Broadcaster<X>>(true);
same<typeof declared.server.maybe, nw.Inbound<nw.Untrusted<X>>>(true);

// Policies written in place --------------------------------------------------------------------

// The payload comes from `data`, whichever key is written first.
const policies = nw.namespace("policies", {
	inline: nw.command({
		data: t.struct({ x: t.u8, at: t.vector3 }),
		rate: 5,
		authorize: nw.policy(() => (ctx, shot) => {
			same<typeof ctx, nw.Ctx>(true);
			same<typeof shot, { x: number; at: Vector3 }>(true);
			return shot.x > 1 && shot.at.Magnitude > 0 ? nw.allow() : nw.deny("x");
		}),
	}),
	reordered: nw.command({
		authorize: nw.policy(() => (_ctx, shot) => {
			same<typeof shot, X>(true);
			return nw.allow();
		}),
		rate: 5,
		data: X,
	}),
	asked: nw.query({
		args: X,
		returns: t.array(t.u8),
		rate: 1,
		timeout: 1,
		authorize: nw.policy(() => (_ctx, args) => {
			same<typeof args, X>(true);
			return nw.allow();
		}),
	}),
	// A policy that asks for less than the channel carries.
	narrower: nw.command({
		data: t.struct({ x: t.u8, y: t.u8 }),
		rate: 1,
		authorize: nw.policy(() => (_ctx: nw.Ctx, r: X) => nw.allow(r)),
	}),
});

// The same factory, its payload given rather than inferred.
const owns = nw.policy<X>((config: { slots?: number }) => {
	const slots = config.slots ?? 3;
	return (_ctx, request) => {
		same<typeof request, X>(true);
		return request.x > slots ? nw.deny("slot") : nw.allow(request);
	};
});
same<typeof owns, nw.Policy<X>>(true);

// `all` asks for what every member asks for. The original calls it a `Policy`; a composition cannot be configured.
const merged = nw.all(
	owns,
	nw.policy(() => (_ctx: nw.Ctx, r: { y: number }) => nw.allow(r)),
);
same<typeof merged, nw.Configured<X & { y: number }>>(true);

// Handlers -------------------------------------------------------------------------------------

// A handler that returns something other than a promise, and one that takes `ctx` apart.
const seen = new Array<number>();
policies.server.reordered.listen((_ctx, v) => seen.push(v.x));
policies.server.inline.listen(({ player, channel }) => print(player.Name, channel));
policies.server.narrower.listen(() => {});

// A query answers with a list the game keeps frozen, and the caller gets its own.
const answers: ReadonlyArray<number> = [1, 2, 3];
policies.server.asked.handle((_ctx, args) => {
	same<typeof args, nw.Trusted<X>>(true);
	return answers;
});
const [numbers, why] = policies.client.asked.invoke({ x: 1 });
if (numbers !== undefined) {
	same<typeof numbers, number[]>(true);
	print(numbers.size());
} else {
	print(why);
}

// Anything readonly may be sent ----------------------------------------------------------------

const sends = nw.namespace("sends", {
	all: nw.command({
		data: t.struct({ list: t.array(t.u8), tags: t.set(t.string), by: t.map(t.u8, X) }),
		rate: 1,
		authorize: allow,
	}),
	maybe: nw.signal({ data: t.optional(X), rate: 1 }),
	back: nw.event({ data: t.struct({ list: t.array(X) }), audience: everyone }),
});
const list: ReadonlyArray<number> = [1, 2];
const tags: ReadonlySet<string> = new Set(["a"]);
const by: ReadonlyMap<number, Readonly<X>> = new Map<number, X>();
sends.client.all.send({ list, tags, by });
sends.client.maybe.send(undefined);
sends.client.maybe.send({ x: 1 });
const kept: ReadonlyArray<Readonly<X>> = [{ x: 1 }];
sends.server.back.broadcast({ list: kept });
sends.client.back.listen(v => same<typeof v, { list: X[] }>(true));

// `validate` -----------------------------------------------------------------------------------

// Anything that did not come off a channel: unknown, plain, or already trusted.
const row: unknown = { x: 1 };
const [fromRow, rowFailure] = nw.validate(X, row);
if (fromRow !== undefined) same<typeof rowFailure, undefined>(true);
else same<typeof rowFailure, string>(true);
const [fromScalar] = nw.validate(t.u8(0, 9), 12);
same<typeof fromScalar, nw.Trusted<number> | undefined>(true);
if (fromRow !== undefined) print(nw.validate(X, fromRow)[0]);

// Views, taken by the method they have ---------------------------------------------------------

// A view that asks for less, or hands out more, stands in for one that asks for more: variance allows
// the safe direction and extra_reject W1 and W4 hold the other.
export const asksLess: nw.Sender<{ x: number; y: number }> = declared.client.variable;
export const handsOutLess: nw.Inbound<X> = declared.server.command;
export const listener: nw.Listener<X> = declared.client.state;
export const publisher: nw.Publisher<X> = declared.server.state;
export const broadcaster: nw.Broadcaster<X> = declared.server.event;
export const invoker: nw.Invoker<number, X> = declared.client.query;

// The keys a refusal lists ---------------------------------------------------------------------

/*
	A misspelt key is refused with the keys its class takes, from a tuple index.d.ts writes by hand, and a
	hand-kept list drifts. So each list, read back out of the refusal, is held against the spec it stands
	for: every key the spec does not forbid, and no other. A forbidden key is one whose type is a refusal
	of its own, which is how `audience` reads on a command.
*/
type SpecOf<F extends (spec: never) => unknown> = Parameters<F>[0];
type Refusal = { readonly [K in keyof NonNullable<SpecOf<typeof nw.command>["audience"]>]: string };
type Accepted<S> = { [P in keyof S]-?: NonNullable<S[P]> extends Refusal ? never : P }[keyof S];
/* The words of a refusal, and the keys after `before` in them, up to `after`. */
type Words<R> = R extends Refusal ? R[keyof R] : never;
type Split<L> = L extends `${infer H}, ${infer R}` ? H | Split<R> : L;
type Listed<R, Before extends string, After extends string> = Words<R> extends `${string}${Before}${infer L}${After}` ? Split<L> : never;
type Takes<S> = Listed<S, "It takes ", " — check the spelling, because a key that is ignored looks exactly like one that worked.">;

/* A schema whose payload is not `any`, which a query would take for a top-level optional. */
type N = nw.Type<number>;
const misspelt = { misspelt: true };
type Misspelt = typeof misspelt;
same<Takes<SpecOf<typeof nw.command<N, Misspelt>>["misspelt"]>, Accepted<SpecOf<typeof nw.command<N>>>>(true);
same<Takes<SpecOf<typeof nw.intent<N, Misspelt>>["misspelt"]>, Accepted<SpecOf<typeof nw.intent<N>>>>(true);
same<Takes<SpecOf<typeof nw.signal<N, Misspelt>>["misspelt"]>, Accepted<SpecOf<typeof nw.signal<N>>>>(true);
same<Takes<SpecOf<typeof nw.query<N, N, Misspelt>>["misspelt"]>, Accepted<SpecOf<typeof nw.query<N, N>>>>(true);
same<Takes<SpecOf<typeof nw.state<N, nw.Scope, Misspelt>>["misspelt"]>, Accepted<SpecOf<typeof nw.state<N, nw.Scope>>>>(true);
same<Takes<SpecOf<typeof nw.event<N, nw.Scope, Misspelt>>["misspelt"]>, Accepted<SpecOf<typeof nw.event<N, nw.Scope>>>>(true);
same<Takes<SpecOf<typeof nw.replicate<N, N, nw.Scope, Misspelt>>["misspelt"]>, Accepted<SpecOf<typeof nw.replicate<N, N, nw.Scope>>>>(true);

// The instrument: a list it read is not empty, and a forbidden key is not accepted.
same<Accepted<SpecOf<typeof nw.command<N>>>, "data" | "rate" | "burst" | "maxBytes" | "authorize">(true);
same<Takes<SpecOf<typeof nw.event<N, nw.Scope, Misspelt>>["misspelt"]>, "data" | "audience" | "unreliable">(true);

type Configured = SpecOf<typeof nw.configure<Misspelt, Misspelt, Misspelt>>;
type Known<R, Field extends string> = Listed<R, `Known ${Field}s: `, "">;
same<Known<Configured["misspelt"], "setting">, keyof nw.Settings>(true);
same<Known<NonNullable<Configured["rules"]>["misspelt"], "rule">, keyof nw.Rules>(true);
same<Known<NonNullable<Configured["limits"]>["misspelt"], "limit">, keyof nw.Limits>(true);
