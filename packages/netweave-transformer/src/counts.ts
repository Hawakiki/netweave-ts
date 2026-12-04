/*
	A map or a set written with `types.*` that is declared to hold more entries than its key has values,
	in a schema of a channel.

	`t.map(key, value, min, max)` and `t.set(element, min, max)` say how many entries a table holds. A map
	holds one entry for each key, so a key of two values is a map of two entries at most, and the
	runtime counts those values for a boolean, an enum and a whole number (Ir.luau keySpace). A least
	count past them is a map no table fits: the runtime raises where a channel is made of it (Ir.luau
	lowerMap), and the module that declares the channel does not load. The build says so first.

	A map written as a type has no count, so what this reads is written by hand. The rule is sizes.ts
	`lower`, beside the other two refusals of a map (costless.ts, keys.ts), and limits.ts `measure`
	keeps what it refuses for each channel. This only words it.

	Only what the build can read is judged: a schema static.ts can read, of a channel written out in a
	namespace whose name is a string.
*/
import type * as ts from "typescript";
import { pathOf, saidOf } from "./costless";
import { nodeDiagnostic } from "./diagnostics";
import { counted, type Measured } from "./limits";
import type { Schemas } from "./static";

export function checkCounts(measured: readonly Measured[], schemas: Schemas): ts.Diagnostic[] {
	const diagnostics: ts.Diagnostic[] = [];
	for (const one of measured) {
		for (const { key, counts } of one.refused) {
			for (const { schema, path, least, space } of counts) {
				const set = schema.written?.name === "set";
				const fewer = counted(space, "entry", "entries");
				const holds = `${set ? "a set of" : "a map keyed by"} ${saidOf(schemas, schema.key)}`;
				diagnostics.push(
					nodeDiagnostic(
						schemas.sourceOf(schema)?.node ?? one.channel.at,
						`${one.name}: ${pathOf(key, path)} is ${holds}, which has ${counted(space, "value", "values")}, and is declared with at least ${counted(least, "entry", "entries")}, so no table fits it. netweave raises on this declaration when its module loads`,
						"map-count",
						"error",
						{ notes: [set ? `declare ${fewer} or fewer, or hold a type with more values` : `declare ${fewer} or fewer, or key by a type with more values`] },
					),
				);
			}
		}
	}
	return diagnostics;
}
