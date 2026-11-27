/*
	Type-checks tests/types against the working tree's index.d.ts, and checks that the code which is
	supposed to fail still does. netweave's analyze.luau, over the TypeScript compiler API.

	    node tools/check-types.mjs

	The file name says what is expected of a test:

	  - `*_ok.ts` produces no diagnostics and carries no marks.
	  - `*_reject.ts` starts with `netweave:expect N` in a line comment, and N lines end with a
	    `netweave:reject <fragment>` comment. Each marked line produces exactly one diagnostic, which
	    contains the fragment, and no other line produces any. The count alone would let a case be
	    swapped for any other error, and so would the line alone.

	A rejection that starts passing means a guarantee stopped being enforced, which is worse than a
	build break because nothing announces it.

	Two things are checked besides: index.d.ts has no diagnostics of its own, and every type name it
	makes public is written in some `_ok` file.
*/
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const folder = path.join(root, "tests", "types");
const configFile = path.join(folder, "tsconfig.json");
const HIDES = /@ts-(ignore|expect-error|nocheck)/g;

export const declaration = path.join(root, "packages", "netweave", "index.d.ts");
/* The decorators' guards are in this one (PLAN-M2 D-6). */
export const macrosDeclaration = path.join(root, "packages", "netweave", "macros.d.ts");

const key = file => path.resolve(file).toLowerCase();
const relative = file => path.relative(root, file).replaceAll("\\", "/");
const message = one => ts.flattenDiagnosticMessageText(one.messageText, " ").replace(/\s+/g, " ");

/* Parsed once and shared by every program of one process: @rbxts/types is most of the work. */
const parsed = new Map();

function createProgram(config, declarationText, macrosText) {
	const host = ts.createCompilerHost(config.options, true);
	host.getSourceFile = (file, options) => {
		const id = key(file);
		if (declarationText !== undefined && id === key(declaration)) {
			return ts.createSourceFile(file, declarationText, options, true);
		}
		if (macrosText !== undefined && id === key(macrosDeclaration)) {
			return ts.createSourceFile(file, macrosText, options, true);
		}
		if (!parsed.has(id)) {
			const text = ts.sys.readFile(file);
			parsed.set(id, text === undefined ? undefined : ts.createSourceFile(file, text, options, true));
		}
		return parsed.get(id);
	};
	return ts.createProgram(config.fileNames, config.options, host);
}

function listFiles(dir) {
	return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
		const full = path.join(dir, entry.name);
		return entry.isDirectory() ? listFiles(full) : [full];
	});
}

/* The case a mark belongs to is named by the closest comment at or above it that starts `// A12. ` */
function caseName(lines, at) {
	for (let i = at; i >= 0; i--) {
		const found = lines[i].match(/^\s*\/\/ ([A-Z]+\d+[a-z]?)\. /);
		if (found) return found[1];
	}
	return undefined;
}

/* Diagnostics of one file by line, 0-based. */
function diagnose(program, source) {
	const byLine = new Map();
	for (const one of [...program.getSyntacticDiagnostics(source), ...program.getSemanticDiagnostics(source)]) {
		const { line } = source.getLineAndCharacterOfPosition(one.start ?? 0);
		byLine.set(line, [...(byLine.get(line) ?? []), message(one)]);
	}
	return byLine;
}

function checkOk(name, source, program, fail) {
	if (/netweave:(expect|reject)/.test(source.text)) {
		fail(`${name} is an _ok file and carries a netweave mark; move the case to a _reject file`);
	}
	let count = 0;
	for (const [line, got] of diagnose(program, source)) {
		count += got.length;
		for (const text of got) fail(`${name}:${line + 1} must type-check; it says: ${text}`);
	}
	return { summary: `${count} diagnostics`, cases: [] };
}

function checkReject(name, source, program, fail) {
	const lines = source.text.split(/\r?\n/);
	const header = lines[0].match(/^\/\/ netweave:expect (\d+)$/);
	if (!header) fail(`${name}:1 must be exactly "// netweave:expect N", N being the number of marked lines`);

	const marks = new Map();
	lines.forEach((text, line) => {
		if (line > 0 && /netweave:expect/.test(text)) fail(`${name}:${line + 1} is a second netweave:expect; keep line 1`);
		if (!/netweave:reject/.test(text)) return;
		const mark = text.match(/\/\/ netweave:reject (\S.*?)\s*$/);
		if (mark) marks.set(line, mark[1]);
		else fail(`${name}:${line + 1} is marked without saying what it expects; add a fragment of the diagnostic`);
	});
	if (marks.size === 0) fail(`${name} marks no line, so it rejects nothing; mark its cases with netweave:reject`);
	if (header && Number(header[1]) !== marks.size) {
		fail(`${name}:1 declares ${header[1]} rejections and ${marks.size} lines are marked; make them agree`);
	}

	const byLine = diagnose(program, source);
	const cases = [];
	for (const [line, fragment] of marks) {
		const got = byLine.get(line) ?? [];
		const at = `${name}:${line + 1}`;
		const met = got.length === 1 && got[0].includes(fragment);
		cases.push({ name: caseName(lines, line), line: line + 1, silent: got.length === 0, met });
		if (met) continue;
		if (got.length === 0) {
			fail(`${at} expected a diagnostic saying "${fragment}" and produced none; a guarantee stopped being enforced`);
		} else if (got.length > 1) {
			fail(`${at} produced ${got.length} diagnostics; split the case so each has a line: ${got.join(" | ")}`);
		} else {
			fail(`${at} expected a diagnostic saying "${fragment}"; it says: ${got[0]}`);
		}
	}
	for (const [line, got] of byLine) {
		if (marks.has(line)) continue;
		for (const text of got) fail(`${name}:${line + 1} produced a diagnostic and is not marked: ${text}`);
	}
	return { summary: `${cases.filter(one => one.met).length} of ${marks.size} rejected as marked`, cases };
}

/* The public type names no `_ok` file writes. A name nobody annotates is a type nobody has checked. */
function unusedNames(program, sources) {
	const checker = program.getTypeChecker();
	const exported = checker.getSymbolAtLocation(program.getSourceFile(declaration))?.exports?.get("export=");
	if (!exported) return ["export ="];

	const nw = checker.getAliasedSymbol(exported);
	const wanted = new Map();
	for (const [label, scope] of [
		["nw", nw],
		["types", nw.exports.get("types")],
	]) {
		for (const symbol of scope?.exports?.values() ?? []) {
			const isType = symbol.flags & (ts.SymbolFlags.Interface | ts.SymbolFlags.TypeAlias);
			if (isType) wanted.set(symbol, `${label}.${symbol.name}`);
		}
	}
	const visit = node => {
		if (ts.isQualifiedName(node)) wanted.delete(checker.getSymbolAtLocation(node.right));
		ts.forEachChild(node, visit);
	};
	sources.forEach(visit);
	return [...wanted.values()];
}

/*
	Runs the whole check. `declarationText` stands in for index.d.ts without touching the disk and
	`macrosText` for macros.d.ts, `rejectsOnly` leaves out the `_ok` files, and `only` every file but
	those it names; all four are for tools/mutate-types.mjs.
*/
export function checkTypes({ declarationText, macrosText, rejectsOnly = false, only } = {}) {
	const problems = [];
	const declarationProblems = [];
	const files = [];
	const result = { problems, declarationProblems, files };

	const found = fs.existsSync(folder) ? listFiles(folder).filter(file => key(file) !== key(configFile)) : [];
	const tests = found.filter(file => /_(ok|reject)\.ts$/.test(file)).sort();
	for (const file of found) {
		if (tests.includes(file)) continue;
		problems.push(`${relative(file)} is neither *_ok.ts nor *_reject.ts, so nothing says what it should do; rename or remove it`);
	}
	if (tests.length === 0) {
		problems.push(`no test files under ${relative(folder)}; a run that checks nothing must not pass`);
		return result;
	}

	const config = ts.getParsedCommandLineOfConfigFile(
		configFile,
		{ skipLibCheck: false, noEmit: true },
		{ ...ts.sys, onUnRecoverableConfigFileDiagnostic: one => problems.push(`${relative(configFile)}: ${message(one)}`) },
	);
	if (!config) return result;
	for (const one of config.errors) problems.push(`${relative(configFile)}: ${message(one)}`);

	const included = new Set(config.fileNames.map(key));
	for (const file of tests) {
		if (!included.has(key(file))) problems.push(`${relative(file)} is not covered by "include" in ${relative(configFile)}`);
	}
	if (rejectsOnly) config.fileNames = config.fileNames.filter(file => file.endsWith("_reject.ts"));
	if (only) config.fileNames = config.fileNames.filter(file => only.some(name => file.endsWith(`/${name}`)));

	const program = createProgram(config, declarationText, macrosText);
	for (const one of [...program.getOptionsDiagnostics(), ...program.getGlobalDiagnostics()]) {
		problems.push(`compiler options: ${message(one)}`);
	}

	const source = program.getSourceFile(declaration);
	if (source) {
		for (const [hidden] of source.text.matchAll(HIDES)) {
			declarationProblems.push(`${relative(declaration)} has ${hidden}, which hides its own diagnostics; remove it`);
		}
		for (const [line, got] of diagnose(program, source)) {
			for (const text of got) declarationProblems.push(`${relative(declaration)}:${line + 1} must type-check on its own; it says: ${text}`);
		}
	} else {
		declarationProblems.push(`${relative(declaration)} is not what the tests import; check "paths" in ${relative(configFile)}`);
	}
	for (const other of program.getSourceFiles()) {
		if (!/\/@rbxts\/netweave\//.test(other.fileName)) continue;
		problems.push(`${relative(other.fileName)} is an installed copy; the tests must see the working tree only`);
	}

	const okSources = [];
	for (const file of tests) {
		const test = program.getSourceFile(file);
		if (!test) continue;
		const name = relative(file);
		const own = [];
		const fail = text => own.push(text);
		for (const hidden of test.text.matchAll(HIDES)) {
			const { line } = test.getLineAndCharacterOfPosition(hidden.index);
			fail(`${name}:${line + 1} has ${hidden[0]}, which hides diagnostics; mark a line of a _reject file instead`);
		}
		const isOk = file.endsWith("_ok.ts");
		if (isOk) okSources.push(test);
		files.push({ name, problems: own, ...(isOk ? checkOk : checkReject)(name, test, program, fail) });
	}
	if (source && !rejectsOnly && !only) {
		for (const name of unusedNames(program, okSources)) {
			problems.push(`${name} is public and no _ok file writes it; annotate something with it`);
		}
	}
	return result;
}

function main() {
	const started = performance.now();
	const { problems, declarationProblems, files } = checkTypes();
	const row = (bad, name, rest) => console.log(`${bad.length === 0 ? "OK  " : "FAIL"}  ${name.padEnd(32)}  ${rest}`);

	if (files.length > 0) row(declarationProblems, relative(declaration), `${declarationProblems.length} problems`);
	for (const file of files) row(file.problems, file.name, file.summary);

	const all = [...problems, ...declarationProblems, ...files.flatMap(file => file.problems)];
	for (const text of all) console.log(`      ${text}`);

	const seconds = ((performance.now() - started) / 1000).toFixed(1);
	const rejected = files.flatMap(file => file.cases).filter(one => one.met).length;
	console.log(
		all.length === 0
			? `check-types: ${files.length} files, ${rejected} rejections, ${seconds}s`
			: `check-types: ${all.length} problems in ${files.length} files, ${seconds}s`,
	);
	process.exit(all.length === 0 ? 0 : 1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
