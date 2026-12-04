/*
	Loosens one guard of index.d.ts, or of macros.d.ts, at a time and checks that the tests notice.

	    node tools/mutate-types.mjs

	A rejection test proves that something refuses the case; it does not prove that the guard does. So
	every guard is taken out in turn, and the cases named beside it have to go quiet: a rejection that
	still comes from somewhere else, or an assertion that still holds, means the guard is not tested.

	The loosened text exists in memory only. Neither file is ever written. So the mutations share nothing,
	and a few threads check them at the same time; the report is in the order they are listed.

	`find` has to occur exactly once. When it does not, index.d.ts moved on and the mutation is stale:
	point it at the guard's new spelling rather than deleting it.
*/
import fs from "node:fs";
import os from "node:os";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { checkTypes, declaration, macrosDeclaration } from "./check-types.mjs";

/*
	How many mutations are checked at a time. Past this each costs about as much as it saves, and
	scripts/check.ps1 runs this beside every other step.
*/
const THREADS = 4;

/*
	`quiet`: cases of `_reject` files that must stop being refused. `breaks`: `_ok` files that must stop compiling.
	`only`: the files to check, when the guard is one only they test; leaving the rest out is what keeps
	the run short, since every mutation is a program of its own.
*/
/* The schema guards are tested by these alone. */
const MACROS = ["macros_reject.ts"];
/* The decorators' guards are in macros.d.ts (`macros: true`), and these alone test them. */
const HANDLERS = ["handlers_reject.ts", "handlers_ok.ts"];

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
		find: "readonly [P in keyof S]: P extends K\n\t\t? unknown",
		replace: "readonly [P in keyof S]: P extends unknown\n\t\t? unknown",
		quiet: ["A28", "A33", "V1", "V2", "V3", "V4", "V5", "V6", "V7"],
	},
	{
		name: "KnownKeys lets every key through",
		find: "readonly [P in keyof S]: P extends Known[number]\n\t\t? unknown",
		replace: "readonly [P in keyof S]: P extends unknown\n\t\t? unknown",
		quiet: ["G1", "G3", "G5", "V8", "V9", "V10", "V11", "V12"],
	},
	// What a refusal of a misspelt key lists, and suggests. A list typed by hand drifts.
	{
		name: "a key a class takes left out of its list",
		find: 'type CommandTakes = ["data", "rate", "burst", "maxBytes", "authorize"];',
		replace: 'type CommandTakes = ["data", "rate", "maxBytes", "authorize"];',
		breaks: ["extra_ok.ts"],
		only: ["extra_ok.ts", "equal_ok.ts"],
	},
	{
		name: "a key a class forbids in its list",
		find: 'type ReplicateTakes = ["subject", "data", "audience", "store"];',
		replace: 'type ReplicateTakes = ["subject", "data", "audience", "store", "unreliable"];',
		breaks: ["extra_ok.ts"],
		only: ["extra_ok.ts", "equal_ok.ts"],
	},
	{
		name: "a limit left out of what nw.configure knows",
		find: '"callsInFlight", "pendingPerBatch", ',
		replace: '"callsInFlight", ',
		breaks: ["extra_ok.ts"],
		only: ["extra_ok.ts", "equal_ok.ts"],
	},
	{
		name: "no case hint",
		find: "type CaseHint<P extends string, L extends readonly string[]> = [SameButCase<P, L>] extends [never] ? \"\" : ` Did you mean \\`${SameButCase<P, L>}\\`?`;",
		replace: 'type CaseHint<P extends string, L extends readonly string[]> = "";',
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
		find: "\t\t: undefined extends nw.PayloadOf<R>\n",
		replace: "\t\t: undefined extends never\n",
		quiet: ["P5"],
	},
	// The schema vocabulary and schema<T>() (PLAN-M1 D-6)
	{
		name: "schema<T> takes anything",
		find: "type Schemable<T> = [Exclude<Fit<T>, undefined>] extends [never] ? unknown",
		replace: "type Schemable<T> = [never] extends [never] ? unknown",
		quiet: ["M1", "M7", "M37"],
		only: MACROS,
	},
	{
		name: "a number without a width",
		find: '? Unfit<"", "is a number without a width; write nw.u8, nw.i16<-300, 300>, nw.f32 or nw.Quantized<0, 1, 0.25>">',
		replace: "? never",
		quiet: ["M1", "M2", "M36"],
		only: MACROS,
	},
	{ name: "any inside", find: '? Unfit<"", "is any, which has no schema; name the type">', replace: "? never", quiet: ["M4"], only: MACROS },
	{ name: "unknown", find: '? Unfit<"", "is unknown, which has no schema; name the type">', replace: "? never", quiet: ["M3", "M38"], only: MACROS },
	{ name: "undefined alone", find: '? Unfit<"", "is undefined alone; a value that may be absent is T | undefined">', replace: "? never", quiet: ["M5"], only: MACROS },
	{ name: "void", find: '? Unfit<"", "is void, which has no schema">', replace: "? never", quiet: ["M6"], only: MACROS },
	{ name: "a function", find: '? Unfit<"", "is a function, which cannot cross the network">', replace: "? never", quiet: ["M7", "M8"], only: MACROS },
	{ name: "no depth limit", find: '? Unfit<"", "is nested more than 8 deep, and a schema cannot be recursive">', replace: "? never", quiet: ["M9"], only: MACROS },
	{
		name: "an index signature",
		find: '? Unfit<"", "has an index signature; a record of any keys is a Map">\n\t: number',
		replace: "? never\n\t: number",
		quiet: ["M10"],
		only: MACROS,
	},
	{ name: "a struct of nothing", find: '? Unfit<"", "has no fields, and a struct needs one">', replace: "? never", quiet: ["M11"], only: MACROS },
	{ name: "a key that is not a name", find: ': Unfit<"", "has a key that is not a name">', replace: ": never", quiet: ["M12"], only: MACROS },
	{
		name: "a union of numbers",
		find: '? Unfit<"", "is a union of numbers; use a union of names, which is an enum, or a number with a range">',
		replace: "? never",
		quiet: ["M13"],
		only: MACROS,
	},
	{
		name: "a union of anything",
		find: ': Unfit<"", "is a union netweave has no schema for: only string literals (an enum) and { tag, value } objects (a union) can be one of several">',
		replace: ": never",
		quiet: ["M14", "M15"],
		only: MACROS,
	},
	{
		name: "a branch with more than tag and value",
		find: ': Unfit<"", "is one of several objects that are not each { tag, value }; write nw.Union<{ a: A; b: B }>">',
		replace: ": never",
		quiet: ["M15b"],
		only: MACROS,
	},
	{ name: "a tag of string", find: '? Unfit<"", "has a tag that is string; a tag is a string literal">', replace: "? never", quiet: ["M16"], only: MACROS },
	{ name: "a union of classes", find: '? Unfit<"", "is a union of instance classes; name a class they share">', replace: "? never", quiet: ["M17"], only: MACROS },
	{ name: "a union of datatypes", find: '? Unfit<"", "is a union of datatypes; pick one">', replace: "? never", quiet: ["M18"], only: MACROS },
	{
		name: "a tuple",
		find: '? Unfit<"", "is a tuple, which has no schema; write nw.List<T, 3> for a fixed length">',
		replace: "? never",
		quiet: ["M19"],
		only: MACROS,
	},
	{ name: "a Roblox type without a schema", find: ': Unfit<"", "is a Roblox type that netweave has no schema for">', replace: ": never", quiet: ["M20"], only: MACROS },
	{
		name: "a default that may be absent",
		find: '? Unfit<"", "has a default, so it is never absent; drop the ? or the | undefined">',
		replace: "? never",
		quiet: ["M21"],
		only: MACROS,
	},
	{
		name: "a default on a number without a width",
		find: ': Unfit<"", "has a default on a number without a width or on a literal">',
		replace: ": never",
		quiet: ["M22"],
		only: MACROS,
	},
	{ name: "a default on a literal", find: ': Unfit<"", "has a default on a literal, which is the only value it can have">', replace: ": never", quiet: ["M24"], only: MACROS },
	{ name: "a bound of number", find: '? Unfit<"", `has ${What} that is number; write a number literal`>', replace: "? never", quiet: ["M23", "M26", "M27"], only: MACROS },
	{ name: "an option of boolean", find: '? Unfit<"", `has ${What} that is boolean; write true or false`>', replace: "? never", quiet: ["M28"], only: MACROS },
	{ name: "half a range", find: ': Unfit<"", "has a minimum and no maximum; give both bounds">', replace: ": never", quiet: ["M25"], only: MACROS },
	{ name: "an enum of string", find: '? Unfit<"", "is an enum of string; its names are string literals">', replace: "? never", quiet: ["M29"], only: MACROS },
	{
		name: "a component of number",
		find: ': Unfit<"component", "is not a number with a width; write nw.f32, nw.i16<-2048, 2048> or nw.Quantized<-1, 1, 0.25>">',
		replace: ": never",
		quiet: ["M30"],
		only: MACROS,
	},
	{ name: "a key of anything", find: "[K] extends [Primitive | Instance]\n", replace: "[K] extends [unknown]\n", quiet: ["M31", "M33"], only: MACROS },
	{ name: "a key of one value", find: "? IsOneLiteral<K> extends true\n", replace: "? false extends true\n", quiet: ["M39", "M40", "M41", "M42", "M43", "M44"], only: MACROS },
	{ name: "a key of true or false", find: ": [K] extends [boolean]\n\t\t\t\t\t\t? true", replace: ": [K] extends [boolean]\n\t\t\t\t\t\t? false", quiet: ["M42"], only: MACROS },
	{
		name: "a key of text or a number that is one value",
		find: ": {} extends Record<K & (string | number), 1>\n\t\t\t\t\t\t\t? false\n\t\t\t\t\t\t\t: true",
		replace: ": {} extends Record<K & (string | number), 1>\n\t\t\t\t\t\t\t? false\n\t\t\t\t\t\t\t: false",
		quiet: ["M39", "M40", "M41", "M43", "M44"],
		only: MACROS,
	},
	{
		name: "a key of any text is one value",
		find: ": {} extends Record<K & (string | number), 1>\n\t\t\t\t\t\t\t? false",
		replace: ": {} extends Record<K & (string | number), 1>\n\t\t\t\t\t\t\t? true",
		breaks: ["macros_ok.ts"],
		only: ["macros_ok.ts", "equal_ok.ts"],
	},
	{
		name: "a key of several values is one value",
		find: "\t\t\t\t: IsUnion<K> extends true\n\t\t\t\t\t? false\n\t\t\t\t\t: [K] extends [boolean]",
		replace: "\t\t\t\t: IsUnion<K> extends true\n\t\t\t\t\t? true\n\t\t\t\t\t: [K] extends [boolean]",
		breaks: ["macros_ok.ts"],
		only: ["macros_ok.ts", "equal_ok.ts"],
	},
	{
		name: "a key with a mark is one value",
		find: "\t\t? typeof schemaOf extends keyof K\n\t\t\t? false\n\t\t\t: typeof fallbackOf extends keyof K",
		replace: "\t\t? typeof schemaOf extends keyof K\n\t\t\t? true\n\t\t\t: typeof fallbackOf extends keyof K",
		breaks: ["macros_ok.ts"],
		only: ["macros_ok.ts", "equal_ok.ts"],
	},
	{ name: "an absent key", find: '? Unfit<Where, "may be absent, and a Luau table has no nil key">', replace: "? Prefix<Where, Fit<K, Deeper[D]>>", quiet: ["M32"], only: MACROS },
	{ name: "optionals without a length", find: "| (undefined extends E\n", replace: "| (false extends true\n", quiet: ["M34", "M35"], only: MACROS },
	{ name: "a mark relates only to itself", find: "interface Note<D> {}", replace: "interface Note<D> {\n\treadonly note: D;\n}", breaks: ["macros_ok.ts"], only: ["macros_ok.ts", "equal_ok.ts"] },
	{ name: "a width collapses to any", find: "type Numeric<W extends Width, Min extends number, Max extends number> = number & Mark<[W, Min, Max]>;", replace: "type Numeric<W extends Width, Min extends number, Max extends number> = any;", breaks: ["macros_ok.ts"], only: ["macros_ok.ts", "equal_ok.ts"] },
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
	// The handler decorators (PLAN-M2 D-6)
	{ name: "@listen: an async method", macros: true, find: "=> R & NotAsync<R> }) => void;", replace: "=> R }) => void;", quiet: ["D3"], only: HANDLERS },
	{ name: "@listen: any view", macros: true, find: "export declare function listen<W>(view: W & Listens<W>)", replace: "export declare function listen<W>(view: W)", quiet: ["D4", "D5", "D12", "D14"], only: HANDLERS },
	{ name: "@handle: any view", macros: true, find: "export declare function handle<W>(view: W & Handles<W>)", replace: "export declare function handle<W>(view: W)", quiet: ["D13"], only: HANDLERS },
	{
		name: "@listen: parameters unchecked",
		macros: true,
		find: "type Listened<W> = W extends { listen(handler: (...args: infer A) => unknown): void } ? A : any[];",
		replace: "type Listened<W> = any[];",
		quiet: ["D1", "D2", "D8", "D10", "D15"],
		only: HANDLERS,
	},
	{ name: "@handle: the answer unchecked", macros: true, find: "? [args: A, returns: R] :", replace: "? [args: A, returns: any] :", quiet: ["D6", "D11"], only: HANDLERS },
	{
		name: "@listen: the descriptor is TypedPropertyDescriptor",
		macros: true,
		find: "descriptor: { value: (self: any, ...args: A) => R & NotAsync<R> }",
		replace: "descriptor: TypedPropertyDescriptor<(...args: A) => R & NotAsync<R>>",
		quiet: ["D3", "D8", "D10"],
		only: HANDLERS,
	},
];

const isReject = file => file.name.endsWith("_reject.ts");
const short = name => name.split("/").at(-1);

/* One mutation of a declaration file: what is wrong with how the tests took it, and what it turned red. */
function loosen(texts, { find, replace, quiet = [], breaks = [], only, macros = false }) {
	const own = [];
	const text = macros ? texts.macros : texts.text;
	const found = text.split(find).length - 1;
	if (found !== 1) {
		own.push(`finds its text ${found} times in ${macros ? "macros.d.ts" : "index.d.ts"} and needs exactly one; point it at the guard's present spelling`);
		return { own, seen: "not run" };
	}
	const loosened = text.replace(find, () => replace);
	const result = checkTypes({ declarationText: macros ? texts.text : loosened, macrosText: macros ? loosened : undefined, rejectsOnly: breaks.length === 0, only });
	for (const one of [...result.declarationProblems, ...result.problems]) own.push(`does not compile as a mutation: ${one}`);

	const silent = result.files.flatMap(file => file.cases.filter(one => one.silent).map(one => one.name));
	for (const one of quiet) {
		if (!silent.includes(one)) own.push(`leaves ${one} refused, so ${one} does not test this guard`);
	}
	for (const one of breaks) {
		const file = result.files.find(file => short(file.name) === one);
		if (!file || file.problems.length === 0) own.push(`leaves ${one} green, so nothing in it sees the collapse`);
	}
	const seen = result.files
		.filter(file => file.problems.length > 0)
		.map(file => {
			const lost = file.cases.filter(one => !one.met);
			return isReject(file) ? `${short(file.name)} ${lost.length} (${lost.map(one => one.name).join(" ")})` : `${short(file.name)} ${file.problems.length}`;
		})
		.join(", ");
	if (seen === "") own.push("turns nothing red; no test notices that this guard is gone");
	return { own, seen };
}

/*
	Every mutation is a program of its own and reads nothing another writes, so they are shared out
	among threads: each takes the next one when it is done with its last. What is printed is in the
	order of MUTATIONS whichever thread was first.
*/
function loosenAll(texts) {
	const threads = Math.min(THREADS, os.availableParallelism(), MUTATIONS.length);
	const results = new Array(MUTATIONS.length);
	let next = 0;
	return new Promise((resolve, reject) => {
		let busy = threads;
		for (let count = 0; count < threads; count++) {
			const worker = new Worker(new URL(import.meta.url), { workerData: texts });
			const give = () => {
				if (next < MUTATIONS.length) return worker.postMessage(next++);
				busy -= 1;
				worker.terminate();
				if (busy === 0) resolve(results);
			};
			worker.on("message", ({ index, result }) => {
				results[index] = result;
				give();
			});
			/* A thread that dies takes its mutation with it, and a mutation that was not judged is not a pass. */
			worker.on("error", reject);
			give();
		}
	});
}

async function main() {
	const started = performance.now();
	const text = fs.readFileSync(declaration, "utf8").replaceAll("\r\n", "\n");
	const macros = fs.readFileSync(macrosDeclaration, "utf8").replaceAll("\r\n", "\n");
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

	const results = await loosenAll({ text, macros });
	const width = Math.max(...MUTATIONS.map(one => one.name.length));
	MUTATIONS.forEach(({ name }, index) => {
		const result = results[index] ?? { own: ["was not run"], seen: "not run" };
		console.log(`${result.own.length === 0 ? "OK  " : "FAIL"}  ${name.padEnd(width)}  ${result.seen || "all green"}`);
		for (const one of result.own) problems.push(`${name}: ${one}`);
	});

	const seconds = ((performance.now() - started) / 1000).toFixed(1);
	for (const one of problems) console.log(`      ${one}`);
	console.log(
		problems.length === 0
			? `mutate-types: ${MUTATIONS.length} guards loosened one at a time, every one noticed, ${seconds}s`
			: `mutate-types: ${problems.length} problems in ${MUTATIONS.length} mutations, ${seconds}s`,
	);
	process.exit(problems.length === 0 ? 0 : 1);
}

if (isMainThread) {
	main().catch(error => {
		console.error(`mutate-types: ${error.stack}`);
		process.exit(1);
	});
} else {
	parentPort.on("message", index => parentPort.postMessage({ index, result: loosen(workerData, MUTATIONS[index]) }));
}
