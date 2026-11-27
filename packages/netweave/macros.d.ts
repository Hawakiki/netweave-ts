import nw from "./index";

/*
	The macros of rbxts-transformer-netweave (PLAN-M1 D-3). The transformer replaces each call with the
	code it stands for; a build without it gets macros.luau, which stops the game where it imports one.
*/

/**
 * The schema of `T`, written as a TypeScript type instead of with `types.*`: `schema<Equip>()` is the
 * `types.struct({ ... })` that `Equip` describes, and its payload is `Equip` itself. The vocabulary is
 * `nw.u8<0, 9>`, `nw.Str<1, 16>`, `nw.List<T, 3>`, `nw.Default<T, V>` and the rest of the types next to
 * `nw.Schemable`.
 *
 * `Checked` is `T`; it is there because a type parameter cannot be constrained by a type of itself.
 * Pass `T` alone.
 *
 * Needs `{ "transform": "rbxts-transformer-netweave" }` in `compilerOptions.plugins` of tsconfig.json.
 */
export declare function schema<T extends nw.Schemable<Checked>, Checked = T>(): nw.Type<T>;

// Handlers ------------------------------------------------------------------------------------------

/*
	The decorators that attach a method to a channel (PLAN-M2). Nothing below them is exported: the
	`export {}` at the end of this file is what keeps a declaration file from exporting every name in it.
*/

declare const refused: unique symbol;

/* A type no value has, whose only job is to put `M` in the diagnostic: index.d.ts has its own, which cannot be named from here. */
interface Refused<M extends string> {
	readonly [refused]: M;
}

/* The same rule as `listen` itself: a method that returns a Promise has already returned. */
type NotAsync<R> = R extends { andThen: any }
	? Refused<"A handler must not be async. ctx is recycled the moment the handler returns; copy the fields you need and task.spawn the rest.">
	: unknown;

type Listens<W> = W extends { listen(handler: never): void }
	? unknown
	: Refused<"@listen goes on a view that listens: the server view of a command, an intent or a signal, or the client view of a state, an event or a replicate.">;

type Handles<W> = W extends { handle(handler: never): void }
	? unknown
	: Refused<"@handle goes on the server view of a query.">;

/* What the view's own `listen` and `handle` take, so that a method is held to exactly what a function passed to them is. */
type Listened<W> = W extends { listen(handler: (...args: infer A) => unknown): void } ? A : any[];
type Handled<W> = W extends { handle(handler: (...args: infer A) => infer R): void } ? [args: A, returns: R] : [args: any[], returns: any];

/*
	What TypeScript calls a method decorator with, as far as these look at it. The descriptor is spelled
	out and not `TypedPropertyDescriptor`: through that one a method that is async, takes a parameter too
	many, or leaves the `undefined` out of a replicated value is let through (PLAN-M2 Phase 0).
*/
type Binds<A extends unknown[]> = <R>(target: object, key: string, descriptor: { value: (self: any, ...args: A) => R & NotAsync<R> }) => void;
type Answers<H extends [args: unknown[], returns: unknown]> = (target: object, key: string, descriptor: { value: (self: any, ...args: H[0]) => H[1] }) => void;

/**
 * Makes the method the handler of a channel: `@listen(combat.server.fire)` above a method is
 * `combat.server.fire.listen((ctx, shot) => this.fire(ctx, shot))`, which is what the build writes in its
 * place. The view says which side receives: the server view of a `command`, an `intent` or a `signal`,
 * the client view of a `state`, an `event` or a `replicate`.
 *
 * Write the parameters out, as the function `listen` takes would have them: `(ctx: nw.Ctx, shot:
 * nw.Trusted<Shot>)` for a command, `nw.Untrusted<Shot>` for a signal, the payload alone on a client.
 * TypeScript does not infer them from a decorator; this checks them against the channel.
 *
 * When it attaches: a `static` method when its class is defined, any other at the end of the class's
 * constructor. A channel has one handler and nothing detaches it, so a class with such methods is
 * made once; a second `new` raises. Packets that were waiting are handled as it attaches, which is
 * inside `new`, after the constructor's own body.
 *
 * Needs `"experimentalDecorators": true` in `compilerOptions`, and
 * `{ "transform": "rbxts-transformer-netweave" }` in `compilerOptions.plugins` of tsconfig.json.
 */
export declare function listen<W>(view: W & Listens<W>): Binds<Listened<W>>;

/**
 * Makes the method what answers a query: `@handle(shop.server.price)` above a method is
 * `shop.server.price.handle((ctx, order) => this.price(ctx, order))`. The method takes `(ctx: nw.Ctx,
 * args: nw.Trusted<Args>)` and returns the answer. It attaches when {@link listen} does.
 */
export declare function handle<W>(view: W & Handles<W>): Answers<Handled<W>>;

export {};
