/*
	Loosens one guard of index.d.ts at a time and checks that the tests notice.

	    node tools/mutate-types.mjs

	A rejection test proves that something refuses the case; it does not prove that the guard does. So
	every guard is taken out in turn, and the cases named beside it have to go quiet: a rejection that
	still comes from somewhere else, or an assertion that still holds, means the guard is not tested.

	The loosened text exists in memory only. index.d.ts is never written.

	`find` has to occur exactly once. When it does not, index.d.ts moved on and the mutation is stale:
	point it at the guard's new spelling rather than deleting it.
*/
import fs from "node:fs";
import { checkTypes, declaration } from "./check-types.mjs";

/* `quiet`: cases of `_reject` files that must stop being refused. `breaks`: `_ok` files that must stop compiling. */
const MUTATIONS = [
	// G1
	{
		name: "G1 command: authorize optional",
		find: "readonly authorize: nw.Configured<nw.PayloadOf<NoInfer<D>>>;",
		replace: "readonly authorize?: nw.Configured<nw.PayloadOf<NoInfer<D>>>;",
		quiet: ["A3"],
	},
	{
		name: "G1 query: authorize optional",
		find: "readonly authorize: nw.Configured<nw.PayloadOf<NoInfer<A>>>;",
		replace: "readonly authorize?: nw.Configured<nw.PayloadOf<NoInfer<A>>>;",
		quiet: ["A4"],
	},
	{
		name: "G1 command: policy payload unchecked",
		find: "readonly authorize: nw.Configured<nw.PayloadOf<NoInfer<D>>>;",
		replace: "readonly authorize: nw.Configured<any>;",
		quiet: ["P1", "P33", "P34"],
	},
	{
		name: "G1 query: policy payload unchecked",
		find: "readonly authorize: nw.Configured<nw.PayloadOf<NoInfer<A>>>;",
		replace: "readonly authorize: nw.Configured<any>;",
		quiet: ["P1b"],
	},
	{
		name: "G1 all: composition takes nothing",
		find: "function all<P extends [Configured<any>, ...Configured<any>[]]>",
		replace: "function all<P extends Configured<any>[]>",
		quiet: ["P37"],
	},
	{
		name: "all: a composition can be configured",
		find: "(...policies: P): Configured<Accepted<P>>;",
		replace: "(...policies: P): Policy<Accepted<P>>;",
		quiet: ["P45"],
	},
	// G2
	{
		name: "G2 rate optional",
		find: "readonly rate: number;",
		replace: "readonly rate?: number;",
		quiet: ["A1", "A2", "E8", "R1", "R2"],
	},
	// G3
	{
		name: "G3 state, event: audience optional",
		find: "readonly audience: nw.Audience<S>;\n\t/** A dropped packet",
		replace: "readonly audience?: nw.Audience<S>;\n\t/** A dropped packet",
		quiet: ["A7", "R4"],
	},
	{
		name: "G3 replicate: audience optional",
		find: "readonly audience: nw.Audience<S>;\n\t/** Where the truth lives",
		replace: "readonly audience?: nw.Audience<S>;\n\t/** Where the truth lives",
		quiet: ["R5"],
	},
	{
		name: "G3 broadcast on every audience",
		find: '[S] extends ["everyone"] ?',
		replace: "[S] extends [nw.Scope] ?",
		quiet: ["A12", "P40"],
	},
	// G6
	{
		name: "G6 server view has the client's methods",
		find: "D[K] extends { readonly [serverView]: infer S } ? S : never",
		replace: "D[K] extends { readonly [serverView]: infer S; readonly [clientView]: infer L } ? S & L : never",
		quiet: ["A9", "C1"],
	},
	{
		name: "G6 client view has the server's methods",
		find: "D[K] extends { readonly [clientView]: infer L } ? L : never",
		replace: "D[K] extends { readonly [serverView]: infer S; readonly [clientView]: infer L } ? S & L : never",
		quiet: ["A10", "A11"],
	},
	{
		name: "G6 replicate: server view publishes",
		find: "interface Nothing {}",
		replace: "interface Nothing { publish(subject: unknown, value: unknown): void }",
		quiet: ["A23"],
	},
	// Trust
	{
		name: "Trusted is the plain type",
		find: "T & TrustedMark;",
		replace: "T;",
		quiet: ["A13", "A16", "A17", "A24", "P13", "P14", "W4"],
	},
	{
		name: "Untrusted is the plain type",
		find: "T & UntrustedMark;",
		replace: "T;",
		quiet: ["A18", "P15", "P15b", "P15c"],
	},
	{
		name: "Trusted mark optional",
		find: "readonly [trusted]: true;\n",
		replace: "readonly [trusted]?: true;\n",
		quiet: ["A13", "A16", "A17", "A24", "P13"],
	},
	{
		name: "signal hands out trusted values",
		find: 'Channel<"signal", Inbound<Untrusted<PayloadOf<D>>>',
		replace: 'Channel<"signal", Inbound<Trusted<PayloadOf<D>>>',
		quiet: ["A13", "A24", "P13", "W4"],
	},
	{
		name: "validate washes untrusted values",
		find: "value: V & NotUntrusted<V>,",
		replace: "value: V,",
		quiet: ["P15", "P15b", "P15c"],
	},
	// Forbidden keys
	{
		name: "NoAuthorize lifted",
		find: 'type NoAuthorize =\n\tForbidden<"A channel that authorizes is a command or a query. If you need to approve it, it is a command.">;',
		replace: "type NoAuthorize = unknown;",
		quiet: ["A5", "A6", "K6", "P23b"],
	},
	{
		name: "NoBudget lifted",
		find: 'type NoBudget = Forbidden<"The server is the sender on this class, so there is nobody to budget.">;',
		replace: "type NoBudget = unknown;",
		quiet: ["A8", "A14", "A15", "K7"],
	},
	{
		name: "NoAudience lifted",
		find: 'type NoAudience =\n\tForbidden<"Only state, event and replicate have an audience. An inbound channel has one recipient, the server.">;',
		replace: "type NoAudience = unknown;",
		quiet: ["K1"],
	},
	{
		name: "NoReply lifted",
		find: 'type NoReply = Forbidden<"Only a query replies, and only a query waits for a reply.">;',
		replace: "type NoReply = unknown;",
		quiet: ["K2"],
	},
	{
		name: "NoStore lifted",
		find: 'type NoStore = Forbidden<"Only replicate reads from a store and names a subject.">;',
		replace: "type NoStore = unknown;",
		quiet: ["A29", "K4"],
	},
	{
		name: "MustArrive lifted",
		find: 'type MustArrive =\n\tForbidden<"This class has to arrive. unreliable would make the class name a promise it does not keep.">;',
		replace: "type MustArrive = unknown;",
		quiet: ["A22", "K5"],
	},
	{
		name: "NoData lifted",
		find: 'type NoData = Forbidden<"A query carries args and returns, not data.">;',
		replace: "type NoData = unknown;",
		quiet: ["K3"],
	},
	{
		name: "OnlyKeys lets every key through",
		find: "P extends K ? unknown : Forbidden<`${P & string} is not a key of ${Where}`>;",
		replace: "unknown;",
		quiet: ["A28", "A33", "G1", "G3", "G5", "V1", "V2", "V3", "V4", "V5", "V6", "V7", "V8", "V9", "V10"],
	},
	// Handlers
	{
		name: "Sync: async listeners",
		find: "type Sync<R> = R extends { andThen: any }",
		replace: "type Sync<R> = R extends { andThen: never }",
		quiet: ["P30", "P30b", "P30c"],
	},
	{
		name: "async and boolean policy checks",
		find: "type Check<T> = (ctx: Ctx, payload: T) => Verdict;",
		replace: "type Check<T> = (ctx: Ctx, payload: T) => unknown;",
		quiet: ["P21", "P31"],
	},
	{
		name: "async and mistyped query answers",
		find: "handle(handler: (ctx: Ctx, args: A) => DeepReadonly<R>): void;",
		replace: "handle(handler: (ctx: Ctx, args: A) => unknown): void;",
		quiet: ["P27", "P32"],
	},
	// Variance, opacity, freezing
	{ name: "Sender without in", find: "interface Sender<in T> {", replace: "interface Sender<T> {", quiet: ["W1"] },
	{ name: "Publisher without in", find: "interface Publisher<in T> {", replace: "interface Publisher<T> {", quiet: ["W5"] },
	{ name: "Broadcaster without in", find: "interface Broadcaster<in T>", replace: "interface Broadcaster<T>", quiet: ["W6"] },
	{ name: "Invoker without in", find: "interface Invoker<in A, out R> {", replace: "interface Invoker<A, out R> {", quiet: ["W7"] },
	{ name: "Handling without in", find: "interface Handling<out A, in R> {", replace: "interface Handling<out A, R> {", quiet: ["W8"] },
	{
		name: "Channel's fields readable",
		find: "interface Channel<C extends Class, S, L> {",
		replace:
			"interface Channel<C extends Class, S, L> { authorize?: unknown; rate?: number; maxBytes?: number;",
		quiet: ["A34", "A35", "A36", "W2"],
	},
	{
		name: "replicate: value never undefined",
		find: "value: DeepReadonly<T> | undefined) =>",
		replace: "value: DeepReadonly<T>) =>",
		quiet: ["P18"],
	},
	{
		name: "replicate: value not frozen",
		find: "value: DeepReadonly<T> | undefined) =>",
		replace: "value: T | undefined) =>",
		quiet: ["P19"],
	},
	{
		name: "replicate: store unchecked",
		find: "readonly store: nw.Store<nw.PayloadOf<NoInfer<U>>, DeepReadonly<nw.PayloadOf<NoInfer<D>>>>;",
		replace: "readonly store: nw.Store;",
		quiet: ["P4", "P4b"],
	},
	{
		name: "store.of takes arrays",
		find: "<V>(source: Readonly<Record<string, V>>): Store<string, V>;",
		replace: "<V>(source: object): Store<string, V>;",
		quiet: ["S1"],
	},
	{
		name: "Type not invariant",
		find: "\t\treadonly [invariant]: (value: T) => T;\n",
		replace: "",
		quiet: ["T2"],
	},
	{
		name: "Snapshot writable",
		find: "readonly rules: Readonly<Required<Rules>>;",
		replace: "readonly rules: { -readonly [K in keyof Rules]-?: Rules[K] };",
		quiet: ["G8"],
	},
	// Schemas
	{
		name: "MapKey takes tables",
		find: "[nw.PayloadOf<K>] extends [Primitive | Instance]",
		replace: "[nw.PayloadOf<K>] extends [unknown]",
		quiet: ["P6", "P6b", "P6c"],
	},
	{
		name: "NonEmpty takes nothing",
		find: "type NonEmpty<R, M extends string> = [keyof R] extends [never] ? Forbidden<M> : R;",
		replace: "type NonEmpty<R, M extends string> = R;",
		quiet: ["P26a", "P26b", "P26c"],
	},
	{
		name: "optional of optional",
		find: '? Forbidden<"An optional cannot wrap an optional.">\n',
		replace: "? Type<PayloadOf<D> | undefined>\n",
		quiet: ["P7"],
	},
	{
		name: "array of optionals without a length",
		find: '? Forbidden<"An array of optionals needs an exact length, because a list with holes has no length Luau agrees on.">\n',
		replace: "? Type<PayloadOf<D>[]>\n",
		quiet: ["P8", "P8b"],
	},
	{
		name: "query returns an optional",
		find: "readonly returns: undefined extends nw.PayloadOf<R>\n",
		replace: "readonly returns: undefined extends never\n",
		quiet: ["P5"],
	},
	// Collapse to any, which only the identity assertions of the `_ok` files can see
	{
		name: "PayloadOf collapses to any",
		find: "type PayloadOf<D extends AnyType> = D[typeof payload];",
		replace: "type PayloadOf<D extends AnyType> = any;",
		breaks: ["api_ok.ts", "trade_ok.ts", "tutorial_ok.ts", "types_ok.ts"],
	},
	{
		name: "struct payload collapses to any",
		find: "=> Type<StructPayload<F>>;",
		replace: "=> Type<any>;",
		breaks: ["api_ok.ts", "trade_ok.ts", "tutorial_ok.ts", "types_ok.ts"],
	},
	{
		name: "command handler value collapses to any",
		find: 'Channel<"command", Inbound<Trusted<PayloadOf<D>>>',
		replace: 'Channel<"command", Inbound<any>',
		breaks: ["api_ok.ts", "extra_ok.ts", "trade_ok.ts", "tutorial_ok.ts"],
	},
	{
		name: "ctx collapses to any",
		find: "listen<R>(handler: (ctx: Ctx, value: V) => R & Sync<R>): void;",
		replace: "listen<R>(handler: (ctx: any, value: V) => R & Sync<R>): void;",
		breaks: ["api_ok.ts"],
	},
];

const started = performance.now();
const text = fs.readFileSync(declaration, "utf8").replaceAll("\r\n", "\n");
const isReject = file => file.name.endsWith("_reject.ts");
const short = name => name.split("/").at(-1);
const problems = [];

const baseline = checkTypes({ declarationText: text });
const broken = [...baseline.problems, ...baseline.declarationProblems, ...baseline.files.flatMap(file => file.problems)];
if (broken.length > 0) {
	console.error(`mutate-types: the tests do not pass as they are, so a mutation would prove nothing; run tools/check-types.mjs (${broken[0]})`);
	process.exit(1);
}
const named = baseline.files.flatMap(file => file.cases.map(one => one.name));
for (const name of named) {
	if (name === undefined || named.indexOf(name) !== named.lastIndexOf(name)) {
		console.error(`mutate-types: rejection case ${name ?? "without a name"} has to be named exactly once, by a "// A12. " comment`);
		process.exit(1);
	}
}

const width = Math.max(...MUTATIONS.map(one => one.name.length));
for (const { name, find, replace, quiet = [], breaks = [] } of MUTATIONS) {
	const own = [];
	let seen = "not run";
	const found = text.split(find).length - 1;
	if (found !== 1) {
		own.push(`finds its text ${found} times in index.d.ts and needs exactly one; point it at the guard's present spelling`);
	} else {
		const result = checkTypes({ declarationText: text.replace(find, () => replace), rejectsOnly: breaks.length === 0 });
		for (const one of [...result.declarationProblems, ...result.problems]) own.push(`does not compile as a mutation: ${one}`);

		const silent = result.files.flatMap(file => file.cases.filter(one => one.silent).map(one => one.name));
		for (const one of quiet) {
			if (!silent.includes(one)) own.push(`leaves ${one} refused, so ${one} does not test this guard`);
		}
		for (const one of breaks) {
			const file = result.files.find(file => short(file.name) === one);
			if (!file || file.problems.length === 0) own.push(`leaves ${one} green, so nothing in it sees the collapse`);
		}
		seen = result.files
			.filter(file => file.problems.length > 0)
			.map(file => {
				const lost = file.cases.filter(one => !one.met);
				return isReject(file) ? `${short(file.name)} ${lost.length} (${lost.map(one => one.name).join(" ")})` : `${short(file.name)} ${file.problems.length}`;
			})
			.join(", ");
		if (seen === "") own.push("turns nothing red; no test notices that this guard is gone");
	}
	console.log(`${own.length === 0 ? "OK  " : "FAIL"}  ${name.padEnd(width)}  ${seen || "all green"}`);
	for (const one of own) problems.push(`${name}: ${one}`);
}

const seconds = ((performance.now() - started) / 1000).toFixed(1);
for (const one of problems) console.log(`      ${one}`);
console.log(
	problems.length === 0
		? `mutate-types: ${MUTATIONS.length} guards loosened one at a time, every one noticed, ${seconds}s`
		: `mutate-types: ${problems.length} problems in ${MUTATIONS.length} mutations, ${seconds}s`,
);
process.exit(problems.length === 0 ? 0 : 1);
