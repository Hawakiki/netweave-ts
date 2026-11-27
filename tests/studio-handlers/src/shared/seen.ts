/* What the client scripts saw, in the one module they all require. */
export const seen = {
	scripts: new Set<string>(),
	refusals: new Array<string>(),
	/* The first value of each player's score, and the latest. */
	first: new Map<Player, number>(),
	scores: new Map<Player, number>(),
};
