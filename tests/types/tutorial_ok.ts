/*
	Every declaration and every call the original's docs/tutorial shows, after its
	tests/tutorial_ok.luau. The step each block comes from is named above it.

	Written in TypeScript's spelling: tables keyed by number or player are Maps, indices count from 0, a
	policy with a stage returns `$tuple(check, stage)`.

	Not carried over, with the reason: the cast in `wire(combat as Views<...>)`. Passing the namespace
	bare makes earlier handlers' payloads `unknown` in Luau; here it does not, and both are written. The
	annotated return of a `select` chooser and the hand-written request types exist for the same kind of
	reason, and are kept because they are also good TypeScript.
*/
import nw, { types as t } from "@rbxts/netweave";
import { carries, same } from "./equal_ok";

const refusals: string[] = [];
const held = new Map<number, { readonly hp: number; readonly gold: number }>();

// Step 2: a placeholder policy, and the first two channels -------------------------------------

const Equip = t.struct({ slot: t.u8(0, 9) });
const allow = nw.policy(() => () => nw.allow());

// The vocabulary block, each spelling as the step shows it.
carries<number>()(t.u8, true);
carries<number>()(t.u16, true);
carries<number>()(t.u32, true);
carries<number>()(t.i8, true);
carries<number>()(t.i16, true);
carries<number>()(t.i32, true);
carries<number>()(t.f32, true);
carries<number>()(t.f64, true);
carries<number>()(t.u16(0, 1000), true);
carries<boolean>()(t.boolean, true);
carries<string>()(t.string(0, 32), true);
carries<"primary" | "secondary">()(t.enum({ primary: true, secondary: true }), true);
carries<number | undefined>()(t.optional(t.u16), true);
carries<number[]>()(t.array(t.u8, 0, 8), true);
carries<Map<string, number>>()(t.map(t.string(1, 16), t.u8), true);
carries<Vector3>()(t.vector3, true);
carries<Vector3>()(t.vector3(t.i16(-2048, 2048)), true);
carries<Vector3>()(t.unitVector3, true);
carries<CFrame>()(t.cframe, true);
carries<Color3>()(t.color3, true);
carries<BasePart>()(t.instance("BasePart"), true);
carries<Player>()(t.player, true);

// Step 3: two real policies --------------------------------------------------------------------

type Equip = t.PayloadOf<typeof Equip>;
same<Equip, { slot: number }>(true);

const Offer = t.struct({ to: t.player, gold: t.u32(0, 1_000_000) });
interface Offer {
	to: Player;
	gold: number;
}

interface Wallet {
	goldOf: (player: Player) => number;
}
const WalletModule: Wallet = { goldOf: () => 0 };

// The older spelling's seam: an empty table the shared file exports, denying when empty.
const server: { wallet?: Wallet } = {};

const Decision = t.struct({ tradeId: t.u16, accept: t.boolean });
interface Decision {
	tradeId: number;
	accept: boolean;
}

interface Pending {
	from: number;
	to: number;
	gold: number;
	state: "offered" | "accepted" | "declined";
}
const pending = new Map<number, Pending>();
const parties: Player[] = [];

const SPAWN = new Vector3(0, 0, 0);
function nearSpawn(ctx: nw.Ctx): boolean {
	const character = ctx.character;
	return character !== undefined && character.GetPivot().Position.sub(SPAWN).Magnitude < 50;
}

const policy = {
	canAfford: nw.policy(() => {
		let wallet: Wallet | undefined;
		return $tuple(
			(ctx: nw.Ctx, offer: Offer) => {
				const balance = wallet!.goldOf(ctx.player);
				return balance < offer.gold ? nw.deny(`offers ${offer.gold} gold, holds ${balance}`) : nw.allow();
			},
			() => {
				wallet = WalletModule;
			},
		);
	}),

	canAffordBySeam: nw.policy(() => (ctx: nw.Ctx, offer: Offer) => {
		const wallet = server.wallet;
		if (!wallet) return nw.deny("wallet not attached");
		const balance = wallet.goldOf(ctx.player);
		return balance < offer.gold ? nw.deny(`offers ${offer.gold} gold, holds ${balance}`) : nw.allow();
	}),

	party: nw.policy(() => (ctx: nw.Ctx, decision: Decision) => {
		const offer = pending.get(decision.tradeId);
		if (!offer || offer.to !== ctx.player.UserId || offer.state !== "offered") {
			return nw.deny("not this player's open offer");
		}
		return nw.allow();
	}),

	// Reads no field of the request, so it goes on any channel.
	alive: nw.policy(
		() => (ctx: nw.Ctx, _request: unknown) => (ctx.humanoid !== undefined ? nw.allow() : nw.deny("dead")),
	),

	ownsSlot: nw.policy((config: { slots?: number }) => {
		const slots = config.slots ?? 3;
		return (_ctx: nw.Ctx, request: Equip) => {
			if (request.slot > slots) return nw.deny(`slot ${request.slot} is past the ${slots} this player owns`);
			return nw.allow(request);
		};
	}),

	// What a check can see.
	seen: nw.policy(() => (ctx: nw.Ctx, _request: Equip) => {
		const player: Player = ctx.player;
		const channel: string = ctx.channel;
		const now: number = ctx.now;
		print(player, channel, now, ctx.character, ctx.humanoid);
		return nw.allow();
	}),

	nearSpawn: nw.policy(
		() => (ctx: nw.Ctx, _request: Equip) => (nearSpawn(ctx) ? nw.allow() : nw.deny("too far from spawn")),
	),
};
server.wallet = WalletModule;

same<typeof policy.canAfford, nw.Policy<Offer>>(true);
same<typeof policy.canAffordBySeam, nw.Policy<Offer>>(true);
same<typeof policy.party, nw.Policy<Decision>>(true);
same<typeof policy.alive, nw.Policy<unknown>>(true);
same<typeof policy.ownsSlot, nw.Policy<Equip>>(true);

// A value you already hold, checked without a wire.
const [trusted, reason] = nw.validate(Equip, { slot: 2 });
same<typeof trusted, nw.Trusted<Equip> | undefined>(true);
print(reason);

function authoritative(_chosen: nw.Trusted<Equip>) {}
if (trusted !== undefined) authoritative(trusted);

// Steps 2, 4 and 7: the namespace, with every class the tutorial declares ----------------------

const combat = nw.namespace("combat", {
	equip: nw.command({ data: Equip, rate: 5, authorize: nw.all(policy.alive, policy.ownsSlot({ slots: 3 })) }),
	loadout: nw.event({ data: t.struct({ primary: t.u16 }), audience: nw.audience.owner }),
	aim: nw.intent({ data: t.struct({ pitch: t.f32(-90, 90), yaw: t.f32(-180, 180) }), rate: 60 }),
	openedMenu: nw.signal({ data: t.struct({ screen: t.u8(0, 8) }), rate: 2 }),
	getLoadout: nw.query({
		args: t.u8(0, 2),
		returns: t.struct({ primary: t.u16, secondary: t.u16 }),
		rate: 2,
		timeout: 5,
		authorize: policy.alive,
	}),
	playerState: nw.state({
		data: t.struct({ entityId: t.u16, grounded: t.boolean }),
		audience: nw.audience.nearby(120),
		unreliable: true,
	}),
	roundOver: nw.event({ data: t.struct({ winner: t.u16 }), audience: nw.audience.everyone }),
	placeholder: nw.command({ data: Equip, rate: 5, authorize: allow }),
	offer: nw.command({ data: Offer, rate: 1, authorize: nw.all(policy.alive, policy.canAfford) }),
	decide: nw.command({ data: Decision, rate: 2, authorize: nw.all(policy.alive, policy.party) }),
	resolved: nw.event({
		data: t.struct({ tradeId: t.u16, accepted: t.boolean }),
		audience: nw.audience.select((subject: number): Player[] => (pending.has(subject) ? parties : [])),
	}),
});

combat.server.resolved.publish(1, { tradeId: 1, accepted: true });

// Step 3's prototyping pattern: a game's own name to grep for.
function todo(_schema: unknown) {
	return nw.policy(() => () => nw.allow());
}
const prototype = nw.namespace("prototype", {
	equip: nw.command({ data: Equip, rate: 5, authorize: todo(Equip) }),
});
prototype.server.equip.listen((_ctx, chosen) => {
	same<typeof chosen, nw.Trusted<Equip>>(true);
	const slot: number = chosen.slot;
	print(slot);
});

// Step 4, server.
combat.server.equip.listen((ctx, chosen) => {
	same<typeof chosen, nw.Trusted<Equip>>(true);
	combat.server.loadout.publish(ctx.player, { primary: 100 + chosen.slot });
});

// Step 4, client.
combat.client.loadout.listen(loadout => {
	same<typeof loadout, { primary: number }>(true);
	const primary: number = loadout.primary;
	print(primary);
});
combat.client.equip.send({ slot: 1 });
combat.client.equip.send({ slot: 7 });

// Step 7.
combat.server.aim.listen((_ctx, look) => {
	same<typeof look, { pitch: number; yaw: number }>(true);
	const pitch: number = look.pitch;
	print(pitch);
});
combat.server.openedMenu.listen((_ctx, opened) => {
	same<typeof opened, nw.Untrusted<{ screen: number }>>(true);
	print(opened);
});

interface Loadout {
	primary: number;
	secondary: number;
}
const loadouts = new Map<Player, Loadout[]>();
combat.server.getLoadout.handle((ctx, slot) => {
	same<typeof slot, nw.Trusted<number>>(true);
	return loadouts.get(ctx.player)![slot];
});

const [loadout, failure] = combat.client.getLoadout.invoke(0);
same<typeof loadout, Loadout | undefined>(true);
if (loadout !== undefined) {
	const primary: number = loadout.primary;
	print(primary);
} else {
	same<typeof failure, string>(true);
	print(failure);
}

combat.server.playerState.publish(undefined, { entityId: 1, grounded: true });
combat.server.roundOver.publish(undefined, { winner: 2 });
combat.server.roundOver.broadcast({ winner: 2 });
combat.client.aim.send({ pitch: 0, yaw: 0 });
combat.client.openedMenu.send({ screen: 1 });

// Step 5: refusals -----------------------------------------------------------------------------

const stop = nw.observe(rejection => {
	same<typeof rejection, nw.Rejection>(true);
	if (rejection.stage === "authorize") {
		refusals.push(`${rejection.channel} at ${rejection.stage}: ${rejection.reason}`);
	}
	const player: Player | undefined = rejection.player;
	const bytes: number = rejection.bytes;
	print(player, bytes);
});
stop();

const seen = nw.diagnostics();
same<typeof seen, nw.Diagnostics>(true);
export const total: number = seen.total;
export const since: number = seen.since;
const refusedCount = seen.channels.get("combat.equip")?.get("authorize")?.count;
same<typeof refusedCount, number | undefined>(true);

nw.configure({ rules: { authorize: "warn", budget: "off" }, limits: { queueCapacity: 512 } });

export const hash: number = nw.protocol().hash;
export const signature: string = nw.signature();
export const milestone: string = nw.milestone;

// Step 6: a replicated store -------------------------------------------------------------------

const world = new Map<number, { hp: number; gold: number }>();
const vault = nw.namespace("vault", {
	inventory: nw.replicate({
		subject: t.u16,
		data: t.struct({ hp: t.u8, gold: t.u16 }),
		audience: nw.audience.everyone,
		store: nw.store.of(world),
	}),
});

world.set(1, { hp: 10, gold: 500 });
world.get(1)!.gold = 480;

vault.client.inventory.listen((subject, value) => {
	same<typeof subject, number>(true);
	same<typeof value, { readonly hp: number; readonly gold: number } | undefined>(true);
	if (value === undefined) held.delete(subject);
	else held.set(subject, value);
});

// Step 7: unreliable on an intent, and a select audience ---------------------------------------

function teammatesOf(_player: Player): Player[] {
	return [];
}

const squad = nw.namespace("squad", {
	move: nw.intent({ data: t.struct({ x: t.f32, z: t.f32 }), rate: 60, unreliable: true }),
	teamChat: nw.event({
		data: t.string(1, 200),
		audience: nw.audience.select((subject: Player) => teammatesOf(subject)),
	}),
});
squad.client.move.send({ x: 0, z: 0 });
squad.server.teamChat.publish(undefined, "go");
squad.client.teamChat.listen(line => same<typeof line, string>(true));

// Step 5: the rest of the settings table -------------------------------------------------------

nw.configure({ rules: { rateUnbounded: "off" } });
nw.configure({ contextGuard: false });

const snapshot = nw.config.snapshot();
export const queue: string = snapshot.rules.queue;
export const capacity: number = snapshot.limits.queueCapacity;
export const guarded: boolean | undefined = snapshot.contextGuard;
for (const described of nw.config.describe()) print(described.rule);

// Step 8: every spelling in the vocabulary, and a union that narrows ---------------------------

carries<number>()(t.u53, true);
carries<number>()(t.i53, true);
carries<number>()(t.u16(1000, 1255), true);
carries<number>()(t.quantized(-1, 1, 2 / 254), true);
carries<number>()(t.quantized(-180, 180, 0.25), true);
carries<"primary" | "secondary" | "melee">()(t.enum({ primary: true, secondary: true, melee: true }), true);
carries<number>()(t.optional(t.u8, 16), true);
carries<"v3">()(t.literal("v3"), true);
carries<Set<string>>()(t.set(t.string(1, 16)), true);
carries<string>()(t.string(1, 20, { utf8: true, charset: "%w_" }), true);
carries<string>()(t.string(1, 20, { pattern: "%a+%d?" }), true);
carries<number[]>()(t.array(t.u8, 100), true);
carries<buffer>()(t.buffer(0, 900), true);
carries<Vector2>()(t.vector2(t.i16(-1024, 1024)), true);
carries<Vector3>()(t.unitVector3(t.quantized(-1, 1, 2 / 254)), true);
const where: t.InstanceOptions = { descendantOf: game.Workspace };
carries<BasePart>()(t.instance("BasePart", where), true);

const Action = t.union({ move: t.struct({ x: t.u8, y: t.u8 }), wait: t.u8 });
type Action = t.PayloadOf<typeof Action>;
export const actionSchema: t.Type<Action> = Action;

function cost(action: Action): number {
	if (action.tag === "move") return action.value.x + action.value.y;
	return action.value;
}
export const waited: number = cost({ tag: "wait", value: 3 });

// Step 9: the types, named ---------------------------------------------------------------------

function equipFor(_player: Player, _chosen: nw.Trusted<Equip>) {}

combat.server.equip.listen((ctx, chosen) => equipFor(ctx.player, chosen));
combat.server.openedMenu.listen((_ctx, opened) => {
	const screen: number = opened.screen;
	print(screen);
});

const authored = { slot: 1 } as nw.Trusted<Equip>;
equipFor(game.GetService("Players").LocalPlayer, authored);

const Shot = t.struct({ origin: t.vector3, seq: t.u16 });
type Shot = t.PayloadOf<typeof Shot>;
export const shotSchema: t.Type<Shot> = Shot;
export const shot: Shot = { origin: Vector3.zero, seq: 1 };

function wire(namespace: nw.Views<typeof combat.channels>) {
	namespace.server.equip.listen((_ctx, chosen) => same<typeof chosen, nw.Trusted<Equip>>(true));
}
wire(combat);
wire(combat as nw.Views<typeof combat.channels>);

function onRejection(rejection: nw.Rejection) {
	const stage: nw.Stage = rejection.stage;
	print(stage);
}
nw.observe(onRejection);

const level: nw.Severity = "warn";
const settings: nw.Settings = { rules: { budget: level } };
nw.configure(settings);

function verdictOf(ok: boolean): nw.Verdict {
	return ok ? nw.allow() : nw.deny("no");
}
export const verdict: nw.Verdict = verdictOf(true);
export const diagnostics: nw.Diagnostics = nw.diagnostics();
export const schema: t.Type<number> = t.u8;
export const ranged: t.Ranged<number> = t.u16;
export const text: t.Text = t.string;
export const componented: t.Componented<Vector3> = t.vector3;
export const classed: t.Classed = t.instance;
