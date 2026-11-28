#!/usr/bin/env node
/*
	`npx rbxts-transformer-netweave init`, in the folder of a roblox-ts project's tsconfig.json.

	It sets what the transformer needs in compilerOptions: its plugins entry, `experimentalDecorators`,
	and `incremental` off. Then it holds the installed roblox-ts, the TypeScript that roblox-ts loads,
	@rbxts/compiler-types and @rbxts/netweave against the versions this transformer runs on, and prints
	the npm command that installs the right ones. It runs no npm itself, and deletes no file.

	tsconfig.json is JSON with comments. It is read with a TypeScript of the project, and only the text
	of the options it changes is changed: comments, indentation and trailing commas stay as they were. A
	second run changes nothing. It prints a line for each thing it looked at, and exits with 1 when
	something is left to do by hand.

	The TypeScript it reads with is the one roblox-ts loads first, and the project's own second. A
	project made with `npm create roblox-ts` has TypeScript 7 of its own, which has no JavaScript API;
	the roblox-ts beside it brings 5.5.3.

	This is a program of its own, and index.ts does not load it. The versions are index.ts's and the
	range of @rbxts/netweave is this package's package.json, as the build reads them.
*/
import type * as ts from "typescript";
import { NAME, type Ts } from "./diagnostics";
import { below, rangeOf, versionOf, VERSIONS, type Range } from "./index";

/* The parts of Node this uses, which ES2022 does not declare and @types/node is not here to. */
declare const require: (id: string) => unknown;
declare const process: {
	readonly argv: readonly string[];
	cwd(): string;
	exitCode: number | undefined;
	readonly stdout: { write(text: string): boolean };
};
interface Fs {
	existsSync(file: string): boolean;
	readFileSync(file: string, encoding: "utf8"): string;
	writeFileSync(file: string, text: string): void;
	realpathSync(file: string): string;
}
interface Path {
	join(...parts: string[]): string;
	resolve(...parts: string[]): string;
	dirname(file: string): string;
	basename(file: string): string;
}
const fs = require("fs") as Fs;
const path = require("path") as Path;

const PLUGIN = `{ "transform": "${NAME}" }`;

// Packages -----------------------------------------------------------------------------------------

interface Installed {
	readonly folder: string;
	readonly version: string | undefined;
}

function manifestIn(folder: string): Record<string, unknown> | undefined {
	try {
		const parsed: unknown = JSON.parse(fs.readFileSync(path.join(folder, "package.json"), "utf8"));
		return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : undefined;
	} catch {
		return undefined;
	}
}

/* The package `name` as Node finds it from `from`: in node_modules of that folder and of each one above it. */
function find(name: string, from: string): Installed | undefined {
	let folder = path.resolve(from);
	for (;;) {
		if (path.basename(folder) !== "node_modules") {
			const candidate = path.join(folder, "node_modules", ...name.split("/"));
			if (fs.existsSync(path.join(candidate, "package.json"))) {
				const version = manifestIn(candidate)?.["version"];
				return { folder: fs.realpathSync(candidate), version: typeof version === "string" ? version : undefined };
			}
		}
		const up = path.dirname(folder);
		if (up === folder) return undefined;
		folder = up;
	}
}

/* A TypeScript with the API this reads tsconfig.json with. TypeScript 7 has none. */
function load(found: Installed | undefined): Ts | undefined {
	if (found === undefined) return undefined;
	try {
		const loaded = require(found.folder) as Partial<Ts>;
		return typeof loaded.parseJsonText === "function" && typeof loaded.parseJsonSourceFileConfigFileContent === "function" ? (loaded as Ts) : undefined;
	} catch {
		return undefined;
	}
}

interface Line {
	readonly status: string;
	readonly text: string;
}

/* What one part of init found: a line for each thing it looked at, the npm commands, and how many things are left to do by hand. */
interface Report {
	readonly lines: Line[];
	readonly commands: string[];
	left: number;
}

const series = (core: readonly number[]) => (core[0] === 0 ? `${core[0]}.${core[1]}` : `${core[0]}`);

function ownManifest(): { version: string; range: Range } {
	const manifest = manifestIn(path.join(__dirname, ".."));
	const peers = manifest?.["peerDependencies"];
	const text = typeof peers === "object" && peers !== null ? (peers as Record<string, unknown>)["@rbxts/netweave"] : undefined;
	const range = typeof text === "string" ? rangeOf(text) : undefined;
	const version = manifest?.["version"];
	if (range === undefined || typeof version !== "string") throw new Error(`${path.join(__dirname, "..", "package.json")} does not give the version of ${NAME} and its range of @rbxts/netweave`);
	return { version, range };
}

function checkPackages(cwd: string, report: Report): void {
	const exact: string[] = [];
	const say = (status: string, text: string) => {
		report.lines.push({ status, text });
		if (status !== "ok") report.left += 1;
	};

	const robloxTs = find("roblox-ts", cwd);
	if (robloxTs === undefined) {
		say("missing", `roblox-ts, which has to be ${VERSIONS.robloxTs}`);
		exact.push(`roblox-ts@${VERSIONS.robloxTs}`);
	} else if (robloxTs.version !== VERSIONS.robloxTs) {
		say("differs", `roblox-ts ${robloxTs.version ?? "of no version"}, which has to be ${VERSIONS.robloxTs}`);
		exact.push(`roblox-ts@${VERSIONS.robloxTs}`);
	} else {
		say("ok", `roblox-ts ${robloxTs.version}`);
	}

	/* The TypeScript of the build is the one roblox-ts loads, which need not be the project's own. */
	const own = find("typescript", cwd);
	const besides = (version: string | undefined) => (own !== undefined && own.version !== version ? `; the project's own is ${own.version ?? "of no version"}, which the build does not use` : "");
	const loaded = robloxTs === undefined ? undefined : find("typescript", robloxTs.folder);
	const seen = loaded === undefined ? "typescript" : `typescript ${loaded.version ?? "of no version"}`;
	if (robloxTs === undefined) {
		say("missing", `typescript, which roblox-ts ${VERSIONS.robloxTs} brings as ${VERSIONS.typescript}`);
	} else if (loaded?.version === VERSIONS.typescript) {
		say("ok", `${seen}, the one roblox-ts loads${besides(loaded.version)}`);
	} else if (robloxTs.version !== VERSIONS.robloxTs) {
		say(loaded === undefined ? "missing" : "differs", `${seen}, the one roblox-ts loads; roblox-ts ${VERSIONS.robloxTs} brings ${VERSIONS.typescript}`);
	} else {
		/* roblox-ts 3.0.0 asks for 5.5.3, so only an override can give it another. */
		say(loaded === undefined ? "missing" : "differs", `${seen}, the one roblox-ts loads, which has to be ${VERSIONS.typescript}`);
		exact.push(`typescript@${VERSIONS.typescript}`);
	}

	const types = find("@rbxts/compiler-types", cwd);
	if (types?.version === VERSIONS.compilerTypes) {
		say("ok", `@rbxts/compiler-types ${types.version}`);
	} else {
		say(types === undefined ? "missing" : "differs", `@rbxts/compiler-types${types === undefined ? "" : ` ${types.version ?? "of no version"}`}, which has to be ${VERSIONS.compilerTypes}`);
		exact.push(`@rbxts/compiler-types@${VERSIONS.compilerTypes}`);
	}

	/* The range is the build's: this package's peer range, and a prerelease is outside it. */
	const { version: mine, range } = ownManifest();
	const library = find("@rbxts/netweave", cwd);
	const parsed = library?.version === undefined ? undefined : versionOf(library.version);
	const works = `which ${NAME} ${mine} works with as ${range.text}`;
	if (parsed !== undefined && !parsed.prerelease && !below(parsed.core, range.from) && below(parsed.core, range.until)) {
		say("ok", `@rbxts/netweave ${library?.version}`);
	} else if (parsed !== undefined && !below(parsed.core, range.until)) {
		say("differs", `@rbxts/netweave ${library?.version}, newer than ${range.text}, ${works}: install the ${NAME} released with it`);
		report.commands.push(`npm install --save-dev ${NAME}@${parsed.prerelease ? library?.version : series(parsed.core)}`);
	} else {
		say(library === undefined ? "missing" : "differs", `@rbxts/netweave${library === undefined ? "" : ` ${library.version ?? "of no version"}`}, ${works}`);
		report.commands.push(`npm install @rbxts/netweave@${series(range.from)}`);
	}

	if (exact.length > 0) report.commands.push(`npm install --save-dev --save-exact ${exact.join(" ")}`);
}

// Text edits ---------------------------------------------------------------------------------------

interface Edit {
	readonly start: number;
	readonly end: number;
	readonly text: string;
}

/* One reading of the file: its text, what TypeScript parsed of it, and how it writes a line. */
interface Read {
	readonly text: string;
	readonly source: ts.JsonSourceFile;
	readonly root: ts.ObjectLiteralExpression;
	readonly eol: string;
	/* One step of indentation, for an entry that goes into an empty object or list. */
	readonly unit: string;
}

const lineStart = (text: string, at: number) => text.lastIndexOf("\n", at - 1) + 1;
const lineEnd = (text: string, at: number) => {
	const found = text.indexOf("\n", at);
	if (found === -1) return text.length;
	return text[found - 1] === "\r" ? found - 1 : found;
};
const nextLine = (text: string, at: number) => {
	const found = text.indexOf("\n", at);
	return found === -1 ? text.length : found + 1;
};
/* What may follow an entry on its line for the entry to have the line to itself. */
const restIsFree = (rest: string) => /^\s*(\/\/.*|\/\*.*?\*\/\s*)?$/.test(rest);

/* The next character that is not white space or a comment. */
function skipTrivia(text: string, at: number): number {
	let index = at;
	for (;;) {
		while (index < text.length && /\s/.test(text[index] ?? "")) index += 1;
		if (text.startsWith("//", index)) index = lineEnd(text, index);
		else if (text.startsWith("/*", index)) {
			const close = text.indexOf("*/", index + 2);
			index = close === -1 ? text.length : close + 2;
		} else return index;
	}
}

function commaAfter(text: string, node: ts.Node): number {
	const next = skipTrivia(text, node.end);
	return text[next] === "," ? next : -1;
}

function applied(text: string, edits: readonly Edit[]): string {
	let result = text;
	for (const edit of [...edits].sort((a, b) => b.start - a.start)) result = result.slice(0, edit.start) + edit.text + result.slice(edit.end);
	return result;
}

/* `entry` as the last element of an object or a list, laid out as the elements before it are. */
function inserting(read: Read, container: ts.ObjectLiteralExpression | ts.ArrayLiteralExpression, elements: readonly ts.Node[], entry: string): Edit[] {
	const { text, eol } = read;
	const open = container.getStart(read.source);
	const close = container.end - 1;
	const last = elements.at(-1);
	if (last === undefined) {
		const inner = text.slice(open + 1, close);
		if (!inner.includes("\n")) {
			const padded = inner.trim() === "" ? (text[open] === "{" ? ` ${entry} ` : entry) : ` ${entry}${inner}`;
			return [{ start: open + 1, end: close, text: padded }];
		}
		const indent = /^[ \t]*/.exec(text.slice(lineStart(text, close)))?.[0] ?? "";
		const closeAlone = text.slice(lineStart(text, close), close).trim() === "";
		if (closeAlone) return [{ start: lineStart(text, close), end: lineStart(text, close), text: `${indent}${read.unit}${entry}${eol}` }];
		return [{ start: close, end: close, text: `${eol}${indent}${read.unit}${entry}${eol}${indent}` }];
	}
	const comma = commaAfter(text, last);
	const after = comma === -1 ? last.end : comma + 1;
	const start = last.getStart(read.source);
	if (text.slice(after, close).includes("\n") && restIsFree(text.slice(after, lineEnd(text, after)))) {
		const indent = /^[ \t]*/.exec(text.slice(lineStart(text, start)))?.[0] ?? "";
		const end = lineEnd(text, after);
		const edits: Edit[] = [{ start: end, end, text: `${eol}${indent}${entry}${comma === -1 ? "" : ","}` }];
		if (comma === -1) edits.push({ start: last.end, end: last.end, text: "," });
		return edits;
	}
	if (comma === -1) return [{ start: last.end, end: last.end, text: `, ${entry}` }];
	return [{ start: after, end: after, text: ` ${entry},` }];
}

/* The element at `index` taken out, with its line when it has one to itself, and the comma it leaves. */
function removing(read: Read, elements: readonly ts.Node[], index: number): Edit[] {
	const { text } = read;
	const node = elements[index];
	if (node === undefined) return [];
	const start = node.getStart(read.source);
	const comma = commaAfter(text, node);
	const end = comma === -1 ? node.end : comma + 1;
	const previous = index > 0 ? elements[index - 1] : undefined;
	const previousComma = previous === undefined ? -1 : commaAfter(text, previous);
	const ownLine = text.slice(lineStart(text, start), start).trim() === "" && restIsFree(text.slice(end, lineEnd(text, end)));
	if (ownLine) {
		const edits: Edit[] = [{ start: lineStart(text, start), end: nextLine(text, end), text: "" }];
		/* The last element goes, and the one before it would be left with a comma the file did not have. */
		if (comma === -1 && previousComma !== -1) edits.push({ start: previousComma, end: previousComma + 1, text: "" });
		return edits;
	}
	if (comma === -1 && previousComma !== -1) return [{ start: previousComma, end: node.end, text: "" }];
	return [{ start, end: comma === -1 ? end : skipTrivia(text, end), text: "" }];
}

// tsconfig.json ------------------------------------------------------------------------------------

function nameOf(t: Ts, property: ts.ObjectLiteralElementLike): string | undefined {
	if (!t.isPropertyAssignment(property)) return undefined;
	return t.isStringLiteral(property.name) || t.isIdentifier(property.name) ? property.name.text : undefined;
}

/* The last assignment of `key` in `object`, which is the one TypeScript reads. */
function propertyOf(t: Ts, object: ts.ObjectLiteralExpression, key: string): ts.PropertyAssignment | undefined {
	return object.properties.filter((one): one is ts.PropertyAssignment => nameOf(t, one) === key).at(-1);
}

function isOurs(entry: unknown): boolean {
	if (typeof entry !== "object" || entry === null) return false;
	const transform = (entry as Record<string, unknown>)["transform"];
	if (typeof transform !== "string") return false;
	const short = transform.replaceAll("\\", "/").replace(/^(\.\/)?(node_modules\/)?/, "");
	return short === NAME || short.startsWith(`${NAME}/`);
}

class Config {
	private text: string;
	readonly lines: Line[] = [];
	left = 0;

	constructor(
		private readonly t: Ts,
		private readonly file: string,
		text: string,
	) {
		this.text = text;
	}

	get result(): string {
		return this.text;
	}

	private say(status: string, text: string): void {
		this.lines.push({ status, text });
		if (status === "cannot") this.left += 1;
	}

	/* The file as it is now. A file TypeScript cannot read is not changed. */
	private read(): Read {
		const { text } = this;
		const failed = this.t.parseConfigFileTextToJson(this.file, text).error;
		if (failed !== undefined) throw new Error(`${this.file} is not JSON that TypeScript reads: ${this.t.flattenDiagnosticMessageText(failed.messageText, " ")}`);
		const source = this.t.parseJsonText(this.file, text);
		const root = source.statements[0]?.expression;
		if (root === undefined || !this.t.isObjectLiteralExpression(root)) throw new Error(`${this.file} does not hold an object`);
		const indented = /^([ \t]+)\S/m.exec(text)?.[1] ?? "\t";
		return { text, source, root, eol: text.includes("\r\n") ? "\r\n" : "\n", unit: indented.startsWith("\t") ? "\t" : indented };
	}

	private edit(edits: readonly Edit[]): void {
		this.text = applied(this.text, edits);
	}

	/* What TypeScript makes of the options, `extends` included. */
	private effective(): ts.CompilerOptions {
		const read = this.read();
		return this.t.parseJsonSourceFileConfigFileContent(read.source, this.t.sys, path.dirname(this.file), undefined, this.file).options;
	}

	private options(): { read: Read; options: ts.ObjectLiteralExpression } {
		const read = this.read();
		const property = propertyOf(this.t, read.root, "compilerOptions");
		if (property === undefined) {
			this.edit(inserting(read, read.root, read.root.properties, `"compilerOptions": {}`));
			return this.options();
		}
		if (!this.t.isObjectLiteralExpression(property.initializer)) throw new Error(`"compilerOptions" in ${this.file} is not an object`);
		return { read, options: property.initializer };
	}

	plugins(): void {
		const plugins = this.effective().plugins as unknown[] | undefined;
		if (Array.isArray(plugins) && plugins.some(isOurs)) {
			this.say("kept", `"plugins" has ${PLUGIN}`);
			return;
		}
		const { read, options } = this.options();
		const local = propertyOf(this.t, options, "plugins");
		if (local !== undefined) {
			if (!this.t.isArrayLiteralExpression(local.initializer)) {
				this.say("cannot", `"plugins" is not a list, so ${PLUGIN} is not added; make it a list that has it`);
				return;
			}
			this.edit(inserting(read, local.initializer, local.initializer.elements, PLUGIN));
			this.say("changed", `"plugins": added ${PLUGIN}`);
			return;
		}
		/* A list here replaces the one of the config it extends, so that one's entries come along. */
		const inherited = Array.isArray(plugins) ? plugins.map(entry => JSON.stringify(entry).replace(/^\{(.*)\}$/, "{ $1 }").replaceAll('":', '": ').replaceAll(',"', ', "')) : [];
		this.edit(inserting(read, options, options.properties, `"plugins": [${[...inherited, PLUGIN].join(", ")}]`));
		this.say("changed", inherited.length === 0 ? `"plugins": [${PLUGIN}]` : `"plugins": the entries of the config it extends, and ${PLUGIN}`);
	}

	decorators(): void {
		const { read, options } = this.options();
		const local = propertyOf(this.t, options, "experimentalDecorators");
		if (local?.initializer.kind === this.t.SyntaxKind.TrueKeyword || (local === undefined && this.effective().experimentalDecorators === true)) {
			this.say("kept", `"experimentalDecorators": true`);
			return;
		}
		if (local !== undefined) {
			const was = local.initializer.getText(read.source);
			this.edit([{ start: local.initializer.getStart(read.source), end: local.initializer.end, text: "true" }]);
			this.say("changed", `"experimentalDecorators": was ${was}, now true; @listen and @handle need it`);
			return;
		}
		this.edit(inserting(read, options, options.properties, `"experimentalDecorators": true`));
		this.say("changed", `"experimentalDecorators": true; @listen and @handle need it`);
	}

	/*
		The transformer refuses `incremental` and `composite` once there are declarations for a script to
		load. `incremental` is set to false where it is true, rather than taken out, so that a config this
		one extends cannot turn it on again. `composite` needs `incremental`, and is left to the owner.
	*/
	incremental(): void {
		const { read, options } = this.options();
		const local = propertyOf(this.t, options, "incremental");
		const before = this.effective();
		if (before.composite === true) {
			this.say("cannot", `"composite" is on, and it keeps "incremental" on; take "composite" out by hand`);
		} else if (local !== undefined && local.initializer.kind !== this.t.SyntaxKind.FalseKeyword) {
			const was = local.initializer.getText(read.source);
			this.edit([{ start: local.initializer.getStart(read.source), end: local.initializer.end, text: "false" }]);
			this.say("changed", `"incremental": was ${was}, now false; roblox-ts would compile only the files that changed`);
		} else if (local === undefined && before.incremental === true) {
			this.edit(inserting(read, options, options.properties, `"incremental": false`));
			this.say("changed", `"incremental": false, over the true of the config it extends`);
		} else {
			this.say("kept", local === undefined ? `"incremental" is not set, which is off` : `"incremental": false`);
		}

		/* TypeScript refuses tsBuildInfoFile without incremental or composite (TS5069). */
		const after = this.options();
		const info = propertyOf(this.t, after.options, "tsBuildInfoFile");
		const now = this.effective();
		if (info !== undefined && now.incremental !== true && now.composite !== true) {
			const was = info.initializer.getText(after.read.source);
			this.edit(removing(after.read, after.options.properties, after.options.properties.indexOf(info)));
			this.say("changed", `"tsBuildInfoFile": ${was} taken out; TypeScript refuses it once "incremental" is off`);
		}
	}

	/* What the file says now is what the lines above say it is, or nothing is written. */
	verify(): void {
		this.read();
		const options = this.effective();
		const wrong: string[] = [];
		if (!(Array.isArray(options.plugins) && options.plugins.some(isOurs))) wrong.push(`"plugins" has no ${PLUGIN}`);
		if (options.experimentalDecorators !== true) wrong.push(`"experimentalDecorators" is not true`);
		if (options.composite !== true && options.incremental === true) wrong.push(`"incremental" is on`);
		if (options.composite !== true && options.incremental !== true && options.tsBuildInfoFile !== undefined && propertyOf(this.t, this.options().options, "tsBuildInfoFile") !== undefined) {
			wrong.push(`"tsBuildInfoFile" is still there`);
		}
		if (wrong.length > 0) throw new Error(`the changes to ${this.file} came out wrong (${wrong.join(", ")}), so it is left as it was; this is a bug of ${NAME}`);
	}
}

function checkConfig(t: Ts | undefined, cwd: string, report: Report): void {
	const file = path.join(cwd, "tsconfig.json");
	const cannot = (text: string) => {
		report.lines.push({ status: "cannot", text });
		report.left += 1;
	};
	if (!fs.existsSync(file)) return cannot(`there is no tsconfig.json here; run init in the folder of the project's tsconfig.json`);
	if (t === undefined) return cannot("tsconfig.json is not read: neither roblox-ts nor this project has a TypeScript with a JavaScript API (5.x)");
	const raw = fs.readFileSync(file, "utf8");
	const bom = raw.startsWith("﻿") ? "﻿" : "";
	const config = new Config(t, file, raw.slice(bom.length));
	config.decorators();
	config.plugins();
	config.incremental();
	config.verify();
	report.lines.push(...config.lines);
	report.left += config.left;
	if (config.result !== raw.slice(bom.length)) fs.writeFileSync(file, bom + config.result);
}

// The command --------------------------------------------------------------------------------------

function init(cwd: string): number {
	const robloxTs = find("roblox-ts", cwd);
	const t = load(robloxTs === undefined ? undefined : find("typescript", robloxTs.folder)) ?? load(find("typescript", cwd));
	const config: Report = { lines: [], commands: [], left: 0 };
	const packages: Report = { lines: [], commands: [], left: 0 };
	checkConfig(t, cwd, config);
	checkPackages(cwd, packages);

	/* As wide as the widest status, so that the lines are the same whatever they say. */
	const width = "changed".length;
	const block = (title: string, lines: readonly Line[]) => [title, ...lines.map(line => `  ${line.status.padEnd(width)}  ${line.text}`)];
	const left = config.left + packages.left;
	const out = [
		...block("tsconfig.json", config.lines),
		"",
		...block("packages", packages.lines),
		"",
		...(packages.commands.length > 0 ? ["To install the versions above, run", ...packages.commands.map(command => `  ${command}`), ""] : []),
		left === 0 ? "Nothing is left to do by hand." : `${left === 1 ? "One thing is" : `${left} things are`} left to do by hand.`,
	];
	process.stdout.write(`${out.join("\n")}\n`);
	return left === 0 ? 0 : 1;
}

function main(): void {
	const args = process.argv.slice(2);
	if (args.length !== 1 || args[0] !== "init") {
		process.stdout.write(`usage: npx ${NAME} init\n\n  Sets what ${NAME} needs in tsconfig.json, and says which packages to install.\n`);
		process.exitCode = 1;
		return;
	}
	try {
		process.exitCode = init(process.cwd());
	} catch (error) {
		process.stdout.write(`${NAME} init: ${error instanceof Error ? error.message : String(error)}\n`);
		process.exitCode = 1;
	}
}

main();
