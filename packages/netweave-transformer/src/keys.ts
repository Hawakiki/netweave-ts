/*
	A map or a set written with `types.*` whose key netweave does not take, in a schema of a channel.

	The runtime refuses the key where the map is made (types/init.luau `t.map`, `t.set`, MAP_KEYS): a
	key is a number, a string, a boolean, an enum or an instance. The types of index.d.ts refuse a key
	whose payload is none of those, and they cannot refuse a literal, whose payload is a string, a
	number or a boolean like a key's. So `t.map(t.literal("drill"), t.u8)` compiles, and the module
	that holds it raises when it loads. The build says so first.

	`schema<T>()` refuses the same key where the type is written (schema.ts `key`), so what this reads
	is written by hand. The rule is sizes.ts `lower`, beside the other refusal of a map (costless.ts),
	and limits.ts `measure` keeps what it refuses for each channel. This only words it.

	Only what the build can read is judged: a schema static.ts can read, of a channel written out in a
	namespace whose name is a string.
*/
import type * as ts from "typescript";
import { pathOf, saidOf } from "./costless";
import { nodeDiagnostic } from "./diagnostics";
import type { Measured } from "./limits";
import type { Schemas } from "./static";

export function checkKeys(measured: readonly Measured[], schemas: Schemas): ts.Diagnostic[] {
	const diagnostics: ts.Diagnostic[] = [];
	for (const one of measured) {
		for (const { key, keys } of one.refused) {
			for (const { schema, path } of keys) {
				const set = schema.written?.name === "set";
				const holds = `${set ? "a set of" : "a map keyed by"} ${saidOf(schemas, schema.key)}`;
				/* A literal is the one kind the types let through, and the one that has more to say than that it is no key. */
				const literal = schema.key.kind === "literal";
				const why = !literal
					? "which is not a number, a string, a boolean, an enum or an instance, so nobody can look an entry up by it"
					: set
						? "which is one value, so the set holds one entry at most"
						: "which is one value, so the map holds one entry at most";
				const advice = !literal
					? "key by an id or a name, and put the rest in the value"
					: set
						? "write a boolean field instead, or hold t.enum of the names, a number or a string"
						: "write an optional field instead, or key by t.enum of the names, a number or a string";
				diagnostics.push(
					nodeDiagnostic(
						schemas.sourceOf(schema)?.node ?? one.channel.at,
						`${one.name}: ${pathOf(key, path)} is ${holds}, ${why}. netweave raises on this ${set ? "t.set" : "t.map"} when its module loads`,
						"map-key",
						"error",
						{ notes: [advice] },
					),
				);
			}
		}
	}
	return diagnostics;
}
