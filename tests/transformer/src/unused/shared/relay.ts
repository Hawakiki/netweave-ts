import { handed, keyed, opened, use, viewed } from "shared/net";

/* Uses the build cannot follow. Both sides load this. */

export { again } from "shared/net";

export function relay(...things: unknown[]) {
	return things.size();
}

/* The namespace as a value, one of its views as a value, a view taken apart, and a channel by a name worked out. */
const { client } = opened;
const view = viewed.server;
const name = `${"a"}` as "a";
export const lostSight = relay(handed, view, client, keyed.client[name]);

/* A channel as a value: kept under a name of its own, and handed on. */
const bound = use.client.bound;
export const send = (value: number) => bound.send(value);
export const channels = relay(use.client.passed);
