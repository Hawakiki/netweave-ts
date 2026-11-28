// netweave:expect 37
/*
	The negative controls for the declaration surface, one for one with the original's
	tests/api_reject.luau. This is the file that tests G1, G2, G3 and G6, because those guarantees are
	the absence of something: a declaration you cannot write, a method that is not there.

	The original's canary, two diagnostics Luau loses, is refused here and lives in extra_reject.ts.
*/
import nw, { types as t } from "@rbxts/netweave";

const allow = nw.policy(() => () => nw.allow());
const ShotSchema = t.struct({ origin: t.vector3, seq: t.u16 });
const StateSchema = t.struct({ entityId: t.u16 });
const X = t.struct({ x: t.u8 });
const Hp = t.struct({ hp: t.u8 });
const hpStore = nw.store.of(new Map<number, { hp: number }>());

// G2: every inbound channel declares a rate budget --------------------------------------------

// A1. A command with no rate.
export const noRate = nw.command({ data: ShotSchema, authorize: allow }); // netweave:reject Property 'rate' is missing

// A2. A signal with no rate. The class carries no authority, which does not make it free.
export const signalNoRate = nw.signal({ data: ShotSchema }); // netweave:reject Property 'rate' is missing

// G1: a state-changing channel has no listener until a policy is attached ----------------------

// A3. A command with no authorize.
export const noPolicy = nw.command({ data: ShotSchema, rate: 20 }); // netweave:reject Property 'authorize' is missing

// A4. A query with no authorize. A read is how an exploit finds what to write.
export const queryNoPolicy = nw.query({ args: t.u8(0, 2), returns: StateSchema, rate: 2, timeout: 5 }); // netweave:reject Property 'authorize' is missing

// A5. An intent that authorizes: per-packet approval is what an intent says it does not do.
export const intentAuthorizes = nw.intent({ data: ShotSchema, rate: 60, authorize: allow }); // netweave:reject Forbidden<"A channel that authorizes is a command or a query.

// A6. A signal that authorizes. If you need to approve it, it was a command.
export const signalAuthorizes = nw.signal({ data: ShotSchema, rate: 2, authorize: allow }); // netweave:reject Forbidden<"A channel that authorizes is a command or a query.

// G3: every server-to-client channel declares its audience -------------------------------------

// A7. A state with no audience. The default everyone reaches for is "everyone", which feeds a wallhack.
export const noAudience = nw.state({ data: StateSchema }); // netweave:reject Property 'audience' is missing

// A8. An event that budgets. The server is the sender; there is nobody to rate limit.
export const outboundRate = nw.event({ data: StateSchema, audience: nw.audience.owner, rate: 10 }); // netweave:reject Forbidden<"The server is the sender on this class

// G6: direction is a class, not a string field -------------------------------------------------

const combat = nw.namespace("rejects", {
	fireWeapon: nw.command({ data: ShotSchema, rate: 20, authorize: allow }),
	openedMenu: nw.signal({ data: t.struct({ screen: t.u8 }), rate: 2 }),
	playerState: nw.state({ data: StateSchema, audience: nw.audience.nearby(120) }),
	roundOver: nw.event({ data: StateSchema, audience: nw.audience.everyone }),
});

// A9. The server does not send.
combat.server.fireWeapon.send({ origin: Vector3.zero, seq: 1 }); // netweave:reject Property 'send' does not exist on type 'Inbound<

// A10. The client does not listen to a command.
combat.client.fireWeapon.listen(() => {}); // netweave:reject Property 'listen' does not exist on type 'Sender<

// A11. The client does not publish.
combat.client.playerState.publish(undefined, { entityId: 1 }); // netweave:reject Property 'publish' does not exist on type 'Listener<

// A12. `broadcast` exists only where the audience is everyone. `playerState` is `nearby(120)`.
combat.server.playerState.broadcast({ entityId: 1 }); // netweave:reject Property 'broadcast' does not exist on type 'Publisher<

// Trust ----------------------------------------------------------------------------------------

function giveItem(_request: nw.Trusted<{ screen: number }>) {}

// A13. A signal's payload is `Untrusted<T>` and does not reach a function that declared `Trusted<T>`.
combat.server.openedMenu.listen((_ctx, opened) => {
	giveItem(opened); // netweave:reject & UntrustedMark' is not assignable to parameter of type '{ screen: number; } & TrustedMark'
});

// A14. `maxBytes` on a class the server sends, which is not a peer whose size needs policing.
export const oversized = nw.event({ data: StateSchema, audience: nw.audience.everyone, maxBytes: 4 }); // netweave:reject Forbidden<"The server is the sender on this class

// A15. And `burst`: the depth of a budget that does not exist.
export const bursty = nw.event({ data: StateSchema, audience: nw.audience.everyone, burst: 30 }); // netweave:reject Forbidden<"The server is the sender on this class

// A16. A bare literal claiming to be trusted. The mark is required and nothing can write it.
giveItem({ screen: 1 }); // netweave:reject Property '[trusted]' is missing in type '{ screen: number; }'

// A17. The same laundering as a programmer writes it: take an untrusted payload apart and rebuild it.
combat.server.openedMenu.listen((_ctx, opened) => {
	giveItem({ screen: opened.screen }); // netweave:reject Property '[trusted]' is missing in type '{ screen: number; }'
});

// A18. Pins the `Untrusted` mark itself: fails only because that mark is present and required.
function sanitise(_wire: nw.Untrusted<{ screen: number }>) {}
sanitise({ screen: 1 }); // netweave:reject Property '[untrusted]' is missing in type '{ screen: number; }'

// A19. `nw.validate` takes a schema, and a policy is not one.
export const validatedByPolicy = nw.validate(allow, { screen: 1 }); // netweave:reject 'Policy<unknown>' is not assignable to parameter of type 'AnyType'

// A20. `nw.replicate` without a `store`: netweave does not own the state it replicates.
export const storeless = nw.replicate({ subject: t.u16, data: Hp, audience: nw.audience.everyone }); // netweave:reject Property 'store' is missing

// A21. And without a `subject`: the client keeps a value per subject and has to know which arrived.
export const subjectless = nw.replicate({ data: Hp, audience: nw.audience.everyone, store: hpStore }); // netweave:reject Property 'subject' is missing

// A22. `unreliable` on a replicated channel: a dropped change leaves that client wrong for the session.
const lossySpec = { subject: t.u16, data: Hp, audience: nw.audience.everyone, store: hpStore };
export const lossy = nw.replicate({ ...lossySpec, unreliable: true }); // netweave:reject Forbidden<"This class has to arrive.

// A23. The server view of a replicated channel has no `publish`: the store is the only way in.
const world = nw.namespace("world", { inventory: nw.replicate(lossySpec) });
world.server.inventory.publish(1, { hp: 1 }); // netweave:reject Property 'publish' does not exist on type 'Nothing'

// A24. An optional payload carries the same mark a required one does.
function authoritativeOptional(_request: nw.Trusted<{ screen: number } | undefined>) {}
const menus = nw.namespace("menus", {
	open: nw.signal({ data: t.optional(t.struct({ screen: t.u8 })), rate: 10 }),
});
menus.server.open.listen((_ctx, request) => {
	authoritativeOptional(request); // netweave:reject to parameter of type '({ screen: number; } & TrustedMark) | undefined'
});

// The exported types, given something that is not one ------------------------------------------

// A25. A function is not a policy: `nw.policy` makes one.
export const notAPolicy: nw.Policy<{ x: number }> = () => {}; // netweave:reject Property '[policyOf]' is missing in type '() => void' but required in type 'Policy<{ x: number; }>'

// A26. A snapshot's rules are not a string.
export const notASnapshot: nw.Snapshot = { rules: "quiet", limits: nw.config.snapshot().limits }; // netweave:reject Type 'string' is not assignable to type 'Readonly<Required<Rules>>'

// A27. An observer takes a rejection.
export const notAnObserver: nw.Observer = (_rejection: number) => {}; // netweave:reject '(_rejection: number) => void' is not assignable to type 'Observer'

// Keys -----------------------------------------------------------------------------------------

// A28. A misspelt key, which the runtime ignores while the author believes a ceiling is set.
export const typoKey = nw.command({ data: X, rate: 20, authorize: allow, maxbytes: 4 }); // netweave:reject Forbidden<"nw.command has no `maxbytes`. Did you mean `maxBytes`? It takes data, rate, burst, maxBytes, authorize —

// A29. A key of another class keeps that class's reason.
export const wrongClassKey = nw.command({ data: X, rate: 20, authorize: allow, store: hpStore }); // netweave:reject Forbidden<"Only replicate reads from a store and names a subject.">

// A30. `maxBytes` is a number.
export const typoValue = nw.command({ data: X, rate: 20, authorize: allow, maxBytes: "4" }); // netweave:reject Type 'string' is not assignable to type 'number'

// A31. `burst` is a number.
export const typoBurst = nw.intent({ data: X, rate: 60, burst: "60" }); // netweave:reject Type 'string' is not assignable to type 'number'

// A32. `unreliable` is a boolean.
export const typoUnreliable = nw.event({ data: X, audience: nw.audience.everyone, unreliable: "yes" }); // netweave:reject Type 'string' is not assignable to type 'boolean | undefined'

// A33. A misspelt key on an outbound class.
export const typoOnEvent = nw.event({ data: X, audience: nw.audience.everyone, ratelimit: 5 }); // netweave:reject Forbidden<"nw.event has no `ratelimit`. It takes data, audience, unreliable —

// A channel is opaque, so switching a guarantee off takes a cast. The original's fields are read-only.
const guarded = nw.namespace("guarded", { fire: nw.command({ data: X, rate: 10, authorize: allow }) });

// A34. Taking the policy off, G1.
guarded.channels.fire.authorize = undefined; // netweave:reject Property 'authorize' does not exist on type 'Channel<"command"

// A35. Raising the rate, G2.
guarded.channels.fire.rate = 1000000000; // netweave:reject Property 'rate' does not exist on type 'Channel<"command"

// A36. Raising the byte ceiling.
guarded.channels.fire.maxBytes = 1000000000; // netweave:reject Property 'maxBytes' does not exist on type 'Channel<"command"

// A37. A namespace holds channels, and a schema is not one.
export const schemaAsChannel = nw.namespace("bad", { hp: StateSchema }); // netweave:reject missing the following properties from type 'AnyChannel'
