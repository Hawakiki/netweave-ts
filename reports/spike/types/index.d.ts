/// <reference types="@rbxts/types" />
declare const payload: unique symbol;
declare const invariant: unique symbol;
declare const trusted: unique symbol;
declare const untrusted: unique symbol;
declare const forbidden: unique symbol;
declare const policyOf: unique symbol;
declare const serverView: unique symbol;
declare const clientView: unique symbol;
declare const audienceOf: unique symbol;

/** 진단 메시지를 타입 이름에 싣는 장치. 어떤 값도 여기에 맞지 않는다. */
interface Forbidden<M extends string> { readonly [forbidden]: M }

type Prim = string | number | boolean;
type Datatype = Instance | Vector3 | Vector2 | CFrame | Color3 | buffer;
type AnyType = nw.Type<any>;
type Simplify<T> = { [K in keyof T]: T[K] };

/** 값에 이미 브랜드가 있으면 거부(validate 세탁 방지). */
type NotBranded<V> = V extends { readonly [untrusted]: true } ? Forbidden<"nw.validate is not an untrust: narrow a channel payload with a policy instead"> : V;

type DeepReadonly<T> =
	T extends Prim | Datatype | undefined ? T
	: T extends ReadonlyMap<infer K, infer V> ? ReadonlyMap<K, DeepReadonly<V>>
	: T extends ReadonlySet<infer E> ? ReadonlySet<E>
	: T extends ReadonlyArray<infer E> ? ReadonlyArray<DeepReadonly<E>>
	: { readonly [K in keyof T]: DeepReadonly<T[K]> };

declare namespace nw {
	// ---- 타입 어휘 ---------------------------------------------------------------------------
	interface Type<T> {
		readonly kind: Kind;
		readonly [payload]: T;
		readonly [invariant]: (value: T) => T;
	}
	type Kind = "boolean" | "number" | "string" | "buffer" | "vector2" | "vector3" | "cframe" | "color3" | "instance" | "enum" | "literal" | "optional" | "array" | "map" | "struct" | "union";

	type PayloadOf<D extends AnyType> = D[typeof payload];
	type OptKeys<F extends Record<string, AnyType>> = { [K in keyof F]: undefined extends F[K][typeof payload] ? K : never }[keyof F];
	type StructPayload<F extends Record<string, AnyType>> = Simplify<
		{ [K in Exclude<keyof F, OptKeys<F>>]: F[K][typeof payload] } & { [K in OptKeys<F>]?: F[K][typeof payload] }
	>;
	type UnionPayload<B extends Record<string, AnyType>> = { [K in keyof B]: { tag: K; value: B[K][typeof payload] } }[keyof B];

	interface Ranged<T> extends Type<T> { (min: number, max: number): Type<T> }
	type TextOptions = { readonly utf8?: boolean } & ({ readonly pattern?: string; readonly charset?: undefined } | { readonly charset?: string; readonly pattern?: undefined });
	interface Text extends Type<string> { (min: number, max: number, options?: TextOptions): Type<string> }
	interface Componented<T> extends Type<T> { (component: Type<number>): Type<T> }
	interface InstanceOptions { readonly descendantOf?: Instance }
	interface Classed extends Type<Instance> { <N extends keyof Instances>(className: N, options?: InstanceOptions): Type<Instances[N]> }

	type KeyCheck<K extends AnyType> = [PayloadOf<K>] extends [Prim | Instance] ? K : Forbidden<"a map key decodes to a fresh value; key by an id, a name, an enum or an instance">;
	type NonEmpty<R, M extends string> = [keyof R] extends [never] ? Forbidden<M> : R;

	interface Types {
		readonly u8: Ranged<number>; readonly u16: Ranged<number>; readonly u32: Ranged<number>; readonly u53: Ranged<number>;
		readonly i8: Ranged<number>; readonly i16: Ranged<number>; readonly i32: Ranged<number>; readonly i53: Ranged<number>;
		readonly f32: Ranged<number>; readonly f64: Ranged<number>;
		readonly quantized: (min: number, max: number, step: number) => Type<number>;
		readonly boolean: Type<boolean>;
		readonly string: Text;
		readonly buffer: Ranged<buffer>;
		readonly vector2: Componented<Vector2>; readonly vector3: Componented<Vector3>; readonly unitVector3: Componented<Vector3>;
		readonly cframe: Componented<CFrame>; readonly color3: Type<Color3>;
		readonly instance: Classed; readonly player: Type<Player>;
		readonly enum: <V extends Record<string, true>>(variants: NonEmpty<V, "an enum needs at least one variant">) => Type<keyof V & string>;
		readonly literal: <const V extends Prim>(value: V) => Type<V>;
		readonly optional: {
			<D extends AnyType>(inner: D): undefined extends PayloadOf<D> ? Forbidden<"optional cannot wrap an optional"> : Type<PayloadOf<D> | undefined>;
			<D extends AnyType>(inner: D, fallback: [PayloadOf<D>] extends [Prim] ? PayloadOf<NoInfer<D>> : Forbidden<"t.optional takes a default only for a number, a string, a boolean or an enum">): Type<PayloadOf<D>>;
		};
		readonly array: {
			<D extends AnyType>(element: D, length: number): Type<PayloadOf<D>[]>;
			<D extends AnyType>(element: D, min?: number, max?: number): undefined extends PayloadOf<D> ? Forbidden<"t.array(t.optional(...)) needs an exact length"> : Type<PayloadOf<D>[]>;
		};
		readonly map: <K extends AnyType, V extends AnyType>(key: K & KeyCheck<K>, value: V) => Type<Map<PayloadOf<K>, PayloadOf<V>>>;
		readonly set: <E extends AnyType>(element: E & KeyCheck<E>) => Type<Set<PayloadOf<E>>>;
		readonly struct: <F extends Record<string, AnyType>>(fields: NonEmpty<F, "a struct needs at least one field">) => Type<StructPayload<F>>;
		readonly union: <B extends Record<string, AnyType>>(branches: NonEmpty<B, "a union needs at least one branch">) => Type<UnionPayload<B>>;
	}
	const types: Types;
	namespace types { export type PayloadOf<D extends AnyType> = nw.PayloadOf<D>; export type Type<T> = nw.Type<T>; }

	// ---- 신뢰 브랜드 -------------------------------------------------------------------------
	interface TrustedMark { readonly [trusted]: true }
	interface UntrustedMark { readonly [untrusted]: true }
	type Trusted<T> = T extends undefined ? T : T & TrustedMark;
	type Untrusted<T> = T extends undefined ? T : T & UntrustedMark;
	function validate<D extends AnyType, V>(schema: D, value: V & NotBranded<V>): LuaTuple<[value: Trusted<PayloadOf<D>>, failure: undefined] | [value: undefined, failure: string]>;

	// ---- 컨텍스트와 정책 ----------------------------------------------------------------------
	interface Ctx { readonly player: Player; readonly channel: string; readonly character?: Model; readonly humanoid?: Humanoid; readonly now: number }
	interface Verdict { readonly ok: boolean; readonly value: unknown; readonly reason?: string }
	type Check<T> = (ctx: Ctx, payload: T) => Verdict;
	type ServerStage = () => void;
	type Factory<T> = (config: any) => Check<T> | LuaTuple<[Check<T>, ServerStage]>;
	interface Configured<T> { readonly [policyOf]: (payload: T) => void }
	interface Policy<T> extends Configured<T> { (config: object): Configured<T> }
	function policy<T = unknown>(factory: Factory<T>): Policy<T>;
	type PolicyInput<P extends unknown[]> = { [I in keyof P]: P[I] extends Configured<infer T> ? (x: T) => void : never }[number] extends (x: infer I) => void ? I : never;
	function all<P extends [Configured<any>, ...Configured<any>[]]>(...policies: P): Policy<PolicyInput<P>>;
	function allow(value?: unknown): Verdict;
	function deny(reason: string): Verdict;

	// ---- 청중, 스토어 --------------------------------------------------------------------------
	type Scope = "everyone" | "subset";
	interface Audience<S extends Scope = Scope> { readonly scope: S; readonly kind: "everyone" | "owner" | "nearby" | "select"; readonly [audienceOf]: true }
	const audience: {
		readonly everyone: Audience<"everyone">; readonly owner: Audience<"subset">;
		readonly nearby: (studs: number) => Audience<"subset">;
		readonly select: (chooser: (subject: any) => Player[]) => Audience<"subset">;
	};
	interface Store<K = any, V = any> { readonly subjects: () => ReadonlyArray<K>; readonly read: (subject: K) => V | undefined }
	const store: {
		readonly of: <K, V>(source: ReadonlyMap<K, V>) => Store<K, V>;
		readonly charm: <K, V>(getter: () => ReadonlyMap<K, V>) => Store<K, V>;
		readonly replica: <K, V>(replicas: ReadonlyMap<K, { readonly Data: V }>) => Store<K, V>;
	};

	// ---- 뷰 ------------------------------------------------------------------------------------
	type Class = "command" | "intent" | "signal" | "query" | "state" | "event" | "replicate";
	/** async 핸들러를 막는다: Promise 를 돌려주는 함수는 맞지 않는다. */
	type Sync<R> = R extends { andThen: any } ? Forbidden<"a handler must not be async: ctx is recycled the moment it returns"> : unknown;
	interface Inbound<out V> { listen<R>(handler: (ctx: Ctx, value: V) => R & Sync<R>): void }
	interface Handling<out A, in R> { handle(handler: (ctx: Ctx, args: A) => R): void }
	interface Sender<in T> { send(value: DeepReadonly<T>): void }
	interface Invoker<in A, out R> { invoke(args: DeepReadonly<A>): LuaTuple<[value: R, failure: undefined] | [value: undefined, failure: string]> }
	interface Publisher<in T> { publish(subject: unknown, value: DeepReadonly<T>): void }
	interface Broadcaster<in T> extends Publisher<T> { broadcast(value: DeepReadonly<T>): void }
	interface Listener<out T> { listen<R>(handler: (value: T) => R & Sync<R>): void }
	interface Mirror<out U, out T> { listen<R>(handler: (subject: U, value: DeepReadonly<T> | undefined) => R & Sync<R>): void }
	interface Nothing {}

	interface AnyChannel { readonly [serverView]: unknown; readonly [clientView]: unknown }
	interface Channel<C extends Class, S, L> {
		readonly class: C; readonly rate?: number; readonly burst?: number; readonly maxBytes: number; readonly timeout?: number;
		readonly authorize?: unknown; readonly audience?: Audience; readonly qualified: string; readonly id: number;
		readonly [serverView]: S; readonly [clientView]: L;
	}

	// ---- 선언 ----------------------------------------------------------------------------------
	type NoAuthorize = Forbidden<"A channel that authorizes is a command or a query. If you need to approve it, it is a command.">;
	type NoBudget = Forbidden<"The server is the sender on this class, so there is nobody to budget.">;
	type NoAudience = Forbidden<"Only state and event have an audience; an inbound channel has one recipient, the server.">;
	type NoReply = Forbidden<"Only a query replies, and only a query waits for a reply.">;
	type MustArrive = Forbidden<"This class must arrive; unreliable would make the class name a promise it does not keep.">;
	type NoStore = Forbidden<"Only a replicated channel reads from a store.">;

	interface InboundBase { readonly rate: number; readonly burst?: number; readonly maxBytes?: number; readonly audience?: NoAudience; readonly store?: NoStore; readonly subject?: NoStore }
	interface CommandSpec<D extends AnyType> extends InboundBase { readonly data: D; readonly authorize: Configured<PayloadOf<NoInfer<D>>>; readonly args?: NoReply; readonly returns?: NoReply; readonly timeout?: NoReply; readonly unreliable?: MustArrive }
	interface LooseSpec<D extends AnyType> extends InboundBase { readonly data: D; readonly unreliable?: boolean; readonly authorize?: NoAuthorize; readonly args?: NoReply; readonly returns?: NoReply; readonly timeout?: NoReply }
	interface QuerySpec<A extends AnyType, R extends AnyType> extends InboundBase {
		readonly args: A; readonly returns: undefined extends PayloadOf<R> ? Forbidden<"nw.query cannot return an optional at the top level: wrap it in a struct"> : R;
		readonly timeout: number; readonly authorize: Configured<PayloadOf<NoInfer<A>>>; readonly data?: Forbidden<"A query carries args and returns, not data.">; readonly unreliable?: MustArrive
	}
	interface OutboundBase { readonly rate?: NoBudget; readonly burst?: NoBudget; readonly maxBytes?: NoBudget; readonly authorize?: NoAuthorize; readonly args?: NoReply; readonly returns?: NoReply; readonly timeout?: NoReply }
	interface OutboundSpec<D extends AnyType, S extends Scope> extends OutboundBase { readonly data: D; readonly audience: Audience<S>; readonly unreliable?: boolean; readonly store?: NoStore; readonly subject?: NoStore }
	interface ReplicateSpec<U extends AnyType, D extends AnyType, S extends Scope> extends OutboundBase {
		readonly subject: U; readonly data: D; readonly audience: Audience<S>; readonly store: Store<PayloadOf<NoInfer<U>>, DeepReadonly<PayloadOf<NoInfer<D>>>>; readonly unreliable?: MustArrive
	}

	type Outbound<C extends Class, S extends Scope, T> = Channel<C, [S] extends ["everyone"] ? Broadcaster<T> : Publisher<T>, Listener<T>>;
	function command<D extends AnyType>(spec: CommandSpec<D>): Channel<"command", Inbound<Trusted<PayloadOf<D>>>, Sender<PayloadOf<D>>>;
	function intent<D extends AnyType>(spec: LooseSpec<D>): Channel<"intent", Inbound<PayloadOf<D>>, Sender<PayloadOf<D>>>;
	function signal<D extends AnyType>(spec: LooseSpec<D>): Channel<"signal", Inbound<Untrusted<PayloadOf<D>>>, Sender<PayloadOf<D>>>;
	function query<A extends AnyType, R extends AnyType>(spec: QuerySpec<A, R>): Channel<"query", Handling<Trusted<PayloadOf<A>>, PayloadOf<R>>, Invoker<PayloadOf<A>, PayloadOf<R>>>;
	function state<D extends AnyType, S extends Scope>(spec: OutboundSpec<D, S>): Outbound<"state", S, PayloadOf<D>>;
	function event<D extends AnyType, S extends Scope>(spec: OutboundSpec<D, S>): Outbound<"event", S, PayloadOf<D>>;
	function replicate<U extends AnyType, D extends AnyType, S extends Scope>(spec: ReplicateSpec<U, D, S>): Channel<"replicate", Nothing, Mirror<PayloadOf<U>, PayloadOf<D>>>;

	type ServerView<D> = { readonly [K in keyof D]: D[K] extends { readonly [serverView]: infer S } ? S : Forbidden<"a namespace holds channels"> };
	type ClientView<D> = { readonly [K in keyof D]: D[K] extends { readonly [clientView]: infer S } ? S : Forbidden<"a namespace holds channels"> };
	interface Views<D> { readonly name: string; readonly channels: Readonly<D>; readonly server: ServerView<D>; readonly client: ClientView<D> }
	function namespace<D extends Record<string, AnyChannel>>(name: string, channels: D): Views<D>;

	// ---- 관측, 설정, 프로토콜 --------------------------------------------------------------------
	type Stage = "parse" | "budget" | "authorize" | "handler" | "queue" | "send" | "protocol" | "query" | "direction" | "replicate";
	interface Rejection { readonly channel: string; readonly player?: Player; readonly stage: Stage; readonly reason: string; readonly bytes: number }
	type Observer = (rejection: Rejection) => void;
	function observe(observer: Observer): () => void;
	interface Tally { readonly count: number; readonly bytes: number }
	interface Diagnostics { readonly since: number; readonly total: number; readonly channels: ReadonlyMap<string, ReadonlyMap<Stage, Tally>>; readonly paced: ReadonlyMap<string, number> }
	function diagnostics(): Diagnostics;
	type Severity = "off" | "warn" | "error";
	type Rules = { readonly [K in Stage | "rateUnbounded"]?: Severity };
	interface Limits { readonly queueCapacity?: number; readonly pendingPerBatch?: number; readonly unreliableBytes?: number; readonly repeatsPerDiagnostic?: number; readonly callsInFlight?: number; readonly baselinesPerClient?: number; readonly resyncTicks?: number }
	interface Settings { readonly rules?: Rules; readonly limits?: Limits; readonly contextGuard?: boolean }
	interface Snapshot { readonly rules: Readonly<Required<Rules>>; readonly limits: Readonly<Required<Limits>>; readonly contextGuard?: boolean }
	interface Described { readonly rule: string; readonly severity: Severity; readonly default: Severity; readonly wire: boolean; readonly summary: string }
	function configure(settings: Settings): Snapshot;
	const config: { readonly snapshot: () => Snapshot; readonly describe: () => Described[] };
	interface NamespaceDigest { readonly name: string; readonly hash: number }
	interface Protocol { readonly hash: number; readonly count: number; readonly names: ReadonlyArray<string>; readonly namespaces: ReadonlyArray<NamespaceDigest> }
	function protocol(): Protocol;
	function signature(): string;
	const milestone: string;
}
export = nw;
