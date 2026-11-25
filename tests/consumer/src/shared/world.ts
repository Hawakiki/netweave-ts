import type { Act, Profile } from "shared/schemas";

/* What the replicated channels read. Only the server ever writes here. */
export const profiles = new Map<number, Profile>();

let wallets: ReadonlyMap<Player, { gold: number }> = new Map();
export const walletsAtom = () => wallets;
export const setWallets = (held: ReadonlyMap<Player, { gold: number }>) => {
	wallets = held;
};

export const doors = new Map<string, { Data: { open: boolean } }>();

export const flags: Record<string, { on: boolean }> = {};

export const beacons = new Array<string>();

export const tallies = new Map<"red" | "blue", number>();

export const moods = new Map<boolean, Act>();

/* The players `nw.audience.select` hands back, by the subject it was asked for. */
export const teams = new Map<string, Player[]>();
