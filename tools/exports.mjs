/*
	Holds three lists of names to each other: what the runtime has, what index.d.ts declares, and what
	the consumer game uses. A name in one and not in another fails, in every direction.

	    node tools/exports.mjs

	The runtime's comes from tools/keys.luau, over the vendored copy. The other two come from the type
	checker, over the working tree's index.d.ts, so a use is a use of that symbol and not a word that
	looks like it. A use is a value: an import, an annotation and a `typeof` are not, and a function has
	to be called.

	What is left out on purpose is in EXCLUDED with the reason, and an entry that no longer excludes
	anything fails too.

	@rbxts/netweave/macros is not compared. Its names are not the runtime's: the transformer replaces
	each call, and macros.luau has no names, only an error for any of them (PLAN-M1 D-3). What holds its
	two files to each other is tools/check-transformer.mjs, which plays a build with and without the
	transformer against them.
*/
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const declaration = path.join(root, "packages", "netweave", "index.d.ts");
const tsconfig = path.join(root, "tsconfig.consumer.json");
/* Not on disk. It is in the consumer's folder so that the consumer's options cover it. */
const probe = path.join(root, "tests", "consumer", "src", "shared", "__views.ts");

const SEAM = "a seam of the library's own; a game that reaches for it has left the contract";
const RECORD = "the channel record the view closes over; a channel is opaque in index.d.ts";
const EXCLUDED = {
	"nw.internal": SEAM,
	"types.isType": SEAM,
	"config.configure": "nw.configure is the public one, and it also applies contextGuard",
	"config.contextGuard": SEAM,
	"config.limitOf": SEAM,
	"config.raises": SEAM,
	"config.reset": SEAM,
	"config.severityOf": SEAM,
};
const CHANNELS = ["command", "intent", "signal", "query", "state", "stateSubset", "event", "eventSubset", "replicate"];
for (const side of ["server", "client"]) {
	for (const channel of CHANNELS) EXCLUDED[`${side}.${channel}.channel`] = RECORD;
}

/* The channels of tools/keys.luau, to read the type of each view off. */
const PROBE = `
import nw, { types as t } from "@rbxts/netweave";
const allow = nw.policy<unknown>(() => () => nw.allow());
export const declared = nw.namespace("keys", {
	command: nw.command({ data: t.u8, rate: 1, authorize: allow }),
	intent: nw.intent({ data: t.u8, rate: 1 }),
	signal: nw.signal({ data: t.u8, rate: 1 }),
	query: nw.query({ args: t.u8, returns: t.u8, rate: 1, timeout: 1, authorize: allow }),
	state: nw.state({ data: t.u8, audience: nw.audience.everyone }),
	stateSubset: nw.state({ data: t.u8, audience: nw.audience.owner }),
	event: nw.event({ data: t.u8, audience: nw.audience.everyone }),
	eventSubset: nw.event({ data: t.u8, audience: nw.audience.owner }),
	replicate: nw.replicate({
		subject: t.u8,
		data: t.u8,
		audience: nw.audience.everyone,
		store: nw.store.of(new Map<number, number>()),
	}),
});
`;

function fail(message) {
	console.error(`exports: ${message}`);
	process.exit(1);
}

const text = one => ts.flattenDiagnosticMessageText(one.messageText, " ");

/* Every public name of the runtime, as `scope.name`. */
function runtimeNames() {
	const done = spawnSync("lune", ["run", "tools/keys"], { cwd: root, encoding: "utf8" });
	if (done.error) fail(`lune did not start: ${done.error.message}`);
	if (done.status !== 0) fail(`tools/keys.luau exited with ${done.status}\n${done.stdout}${done.stderr}`);
	const found = new Set();
	for (const [scope, names] of Object.entries(JSON.parse(done.stdout))) {
		for (const name of names) found.add(`${scope}.${name}`);
	}
	return found;
}

function createProgram() {
	const config = ts.getParsedCommandLineOfConfigFile(
		tsconfig,
		{ noEmit: true, declaration: false, types: ["types", "compiler-types"] },
		{ ...ts.sys, onUnRecoverableConfigFileDiagnostic: one => fail(text(one)) },
	);
	if (config.fileNames.length === 0) fail("the consumer has no sources, so nothing uses anything");
	/* The working tree's, and not the copy that tools/consumer.mjs installed. */
	config.options.paths = { "@rbxts/netweave": [declaration] };
	const host = ts.createCompilerHost(config.options, true);
	const { getSourceFile, fileExists } = host;
	const isProbe = file => path.resolve(file) === probe;
	host.fileExists = file => isProbe(file) || fileExists(file);
	host.getSourceFile = (file, options) =>
		isProbe(file) ? ts.createSourceFile(file, PROBE, options, true) : getSourceFile(file, options);
	const program = ts.createProgram([...config.fileNames, probe], config.options, host);
	return { program, files: config.fileNames };
}

const { program, files } = createProgram();
const checker = program.getTypeChecker();
const isValue = symbol => (symbol.flags & ts.SymbolFlags.Value) !== 0;

function publicNamespace() {
	const exported = checker.getSymbolAtLocation(program.getSourceFile(declaration))?.exports?.get("export=");
	if (!exported) fail("index.d.ts has no `export =`");
	return checker.getAliasedSymbol(exported);
}

/* The property of a channel type that a unique symbol of index.d.ts names. */
function branded(type, name) {
	const property = type.getProperties().find(one => one.escapedName.startsWith(`__@${name}@`));
	if (!property) fail(`a channel type has no [${name}]; if index.d.ts renamed it, follow it here`);
	return checker.getTypeOfSymbol(property);
}

/* The name tools/keys.luau gives a channel: its class, and which of the two its audience makes of it. */
function kindOf(channel) {
	const name = branded(channel, "channelClass").value;
	const everyone = branded(channel, "serverView").getProperty("broadcast") !== undefined;
	return (name === "state" || name === "event") && !everyone ? `${name}Subset` : name;
}

/* Every declared name, to the symbol it is. A view's method has none: it is found by class, in `methodUse`. */
function declaredNames() {
	const nw = publicNamespace();
	const found = new Map();
	for (const symbol of nw.exports.values()) {
		if (isValue(symbol)) found.set(`nw.${symbol.name}`, symbol);
	}
	for (const scope of ["types", "audience", "store", "config"]) {
		const symbol = nw.exports.get(scope);
		if (!symbol || !isValue(symbol)) continue;
		for (const property of checker.getTypeOfSymbol(symbol).getProperties()) {
			found.set(`${scope}.${property.name}`, property);
		}
	}

	const made = checker.getSymbolAtLocation(program.getSourceFile(probe)).exports.get("declared");
	const views = checker.getTypeOfSymbol(made);
	for (const property of views.getProperties()) found.set(`views.${property.name}`, undefined);
	for (const side of ["server", "client"]) {
		const view = views.getProperty(side);
		if (!view) continue;
		for (const channel of checker.getTypeOfSymbol(view).getProperties()) {
			for (const method of checker.getTypeOfSymbol(channel).getProperties()) {
				found.set(`${side}.${channel.name}.${method.name}`, undefined);
			}
		}
	}
	return found;
}

function isCalled(node) {
	const access = ts.isPropertyAccessExpression(node.parent) && node.parent.name === node ? node.parent : node;
	return ts.isCallExpression(access.parent) && access.parent.expression === access;
}

/* A schema is a value whether it is called or not. Any other function that is not called did nothing. */
function mustBeCalled(symbol) {
	const type = checker.getTypeOfSymbol(symbol);
	return type.getCallSignatures().length > 0 && type.getProperty("kind") === undefined;
}

const isViews = type => type.symbol?.name === "Views" && type.symbol.parent?.name === "nw";

/* `combat.server`, and `combat.server.equip.listen(…)` by the class of the channel. */
function viewUse(node) {
	if (!ts.isPropertyAccessExpression(node)) return undefined;
	if (isViews(checker.getTypeAtLocation(node.expression))) return `views.${node.name.text}`;

	const channel = node.expression;
	if (!ts.isCallExpression(node.parent) || node.parent.expression !== node) return undefined;
	if (!ts.isPropertyAccessExpression(channel) || !ts.isPropertyAccessExpression(channel.expression)) return undefined;
	const { expression: owner, name: side } = channel.expression;
	const views = checker.getTypeAtLocation(owner);
	if (!isViews(views)) return undefined;
	const symbol = checker.getTypeArguments(views)[0].getProperty(channel.name.text);
	return symbol && `${side.text}.${kindOf(checker.getTypeOfSymbol(symbol))}.${node.name.text}`;
}

function usedNames(declared) {
	const nameOf = new Map([...declared].filter(([, symbol]) => symbol).map(([name, symbol]) => [symbol, name]));
	const used = new Set();
	const visit = node => {
		if (ts.isTypeNode(node) || ts.isImportDeclaration(node)) return;
		const view = viewUse(node);
		if (view) used.add(view);
		if (ts.isIdentifier(node)) {
			let symbol = checker.getSymbolAtLocation(node);
			if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
			const name = nameOf.get(symbol);
			if (name && (isCalled(node) || !mustBeCalled(symbol))) used.add(name);
		}
		ts.forEachChild(node, visit);
	};
	for (const file of files) visit(program.getSourceFile(file));
	return used;
}

function main() {
	const runtime = runtimeNames();
	const declared = declaredNames();
	const used = usedNames(declared);
	const problems = [];

	for (const name of runtime) {
		if (!declared.has(name) && !EXCLUDED[name]) problems.push(`${name} is in the runtime and index.d.ts does not declare it`);
	}
	for (const name of declared.keys()) {
		if (!runtime.has(name)) problems.push(`${name} is declared in index.d.ts and the runtime does not have it`);
		else if (!used.has(name)) problems.push(`${name} is declared and the consumer never uses it`);
	}
	for (const name of Object.keys(EXCLUDED)) {
		if (!runtime.has(name)) problems.push(`${name} is excluded and the runtime no longer has it; remove it from EXCLUDED`);
		else if (declared.has(name)) problems.push(`${name} is excluded and index.d.ts declares it; remove it from EXCLUDED`);
	}
	/* A name the checker could not resolve is a use that was not found above. */
	for (const file of [...files, probe]) {
		const source = program.getSourceFile(file);
		for (const one of [...program.getSyntacticDiagnostics(source), ...program.getSemanticDiagnostics(source)]) {
			const { line } = source.getLineAndCharacterOfPosition(one.start ?? 0);
			problems.push(`${path.relative(root, file).replaceAll("\\", "/")}:${line + 1} does not type-check: ${text(one)}`);
		}
	}

	const counts = new Map();
	for (const name of declared.keys()) {
		const [scope, , method] = name.split(".");
		const label = method ? "view methods" : scope;
		counts.set(label, (counts.get(label) ?? 0) + 1);
	}
	for (const label of ["nw", "types", "audience", "store", "config", "views", "view methods"]) {
		if (!counts.has(label)) problems.push(`nothing is declared under ${label}, so nothing there was compared`);
	}
	if (problems.length > 0) {
		for (const problem of problems) console.log(`      ${problem}`);
		console.log(`exports: ${problems.length} problems`);
		process.exit(1);
	}
	const summary = [...counts].map(([label, count]) => `${label} ${count}`).join(", ");
	console.log(`exports: ${summary}; each in the runtime and used. ${Object.keys(EXCLUDED).length} excluded`);
}

main();
