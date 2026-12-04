/// <reference types="@rbxts/types" />

/*
	The public types of netweave, over the Luau runtime in `src`. Names and meanings are the original's.

	What the original exports and this file leaves out, on purpose:

	  - `nw.internal`, `nw.types.isType` and `nw.audience.isAudience`. They are the library's own
	    seams; a game that reaches for one has left the contract.
	  - `Descriptor` and `Encoding`. A schema is opaque here, so there is no record to name.
	  - `OptionalPayload`, `ArrayPayload`, `MapPayload`, `StructPayload`, `UnionPayload`, `EnumPayload`.
	    Luau needs a type function to project each payload; TypeScript infers them.

	Where a type here is stricter than the original's, the comment beside it says so.
*/

/*
	Nothing below this line is reachable by name, so nothing outside this file can write a value that
	carries one of these keys. That is what makes a brand a brand.
*/
declare const payload: unique symbol;
declare const invariant: unique symbol;
declare const trusted: unique symbol;
declare const untrusted: unique symbol;
declare const forbidden: unique symbol;
declare const policyOf: unique symbol;
declare const channelClass: unique symbol;
declare const serverView: unique symbol;
declare const clientView: unique symbol;
declare const audienceOf: unique symbol;

/* A type no value has, whose only job is to put `M` in the diagnostic. */
interface Forbidden<M extends string> {
	readonly [forbidden]: M;
}

type Primitive = string | number | boolean;
type Datatype = Instance | Vector3 | Vector2 | CFrame | Color3 | buffer;
type AnyType = nw.Type<any>;
type Simplify<T> = { [K in keyof T]: T[K] };

type DeepReadonly<T> = T extends Primitive | Datatype | undefined
	? T
	: T extends ReadonlyMap<infer K, infer V>
		? ReadonlyMap<K, DeepReadonly<V>>
		: T extends ReadonlySet<infer E>
			? ReadonlySet<E>
			: T extends ReadonlyArray<infer E>
				? ReadonlyArray<DeepReadonly<E>>
				: { readonly [K in keyof T]: DeepReadonly<T[K]> };

/*
	Refuses keys outside `K`, even through a variable, where TypeScript's own excess-property check does
	not look. `S` is inferred backwards through a homomorphic mapped type rather than intersected in:
	intersecting turns `maxBytes: "4"` into "not assignable to never", and this keeps "to number".

	The message is the original's (Channel.luau `permit`): the key, the keys the class takes in `Takes`,
	which is a tuple so that their order is the one written and not a union's, and the key of `Takes`
	the written one is but for case, when there is one. A key of `K` that is not in `Takes` is one the
	spec forbids with its own message.
*/
type OnlyKeys<S, K, Where extends string, Takes extends readonly string[]> = {
	readonly [P in keyof S]: P extends K
		? unknown
		: Forbidden<`${Where} has no \`${P & string}\`.${CaseHint<P & string, Takes>} It takes ${Joined<Takes>} — check the spelling, because a key that is ignored looks exactly like one that worked.`>;
};

/* The same for nw.configure, in the words of the original's (Config.luau `refuse`): `Known` is sorted as those are. */
type KnownKeys<S, Known extends readonly string[], Field extends string> = {
	readonly [P in keyof S]: P extends Known[number]
		? unknown
		: Forbidden<`nw.configure: no such ${Field} \`${P & string}\`.${CaseHint<P & string, Known>} Known ${Field}s: ${Joined<Known>}`>;
};

/* `a, b, c`. */
type Joined<L extends readonly string[]> = L extends readonly [infer H extends string, ...infer R extends readonly string[]]
	? R extends readonly []
		? H
		: `${H}, ${Joined<R>}`
	: "";

/* The first of `L` that is `P` but for case, or never: `timeout` for `timeOut`, `maxBytes` for `maxbytes`. */
type SameButCase<P extends string, L extends readonly string[]> = L extends readonly [infer H extends string, ...infer R extends readonly string[]]
	? Lowercase<H> extends Lowercase<P>
		? H
		: SameButCase<P, R>
	: never;

type CaseHint<P extends string, L extends readonly string[]> = [SameButCase<P, L>] extends [never] ? "" : ` Did you mean \`${SameButCase<P, L>}\`?`;

type NonEmpty<R, M extends string> = [keyof R] extends [never] ? Forbidden<M> : R;

type NotUntrusted<V> = V extends { readonly [untrusted]: true }
	? Forbidden<"nw.validate is not an untrust. A channel's payload is already checked against its schema; narrow it with a policy instead.">
	: V;

/* A handler that returns a Promise has already returned: its `ctx` is recycled before it resumes. */
type Sync<R> = R extends { andThen: any }
	? Forbidden<"A handler must not be async. ctx is recycled the moment the handler returns; copy the fields you need and task.spawn the rest.">
	: unknown;

type MapKey<K extends AnyType> = [nw.PayloadOf<K>] extends [Primitive | Instance]
	? K
	: Forbidden<"A map key must be a number, a string, a boolean, an enum or an instance. Anything else decodes to a fresh value nobody can look up; key by an id or a name.">;

type OptionalKeys<F extends Record<string, AnyType>> = {
	[K in keyof F]: undefined extends F[K][typeof payload] ? K : never;
}[keyof F];

type StructPayload<F extends Record<string, AnyType>> = Simplify<
	{ [K in Exclude<keyof F, OptionalKeys<F>>]: F[K][typeof payload] } & {
		[K in OptionalKeys<F>]?: F[K][typeof payload];
	}
>;

type UnionPayload<B extends Record<string, AnyType>> = {
	[K in keyof B]: { tag: K; value: B[K][typeof payload] };
}[keyof B];

/* What every member of a composition can accept: the intersection of what each one takes. */
type Accepted<P extends unknown[]> = {
	[I in keyof P]: P[I] extends nw.Configured<infer T> ? (value: T) => void : never;
}[number] extends (value: infer T) => void
	? T
	: never;

type NoAuthorize =
	Forbidden<"A channel that authorizes is a command or a query. If you need to approve it, it is a command.">;
type NoBudget = Forbidden<"The server is the sender on this class, so there is nobody to budget.">;
type NoAudience =
	Forbidden<"Only state, event and replicate have an audience. An inbound channel has one recipient, the server.">;
type NoReply = Forbidden<"Only a query replies, and only a query waits for a reply.">;
type NoStore = Forbidden<"Only replicate reads from a store and names a subject.">;
type MustArrive =
	Forbidden<"This class has to arrive. unreliable would make the class name a promise it does not keep.">;
type NoData = Forbidden<"A query carries args and returns, not data.">;

interface InboundSpec {
	/** Packets a second one player may send. There is no unlimited spelling. */
	readonly rate: number;
	/** How deep the token bucket is. One second's worth when omitted, and never below `rate`. */
	readonly burst?: number;
	/** Tightens the byte ceiling the schema derives. It can never raise it. */
	readonly maxBytes?: number;
	readonly audience?: NoAudience;
	readonly store?: NoStore;
	readonly subject?: NoStore;
}

interface CommandSpec<D extends AnyType> extends InboundSpec {
	readonly data: D;
	/** Who may. Built with `nw.policy`, or several composed with `nw.all`. */
	readonly authorize: nw.Configured<nw.PayloadOf<NoInfer<D>>>;
	readonly unreliable?: MustArrive;
	readonly args?: NoReply;
	readonly returns?: NoReply;
	readonly timeout?: NoReply;
}

interface LooseSpec<D extends AnyType> extends InboundSpec {
	readonly data: D;
	/** Neither arrival nor order is promised. Right for input the next packet supersedes. */
	readonly unreliable?: boolean;
	readonly authorize?: NoAuthorize;
	readonly args?: NoReply;
	readonly returns?: NoReply;
	readonly timeout?: NoReply;
}

interface QuerySpec<A extends AnyType, R extends AnyType> extends InboundSpec {
	readonly args: A;
	/*
		The first condition is true only when the payload is any. That is what R is while TypeScript words
		an error for another key of the same spec, and a refusal of `returns` there would be a second error
		about a key that is right.
	*/
	readonly returns: 0 extends 1 & nw.PayloadOf<R>
		? R
		: undefined extends nw.PayloadOf<R>
			? Forbidden<"A query cannot return a top-level optional: invoke reports failure as undefined, so the two would be one answer. Wrap it in a struct.">
			: R;
	/** Seconds until the caller gives up. Required, because a request that never resolves is a leaked thread. */
	readonly timeout: number;
	/** Who may. A read is how an exploit finds what to write, so a query is authorized like a command. */
	readonly authorize: nw.Configured<nw.PayloadOf<NoInfer<A>>>;
	readonly unreliable?: MustArrive;
	readonly data?: NoData;
}

interface OutboundSpec {
	readonly rate?: NoBudget;
	readonly burst?: NoBudget;
	readonly maxBytes?: NoBudget;
	readonly authorize?: NoAuthorize;
	readonly args?: NoReply;
	readonly returns?: NoReply;
	readonly timeout?: NoReply;
}

interface PublishSpec<D extends AnyType, S extends nw.Scope> extends OutboundSpec {
	readonly data: D;
	/** Who this reaches, evaluated against the subject it is published for. */
	readonly audience: nw.Audience<S>;
	/** A dropped packet costs one tick of staleness. Payloads over 908 bytes are refused at `send`. */
	readonly unreliable?: boolean;
	readonly store?: NoStore;
	readonly subject?: NoStore;
}

interface ReplicateSpec<U extends AnyType, D extends AnyType, S extends nw.Scope> extends OutboundSpec {
	/** The type of the key. It goes on the wire, because the client keeps one value per subject. */
	readonly subject: U;
	readonly data: D;
	/** Who sees each subject. */
	readonly audience: nw.Audience<S>;
	/** Where the truth lives, and the only way in. */
	readonly store: nw.Store<nw.PayloadOf<NoInfer<U>>, DeepReadonly<nw.PayloadOf<NoInfer<D>>>>;
	readonly unreliable?: MustArrive;
}

/* Every key each class knows, forbidden ones included: those carry their own message. */
type CommandKeys = keyof CommandSpec<AnyType>;
type LooseKeys = keyof LooseSpec<AnyType>;
type QueryKeys = keyof QuerySpec<AnyType, AnyType>;
type PublishKeys = keyof PublishSpec<AnyType, nw.Scope>;
type ReplicateKeys = keyof ReplicateSpec<AnyType, AnyType, nw.Scope>;

/*
	The keys each class takes, which its refusal of any other lists, in the order of the original's
	`permit`. Written by hand, because a union has no order to print, and so held against the spec in
	tests/types/extra_ok.ts: every key of it that is not forbidden, and no other.
*/
type CommandTakes = ["data", "rate", "burst", "maxBytes", "authorize"];
type LooseTakes = ["data", "rate", "burst", "maxBytes", "unreliable"];
type QueryTakes = ["args", "returns", "rate", "burst", "maxBytes", "timeout", "authorize"];
type PublishTakes = ["data", "audience", "unreliable"];
type ReplicateTakes = ["subject", "data", "audience", "store"];

/* What nw.configure knows, sorted as the original sorts them, and held against `nw.Settings`, `nw.Rules` and `nw.Limits` there too. */
type SettingNames = ["contextGuard", "limits", "rules"];
type RuleNames = ["authorize", "budget", "direction", "handler", "parse", "protocol", "query", "queue", "rateUnbounded", "replicate", "send"];
type LimitNames = ["baselinesPerClient", "callsInFlight", "pendingPerBatch", "queueCapacity", "repeatsPerDiagnostic", "resyncTicks", "unreliableBytes"];

type Published<C extends nw.Class, S extends nw.Scope, T> = nw.Channel<
	C,
	[S] extends ["everyone"] ? nw.Broadcaster<T> : nw.Publisher<T>,
	nw.Listener<T>
>;

// The schema vocabulary (PLAN-M1 D-5) ----------------------------------------------------------------

declare const schemaOf: unique symbol;
declare const fallbackOf: unique symbol;
declare const unfit: unique symbol;

/*
	Carries `D` to rbxts-transformer-netweave and nothing to assignability. `D` is unused, so TypeScript
	relates any two of these: a plain number goes into a `nw.u8<0, 9>`, and a `nw.u8` into a `nw.u16` or
	a `number`. The schema says what is sent; `send` and the receiver check the range, as with `types.*`.
*/
interface Note<D> {}

/* What a type of the vocabulary says about its schema, as a tuple whose first element is the kind. */
interface Mark<D> {
	readonly [schemaOf]?: Note<D>;
}

/* What `nw.Default` says the absent value reads as. */
interface Fallback<V> {
	readonly [fallbackOf]?: Note<V>;
}

/* The global types, under names the namespace's own `Vector2`, `Vector3` and `CFrame` do not hide. */
type GlobalVector2 = Vector2;
type GlobalVector3 = Vector3;
type GlobalCFrame = CFrame;

/*
	What rbxts-transformer-netweave compares a type with, read off here so that they are the types this
	file means and not whatever another declaration of the same name is.
*/
interface Known {
	vector2: Vector2;
	vector3: Vector3;
	cframe: CFrame;
	color3: Color3;
	buffer: buffer;
	instance: Instance;
	player: Player;
	classes: keyof Instances;
	array: Array<unknown>;
	readonlyArray: ReadonlyArray<unknown>;
	map: Map<unknown, unknown>;
	readonlyMap: ReadonlyMap<unknown, unknown>;
	set: Set<unknown>;
	readonlySet: ReadonlySet<unknown>;
}

type Width = "u8" | "u16" | "u32" | "u53" | "i8" | "i16" | "i32" | "i53" | "f32" | "f64";
type Numeric<W extends Width, Min extends number, Max extends number> = number & Mark<[W, Min, Max]>;

/*
	The check behind `schema<T>()`: `never` when `T` has a schema, and otherwise one `Unfit` per place that
	has none. It walks `T` as rbxts-transformer-netweave does, and stops 8 levels down, so that a recursive
	type is refused rather than expanded until TypeScript gives up. The depth is what bounds the work an
	editor does for one call.
*/
interface Unfit<Path extends string, Why extends string> {
	readonly [unfit]: [Path, Why];
}

type Deeper = [1, 2, 3, 4, 5, 6, 7, 8, 9];
type Limit = 8;

type MarkOf<T> = T extends unknown ? (NonNullable<T[typeof schemaOf & keyof T]> extends Note<infer D> ? D : never) : never;
type KindOf<T> = MarkOf<T> extends [infer K, ...unknown[]] ? K : never;
type FallbackOf<T> = T extends unknown
	? NonNullable<T[typeof fallbackOf & keyof T]> extends Note<infer V>
		? V
		: never
	: never;

type IsUnion<T, U = T> = (T extends unknown ? ([U] extends [T] ? false : true) : never) extends false ? false : true;

type Prefix<K extends string, U> =
	U extends Unfit<infer P, infer W> ? Unfit<P extends "" ? K : P extends `[${string}` ? `${K}${P}` : `${K}.${P}`, W> : never;

type Fit<T, D extends number = 0> = 0 extends 1 & T
	? Unfit<"", "is any, which has no schema; name the type">
	: unknown extends T
		? Unfit<"", "is unknown, which has no schema; name the type">
		: [T] extends [never]
			? Unfit<"", "is never, which has no schema">
			: D extends Limit
				? Unfit<"", "is nested more than 8 deep, and a schema cannot be recursive">
				: [T] extends [undefined]
					? Unfit<"", "is undefined alone; a value that may be absent is T | undefined">
					: [T] extends [void]
						? Unfit<"", "is void, which has no schema">
						: undefined extends T
							? typeof fallbackOf extends keyof Exclude<T, undefined>
								? Unfit<"", "has a default, so it is never absent; drop the ? or the | undefined">
								: FitPresent<Exclude<T, undefined>, D>
							: FitPresent<T, D>;

type FitPresent<T, D extends number> = typeof fallbackOf extends keyof T
	? FitDefault<T>
	: [T] extends [boolean]
		? never
		: [T] extends [string]
			? FitText<T>
			: [T] extends [number]
				? FitNumber<T>
				: [T] extends [buffer]
					? typeof schemaOf extends keyof T
						? FitBounds<MarkOf<T>>
						: never
					: [T] extends [Color3]
						? never
						: [T] extends [GlobalVector2 | GlobalVector3 | GlobalCFrame]
							? FitVector<T>
							: [T] extends [Instance]
								? IsUnion<T> extends true
									? Unfit<"", "is a union of instance classes; name a class they share">
									: never
								: [T] extends [(...args: never) => unknown]
									? Unfit<"", "is a function, which cannot cross the network">
									: [T] extends [ReadonlyArray<infer E>]
										? FitList<T, E, D>
										: [T] extends [ReadonlyMap<infer K, infer V>]
											? FitKey<K, "key", D> | Prefix<"value", Fit<V, Deeper[D]>>
											: [T] extends [ReadonlySet<infer E>]
												? FitKey<E, "element", D>
												: IsUnion<T> extends true
													? FitUnion<T, D>
													: typeof schemaOf extends keyof T
														? FitUnion<T, D>
														: [Extract<keyof T, `_nominal_${string}`>] extends [never]
															? FitStruct<T, D>
															: Unfit<"", "is a Roblox type that netweave has no schema for">;

type NotLiteral<V, What extends string> = [V] extends [never]
	? never
	: number extends V
		? Unfit<"", `has ${What} that is number; write a number literal`>
		: string extends V
			? Unfit<"", `has ${What} that is string; write a string literal`>
			: boolean extends V
				? Unfit<"", `has ${What} that is boolean; write true or false`>
				: IsUnion<V> extends true
					? Unfit<"", `has ${What} that is a union; write one literal`>
					: never;

type FitBounds<M> = M extends [unknown, infer Min, infer Max, ...infer Rest]
	? [Min] extends [never]
		? never
		: [Max] extends [never]
			? M extends ["array", ...unknown[]]
				? NotLiteral<Min, "a length">
				: Unfit<"", "has a minimum and no maximum; give both bounds">
			: NotLiteral<Min, "a bound"> | NotLiteral<Max, "a bound"> | (Rest extends [infer Step, ...unknown[]] ? NotLiteral<Step, "a step"> : never)
	: never;

type FitNumber<T> = typeof schemaOf extends keyof T
	? KindOf<T> extends Width | "quantized"
		? FitBounds<MarkOf<T>>
		: Unfit<"", "is a number marked as something else">
	: number extends T
		? Unfit<"", "is a number without a width; write nw.u8, nw.i16<-300, 300>, nw.f32 or nw.Quantized<0, 1, 0.25>">
		: IsUnion<T> extends true
			? Unfit<"", "is a union of numbers; use a union of names, which is an enum, or a number with a range">
			: never;

type FitTextOptions<O> = [O] extends [never]
	? never
	: { [K in keyof O]-?: NotLiteral<O[K], `a ${K & string} option`> }[keyof O];

type FitText<T> = typeof schemaOf extends keyof T
	? KindOf<T> extends "string"
		? FitBounds<MarkOf<T>> | FitTextOptions<MarkOf<T>[3 & keyof MarkOf<T>]>
		: string extends T
			? Unfit<"", "is an enum of string; its names are string literals">
			: never
	: never;

type FitDefault<T> = FallbackOf<T> extends infer V
	? [T] extends [boolean]
		? NotLiteral<V, "a default">
		: [T] extends [string]
			? typeof schemaOf extends keyof T
				? FitText<T> | NotLiteral<V, "a default">
				: string extends T
					? NotLiteral<V, "a default">
					: IsUnion<T> extends true
						? NotLiteral<V, "a default">
						: Unfit<"", "has a default on a literal, which is the only value it can have">
			: [T] extends [number]
				? typeof schemaOf extends keyof T
					? FitNumber<T> | NotLiteral<V, "a default">
					: Unfit<"", "has a default on a number without a width or on a literal">
				: Unfit<"", "has a default, which only a number, a string, a boolean or an enum takes">
	: never;

type FitVector<T> = IsUnion<T> extends true
	? Unfit<"", "is a union of datatypes; pick one">
	: typeof schemaOf extends keyof T
		? MarkOf<T> extends [unknown, infer C]
			? [C] extends [never]
				? never
				: typeof schemaOf extends keyof C
					? KindOf<C> extends Width | "quantized"
						? Prefix<"component", FitBounds<MarkOf<C>>>
						: Unfit<"component", "is not a number with a width">
					: Unfit<"component", "is not a number with a width; write nw.f32, nw.i16<-2048, 2048> or nw.Quantized<-1, 1, 0.25>">
			: never
		: never;

type FitList<T, E, D extends number> = "length" extends keyof T
	? Unfit<"", "is a tuple, which has no schema; write nw.List<T, 3> for a fixed length">
	:
			| (typeof schemaOf extends keyof T ? FitBounds<MarkOf<T>> : never)
			| (undefined extends E
					? MarkOf<T> extends ["array", infer Min, infer Max]
						? [Min] extends [never]
							? Unfit<"", "holds optionals and has no exact length; write nw.List<T | undefined, 4>">
							: [Max] extends [never]
								? Prefix<"[]", Fit<E, Deeper[D]>>
								: Unfit<"", "holds optionals and has no exact length; write nw.List<T | undefined, 4>">
						: Unfit<"", "holds optionals and has no exact length; write nw.List<T | undefined, 4>">
					: Prefix<"[]", Fit<E, Deeper[D]>>);

/*
	One literal with no mark on it, which `schema<T>()` writes as `types.literal`: `"drill"`, `5`, `true`,
	an alias of one, an enum of TypeScript's with one member. `boolean` is two. `string`, `number` and a
	template literal type are no literal: a record keyed by one has an index signature, which `{}` fits.
	Stricter than the original's types, which cannot tell a literal from an enum of one name; its runtime
	refuses a literal as a key all the same (types/init.luau MAP_KEYS).
*/
type IsOneLiteral<K> = [K] extends [never]
	? false
	: [K] extends [Primitive]
		? typeof schemaOf extends keyof K
			? false
			: typeof fallbackOf extends keyof K
				? false
				: IsUnion<K> extends true
					? false
					: [K] extends [boolean]
						? true
						: {} extends Record<K & (string | number), 1>
							? false
							: true
		: false;

type FitKey<K, Where extends string, D extends number> = undefined extends K
	? Unfit<Where, "may be absent, and a Luau table has no nil key">
	: [K] extends [Primitive | Instance]
		? IsOneLiteral<K> extends true
			? Unfit<
					Where,
					Where extends "element"
						? "is one value, so a set of it holds one entry at most; write a boolean field instead, or hold a union of names, a number or a string"
						: "is one value, so a map keyed by it holds one entry at most; write an optional field instead, or key by nw.Enum of the name, a union of names, a number or a string"
				>
			: Prefix<Where, Fit<K, Deeper[D]>>
		: Unfit<
				Where,
				"is not a number, a string, a boolean, an enum or an instance. Anything else decodes to a fresh value nobody can look up; key by an id or a name."
			>;

type FitUnion<T, D extends number> = T extends { tag: infer G; value: infer V }
	? [Exclude<keyof T, "tag" | "value" | typeof schemaOf>] extends [never]
		? [G] extends [string]
			? string extends G
				? Unfit<"", "has a tag that is string; a tag is a string literal">
				: IsUnion<G> extends true
					? Unfit<"", "has a tag that is a union; a tag is one string literal">
					: Prefix<G & string, Fit<V, Deeper[D]>>
			: Unfit<"", "has a tag that is not a string literal">
		: Unfit<"", "is one of several objects that are not each { tag, value }; write nw.Union<{ a: A; b: B }>">
	: Unfit<"", "is a union netweave has no schema for: only string literals (an enum) and { tag, value } objects (a union) can be one of several">;

type FitStruct<T, D extends number> = string extends keyof T
	? Unfit<"", "has an index signature; a record of any keys is a Map">
	: number extends keyof T
		? Unfit<"", "has an index signature; a record of any keys is a Map">
		: [keyof T] extends [never]
			? Unfit<"", "has no fields, and a struct needs one">
			: [Exclude<keyof T, string>] extends [never]
				? { [K in keyof T]: Prefix<K & string, Fit<T[K], Deeper[D]>> }[keyof T]
				: Unfit<"", "has a key that is not a name">;

type Reported<U> = U extends Unfit<infer P, infer W> ? Forbidden<P extends "" ? `schema<T>: T ${W}` : `schema<T>: ${P} ${W}`> : never;

declare namespace nw {
	// Schemas -----------------------------------------------------------------------------------

	/** What a schema describes. */
	type Kind =
		| "boolean"
		| "number"
		| "string"
		| "buffer"
		| "vector2"
		| "vector3"
		| "cframe"
		| "color3"
		| "instance"
		| "enum"
		| "literal"
		| "optional"
		| "array"
		| "map"
		| "struct"
		| "union";

	/**
	 * A schema whose payload is `T`. Build one with {@link types}; one declaration yields the payload
	 * type, the validation and the serialisation.
	 *
	 * Invariant in `T`: a schema that is missing a field is not a schema for the type that has it.
	 */
	interface Type<T> {
		readonly kind: Kind;
		readonly [payload]: T;
		readonly [invariant]: (value: T) => T;
	}

	/**
	 * The payload type of a schema, so that it cannot drift from the wire.
	 *
	 * @example
	 * const Equip = t.struct({ slot: t.u8(0, 9) });
	 * type Equip = t.PayloadOf<typeof Equip>;
	 */
	type PayloadOf<D extends AnyType> = D[typeof payload];

	/** A schema usable bare, and callable to bound it: a value range for numbers, a length for buffers. */
	interface Ranged<T> extends Type<T> {
		(min: number, max: number): Type<T>;
	}

	/** What `t.string` takes after its length. `charset` and `pattern` cannot both be given. */
	type TextOptions = {
		/** The bytes must decode as UTF-8. */
		readonly utf8?: boolean;
	} & (
		| {
				/** A Lua pattern the whole value must match. Refused at declaration when its worst case is unbounded. */
				readonly pattern?: string;
				readonly charset?: undefined;
		  }
		| {
				/** A Lua character class, written without the brackets. Linear whatever a client sends. */
				readonly charset?: string;
				readonly pattern?: undefined;
		  }
	);

	/** A string schema, callable to bound the length in bytes and what the bytes may contain. */
	interface Text extends Type<string> {
		(min: number, max: number, options?: TextOptions): Type<string>;
	}

	/** A vector schema, callable with the schema its components are carried at. */
	interface Componented<T> extends Type<T> {
		(component: Type<number>): Type<T>;
	}

	interface InstanceOptions {
		/** The container an arrival must be inside. */
		readonly descendantOf?: Instance;
	}

	/**
	 * An instance schema, callable with a class name. Stricter than the original, whose payload stays
	 * `Instance`: `t.instance("Sound")` is a `Type<Sound>`.
	 */
	interface Classed extends Type<Instance> {
		<N extends keyof Instances>(className: N, options?: InstanceOptions): Type<Instances[N]>;
	}

	/** The type vocabulary. Every type is bounded, and that is where the byte ceilings come from. */
	interface Types {
		/** A whole number in 0..255. `t.u8(0, 10)` narrows it further. */
		readonly u8: Ranged<number>;
		/** A whole number in 0..65535. */
		readonly u16: Ranged<number>;
		/** A whole number in 0..4294967295. */
		readonly u32: Ranged<number>;
		/** A whole number in 0..2^53: a UserId, a timestamp. Eight bytes bare, narrowed by a range. */
		readonly u53: Ranged<number>;
		/** A whole number in -128..127. */
		readonly i8: Ranged<number>;
		/** A whole number in -32768..32767. */
		readonly i16: Ranged<number>;
		/** A whole number in -2147483648..2147483647. */
		readonly i32: Ranged<number>;
		/** `u53` with a sign. */
		readonly i53: Ranged<number>;
		/** Four bytes, about seven significant digits. A range validates and never narrows the storage. */
		readonly f32: Ranged<number>;
		/** Eight bytes, every finite number. */
		readonly f64: Ranged<number>;
		/**
		 * A fraction carried as a count of steps from `min`, in the narrowest storage that holds the
		 * count. The value comes back rounded to the nearest step, and the range has to divide into a
		 * whole number of them.
		 */
		readonly quantized: (min: number, max: number, step: number) => Type<number>;
		/** One bit, shared with the other flags of the struct it is in. */
		readonly boolean: Type<boolean>;
		/** A length-prefixed string. The length is in bytes. */
		readonly string: Text;
		/** A length-prefixed buffer. */
		readonly buffer: Ranged<buffer>;
		/** Two `f32`, or two of whatever you name: `t.vector2(t.i16(-1024, 1024))`. */
		readonly vector2: Componented<GlobalVector2>;
		/** Three `f32`, and unbounded. Name a component to say where the map is. */
		readonly vector3: Componented<GlobalVector3>;
		/** A direction: a magnitude that is not 1 is refused. */
		readonly unitVector3: Componented<GlobalVector3>;
		/** Twenty-four bytes bare. Named, the position is the component's and the rotation is six bytes. */
		readonly cframe: Componented<GlobalCFrame>;
		/** Three bytes. */
		readonly color3: Type<Color3>;
		/** An instance, carried beside the buffer. `t.instance("Sound")` refuses anything else. */
		readonly instance: Classed;
		/** A `Player`. One that arrives is not necessarily still here; `ctx.player` is the sender. */
		readonly player: Type<Player>;
		/** A closed set of names, as keys: `t.enum({ primary: true, secondary: true })`. */
		readonly enum: <V extends Record<string, true>>(
			variants: NonEmpty<V, "An enum needs at least one variant.">,
		) => Type<keyof V & string>;
		/** One value both sides already know, costing nothing on the wire. */
		readonly literal: <const V extends Primitive>(value: V) => Type<V>;
		readonly optional: {
			/** A value that may be absent, at one bit. */
			<D extends AnyType>(
				inner: D,
			): undefined extends PayloadOf<D>
				? Forbidden<"An optional cannot wrap an optional.">
				: Type<PayloadOf<D> | undefined>;
			/** Absent reads as `fallback`, and `fallback` is never sent. Number, string, boolean or enum only. */
			<D extends AnyType>(
				inner: D,
				fallback: [PayloadOf<D>] extends [Primitive]
					? PayloadOf<NoInfer<D>>
					: Forbidden<"t.optional takes a default only for a number, a string, a boolean or an enum.">,
			): Type<PayloadOf<D>>;
		};
		readonly array: {
			/** Exactly `length` elements, and no length prefix. The elements may be optional. */
			<D extends AnyType>(element: D, length: number): Type<PayloadOf<D>[]>;
			/** Between `min` and `max` elements; 0..65535 when omitted. */
			<D extends AnyType>(
				element: D,
				min?: number,
				max?: number,
			): undefined extends PayloadOf<D>
				? Forbidden<"An array of optionals needs an exact length, because a list with holes has no length Luau agrees on.">
				: Type<PayloadOf<D>[]>;
		};
		/**
		 * Key and value pairs. The entries it holds are read as the length of `t.array` is: `min` alone is
		 * exactly that many, `min` and `max` are a range, and 0..65535 when omitted. A key of few values,
		 * a boolean, an enum or a small whole-number range, bounds the map by itself.
		 */
		readonly map: <K extends AnyType, V extends AnyType>(
			key: K & MapKey<K>,
			value: V,
			min?: number,
			max?: number,
		) => Type<Map<PayloadOf<K>, PayloadOf<V>>>;
		/** A set of values: its count and its entries, and no more. `min` and `max` are read as `t.map` reads them. */
		readonly set: <E extends AnyType>(element: E & MapKey<E>, min?: number, max?: number) => Type<Set<PayloadOf<E>>>;
		/** A record. Fields are written in name order, so the order they are declared in is free. */
		readonly struct: <F extends Record<string, AnyType>>(
			fields: NonEmpty<F, "A struct needs at least one field.">,
		) => Type<StructPayload<F>>;
		/** One of several shapes. The payload is `{ tag, value }`, so comparing `tag` narrows `value`. */
		readonly union: <B extends Record<string, AnyType>>(
			branches: NonEmpty<B, "A union needs at least one branch.">,
		) => Type<UnionPayload<B>>;
	}

	/** The type vocabulary, usually imported as `t`: `import nw, { types as t } from "@rbxts/netweave"`. */
	const types: Types;

	/* The same name as a namespace, so that `t.PayloadOf<typeof Schema>` works through the import. */
	namespace types {
		export type Type<T> = nw.Type<T>;
		export type PayloadOf<D extends AnyType> = nw.PayloadOf<D>;
		export type Kind = nw.Kind;
		export type Ranged<T> = nw.Ranged<T>;
		export type Text = nw.Text;
		export type TextOptions = nw.TextOptions;
		export type Componented<T> = nw.Componented<T>;
		export type Classed = nw.Classed;
		export type InstanceOptions = nw.InstanceOptions;
	}

	// The schema vocabulary ---------------------------------------------------------------------

	/*
		Payload types that say how they are carried, for `schema<T>()` of `@rbxts/netweave/macros`, which
		rbxts-transformer-netweave compiles to the `types.*` call each one names (PLAN-M1 D-5). A value of
		one is an ordinary value: `{ slot: 3 }` is an `{ slot: nw.u8<0, 9> }`, and the slot is a number.
		Everything else a schema can be is written as TypeScript writes it: `boolean`, `string`, `buffer`,
		`Vector3`, `Color3`, `Instance`, a class such as `Part`, `Player`, a literal, a union of string
		literals, `T | undefined`, `T[]`, `Map`, `Set`, an interface, and `{ tag, value }` objects.
	*/

	/** A whole number in 0..255, carried as `types.u8`; `nw.u8<0, 9>` is `types.u8(0, 9)`. */
	type u8<Min extends number = never, Max extends number = never> = Numeric<"u8", Min, Max>;
	/** A whole number in 0..65535, carried as `types.u16`. */
	type u16<Min extends number = never, Max extends number = never> = Numeric<"u16", Min, Max>;
	/** A whole number in 0..4294967295, carried as `types.u32`. */
	type u32<Min extends number = never, Max extends number = never> = Numeric<"u32", Min, Max>;
	/** A whole number in 0..2^53, carried as `types.u53`. */
	type u53<Min extends number = never, Max extends number = never> = Numeric<"u53", Min, Max>;
	/** A whole number in -128..127, carried as `types.i8`. */
	type i8<Min extends number = never, Max extends number = never> = Numeric<"i8", Min, Max>;
	/** A whole number in -32768..32767, carried as `types.i16`. */
	type i16<Min extends number = never, Max extends number = never> = Numeric<"i16", Min, Max>;
	/** A whole number in -2147483648..2147483647, carried as `types.i32`. */
	type i32<Min extends number = never, Max extends number = never> = Numeric<"i32", Min, Max>;
	/** `nw.u53` with a sign, carried as `types.i53`. */
	type i53<Min extends number = never, Max extends number = never> = Numeric<"i53", Min, Max>;
	/** Four bytes, carried as `types.f32`. A range validates and never narrows the storage. */
	type f32<Min extends number = never, Max extends number = never> = Numeric<"f32", Min, Max>;
	/** Eight bytes, carried as `types.f64`. */
	type f64<Min extends number = never, Max extends number = never> = Numeric<"f64", Min, Max>;

	/**
	 * A fraction carried as a count of steps, `types.quantized(Min, Max, Step)`. A step that is a
	 * quotient is written as the number it comes to: `2 / 254` is `0.007874015748031496`, the same double.
	 */
	type Quantized<Min extends number, Max extends number, Step extends number> = number &
		Mark<["quantized", Min, Max, Step]>;

	/** A string of `Min` to `Max` bytes, `types.string(Min, Max, Options)`. A bare `string` is `types.string`. */
	type Str<Min extends number, Max extends number, Options extends TextOptions = never> = string &
		Mark<["string", Min, Max, Options]>;

	/** A buffer of `Min` to `Max` bytes, `types.buffer(Min, Max)`. A bare `buffer` is `types.buffer`. */
	type Buf<Min extends number, Max extends number> = buffer & Mark<["buffer", Min, Max]>;

	/** `Vector2` carried at the component `C`, `types.vector2(C)`. Without `C` it is `Vector2`. */
	type Vector2<C extends number = never> = [C] extends [never] ? GlobalVector2 : GlobalVector2 & Mark<["vector2", C]>;

	/** `Vector3` carried at the component `C`, `types.vector3(C)`. Without `C` it is `Vector3`. */
	type Vector3<C extends number = never> = [C] extends [never] ? GlobalVector3 : GlobalVector3 & Mark<["vector3", C]>;

	/** A direction, `types.unitVector3`, or `types.unitVector3(C)` with a component. */
	type UnitVector3<C extends number = never> = GlobalVector3 & Mark<["unitVector3", C]>;

	/** `CFrame` with its position carried at the component `C`, `types.cframe(C)`. Without `C` it is `CFrame`. */
	type CFrame<C extends number = never> = [C] extends [never] ? GlobalCFrame : GlobalCFrame & Mark<["cframe", C]>;

	/**
	 * A list. `nw.List<T, 3>` is exactly three, `types.array(T, 3)`, and the only list whose elements may
	 * be optional; `nw.List<T, 0, 8>` is `types.array(T, 0, 8)`. A bare `T[]` is `types.array(T)`.
	 */
	type List<T, Min extends number = never, Max extends number = never> = T[] & Mark<["array", Min, Max]>;

	/**
	 * A value that reads as `Value` when it is absent, and is not sent when it is `Value`:
	 * `types.optional(T, Value)`. The field takes no `?`, because the payload always has it.
	 */
	type Default<T extends Primitive, Value extends T> = T & Fallback<Value>;

	/** An enum of the names `V`, `types.enum`. Needed only for one name: `"a" | "b"` is an enum already. */
	type Enum<V extends string> = V & Mark<["enum"]>;

	/**
	 * One of the branches of `B`, as the `{ tag, value }` objects `types.union(B)` carries. Needed only for
	 * one branch: a union of two or more `{ tag, value }` objects is a union already.
	 */
	type Union<B extends object> = {
		[K in keyof B & string]: { tag: K; value: B[K] } & Mark<["union"]>;
	}[keyof B & string];

	/**
	 * `unknown` when `T` has a schema, and otherwise what is wrong with it, as a type no value has. It is
	 * the constraint of `schema<T>()`, so that a type without one is refused where it is written.
	 */
	type Schemable<T> = [Exclude<Fit<T>, undefined>] extends [never] ? unknown : Reported<Exclude<Fit<T>, undefined>>;

	// Trust -------------------------------------------------------------------------------------

	/** The mark `Trusted<T>` carries. Named only so that declaration files can print it. */
	interface TrustedMark {
		readonly [trusted]: true;
	}

	/** The mark `Untrusted<T>` carries. Named only so that declaration files can print it. */
	interface UntrustedMark {
		readonly [untrusted]: true;
	}

	/**
	 * A value that passed the checks its channel declares. Produced by a `command` handler, a `query`
	 * handler and {@link validate}, and by nothing else. Write it on every function that changes
	 * authoritative state; the protection is exactly as wide as those annotations.
	 *
	 * Stricter than the original, which can brand tables only: here `Trusted<number>` is not `number`.
	 */
	type Trusted<T> = T extends undefined ? T : T & TrustedMark;

	/**
	 * A value that arrived from a client and fits its schema, and nothing more. It is still a `T`, so
	 * reading it, adding to it and printing it work; it does not fit a parameter that wants `Trusted<T>`.
	 *
	 * Stricter than the original, which can brand tables only.
	 */
	type Untrusted<T> = T extends undefined ? T : T & UntrustedMark;

	/**
	 * Checks a value that did not arrive on a channel, such as a DataStore row or an HTTP body. What
	 * comes back is a copy holding exactly the keys the schema names. It runs no policy.
	 *
	 * Stricter than the original: an `Untrusted` payload is refused, because washing one through here
	 * would turn "fits the schema" into "was authorized".
	 */
	function validate<D extends AnyType, V>(
		schema: D,
		value: V & NotUntrusted<V>,
	): LuaTuple<[value: Trusted<PayloadOf<D>>, failure: undefined] | [value: undefined, failure: string]>;

	// Policies ----------------------------------------------------------------------------------

	/**
	 * What a policy and a handler are told about the request. Valid only until the handler returns:
	 * the record is reused per player, so copy the fields you need to keep.
	 */
	interface Ctx {
		/** The sender. */
		readonly player: Player;
		/** The qualified channel name. */
		readonly channel: string;
		/** Looked up the first time something reads it. */
		readonly character?: Model;
		/** Looked up the first time something reads it. */
		readonly humanoid?: Humanoid;
		/** `os.clock()` when the packet was dispatched. */
		readonly now: number;
	}

	/** What a check returns: {@link allow} or {@link deny}. A shared record, so never keep one. */
	interface Verdict {
		readonly ok: boolean;
		readonly value: unknown;
		readonly reason?: string;
	}

	/** The per-request half of a policy. It must not yield. */
	type Check<T> = (ctx: Ctx, payload: T) => Verdict;

	/**
	 * The load-time half of a policy. It runs on both sides, because the declaration does. To reach a
	 * server-only module, return a second function as well: `return $tuple(check, stage)`. The stage
	 * runs once, on the server, before any packet decodes.
	 *
	 * `config` is whatever the policy was called with, and an empty table when it was used bare, so
	 * annotate it with optional fields.
	 */
	type Factory<T> = (config: any) => Check<T> | LuaTuple<[check: Check<T>, stage: () => void]>;

	/** What `authorize` takes and {@link all} returns. {@link Policy} is one that can also be configured. */
	interface Configured<T> {
		readonly [policyOf]: (payload: T) => void;
	}

	/** What {@link policy} returns. `authorize` takes it as it is, or called to configure it. */
	interface Policy<T> extends Configured<T> {
		(config: object): Configured<T>;
	}

	/**
	 * Declares a policy: the outer function runs once, the one it returns runs per request. A policy
	 * that ignores the payload writes it `unknown` and goes on any channel.
	 *
	 * Stricter than the original: the payload has to accept what the channel carries.
	 *
	 * @example
	 * const ownsSlot = nw.policy((config: { slots?: number }) => {
	 * 	const slots = config.slots ?? 3;
	 * 	return (_ctx: nw.Ctx, request: Equip) => (request.slot > slots ? nw.deny("no such slot") : nw.allow());
	 * });
	 */
	function policy<T = unknown>(factory: Factory<T>): Policy<T>;

	/**
	 * Every policy must allow, left to right; the first denial wins. Put the cheap check first.
	 *
	 * Stricter than the original, whose type lets a composition be configured: the runtime raises on
	 * every such call, so configure the members instead.
	 */
	function all<P extends [Configured<any>, ...Configured<any>[]]>(...policies: P): Configured<Accepted<P>>;

	/** Approves the request. With a value, that value is what the next policy and the handler receive. */
	function allow(value?: unknown): Verdict;

	/** Refuses the request. The reason reaches {@link observe} and is never sent to the client. */
	function deny(reason: string): Verdict;

	// Audiences and stores ----------------------------------------------------------------------

	/** Whether an audience is provably every player. Only `everyone` gets `broadcast`. */
	type Scope = "everyone" | "subset";

	/** Who a server-to-client channel reaches. Build one with {@link audience}. */
	interface Audience<S extends Scope = Scope> {
		readonly scope: S;
		readonly kind: "everyone" | "owner" | "nearby" | "select";
		readonly [audienceOf]: true;
	}

	const audience: {
		/** Every connected player. The only audience with `broadcast`. */
		readonly everyone: Audience<"everyone">;
		/** The player the published subject belongs to. A player owns itself, a character its player. */
		readonly owner: Audience<"subset">;
		/** Players within `studs` of the subject. */
		readonly nearby: (studs: number) => Audience<"subset">;
		/**
		 * The players your function returns for a subject. It runs per publish, and per subject per
		 * tick on `replicate`, so return a list you already keep; for a subject it does not know,
		 * return an empty one.
		 *
		 * The subject is whatever the publisher passes. Annotating it is a claim nothing checks.
		 */
		readonly select: <U = unknown>(chooser: (subject: U) => ReadonlyArray<Player>) => Audience<"subset">;
	};

	/**
	 * Where the game keeps what `replicate` sends. Anything with these two functions is one; write
	 * them as arrow functions, because they are called without `self`.
	 */
	interface Store<K = any, V = any> {
		/** Every subject that exists right now. */
		readonly subjects: () => ReadonlyArray<K>;
		/** The current value, or undefined when the subject is gone. */
		readonly read: (subject: K) => V | undefined;
	}

	const store: {
		readonly of: {
			/** A table the game writes to, read live once a tick. */
			<K, V>(source: ReadonlyMap<K, V>): Store<K, V>;
			<V>(source: Readonly<Record<string, V>>): Store<string, V>;
		};
		/** A Charm atom, or any getter, holding subject to value. */
		readonly charm: <K, V>(getter: () => ReadonlyMap<K, V>) => Store<K, V>;
		/** ReplicaService replicas, read at `Data`. */
		readonly replica: <K, V>(replicas: ReadonlyMap<K, { readonly Data: V }>) => Store<K, V>;
	};

	// Channels ----------------------------------------------------------------------------------

	/** A class is a security obligation, not a transport mode. */
	type Class = "command" | "intent" | "signal" | "query" | "state" | "event" | "replicate";

	/**
	 * A declared channel. Opaque, and stricter than the original for it: the record's fields can be
	 * read there, and through a mutable alias written.
	 */
	interface Channel<C extends Class, S, L> {
		readonly [channelClass]: C;
		readonly [serverView]: S;
		readonly [clientView]: L;
	}

	/** Any declared channel. */
	interface AnyChannel {
		readonly [channelClass]: Class;
		readonly [serverView]: unknown;
		readonly [clientView]: unknown;
	}

	/**
	 * Client to server, and it changes authoritative state. The handler receives `Trusted<T>`: decoded,
	 * inside the declared rate, and approved.
	 */
	function command<D extends AnyType, K = unknown>(
		spec: CommandSpec<D> & OnlyKeys<K, CommandKeys, "nw.command", CommandTakes>,
	): Channel<"command", Inbound<Trusted<PayloadOf<D>>>, Sender<PayloadOf<D>>>;

	/**
	 * Client to server, continuous input the server judges on its own tick. It coalesces: the handler
	 * runs at most once per player per tick with the newest value, and the client sends at `rate`
	 * however often `send` is called.
	 */
	function intent<D extends AnyType, K = unknown>(
		spec: LooseSpec<D> & OnlyKeys<K, LooseKeys, "nw.intent", LooseTakes>,
	): Channel<"intent", Inbound<PayloadOf<D>>, Sender<PayloadOf<D>>>;

	/**
	 * Client to server, and it carries no authority. The handler receives `Untrusted<T>`, which does
	 * not fit a function that wants `Trusted<T>`.
	 */
	function signal<D extends AnyType, K = unknown>(
		spec: LooseSpec<D> & OnlyKeys<K, LooseKeys, "nw.signal", LooseTakes>,
	): Channel<"signal", Inbound<Untrusted<PayloadOf<D>>>, Sender<PayloadOf<D>>>;

	/** A request that expects an answer, authorized like a command. */
	function query<A extends AnyType, R extends AnyType, K = unknown>(
		spec: QuerySpec<A, R> & OnlyKeys<K, QueryKeys, "nw.query", QueryTakes>,
	): Channel<"query", Handling<Trusted<PayloadOf<A>>, PayloadOf<R>>, Invoker<PayloadOf<A>, PayloadOf<R>>>;

	/** Server to client, the current value of a subject, every time you publish it. */
	function state<D extends AnyType, S extends Scope, K = unknown>(
		spec: PublishSpec<D, S> & OnlyKeys<K, PublishKeys, "nw.state", PublishTakes>,
	): Published<"state", S, PayloadOf<D>>;

	/** Server to client, something that happened once. */
	function event<D extends AnyType, S extends Scope, K = unknown>(
		spec: PublishSpec<D, S> & OnlyKeys<K, PublishKeys, "nw.event", PublishTakes>,
	): Published<"event", S, PayloadOf<D>>;

	/**
	 * Server to client, sent as changes against what each client already has. The server never calls
	 * it: `store` is read once a tick, and each client is sent what it is missing.
	 */
	function replicate<U extends AnyType, D extends AnyType, S extends Scope, K = unknown>(
		spec: ReplicateSpec<U, D, S> & OnlyKeys<K, ReplicateKeys, "nw.replicate", ReplicateTakes>,
	): Channel<"replicate", Nothing, Mirror<PayloadOf<U>, PayloadOf<D>>>;

	// Views -------------------------------------------------------------------------------------

	/** The server side of `command`, `intent` and `signal`. */
	interface Inbound<out V> {
		/** Runs per admitted packet. It must not yield, and one channel has one handler. */
		listen<R>(handler: (ctx: Ctx, value: V) => R & Sync<R>): void;
	}

	/** The server side of `query`. */
	interface Handling<out A, in R> {
		/** Answers the request. It runs on a thread of its own with a context of its own, so it may yield. */
		handle(handler: (ctx: Ctx, args: A) => DeepReadonly<R>): void;
	}

	/** The client side of `command`, `intent` and `signal`. */
	interface Sender<in T> {
		/** Raises when the value is outside the schema's bounds, before a byte is written. */
		send(value: DeepReadonly<T>): void;
	}

	/** The client side of `query`. */
	interface Invoker<in A, out R> {
		/** Yields until the answer, a refusal or the timeout. The failure is a code, never the policy's reason. */
		invoke(
			args: DeepReadonly<A>,
		): LuaTuple<[value: R, failure: undefined] | [value: undefined, failure: string]>;
	}

	/** The server side of `state` and `event`. */
	interface Publisher<in T> {
		/** Sends to the audience of `subject`. */
		publish(subject: unknown, value: DeepReadonly<T>): void;
	}

	/** The server side of `state` and `event` when the audience is everyone. */
	interface Broadcaster<in T> extends Publisher<T> {
		/** Sends to every player. */
		broadcast(value: DeepReadonly<T>): void;
	}

	/** The client side of `state` and `event`. */
	interface Listener<out T> {
		listen<R>(handler: (value: T) => R & Sync<R>): void;
	}

	/** The client side of `replicate`. */
	interface Mirror<out U, out T> {
		/**
		 * The whole value, never a patch, and undefined when the subject goes away. The value is this
		 * client's baseline and is frozen; copy it as deep as you write.
		 *
		 * Stricter than the original, whose type leaves out both the undefined and the freezing.
		 */
		listen<R>(handler: (subject: U, value: DeepReadonly<T> | undefined) => R & Sync<R>): void;
	}

	/** The server side of `replicate`: nothing, so that nothing can skip the baseline. */
	interface Nothing {}

	/** What the server may do with each channel of a declaration. */
	type ServerView<D> = {
		readonly [K in keyof D]: D[K] extends { readonly [serverView]: infer S } ? S : never;
	};

	/** What the client may do with each channel of a declaration. */
	type ClientView<D> = {
		readonly [K in keyof D]: D[K] extends { readonly [clientView]: infer L } ? L : never;
	};

	/** What {@link namespace} returns. Name one with `nw.Views<typeof combat.channels>`. */
	interface Views<D> {
		readonly name: string;
		readonly channels: Readonly<D>;
		readonly server: ServerView<D>;
		readonly client: ClientView<D>;
	}

	/**
	 * Declares a namespace and returns its two directional views.
	 *
	 * Every namespace has to be declared on both sides before the first packet moves, because each
	 * channel's wire id depends on every other channel in the program. Two consequences in roblox-ts:
	 *
	 *  - Declare in a shared module. One under ServerScriptService or ServerStorage raises.
	 *  - An import used only as a type is removed from the output, and the declaration with it. Load
	 *    the modules that declare for their effect, `import "shared/net"`, from both sides.
	 */
	function namespace<D extends Record<string, AnyChannel>>(name: string, channels: D): Views<D>;

	// Rejections --------------------------------------------------------------------------------

	/** How far a packet got before it was refused. */
	type Stage =
		| "parse"
		| "budget"
		| "authorize"
		| "handler"
		| "queue"
		| "send"
		| "protocol"
		| "query"
		| "direction"
		| "replicate";

	/** One refusal. The record is reused, so read what you need inside the observer. */
	interface Rejection {
		readonly channel: string;
		/** Absent on the client, and before the sender is known. */
		readonly player?: Player;
		readonly stage: Stage;
		readonly reason: string;
		readonly bytes: number;
	}

	/** What {@link observe} takes. */
	type Observer = (rejection: Rejection) => void;

	/** Receives every refusal, beside what the console prints. Returns a function that detaches it. */
	function observe(observer: Observer): () => void;

	/** Refusals at one channel and stage, and their payload bytes added up. */
	interface Tally {
		readonly count: number;
		readonly bytes: number;
	}

	/** What {@link diagnostics} returns, frozen at every level. */
	interface Diagnostics {
		/** `os.clock()` when counting last started. */
		readonly since: number;
		readonly total: number;
		/** By qualified channel name, then by stage. */
		readonly channels: ReadonlyMap<string, ReadonlyMap<Stage, Tally>>;
		/** Intent sends the client held back to the declared rate, by channel. Not refusals. */
		readonly paced: ReadonlyMap<string, number>;
	}

	/** Every refusal since the counters were last reset. Built on read, so call it on a timer. */
	function diagnostics(): Diagnostics;

	// Settings ----------------------------------------------------------------------------------

	/** What the console does with a report. It never changes what is enforced. */
	type Severity = "off" | "warn" | "error";

	/** A severity per rule: one per stage, and `rateUnbounded` for a rate no client could reach. */
	interface Rules {
		readonly parse?: Severity;
		readonly budget?: Severity;
		readonly authorize?: Severity;
		readonly handler?: Severity;
		readonly queue?: Severity;
		readonly send?: Severity;
		readonly protocol?: Severity;
		readonly query?: Severity;
		readonly direction?: Severity;
		readonly replicate?: Severity;
		readonly rateUnbounded?: Severity;
	}

	interface Limits {
		/** Packets held for a channel whose listener has not attached yet. */
		readonly queueCapacity?: number;
		/** Decoded packets held while a batch is read. Server only. */
		readonly pendingPerBatch?: number;
		/** The largest unreliable packet that will be sent: the payload with its version byte, channel id and frame. Lowerable from 908, never raisable. */
		readonly unreliableBytes?: number;
		/** How many times the console prints one channel and stage before it goes quiet. */
		readonly repeatsPerDiagnostic?: number;
		/** Unanswered queries one player may hold at once. */
		readonly callsInFlight?: number;
		/** Channel and subject pairs one client's replication may hold. */
		readonly baselinesPerClient?: number;
		/** Ticks a peer waits between resyncs that are acted on. */
		readonly resyncTicks?: number;
	}

	/** What {@link configure} takes. Anything omitted keeps its current value. */
	interface Settings {
		readonly rules?: Rules;
		readonly limits?: Limits;
		/** The Studio-only check that a `ctx` has not outlived its packet. */
		readonly contextGuard?: boolean;
	}

	/** The settings in force, frozen at every level. */
	interface Snapshot {
		readonly rules: Readonly<Required<Rules>>;
		readonly limits: Readonly<Required<Limits>>;
		readonly contextGuard?: boolean;
	}

	/** One row of `nw.config.describe()`. */
	interface Described {
		readonly rule: string;
		readonly severity: Severity;
		readonly default: Severity;
		/** Whether the rule reports wire data, where "error" can never raise. */
		readonly wire: boolean;
		readonly summary: string;
	}

	/** Sets severities and limits. Call it before declaring channels: limits are read when they are built. */
	function configure<K = unknown, R = unknown, L = unknown>(
		settings: {
			readonly rules?: Rules & KnownKeys<R, RuleNames, "rule">;
			readonly limits?: Limits & KnownKeys<L, LimitNames, "limit">;
			readonly contextGuard?: boolean;
		} & KnownKeys<K, SettingNames, "setting">,
	): Snapshot;

	const config: {
		/** What is in force. */
		readonly snapshot: () => Snapshot;
		/** Every rule with its setting, its default and one line on what it reports. */
		readonly describe: () => Described[];
	};

	// Protocol ----------------------------------------------------------------------------------

	/** One namespace's own hash, so that a mismatch can be named. */
	interface NamespaceDigest {
		readonly name: string;
		readonly hash: number;
	}

	/** What both peers must agree on before any packet is meaningful. */
	interface Protocol {
		readonly hash: number;
		readonly count: number;
		/** Sorted, so the channel with wire id `i + 1` is `names[i]`. */
		readonly names: ReadonlyArray<string>;
		readonly namespaces: ReadonlyArray<NamespaceDigest>;
	}

	/** The agreed protocol. Calling it seals the set: nothing can be declared afterwards. */
	function protocol(): Protocol;

	/** The text the protocol hash is taken over. Print it on both sides and diff it. Seals the set. */
	function signature(): string;

	/** Which milestone of netweave this build is. */
	const milestone: string;
}

export = nw;
