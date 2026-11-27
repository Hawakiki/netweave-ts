import nw from "@rbxts/netweave";
import { schema } from "@rbxts/netweave/macros";
import { alive, atMost, even, never, ownsSlot, priced } from "shared/policies";
import { Act, Equip, Everything, Profile, Touch } from "shared/schemas";
import "shared/settings";
import { beacons, doors, flags, moods, profiles, tallies, teams, walletsAtom } from "shared/world";

/*
	tests/consumer/src/shared/net.ts with its inline schemas written as types. tests/consumer/hand.luau
	says all of this a second time, in Luau. Change all three.

	The game goes past two rules on purpose, to see the runtime refuse what it does, and the transformer
	this is built with would refuse both first (PLAN-M1 X2, N2). So each is written in a way the build
	does not read: a namespace declared by its key, and `unreliable` out of a function.
*/

const unread = (given: boolean): boolean => given;

const teamOf = (name: string) => teams.get(name) ?? [];

/* Client to server. */
export const combat = nw.namespace("combat", {
	everything: nw.command({ data: Everything, rate: 10, authorize: alive }),
	act: nw.command({ data: Act, rate: 30, burst: 60, maxBytes: 128, authorize: alive }),
	touch: nw.command({ data: Touch, rate: 10, authorize: alive }),

	equip: nw.command({ data: Equip, rate: 30, authorize: nw.all(alive, ownsSlot({ slots: 4 })) }),
	equipBare: nw.command({ data: Equip, rate: 30, authorize: ownsSlot }),
	spend: nw.command({ data: schema<nw.u16>(), rate: 30, authorize: nw.all(atMost({ limit: 8 }), even) }),
	buy: nw.command({ data: schema<nw.u8>(), rate: 30, authorize: priced }),
	refused: nw.command({ data: schema<nw.u8>(), rate: 30, authorize: never }),

	aim: nw.intent({ data: schema<{ pitch: nw.f32<-90, 90> }>(), rate: 2 }),
	lean: nw.intent({ data: schema<nw.i8<-1, 1>>(), rate: 60, unreliable: true }),

	menu: nw.signal({ data: schema<{ screen: nw.u8<0, 8> }>(), rate: 10 }),
	flood: nw.signal({ data: schema<nw.u8>(), rate: 2 }),
	broken: nw.signal({ data: schema<nw.u8>(), rate: 10 }),
	late: nw.signal({ data: schema<nw.u8>(), rate: 30 }),
	steps: nw.signal({ data: schema<nw.List<nw.u8, 0, 8>>(), rate: 10, unreliable: true }),
	maybe: nw.signal({ data: schema<{ a: nw.u8 } | undefined>(), rate: 10 }),

	price: nw.query({ args: schema<nw.u8>(), returns: schema<nw.u32>(), rate: 30, timeout: 5, authorize: priced }),
	echo: nw.query({ args: Everything, returns: Everything, rate: 10, timeout: 5, authorize: alive }),
	slow: nw.query({ args: schema<nw.u8>(), returns: schema<nw.Str<0, 64>>(), rate: 10, timeout: 1, authorize: alive }),
	breaks: nw.query({ args: schema<boolean>(), returns: schema<nw.u8<0, 9>>(), rate: 10, timeout: 5, authorize: alive }),
	distinct: nw.query({
		args: schema<nw.List<nw.u8, 0, 8>>(),
		returns: schema<Set<nw.u8>>(),
		rate: 10,
		timeout: 5,
		authorize: alive,
	}),
	nobody: nw.query({ args: schema<nw.u8>(), returns: schema<nw.u8>(), rate: 10, timeout: 5, authorize: alive }),
});

/* For the side that wants to see a declaration refused. It is here because a server script may not declare. */
export function declareAnother() {
	nw["namespace"]("another", { one: nw.signal({ data: schema<nw.u8>(), rate: 1 }) });
}

/* Server to client. */
export const world = nw.namespace("world", {
	clock: nw.state({ data: schema<{ round: nw.u8 }>(), audience: nw.audience.everyone }),
	where: nw.state({ data: schema<{ at: Vector3 }>(), audience: nw.audience.nearby(120), unreliable: true }),
	wallet: nw.state({ data: schema<nw.u32>(), audience: nw.audience.owner }),
	/* 205 bytes on the wire where settings.ts allows 64, and the server sees its send refused. */
	heavy: nw.state({ data: schema<nw.Str<0, 200>>(), audience: nw.audience.everyone, unreliable: unread(true) }),
	notice: nw.event({ data: schema<nw.Str<1, 64>>(), audience: nw.audience.everyone }),
	whisper: nw.event({ data: Act, audience: nw.audience.select(teamOf) }),
	loot: nw.event({ data: schema<Map<nw.Str<1, 8>, nw.u16>>(), audience: nw.audience.everyone }),
	guest: nw.event({ data: schema<Player | undefined>(), audience: nw.audience.everyone }),

	profiles: nw.replicate({
		subject: schema<nw.u16>(),
		data: Profile,
		audience: nw.audience.everyone,
		store: nw.store.of(profiles),
	}),
	wallets: nw.replicate({
		subject: schema<Player>(),
		data: schema<{ gold: nw.u32 }>(),
		audience: nw.audience.owner,
		store: nw.store.charm(walletsAtom),
	}),
	doors: nw.replicate({
		subject: schema<nw.Str<1, 16>>(),
		data: schema<{ open: boolean }>(),
		audience: nw.audience.select(teamOf),
		store: nw.store.replica(doors),
	}),
	flags: nw.replicate({
		subject: schema<nw.Str<1, 16>>(),
		data: schema<{ on: boolean }>(),
		audience: nw.audience.everyone,
		store: nw.store.of(flags),
	}),
	beacons: nw.replicate({
		subject: schema<nw.Str<1, 16>>(),
		data: schema<{ lit: boolean }>(),
		audience: nw.audience.everyone,
		store: { subjects: () => beacons, read: name => (beacons.includes(name) ? { lit: true } : undefined) },
	}),
	tallies: nw.replicate({
		subject: schema<"red" | "blue">(),
		data: schema<nw.u32>(),
		audience: nw.audience.everyone,
		store: nw.store.of(tallies),
	}),
	moods: nw.replicate({
		subject: schema<boolean>(),
		data: Act,
		audience: nw.audience.everyone,
		store: nw.store.of(moods),
	}),
});

/* How the two sides take turns, and what they compare. */
export const session = nw.namespace("session", {
	ready: nw.signal({ data: schema<true>(), rate: 10 }),
	asked: nw.signal({ data: schema<true>(), rate: 10 }),
	heard: nw.signal({ data: schema<true>(), rate: 10 }),
	step: nw.event({ data: schema<nw.u8>(), audience: nw.audience.everyone }),
	hash: nw.query({ args: schema<true>(), returns: schema<nw.u32>(), rate: 10, timeout: 5, authorize: alive }),
});
