import nw from "@rbxts/netweave";
import type { Equip } from "shared/schemas";

/* How often each half of a policy ran, for the assertions. */
export const ran = { stages: 0, factories: 0 };

/* Ignores the payload, so it goes on any channel. */
export const alive = nw.policy<unknown>(() => ctx => (ctx.humanoid !== undefined ? nw.allow() : nw.deny("no body")));

/* Usable bare or configured. */
export const ownsSlot = nw.policy((config: { slots?: number }) => {
	const slots = config.slots ?? 2;
	ran.factories += 1;
	return (_ctx: nw.Ctx, request: Equip) => (request.slot < slots ? nw.allow() : nw.deny(`only ${slots} slots`));
});

/* Hands a narrowed value on, first to the next policy and then to the handler. */
export const atMost = nw.policy((config: { limit?: number }) => {
	const limit = config.limit ?? 10;
	return (_ctx: nw.Ctx, amount: number) => nw.allow(math.min(amount, limit));
});

export const even = nw.policy<number>(() => (_ctx, amount) => (amount % 2 === 0 ? nw.allow() : nw.deny("odd")));

/* Has a server stage, which runs once and on the server only, however many channels the policy is on. */
export const priced = nw.policy<number>(() => {
	let prices: ReadonlyMap<number, number> | undefined;
	return $tuple(
		(_ctx: nw.Ctx, id: number) => {
			if (prices === undefined) return nw.deny("the stage did not run");
			return prices.has(id) ? nw.allow() : nw.deny(`nothing costs ${id}`);
		},
		() => {
			ran.stages += 1;
			prices = new Map([[7, 700]]);
		},
	);
});

export const never = nw.policy<unknown>(() => () => nw.deny("never"));
