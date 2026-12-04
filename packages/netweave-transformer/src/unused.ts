/*
	Channels that are declared and that the program then does not use from both ends (PLAN-M1 N3).

	Looking at one file cannot tell: a channel is declared in one module, sent from a second and
	listened to in a third, on another side. Looking at all of them can, and a build does.

	  N3a  nothing uses it
	  N3b  it is sent, and nothing listens: `send`, `publish`, `broadcast` or `invoke` with no `listen`
	       or `handle`. A `replicate` channel is sent by its store, so it is this without a `listen`.
	  N3c  it is listened to only where it never arrives: every `listen` or `handle` is on the view of
	       a side its code does not run on, such as `net.client.pong.listen` under ServerScriptService
	  N3d  it is listened to, and nothing sends it

	A use is `net.server.<key>.<method>(...)` or `net.client.<key>.<method>(...)` on the `const` that
	holds a namespace, however it is imported, or that view under `@listen` or `@handle`, which is the
	`listen` or `handle` the decorator stands for (PLAN-M2). Whatever else is done with the namespace, a view or a
	channel cannot be followed: passed on, stored, destructured, re-exported, indexed by a computed key.
	Then every channel it could reach counts as used in every way, so that nothing is reported that
	the program may in fact use.
*/
import type * as ts from "typescript";
import { nodeDiagnostic, type Severity } from "./diagnostics";
import type { Places } from "./places";
import { closureOf, type Channel, type Declared, type Model, type Reader, type Side } from "./program";

const SENDS = new Set(["send", "publish", "broadcast", "invoke"]);
const RECEIVES = new Set(["listen", "handle"]);

interface Use {
	/* The view it is written on. */
	readonly view: Side;
	readonly sends: boolean;
	/* The sides its code can run on. */
	readonly runs: ReadonlySet<Side>;
}

/*
	`decorated` is the views `@listen` and `@handle` are given (PLAN-M2): each is a `listen` or a `handle` where it is written.
	`setting` gives the line that says which setting these come from, for the first diagnostic of the build
	that the setting decides (index.ts).
*/
export function checkUnused(
	reader: Reader,
	model: Model,
	places: Places,
	severity: Severity,
	decorated: ReadonlySet<ts.Node> = new Set(),
	setting: () => readonly string[] = () => [],
): ts.Diagnostic[] {
	const ts = reader.ts;

	/* The declarations whose every channel and every use can be found: held in a `const`, with a literal table. */
	const tracked = new Map<ts.Symbol, Declared>();
	for (const one of model.declared) {
		if (one.symbol !== undefined && one.complete && one.name !== undefined) tracked.set(one.symbol, one);
	}
	if (tracked.size === 0) return [];

	/* The sides each file's code can run on: where it is placed, and failing that, which scripts load it. */
	const loaders = new Map<ts.SourceFile, Set<Side>>();
	for (const [script, side] of model.scripts) {
		for (const file of closureOf(model, script)) loaders.set(file, (loaders.get(file) ?? new Set<Side>()).add(side));
	}
	const sidesOf = (file: ts.SourceFile): ReadonlySet<Side> => {
		const place = places.of(file);
		if (place === "server" || place === "client") return new Set([place]);
		/* A module no script loads may be loaded in a way the build does not see, from either side. */
		return loaders.get(file) ?? new Set<Side>(["server", "client"]);
	};

	const uses = new Map<Channel, Use[]>();
	const untold = new Set<Channel | Declared>();

	for (const file of model.files) {
		const runs = sidesOf(file);
		const visit = (node: ts.Node): void => {
			if (ts.isTypeNode(node) || ts.isImportDeclaration(node)) return;
			if (ts.isIdentifier(node)) {
				const symbol = reader.symbolOf(node);
				const declared = symbol === undefined ? undefined : tracked.get(symbol);
				if (declared === undefined) return;
				/* The declaration itself, and the name it is exported under where it is declared. */
				if (ts.isVariableDeclaration(node.parent) && node.parent.name === node) return;
				/* `net.combat`, through `import * as net`: the reference is the whole access. */
				const reference: ts.Expression = ts.isPropertyAccessExpression(node.parent) && node.parent.name === node ? node.parent : node;
				const view = reference.parent;
				if (!ts.isPropertyAccessExpression(view) || view.expression !== reference || (view.name.text !== "server" && view.name.text !== "client")) {
					untold.add(declared);
					return;
				}
				const channel = view.parent;
				if (!ts.isPropertyAccessExpression(channel) || channel.expression !== view) {
					untold.add(declared);
					return;
				}
				const known = declared.channels.find(one => one.key === channel.name.text);
				if (known === undefined) return;
				const method = channel.parent;
				const called = ts.isPropertyAccessExpression(method) && method.expression === channel && ts.isCallExpression(method.parent) && method.parent.expression === method;
				const name = called ? method.name.text : decorated.has(channel) ? "listen" : "";
				if (!SENDS.has(name) && !RECEIVES.has(name)) {
					untold.add(known);
					return;
				}
				uses.set(known, [...(uses.get(known) ?? []), { view: view.name.text as Side, sends: SENDS.has(name), runs }]);
				return;
			}
			ts.forEachChild(node, visit);
		};
		visit(file);
	}

	const diagnostics: ts.Diagnostic[] = [];
	for (const declared of tracked.values()) {
		if (untold.has(declared)) continue;
		for (const channel of declared.channels) {
			if (untold.has(channel)) continue;
			const name = `${declared.name}.${channel.key}`;
			const found = uses.get(channel) ?? [];
			const sent = found.some(use => use.sends);
			const heard = found.filter(use => !use.sends);
			const stored = channel.klass === "replicate";
			let message: string | undefined;
			if (found.length === 0 && !stored) {
				message = `${name} is declared and nothing uses it`;
			} else if (heard.length > 0 && !heard.some(use => use.runs.has(use.view))) {
				const view = heard[0]!.view;
				const other = view === "server" ? "client" : "server";
				message = `${name} is listened to on its ${view} view only from code that runs on the ${other}, where it never arrives`;
			} else if (heard.length === 0) {
				message = stored ? `${name} is replicated and no client listens to it` : `${name} is sent and nothing listens to it`;
			} else if (!sent && !stored) {
				message = `${name} is listened to and nothing sends it`;
			}
			if (message !== undefined) diagnostics.push(nodeDiagnostic(channel.at, message, "unused-channel", severity, { notes: setting() }));
		}
	}
	return diagnostics;
}
