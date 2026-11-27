/*
	Builds packages/netweave-transformer and runs roblox-ts with and without it over the small projects
	in tests/transformer/src (PLAN-M1 T4).

	    node tools/check-transformer.mjs build           tsc, into packages/netweave-transformer/out
	    node tools/check-transformer.mjs contract        the macros the transformer compiles are the ones
	                                                     macros.d.ts declares, both ways
	    node tools/check-transformer.mjs load            (a) rbxtsc loads the transformer and runs it on every
	                                                     file, and the Luau is byte for byte a build without it
	    node tools/check-transformer.mjs originals       (b) the program's own errors, each once, where they are,
	                                                     those inside a macro's type argument too (criterion 5)
	    node tools/check-transformer.mjs versions        (c) the factory, called the way roblox-ts calls it, with
	                                                     versions and entries it has to refuse
	    node tools/check-transformer.mjs generated       a schema per row of D-5, as a macro and by hand: the
	                                                     same Luau, and the import the calls use
	    node tools/check-transformer.mjs refused         (X4) what the type of schema<T>() cannot refuse, each once
	    node tools/check-transformer.mjs macros          (e) the game of (d) builds with the transformer, and
	                                                     its Luau does not import the stub
	    node tools/check-transformer.mjs absent-compile  (d) the same game built without the transformer,
	    node tools/check-transformer.mjs absent-place        into a place,
	    node tools/check-transformer.mjs absent-play         which stops on its first line with the stub's error

	A fixture says on the line itself what a build of it reports there: `// expect: TS2322`, or
	`// expect: netweave <words of the message>`. A build that fails has to report each of those exactly
	once, and nothing else.

	roblox-ts takes node_modules from the folder of its tsconfig.json (PLAN-M0 D-11), so each build
	writes tsconfig.transformer.json to the root and deletes it afterwards. Everything else a build
	writes goes under tests/transformer/out/<build>. The stages follow tools/consumer.mjs: each begins by
	deleting what it and every stage that reads it write, deletes it again when it fails, and so cannot
	pass over what an older run left behind.
*/
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const at = (...parts) => path.join(root, ...parts);
const relative = file => path.relative(root, file).replaceAll("\\", "/");
const require = createRequire(import.meta.url);

const transformer = at("packages", "netweave-transformer");
const built = path.join(transformer, "out");
const tests = at("tests", "transformer");
const fixtures = path.join(tests, "src");
const out = path.join(tests, "out");
const tsconfig = at("tsconfig.transformer.json");
const installed = at("node_modules", "@rbxts", "netweave");
const cli = at("node_modules", "roblox-ts", "out", "CLI", "cli.js");

/* How a game turns the transformer on. The folder, so that what is loaded is what package.json `main` names. */
const PLUGINS = [{ transform: "./packages/netweave-transformer" }];

/* What macros.luau raises and what the transformer reports, said a second time so a change shows here. */
const STUB =
	'schema from @rbxts/netweave/macros needs rbxts-transformer-netweave, which did not run on this build: add { "transform": "rbxts-transformer-netweave" } to compilerOptions.plugins in tsconfig.json';

/* The rows of the D-5 table. tests/transformer/src/generated/shared/macro.ts has a schema for each. */
const ROWS = ["N1", "N2", "N3", "B1", "S1", "S2", "S3", "F1", "V1", "V2", "V3", "I1", "I2", "I3", "L1", "E1", "E2", "O1", "O2", "A1", "A2", "M1", "R1", "U1", "U2"];

const absent = path.join(out, "absent");
const absentPlace = path.join(absent, "absent.rbxl");

function fail(message) {
	throw new Error(message);
}

function listFiles(folder) {
	if (!fs.existsSync(folder)) return [];
	return fs
		.readdirSync(folder, { recursive: true, withFileTypes: true })
		.filter(entry => entry.isFile())
		.map(entry => path.join(entry.parentPath, entry.name));
}

function run(command, args) {
	const done = spawnSync(command, args, { cwd: root, encoding: "utf8" });
	if (done.error) fail(`${command} did not start: ${done.error.message}`);
	return { status: done.status, output: `${done.stdout}${done.stderr}`.replace(/\x1b\[[0-9;]*m/g, "").trimEnd() };
}

// Builds --------------------------------------------------------------------------------------------

/* Where each part of the game goes: what tests/consumer/default.project.json says, for one build. */
function rojoProject(folder) {
	const packages = path.relative(folder, at("node_modules", "@rbxts")).replaceAll("\\", "/");
	return {
		name: path.basename(folder),
		globIgnorePaths: ["**/package.json", "**/tsconfig.json"],
		tree: {
			$className: "DataModel",
			ServerScriptService: { TS: { $path: "game/server" } },
			ReplicatedStorage: {
				rbxts_include: {
					$path: "include",
					node_modules: { $className: "Folder", "@rbxts": { $path: packages } },
				},
				TS: { $path: "game/shared" },
			},
			StarterPlayer: { StarterPlayerScripts: { TS: { $path: "game/client" } } },
		},
	};
}

/* rbxtsc over tests/transformer/src/<fixture>, into tests/transformer/out/<name>. The consumer's options. */
function rbxtsc(fixture, name, plugins, extra = []) {
	const folder = path.join(out, name);
	const game = path.join(folder, "game");
	const project = path.join(folder, "default.project.json");
	fs.mkdirSync(folder, { recursive: true });
	fs.writeFileSync(project, JSON.stringify(rojoProject(folder), null, "\t"));

	const { config } = ts.readConfigFile(at("tsconfig.consumer.json"), ts.sys.readFile);
	const rootDir = relative(path.join(fixtures, fixture));
	Object.assign(config.compilerOptions, { rootDir, outDir: relative(game), baseUrl: rootDir, declaration: false, plugins });
	config.include = [rootDir];
	fs.writeFileSync(tsconfig, JSON.stringify(config, null, "\t"));
	try {
		const args = [cli, "build", "-p", tsconfig, "--type", "game", "--rojo", project, "--includePath", path.join(folder, "include")];
		return { ...run(process.execPath, [...args, ...extra]), game, project };
	} finally {
		fs.rmSync(tsconfig, { force: true });
	}
}

const sourcesOf = fixture => listFiles(path.join(fixtures, fixture)).filter(file => file.endsWith(".ts"));
const luauOf = game => listFiles(game).filter(file => file.endsWith(".luau"));

/* What rbxtsc printed, one diagnostic per entry: `file:line:column - error TS2322: ...` or no place at all. */
function diagnosticsOf(output) {
	const found = [];
	for (const line of output.split(/\r?\n/)) {
		const placed = /^(\S.*?):(\d+):\d+ - (error|warning|suggestion|message) TS(.+?): (.*)$/.exec(line);
		const placeless = /^(error|warning|suggestion|message) TS(.+?): (.*)$/.exec(line);
		if (placed) {
			const [, file, number, category, code, message] = placed;
			found.push({ file: file.replaceAll("\\", "/"), line: Number(number), category, code: code.trim(), message });
		} else if (placeless) {
			const [, category, code, message] = placeless;
			found.push({ file: "(no file)", line: 0, category, code: code.trim(), message });
		}
	}
	return found;
}

/* The `// expect: <code>` markers of a fixture. */
function expectedOf(fixture) {
	const found = [];
	for (const file of sourcesOf(fixture)) {
		fs.readFileSync(file, "utf8")
			.split(/\r?\n/)
			.forEach((text, index) => {
				const marker = /\/\/ expect: (\S+)(?: (.*\S))?\s*$/.exec(text);
				if (!marker) return;
				const code = marker[1].replace(/^TS/, "");
				if (code === "netweave" && marker[2] === undefined) fail(`${relative(file)}:${index + 1} expects netweave without saying what it says`);
				found.push({ file: relative(file), line: index + 1, code, words: marker[2] });
			});
	}
	if (found.length === 0) fail(`tests/transformer/src/${fixture} expects nothing, so nothing would be checked`);
	return found;
}

const where = one => `${one.file}:${one.line} TS${one.code}`;

/* Each expected diagnostic exactly once, as an error, and no other. */
function compare(found, expected, build) {
	const problems = [];
	for (const want of expected) {
		const count = found.filter(one => where(one) === where(want)).length;
		if (count !== 1) problems.push(`${where(want)} was reported ${count} times, where it has to be once`);
	}
	for (const one of found) {
		if (!expected.some(want => where(want) === where(one))) problems.push(`${where(one)} was reported and is not expected: ${one.message}`);
		else if (one.category !== "error") problems.push(`${where(one)} is a ${one.category}, where an error is expected`);
		else {
			const want = expected.find(other => where(other) === where(one));
			if (want.words !== undefined && !one.message.includes(want.words)) problems.push(`${where(one)} says "${one.message}", where "${want.words}" is expected`);
		}
	}
	if (problems.length > 0) fail(`${build.project ? relative(path.dirname(build.project)) : "the build"}:\n  ${problems.join("\n  ")}\n${build.output}`);
}

function expectFailure(build, fixture) {
	if (build.status === 0) fail(`rbxtsc built tests/transformer/src/${fixture} with exit 0, where it has to stop\n${build.output}`);
	const luau = luauOf(build.game);
	if (luau.length > 0) fail(`rbxtsc stopped on tests/transformer/src/${fixture} and still wrote ${relative(luau[0])}`);
}

function expectSuccess(build, fixture) {
	if (build.status !== 0) fail(`rbxtsc exited with ${build.status} on tests/transformer/src/${fixture}\n${build.output}`);
	const printed = diagnosticsOf(build.output);
	if (printed.length > 0) fail(`rbxtsc built tests/transformer/src/${fixture} and printed\n${build.output}`);
}

// Stages --------------------------------------------------------------------------------------------

function build() {
	const tsc = at("node_modules", "typescript", "bin", "tsc");
	const done = run(process.execPath, [tsc, "-p", relative(path.join(transformer, "tsconfig.json"))]);
	if (done.status !== 0) fail(`tsc exited with ${done.status}\n${done.output}`);
	const manifest = JSON.parse(fs.readFileSync(path.join(transformer, "package.json"), "utf8"));
	if (!fs.existsSync(path.join(transformer, manifest.main))) fail(`tsc wrote no ${manifest.main}, which package.json names as main`);
	return `${listFiles(built).length} files in ${relative(built)}`;
}

/*
	(a) roblox-ts only warns when it cannot load a transformer, and builds without it, so a build that
	passes says nothing. --writeTransformedFiles is the witness: roblox-ts writes <file>.transformed.ts
	for each file the transformers ran on, and only when one loaded.
*/
function load() {
	const bare = rbxtsc("plain", "plain-bare", []);
	const withIt = rbxtsc("plain", "plain", PLUGINS, ["--writeTransformedFiles"]);
	expectSuccess(bare, "plain");
	expectSuccess(withIt, "plain");

	const sources = sourcesOf("plain");
	const base = path.join(fixtures, "plain");
	for (const source of sources) {
		const witness = path.join(withIt.game, path.relative(base, source).replace(/\.ts$/, ".transformed.ts"));
		if (!fs.existsSync(witness)) fail(`${relative(witness)} is missing, so the transformer did not run on ${relative(source)}\n${withIt.output}`);
	}

	const names = game => luauOf(game).map(file => path.relative(game, file).replaceAll("\\", "/")).sort();
	const ours = names(withIt.game);
	if (ours.length !== sources.length || ours.join() !== names(bare.game).join()) {
		fail(`the builds wrote different Luau files: ${ours.join(", ")} and ${names(bare.game).join(", ")}`);
	}
	for (const name of ours) {
		if (!fs.readFileSync(path.join(withIt.game, name)).equals(fs.readFileSync(path.join(bare.game, name)))) {
			fail(`${name} is not the same with the transformer as without it`);
		}
	}
	return `${sources.length} sources, each transformed; ${ours.length} Luau files, byte for byte those of a build without it`;
}

/*
	(b) The transformer stops roblox-ts before it checks the program, so the program's errors are the
	transformer's to report (D-7). `typeerror` has errors in two files and nothing for the transformer;
	`mixed` has one, and a macro in another file, which is what stops the build. Each is also built
	without the transformer, for TypeScript's wording of the same errors.

	`argerror` has its errors inside the type arguments of macros (criterion 5): the case D-7 is for,
	because the calls that hold them are replaced, and the printed program puts them on other lines.
*/
function originals() {
	const told = [];
	for (const fixture of ["typeerror", "mixed", "argerror"]) {
		const expected = expectedOf(fixture);
		const own = expected.filter(one => one.code !== "netweave");
		const bare = rbxtsc(fixture, `${fixture}-bare`, []);
		expectFailure(bare, fixture);
		compare(diagnosticsOf(bare.output), own, bare);

		const withIt = rbxtsc(fixture, fixture, PLUGINS);
		expectFailure(withIt, fixture);
		const found = diagnosticsOf(withIt.output);
		compare(found, expected, withIt);
		for (const one of found.filter(one => one.code !== "netweave")) {
			const same = diagnosticsOf(bare.output).find(other => where(other) === where(one));
			if (same.message !== one.message) fail(`${where(one)} says "${one.message}", and TypeScript says "${same.message}"`);
		}
		told.push(`${fixture} ${expected.length}`);
	}
	return `each diagnostic once, where TypeScript puts it and as it words it (${told.join(", ")})`;
}

/* A stand-in for roblox-ts's createTransformerList.js: a file in a package that says it is roblox-ts `version`. */
function callerIn(version) {
	const folder = path.join(out, "versions", `roblox-ts-${version}`);
	fs.mkdirSync(path.join(folder, "out"), { recursive: true });
	fs.writeFileSync(path.join(folder, "package.json"), JSON.stringify({ name: "roblox-ts", version }));
	const file = path.join(folder, "out", "call.js");
	fs.writeFileSync(file, "module.exports = (factory, ...args) => factory(...args);\n");
	return require(file);
}

/*
	(c) The factory called directly, from callers that stand where roblox-ts does, with what roblox-ts
	passes or something else. Whatever it is given, it must not throw, and it must report what it was
	given with one diagnostic. The real rbxtsc refusing a version is the negative control in PLAN-M1.
*/
function versions() {
	let factory;
	try {
		factory = require(transformer).default;
	} catch (error) {
		fail(`loading ${relative(transformer)} threw, which roblox-ts would turn into a warning: ${error.message}`);
	}
	if (typeof factory !== "function") fail(`${relative(transformer)} has no default export that is a function`);

	const { config } = ts.readConfigFile(at("tsconfig.consumer.json"), ts.sys.readFile);
	const rootDir = relative(path.join(fixtures, "plain"));
	Object.assign(config.compilerOptions, { rootDir, baseUrl: rootDir, noEmit: true, declaration: false });
	delete config.compilerOptions.outDir;
	const { options, errors } = ts.convertCompilerOptionsFromJson(config.compilerOptions, root);
	if (errors.length > 0) fail(ts.flattenDiagnosticMessageText(errors[0].messageText, "\n"));
	const program = ts.createProgram(sourcesOf("plain"), options);
	const files = program.getSourceFiles().filter(file => !file.isDeclarationFile);

	const at300 = callerIn("3.0.0");
	const at301 = callerIn("3.0.1");
	const at310 = callerIn("3.1.0");
	const version = value => Object.create(ts, { version: { value } });
	const needs = "rbxts-transformer-netweave needs TypeScript 5.5.3 and roblox-ts 3.0.0 exactly, and this build runs";
	const plain = { transform: "rbxts-transformer-netweave" };
	const wrongType = /^rbxts-transformer-netweave is a program transformer: its tsconfig plugins entry takes no "type"/;

	const cases = [
		{ name: "the versions it is made for", call: () => at300(factory, program, plain, { ts }), expect: [] },
		{ name: "TypeScript 5.5.4", call: () => at300(factory, program, plain, { ts: version("5.5.4") }), expect: [`${needs} TypeScript 5.5.4 and roblox-ts 3.0.0.`] },
		{ name: "roblox-ts 3.0.1", call: () => at301(factory, program, plain, { ts }), expect: [`${needs} TypeScript 5.5.3 and roblox-ts 3.0.1.`] },
		{ name: "both wrong", call: () => at310(factory, program, plain, { ts: version("5.6.0") }), expect: [`${needs} TypeScript 5.6.0 and roblox-ts 3.1.0.`] },
		{
			name: "a caller that is not roblox-ts",
			call: () => factory(program, plain, { ts }),
			expect: [new RegExp(`^${needs} TypeScript 5\\.5\\.3 and roblox-ts none \\(the transformer was called from file:///.*/tools/check-transformer\\.mjs, which is not part of roblox-ts\\)`)],
		},
		{ name: '"type": "checker", which passes no TypeScript', call: () => at300(factory, program.getTypeChecker(), plain), expect: [wrongType] },
		{ name: '"type": "config"', call: () => at300(factory, plain), expect: [wrongType] },
		{ name: '"type": "raw"', raw: true, expect: [wrongType] },
		{ name: "an unknown key", call: () => at300(factory, program, { ...plain, rojoo: "x" }, { ts }), expect: [/does not know "rojoo" in its tsconfig plugins entry; it knows "transform", "import", "rojo"$/] },
		{ name: "rojo that is not a path", call: () => at300(factory, program, { ...plain, rojo: 1 }, { ts }), expect: [/"rojo" in its tsconfig plugins entry has to be the path of a Rojo project file$/] },
		{ name: "rojo, the key Phase 3 reads", call: () => at300(factory, program, { ...plain, rojo: "default.project.json" }, { ts }), expect: [] },
		{ name: "a ts that is not TypeScript", call: () => at300(factory, program, plain, { ts: {} }), expect: [/^rbxts-transformer-netweave (needs|failed)/] },
	];

	const problems = [];
	for (const one of cases) {
		let diagnostics;
		try {
			if (one.raw) {
				/* roblox-ts calls a raw factory with the transformation context, from inside ts.transformNodes. */
				diagnostics = ts.transform(files, [context => at300(factory, context, program, plain)], options).diagnostics ?? [];
			} else {
				diagnostics = ts.transform(files, [one.call()], options).diagnostics ?? [];
			}
		} catch (error) {
			problems.push(`${one.name}: threw ${error.stack}`);
			continue;
		}
		const texts = diagnostics.map(diagnostic => ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"));
		const matches = (want, text) => (typeof want === "string" ? text.startsWith(want) : want.test(text));
		if (texts.length !== one.expect.length || !one.expect.every((want, index) => matches(want, texts[index]))) {
			problems.push(`${one.name}: reported ${texts.length === 0 ? "nothing" : texts.map(text => `"${text}"`).join(", ")}`);
		} else if (diagnostics.some(diagnostic => diagnostic.category !== ts.DiagnosticCategory.Error)) {
			problems.push(`${one.name}: reported something that is not an error`);
		}
	}
	if (problems.length > 0) fail(problems.join("\n"));
	return `${cases.length} calls, none threw, each reported what it was given`;
}

/* What macros.d.ts exports as values: the macros `contract` holds the transformer to. */
function declaredMacros() {
	const file = at("packages", "netweave", "macros.d.ts");
	const { config } = ts.readConfigFile(at("tests", "types", "tsconfig.json"), ts.sys.readFile);
	const { options } = ts.convertCompilerOptionsFromJson(config.compilerOptions, at("tests", "types"));
	const program = ts.createProgram([file], { ...options, noEmit: true });
	const checker = program.getTypeChecker();
	const module = checker.getSymbolAtLocation(program.getSourceFile(file));
	if (module === undefined) fail(`${relative(file)} is not a module`);
	return checker
		.getExportsOfModule(module)
		.filter(symbol => symbol.flags & ts.SymbolFlags.Value)
		.map(symbol => symbol.name)
		.sort();
}

/* Both ways: a macro declared and not compiled ships the stub, and one compiled and not declared is dead. */
function contract() {
	const compiled = require(transformer).MACROS;
	if (!Array.isArray(compiled)) fail(`${relative(transformer)} exports no MACROS list`);
	const declared = declaredMacros();
	const problems = [
		...declared.filter(name => !compiled.includes(name)).map(name => `macros.d.ts declares ${name}, which the transformer does not compile`),
		...compiled.filter(name => !declared.includes(name)).map(name => `the transformer compiles ${name}, which macros.d.ts does not declare`),
	];
	if (problems.length > 0) fail(problems.join("\n"));
	return `${declared.join(", ")}: declared and compiled`;
}

/* A Luau file without its comments, which roblox-ts carries over from the TypeScript. */
function code(file) {
	return fs
		.readFileSync(file, "utf8")
		.replace(/--\[\[[\s\S]*?\]\]/g, "")
		.split(/\r?\n/)
		.filter(line => line.trim() !== "" && !line.trimStart().startsWith("--"));
}

/*
	Every row of D-5 as a macro (macro.ts) and by hand (hand.ts): the Luau of the two is the same line for
	line, which is what makes the macro's output code a game could have written (D-2). The other files
	are the import the calls use: a `types` import reused when every call sees it (whole.ts, macro.ts),
	and otherwise one added under a name the file does not use (fresh.ts, shadow.ts).
*/
function generated() {
	const withIt = rbxtsc("generated", "generated", PLUGINS, ["--writeTransformedFiles"]);
	expectSuccess(withIt, "generated");
	const shared = path.join(withIt.game, "shared");
	const source = fs.readFileSync(path.join(fixtures, "generated", "shared", "macro.ts"), "utf8").replaceAll("\r\n", "\n");
	const missing = ROWS.filter(row => !source.includes(`// ${row}\n`));
	if (missing.length > 0) fail(`macro.ts has no schema for ${missing.join(", ")}`);

	const macro = code(path.join(shared, "macro.luau"));
	const hand = code(path.join(shared, "hand.luau"));
	const differ = [];
	for (let index = 0; index < Math.max(macro.length, hand.length); index++) {
		if (macro[index] !== hand[index]) differ.push(`  macro: ${macro[index] ?? "(nothing)"}\n  hand:  ${hand[index] ?? "(nothing)"}`);
	}
	if (differ.length > 0) fail(`macro.luau is not hand.luau:\n${differ.slice(0, 10).join("\n")}`);

	for (const file of luauOf(withIt.game)) {
		if (fs.readFileSync(file, "utf8").includes('"macros"')) fail(`${relative(file)} imports the stub of the macros`);
	}
	const binding = (name, want) => {
		const found = code(path.join(shared, `${name}.luau`))
			.filter(line => line.includes("TS.import(") && line.endsWith('"netweave").types'))
			.map(line => /^local (\S+) = /.exec(line)?.[1]);
		if (found.join() !== want) fail(`${name}.luau takes types as ${found.join(", ") || "nothing"}, where it has to be ${want}`);
	};
	binding("macro", "t");
	binding("whole", "t");
	binding("fresh", "netweaveTypes1");
	binding("shadow", "t,netweaveTypes");
	const transformed = fs.readFileSync(path.join(shared, "macro.transformed.ts"), "utf8");
	if (!transformed.includes('as unknown as import("@rbxts/netweave").Type<Equip>')) fail("macro.transformed.ts does not keep the type of schema<Equip>()");
	return `${ROWS.length} rows, ${macro.length} lines of Luau the same as by hand; types reused in 2 files, added in 2`;
}

/* (X4) Each use the type cannot refuse is refused by the build, once, on its line. */
function refused() {
	const withIt = rbxtsc("refused", "refused", PLUGINS);
	expectFailure(withIt, "refused");
	const expected = expectedOf("refused");
	compare(diagnosticsOf(withIt.output), expected, withIt);
	return `${expected.length} refusals, each once where it is`;
}

/* (e) The game absent-* plays, built with the transformer: it builds, and nothing requires the stub. */
function macros() {
	const withIt = rbxtsc("macros", "macros", PLUGINS);
	expectSuccess(withIt, "macros");
	const schemas = fs.readFileSync(path.join(withIt.game, "shared", "schemas.luau"), "utf8");
	if (schemas.includes('"macros"')) fail(`schemas.luau still imports the macros:\n${schemas}`);
	if (!schemas.includes("netweaveTypes.u8")) fail(`schemas.luau does not hold types.u8:\n${schemas}`);
	return "built, and schemas.luau holds types.u8 where the macro was, with no import of the stub";
}

function compileAbsent() {
	const bare = rbxtsc("macros", "absent", []);
	expectSuccess(bare, "macros");
	const luau = luauOf(bare.game);
	if (luau.length !== sourcesOf("macros").length) fail(`${sourcesOf("macros").length} sources became ${luau.length} Luau files`);
	return `${luau.length} Luau files, built without the transformer`;
}

function placeAbsent() {
	const done = run("rojo", ["build", path.join(absent, "default.project.json"), "--output", absentPlace]);
	if (done.status !== 0) fail(`rojo exited with ${done.status}\n${done.output}`);
	return `${relative(absentPlace)}, ${fs.statSync(absentPlace).size} bytes`;
}

/*
	(d) Criterion 6: the game stops on its first line, the one that imports the macro, with the stub's
	error at that line of the game, on the server and on each client.
*/
function playAbsent() {
	const expected = path.join(absent, "expected.json");
	fs.writeFileSync(expected, JSON.stringify({ server: 1, Alice: 1, Bob: 1 }));
	const done = run("lune", ["run", "tools/place", relative(absentPlace), relative(expected), relative(path.join(absent, "signature.txt"))]);
	if (done.status === 0) fail(`the place played through, where it has to stop on the stub\n${done.output}`);

	/* The line of the compiled module that imports the macros: its first after the runtime's own. */
	const compiled = fs.readFileSync(path.join(absent, "game", "shared", "schemas.luau"), "utf8").split(/\r?\n/);
	const statements = compiled.map((text, index) => ({ text, line: index + 1 })).filter(({ text }) => text !== "" && !text.startsWith("--"));
	if (!/^local TS = /.test(statements[0]?.text ?? "") || !statements[1]?.text.includes('"macros"')) {
		fail(`schemas.luau does not import the macros first, so the place does not test its first line:\n${compiled.join("\n")}`);
	}
	const line = statements[1].line;

	const problems = [];
	const raised = done.output.split(/\r?\n/).filter(text => text.startsWith("FAILED ") && text.includes("a thread raised"));
	for (const side of ["server", "Alice", "Bob"]) {
		/* "runtime error: " is lune's, on what coroutine.resume returns; the engine's message starts at the place. */
		const want = `FAILED ${side}: a thread raised: runtime error: ReplicatedStorage.TS.schemas:${line}: ${STUB}`;
		const mine = raised.filter(text => text.startsWith(`FAILED ${side}: `));
		if (mine.length !== 1 || mine[0] !== want) problems.push(`${side} has to raise once, with\n    ${want}\n  and raised ${mine.length === 0 ? "nothing" : mine.join("\n    ")}`);
	}
	for (const later of ["schemas: before the first macro", "after the schemas"]) {
		if (done.output.includes(later)) problems.push(`"${later}" was printed, so the game ran past the import`);
	}
	if (problems.length > 0) fail(`${problems.join("\n")}\n${done.output}`);
	return `server, Alice and Bob each stopped at ReplicatedStorage.TS.schemas:${line}, the import, with the stub's error`;
}

/* In order. `needs` is what has to be there, `makes` what it writes. */
const STAGES = [
	{ name: "build", needs: [], makes: [built], work: build },
	{ name: "contract", needs: [built], makes: [], work: contract },
	{ name: "load", needs: [built, installed], makes: [path.join(out, "plain"), path.join(out, "plain-bare")], work: load },
	{
		name: "originals",
		needs: [built, installed],
		makes: ["typeerror", "typeerror-bare", "mixed", "mixed-bare", "argerror", "argerror-bare"].map(name => path.join(out, name)),
		work: originals,
	},
	{ name: "versions", needs: [built], makes: [path.join(out, "versions")], work: versions },
	{ name: "generated", needs: [built, installed], makes: [path.join(out, "generated")], work: generated },
	{ name: "refused", needs: [built, installed], makes: [path.join(out, "refused")], work: refused },
	{ name: "macros", needs: [built, installed], makes: [path.join(out, "macros")], work: macros },
	{ name: "absent-compile", needs: [installed], makes: [absent], work: compileAbsent },
	{ name: "absent-place", needs: [path.join(absent, "game")], makes: [absentPlace], work: placeAbsent },
	{ name: "absent-play", needs: [absentPlace], makes: [], work: playAbsent },
];

/* The stage and every later one that reads, however indirectly, what it writes. */
function readersOf(index) {
	const written = new Set(STAGES[index].makes);
	const found = [STAGES[index]];
	for (const later of STAGES.slice(index + 1)) {
		if (later.needs.some(file => written.has(file) || [...written].some(made => file.startsWith(made + path.sep)))) {
			found.push(later);
			for (const file of later.makes) written.add(file);
		}
	}
	return found;
}

function main() {
	const index = STAGES.findIndex(stage => stage.name === process.argv[2]);
	if (index === -1 || process.argv.length > 3) {
		console.error(`check-transformer: takes one of ${STAGES.map(stage => stage.name).join(", ")}`);
		process.exit(1);
	}
	const stage = STAGES[index];
	const clear = () => {
		for (const { makes } of readersOf(index)) {
			for (const file of makes) fs.rmSync(file, { recursive: true, force: true });
		}
		fs.rmSync(tsconfig, { force: true });
	};
	try {
		clear();
		for (const file of stage.needs) {
			if (fs.existsSync(file)) continue;
			const maker = file === installed ? "consumer.mjs pack" : `check-transformer.mjs ${STAGES.find(other => other.makes.some(made => file === made || file.startsWith(made + path.sep))).name}`;
			fail(`${relative(file)} is missing; run \`node tools/${maker}\` first, and if it ran, it failed`);
		}
		console.log(`${stage.name}: ${stage.work()}`);
	} catch (error) {
		clear();
		console.error(`check-transformer ${stage.name}: ${error.message}`);
		process.exit(1);
	}
}

main();
