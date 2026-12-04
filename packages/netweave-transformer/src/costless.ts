/*
	A channel netweave raises on when its module loads, because a list or a map in one of its schemas
	holds entries that cost nothing.

	The runtime refuses such a schema where a channel is made of it (Ir.luau lowerArray, lowerMap): the
	entries can take no bytes, no flags and no instances, so the count is all there is on the wire, and a
	peer could claim the most the count can say with nothing behind it. No rule on the receiving side
	can tell that from an honest packet. What costs nothing includes a list, a map or a set that can
	only be empty. A map or a set is refused with an exact count too, where nothing at all is on the
	wire. The game then stops at the declaration every time it runs, so the build says so first.

	The rule itself is sizes.ts `lower`, which measures every schema the way Ir.luau does, and
	limits.ts `measure` keeps what it refuses for each channel. This only words it: the channel, the
	way to the part from the payload, what the part holds as its author wrote it, and what to write
	instead. It points at the type or the `types.*` call that says the list or the map.

	Only what the build can read is judged, as with a channel's size: a schema static.ts can read, of a
	channel written out in a namespace whose name is a string.
*/
import type * as ts from "typescript";
import { nodeDiagnostic } from "./diagnostics";
import { counted, join, nameOf, ranged, type Measured } from "./limits";
import type { Costless, Schema, Step } from "./sizes";
import type { Schemas } from "./static";

/*
	How a part is named: by its fields from the payload down, as a channel's size names them
	(limits.ts), with `[]` after a list for each of its elements and `{}` after a map for each of its
	values. The payload itself is `data`, and a part of another schema of the channel starts with the
	key of that schema: `returns.kinds`.
*/
export function pathOf(key: string, steps: readonly Step[]): string {
	let path = key === "data" ? "" : key;
	for (const step of steps) {
		if (typeof step === "object") path = join(path, step.name);
		else path = `${path === "" ? "data" : path}${step === "element" ? "[]" : "{}"}`;
	}
	return path === "" ? "data" : path;
}

/* What a part holds, as its author wrote it, and after a name what the name stands for: `MachineKind ("drill")`. */
export function saidOf(schemas: Schemas, schema: Schema): string {
	const source = schemas.sourceOf(schema);
	if (source === undefined) return nameOf(schema);
	return source.is === undefined ? source.said : `${source.said} (${source.is})`;
}

export function checkCostless(measured: readonly Measured[], schemas: Schemas): ts.Diagnostic[] {
	const said = (schema: Schema): string => saidOf(schemas, schema);
	const holds = (part: Costless): string => {
		const schema = part.schema;
		if (schema.kind === "array") return `a list of ${said(schema.element)}, which costs nothing`;
		if (schema.written?.name === "set") return `a set of ${said(schema.key)}, which costs nothing`;
		return `a map of ${said(schema.key)} to ${said(schema.value)}, which together cost nothing`;
	};
	const advice = (part: Costless): string => {
		const schema = part.schema;
		const typed = schema.written?.typed === true;
		if (schema.kind === "array") {
			return `send the count itself, as ${typed ? "nw.u16" : "t.u16"}, or give the element something that tells one entry from another; a list of exact length, ${ranged(schema, 4, 4)}, is allowed`;
		}
		const set = schema.written?.name === "set";
		return `such a ${set ? "set" : "map"} has one entry at most; give the ${set ? "element" : "key"} something that tells one entry from another`;
	};

	/* What follows from it: a count a peer could claim with nothing behind it, or, where the count is exact and not sent, a value that says nothing. */
	const so = (part: Costless): string => {
		if (part.prefix > 0) return `${counted(part.prefix, "byte", "bytes")} from a peer could claim ${part.most} entries`;
		return `a ${part.schema.written?.name === "set" ? "set" : "map"} of exactly ${counted(part.most, "entry", "entries")} says nothing`;
	};

	const diagnostics: ts.Diagnostic[] = [];
	for (const one of measured) {
		for (const { key, parts } of one.refused) {
			for (const part of parts) {
				diagnostics.push(
					nodeDiagnostic(
						schemas.sourceOf(part.schema)?.node ?? one.channel.at,
						`${one.name}: ${pathOf(key, part.path)} is ${holds(part)} on the wire, so ${so(part)}. netweave raises on this declaration when its module loads`,
						"costless-element",
						"error",
						{ notes: [advice(part)] },
					),
				);
			}
		}
	}
	return diagnostics;
}
