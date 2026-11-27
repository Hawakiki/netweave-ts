// A server module: the gold each player holds, by the player's id. Clients never load it.
const gold = new Map<number, number>();

export interface Wallet {
	goldOf: (userId: number) => number;
	transfer: (from: number, to: number, amount: number) => void;
}

export const wallet: Wallet = {
	goldOf: userId => gold.get(userId) ?? 1000,

	transfer: (from, to, amount) => {
		gold.set(from, wallet.goldOf(from) - amount);
		gold.set(to, wallet.goldOf(to) + amount);
	},
};
