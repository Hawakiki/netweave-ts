/*
	The assertions of the consumer game, as lines the runner counts (tools/place.luau):

	    CHECK ok <name>
	    CHECK FAILED <name>: <why>

	A name is `<group>: <what>`, and it is unique on its side. The runner fails on a name that repeats
	and on a number of assertions that is not the one in tests/consumer/expected.json, so an assertion
	that silently stops running is as loud as one that fails.
*/

export function check(name: string, holds: boolean, why = "it does not hold") {
	print(holds ? `CHECK ok ${name}` : `CHECK FAILED ${name}: ${why}`);
}

/* A rotation crosses as an axis and an angle, so it comes back rounded. */
function sameFrame(got: CFrame, want: CFrame): boolean {
	const [gotAxis, gotAngle] = got.ToAxisAngle();
	const [wantAxis, wantAngle] = want.ToAxisAngle();
	const turned = gotAxis.mul(gotAngle).sub(wantAxis.mul(wantAngle));
	return got.Position === want.Position && turned.Magnitude < 1e-3;
}

function isTable(value: unknown): value is Map<unknown, unknown> {
	return typeIs(value, "table");
}

/*
	Compared as the Luau values they are, both ways. `want` is written as a TypeScript literal of the
	declared type, so what this proves is that the value netweave handed over has the representation
	roblox-ts gives that type: a Map keyed by its keys, a Set of `true`, an array from 1, a field that
	is absent rather than present and nil.
*/
function same(got: unknown, want: unknown): boolean {
	if (isTable(got) && isTable(want)) {
		for (const [key, value] of pairs(want)) {
			if (!same(got.get(key), value)) return false;
		}
		for (const [key] of pairs(got)) {
			if (want.get(key) === undefined) return false;
		}
		return true;
	}
	if (typeIs(got, "buffer") && typeIs(want, "buffer")) return buffer.tostring(got) === buffer.tostring(want);
	if (typeIs(got, "CFrame") && typeIs(want, "CFrame")) return sameFrame(got, want);
	return got === want;
}

function show(value: unknown): string {
	if (typeIs(value, "buffer")) return `buffer(${buffer.tostring(value)})`;
	if (typeIs(value, "string")) return `"${value}"`;
	if (!isTable(value)) return `${typeOf(value)} ${tostring(value)}`;
	const parts = new Array<string>();
	for (const [key, inner] of pairs(value)) parts.push(`${tostring(key)}=${show(inner)}`);
	parts.sort();
	return `{${parts.join(", ")}}`;
}

export function equal<T>(name: string, got: T, want: T) {
	check(name, same(got, want), `got ${show(got)}, want ${show(want)}`);
}

/* For what a lossy encoding rounds. */
export function near(name: string, got: number, want: number, within: number) {
	check(name, math.abs(got - want) <= within, `got ${got}, want ${want} within ${within}`);
}

export function raises(name: string, fragment: string, body: () => void) {
	const [ok, failure] = pcall(body);
	const text = tostring(failure);
	check(name, !ok && text.find(fragment, 1, true)[0] !== undefined, ok ? "it did not raise" : `it raised ${text}`);
}

export function frozen(name: string, value: unknown) {
	check(name, typeIs(value, "table") && table.isfrozen(value), `${typeOf(value)} is not a frozen table`);
}

/* The keys a table is expected to have, no more and no fewer. Whatever it holds under them. */
export function keys(name: string, value: object, expected: ReadonlyArray<string>) {
	const wrong = new Array<string>();
	const found = value as ReadonlyMap<string, unknown>;
	for (const key of expected) {
		if (found.get(key) === undefined) wrong.push(`-${key}`);
	}
	for (const [key] of pairs(found)) {
		if (!expected.includes(key)) wrong.push(`+${key}`);
	}
	wrong.sort();
	check(name, wrong.isEmpty(), wrong.join(" "));
}

/* Waits until something is true, and says whether it came true in time. */
export function waitFor(holds: () => boolean, seconds = 10): boolean {
	const deadline = os.clock() + seconds;
	while (!holds()) {
		if (os.clock() > deadline) return false;
		task.wait();
	}
	return true;
}
