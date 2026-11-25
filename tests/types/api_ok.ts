/*
	The declaration surface: every declaration and call in the original's tests/api_ok.luau. The negative
	controls are in api_reject.ts and extra_reject.ts.

	Not carried over, with the reason:

	  - `Trust.Trusted` against `nw.Trusted`: the original writes the brand twice because a type function
	    cannot call across modules. Here there is one.
	  - The four spellings of `Views`, as a hazard: annotating a local erases a namespace's diagnostics in
	    Luau. All four are written below as ordinary code; extra_reject C1 and C2 hold that none erases.
	  - "A scalar is not branded": it is here, so the assertion is the other way round.
  - `nw.Policy` as what `nw.all` returns, twice: the runtime raises when a composition is called, so here
    it is `nw.Configured`, and extra_reject P45 holds that it is not callable.
*/
import nw, { types as t } from "@rbxts/netweave";
import { carries, same } from "./equal_ok";

const allow = nw.policy(() => () => nw.allow());
same<typeof allow, nw.Policy<unknown>>(true);

interface Shot {
	origin: Vector3;
	direction: Vector3;
	seq: number;
}
interface Loadout {
	primary: number;
	secondary: number;
}

const ShotSchema = t.struct({ origin: t.vector3, direction: t.unitVector3, seq: t.u16 });

// `t.struct` infers its payload, which is what the whole surface rests on.
export const schema: t.Type<Shot> = ShotSchema;
carries<Shot>()(ShotSchema, true);

const combat = nw.namespace("combat", {
	fireWeapon: nw.command({ data: ShotSchema, rate: 20, authorize: allow }),
	aim: nw.intent({ data: t.struct({ pitch: t.f32(-90, 90), yaw: t.f32(-180, 180) }), rate: 60 }),
	openedMenu: nw.signal({ data: t.struct({ screen: t.u8(0, 8) }), rate: 2 }),
	getLoadout: nw.query({
		args: t.u8(0, 2),
		returns: t.struct({ primary: t.u16, secondary: t.u16 }),
		rate: 2,
		timeout: 5,
		authorize: allow,
	}),
	playerState: nw.state({
		data: t.struct({ entityId: t.u16, grounded: t.boolean }),
		audience: nw.audience.nearby(120),
	}),
	roundOver: nw.event({ data: t.struct({ winner: t.u16 }), audience: nw.audience.everyone }),
});

const server = combat.server;
const client = combat.client;

// What each class is declared as, and the view each side gets ----------------------------------

type Look = { pitch: number; yaw: number };
type Screen = { screen: number };
type State = { entityId: number; grounded: boolean };
type Over = { winner: number };
type Channels = typeof combat.channels;

same<Channels["fireWeapon"], nw.Channel<"command", nw.Inbound<nw.Trusted<Shot>>, nw.Sender<Shot>>>(true);
same<Channels["aim"], nw.Channel<"intent", nw.Inbound<Look>, nw.Sender<Look>>>(true);
same<Channels["openedMenu"], nw.Channel<"signal", nw.Inbound<nw.Untrusted<Screen>>, nw.Sender<Screen>>>(true);
same<
	Channels["getLoadout"],
	nw.Channel<"query", nw.Handling<nw.Trusted<number>, Loadout>, nw.Invoker<number, Loadout>>
>(true);
same<Channels["playerState"], nw.Channel<"state", nw.Publisher<State>, nw.Listener<State>>>(true);
same<Channels["roundOver"], nw.Channel<"event", nw.Broadcaster<Over>, nw.Listener<Over>>>(true);
export const anyChannel: nw.AnyChannel = combat.channels.fireWeapon;

same<typeof server, nw.ServerView<Channels>>(true);
same<typeof client, nw.ClientView<Channels>>(true);
same<typeof server.fireWeapon, nw.Inbound<nw.Trusted<Shot>>>(true);
same<typeof server.getLoadout, nw.Handling<nw.Trusted<number>, Loadout>>(true);
same<typeof server.playerState, nw.Publisher<State>>(true);
same<typeof server.roundOver, nw.Broadcaster<Over>>(true);
same<typeof client.fireWeapon, nw.Sender<Shot>>(true);
same<typeof client.getLoadout, nw.Invoker<number, Loadout>>(true);
same<typeof client.playerState, nw.Listener<State>>(true);
same<typeof combat.name, string>(true);

// The payload survives the mapping, per class --------------------------------------------------

server.fireWeapon.listen((ctx, shot) => {
	same<typeof ctx, nw.Ctx>(true);
	same<typeof shot, nw.Trusted<Shot>>(true);
	const origin: Vector3 = shot.origin;
	const seq: number = shot.seq;
	print(origin, seq);
});

server.aim.listen((_ctx, look) => {
	same<typeof look, Look>(true);
	const pitch: number = look.pitch;
	const yaw: number = look.yaw;
	print(pitch, yaw);
});

server.openedMenu.listen((_ctx, opened) => {
	same<typeof opened, nw.Untrusted<Screen>>(true);
	const screen: number = opened.screen;
	print(screen);
});

server.getLoadout.handle((_ctx, slot): Loadout => {
	same<typeof slot, nw.Trusted<number>>(true);
	const n: number = slot;
	return { primary: n, secondary: 2 };
});

client.playerState.listen(state => {
	same<typeof state, State>(true);
	const entity: number = state.entityId;
	const grounded: boolean = state.grounded;
	print(entity, grounded);
});

client.roundOver.listen(over => {
	same<typeof over, Over>(true);
	const winner: number = over.winner;
	print(winner);
});

// Direction (G6) and audience (G3), in the affirmative -----------------------------------------

client.fireWeapon.send({ origin: Vector3.zero, direction: Vector3.zAxis, seq: 1 });
client.aim.send({ pitch: 0, yaw: 0 });
client.openedMenu.send({ screen: 1 });

const [loadout, failure] = client.getLoadout.invoke(0);
same<typeof loadout, Loadout | undefined>(true);
same<typeof failure, string | undefined>(true);
if (loadout !== undefined) same<typeof failure, undefined>(true);
else same<typeof failure, string>(true);

server.playerState.publish(undefined, { entityId: 1, grounded: true });
server.roundOver.publish(undefined, { winner: 2 });
// `broadcast` exists because `roundOver` declared `everyone`. Its absence elsewhere is api_reject A12.
server.roundOver.broadcast({ winner: 2 });

// The trust brand ------------------------------------------------------------------------------

function applyDamage(_shot: nw.Trusted<Shot>) {}

// A command's payload reaches an authoritative function, and is still its plain type.
server.fireWeapon.listen((_ctx, shot) => {
	applyDamage(shot);
	const sameShape: nw.Trusted<Shot> = shot;
	const plain: Shot = sameShape;
	print(plain);
});

// An untrusted payload reads, adds and prints as its plain type: the brand is a subtype.
server.openedMenu.listen((_ctx, opened) => {
	const plain: Screen = opened;
	const sum: number = opened.screen + 1;
	const doubled: number = opened.screen * 2;
	print(plain, sum, doubled);
});

// A scalar is branded here. Reading it is still reading a number.
same<nw.Trusted<number>, number & nw.TrustedMark>(true);
same<nw.Untrusted<number>, number & nw.UntrustedMark>(true);
same<nw.Trusted<Screen>, Screen & nw.TrustedMark>(true);
same<nw.Trusted<Screen | undefined>, (Screen & nw.TrustedMark) | undefined>(true);
export const scalarTrusted: number = 1 as nw.Trusted<number>;
export const scalarUntrusted: number = 1 as nw.Untrusted<number>;

// `validate`, the third producer of `Trusted`.
const [checked, why] = nw.validate(ShotSchema, undefined as unknown);
same<typeof checked, nw.Trusted<Shot> | undefined>(true);
same<typeof why, string | undefined>(true);
if (checked !== undefined) applyDamage(checked);

// Policies, contexts and rejections ------------------------------------------------------------

const nearCharacter = nw.policy((config: { maxStuds?: number }) => {
	const maxStuds = config.maxStuds ?? 8;
	return (ctx: nw.Ctx, shot: Shot) => {
		const character = ctx.character;
		if (!character) return nw.deny("no character");
		const root = character.PrimaryPart;
		if (!root || shot.origin.sub(root.Position).Magnitude > maxStuds) return nw.deny("origin detached");
		return nw.allow(shot);
	};
});
same<typeof nearCharacter, nw.Policy<Shot>>(true);

const composed = nw.all(allow, nearCharacter({ maxStuds: 12 }));
same<typeof composed, nw.Configured<Shot>>(true);

const stop: () => void = nw.observe((rejection: nw.Rejection) => {
	const channel: string = rejection.channel;
	const stage: nw.Stage = rejection.stage;
	const bytes: number = rejection.bytes;
	const player: Player | undefined = rejection.player;
	print(channel, stage, bytes, player, rejection.reason);
});
stop();

const protocol: nw.Protocol = nw.protocol();
export const count: number = protocol.count;
export const first: string = protocol.names[0];
same<typeof protocol.namespaces, ReadonlyArray<nw.NamespaceDigest>>(true);

// Trust: what still has to compile -------------------------------------------------------------

function authoritative(_request: nw.Trusted<Screen>) {}

const [validated] = nw.validate(t.struct({ screen: t.u8 }), { screen: 1 });
if (validated !== undefined) authoritative(validated);

// The escape hatch is a cast: explicit, greppable, and impossible to write by accident.
const configured: Screen = { screen: 3 };
authoritative(configured as nw.Trusted<Screen>);

// A replicated channel, declared and listened to -----------------------------------------------

interface Holding {
	hp: number;
	gold: number;
}
const held = new Map<number, Holding>([[1, { hp: 10, gold: 5 }]]);

const vault = nw.namespace("vault", {
	inventory: nw.replicate({
		subject: t.u16,
		data: t.struct({ hp: t.u8, gold: t.u16 }),
		audience: nw.audience.owner,
		store: nw.store.of(held),
	}),
});
same<typeof vault.channels.inventory, nw.Channel<"replicate", nw.Nothing, nw.Mirror<number, Holding>>>(true);
same<typeof vault.server.inventory, nw.Nothing>(true);
same<typeof vault.client.inventory, nw.Mirror<number, Holding>>(true);

// The subject, then the whole value, which is undefined when the subject goes away.
vault.client.inventory.listen((subject, value) => {
	same<typeof subject, number>(true);
	same<typeof value, Readonly<Holding> | undefined>(true);
	if (value === undefined) return;
	const total: number = subject + value.hp + value.gold;
	print(total);
});

// How a namespace is written down --------------------------------------------------------------

const shots = nw.namespace("shots", {
	fired: nw.command({ data: t.struct({ x: t.u8 }), rate: 20, authorize: allow }),
});
same<typeof shots, nw.Views<typeof shots.channels>>(true);

function attach(namespace: nw.Views<typeof shots.channels>) {
	namespace.server.fired.listen((_ctx, payload) => {
		same<typeof payload, nw.Trusted<{ x: number }>>(true);
		const read: number = payload.x;
		print(read);
	});
}
attach(shots);

const byCast = shots as nw.Views<typeof shots.channels>;
const byTypeof: typeof shots = shots;
const byAnnotation: nw.Views<typeof shots.channels> = shots;
byCast.client.fired.send({ x: 1 });
byTypeof.client.fired.send({ x: 2 });
byAnnotation.client.fired.send({ x: 3 });

// A payload-agnostic policy composes onto any channel ------------------------------------------

const agnostic = nw.policy(
	() => (ctx: nw.Ctx, _request: unknown) => (ctx.character ? nw.allow() : nw.deny("no character")),
);
const ownsSlot = nw.policy(
	() => (_ctx: nw.Ctx, request: { x: number }) => (request.x < 3 ? nw.allow() : nw.deny("no slot")),
);

const composedOn = nw.namespace("composed", {
	fired: nw.command({ data: t.struct({ x: t.u8 }), rate: 20, authorize: nw.all(agnostic, ownsSlot) }),
});
composedOn.server.fired.listen((_ctx, payload) => {
	same<typeof payload, nw.Trusted<{ x: number }>>(true);
	const x: number = payload.x;
	print(x);
});

// The direction on its own: an agnostic check where a narrower one is wanted, never the reverse.
export const asNarrow: nw.Policy<{ x: number }> = agnostic;

// A handler's `ctx` is `nw.Ctx`.
function whoFor(_player: Player, _slot: number) {}
function pivotOf(ctx: nw.Ctx): CFrame | undefined {
	return ctx.character?.GetPivot();
}
shots.server.fired.listen((ctx, payload) => {
	same<typeof ctx.player, Player>(true);
	same<typeof ctx.character, Model | undefined>(true);
	same<typeof ctx.humanoid, Humanoid | undefined>(true);
	same<typeof ctx.channel, string>(true);
	same<typeof ctx.now, number>(true);
	const id: number = ctx.player.UserId;
	const name: string = ctx.player.Name;
	whoFor(ctx.player, payload.x);
	print(id, name, pivotOf(ctx));
});

// An optional payload keeps its brand ----------------------------------------------------------

const optionals = nw.namespace("optionals", {
	menu: nw.signal({ data: t.optional(t.struct({ screen: t.u8 })), rate: 10 }),
});
optionals.server.menu.listen((_ctx, payload) => {
	same<typeof payload, nw.Untrusted<Screen | undefined>>(true);
	if (payload !== undefined) {
		// And the brand survives the narrowing.
		same<typeof payload, nw.Untrusted<Screen>>(true);
		const screen: number = payload.screen;
		print(screen);
	}
});

export const verdict: nw.Verdict = nw.allow();
export const denied: nw.Verdict = nw.deny("out of range");

const diagnostics: nw.Diagnostics = nw.diagnostics();
export const refusals: number = diagnostics.total;
for (const [channel, byStage] of diagnostics.channels) {
	for (const [stage, tally] of byStage) {
		same<typeof stage, nw.Stage>(true);
		same<typeof tally, nw.Tally>(true);
		print(channel, stage, tally.count, tally.bytes);
	}
}
for (const [channel, count_] of diagnostics.paced) {
	same<typeof count_, number>(true);
	print(channel, count_);
}

// A public value gets a public type ------------------------------------------------------------

interface Kit {
	primary: number;
}

const canEquip: nw.Policy<Kit> = nw.policy(
	() => (_ctx: nw.Ctx, request: Kit) => (request.primary > 0 ? nw.allow(request) : nw.deny("nothing equipped")),
);
export const both: nw.Configured<Kit> = nw.all(canEquip, canEquip);
export const attached: nw.Configured<Kit> = canEquip({ slots: 1 });

// The two halves before `nw.policy` wraps them.
const checkEquip: nw.Check<Kit> = (_ctx, request) => nw.allow(request);
const makeEquip: nw.Factory<Kit> = () => checkEquip;
const fromFactory = nw.policy(makeEquip);
same<typeof fromFactory, nw.Policy<Kit>>(true);

const all: nw.Audience<"everyone"> = nw.audience.everyone;
const mine: nw.Audience<"subset"> = nw.audience.owner;
const close: nw.Audience<"subset"> = nw.audience.nearby(64);
same<typeof nw.audience.everyone, nw.Audience<"everyone">>(true);
same<typeof nw.audience.owner, nw.Audience<"subset">>(true);
same<ReturnType<typeof nw.audience.nearby>, nw.Audience<"subset">>(true);
export const scopes: nw.Scope[] = [all.scope, mine.scope, close.scope];

export const plainStore: nw.Store = nw.store.of(held);
export const fromAtom: nw.Store = nw.store.charm(() => held);
const typedStore = nw.store.of(held);
const typedAtom = nw.store.charm(() => held);
same<typeof typedStore, nw.Store<number, Holding>>(true);
same<typeof typedAtom, nw.Store<number, Holding>>(true);

const logRefusals: nw.Observer = rejection => {
	const at: nw.Stage = rejection.stage;
	print(at);
};
export const detach: () => void = nw.observe(logRefusals);

const quiet: nw.Rules = { budget: "off", queue: "warn" };
const roomy: nw.Limits = { queueCapacity: 1024 };
const applied: nw.Snapshot = nw.configure({ rules: quiet, limits: roomy });
export const inForce: nw.Severity = applied.rules.budget;
export const capacity: number = applied.limits.queueCapacity;

const snapshot: nw.Snapshot = nw.config.snapshot();
export const again: nw.Severity = snapshot.rules.queue;
for (const row of nw.config.describe()) {
	const described: nw.Described = row;
	const rule: string = described.rule;
	const now: nw.Severity = described.severity;
	print(rule, now);
}

same<nw.Class, "command" | "intent" | "signal" | "query" | "state" | "event" | "replicate">(true);
