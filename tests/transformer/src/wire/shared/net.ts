import nw, { types as t } from "@rbxts/netweave";
import { schema } from "@rbxts/netweave/macros";
import { loaded } from "shared/log";

/*
	A game that is played (tools/check-transformer.mjs wire-play), for what only a played game shows:
	that the settings were in force when this module declared (N1), that a packet as large as the build
	allows is one the runtime sends (N2), and what the runtime says each schema below can take, which the
	build has to have worked out to the byte (`sizes`).
*/

loaded.push("net");

/* What netweave held packets at when this module declared: settings.ts says 7, and netweave starts at 256. */
export const capacityAtDeclare = nw.config.snapshot().limits.queueCapacity;

const anyone = nw.policy<unknown>(() => () => nw.allow());
const everyone = nw.audience.everyone;
const tracked = new Map<number, { hp: number; name: string }>();

export const wire = nw.namespace("wire", {
	hash: nw.query({ args: t.boolean, returns: t.u32, rate: 5, timeout: 10, authorize: anyone }),
	report: nw.command({ data: t.struct({ passed: t.u8, failed: t.array(t.string(0, 160), 0, 8) }), rate: 5, authorize: anyone }),

	/* Each exactly the 200 bytes settings.ts allows: a version byte, an id, a length of two bytes and 196 of payload. */
	edge: nw.intent({ data: t.buffer(0, 195), rate: 60, unreliable: true }),
	brim: nw.state({ data: schema<{ on: boolean; body: nw.Str<0, 194> }>(), audience: everyone, unreliable: true }),
});

/*
	One channel per shape a layout takes, written with types.* and as types. Held in no name, because
	nothing uses them and the build would say so of each (N3).
*/
nw.namespace("shapes", {
	flagged: nw.event({ data: t.array(t.struct({ on: t.boolean, kind: t.enum({ a: true, b: true, c: true }) }), 0, 10), audience: everyone }),
	unrolled: nw.event({ data: t.array(t.boolean, 8), audience: everyone }),
	holes: nw.event({ data: t.array(t.optional(t.u8), 4), audience: everyone }),
	byKind: nw.event({ data: t.map(t.enum({ a: true, b: true, c: true }), t.struct({ on: t.boolean, n: t.u16 })), audience: everyone }),
	members: nw.event({ data: t.set(t.u16), audience: everyone }),
	either: nw.event({ data: t.union({ small: t.u8, big: t.string(0, 40), none: t.literal(true) }), audience: everyone }),
	same: nw.event({ data: t.union({ a: t.u16, b: t.i16 }), audience: everyone }),
	maybe: nw.event({ data: t.optional(t.struct({ a: t.u8, b: t.boolean })), audience: everyone }),
	pose: nw.event({ data: t.cframe(t.i16(-2048, 2048)), audience: everyone }),
	bare: nw.event({ data: t.struct({ at: t.cframe, flat: t.vector2, tint: t.color3 }), audience: everyone }),
	aim: nw.event({ data: t.struct({ dir: t.unitVector3(t.quantized(-1, 1, 0.007874015748031496)), up: t.unitVector3 }), audience: everyone }),
	wide: nw.event({
		data: t.struct({ id: t.u53, stamp: t.u53(0, 4294967295), off: t.i53(-1000, 1000), big: t.f64, yaw: t.quantized(-180, 180, 0.25) }),
		audience: everyone,
	}),
	exact: nw.event({ data: t.struct({ code: t.string(4, 4), blob: t.buffer(0, 16), version: t.literal("v1") }), audience: everyone }),
	things: nw.event({ data: t.struct({ who: t.player, what: t.instance("Part"), all: t.array(t.instance, 0, 3) }), audience: everyone }),
	nested: nw.event({ data: t.array(t.array(t.boolean, 0, 4), 0, 3), audience: everyone }),
	fallback: nw.event({ data: t.struct({ speed: t.optional(t.u8, 16), mode: t.optional(t.enum({ a: true, b: true }), "a") }), audience: everyone }),
	asked: nw.query({ args: t.array(t.u8, 0, 8), returns: t.map(t.string(1, 8), t.u16), rate: 1, timeout: 1, authorize: anyone }),
	/* A map and a set that say how many entries they hold: a range, an exact count, and a most the key cannot reach. */
	fewTags: nw.event({ data: t.map(t.string(1, 8), t.u16, 0, 20), audience: everyone }),
	pairOf: nw.event({ data: t.map(t.u16, t.struct({ on: t.boolean, n: t.u8 }), 2), audience: everyone }),
	someIds: nw.event({ data: t.set(t.u32, 1, 300), audience: everyone }),
	bothFlags: nw.event({ data: t.map(t.boolean, t.u8, 0, 9), audience: everyone }),
	slots: nw.event({ data: t.struct({ bySlot: t.map(t.u8(1, 4), t.string(0, 6), 4), seq: t.u8 }), audience: everyone }),
	/* Keys the runtime does not count the values of: a quantized number and a string of no bytes. */
	steps: nw.event({ data: t.map(t.quantized(0, 1, 0.5), t.u8, 0, 5), audience: everyone }),
	blankKeys: nw.event({ data: t.map(t.string(0, 0), t.u8, 0, 3), audience: everyone }),
	/* A list of exact length zero is nothing, whatever it would hold, and so is a map that can only be empty. */
	noFlags: nw.event({ data: t.struct({ flags: t.array(t.optional(t.u8), 0), seq: t.u8 }), audience: everyone }),
	emptyMap: nw.event({ data: t.struct({ none: t.map(t.u8, t.boolean, 0), seq: t.u8 }), audience: everyone }),
	mirrored: nw.replicate({
		subject: t.u16,
		data: t.struct({ hp: t.u8(0, 100), name: t.string(0, 16) }),
		audience: everyone,
		store: nw.store.of(tracked),
	}),

	typedEquip: nw.event({ data: schema<{ slot: nw.u8<0, 9>; mode: "primary" | "secondary" }>(), audience: everyone }),
	typedList: nw.event({ data: schema<nw.List<{ on: boolean; n?: nw.u16 }, 0, 6>>(), audience: everyone }),
	typedMap: nw.event({ data: schema<Map<nw.u8<0, 3>, nw.Str<0, 4>>>(), audience: everyone }),
	typedUnion: nw.event({
		data: schema<{ tag: "move"; value: { x: nw.i16; y: nw.i16 } } | { tag: "wait"; value: nw.u8 }>(),
		audience: everyone,
	}),
	typedPose: nw.event({
		data: schema<{ at: nw.Vector3<nw.i16<-1024, 1024>>; look: nw.UnitVector3; frame: nw.CFrame<nw.f32> }>(),
		audience: everyone,
	}),
	typedDefault: nw.event({ data: schema<{ n: nw.Default<nw.u8, 5>; who?: Player }>(), audience: everyone }),
	typedFixed: nw.event({ data: schema<nw.List<boolean | undefined, 3>>(), audience: everyone }),
});
