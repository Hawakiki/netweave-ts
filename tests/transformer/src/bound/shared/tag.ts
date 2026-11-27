/* A decorator of the game's own, which the build has to leave where it is. */
export const tagged = new Array<string>();

export function tag(name: string) {
	return (_target: unknown, key: string) => {
		tagged.push(`${name} ${key}`);
	};
}
