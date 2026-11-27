import nw from "@rbxts/netweave";
import type { Equip } from "shared/net";

// Players sitting this round out. The server fills this set. On a client it stays empty, and no check runs there.
export const benched = new Set<Player>();

// A policy is two functions. The outer one runs once. The one it returns is the check:
// it runs on the server for every request, and answers with nw.allow() or nw.deny(reason).
export const playing = nw.policy(() => {
	// `unknown`, because this check does not read the request. That lets the policy go on any channel.
	return (ctx: nw.Ctx, _request: unknown) => {
		return benched.has(ctx.player) ? nw.deny("benched") : nw.allow();
	};
});

// The outer function receives what the policy is called with, as in ownsSlot({ slots: 3 }).
export const ownsSlot = nw.policy((config: { slots?: number }) => {
	const slots = config.slots ?? 3;

	// This check reads `request.slot`, so the policy goes on a channel that carries an Equip.
	return (_ctx: nw.Ctx, request: Equip) => {
		if (request.slot > slots) return nw.deny(`slot ${request.slot} is past the ${slots} this player owns`);
		return nw.allow();
	};
});

// Both have to allow, from left to right. The first one that denies ends it.
export const mayEquip = nw.all(playing, ownsSlot({ slots: 3 }));
