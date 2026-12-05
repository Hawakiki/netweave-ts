/*
	Builds packages/netweave-transformer and runs roblox-ts with and without it over the small projects
	in tests/transformer/src (PLAN-M1 T4).

	    node tools/check-transformer.mjs build           tsc, into packages/netweave-transformer/out
	    node tools/check-transformer.mjs contract        the macros the transformer compiles are the ones
	                                                     macros.d.ts declares, both ways; and the keys hints.ts
	                                                     says a class needs, and takes as a number or a boolean,
	                                                     are the ones index.d.ts declares, both ways
	    node tools/check-transformer.mjs load            (a) rbxtsc loads the transformer and runs it on every
	                                                     file; a script that does not load netweave and every
	                                                     module are byte for byte a build without it, and a
	                                                     script that does differs by what it imports first
	    node tools/check-transformer.mjs originals       (b) the program's own errors, each once, where they are,
	                                                     those inside a macro's type argument too (criterion 5)
	    node tools/check-transformer.mjs versions        (c) the factory, called the way roblox-ts calls it, with
	                                                     versions and entries it has to refuse, and places.ts's
	                                                     Rojo resolver against fromPath (also alone: rojo)
	    node tools/check-transformer.mjs generated       a schema per row of D-5, as a macro and by hand: the
	                                                     same Luau, and the import the calls use
	    node tools/check-transformer.mjs refused         (X4) what the type of schema<T>() cannot refuse, each once
	    node tools/check-transformer.mjs declared        (X1 to X3, N1) declarations and configurations the build
	                                                     cannot load in time on both sides, each once
	    node tools/check-transformer.mjs hints           a misspelt key, a mishandled handler, and a declaration
	                                                     without a key it needs or with a value of the wrong kind:
	                                                     TypeScript's error as a build without the transformer
	                                                     words it, and after it the line of hints.ts, in the
	                                                     message category
	    node tools/check-transformer.mjs limits          (N2) unreliable channels that can be over the limit, and
	                                                     under each what takes the bytes and the bound that fits
	    node tools/check-transformer.mjs limits-play     that bound against the runtime: tests/transformer/edge,
	                                                     in Luau, sends at it and is refused one past it
	    node tools/check-transformer.mjs costless        a list or a map that counts entries which cost nothing,
	                                                     and a map or a set keyed by what is not a key, both of
	                                                     which the runtime raises on: an error each, where it is
	                                                     written, and none for the ones that look alike
	    node tools/check-transformer.mjs costless-play   those rules against the runtime: a game makes a channel
	                                                     of each schema, map and set of the fixture, and the
	                                                     runtime raises on the ones the build refused, for the
	                                                     same reason, and on no other
	    node tools/check-transformer.mjs unused          (N3) channels not used from both ends: a warning each,
	                                                     the build goes on, and none for what cannot be followed
	    node tools/check-transformer.mjs partial         (P) a script a later build does not compile again, though
	                                                     what it should import first changed: a warning
	    node tools/check-transformer.mjs macros          (e) the game of (d) builds with the transformer, and
	                                                     its Luau does not import the stub
	    node tools/check-transformer.mjs absent-compile  (d) the same game built without the transformer,
	    node tools/check-transformer.mjs absent-place        into a place,
	    node tools/check-transformer.mjs absent-play         which stops on its first line with the stub's error
	    node tools/check-transformer.mjs wire-compile    a game no file of which imports its settings or one of
	    node tools/check-transformer.mjs wire-place          its declarations, into a place,
	    node tools/check-transformer.mjs wire-play           where both were loaded first all the same (D-4, N1),
	                                                         and a packet at the limit is as long as the build said
	    node tools/check-transformer.mjs sizes           (N2) every schema the build can read in tests/consumer,
	                                                     tests/consumer-macro and that game: the size it works
	                                                     out is the one nw.signature() printed when it was played
	    node tools/check-transformer.mjs race-compile    (T6) tests/studio built with the transformer,
	    node tools/check-transformer.mjs race-place          into a place,
	    node tools/check-transformer.mjs race-play           which wins the race of PLAN-M0 S3 in the one order
	                                                         that loses it (tools/place.luau --race),
	    node tools/check-transformer.mjs race-bare           and tests/studio/studio.rbxl, built without, loses
	    node tools/check-transformer.mjs studio-macro-bare
	                                                     (M1-S1) tests/studio-macro, the place for the Studio
	                                                     check, built without the transformer: it does not play
	    node tools/check-transformer.mjs watch           (P) `rbxtsc -w` itself: a module that declares is added,
	                                                     and each script is warned of until it is compiled again
	    node tools/check-transformer.mjs init            `npx rbxts-transformer-netweave init` (cli.ts) over the
	                                                     tsconfig.json files of tests/init, twice, and over
	                                                     packages of other versions
	    node tools/check-transformer.mjs init-build      the project of `npm create roblox-ts` through the
	                                                     installed init, then built by rbxtsc

	A fixture says on the line itself what a build of it reports there: `// expect: TS2322`, or
	`// expect: netweave <words of the message>` for an error of the transformer and `// warn: netweave
	<words>` for a warning. A build has to report each of those exactly once, and nothing else.

	What is printed under a diagnostic of the transformer is held too, wherever one is compared
	(printedShape): its link to the reference is the last line under it, at the tag of the transformer's
	version, and a sentence that names another place shows that place as a second code frame (PLAN-M4
	D-1, D-5). `unused` and `handlers-heard` hold the line of the "unused" setting to the first diagnostic
	that setting decides (D-4).

	roblox-ts takes node_modules from the folder of its tsconfig.json (PLAN-M0 D-11), so each build
	writes tsconfig.transformer.<build>.json to the root and deletes it afterwards. Everything else a
	build writes goes under tests/transformer/out/<build>. The stages follow tools/consumer.mjs: each
	begins by deleting what it and every stage that reads it write, deletes it again when it fails, and
	so cannot pass over what an older run left behind.

	scripts/check.ps1 runs stages at the same time, so no two of them write the same path: a build is
	named for its folder, which one stage makes, and its tsconfig carries that name.
*/
import { spawn, spawnSync } from "node:child_process";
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
/* The tsconfig of one build: in the root, where roblox-ts looks for node_modules, and that build's alone. */
const tsconfigOf = name => at(`tsconfig.transformer.${name}.json`);
const installed = at("node_modules", "@rbxts", "netweave");
const cli = at("node_modules", "roblox-ts", "out", "CLI", "cli.js");

/* What tools/consumer.mjs makes and stages here read. Each says which of its stages to run. */
const studio = at("tests", "studio");
const studioPlace = path.join(studio, "studio.rbxl");
const consumerSignature = at("tests", "consumer", "out", "signature.txt");
const macroSignature = at("tests", "consumer-macro", "out", "signature.txt");
const ELSEWHERE = new Map([
	[installed, "consumer.mjs pack"],
	[studioPlace, "consumer.mjs studio-place"],
	[consumerSignature, "consumer.mjs play"],
	[macroSignature, "consumer.mjs macro-play"],
]);

/* What macros.luau raises and what the transformer reports, said a second time so a change shows here. */
const STUB =
	'schema from @rbxts/netweave/macros needs rbxts-transformer-netweave, which did not run on this build: add { "transform": "rbxts-transformer-netweave" } to compilerOptions.plugins in tsconfig.json';

/* The rows of the D-5 table. tests/transformer/src/generated/shared/macro.ts has a schema for each. */
const ROWS = ["N1", "N2", "N3", "B1", "S1", "S2", "S3", "F1", "V1", "V2", "V3", "I1", "I2", "I3", "L1", "E1", "E2", "O1", "O2", "A1", "A2", "M1", "R1", "U1", "U2"];

const absent = path.join(out, "absent");
const absentPlace = path.join(absent, "absent.rbxl");
const wire = path.join(out, "wire");
const wirePlace = path.join(wire, "wire.rbxl");
const wireSignature = path.join(wire, "signature.txt");
const race = path.join(out, "race");
const racePlace = path.join(race, "race.rbxl");
const studioMacro = at("tests", "studio-macro");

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

/*
	The stage that is running. Other stages run beside it, each deleting what it makes before it starts and
	when it fails, so what a stage writes has to be under what it makes itself and nowhere else.
*/
let running;

function own(folder) {
	const mine = running.makes.some(made => folder === made || folder.startsWith(made + path.sep));
	if (!mine) fail(`${running.name} writes to ${relative(folder)}, which it does not make: a stage that runs beside it may delete or read that`);
	return folder;
}

/* The folder of a build, with the Rojo project that places what it compiles. */
function buildFolder(name) {
	const folder = own(path.join(out, name));
	const project = path.join(folder, "default.project.json");
	fs.mkdirSync(folder, { recursive: true });
	fs.writeFileSync(project, JSON.stringify(rojoProject(folder), null, "\t"));
	return { folder, project, game: path.join(folder, "game") };
}

/* The consumer's compiler options, over one folder of sources. */
function optionsFor(source, game) {
	const { config } = ts.readConfigFile(at("tsconfig.consumer.json"), ts.sys.readFile);
	const rootDir = relative(source);
	Object.assign(config.compilerOptions, { rootDir, outDir: relative(game), baseUrl: rootDir, declaration: false });
	config.include = [rootDir];
	return config;
}

/*
	How a game turns the transformer on. The folder, so that what is loaded is what package.json `main`
	names; and the Rojo project by name, because these builds pass theirs to rbxtsc with --rojo, which a
	transformer is not told.
*/
const pluginsFor = (project, settings = {}) => [{ transform: "./packages/netweave-transformer", rojo: relative(project), ...settings }];

/*
	rbxtsc over tests/transformer/src/<fixture>, or over `source`, into tests/transformer/out/<name>.
	`withIt` is false for a build without the transformer, true for one with it, or the settings to
	give it.
*/
function rbxtsc(fixture, name, withIt, extra = [], source = path.join(fixtures, fixture)) {
	const { folder, project, game } = buildFolder(name);
	const config = optionsFor(source, game);
	const tsconfig = tsconfigOf(name);
	config.compilerOptions.plugins = withIt === false ? [] : pluginsFor(project, withIt === true ? {} : withIt);
	fs.writeFileSync(tsconfig, JSON.stringify(config, null, "\t"));
	try {
		const args = [cli, "build", "-p", tsconfig, "--type", "game", "--rojo", project, "--includePath", path.join(folder, "include")];
		return { ...run(process.execPath, [...args, ...extra]), game, project, folder };
	} finally {
		fs.rmSync(tsconfig, { force: true });
	}
}

const sourcesOf = fixture => listFiles(path.join(fixtures, fixture)).filter(file => file.endsWith(".ts"));
const luauOf = game => listFiles(game).filter(file => file.endsWith(".luau"));

/*
	What rbxtsc printed, one diagnostic per entry: `file:line:column - error TS2322: ...` or no place at all.

	With each, the rest of what was printed of it. `under` is the lines of its chain, which TypeScript
	prints two spaces in right under the first line: for a diagnostic of the transformer its notes and
	then its link (diagnostics.ts). `related` is the places of its related information, each printed
	after the code frame as a second one: the place two spaces in, the frame, and the words that say
	what the place is four spaces in.
*/
function diagnosticsOf(output) {
	const found = [];
	let current;
	let chain = false;
	let place;
	for (const line of output.split(/\r?\n/)) {
		const placed = /^(\S.*?):(\d+):\d+ - (error|warning|suggestion|message) TS(.+?): (.*)$/.exec(line);
		const placeless = /^(error|warning|suggestion|message) TS(.+?): (.*)$/.exec(line);
		if (placed || placeless) {
			const [file, number, category, code, message] = placed ? placed.slice(1) : ["(no file)", 0, ...placeless.slice(1)];
			current = { file: file.replaceAll("\\", "/"), line: Number(number), category, code: code.trim(), message, under: [], related: [] };
			found.push(current);
			[chain, place] = [true, undefined];
			continue;
		}
		if (current === undefined) continue;
		if (chain) {
			if (/^ {2}\S/.test(line)) current.under.push(line.slice(2));
			else chain = false;
			continue;
		}
		const elsewhere = /^ {2}(\S.*?):(\d+):\d+$/.exec(line);
		if (elsewhere) {
			place = { file: elsewhere[1].replaceAll("\\", "/"), line: Number(elsewhere[2]), words: undefined };
			current.related.push(place);
		} else if (place !== undefined && /^ {4}\S/.test(line)) {
			/* The line of source comes first and the words last, so the last line of this indent is the words. */
			place.words = line.slice(4);
		}
	}
	return found;
}

/* What the transformer's package.json says its version is: the tag its diagnostics link to. */
const VERSION = JSON.parse(fs.readFileSync(path.join(transformer, "package.json"), "utf8")).version;
/* The last line under each of the transformer's diagnostics: the page at the tag of its own version, and a fixed name of the page. */
const LINK = new RegExp(`^see https://github\\.com/Hawakiki/netweave-ts/blob/v${VERSION.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/docs/reference/build-diagnostics\\.md#[a-z][a-z0-9-]*$`);

/*
	The sentences that name another place, the places each names, and the words under the second code
	frame that shows one (PLAN-M4 D-5). A place is a file, or a file and a line.
*/
const ELSEWHERE_SAID = [
	{ name: "two handlers", sentence: /^(\S+) is given a handler here and at (.+?)\. A channel has one/, places: said => said[2].split(" and "), words: (said, count) => `${count === 1 ? "the other" : "another"} handler of ${said[1]}` },
	{ name: "two namespaces", sentence: /^the namespace "(.+?)" is declared here and in (.+?)\. A channel id/, places: said => said[2].split(" and "), words: (said, count) => `${count === 1 ? "the other" : "another"} namespace "${said[1]}"` },
	{ name: "two configurations", sentence: /^(\S+) configures netweave when it loads too/, places: said => [said[1]], words: () => "the other nw.configure" },
	{ name: "a declaration loaded first", sentence: /^this module configures netweave and loads (\S+), which declares a namespace/, places: said => [said[1]], words: () => "the declaration that runs first" },
	{ name: "a declaration written first", sentence: /^nw\.configure comes after nw\.namespace\(/, places: (_, one) => [one.file], words: () => "the declaration that runs first" },
	{ name: "the module that sets the limit", sentence: /^\S+ is unreliable and a value of it can be \d+ bytes on the wire, over the \d+ an unreliable packet may be, which (\S+) sets as limits\.unreliableBytes\./, places: said => [said[1]], words: () => "where the limit is set" },
];

/*
	How each diagnostic of the transformer is printed, whatever it says: the link is the last line under
	it and no other line is one, and when its sentence names other places, each is shown as a second
	code frame with the words that say what it is, and nothing else is shown so. Gives the names of the
	sentences it met, for a stage to hold to what its fixture has.
*/
function printedShape(found) {
	const problems = [];
	const met = [];
	for (const one of found.filter(one => one.code === "netweave")) {
		const links = one.under.filter(line => LINK.test(line)).length;
		if (links !== 1 || !LINK.test(one.under.at(-1) ?? "")) problems.push(`${where(one)} has to end with its link to the reference, at v${VERSION}, and under it is printed: ${one.under.join(" | ") || "nothing"}`);
		const rule = ELSEWHERE_SAID.find(other => other.sentence.test(one.message));
		const shown = one.related.map(place => `${place.file}:${place.line} "${place.words}"`).join(", ") || "nothing";
		if (rule === undefined) {
			if (one.related.length > 0) problems.push(`${where(one)} shows ${shown} as a second code frame, and its sentence is not one of those known to name another place: ${one.message}`);
			continue;
		}
		met.push(rule.name);
		const said = rule.sentence.exec(one.message);
		const places = rule.places(said, one);
		const words = rule.words(said, places.length);
		const left = [...one.related];
		for (const place of places) {
			const index = left.findIndex(other => (other.file === place || `${other.file}:${other.line}` === place) && other.words === words);
			if (index === -1) problems.push(`${where(one)} names ${place} in its sentence, and has to show it as a second code frame with "${words}" under it; it shows ${shown}`);
			else left.splice(index, 1);
		}
		if (left.length > 0) problems.push(`${where(one)} shows ${shown}, which is more than the ${places.length} its sentence names`);
	}
	return { problems, met };
}

/*
	The stage's fixture has each of `names`, so that a sentence that stopped being printed cannot pass
	for a second frame that is there; and one of its diagnostics names two other places, which are the
	words "another" in place of "the other".
*/
function expectElsewhere(build, names) {
	const found = diagnosticsOf(build.output);
	const { met } = printedShape(found);
	const missing = names.filter(name => !met.includes(name));
	const folder = relative(path.dirname(build.project));
	if (missing.length > 0) fail(`${folder} printed no diagnostic of ${missing.join(", ")}, each of which names another place and shows it\n${build.output}`);
	if (!found.some(one => one.related.length > 1)) fail(`${folder} printed no diagnostic that shows two other places, so nothing shows three of one name\n${build.output}`);
	return names.length;
}

/* The line that says where "unused" stands, by what the plugins entry gives (index.ts unusedLine, PLAN-M4 D-4). */
const SETTING = {
	default: '"unused" is "warn" by default; "off" turns these off, "error" stops the build on them',
	warn: '"unused" is "warn" in the tsconfig plugins entry; "off" turns these off, "error" stops the build on them',
	error: '"unused" is "error" in the tsconfig plugins entry; "warn" lets the build go on',
};

/*
	`under` is, for each diagnostic that "unused" decides and in the order a build reports them, the
	lines under its message. The first has the line of the setting between its message and its link,
	and each of the others has its link alone: said once, as the first of them all.
*/
function expectSettingLine(under, setting, what) {
	const problems = [];
	if (under.length < 2) problems.push(`only ${under.length} diagnostics, so nothing shows that the line is not under every one`);
	under.forEach((lines, index) => {
		const wanted = index === 0 ? [SETTING[setting]] : [];
		const notes = lines.slice(0, -1);
		if (!LINK.test(lines.at(-1) ?? "") || notes.join("\n") !== wanted.join("\n")) {
			problems.push(`diagnostic ${index + 1} has to have ${index === 0 ? `the line \`${wanted[0]}\` and then its link` : "its link alone"} under it, and has: ${lines.join(" | ") || "nothing"}`);
		}
	});
	if (problems.length > 0) fail(`${what}:\n  ${problems.join("\n  ")}`);
}

/* The lines under the message of a diagnostic the factory returned, as diagnosticsOf gives them for one that was printed. */
const underOf = diagnostic => textOf(diagnostic).split("\n").slice(1).map(line => line.replace(/^ {2}/, ""));

/*
	The `// expect: <code>`, `// warn: <code>` and `// note: netweave <words>` markers of a fixture. A note
	is the line the build adds after an error of TypeScript's (hints.ts), in the message category, so a
	line can carry an `expect` and then a `note`.
*/
const CATEGORIES = { expect: "error", warn: "warning", note: "message" };

function expectedOf(fixture) {
	const found = [];
	for (const file of sourcesOf(fixture)) {
		fs.readFileSync(file, "utf8")
			.split(/\r?\n/)
			.forEach((text, index) => {
				for (const marker of text.matchAll(/\/\/ (expect|warn|note): (\S+)(?: (?!\/\/ (?:expect|warn|note): )(.*?\S))?\s*(?=\/\/ (?:expect|warn|note): |$)/g)) {
					const code = marker[2].replace(/^TS/, "");
					if (code === "netweave" && marker[3] === undefined) fail(`${relative(file)}:${index + 1} expects netweave without saying what it says`);
					if (marker[1] === "note" && code !== "netweave") fail(`${relative(file)}:${index + 1} notes ${code}, and only netweave adds a note`);
					found.push({ file: relative(file), line: index + 1, code, words: marker[3], category: CATEGORIES[marker[1]] });
				}
			});
	}
	if (found.length === 0) fail(`tests/transformer/src/${fixture} expects nothing, so nothing would be checked`);
	return found;
}

const where = one => `${one.file}:${one.line} TS${one.code}`;

/* Each expected diagnostic exactly once, in its category and with its words, and no other; and each of the transformer's printed as one is. */
function compare(found, expected, build) {
	const problems = [...printedShape(found).problems];
	for (const want of expected) {
		const count = found.filter(one => where(one) === where(want)).length;
		if (count !== 1) problems.push(`${where(want)} was reported ${count} times, where it has to be once`);
	}
	for (const one of found) {
		const want = expected.find(other => where(other) === where(one));
		if (want === undefined) problems.push(`${where(one)} was reported and is not expected: ${one.message}`);
		else if (one.category !== want.category) problems.push(`${where(one)} is a ${one.category}, where a ${want.category} is expected`);
		else if (want.words !== undefined && !one.message.includes(want.words)) problems.push(`${where(one)} says "${one.message}", where "${want.words}" is expected`);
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

/* A build that goes through and warns: exit 0, a Luau file per source, and the warnings its fixture marks. */
function expectWarnings(build, fixture) {
	if (build.status !== 0) fail(`rbxtsc exited with ${build.status} on tests/transformer/src/${fixture}\n${build.output}`);
	const sources = sourcesOf(fixture);
	const luau = luauOf(build.game);
	if (luau.length !== sources.length) fail(`${sources.length} sources became ${luau.length} Luau files\n${build.output}`);
	const expected = expectedOf(fixture);
	compare(diagnosticsOf(build.output), expected, build);
	return expected;
}

// The factory, called directly ----------------------------------------------------------------------

function loadTransformer() {
	let loaded;
	try {
		loaded = require(transformer);
	} catch (error) {
		fail(`loading ${relative(transformer)} threw, which roblox-ts would turn into a warning: ${error.message}`);
	}
	if (typeof loaded.default !== "function") fail(`${relative(transformer)} has no default export that is a function`);
	return loaded;
}

/*
	A stand-in for roblox-ts's createTransformerList.js: a file in a package that says it is roblox-ts
	`version`. Under `build`, a folder of the stage that calls it.
*/
function callerIn(build, version) {
	const folder = own(path.join(out, build, `roblox-ts-${version}`));
	fs.mkdirSync(path.join(folder, "out"), { recursive: true });
	fs.writeFileSync(path.join(folder, "package.json"), JSON.stringify({ name: "roblox-ts", version }));
	const file = path.join(folder, "out", "call.js");
	fs.writeFileSync(file, "module.exports = (factory, ...args) => factory(...args);\n");
	return require(file);
}

/* The compiler options of a build of `source` into `game`, as TypeScript takes them. */
function compilerOptions(source, game, more = {}) {
	const config = optionsFor(source, game);
	Object.assign(config.compilerOptions, { noEmit: true, ...more });
	const { options, errors } = ts.convertCompilerOptionsFromJson(config.compilerOptions, root);
	if (errors.length > 0) fail(ts.flattenDiagnosticMessageText(errors[0].messageText, "\n"));
	return options;
}

const textOf = diagnostic => ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n");
const firstLineOf = diagnostic => textOf(diagnostic).split("\n")[0];

// Stages --------------------------------------------------------------------------------------------

function build() {
	const tsc = at("node_modules", "typescript", "bin", "tsc");
	const done = run(process.execPath, [tsc, "-p", relative(path.join(transformer, "tsconfig.json"))]);
	if (done.status !== 0) fail(`tsc exited with ${done.status}\n${done.output}`);
	const manifest = JSON.parse(fs.readFileSync(path.join(transformer, "package.json"), "utf8"));
	if (!fs.existsSync(path.join(transformer, manifest.main))) fail(`tsc wrote no ${manifest.main}, which package.json names as main`);
	return `${listFiles(built).length} files in ${relative(built)}`;
}

/* The scripts of the `plain` fixture that load netweave, and the module that declares, which each has to load first. */
const REGISTERED = ["client/main.client.luau", "server/main.server.luau"];
const DECLARES = 'TS.import(script, game:GetService("ReplicatedStorage"), "TS", "net")';

/*
	(a) roblox-ts only warns when it cannot load a transformer, and builds without it, so a build that
	passes says nothing. --writeTransformedFiles is the witness: roblox-ts writes <file>.transformed.ts
	for each file the transformers ran on, and only when one loaded.

	Then what it changed (criterion 7). Nothing in a module, and nothing in a script that does not load
	netweave: those are byte for byte what a build without it writes. A script that does load netweave
	has one statement more, the require of the module that declares, in front of every other.
*/
function load() {
	const bare = rbxtsc("plain", "plain-bare", false);
	const withIt = rbxtsc("plain", "plain", true, ["--writeTransformedFiles"]);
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
	const missing = REGISTERED.filter(name => !ours.includes(name));
	if (missing.length > 0) fail(`the plain fixture has no ${missing.join(", ")}`);
	for (const name of ours) {
		const with_ = fs.readFileSync(path.join(withIt.game, name), "utf8");
		const without = fs.readFileSync(path.join(bare.game, name), "utf8");
		if (!REGISTERED.includes(name)) {
			if (with_ !== without) fail(`${name} does not load netweave or is a module, and is not the same with the transformer as without it`);
			continue;
		}
		const lines = without.split("\n");
		const runtime = lines.findIndex(line => line.startsWith("local TS = "));
		if (runtime === -1) fail(`${name} has no \`local TS = \` line to import after:\n${without}`);
		const wanted = [...lines.slice(0, runtime + 1), DECLARES, ...lines.slice(runtime + 1)].join("\n");
		if (with_ !== wanted) fail(`${name} with the transformer is not the build without it plus \`${DECLARES}\` in front of every statement:\n${with_}`);
	}
	return `${sources.length} sources, each transformed; ${ours.length - REGISTERED.length} Luau files byte for byte those of a build without it, ${REGISTERED.length} scripts with the declaration required first`;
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
		const bare = rbxtsc(fixture, `${fixture}-bare`, false);
		expectFailure(bare, fixture);
		compare(diagnosticsOf(bare.output), own, bare);

		const withIt = rbxtsc(fixture, fixture, true);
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

/*
	(c) The factory called directly, from callers that stand where roblox-ts does, with what roblox-ts
	passes or something else. Whatever it is given, it must not throw, and it must report what it was
	given with one diagnostic. The real rbxtsc refusing a version is the negative control in PLAN-M1.
*/
function versions() {
	const factory = loadTransformer().default;
	const { project, game } = buildFolder("versions");
	const options = compilerOptions(path.join(fixtures, "plain"), game);
	const program = ts.createProgram(sourcesOf("plain"), options);
	const files = program.getSourceFiles().filter(file => !file.isDeclarationFile);

	const at300 = callerIn("versions", "3.0.0");
	const at301 = callerIn("versions", "3.0.1");
	const at310 = callerIn("versions", "3.1.0");
	const version = value => Object.create(ts, { version: { value } });
	const needs = "rbxts-transformer-netweave needs TypeScript 5.5.3 and roblox-ts 3.0.0 exactly, and this build runs";
	const plain = { transform: "rbxts-transformer-netweave", rojo: relative(project) };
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
		{ name: "an unknown key", call: () => at300(factory, program, { ...plain, rojoo: "x" }, { ts }), expect: [/does not know "rojoo" in its tsconfig plugins entry; it knows "transform", "import", "rojo", "unused"$/] },
		{ name: "rojo that is not a path", call: () => at300(factory, program, { ...plain, rojo: 1 }, { ts }), expect: [/"rojo" in its tsconfig plugins entry has to be the path of a Rojo project file$/, /there is no Rojo project file/] },
		{ name: "rojo that is not there", call: () => at300(factory, program, { ...plain, rojo: "nowhere.project.json" }, { ts }), expect: [/"rojo" in its tsconfig plugins entry names nowhere\.project\.json, and there is no such file/] },
		{ name: "no rojo, and no project file to find", call: () => at300(factory, program, { transform: plain.transform }, { ts }), expect: [/there is no Rojo project file \(default\.project\.json\) in /] },
		{ name: "unused that is not a severity", call: () => at300(factory, program, { ...plain, unused: "loud" }, { ts }), expect: [/"unused" in its tsconfig plugins entry has to be "off", "warn" or "error"$/] },
		{ name: "unused, off", call: () => at300(factory, program, { ...plain, unused: "off" }, { ts }), expect: [] },
		{ name: "a ts that is not TypeScript", call: () => at300(factory, program, plain, { ts: {} }), expect: [/^rbxts-transformer-netweave (needs|failed)/] },
		...libraryCases(factory, at300, plain, game),
	];

	const problems = [];
	for (const one of cases) {
		let diagnostics;
		try {
			if (one.raw) {
				/* roblox-ts calls a raw factory with the transformation context, from inside ts.transformNodes. */
				diagnostics = ts.transform(files, [context => at300(factory, context, program, plain)], options).diagnostics ?? [];
			} else if (one.program) {
				const other = one.program();
				diagnostics = ts.transform(other.files, [one.call(other.program)], other.options).diagnostics ?? [];
			} else {
				diagnostics = ts.transform(files, [one.call()], options).diagnostics ?? [];
			}
		} catch (error) {
			problems.push(`${one.name}: threw ${error.stack}`);
			continue;
		}
		/* The message is the first line; the last line under it is the link to the reference (diagnostics.ts). */
		const texts = diagnostics.map(firstLineOf);
		const matches = (want, text) => (typeof want === "string" ? text.startsWith(want) : want.test(text));
		if (texts.length !== one.expect.length || !one.expect.every((want, index) => matches(want, texts[index]))) {
			problems.push(`${one.name}: reported ${texts.length === 0 ? "nothing" : diagnostics.map(diagnostic => `"${textOf(diagnostic)}"`).join(", ")}`);
		} else if (diagnostics.some(diagnostic => diagnostic.category !== ts.DiagnosticCategory.Error)) {
			problems.push(`${one.name}: reported something that is not an error`);
		} else if (!diagnostics.every(diagnostic => LINK.test(underOf(diagnostic).at(-1) ?? ""))) {
			problems.push(`${one.name}: reported a diagnostic with no link to the reference under it: ${diagnostics.map(diagnostic => `"${textOf(diagnostic)}"`).join(", ")}`);
		}
	}
	if (problems.length > 0) fail(problems.join("\n"));
	const stopped = libraryBuild(game);
	return `${cases.length} calls, none threw, each reported what it was given; ${stopped}; ${rojoResolution(path.join(out, "versions", "rojo"))}`;
}

/*
	The @rbxts/netweave a build uses, against the peer range of the transformer's package.json. Each
	case is a copy of the installed library's index.d.ts under tests/transformer/out/versions/libraries,
	with a package.json of the version it names, or none, that the plain fixture's import resolves to.
*/
const libraries = path.join(out, "versions", "libraries");
const NAME = "rbxts-transformer-netweave";

function fakeLibrary(label, version) {
	const folder = own(path.join(libraries, label, "node_modules", "@rbxts", "netweave"));
	fs.mkdirSync(folder, { recursive: true });
	fs.copyFileSync(path.join(installed, "index.d.ts"), path.join(folder, "index.d.ts"));
	if (version !== null) fs.writeFileSync(path.join(folder, "package.json"), JSON.stringify({ name: "@rbxts/netweave", types: "index.d.ts", ...(version === undefined ? {} : { version }) }));
	return folder;
}

/* The plain fixture, or `sources`, with `@rbxts/netweave` resolving to `folder`, and that folder first in typeRoots. */
function programOver(folder, game, sources = sourcesOf("plain")) {
	const options = compilerOptions(path.join(fixtures, "plain"), game, {
		paths: { "@rbxts/netweave": [path.join(folder, "index.d.ts")] },
		typeRoots: [path.dirname(folder), at("node_modules", "@rbxts")],
	});
	const program = ts.createProgram(sources, options);
	return { program, options, files: program.getSourceFiles().filter(file => !file.isDeclarationFile) };
}

/* What the transformer's package.json says, read here a second time so that a change to how it reads it shows. */
function peerRange() {
	const manifest = JSON.parse(fs.readFileSync(path.join(transformer, "package.json"), "utf8"));
	const range = manifest.peerDependencies["@rbxts/netweave"];
	const match = /^\^0\.(\d+)\.(\d+)$/.exec(range);
	if (!match) fail(`the transformer's package.json has ${range} for @rbxts/netweave, where these cases are written for ^0.<minor>.<patch>`);
	return { own: manifest.version, range, minor: Number(match[1]), patch: Number(match[2]) };
}

function libraryCases(factory, at300, plain, game) {
	const { own: version, range, minor, patch } = peerRange();
	const head = used => `${NAME} ${version} works with @rbxts/netweave ${range}, and this build uses ${used}: `;
	const newer = (used, wanted) => `${head(used)}install the ${NAME} released with it, npm install --save-dev ${NAME}@${wanted}`;
	const older = used => `${head(used)}install the @rbxts/netweave it works with, npm install @rbxts/netweave@0.${minor}`;
	const next = `0.${minor + 1}`;
	const one = (name, label, used, expect) => ({
		name,
		program: () => programOver(fakeLibrary(label, used), game),
		call: program => at300(factory, program, plain, { ts }),
		/* What a string is, exactly: these are whole messages. */
		expect: expect.map(text => new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`)),
	});
	return [
		one("the library at the bottom of the range", "bottom", `0.${minor}.${patch}`, []),
		one("the library inside the range", "inside", `0.${minor}.${patch + 7}`, []),
		one("a library of the next minor", "next", `${next}.0`, [newer(`${next}.0`, next)]),
		one("a library of the next major", "major", "1.0.0", [newer("1.0.0", "1")]),
		one("a library before the range", "before", `0.${minor - 1}.9`, [older(`0.${minor - 1}.9`)]),
		one("a prerelease inside the range", "pre-inside", `0.${minor}.${patch + 1}-beta.0`, [older(`0.${minor}.${patch + 1}-beta.0`)]),
		one("a prerelease of the next minor", "pre-next", `${next}.0-rc.1`, [newer(`${next}.0-rc.1`, `${next}.0-rc.1`)]),
		one("a library that is not a version", "garbled", "latest", [older("latest")]),
		one("a package.json with no version", "unversioned", undefined, [older("a package.json with no version")]),
		one("no package.json", "unpackaged", null, []),
		{
			name: "a build that does not import netweave, with a library of the next minor in typeRoots",
			program: () => {
				const folder = fakeLibrary("unimported", `${next}.0`);
				const made = programOver(folder, game, [path.join(fixtures, "plain", "client", "loading.client.ts")]);
				const inside = made.program.getSourceFiles().some(file => path.resolve(file.fileName) === path.join(folder, "index.d.ts"));
				if (!inside) fail(`the program over loading.client.ts does not have ${relative(folder)}/index.d.ts, so this case would show nothing`);
				return made;
			},
			call: program => at300(factory, program, { transform: NAME, rojo: plain.rojo }, { ts }),
			expect: [],
		},
	];
}

/*
	The real rbxtsc over the plain fixture, with @rbxts/netweave resolving to a library of the next
	minor: it stops with the transformer's error, and writes no Luau.
*/
function libraryBuild(game) {
	const { own: version, range, minor } = peerRange();
	const folder = fakeLibrary("rbxtsc", `0.${minor + 1}.0`);
	const project = path.join(out, "versions", "default.project.json");
	const config = optionsFor(path.join(fixtures, "plain"), game);
	config.compilerOptions.paths = { "@rbxts/netweave": [path.join(folder, "index.d.ts")] };
	config.compilerOptions.plugins = pluginsFor(project);
	const tsconfig = tsconfigOf("versions");
	fs.writeFileSync(tsconfig, JSON.stringify(config, null, "\t"));
	let done;
	try {
		done = run(process.execPath, [cli, "build", "-p", tsconfig, "--type", "game", "--rojo", project, "--includePath", path.join(out, "versions", "include")]);
	} finally {
		fs.rmSync(tsconfig, { force: true });
	}
	const wanted = `error TS netweave: ${NAME} ${version} works with @rbxts/netweave ${range}, and this build uses 0.${minor + 1}.0: install the ${NAME} released with it, npm install --save-dev ${NAME}@0.${minor + 1}`;
	if (done.status === 0) fail(`rbxtsc built with @rbxts/netweave 0.${minor + 1}.0 and exit 0\n${done.output}`);
	if (!done.output.split(/\r?\n/).includes(wanted)) fail(`rbxtsc stopped without printing\n  ${wanted}\n${done.output}`);
	const luau = luauOf(game);
	if (luau.length > 0) fail(`rbxtsc stopped and still wrote ${relative(luau[0])}`);
	return `rbxtsc stops on @rbxts/netweave 0.${minor + 1}.0 with exit ${done.status}`;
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

/*
	What index.d.ts says of a declaration, for the tables hints.ts words its lines from: for each class
	the keys its spec requires and the keys that take a number or a boolean, and for nw.configure the
	kind of each setting, of every rule and of every limit. A key a class forbids is neither: its type
	is a refusal.
*/
function declaredSpecs() {
	const file = at("packages", "netweave", "index.d.ts");
	const { config } = ts.readConfigFile(at("tests", "types", "tsconfig.json"), ts.sys.readFile);
	const { options } = ts.convertCompilerOptionsFromJson(config.compilerOptions, at("tests", "types"));
	const program = ts.createProgram([file], { ...options, noEmit: true });
	const checker = program.getTypeChecker();
	const module = checker.getSymbolAtLocation(program.getSourceFile(file));
	if (module === undefined) fail(`${relative(file)} is not a module`);
	const members = new Map(checker.getExportsOfModule(module).map(symbol => [symbol.name, symbol]));
	const member = name => members.get(name) ?? fail(`${relative(file)} exports no nw.${name}`);

	const partsOf = type => (type.isUnion() ? type.types : [type]).filter(part => !(part.flags & ts.TypeFlags.Undefined));
	const kindOf = type => {
		const parts = partsOf(type);
		if (parts.every(part => part.flags & ts.TypeFlags.NumberLike)) return "number";
		if (parts.every(part => part.flags & ts.TypeFlags.BooleanLike)) return "boolean";
		if (parts.every(part => part.isStringLiteral())) return parts.map(part => part.value).sort().join("|");
		return undefined;
	};
	const kindsOf = type => Object.fromEntries(checker.getPropertiesOfType(type).map(one => [one.name, kindOf(checker.getTypeOfSymbol(one))]));

	const classes = {};
	for (const name of require(path.join(built, "program.js")).CLASSES) {
		const [signature] = checker.getTypeOfSymbol(member(name)).getCallSignatures();
		const spec = signature?.getParameters()[0];
		if (spec === undefined) fail(`nw.${name} of ${relative(file)} takes no spec`);
		const properties = checker.getPropertiesOfType(checker.getTypeOfSymbol(spec));
		const kinds = Object.entries(kindsOf(checker.getTypeOfSymbol(spec))).filter(([, kind]) => kind === "number" || kind === "boolean");
		classes[name] = { needs: properties.filter(one => !(one.flags & ts.SymbolFlags.Optional)).map(one => one.name), kinds: Object.fromEntries(kinds) };
	}
	const settings = kindsOf(checker.getDeclaredTypeOfSymbol(member("Settings")));
	const rules = kindsOf(checker.getDeclaredTypeOfSymbol(member("Rules")));
	const limits = kindsOf(checker.getDeclaredTypeOfSymbol(member("Limits")));
	return { classes, settings, rules, limits };
}

/*
	The tables of hints.ts against index.d.ts, both ways: a key a class came to require, or one that came
	to take a number, would get no line, and one hints.ts still lists would get a line that is not true.
*/
function declarationProblems() {
	const { NEEDS, KINDS, SETTINGS, SEVERITIES } = require(path.join(built, "hints.js"));
	const declared = declaredSpecs();
	const problems = [];
	const sorted = list => [...list].sort().join(", ") || "none";
	const same = (what, ours, theirs) => {
		if (sorted(ours) !== sorted(theirs)) problems.push(`${what}: hints.ts has ${sorted(ours)}, and index.d.ts has ${sorted(theirs)}`);
	};
	const pairs = kinds => Object.entries(kinds).map(([key, kind]) => `${key} as a ${kind}`);
	same("the classes NEEDS lists", Object.keys(NEEDS), Object.keys(declared.classes));
	same("the classes KINDS lists", Object.keys(KINDS), Object.keys(declared.classes));
	for (const [name, { needs, kinds }] of Object.entries(declared.classes)) {
		same(`the keys nw.${name} needs`, NEEDS[name] ?? [], needs);
		same(`the keys of nw.${name} that take a number or a boolean`, pairs(KINDS[name] ?? {}), pairs(kinds));
	}
	/* Every rule is a severity and every limit a number, which is all hints.ts says of one, whatever its name. */
	const severities = sorted(SEVERITIES).replaceAll(", ", "|");
	const settings = { ...declared.settings, rules: "rules", limits: "limits" };
	same("the settings of nw.configure", pairs(SETTINGS), pairs(settings));
	for (const [rule, kind] of Object.entries(declared.rules)) if (kind !== severities) problems.push(`the rule ${rule} of index.d.ts takes ${kind}, and hints.ts says every rule takes ${severities}`);
	for (const [limit, kind] of Object.entries(declared.limits)) if (kind !== "number") problems.push(`the limit ${limit} of index.d.ts takes ${kind}, and hints.ts says every limit takes a number`);
	if (Object.keys(declared.rules).length === 0 || Object.keys(declared.limits).length === 0) problems.push("index.d.ts has no rule or no limit, so nothing was compared");
	const keys = Object.values(declared.classes).reduce((count, one) => count + one.needs.length + Object.keys(one.kinds).length, 0);
	return { problems, told: `${keys} keys of ${Object.keys(declared.classes).length} classes that hints.ts says a class needs or takes as a number or a boolean, as index.d.ts declares them` };
}

/*
	Both ways: a macro declared and not compiled ships the stub, and one compiled and not declared is dead.
	And what hints.ts says a declaration needs and takes is what index.d.ts declares.
*/
function contract() {
	const compiled = require(transformer).MACROS;
	if (!Array.isArray(compiled)) fail(`${relative(transformer)} exports no MACROS list`);
	const declared = declaredMacros();
	const declarations = declarationProblems();
	const problems = [
		...declared.filter(name => !compiled.includes(name)).map(name => `macros.d.ts declares ${name}, which the transformer does not compile`),
		...compiled.filter(name => !declared.includes(name)).map(name => `the transformer compiles ${name}, which macros.d.ts does not declare`),
		...declarations.problems,
	];
	if (problems.length > 0) fail(problems.join("\n"));
	return `${declared.join(", ")}: declared and compiled; ${declarations.told}`;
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
	const withIt = rbxtsc("generated", "generated", true, ["--writeTransformedFiles"]);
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

/* A fixture every marked line of which the build refuses, once, and which it does not compile. */
function refusing(fixture, settings = true) {
	const withIt = rbxtsc(fixture, fixture, settings);
	expectFailure(withIt, fixture);
	const expected = expectedOf(fixture);
	compare(diagnosticsOf(withIt.output), expected, withIt);
	return { expected, build: withIt };
}

/* (X4) Each use the type cannot refuse is refused by the build, once, on its line. */
function refused() {
	return `${refusing("refused").expected.length} refusals, each once where it is`;
}

/*
	(X1 to X3, N1) Each declaration and each configuration the build cannot have both sides load in time,
	once, on its line. Without the warnings of N3, which this fixture would earn on every channel.
*/
function declared() {
	const { expected, build } = refusing("declared", { unused: "off" });
	const shown = expectElsewhere(build, ["two namespaces", "two configurations", "a declaration loaded first", "a declaration written first"]);
	return `${expected.length} refusals, each once where it is, and none for a configuration inside a function; the other place of ${shown} kinds of them shown as a second code frame`;
}

/*
	The lines a fixture gives for the diagnostic of each of its lines: the `// | ...` comments right above
	the line, which are what the build prints under the message and above the link.
*/
function linesAbove(fixture) {
	const given = new Map();
	for (const file of sourcesOf(fixture)) {
		const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
		lines.forEach((_, index) => {
			const above = [];
			for (let at = index - 1; at >= 0; at--) {
				const said = /^\s*\/\/ \| (.*)$/.exec(lines[at]);
				if (!said) break;
				above.unshift(said[1]);
			}
			if (above.length > 0 && !/^\s*\/\/ \| /.test(lines[index])) given.set(`${relative(file)}:${index + 1}`, above);
		});
	}
	return given;
}

/*
	The factory over a fixture, as `unused` calls it, with some of its files read as other text: what it
	reports, by line, and the sizes it works out for that program. `build` is a build folder of the stage.
*/
function reportedOver(fixture, build, entry, changes = {}) {
	const base = path.join(fixtures, fixture);
	const options = compilerOptions(base, build.game);
	const overlay = new Map(Object.entries(changes).map(([name, text]) => [path.resolve(base, name), text]));
	const host = ts.createCompilerHost(options);
	const { readFile, getSourceFile } = host;
	host.readFile = file => overlay.get(path.resolve(file)) ?? readFile.call(host, file);
	host.getSourceFile = (file, version, ...rest) => {
		const text = overlay.get(path.resolve(file));
		return text === undefined ? getSourceFile.call(host, file, version, ...rest) : ts.createSourceFile(file, text, version, true);
	};
	const program = ts.createProgram(sourcesOf(fixture), options, host);
	const { default: factory, channelSizes } = loadTransformer();
	const call = callerIn(path.basename(build.folder), "3.0.0");
	const found = ts.transform([], [call(factory, program, { transform: "x", rojo: relative(build.project), ...entry }, { ts })], options).diagnostics ?? [];
	return {
		diagnostics: found.map(one => ({
			file: one.file === undefined ? "(no file)" : relative(one.file.fileName),
			line: one.file === undefined ? 0 : one.file.getLineAndCharacterOfPosition(one.start).line + 1,
			message: firstLineOf(one),
			under: underOf(one),
		})),
		sizes: channelSizes(ts, program),
	};
}

/* What the line under a breakdown says of a size error: the part it bounds, the bound, and the packet that bound makes. */
const FITS = /^(.+) fits up to (.+), which makes the packet (\d+) bytes; or leave unreliable out$/;
const OVER = /^(\S+) is unreliable and a value of it can be (\d+) bytes on the wire, over the (\d+) an unreliable packet may be/;

/*
	A bound as the build writes it, and how the line that declares the channel is written again with it:
	`site` is what the line has where nothing says how long, and a line has one such place. `at` gives
	the same bound with another length.
*/
const BOUNDS = [
	{ name: "nw.Str", form: /^nw\.Str<0, (\d+)>$/, site: /\bstring\b/g, at: (_, length) => `nw.Str<0, ${length}>` },
	{ name: "nw.Buf", form: /^nw\.Buf<0, (\d+)>$/, site: /\bbuffer\b/g, at: (_, length) => `nw.Buf<0, ${length}>` },
	{ name: "nw.List", form: /^nw\.List<T, 0, (\d+)>$/, site: /([\w.]+)\[\]/g, at: (site, length) => `nw.List<${site[1]}, 0, ${length}>` },
	{ name: "t.string", form: /^t\.string\(0, (\d+)\)$/, site: /\bt\.string\b(?!\()/g, at: (_, length) => `t.string(0, ${length})` },
	{ name: "t.buffer", form: /^t\.buffer\(0, (\d+)\)$/, site: /\bt\.buffer\b(?!\()/g, at: (_, length) => `t.buffer(0, ${length})` },
	{ name: "t.array", form: /^t\.array\(x, 0, (\d+)\)$/, site: /\bt\.array\(([^()]+)\)/g, at: (site, length) => `t.array(${site[1]}, 0, ${length})` },
	/* A map and a set that say no count: each argument is a schema, which may be a call. */
	{ name: "t.map", form: /^t\.map\(k, v, 0, (\d+)\)$/, site: /\bt\.map\(((?:[^(),]+(?:\([^()]*\))?), (?:[^(),]+(?:\([^()]*\))?))\)/g, at: (site, length) => `t.map(${site[1]}, 0, ${length})` },
	{ name: "t.set", form: /^t\.set\(x, 0, (\d+)\)$/, site: /\bt\.set\(([^(),]+(?:\([^()]*\))?)\)/g, at: (site, length) => `t.set(${site[1]}, 0, ${length})` },
];

/* What the lines under the size errors of the `limits` fixture have to show between them, so that a case the fixture loses is missed here. */
const SHOWN_UNDER = [
	{ name: "two parts with no upper bound, and the bytes left for them", line: /^\S+ and \S+ have no upper bound, and \d+ of the \d+ bytes are left for them, each with its length in front; or leave unreliable out$/ },
	{ name: "the rest alone over the limit", line: /^everything but \S+ takes \d+ bytes, over the \d+; carry less, or leave unreliable out$/ },
	{ name: "a map written as a type", line: /^\S+\{\} cannot be given a length: a map written as a type has as many entries as its key has values; give the key fewer values, or leave unreliable out$/ },
	{ name: "a map that says its count and is still over", line: /^\S+\{\} +t\.map\(k, v, 0, \d+\) +up to \d+$/ },
	{ name: "a channel with every bound and still over", line: /^\d+ bytes? over the limit; carry less, or leave unreliable out$/ },
	{ name: "a path through a struct", line: /^inventory\.items\[\] fits up to / },
	{ name: "a path into an array", line: /^data\[\]\.name fits up to / },
	{ name: "what an array holds", line: /^each of names\[\] fits up to / },
	{ name: "more than five parts", line: /^and \d+ more, \d+ bytes?$/ },
	{ name: "the flags of the payload", line: /^flags +\d+ bits? +\d+$/ },
];

/*
	(N2) Each unreliable channel that can be over its side's limit, once, at its key.

	(PLAN-M4 N1) Under each: the parts of the payload with what each takes, which add up to the packet
	the message says, and a line that says what to change. The fixture gives those lines for every one
	of its errors. Where the line names the longest one part can be declared, the channel is declared
	again with that bound and is no longer refused, at the size the line said; and with one more, it is.
*/
function limits() {
	const { expected, build } = refusing("limits", { unused: "off" });
	const found = diagnosticsOf(build.output);
	const problems = [];

	const given = linesAbove("limits");
	const cases = [];
	for (const one of found) {
		const [lines, want] = [one.under.slice(0, -1), given.get(`${one.file}:${one.line}`)];
		if (want === undefined) problems.push(`${where(one)}: the fixture gives no \`// | ...\` lines above it, and under it is printed\n    ${lines.join("\n    ")}`);
		else if (lines.join("\n") !== want.join("\n")) problems.push(`${where(one)} has under it\n    ${lines.join("\n    ")}\n  where the fixture gives\n    ${want.join("\n    ")}`);
		const said = OVER.exec(one.message);
		if (!said) {
			problems.push(`${where(one)} is not the error of a channel over the limit: ${one.message}`);
			continue;
		}
		/* Every line but the last is a part, and ends with the bytes it takes: a part that is flags alone takes none of its own. */
		const taken = lines.slice(0, -1).map(line => (/ bits?$/.test(line) ? 0 : Number(/(\d+)(?: bytes?)?$/.exec(line)?.[1])));
		const sum = taken.reduce((total, bytes) => total + bytes, 0);
		if (sum !== Number(said[2])) problems.push(`${where(one)}: the parts under it add up to ${sum} bytes, and its message says ${said[2]}`);
		cases.push({ ...one, channel: said[1], limit: Number(said[3]), advice: lines.at(-1) ?? "" });
	}
	const under = found.flatMap(one => one.under);
	for (const shown of SHOWN_UNDER) if (!under.some(line => shown.line.test(line))) problems.push(`no error of the fixture shows ${shown.name}`);
	if (!printedShape(found).met.includes("the module that sets the limit")) problems.push("no error of the fixture names the module that sets the limit, and shows the setting as a second code frame");
	if (problems.length > 0) fail(`tests/transformer/src/limits:\n  ${problems.join("\n  ")}\n${build.output}`);

	/* The channels whose last line names a bound, each with the place in its line the bound goes. */
	const file = path.join(fixtures, "limits", "shared", "net.ts");
	const source = fs.readFileSync(file, "utf8").split(/\r?\n/);
	const bounded = cases.flatMap(one => {
		const fits = FITS.exec(one.advice);
		if (!fits) return [];
		const rule = BOUNDS.find(other => other.form.test(fits[2])) ?? fail(`${where(one)} names the bound ${fits[2]}, which is in no notation this knows`);
		const code = source[one.line - 1].split("// expect:")[0];
		const sites = [...code.matchAll(rule.site)];
		if (sites.length !== 1) fail(`${where(one)} names the bound ${fits[2]}, and its line has ${sites.length} places one could go, where this needs one`);
		return [{ ...one, rule, site: sites[0], length: Number(rule.form.exec(fits[2])[1]), packet: Number(fits[3]) }];
	});
	const forms = BOUNDS.filter(rule => !bounded.some(one => one.rule === rule)).map(rule => rule.name);
	if (forms.length > 0) fail(`no error of tests/transformer/src/limits names a bound written as ${forms.join(", ")}\n${build.output}`);

	const declaredWith = more => {
		const lines = [...source];
		for (const one of bounded) {
			const [code, ...rest] = lines[one.line - 1].split("// expect:");
			const start = one.site.index;
			lines[one.line - 1] = [code.slice(0, start) + one.rule.at(one.site, one.length + more) + code.slice(start + one.site[0].length), ...rest].join("// expect:");
		}
		return reportedOver("limits", build, { unused: "off" }, { "shared/net.ts": lines.join("\n") });
	};
	const linesOf = reported => reported.diagnostics.filter(one => OVER.test(one.message)).map(one => one.line);
	const untouched = cases.filter(one => !bounded.some(other => other.line === one.line)).map(one => one.line);

	const within = declaredWith(0);
	const still = bounded.filter(one => linesOf(within).includes(one.line));
	if (still.length > 0 || linesOf(within).join() !== untouched.join()) {
		fail(`declared with the bound its error names, ${still.map(one => one.channel).join(", ") || "no channel"} is still refused; the build then refuses lines ${linesOf(within).join(", ")} of net.ts, where it has to be ${untouched.join(", ")}`);
	}
	for (const one of bounded) {
		const packet = within.sizes.find(sized => sized.name === one.channel)?.packet;
		if (packet !== one.packet || packet > one.limit) problems.push(`${one.channel}: its error says ${one.advice.split(";")[0]}, and declared so the build works out ${packet} bytes, against a limit of ${one.limit}`);
	}
	const beyond = declaredWith(1);
	const passed = bounded.filter(one => !linesOf(beyond).includes(one.line));
	if (passed.length > 0) problems.push(`declared one longer than the bound its error names, ${passed.map(one => one.channel).join(", ")} is not refused, so the bound is not the longest`);

	/*
		A namespace the build cannot read all of makes every id the least it can be. The bound then has to
		fit an id one byte longer, so it is the same or one less, and the line says "within" and no size.
	*/
	const loose = `${source.join("\n")}\nconst more = { one: nw.signal({ data: t.u8, rate: 1 }) };\nexport const loose = nw.namespace("loose", { ...more });\n`;
	const unsure = reportedOver("limits", build, { unused: "off" }, { "shared/net.ts": loose });
	if (unsure.sizes.some(sized => sized.exact)) fail("a namespace with a spread in it left the build sure of its ids, so nothing shows the bound of an id it is not sure of");
	for (const one of bounded) {
		const advice = unsure.diagnostics.find(other => other.line === one.line && OVER.test(other.message))?.under.at(-2) ?? "";
		const fits = /^(.+) fits up to (.+), which keeps the packet within the (\d+) bytes; or leave unreliable out$/.exec(advice);
		const length = fits && one.rule.form.exec(fits[2]) ? Number(one.rule.form.exec(fits[2])[1]) : undefined;
		if (length !== one.length && length !== one.length - 1) problems.push(`${one.channel}: with an id the build is not sure of, its bound has to be ${one.length} or one less and keep the packet within the ${one.limit}, and the line is: ${advice || "none"}`);
	}
	if (problems.length > 0) fail(`tests/transformer/src/limits:\n  ${problems.join("\n  ")}`);

	return `${expected.length} channels over the limit, each once; none for one at the limit, a map of few keys or of few enough entries, or what the build cannot read; under each, the lines its fixture gives, and parts that add up to its packet; ${bounded.length} of them name a bound (${BOUNDS.map(rule => rule.name).join(", ")}), and declared with it each fits at the size said, and with one more is refused`;
}

/* The game of tests/transformer/edge: the channels of tests/transformer/src/edge, declared in Luau against the runtime. */
const edgeGame = path.join(tests, "edge");
const limitsPlay = path.join(out, "limits-play");

/*
	(PLAN-M4 N1, D-2) The bound the build names is where the runtime draws the line.

	The build reads tests/transformer/src/edge, whose one unreliable channel has a string with no upper
	bound, and names the longest that string can be declared. tests/transformer/edge declares the same
	channels in Luau, by the same names and so with the same ids, and is played twice under lune: with
	that bound, where each client sends its longest value and the packet is as long as the build said,
	the limit; and with one more, where the runtime refuses the value at the send stage and nothing is
	put on the remote. The size the runtime refuses is the one the build works out for that bound.
*/
function playLimits() {
	const build = buildFolder("limits-play");
	const file = path.join(fixtures, "edge", "shared", "net.ts");
	const source = fs.readFileSync(file, "utf8");
	const [want] = expectedOf("edge");
	const read = reportedOver("edge", build, { unused: "off" });
	const said = `the build reports of tests/transformer/src/edge:\n  ${read.diagnostics.map(one => [`${one.file}:${one.line} ${one.message}`, ...one.under].join("\n    ")).join("\n  ") || "nothing"}`;
	const [one] = read.diagnostics;
	if (read.diagnostics.length !== 1 || one.file !== want.file || one.line !== want.line || !one.message.includes(want.words)) fail(`one error is expected, at ${want.file}:${want.line}, and ${said}`);
	const fits = FITS.exec(one.under.at(-2) ?? "");
	const bound = fits && fits[1] === "text" ? /^t\.string\(0, (\d+)\)$/.exec(fits[2]) : null;
	if (!bound) fail(`the error has to name the longest \`text\` can be, as t.string(0, N), and ${said}`);
	const [length, packet, limit] = [Number(bound[1]), Number(fits[3]), Number(OVER.exec(one.message)[3])];

	/* What the build works out for the channel declared with a bound, as the Luau declares it. */
	const written = "text: t.string,";
	if (source.split(written).length !== 2) fail(`${relative(file)} does not declare \`${written}\` once, which is where this writes the bound`);
	const builtAt = longest => reportedOver("edge", build, { unused: "off" }, { "shared/net.ts": source.replace(written, `text: t.string(0, ${longest}),`) }).sizes.find(sized => sized.name === "edge.line")?.packet;

	const played = (name, longest, sends) => {
		const folder = own(path.join(limitsPlay, name));
		const to = target => path.relative(folder, target).replaceAll("\\", "/");
		fs.mkdirSync(folder, { recursive: true });
		fs.writeFileSync(path.join(folder, "bound.luau"), `return { length = ${longest}, sends = ${sends} }\n`);
		const project = {
			name: `edge-${name}`,
			tree: {
				$className: "DataModel",
				ServerScriptService: { Edge: { $path: to(path.join(edgeGame, "server")) } },
				ReplicatedStorage: {
					netweave: { $path: to(path.join(installed, "src")) },
					Edge: { $path: to(path.join(edgeGame, "shared")), bound: { $path: "bound.luau" } },
				},
				StarterPlayer: { StarterPlayerScripts: { Edge: { $path: to(path.join(edgeGame, "client")) } } },
			},
		};
		fs.writeFileSync(path.join(folder, "default.project.json"), JSON.stringify(project, null, "\t"));
		const target = path.join(folder, `${name}.rbxl`);
		place(folder, target);
		const done = play(target, { server: sends ? 6 : 5, Alice: 2, Bob: 2 }, path.join(folder, "signature.txt"), "--log");
		if (done.status !== 0) fail(`the game with t.string(0, ${longest}) did not play as a game whose longest value is ${sends ? "sent" : "refused"}\n${done.output}`);
		return ["Alice", "Bob"].map(side => ({
			side,
			largest: Number(new RegExp(`^${side}: .* sent unreliable packets up to (\\d+) bytes$`, "m").exec(done.output)?.[1]),
			refused: new RegExp(`^  \\[${side}\\] REFUSED (.*)$`, "m").exec(done.output)?.[1],
		}));
	};

	const problems = [];
	const within = played("fits", length, true);
	for (const { side, largest, refused } of within) {
		if (largest !== packet || packet !== builtAt(length)) problems.push(`with t.string(0, ${length}), ${side} put ${largest} bytes on the unreliable remote, where the error says ${packet} and the build works out ${builtAt(length)}`);
		if (refused !== "") problems.push(`with t.string(0, ${length}), ${side} was refused: ${refused}`);
	}
	if (packet > limit) problems.push(`the error says the bound makes the packet ${packet} bytes, over the limit of ${limit}`);
	const beyond = played("over", length + 1, false);
	const reason = `edge.line at send: unreliable packet is ${builtAt(length + 1)} bytes on the wire, envelope included, over the ${limit} byte limit`;
	for (const { side, largest, refused } of beyond) {
		if (largest !== 0) problems.push(`with t.string(0, ${length + 1}), ${side} put ${largest} bytes on the unreliable remote, where the runtime has to refuse the value`);
		if (refused !== reason) problems.push(`with t.string(0, ${length + 1}), ${side} has to be refused with "${reason}", the size being what the build works out, and was refused with "${refused}"`);
	}
	if (problems.length > 0) fail(problems.join("\n"));
	return `the build names t.string(0, ${length}) for edge.line; declared so in Luau, each client sent its longest value as ${packet} bytes, of a limit of ${limit}; declared t.string(0, ${length + 1}), each was refused: "${reason}"`;
}

/* The error of a list or a map whose entries cost nothing: the channel, the way to the part, and what a peer could claim, or that a map of an exact count says nothing. */
const COSTLESS = /^(\S+): (\S+) is (a list of .+, which costs|a set of .+, which costs|a map of .+ to .+, which together cost) nothing on the wire, so (?:\d+ bytes? from a peer could claim \d+ entries|a (?:map|set) of exactly \d+ entr(?:y|ies) says nothing)\. netweave raises on this declaration when its module loads$/;

/* What the errors of the `costless` fixture have to show between them, so that a case the fixture loses is missed here. */
const SHOWN_COSTLESS = [
	{ name: "the report: a list of one kind, written as a type", message: /^factory\.machines: kinds is a list of MachineKind \("drill"\), / },
	{ name: "a list written with types.*", message: / is a list of t\.literal\("drill"\), / },
	{ name: "a name written with types.*, and what it stands for", message: / is a list of Kind \(t\.literal\("drill"\)\), / },
	{ name: "an enum of TypeScript's with one member", message: / is a list of Tool \("drill"\), / },
	{ name: "a list written where its element is a type parameter", message: /^costless\.reached: held is a list of nw\.Enum<"only">, / },
	{ name: "a map", message: / is a map of .+ to .+, which together cost nothing / },
	{ name: "a set", message: / is a set of .+, which costs nothing / },
	{ name: "a length range that is not exact", message: /, so 1 byte from a peer could claim 8 entries\./ },
	{ name: "a list of lists that can only be empty, written as a type", message: / is a list of nw\.List<string, 0>, which costs nothing / },
	{ name: "a list of lists that can only be empty, written with types.*", message: / is a list of t\.array\(t\.string, 0\), which costs nothing / },
	{ name: "a list of sets that can only be empty", message: / is a list of t\.set\(t\.u16, 0, 0\), which costs nothing / },
	{ name: "a map whose values are maps that can only be empty", message: / is a map of t\.string\(0, 0\) to t\.map\(t\.u8, t\.u8, 0\), which together cost nothing / },
	{ name: "a map of an exact count, which sends no count", message: /, so a map of exactly 1 entry says nothing\./ },
	{ name: "a set of an exact count", message: /, so a set of exactly 2 entries says nothing\./ },
	{ name: "a set whose count is a range", message: / is a set of .+, which costs nothing on the wire, so 1 byte from a peer could claim 8 entries\./ },
	{ name: "the payload itself", message: /^\S+: data is a list of / },
	{ name: "a way through a struct, a list and an optional", message: /^\S+: inventory\.rows\[\]\.kinds is a list of / },
	{ name: "what a query asks", message: /^\S+: args\.kinds is a list of / },
	{ name: "what a query answers", message: /^\S+: returns is a list of / },
	{ name: "what a replicated channel names its values with", message: /^\S+: subject is a list of / },
	{ name: "the count itself, written as a type", under: /^send the count itself, as nw\.u16, .+ a list of exact length, nw\.List<T, 4>, is allowed$/ },
	{ name: "the count itself, written with types.*", under: /^send the count itself, as t\.u16, .+ a list of exact length, t\.array\(x, 4\), is allowed$/ },
	{ name: "a map of one entry", under: /^such a map has one entry at most; give the key something that tells one entry from another$/ },
	{ name: "a set of one entry", under: /^such a set has one entry at most; give the element something that tells one entry from another$/ },
];

/* The error of a map or a set written with `types.*` whose key is not a key: the channel, the way to the map, the key and why. */
const KEYED = /^(\S+): (\S+) is (a map keyed by|a set of) (.+), which is (one value, so the (map|set) holds one entry at most|not a number, a string, a boolean, an enum or an instance, so nobody can look an entry up by it)\. netweave raises on this t\.(map|set) when its module loads$/;
/* The error of a map or a set written with `types.*` that has to hold more entries than its key has values: the channel, the way to the map, the key, its values and the least count. */
const COUNTED = /^(\S+): (\S+) is (a map keyed by|a set of) (.+), which has (\d+) values?, and is declared with at least (\d+) entr(?:y|ies), so no table fits it\. netweave raises on this declaration when its module loads$/;
/* What `schema<T>()` says of a key that is one literal, as the build's error and inside the type's. */
const ONE_VALUE = /schema<T>: (\S+) is one value, so a (map keyed by it|set of it) holds one entry at most; write (an optional|a boolean) field instead, or (key by nw\.Enum of the name, a union of names|hold a union of names), a number or a string/;

/* The same for a key that is no key, between the errors of the fixture. */
const SHOWN_KEYED = [
	{ name: "a map keyed by a literal, written with types.*", message: /^keyed\.literalKey: data is a map keyed by t\.literal\("drill"\), which is one value, so the map holds one entry at most\. netweave raises on this t\.map / },
	{ name: "a set of a literal, written with types.*", message: /^keyed\.literalSet: data is a set of t\.literal\("drill"\), which is one value, so the set holds one entry at most\. netweave raises on this t\.set / },
	{ name: "a name for the key, and what it stands for", message: / is a map keyed by Kind \(t\.literal\("drill"\)\), which is one value/ },
	{ name: "a map inside a struct", message: /^keyed\.inside: byKind is a map keyed by / },
	{ name: "a key the types refuse when it is passed as itself", message: / is a map keyed by t\.vector3, which is not a number, a string, a boolean, an enum or an instance, so nobody can look an entry up by it\. / },
	{ name: "a literal key with a literal value, refused for its key", message: /^keyed\.bothLiteral: data is a map keyed by t\.literal\("a"\), which is one value/ },
	{ name: "an optional field in place of a map of one key", under: /^write an optional field instead, or key by t\.enum of the names, a number or a string$/ },
	{ name: "a boolean field in place of a set of one element", under: /^write a boolean field instead, or hold t\.enum of the names, a number or a string$/ },
	{ name: "an id or a name in place of a key that is none", under: /^key by an id or a name, and put the rest in the value$/ },
	{ name: "the build's refusal of a map type keyed by one literal", message: /^schema<T>: byKind\.key is one value, so a map keyed by it holds one entry at most; / },
	{ name: "the build's refusal of a set type of one literal", message: /^schema<T>: kinds\.element is one value, so a set of it holds one entry at most; / },
	{ name: "the build's refusal of a number, of true and of an enum of TypeScript's with one member", message: /^schema<T>: (key|element) is one value/, times: 3 },
	{ name: "the types' refusal of the report, in the same words", code: "2344", message: /Forbidden<"schema<T>: (kinds\.element|byKind\.key) is one value, so a (map keyed by it|set of it) holds one entry at most; / },
];

/* The same for a count the key cannot reach. */
const SHOWN_COUNTED = [
	{ name: "a map of more entries than a boolean has values", message: /^keyed\.threeFlags: data is a map keyed by t\.boolean, which has 2 values, and is declared with at least 3 entries, so no table fits it\. netweave raises on this declaration / },
	{ name: "a set whose least count is past the names of its enum", message: /^keyed\.moreNames: data is a set of t\.enum\(\{ drill: true, saw: true \}\), which has 2 values, and is declared with at least 3 entries/ },
	{ name: "a map inside a struct, keyed by a range of whole numbers", message: /^keyed\.pastRange: bySlot is a map keyed by t\.u8\(1, 4\), which has 4 values, and is declared with at least 5 entries/ },
	{ name: "fewer entries, or a key of more values", under: /^declare \d+ entries or fewer, or key by a type with more values$/ },
	{ name: "fewer entries, or an element of more values", under: /^declare \d+ entries or fewer, or hold a type with more values$/ },
];

/*
	The maps and sets of shared/keys.ts, each a function of one line, and the channel of shared/keyed.ts
	that has the same expression as its `data`. The game asks the runtime about the first and the build
	reads the second, so the two files have to say the same thing under the same name.
*/
function keyCases() {
	const read = file => fs.readFileSync(path.join(fixtures, "costless", "shared", file), "utf8").replaceAll("\r\n", "\n");
	const [asked, declared] = [read("keys.ts"), read("keyed.ts")];
	const cases = [...asked.matchAll(/^export const (\w+) = \(\) => (.+);$/gm)].map(([, name, expression]) => ({ name, expression }));
	const exports = [...asked.matchAll(/^export /gm)].length;
	if (cases.length < 12 || cases.length !== exports) fail(`shared/keys.ts has ${exports} exports and ${cases.length} of them are \`export const name = () => <a map or a set>;\` on one line; all have to be, and there were 24 when this was written`);
	const table = /nw\.namespace\("keyed", \{\n([\s\S]*?)\n\}\);/.exec(declared)?.[1] ?? fail('shared/keyed.ts declares no namespace "keyed" as a table');
	const channels = new Map([...table.matchAll(/^\t(\w+): nw\.signal\(\{ data: (.+), rate: 5 \}\),(?: \/\/ expect: .*)?$/gm)].map(([, key, expression]) => [key, expression]));
	const problems = [];
	for (const { name, expression } of cases) {
		if (!channels.has(name)) problems.push(`shared/keys.ts makes ${name}, and the namespace "keyed" of shared/keyed.ts has no channel ${name} written \`${name}: nw.signal({ data: ..., rate: 5 }),\``);
		else if (channels.get(name) !== expression) problems.push(`${name} is ${expression} in shared/keys.ts and ${channels.get(name)} in shared/keyed.ts`);
	}
	for (const key of channels.keys()) if (!cases.some(one => one.name === key)) problems.push(`keyed.${key} of shared/keyed.ts has no function ${key} in shared/keys.ts, so the runtime is not asked about it`);
	/* A name both files use has to stand for the same thing in both. */
	for (const [line] of asked.matchAll(/^const \w+ = .+;$/gm)) if (!declared.split("\n").includes(line)) problems.push(`shared/keys.ts has \`${line}\`, and shared/keyed.ts does not have that line`);
	if (problems.length > 0) fail(`tests/transformer/src/costless:\n  ${problems.join("\n  ")}`);
	return cases;
}

/* A count the key cannot reach, as a verdict: the least count and the values of the key are part of it, so that the build and the runtime have to give the same two. */
const countVerdict = (what, least, space) => `count: ${what} of at least ${least}, keyed by ${space}`;
/* The kind of a verdict, which is what is counted: `count` for every count the key cannot reach. */
const kindOf = verdict => (verdict.startsWith("count: ") ? "count" : verdict);
/* How many of each kind the maps and sets of shared/keys.ts have to show, for the fixture to be the cases this was written for. */
const KEY_KINDS = { key: 8, costless: 1, count: 3, declared: 9 };
const tooFewKinds = counts => Object.entries(KEY_KINDS).some(([kind, least]) => counts[kind] < least);
const kindsSaid = counts => `${counts.key} refused for their key, ${counts.costless} for entries that cost nothing, ${counts.count} for a count their key cannot reach and ${counts.declared} not refused`;

/* What the build says of each channel of the namespace `keyed`: that it declares it, or which of the three refusals it gets. */
function keyVerdicts(cases, diagnostics) {
	const verdicts = new Map();
	for (const { name } of cases) {
		const mine = diagnostics.filter(one => one.message.startsWith(`keyed.${name}: `));
		const kinds = mine.map(one => {
			const counted = COUNTED.exec(one.message);
			if (counted) return countVerdict(counted[3] === "a set of" ? "t.set" : "t.map", counted[6], counted[5]);
			return KEYED.test(one.message) ? "key" : COSTLESS.test(one.message) ? "costless" : `something else: ${one.message}`;
		});
		verdicts.set(name, kinds.length === 0 ? "declared" : kinds.length === 1 ? kinds[0] : `${kinds.length} errors: ${kinds.join(", ")}`);
	}
	return verdicts;
}

/* The channels the build refuses for what they count, by name, with what it reports of each. */
function costlessIn(diagnostics) {
	const refused = new Map();
	for (const one of diagnostics) {
		const said = COSTLESS.exec(one.message);
		if (said) refused.set(said[1], [...(refused.get(said[1]) ?? []), one]);
	}
	return refused;
}

/* The channels of a namespace of the `costless` fixture that carry a schema of shared/schemas.ts, each with the name of that schema. */
function costlessChannels(file, namespace) {
	const source = fs.readFileSync(path.join(fixtures, "costless", "shared", file), "utf8").replaceAll("\r\n", "\n");
	const table = new RegExp(`nw\\.namespace\\("${namespace}", \\{\\n([\\s\\S]*?)\\n\\}\\);`).exec(source)?.[1] ?? fail(`shared/${file} declares no namespace "${namespace}" as a table`);
	return [...table.matchAll(/^\t(\w+): nw\.\w+\(\{ data: (\w+), rate: 5 \}\),$/gm)].map(([, key, schema]) => ({ key, schema }));
}

/*
	A channel with a list or a map whose entries cost nothing, which netweave raises on when its module
	loads: an error for each, once, at the type or the `types.*` call that says the list, and under it
	the line its fixture gives. And none for a channel of shared/allowed.ts, each of which looks like a
	refused one: an exact length, an element that takes a flag, a key or a value that costs something,
	a list or a map that can only be empty where nothing counts it.

	The same for a map or a set keyed by what is not a key, which netweave raises on where the map is
	made: an error at each such `types.map` and `types.set` of shared/keyed.ts, the build's own refusal
	of the same key written as a type, and the types' refusal of it. And for a map or a set declared
	with more entries than its key has values, which netweave raises on where a channel is made of it.
	shared/keys.ts has the same maps and sets for the game of `costless-play`, and the two files are
	held to each other here.

	Then what a line of a fixture cannot say: a list written once and reached two ways is two errors at
	that one place, and a schema reached through a namespace import, which the build does not follow, is
	none.
*/
function costless() {
	const { expected, build } = refusing("costless", { unused: "off" });
	const found = diagnosticsOf(build.output);
	const problems = [];

	const given = linesAbove("costless");
	for (const one of found) {
		/* An error of TypeScript's is held by its line and its code, and by SHOWN_KEYED for its words. */
		if (one.code !== "netweave") continue;
		const section = COSTLESS.test(one.message) ? "costless-element" : KEYED.test(one.message) ? "map-key" : COUNTED.test(one.message) ? "map-count" : ONE_VALUE.test(one.message) && one.message.startsWith("schema<T>: ") ? "no-schema" : undefined;
		if (section === undefined) {
			problems.push(`${where(one)} is none of the four errors this fixture is for: ${one.message}`);
			continue;
		}
		/* The refusal of a type has no line under it but the link, and its fixture gives none. */
		const [lines, want] = [one.under.slice(0, -1), given.get(`${one.file}:${one.line}`) ?? []];
		if (lines.join("\n") !== want.join("\n")) problems.push(`${where(one)} has under it\n    ${lines.join("\n    ") || "nothing"}\n  where the fixture gives, in the \`// | ...\` lines above it,\n    ${want.join("\n    ") || "nothing"}`);
		if (section !== "no-schema" && want.length === 0) problems.push(`${where(one)}: the fixture gives no \`// | ...\` line above it`);
		if (!(one.under.at(-1) ?? "").endsWith(`#${section}`)) problems.push(`${where(one)} does not link to #${section}: ${one.under.at(-1)}`);
	}
	for (const shown of [...SHOWN_COSTLESS, ...SHOWN_KEYED, ...SHOWN_COUNTED]) {
		const among = found.filter(one => (shown.code ?? "netweave") === one.code);
		const met = shown.message ? among.filter(one => shown.message.test(one.message)).length : among.filter(one => one.under.some(line => shown.under.test(line))).length;
		if (met < (shown.times ?? 1)) problems.push(`${met === 0 ? "no error" : `${met} errors`} of the fixture ${met === 1 ? "shows" : "show"} ${shown.name}${shown.times ? `, where ${shown.times} are expected` : ""}`);
	}

	/* What the build says of each map and set of shared/keys.ts, and that it says of some each of the four things it can. */
	const keys = keyCases();
	const keyed = keyVerdicts(keys, found);
	const keyCounts = { key: 0, costless: 0, count: 0, declared: 0 };
	for (const [name, verdict] of keyed) {
		if (kindOf(verdict) in keyCounts) keyCounts[kindOf(verdict)] += 1;
		else problems.push(`keyed.${name} gets ${verdict}`);
	}
	if (tooFewKinds(keyCounts)) problems.push(`of the channels of "keyed", ${kindsSaid(keyCounts)}, too few of one kind to be the cases this was written for`);

	/* Every channel of the namespace `costless` is refused, and no channel of `allowed`. */
	const refused = costlessIn(found);
	const [refusedOnes, allowedOnes] = [costlessChannels("net.ts", "costless"), costlessChannels("allowed.ts", "allowed")];
	if (refusedOnes.length < 27 || allowedOnes.length < 13) problems.push(`the fixture has ${refusedOnes.length} channels in "costless" and ${allowedOnes.length} over a schema in "allowed", too few to be the cases this was written for`);
	for (const { key, schema } of [...refusedOnes, ...allowedOnes]) if (key !== schema) problems.push(`the channel ${key} carries the schema ${schema}; each has the name of its schema, which is how costless-play matches what the runtime says`);
	for (const { key } of refusedOnes) if (!refused.has(`costless.${key}`)) problems.push(`costless.${key} is not refused`);
	for (const { key } of allowedOnes) if (refused.has(`allowed.${key}`)) problems.push(`allowed.${key} is refused: ${refused.get(`allowed.${key}`)[0].message}`);
	if (problems.length > 0) fail(`tests/transformer/src/costless:\n  ${problems.join("\n  ")}\n${build.output}`);

	const net = fs.readFileSync(path.join(fixtures, "costless", "shared", "net.ts"), "utf8").replaceAll("\r\n", "\n");
	const withMore = more => {
		const text = `${net}\n${more}\n`;
		const reported = reportedOver("costless", build, { unused: "off" }, { "shared/net.ts": text }).diagnostics.filter(one => one.message.startsWith("more."));
		return reported.map(one => ({ ...one, text: text.split("\n")[one.line - 1] }));
	};
	/* One interface with the list, held by two fields: the list is written once, and each way to it is refused there. */
	const twice = withMore('interface Row {\n\tkinds: "drill"[];\n}\nexport const more = nw.namespace("more", { rows: nw.signal({ data: schema<{ a: Row; b: Row }>(), rate: 5 }) });');
	const ways = twice.map(one => COSTLESS.exec(one.message)?.[2]).sort().join(", ");
	if (twice.length !== 2 || ways !== "a.kinds, b.kinds" || twice.some(one => one.text !== '\tkinds: "drill"[];')) {
		fail(`a list written once and reached as a.kinds and as b.kinds has to be two errors at the line that writes it, and the build reports\n  ${twice.map(one => `${one.file}:${one.line} ${one.message}`).join("\n  ") || "nothing"}`);
	}
	/* What the build does not read it leaves to the runtime, and a schema named through a namespace import is one such (program.ts `resolve`). */
	const through = withMore('import * as all from "shared/schemas";\nexport const more = nw.namespace("more", { kinds: nw.signal({ data: all.kinds, rate: 5 }) });');
	if (through.length !== 0) fail(`a schema named \`all.kinds\` through a namespace import was one the build did not read, and it now reports\n  ${through.map(one => one.message).join("\n  ")}\nso this case, and what docs/reference/build-diagnostics.md says the build can read, have to change`);

	return `${expected.length} errors, each once where it is written, with the line its fixture gives under it; ${keys.length} maps and sets of shared/keys.ts each the data of a channel of "keyed", ${kindsSaid(keyCounts)}; ${refusedOnes.length} channels of "costless" refused and ${allowedOnes.length} of "allowed" not; ${SHOWN_COSTLESS.length + SHOWN_KEYED.length + SHOWN_COUNTED.length} forms shown; a list reached two ways is two errors at one place, and a schema named through a namespace import is not read`;
}

/* The game of `costless-play`: the `costless` fixture without the modules that declare what the build refuses. */
const costlessPlay = path.join(out, "costless-play");
const UNPLAYED = [path.join("shared", "net.ts"), path.join("shared", "keyed.ts")];
/* What the runtime raises where a map or a set is made with a key it does not take: types/init.luau t.map, t.set. */
const RAISED_KEY = /a map key is \w+, and a map key has to be something the receiver can look it up by|a set of \w+ cannot be looked up on the other side/;
/* What the runtime raises for a list and for a map: Ir.luau lowerArray, lowerMap. */
const RAISED = /t\.array was given an element that costs no bytes, no flags and no instances|t\.map was given a key and a value that together cost no bytes, no flags and no instances/;
/* What it raises for a map or a set whose least count is past the values of its key: Ir.luau lowerMap. */
const RAISED_COUNT = /(t\.map|t\.set) was declared with at least (\d+) entries, and its key can only take (\d+) different values/;
/*
	What it raises for the subject of a replicated channel that is a table: Channel.luau, before the
	schema is lowered. A list or a map is such a subject, so this is what a schema the build refuses for
	what it counts gets as a subject, and the rule of Ir.luau is not reached there.
*/
const RAISED_SUBJECT = /nw\.replicate cannot key its values by an? \w+ subject/;

/*
	The build's rule against the runtime's, schema by schema.

	The build says which channels of tests/transformer/src/costless it refuses. The same folder without
	shared/net.ts and shared/keyed.ts, the modules that declare those, is built by rbxtsc with the
	transformer, in silence: nothing in it is a channel the build reads and refuses. Played under lune,
	its server makes a channel of every schema of shared/schemas.ts and prints what the runtime
	answered. The runtime has to raise its own error for exactly the schemas the build refused, as
	`data`, and for those also as what a query returns. As the subject of a replicated channel it has
	to raise on each of them too, there for the kind of the subject, which it asks first. It declares
	every channel of shared/allowed.ts, and values of five of them cross the wire.

	The same for a key that is no key. The server calls every function of shared/keys.ts and makes a
	channel of the map or the set it gets. The build read the same expression as the `data` of a channel
	of shared/keyed.ts, and what each said has to be the same of the four: the runtime raises where the
	map is made and the build refuses the key, or the runtime raises where the channel is made and the
	build refuses what the map counts, or both refuse a least count the key cannot reach and give the
	same count and the same number of values, or neither says anything.
*/
function playCostless() {
	const build = buildFolder("costless-play");
	const read = reportedOver("costless", build, { unused: "off" });
	const refused = costlessIn(read.diagnostics);
	const other = read.diagnostics.filter(one => !COSTLESS.test(one.message) && !KEYED.test(one.message) && !COUNTED.test(one.message) && !ONE_VALUE.test(one.message));
	if (other.length > 0) fail(`the build reports of tests/transformer/src/costless something that is none of the four errors the fixture is for:\n  ${other.map(one => one.message).join("\n  ")}`);
	const keys = keyCases();
	const keyed = keyVerdicts(keys, read.diagnostics);
	const [refusedOnes, allowedOnes] = [costlessChannels("net.ts", "costless"), costlessChannels("allowed.ts", "allowed")];

	const source = own(path.join(costlessPlay, "src"));
	fs.cpSync(path.join(fixtures, "costless"), source, { recursive: true });
	for (const file of UNPLAYED) fs.rmSync(path.join(source, file));
	const game = rbxtsc("costless", "costless-play", { unused: "off" }, [], source);
	if (game.status !== 0 || diagnosticsOf(game.output).length > 0) fail(`rbxtsc has to build the game, which declares none of the refused channels, in silence; it exited with ${game.status}\n${game.output}`);

	const target = path.join(costlessPlay, "costless-play.rbxl");
	place(costlessPlay, target);
	const done = play(target, { server: 11, Alice: 2, Bob: 2 }, path.join(costlessPlay, "signature.txt"), "--log");
	if (done.status !== 0) fail(`the game did not play through\n${done.output}`);

	const verdicts = new Map();
	for (const [, name, key, verdict, raised] of done.output.matchAll(/^ {2}\[server\] CASE (\w+) (data|returns|subject) (declared|refused)(?: (.*))?$/gm)) {
		const refusal = RAISED.test(raised ?? "") ? "refused" : key === "subject" && RAISED_SUBJECT.test(raised ?? "") ? "refused as a subject" : `raised something else: ${raised}`;
		verdicts.set(`${name} ${key}`, verdict === "declared" ? "declared" : refusal);
	}
	const exported = [...fs.readFileSync(path.join(source, "shared", "schemas.ts"), "utf8").matchAll(/^export const (\w+) = /gm)].map(found => found[1]);
	const problems = [];
	const counts = { refused: 0, declared: 0, subjects: 0 };
	for (const name of exported) {
		const [denied, permitted] = [refusedOnes.some(one => one.key === name), allowedOnes.some(one => one.key === name)];
		if (denied === permitted) {
			problems.push(`${name} of shared/schemas.ts has to be the data of one channel, costless.${name} or allowed.${name}, for the build to have said something of it`);
			continue;
		}
		const built = refused.has(`${denied ? "costless" : "allowed"}.${name}`) ? "refused" : "declared";
		counts[built] += 1;
		const ran = verdicts.get(`${name} data`);
		if (ran !== built) problems.push(`${name}: the build says ${built}, and the runtime, making a channel of it, ${ran ?? "said nothing"}`);
		/* Elsewhere in a declaration the runtime has other rules too, so only what the build refuses is held to it there. */
		const returned = verdicts.get(`${name} returns`);
		if (built === "refused" && returned !== "refused") problems.push(`${name}: the build refuses it, and the runtime, given it as returns, ${returned ?? "said nothing"}`);
		/* A list or a map is no subject, and the runtime says that before it lowers the schema. Either way the declaration the build refuses is one it raises on. */
		const subject = verdicts.get(`${name} subject`);
		if (built === "refused" && subject !== "refused" && subject !== "refused as a subject") problems.push(`${name}: the build refuses it, and the runtime, given it as subject, ${subject ?? "said nothing"}`);
		if (built === "refused" && subject === "refused as a subject") counts.subjects += 1;
	}
	/* A map or a set as the runtime takes it: made and declared, raised on where it is made, or raised on where a channel is made of it. */
	const ran = new Map();
	for (const [, name, verdict, raised] of done.output.matchAll(/^ {2}\[server\] KEY (\w+) (declared|refused)(?: (.*))?$/gm)) {
		const short = RAISED_COUNT.exec(raised ?? "");
		const refusal = RAISED_KEY.test(raised ?? "") ? "key" : RAISED.test(raised ?? "") ? "costless" : short ? countVerdict(short[1], short[2], short[3]) : `raised something else: ${raised}`;
		ran.set(name, verdict === "declared" ? "declared" : refusal);
	}
	const keyCounts = { key: 0, costless: 0, count: 0, declared: 0 };
	for (const { name, expression } of keys) {
		const [built, played] = [keyed.get(name), ran.get(name)];
		if (built !== played) problems.push(`${name}, ${expression}: the build says ${built}, and the runtime ${played ?? "said nothing"}`);
		else if (kindOf(built) in keyCounts) keyCounts[kindOf(built)] += 1;
		else problems.push(`${name}, ${expression}: ${built}`);
	}
	if (ran.size !== keys.length) problems.push(`the game printed ${ran.size} verdicts on a map or a set, where shared/keys.ts makes ${keys.length}`);
	if (tooFewKinds(keyCounts)) problems.push(`of the maps and sets, ${kindsSaid(keyCounts)}, too few of one kind to be the cases this was written for`);
	if (verdicts.size !== exported.length * 3) problems.push(`the game printed ${verdicts.size} verdicts, where shared/schemas.ts exports ${exported.length} schemas and each is tried three ways`);
	if (counts.refused < 27 || counts.declared < 13) problems.push(`${counts.refused} schemas are refused and ${counts.declared} declared, too few to be the cases this was written for`);
	if (problems.length > 0) fail(`${problems.join("\n")}\n${done.output}`);
	return `rbxtsc built the game without the refused declarations in silence; under lune the runtime raised its own error for each of the ${counts.refused} schemas the build refuses, as data and as what a query returns, and raised on each as a subject (on ${counts.subjects} of them for the kind of the subject, before it lowers the schema), and declared each of the ${counts.declared} the build lets through; of the ${keys.length} maps and sets of shared/keys.ts it raised where the map is made on the ${keyCounts.key} the build refuses for their key, where the channel is made on the ${keyCounts.costless} the build refuses for entries that cost nothing, with the same least count and the same number of values on the ${keyCounts.count} the build refuses for a count their key cannot reach, and on none of the other ${keyCounts.declared}; ${done.output.split(/\r?\n/).at(-1)}`;
}

/*
	(N3) The build goes through, and warns once at each channel the program does not use from both
	ends, and at no other: not at one used in a way it cannot follow. Then the same program with the
	setting that makes those errors, and the one that turns them off.

	(PLAN-M4 D-4) The first of them that rbxtsc prints, and no other, has the line that says where the
	setting stands: by default as it is printed, and with "warn" and "error" written as the factory
	reports them.
*/
function unused() {
	const withIt = rbxtsc("unused", "unused", true);
	const expected = expectWarnings(withIt, "unused");
	expectSettingLine(diagnosticsOf(withIt.output).map(one => one.under), "default", `tests/transformer/src/unused, as rbxtsc prints it\n${withIt.output}`);

	const factory = loadTransformer().default;
	const call = callerIn("unused", "3.0.0");
	const options = compilerOptions(path.join(fixtures, "unused"), withIt.game);
	const program = ts.createProgram(sourcesOf("unused"), options);
	const reported = setting => ts.transform([], [call(factory, program, { transform: "x", rojo: relative(withIt.project), unused: setting }, { ts })], options).diagnostics ?? [];
	const said = found => found.map(one => `${ts.DiagnosticCategory[one.category]} ${textOf(one)}`).join("\n");
	const asErrors = reported("error");
	if (asErrors.length !== expected.length || asErrors.some(one => one.category !== ts.DiagnosticCategory.Error)) {
		fail(`with "unused": "error", ${expected.length} errors are expected, and it reported\n${said(asErrors)}`);
	}
	expectSettingLine(asErrors.map(underOf), "error", `tests/transformer/src/unused with "unused": "error"\n${said(asErrors)}`);
	const written = reported("warn");
	if (written.length !== expected.length || written.some(one => one.category !== ts.DiagnosticCategory.Warning)) {
		fail(`with "unused": "warn", ${expected.length} warnings are expected, and it reported\n${said(written)}`);
	}
	expectSettingLine(written.map(underOf), "warn", `tests/transformer/src/unused with "unused": "warn"\n${said(written)}`);
	const off = reported("off");
	if (off.length > 0) fail(`with "unused": "off" it still reported\n${off.map(textOf).join("\n")}`);
	return `${expected.length} warnings, each once at its channel, and the game is built; the same ${expected.length} as errors with "unused": "error", none with "off"; the line of the setting under the first alone, by default and with "warn" and "error" written`;
}

/*
	(P) roblox-ts in watch mode calls the transformer again for every change and compiles only the files
	that changed and what imports them. Here that is done by hand: the factory is called on a program,
	then on the same program with a module that declares added, and each time only some of the files are
	put through. A script that is left out, and that should now import the new module first, is warned
	of until it comes through. And an incremental build, where no later run can know what an earlier
	one compiled, is refused.
*/
function partial() {
	const factory = loadTransformer().default;
	const call = callerIn("partial", "3.0.0");
	const { project, game } = buildFolder("partial");
	const base = path.join(fixtures, "plain");
	const entry = { transform: "rbxts-transformer-netweave", rojo: relative(project) };
	const named = name => path.join(base, name);

	const pass = (changes, compiled, more = {}) => {
		const options = compilerOptions(base, game, more);
		const overlay = new Map(Object.entries(changes).map(([name, text]) => [path.resolve(named(name)), text]));
		const host = ts.createCompilerHost(options);
		const { fileExists, readFile, getSourceFile } = host;
		host.fileExists = file => overlay.has(path.resolve(file)) || fileExists.call(host, file);
		host.readFile = file => overlay.get(path.resolve(file)) ?? readFile.call(host, file);
		host.getSourceFile = (file, version, ...rest) => {
			const text = overlay.get(path.resolve(file));
			return text === undefined ? getSourceFile.call(host, file, version, ...rest) : ts.createSourceFile(file, text, version, true);
		};
		const program = ts.createProgram([...new Set([...sourcesOf("plain"), ...overlay.keys()])], options, host);
		const files = compiled.map(name => program.getSourceFile(named(name)) ?? fail(`the program has no ${name}`));
		return (ts.transform(files, [call(factory, program, entry, { ts })], options).diagnostics ?? []).map(one => ({
			category: ts.DiagnosticCategory[one.category],
			file: one.file === undefined ? "(no file)" : path.relative(base, one.file.fileName).replaceAll("\\", "/"),
			text: textOf(one),
		}));
	};

	const everything = sourcesOf("plain").map(file => path.relative(base, file));
	const added = {
		"shared/extra.ts": 'import nw, { types as t } from "@rbxts/netweave";\nexport const extra = nw.namespace("extra", { only: nw.signal({ data: t.u8, rate: 1 }) });\n',
		"client/main.client.ts": `${fs.readFileSync(named("client/main.client.ts"), "utf8")}import { extra } from "shared/extra";\nextra.client.only.send(1);\n`,
	};
	const saved = { ...added, "server/main.server.ts": `${fs.readFileSync(named("server/main.server.ts"), "utf8")}\n/* saved again */\n` };
	const stale = [{ category: "Warning", file: "server/main.server.ts", words: "now also ../shared/extra" }];
	const steps = [
		{ name: "the first build, of everything", found: pass({}, everything), expect: [] },
		{ name: "a module that declares is added, and one script imports it", found: pass(added, ["shared/extra.ts", "client/main.client.ts"]), expect: stale },
		{ name: "a build of nothing", found: pass(added, []), expect: stale },
		{ name: "the other script is saved again", found: pass(saved, ["server/main.server.ts"]), expect: [] },
		{ name: "a build of nothing, after it", found: pass(saved, []), expect: [] },
		{ name: "an incremental build", found: pass(saved, everything, { incremental: true, tsBuildInfoFile: relative(path.join(game, "tsconfig.tsbuildinfo")) }), expect: [{ category: "Error", file: "(no file)", words: "cannot keep its imports right in an incremental build" }] },
	];
	const problems = [];
	for (const step of steps) {
		/* The new channel has a sender and no listener, which N3 says too; it is not what this is about. */
		const found = step.found.filter(one => !one.text.includes("is sent and nothing listens"));
		const fits = found.length === step.expect.length && step.expect.every((want, index) => found[index].category === want.category && found[index].file === want.file && found[index].text.includes(want.words));
		if (!fits) problems.push(`${step.name}: reported ${found.length === 0 ? "nothing" : found.map(one => `${one.category} at ${one.file}: ${one.text}`).join("; ")}`);
	}
	if (problems.length > 0) fail(problems.join("\n"));
	return `${steps.length} builds: a script left out of one is warned of until it is compiled again, and an incremental build is refused`;
}

/* (e) The game absent-* plays, built with the transformer: it builds, and nothing requires the stub. */
function macros() {
	const withIt = rbxtsc("macros", "macros", true);
	expectSuccess(withIt, "macros");
	const schemas = fs.readFileSync(path.join(withIt.game, "shared", "schemas.luau"), "utf8");
	if (schemas.includes('"macros"')) fail(`schemas.luau still imports the macros:\n${schemas}`);
	if (!schemas.includes("netweaveTypes.u8")) fail(`schemas.luau does not hold types.u8:\n${schemas}`);
	return "built, and schemas.luau holds types.u8 where the macro was, with no import of the stub";
}

function compileAbsent() {
	const bare = rbxtsc("macros", "absent", false);
	expectSuccess(bare, "macros");
	const luau = luauOf(bare.game);
	if (luau.length !== sourcesOf("macros").length) fail(`${sourcesOf("macros").length} sources became ${luau.length} Luau files`);
	return `${luau.length} Luau files, built without the transformer`;
}

function place(folder, target) {
	const done = run("rojo", ["build", path.join(folder, "default.project.json"), "--output", target]);
	if (done.status !== 0) fail(`rojo exited with ${done.status}\n${done.output}`);
	return `${relative(target)}, ${fs.statSync(target).size} bytes`;
}

/* tools/place.luau over a place, with what each side has to assert. */
function play(target, expected, signature, ...more) {
	const file = typeof expected === "string" ? expected : path.join(path.dirname(signature), "expected.json");
	if (typeof expected !== "string") fs.writeFileSync(file, JSON.stringify(expected));
	return run("lune", ["run", "tools/place", relative(target), relative(file), relative(signature), ...more]);
}

/*
	(d) Criterion 6: the game stops on its first line, the one that imports the macro, with the stub's
	error at that line of the game, on the server and on each client.
*/
function playAbsent() {
	const done = play(absentPlace, { server: 1, Alice: 1, Bob: 1 }, path.join(absent, "signature.txt"));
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

// The game that is played -----------------------------------------------------------------------------

/* The sizes the build works out for the program of a tsconfig, or of a fixture. */
function sizesOf(config, base = root) {
	const parsed = ts.parseJsonConfigFileContent(config, ts.sys, base);
	if (parsed.errors.length > 0) fail(textOf(parsed.errors[0]));
	const program = ts.createProgram(parsed.fileNames, { ...parsed.options, noEmit: true });
	return loadTransformer().channelSizes(ts, program);
}

const wireSizes = () => sizesOf(optionsFor(path.join(fixtures, "wire"), path.join(wire, "game")));

/*
	The game is built with the one warning it marks: of the namespace nothing imports, which nothing can
	then use (N3). A build that warns still writes its Luau.
*/
function compileWire() {
	const withIt = rbxtsc("wire", "wire", true);
	const expected = expectWarnings(withIt, "wire");
	for (const name of ["settings", "extra"]) {
		const importers = sourcesOf("wire").filter(file => new RegExp(`from "shared/${name}"|import "shared/${name}"`).test(fs.readFileSync(file, "utf8")));
		if (importers.length > 0) fail(`${relative(importers[0])} imports shared/${name}, which this game has to leave to the build`);
	}
	return `${sourcesOf("wire").length} sources, built with ${expected.length} warning; no file imports shared/settings or shared/extra`;
}

/*
	Both were loaded first all the same: the settings were in force when the first namespace was
	declared (N1), and the namespace nobody imports is in the protocol of both sides (D-4). And the
	longest packet each side put on the unreliable remote is as long as the build said its channel can
	be, which is the limit the game set and not a byte over (N2).
*/
function playWire() {
	const done = play(wirePlace, { server: 9, Alice: 8, Bob: 8 }, wireSignature);
	if (done.status !== 0) fail(`the place did not play through\n${done.output}`);
	const sized = wireSizes();
	const packetOf = name => sized.find(one => one.name === name)?.packet ?? fail(`the build has no size for ${name}`);
	const problems = [];
	for (const [side, channel] of [["server", "wire.brim"], ["Alice", "wire.edge"], ["Bob", "wire.edge"]]) {
		const largest = new RegExp(`^${side}: .* sent unreliable packets up to (\\d+) bytes$`, "m").exec(done.output)?.[1];
		if (Number(largest) !== packetOf(channel)) problems.push(`${side} sent ${channel} as ${largest} bytes, and the build works out ${packetOf(channel)}`);
	}
	if (packetOf("wire.edge") !== 200 || packetOf("wire.brim") !== 200) problems.push("wire.edge and wire.brim are not the 200 bytes settings.ts allows, so the limit is not what was reached");
	if (problems.length > 0) fail(`${problems.join("\n")}\n${done.output}`);
	return `${done.output.split(/\r?\n/).at(-1)}; settings and both declarations loaded first; wire.edge and wire.brim crossed at 200 bytes, the limit and what the build worked out`;
}

/* What `nw.signature()` says of each channel, in the order of their ids: Protocol.luau describeLayout. */
function signatureOf(file) {
	const channels = [];
	for (const line of fs.readFileSync(file, "utf8").split("\n")) {
		const head = /^([^|=(]+)\|(\w+)$/.exec(line);
		const layout = /^(data|returns|subject|change)=(static|counted)\/(nil|\d+)\/(\d+)\/(nil|\d+):/.exec(line);
		if (head) channels.push({ name: head[1], class: head[2], layouts: {} });
		else if (layout && channels.length > 0) {
			const number = text => (text === "nil" ? undefined : Number(text));
			channels.at(-1).layouts[layout[1]] = { framing: layout[2], fixedSize: number(layout[3]), maxSize: Number(layout[4]), instances: number(layout[5]) };
		}
	}
	if (channels.length === 0) fail(`${relative(file)} holds no signature: it is what nw.signature() returns, which the game has to print`);
	return channels;
}

/*
	(N2) The build and the runtime work a size out separately: the runtime in Luau when the game starts
	(Ir.luau), the build in TypeScript before there is a game (sizes.ts). A build that came out a byte
	lower would let through a channel the runtime then refuses to send, and one a byte higher would
	refuse a channel that works. So for every channel of three played games, and every schema of it the
	runtime prints, the build has to have read the schema and reached the same four numbers, and the
	same id.
*/
function sizes() {
	const games = [
		/* Its net.ts declares one namespace in a function, to see it refused: the build says its ids are the least they can be. */
		{ name: "tests/consumer", sized: () => sizesOf(ts.readConfigFile(at("tsconfig.consumer.json"), ts.sys.readFile).config), signature: consumerSignature, exact: false },
		{ name: "tests/consumer-macro", sized: () => sizesOf(ts.readConfigFile(at("tsconfig.consumer-macro.json"), ts.sys.readFile).config), signature: macroSignature, exact: true },
		{ name: "tests/transformer/src/wire", sized: wireSizes, signature: wireSignature, exact: true },
	];
	const told = [];
	for (const game of games) {
		const theirs = signatureOf(game.signature);
		const ours = game.sized();
		const problems = [];
		let layouts = 0;
		theirs.forEach((channel, index) => {
			const mine = ours.find(one => one.name === channel.name);
			if (mine === undefined) return problems.push(`${channel.name} is in the played game and the build did not find it`);
			if (mine.class !== channel.class) problems.push(`${channel.name} is a ${channel.class}, and the build reads ${mine.class}`);
			if (mine.id !== index + 1) problems.push(`${channel.name} has id ${index + 1}, and the build says ${mine.id}`);
			if (mine.exact !== game.exact) problems.push(`${channel.name}: the build is ${mine.exact ? "" : "not "}sure of its id, and should ${game.exact ? "" : "not "}be`);
			for (const label of ["data", "returns", "subject"]) {
				const want = channel.layouts[label];
				const have = mine[label];
				if (want === undefined && have === undefined) continue;
				if (want === undefined || have === undefined) {
					problems.push(`${channel.name} ${label}: ${want === undefined ? "the runtime has none and the build has one" : "the build could not read the schema"}`);
					continue;
				}
				layouts += 1;
				const said = one => `${one.framing}/${one.fixedSize ?? "nil"}/${one.maxSize}/${one.instances ?? "nil"}`;
				if (said(want) !== said(have)) problems.push(`${channel.name} ${label}: the runtime says ${said(want)}, and the build ${said(have)}`);
			}
		});
		for (const mine of ours) {
			if (!theirs.some(channel => channel.name === mine.name)) problems.push(`${mine.name} is a channel to the build, and the played game has none of that name`);
		}
		if (problems.length > 0) fail(`${game.name}:\n  ${problems.join("\n  ")}`);
		told.push(`${game.name} ${theirs.length} channels, ${layouts} layouts`);
	}
	return `the build and the runtime agree on every id and every size (${told.join("; ")})`;
}

// The race ------------------------------------------------------------------------------------------

const studioSources = () => listFiles(path.join(studio, "src")).filter(file => file.endsWith(".ts"));

/* (T6) tests/studio, as it is, built with the transformer. Nothing of it is changed, and tests/studio/studio.rbxl is not this. */
function compileRace() {
	const withIt = rbxtsc("studio", "race", true, [], path.join(studio, "src"));
	if (withIt.status !== 0 || withIt.output !== "") fail(`rbxtsc exited with ${withIt.status} on tests/studio/src and printed\n${withIt.output}`);
	const luau = luauOf(withIt.game);
	if (luau.length !== studioSources().length) fail(`${studioSources().length} sources became ${luau.length} Luau files`);
	return `${luau.length} Luau files of tests/studio/src, built with the transformer`;
}

/* The order that loses the race, and the game passes what it passes in any other: every script loaded the declaration first. */
function playRace() {
	const done = play(racePlace, path.join(studio, "expected.json"), path.join(race, "signature.txt"), "--race");
	if (done.status !== 0) fail(`tests/studio, built with the transformer, did not play through under --race\n${done.output}`);
	return `${done.output.split(/\r?\n/).at(-1)}, in the order that loses the race`;
}

/*
	The same game and the same order without the transformer: the script that imports netweave alone
	starts first, the server's packet seals the numbering as soon as it ends, and the next script's
	declaration is refused. This is what makes the pass above mean something.
*/
function playRaceBare() {
	const folder = path.join(out, "race-bare");
	fs.mkdirSync(folder, { recursive: true });
	const done = play(studioPlace, path.join(studio, "expected.json"), path.join(folder, "signature.txt"), "--race");
	if (done.status === 0) fail(`tests/studio/studio.rbxl played through under --race, where the race has to be lost\n${done.output}`);
	const sealed = "the namespace studio was declared after the protocol was sealed";
	const raised = done.output.split(/\r?\n/).filter(text => text.startsWith("FAILED ") && text.includes(sealed));
	for (const side of ["Alice", "Bob"]) {
		if (!raised.some(text => text.startsWith(`FAILED ${side}: a thread raised`))) fail(`${side} did not raise "${sealed}"\n${done.output}`);
	}
	return `tests/studio/studio.rbxl, built without it, loses: on each client "${sealed}"`;
}

/*
	(M1-S1) tests/studio-macro, the place for the Studio check of PLAN-M1, built without the transformer.
	tools/consumer.mjs plays the same sources built with it, and this is what that pass is worth: here
	every script that reaches a schema stops at the import of the macros, the script that imports only
	netweave finds no namespace, and the server never prints its verdict.
*/
function playStudioMacroBare() {
	const bare = rbxtsc("studio-macro", "studio-macro-bare", false, [], path.join(studioMacro, "src"));
	if (bare.status !== 0 || bare.output !== "") fail(`rbxtsc exited with ${bare.status} on tests/studio-macro/src and printed\n${bare.output}`);
	const target = path.join(bare.folder, "bare.rbxl");
	place(bare.folder, target);
	const done = play(target, path.join(studioMacro, "expected.json"), path.join(bare.folder, "signature.txt"), "--log");
	if (done.status === 0) fail(`tests/studio-macro, built without the transformer, played through\n${done.output}`);

	const net = fs.readFileSync(path.join(bare.game, "shared", "net.luau"), "utf8").split(/\r?\n/);
	const line = net.findIndex(text => text.includes('"macros"')) + 1;
	if (line === 0) fail(`net.luau does not import the macros, so this place does not need the transformer:\n${net.join("\n")}`);
	const stub = `a thread raised: runtime error: ReplicatedStorage.TS.net:${line}: ${STUB}`;
	const problems = [];
	const lines = done.output.split(/\r?\n/);
	for (const side of ["server", "Alice", "Bob"]) {
		if (!lines.includes(`FAILED ${side}: ${stub}`)) problems.push(`${side} did not raise the stub's error at ReplicatedStorage.TS.net:${line}`);
	}
	for (const side of ["Alice", "Bob"]) {
		if (!lines.some(text => text.startsWith(`FAILED ${side}: d4: a script that imports only netweave has every namespace`))) {
			problems.push(`${side}'s script that imports only netweave did not find the namespaces missing`);
		}
	}
	if (done.output.includes("[M1-S1] RESULT")) problems.push("the server printed a verdict, so it ran past the import");
	if (problems.length > 0) fail(`${problems.join("\n")}\n${done.output}`);
	return `tests/studio-macro, built without it, does not play: server, Alice and Bob each stopped at ReplicatedStorage.TS.net:${line} with the stub's error, and no verdict was printed`;
}

// Watch mode ----------------------------------------------------------------------------------------

/* What `rbxtsc -w` prints when a compilation begins and when it is over. */
const WATCH_BEGINS = ["Starting compilation in watch mode...", "File change detected. Starting incremental compilation..."];
const WATCHED = /Found \d+ errors?\. Watching for file changes\./g;
const WATCH_SECONDS = 90;
/* How long nothing has to be printed for a compilation to be the last one of a save, in milliseconds. */
const WATCH_QUIET = 300;

/*
	(P) `rbxtsc -w` itself, where `partial` calls the factory the way watch mode is understood to. A
	copy of the `plain` fixture is watched, and three files are saved one at a time:

	  1. a module that declares is added, which no file imports. roblox-ts compiles that file alone, so
	     both scripts keep the imports they had: each is warned of, and its Luau is what it was.
	  2. one script is saved again. It is compiled with the new import, and the other is still warned of.
	  3. the other script is saved. Nothing is left to warn of.

	A compilation is over when rbxtsc says so, and each wait is for that line and not for a length of
	time, so a slow machine makes this slower and not wrong.
*/
async function watch() {
	const { folder, project, game } = buildFolder("watch");
	const source = path.join(folder, "src");
	fs.cpSync(path.join(fixtures, "plain"), source, { recursive: true });
	const config = optionsFor(source, game);
	config.compilerOptions.plugins = pluginsFor(project);
	const tsconfig = tsconfigOf("watch");
	fs.writeFileSync(tsconfig, JSON.stringify(config, null, "\t"));

	const child = spawn(process.execPath, [cli, "build", "-w", "-p", tsconfig, "--type", "game", "--rojo", project, "--includePath", path.join(folder, "include")], { cwd: root });
	let printed = "";
	let exited;
	for (const stream of [child.stdout, child.stderr]) stream.on("data", chunk => (printed += chunk.toString().replace(/\x1b\[[0-9;]*m|\x1bc/g, "")));
	const gone = new Promise(resolve => child.on("exit", status => resolve((exited = status ?? "killed"))));

	/*
		What the last compilation since `from` printed, once rbxtsc has finished every one it began and
		has been quiet for a while: one save can be two changes to the watcher, and so two compilations.
	*/
	const compilation = async from => {
		const deadline = Date.now() + WATCH_SECONDS * 1000;
		let length = -1;
		let quiet = 0;
		for (;;) {
			const since = printed.slice(from);
			if (printed.length !== length) [length, quiet] = [printed.length, Date.now()];
			const begun = WATCH_BEGINS.map(words => since.split(words).length - 1).reduce((sum, count) => sum + count);
			const over = since.match(WATCHED)?.length ?? 0;
			if (over > 0 && over === begun && Date.now() - quiet >= WATCH_QUIET) return since.slice(Math.max(...WATCH_BEGINS.map(words => since.lastIndexOf(words))));
			if (exited !== undefined) fail(`rbxtsc -w exited with ${exited}\n${printed}`);
			if (Date.now() > deadline) fail(`rbxtsc -w did not finish a compilation in ${WATCH_SECONDS} seconds\n${printed}`);
			await new Promise(resolve => setTimeout(resolve, 25));
		}
	};
	const save = async (name, text) => {
		const from = printed.length;
		fs.writeFileSync(path.join(source, name), text);
		return compilation(from);
	};
	const luau = name => fs.readFileSync(path.join(game, name.replace(/\.ts$/, ".luau")), "utf8");
	const extra = 'TS.import(script, game:GetService("ReplicatedStorage"), "TS", "extra")';
	const scripts = ["client/main.client.ts", "server/main.server.ts"];
	const stale = name => ({ file: relative(path.join(source, name)), line: 1, code: "netweave", category: "warning", words: "now also ../shared/extra" });
	const problems = [];
	const expect = (step, output, warned, imports) => {
		try {
			compare(diagnosticsOf(output), warned.map(stale), { output });
		} catch (error) {
			problems.push(`${step}: ${error.message}`);
		}
		for (const name of scripts) {
			const has = luau(name).includes(extra);
			if (has !== imports.includes(name)) problems.push(`${step}: ${name} ${has ? "imports" : "does not import"} shared/extra first`);
		}
	};

	try {
		const first = await compilation(0);
		if (diagnosticsOf(first).length > 0) fail(`the first compilation of the plain fixture printed\n${first}`);
		for (const name of scripts) if (!luau(name).includes(DECLARES)) fail(`${name} does not import the declaration after the first compilation`);

		/* Held in no name, so that nothing is said of a channel nobody uses (N3), which is not what this is about. */
		const declared = 'import nw, { types as t } from "@rbxts/netweave";\nnw.namespace("extra", { only: nw.signal({ data: t.u8, rate: 1 }) });\n';
		expect("a module that declares is added", await save("shared/extra.ts", declared), scripts, []);
		if (!fs.existsSync(path.join(game, "shared", "extra.luau"))) problems.push("a module that declares is added: rbxtsc did not compile it");

		const saved = name => `${fs.readFileSync(path.join(source, name), "utf8")}\n/* saved again */\n`;
		expect("one script is saved again", await save(scripts[1], saved(scripts[1])), [scripts[0]], [scripts[1]]);
		expect("the other script is saved", await save(scripts[0], saved(scripts[0])), [], scripts);
	} finally {
		child.kill();
		await gone;
		fs.rmSync(tsconfig, { force: true });
	}
	if (problems.length > 0) fail(`${problems.join("\n")}\n${printed}`);
	return "rbxtsc -w: a module that declares was added, and each script was warned of until it was saved and compiled with the new import";
}

/*
	The line hints.ts adds after an error of TypeScript's: a key of a declaration or of nw.configure that
	is misspelt (`misspelt`), a handler TypeScript cannot resolve the decorator of (`mishandled`), and a
	declaration without a key its class needs or with a value of the wrong kind for a key, written in the
	call and passed in a variable (`misdeclared`, PLAN-M4 N5). Each error once, worded as a build without
	the transformer words it, and after it its line, once, in the message category; and none after an
	error it has nothing to add to. Without the warnings of N3, which `mishandled` would earn on every
	channel.
*/
function hints() {
	const told = [];
	for (const [fixture, decorated] of [
		["misspelt", false],
		["mishandled", true],
		["misdeclared", false],
	]) {
		const build = (name, withIt) => (decorated ? rbxtscDecorated(fixture, name, withIt) : rbxtsc(fixture, name, withIt));
		const expected = expectedOf(fixture);
		const notes = expected.filter(one => one.category === "message");
		if (notes.length === 0) fail(`tests/transformer/src/${fixture} notes nothing, so no line of hints.ts would be checked`);
		const bare = build(`${fixture}-bare`, false);
		expectFailure(bare, fixture);
		compare(diagnosticsOf(bare.output), expected.filter(one => one.category !== "message"), bare);

		const withIt = build(fixture, { unused: "off" });
		expectFailure(withIt, fixture);
		const found = diagnosticsOf(withIt.output);
		compare(found, expected, withIt);
		for (const one of found.filter(one => one.code !== "netweave")) {
			const same = diagnosticsOf(bare.output).find(other => where(other) === where(one));
			if (same.message !== one.message) fail(`${where(one)} says "${one.message}", and TypeScript says "${same.message}"`);
		}
		/* Right after the error it is about: the next diagnostic printed after it, at the same place. */
		for (const [index, one] of found.entries()) {
			if (one.category !== "message") continue;
			const before = found[index - 1];
			if (before === undefined || before.category !== "error" || before.file !== one.file || before.line !== one.line) {
				fail(`${where(one)} is not right after the error of its line\n${withIt.output}`);
			}
		}
		const several = expectUnderNotes(found, withIt);
		if (fixture === "misdeclared" && several < 2) fail(`tests/transformer/src/misdeclared has ${several} lines that name several keys a channel needs, so nothing holds the lines under one`);
		told.push(`${fixture} ${notes.length} of ${expected.length - notes.length}`);
	}
	return `a line after the errors it has something to add to, in the message category, each once and the error as TypeScript words it (${told.join(", ")})`;
}

/*
	What is printed under a line of hints.ts: its link alone. The one exception is the line that names
	several keys a channel needs, which has a line for each under it, in the order it names them: the
	key and what it is, in the words the line for that key alone has in the same build. Gives how many
	such lines there were.
*/
function expectUnderNotes(found, build) {
	const notes = found.filter(one => one.code === "netweave" && one.category === "message");
	const alone = notes.flatMap(one => /^nw\.\w+ needs (`\w+`: .+)$/.exec(one.message)?.[1] ?? []);
	let several = 0;
	for (const one of notes) {
		const named = /^nw\.\w+ needs ((?:`\w+`, )*`\w+` and `\w+`)$/.exec(one.message);
		const keys = named ? [...named[1].matchAll(/`(\w+)`/g)].map(key => key[1]) : [];
		if (named) several += 1;
		const under = one.under.slice(0, -1);
		const wanted = keys.map(key => alone.find(line => line.startsWith(`\`${key}\`: `)) ?? `\`${key}\`: (what the key is, which no line of this build says for it alone)`);
		if (under.join("\n") !== wanted.join("\n")) {
			fail(`${where(one)} "${one.message}" has to have under it ${wanted.length === 0 ? "its link alone" : `${wanted.join(" | ")} and then its link`}, and has: ${one.under.join(" | ")}\n${build.output}`);
		}
	}
	return several;
}

// Handlers (PLAN-M2) --------------------------------------------------------------------------------

/*
	rbxtsc as `rbxtsc` above runs it, for a game that writes `@listen` and `@handle`: with the option
	roblox-ts's decorators need, which no other build here has, or with `options` in its place.
*/
function rbxtscDecorated(fixture, name, withIt, extra = [], options = { experimentalDecorators: true }, source = path.join(fixtures, fixture)) {
	const { folder, project, game } = buildFolder(name);
	const config = optionsFor(source, game);
	Object.assign(config.compilerOptions, options);
	const tsconfig = tsconfigOf(name);
	config.compilerOptions.plugins = withIt === false ? [] : pluginsFor(project, withIt === true ? {} : withIt);
	fs.writeFileSync(tsconfig, JSON.stringify(config, null, "\t"));
	try {
		const args = [cli, "build", "-p", tsconfig, "--type", "game", "--rojo", project, "--includePath", path.join(folder, "include")];
		return { ...run(process.execPath, [...args, ...extra]), game, project, folder };
	} finally {
		fs.rmSync(tsconfig, { force: true });
	}
}

/* How many handlers decorated.ts of the `bound` fixture attaches on each side: a comparison of two files with none would pass too. */
const ATTACHED = { server: 10, client: 3 };

/*
	(Criterion 2) Every way a method is attached, with a decorator (decorated.ts) and by hand (hand.ts):
	the Luau of the two is the same line for line, which is what makes a decorator's output code a game
	could have written (D-1). They attach to two namespaces of one table, since a channel has one
	handler, so the one line that differs is the module each takes its namespace from.
*/
function bound() {
	const withIt = rbxtscDecorated("bound", "bound", { unused: "off" }, ["--writeTransformedFiles"]);
	expectSuccess(withIt, "bound");
	for (const file of luauOf(withIt.game)) {
		if (fs.readFileSync(file, "utf8").includes('"macros"')) fail(`${relative(file)} imports the stub of the macros`);
	}
	let lines = 0;
	for (const [side, count] of Object.entries(ATTACHED)) {
		const decorated = code(path.join(withIt.game, side, "decorated.luau"));
		const hand = code(path.join(withIt.game, side, "hand.luau")).map(line => line.replace('"TS", "twin")', '"TS", "net")'));
		const differ = [];
		for (let index = 0; index < Math.max(decorated.length, hand.length); index++) {
			if (decorated[index] !== hand[index]) differ.push(`  decorated: ${decorated[index] ?? "(nothing)"}\n  hand:      ${hand[index] ?? "(nothing)"}`);
		}
		if (differ.length > 0) fail(`${side}/decorated.luau is not ${side}/hand.luau:\n${differ.slice(0, 10).join("\n")}`);
		const attached = decorated.filter(line => /:(listen|handle)\(function\(/.test(line)).length;
		if (attached !== count) fail(`${side}/decorated.luau attaches ${attached} handlers, where its ${count} decorators have to be ${count} calls`);
		const transformed = fs.readFileSync(path.join(withIt.game, side, "decorated.transformed.ts"), "utf8");
		if (/@(listen|handle)\b/.test(transformed)) fail(`${side}/decorated.transformed.ts still has a decorator of netweave's:\n${transformed}`);
		if (side === "server" && !transformed.includes('@tag("kept")')) fail("server/decorated.transformed.ts lost @tag, a decorator that is not netweave's");
		lines += decorated.length;
	}
	return `${ATTACHED.server + ATTACHED.client} decorators, ${lines} lines of Luau the same as by hand; a decorator of the game's own left in place`;
}

const NEEDS_OPTION = '@listen and @handle of @rbxts/netweave/macros need "experimentalDecorators": true in compilerOptions of tsconfig.json';

/*
	(Criterion 4: H1 to H4) Each decorator the build cannot attach, once, on its line, and where
	TypeScript refuses it first, TypeScript's diagnostic alone. Without the warnings of N3 and H5, which
	this fixture would earn on every channel and every class.

	(H0) Then the `bound` fixture without the option its decorators need. TypeScript says of every
	decorator that it cannot resolve it, and nothing of the option; the build names it, once.
*/
function unbound() {
	const withIt = rbxtscDecorated("unbound", "unbound", { unused: "off" });
	expectFailure(withIt, "unbound");
	const expected = expectedOf("unbound");
	compare(diagnosticsOf(withIt.output), expected, withIt);
	/* (PLAN-M4 D-5) The other handler of a channel that has two, and each of the others of one that has three, as a second code frame. */
	expectElsewhere(withIt, ["two handlers"]);

	const plain = rbxtscDecorated("bound", "unbound-plain", { unused: "off" }, [], {});
	expectFailure(plain, "bound");
	const found = diagnosticsOf(plain.output);
	const ours = found.filter(one => one.code === "netweave");
	if (ours.length !== 1 || ours[0].category !== "error" || !ours[0].message.startsWith(NEEDS_OPTION)) {
		fail(`without experimentalDecorators the build has to say once that the decorators need it, and it said\n${ours.map(one => one.message).join("\n") || "nothing"}\n${plain.output}`);
	}
	/* Its decorators and the game's own: TypeScript resolves none of them without the option. */
	const theirs = found.filter(one => one.code === "1241" && one.file.endsWith("/decorated.ts")).length;
	if (theirs < ATTACHED.server + ATTACHED.client) fail(`TypeScript refused ${theirs} decorators of the bound fixture, which has ${ATTACHED.server + ATTACHED.client} of netweave's\n${plain.output}`);
	const own = expected.filter(one => one.code === "netweave" && one.category === "error").length;
	const notes = expected.filter(one => one.category === "message").length;
	return `${own} refusals of the build's and ${expected.length - own - notes} of TypeScript's, each once where it is, and ${notes} lines after TypeScript's; the other handlers of a channel shown as second code frames; without experimentalDecorators, one diagnostic that names it`;
}

/*
	(Criterion 7, H5) A decorator is the `listen` or `handle` it stands for: the build goes through, and
	warns of a channel only a decorator hears and nothing sends, of one a decorator hears on the side it
	never arrives, and of a class whose handlers attach in a constructor nothing calls. It warns of no
	channel for being heard by a decorator alone, and of no class that is static, constructed or handed
	on. Then the same program with the setting that makes those errors, and the one that turns them off.

	(PLAN-M4 D-4) The class is the first of them that is printed, so it is the one with the line that
	says where the setting stands, and no channel after it has the line.
*/
function heard() {
	const withIt = rbxtscDecorated("heard", "heard", true);
	const expected = expectWarnings(withIt, "heard");
	const printed = diagnosticsOf(withIt.output);
	if (!printed[0].message.includes("has handlers")) fail(`the class nothing constructs is not the first warning of tests/transformer/src/heard, so nothing shows the line of the setting under one\n${withIt.output}`);
	expectSettingLine(printed.map(one => one.under), "default", `tests/transformer/src/heard, as rbxtsc prints it\n${withIt.output}`);

	const factory = loadTransformer().default;
	const call = callerIn("heard", "3.0.0");
	const options = compilerOptions(path.join(fixtures, "heard"), withIt.game, { experimentalDecorators: true });
	const program = ts.createProgram(sourcesOf("heard"), options);
	const reported = setting => ts.transform([], [call(factory, program, { transform: "x", rojo: relative(withIt.project), unused: setting }, { ts })], options).diagnostics ?? [];
	const asErrors = reported("error");
	if (asErrors.length !== expected.length || asErrors.some(one => one.category !== ts.DiagnosticCategory.Error)) {
		fail(`with "unused": "error", ${expected.length} errors are expected, and it reported\n${asErrors.map(one => `${ts.DiagnosticCategory[one.category]} ${textOf(one)}`).join("\n")}`);
	}
	const off = reported("off");
	if (off.length > 0) fail(`with "unused": "off" it still reported\n${off.map(textOf).join("\n")}`);
	const classes = expected.filter(one => one.words.includes("has handlers")).length;
	return `${expected.length - classes} channels and ${classes} class warned of, each once; none for a channel a decorator hears and something sends; the line of the setting under the class, which is printed first, and under no channel; errors with "unused": "error", none with "off"`;
}

const handlers = path.join(out, "handlers");
const handlersPlace = path.join(handlers, "handlers.rbxl");
/* What each side of the `handlers` game asserts. */
const HANDLERS_ASSERT = { server: 4, Alice: 3, Bob: 3 };

/* The game of criterion 5, built with the transformer: in silence, every source compiled, and no decorator's import left. */
function compileHandlers() {
	const withIt = rbxtscDecorated("handlers", "handlers", true);
	expectSuccess(withIt, "handlers");
	const luau = luauOf(withIt.game);
	if (luau.length !== sourcesOf("handlers").length) fail(`${sourcesOf("handlers").length} sources became ${luau.length} Luau files`);
	for (const file of luau) {
		if (fs.readFileSync(file, "utf8").includes('"macros"')) fail(`${relative(file)} imports the stub of the macros`);
	}
	return `${luau.length} Luau files, built with the transformer and without a warning`;
}

/*
	(Criterion 5) When a handler attaches, in a played game. The game asserts it: a static method was
	attached when its class was defined, commands that waited were handled inside `new` and after the
	constructor's body, a second `new` is refused by the runtime, and on a client a class constructed
	late is handed what was replicated before it.
*/
function playHandlers() {
	const done = play(handlersPlace, HANDLERS_ASSERT, path.join(handlers, "signature.txt"));
	if (done.status !== 0) fail(`the place did not play through\n${done.output}`);
	return `${done.output.split(/\r?\n/).at(-1)}; static handlers attached at load, the others inside new, a second new refused`;
}

/* The line of a compiled module that first reads a name off the macros, and the name: where the stub stops it. */
function firstMacroOf(file) {
	const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
	for (const [index, text] of lines.entries()) {
		const read = /^local \w+ = (?:_macros|TS\.import\(.*"macros"\))\.(\w+)$/.exec(text);
		if (read) return { line: index + 1, name: read[1] };
	}
	return fail(`${relative(file)} reads nothing off the macros, so it does not need the transformer:\n${lines.join("\n")}`);
}

/*
	(Criterion 6) The same game built without the transformer. It builds: the decorators are functions as
	far as TypeScript knows. And it does not play: the server and each client stop where they import a
	decorator, with the stub's error at that line, before any handler could have been thought attached.
*/
function playHandlersBare() {
	const bare = rbxtscDecorated("handlers", "handlers-bare", false);
	expectSuccess(bare, "handlers");
	const target = path.join(bare.folder, "bare.rbxl");
	place(bare.folder, target);
	const done = play(target, HANDLERS_ASSERT, path.join(bare.folder, "signature.txt"));
	if (done.status === 0) fail(`the handlers game, built without the transformer, played through\n${done.output}`);

	const lines = done.output.split(/\r?\n/);
	const problems = [];
	const stops = [];
	for (const [side, module, script] of [["server", "server/combat.luau", "ServerScriptService.TS.combat"], ["Alice", "client/hud.luau", "TS.hud"], ["Bob", "client/hud.luau", "TS.hud"]]) {
		const { line, name } = firstMacroOf(path.join(bare.game, module));
		const stub = `${script}:${line}: ${STUB.replace(/^schema /, `${name} `)}`;
		const raised = lines.filter(text => text.startsWith(`FAILED ${side}: a thread raised: `));
		if (raised.length !== 1 || !raised[0].endsWith(stub)) problems.push(`${side} has to raise once, at ${stub}\n  and raised ${raised.join("\n  ") || "nothing"}`);
		stops.push(`${side} at ${script.split(".").at(-1)}:${line} (${name})`);
	}
	if (lines.some(text => text.startsWith("CHECK ok new:") || text.includes("CHECK ok handle:"))) problems.push("a check of a handler passed, so the game ran past the import");
	if (problems.length > 0) fail(`${problems.join("\n")}\n${done.output}`);
	return `built without it, the game does not play: ${stops.join(", ")} stopped with the stub's error`;
}

// Where files go: places.ts's resolver against RojoResolver.fromPath ---------------------------------

/*
	places.ts builds roblox-ts's RojoResolver with a quicker searchDirectory (resolverOf). Over Rojo
	projects of every shape rojo-resolver reads, under `base`, both have to give the same resolver: its
	partitions, the files it maps, isGame, its warnings, and the place and side of every file there and
	of the paths a build writes; and where fromPath throws, the same error. Each of these games is read
	before its outDir is written and after, when it holds the Luau of a build. And where rojo-resolver
	is not the one the quicker search copies, or does not have what it uses, it is fromPath itself.
*/
function rojoResolution(base) {
	const { resolverOf } = require(path.join(built, "places.js"));
	const from = { paths: [path.dirname(cli)] };
	const rojo = require(require.resolve("@roblox-ts/rojo-resolver", from));
	const { version } = require(require.resolve("@roblox-ts/rojo-resolver/package.json", from));

	const write = (file, text) => {
		fs.mkdirSync(path.dirname(file), { recursive: true });
		fs.writeFileSync(file, typeof text === "string" ? text : JSON.stringify(text, null, "\t"));
	};
	/* A junction where Windows makes one, a link to a folder elsewhere; and a link to a file, where this may make one. */
	const linkFolder = (target, link) => {
		fs.mkdirSync(path.dirname(link), { recursive: true });
		fs.symlinkSync(target, link, "junction");
	};
	let fileLinks = 0;
	const linkFile = (target, link) => {
		try {
			fs.symlinkSync(target, link, "file");
			fileLinks++;
		} catch (error) {
			if (error.code !== "EPERM") throw error;
		}
	};

	/* The outDir of a build: modules, scripts, init files and folders, as roblox-ts writes them. */
	const fill = (game, count) => {
		for (const side of ["server", "shared", "client"]) {
			write(path.join(game, side, "init.luau"), "return nil\n");
			for (let index = 0; index < count; index++) {
				write(path.join(game, side, `folder${index % 7}`, `module${index}.luau`), "return nil\n");
				write(path.join(game, side, `folder${index % 7}`, "init.luau"), "return nil\n");
			}
			write(path.join(game, side, `main.${side === "client" ? "client" : "server"}.luau`), "\n");
		}
	};

	const folder = own(base);
	const tree = {
		$className: "DataModel",
		ServerScriptService: {
			TS: { $path: "game/server" },
			/* A file, and a .lua one, which rojo-resolver reads as .luau. */
			Thing: { $path: "lib/thing.lua" },
			Settings: { $path: "lib/settings.json" },
			Missing: { $path: "nowhere" },
			Optional: { $path: { optional: "absent" } },
		},
		ReplicatedStorage: {
			TS: { $path: "game/shared" },
			/* A folder with a default.project.json, which stands for the folder. */
			Package: { $path: "package" },
			/* A $path that is itself a junction. */
			Linked: { $path: "linked" },
			Static: { $path: "static" },
		},
		StarterPlayer: { StarterPlayerScripts: { TS: { $path: "game/client" } } },
		Workspace: { $className: "Workspace", Model: { $className: "Model" } },
	};
	write(path.join(folder, "default.project.json"), { name: "game", tree });
	write(path.join(folder, "lib", "thing.luau"), "return nil\n");
	write(path.join(folder, "lib", "settings.json"), "{}");
	write(path.join(folder, "package", "default.project.json"), { name: "package", tree: { $path: "src" } });
	write(path.join(folder, "package", "src", "init.luau"), "return nil\n");
	write(path.join(folder, "elsewhere", "far.luau"), "return nil\n");
	write(path.join(folder, "elsewhere", "deep", "init.luau"), "return nil\n");
	write(path.join(folder, "elsewhere", "deep", "deeper.server.luau"), "\n");
	/* Found only by following a junction. */
	write(path.join(folder, "elsewhere", "deep", "more.project.json"), { name: "More", tree: { $path: "../../vendor/inner" } });
	linkFolder(path.join(folder, "elsewhere"), path.join(folder, "linked"));
	const stat = path.join(folder, "static");
	write(path.join(stat, "a.luau"), "return nil\n");
	/* Projects inside a $path: one beside the files, one whose name begins with a dot, and a folder named like one. */
	write(path.join(stat, "extra.project.json"), { name: "Extra", tree: { $path: "../vendor" } });
	write(path.join(stat, "hidden", ".dot.project.json"), { name: "Dot", tree: { $className: "Folder", Inner: { $path: "../../vendor/inner" } } });
	write(path.join(stat, "named.project.json", "inside.luau"), "return nil\n");
	/* A folder below with a default.project.json, which stands for that folder and everything in it. */
	write(path.join(stat, "sub", "default.project.json"), { name: "Sub", tree: { $path: "code" } });
	write(path.join(stat, "sub", "code", "b.luau"), "return nil\n");
	write(path.join(stat, "sub", "ignored.luau"), "return nil\n");
	write(path.join(folder, "vendor", "v.luau"), "return nil\n");
	write(path.join(folder, "vendor", "inner", "i.luau"), "return nil\n");
	/* Links inside a $path: to a folder, which is searched, and to a file. */
	linkFolder(path.join(folder, "elsewhere"), path.join(stat, "through"));
	linkFile(path.join(folder, "lib", "thing.luau"), path.join(stat, "linked.luau"));
	/* A game that is not a DataModel. */
	write(path.join(folder, "plain.project.json"), { name: "plain", tree: { $path: "game/shared" } });

	/* What fromPath cannot read. */
	write(path.join(folder, "broken", "syntax.project.json"), "{ not json");
	write(path.join(folder, "broken", "invalid.project.json"), { name: 1, tree: {} });
	write(path.join(folder, "nested", "default.project.json"), { name: "nested", tree: { $path: "src" } });
	write(path.join(folder, "nested", "src", "inner.project.json"), "{ not json either");
	write(path.join(folder, "dangling", "default.project.json"), { name: "dangling", tree: { $path: "src" } });
	write(path.join(folder, "dangling", "src", "ok.luau"), "return nil\n");
	write(path.join(folder, "gone", "x.luau"), "return nil\n");
	linkFolder(path.join(folder, "gone"), path.join(folder, "dangling", "src", "link"));
	fs.rmSync(path.join(folder, "gone"), { recursive: true });

	/* Everything the resolver keeps, and what it says of each file and of what a build writes. */
	const probes = () => [
		...listFiles(folder),
		...["server/main.server.luau", "server/new.luau", "shared/folder3/init.luau", "client/main.client.luau", "client/fresh.client.luau"].map(file => path.join(folder, "game", file)),
		path.join(stat, "through", "deep", "deeper.server.luau"),
		path.join(folder, "linked", "far.luau"),
		path.join(stat, "linked.luau"),
		path.join(folder, "elsewhere", "far.luau"),
		path.join(folder, "nowhere", "x.luau"),
		path.join(folder, "lib", "thing.lua"),
	];
	const snapshotOf = resolver => {
		const kept = Object.fromEntries(
			Object.keys(resolver)
				.filter(key => key !== "searchDirectory")
				.sort()
				.map(key => [key, resolver[key] instanceof Map ? [...resolver[key]] : resolver[key]]),
		);
		const places = probes().map(file => {
			const rbxPath = resolver.getRbxPathFromFilePath(file);
			return [relative(file), rbxPath?.join(".") ?? null, rbxPath ? resolver.getNetworkType(rbxPath) : null, rbxPath ? resolver.isIsolated(rbxPath) : null];
		});
		return JSON.stringify({ kept, places }, null, "\t");
	};
	/* rojo, with fromPath counted: the quicker search falls back on it. */
	let fromPaths = 0;
	const counted = (Base = rojo.RojoResolver) => ({
		...rojo,
		RojoResolver: class extends Base {
			static fromPath(file) {
				fromPaths++;
				return rojo.RojoResolver.fromPath(file);
			}
		},
	});
	const outcomeOf = call => {
		try {
			return { snapshot: snapshotOf(call()) };
		} catch (error) {
			return { error: `${error.constructor.name}: ${error.message}` };
		}
	};
	const firstDifference = (a, b) => {
		const left = a.split("\n");
		const right = b.split("\n");
		const index = left.findIndex((line, at) => line !== right[at]);
		return `line ${index + 1}: ${left[index]} | ${right[index]}`;
	};

	const projects = [
		{ name: "the game", file: path.join(folder, "default.project.json") },
		{ name: "a project that is not a game", file: path.join(folder, "plain.project.json") },
		{ name: "a project file that is not JSON", file: path.join(folder, "broken", "syntax.project.json"), throws: true },
		{ name: "a project file that is not a Rojo project", file: path.join(folder, "broken", "invalid.project.json") },
		{ name: "a project inside a $path that is not JSON", file: path.join(folder, "nested", "default.project.json"), throws: true },
		{ name: "a junction to a folder that is gone", file: path.join(folder, "dangling", "default.project.json"), throws: true },
		{ name: "no project file", file: path.join(folder, "none.project.json"), throws: true },
	];
	const problems = [];
	let compared = 0;
	const compare = (name, expected, call, fallsBack) => {
		fromPaths = 0;
		const found = outcomeOf(call);
		compared++;
		if (expected.error !== undefined || found.error !== undefined) {
			if (expected.error !== found.error) problems.push(`${name}: fromPath ${expected.error ? `threw ${expected.error}` : "read it"}, places.ts ${found.error ? `threw ${found.error}` : "read it"}`);
		} else if (expected.snapshot !== found.snapshot) {
			problems.push(`${name}: not what fromPath found, ${firstDifference(expected.snapshot, found.snapshot)}`);
		}
		if (fallsBack !== fromPaths > 0) problems.push(`${name}: ${fallsBack ? "did not fall back on fromPath" : "fell back on fromPath, so the quicker search was not what was compared"}`);
	};
	const game = path.join(folder, "game");
	for (const state of ["before a build", "after a build"]) {
		if (state === "after a build") fill(game, 40);
		for (const one of projects) {
			const expected = outcomeOf(() => rojo.RojoResolver.fromPath(one.file));
			if (one.throws === true && expected.error === undefined) problems.push(`${one.name}: fromPath read it, and this is to be a project it cannot read`);
			compare(`${one.name}, ${state}`, expected, () => resolverOf(counted(), version, one.file), one.throws === true);
		}
	}

	/* Where the quicker search is not for this rojo-resolver, fromPath. */
	const file = path.join(folder, "default.project.json");
	const expected = outcomeOf(() => rojo.RojoResolver.fromPath(file));
	const without = member =>
		class extends rojo.RojoResolver {
			constructor() {
				super();
				this[member] = undefined;
			}
		};
	const fallbacks = [
		{ name: "another rojo-resolver", call: () => resolverOf(counted(), "1.1.1", file) },
		{ name: "no version", call: () => resolverOf(counted(), undefined, file) },
		{ name: "a resolver without searchDirectory", call: () => resolverOf(counted(without("searchDirectory")), version, file) },
		{ name: "a resolver without parseConfig", call: () => resolverOf(counted(without("parseConfig")), version, file) },
		{ name: "a resolver without rbxPath", call: () => resolverOf(counted(without("rbxPath")), version, file) },
		{
			name: "a parseConfig that throws",
			call: () =>
				resolverOf(
					counted(
						class extends rojo.RojoResolver {
							parseConfig() {
								throw new TypeError("not the parseConfig of 1.1.0");
							}
						},
					),
					version,
					file,
				),
		},
	];
	for (const one of fallbacks) compare(one.name, expected, one.call, true);
	if (problems.length > 0) fail(problems.join("\n"));
	return `${compared} reads of ${projects.length} Rojo projects before and after a build and ${fallbacks.length} where it falls back, each what fromPath gives (${fileLinks === 0 ? "no link to a file: this account may not make one" : `${fileLinks} link to a file`})`;
}

// The proxy (build time candidate S) ----------------------------------------------------------------

/*
	Once a transformer has run, roblox-ts compiles a second program, the proxy, from the files it
	printed. The transformer makes it from its own program's SourceFiles wherever it changed nothing
	(packages/netweave-transformer/src/proxy.ts), and only when it is the build's one transformer.

	    node tools/check-transformer.mjs proxy         rbxtsc with the transformer alone and with another
	                                                   beside it, with and without declarations, and the
	                                                   factory called as compileFiles.js calls it
	    node tools/check-transformer.mjs proxy-watch   `rbxtsc -w`: each save is compiled from its own program

	The witness in a build is a comment. roblox-ts carries a block comment over into the Luau as the file
	it compiles has it: parsed again from printed text, as the printer indents it, and as the program's
	own SourceFile, as it was written, which is what a build without the transformer writes.
*/
const proxySource = path.join(fixtures, "proxy");
/* By name without .ts: the files of the fixture the transformer changes, and the ones it leaves as they are. */
const PROXY_CHANGED = ["shared/net", "server/main.server", "client/main.client"];
const PROXY_KEPT = ["shared/value", "client/loading.client"];
const PROXY_ALL = [...PROXY_CHANGED, ...PROXY_KEPT];
/* The comment of shared/value.ts in its Luau, indented as it was written. */
const AS_WRITTEN = "\n\t\tA module the transformer leaves as it is.";

/* A transformer that changes nothing, for a build that runs it beside this one. */
function otherTransformer(folder) {
	const file = path.join(folder, "other.js");
	fs.writeFileSync(file, "module.exports = () => () => file => file;\n");
	return { transform: `./${relative(file)}` };
}

/* rbxtsc over the proxy fixture: without the transformer (false), with it "alone", or with another "beside" it. */
function rbxtscProxy(name, plugins, declaration = false) {
	const { folder, project, game } = buildFolder(name);
	const config = optionsFor(proxySource, game);
	config.compilerOptions.declaration = declaration;
	config.compilerOptions.plugins = plugins === false ? [] : plugins === "alone" ? pluginsFor(project) : [...pluginsFor(project), otherTransformer(folder)];
	const tsconfig = tsconfigOf(name);
	fs.writeFileSync(tsconfig, JSON.stringify(config, null, "\t"));
	try {
		const args = [cli, "build", "-p", tsconfig, "--type", "game", "--rojo", project, "--includePath", path.join(folder, "include")];
		const done = { ...run(process.execPath, args), game, project, folder };
		expectSuccess(done, "proxy");
		return done;
	} finally {
		fs.rmSync(tsconfig, { force: true });
	}
}

/*
	The builds. With the transformer alone, a file it leaves as it is is byte for byte the build without
	it, and a file it changes is what roblox-ts's own proxy makes of it. With another transformer beside
	it, the proxy is roblox-ts's own: the same files differ from the build without it by their comments
	alone. With declarations, every .d.ts is the one roblox-ts's own proxy writes.
*/
function proxyBuilds() {
	const bare = rbxtscProxy("proxy-bare", false);
	const alone = rbxtscProxy("proxy-alone", "alone");
	const beside = rbxtscProxy("proxy-beside", "beside");
	const aloneDeclared = rbxtscProxy("proxy-alone-decl", "alone", true);
	const besideDeclared = rbxtscProxy("proxy-beside-decl", "beside", true);
	const file = (build, name, extension = ".luau") => path.join(build.game, `${name}${extension}`);
	const read = (build, name, extension) => fs.readFileSync(file(build, name, extension), "utf8");
	const problems = [];
	if (!read(alone, "shared/value").includes(AS_WRITTEN)) problems.push("shared/value.luau does not have the comment of shared/value.ts as it was written");
	for (const name of PROXY_KEPT) {
		if (read(alone, name) !== read(bare, name)) problems.push(`${name}.luau, which the transformer leaves as it is, is not byte for byte the build without it`);
		if (read(beside, name) === read(bare, name)) problems.push(`${name}.luau is byte for byte the build without the transformer with another transformer beside it, where the proxy is roblox-ts's own`);
		if (code(file(beside, name)).join("\n") !== code(file(bare, name)).join("\n")) problems.push(`${name}.luau with another transformer beside it differs from the build without it by more than its comments`);
	}
	for (const name of PROXY_CHANGED) {
		if (read(alone, name) === read(bare, name)) problems.push(`${name}.luau is the build without the transformer, which has to change it`);
		if (read(alone, name) !== read(beside, name)) problems.push(`${name}.luau, which the transformer changes, is not what roblox-ts's own proxy compiles of it`);
	}
	const declarations = build => listFiles(build.game).filter(one => one.endsWith(".d.ts")).map(one => path.relative(build.game, one).replaceAll("\\", "/")).sort();
	const declared = declarations(aloneDeclared);
	if (declared.length !== PROXY_ALL.length || declared.join() !== declarations(besideDeclared).join()) {
		problems.push(`the declaration builds wrote ${declared.join(", ")} and ${declarations(besideDeclared).join(", ")}`);
	}
	for (const name of PROXY_ALL) {
		if (fs.existsSync(file(aloneDeclared, name, ".d.ts")) && read(aloneDeclared, name, ".d.ts") !== read(besideDeclared, name, ".d.ts")) {
			problems.push(`${name}.d.ts is not the one roblox-ts's own proxy writes`);
		}
		if (read(aloneDeclared, name) !== read(alone, name)) problems.push(`${name}.luau of the declaration build is not that of the build without declarations`);
	}
	if (problems.length > 0) fail(problems.join("\n"));
	return `${PROXY_KEPT.length} files left as they are byte for byte the build without the transformer, ${PROXY_CHANGED.length} changed ones as roblox-ts compiles them; roblox-ts's own proxy beside another transformer; ${declared.length} .d.ts the same`;
}

const WATCHER = at("node_modules", "roblox-ts", "out", "Project", "transformers", "createTransformerWatcher.js");
/* roblox-ts's getPluginConfigs as far as these programs need it: the entries of tsconfig.json that name a transform. */
const PLUGIN_CONFIGS = 'exports.getPluginConfigs = file => JSON.parse(require("fs").readFileSync(file, "utf8")).compilerOptions.plugins.filter(one => typeof one.transform === "string");\n';

/*
	A stand-in for roblox-ts 3.0.0's transformers folder, under out/proxy-calls/<name>: the file that calls
	the factory, roblox-ts's watcher as it is or the text `watcher`, and getPluginConfigs or the text
	`configs`. Each is loaded, as roblox-ts has them loaded when it calls a transformer; false leaves one out.
*/
function robloxTsAt(name, { watcher = fs.readFileSync(WATCHER, "utf8"), configs = PLUGIN_CONFIGS } = {}) {
	const folder = own(path.join(out, "proxy-calls", name));
	const transformers = path.join(folder, "out", "Project", "transformers");
	fs.mkdirSync(transformers, { recursive: true });
	fs.writeFileSync(path.join(folder, "package.json"), JSON.stringify({ name: "roblox-ts", version: "3.0.0" }));
	const load = (base, text) => {
		const file = path.join(transformers, base);
		fs.writeFileSync(file, text);
		return require(file);
	};
	return {
		folder,
		call: load("createTransformerList.js", "module.exports = (factory, ...args) => factory(...args);\n"),
		watchers: watcher === false ? undefined : load("createTransformerWatcher.js", watcher),
		configs: configs === false ? undefined : load("getPluginConfigs.js", configs),
	};
}

/*
	The factory called as compileFiles.js calls it, from stand-ins for roblox-ts, and the proxy the watcher
	gives after: which files of it are the program's own SourceFiles and which are parsed from what was
	printed. Then the same watcher for later builds, as `rbxtsc -w` keeps it in `data`; another transformer
	beside it; and a roblox-ts whose insides are not what proxy.ts expects, where nothing throws and the
	transformer changes what it changes, and the proxy is roblox-ts's own.
*/
function proxyCalls() {
	const factory = loadTransformer().default;
	const { project, game } = buildFolder("proxy-calls");
	const named = name => path.join(proxySource, `${name}.ts`);
	const entry = { transform: "rbxts-transformer-netweave", rojo: project };
	const beside = [entry, { transform: "./other" }];
	const printer = ts.createPrinter();
	/* What is not the fixture is parsed once for all of these programs. */
	const shared = new Map();
	const inFixture = file => path.resolve(file).startsWith(proxySource + path.sep);

	const programFor = (robloxTs, plugins, changes = {}) => {
		const tsconfig = path.join(robloxTs.folder, "tsconfig.json");
		fs.writeFileSync(tsconfig, JSON.stringify({ compilerOptions: { plugins } }));
		const options = { ...compilerOptions(proxySource, game), configFilePath: tsconfig };
		const overlay = new Map(Object.entries(changes).map(([name, text]) => [path.resolve(named(name)), text]));
		const host = ts.createCompilerHost(options);
		const { getSourceFile } = host;
		host.getSourceFile = (file, version, ...rest) => {
			const text = overlay.get(path.resolve(file));
			if (text !== undefined) return ts.createSourceFile(file, text, version, true);
			if (inFixture(file)) return getSourceFile.call(host, file, version, ...rest);
			if (!shared.has(file)) shared.set(file, getSourceFile.call(host, file, version, ...rest));
			return shared.get(file);
		};
		return ts.createProgram(sourcesOf("proxy"), options, host);
	};

	/* compileFiles.js: the factory, the watcher `data` keeps, the files put through and printed, and the proxy. */
	const compile = (robloxTs, data, program, names) => {
		const transformer = robloxTs.call(factory, program, entry, { ts });
		if (typeof robloxTs.watchers?.createTransformerWatcher === "function") data.watcher ??= robloxTs.watchers.createTransformerWatcher(program);
		const files = names.map(name => program.getSourceFile(named(name)) ?? fail(`the program has no ${name}.ts`));
		const result = ts.transform(files, [transformer], program.getCompilerOptions());
		const printed = new Map();
		for (const [index, file] of result.transformed.entries()) {
			const text = printer.printFile(file);
			printed.set(names[index], text);
			data.watcher?.updateFile(file.fileName, text);
		}
		const proxy = typeof data.watcher?.service?.getProgram === "function" ? data.watcher.service.getProgram() : undefined;
		return { program, printed, diagnostics: (result.diagnostics ?? []).map(textOf), proxy };
	};

	const problems = [];
	const sourceOf = (step, name) => step.proxy?.getSourceFile(named(name));
	const kept = (label, step, names) => {
		for (const name of names) if (sourceOf(step, name) !== step.program.getSourceFile(named(name))) problems.push(`${label}: ${name}.ts of the proxy is not the program's own SourceFile`);
	};
	const parsed = (label, step, names, printed = step.printed) => {
		for (const name of names) {
			const mine = sourceOf(step, name);
			if (mine === undefined || mine === step.program.getSourceFile(named(name)) || mine.text !== printed.get(name)) {
				problems.push(`${label}: ${name}.ts of the proxy is not parsed from the text that was printed of it`);
			}
		}
	};
	const sound = (label, step) => {
		if (step.diagnostics.length > 0) problems.push(`${label}: the transformer reported ${step.diagnostics.join("; ")}`);
		/* As compileFiles.js checks the proxy: file by file, the files it compiles. */
		const errors = step.proxy === undefined ? [] : PROXY_ALL.flatMap(name => ts.getPreEmitDiagnostics(step.proxy, sourceOf(step, name))).filter(one => one.category === ts.DiagnosticCategory.Error);
		if (errors.length > 0) problems.push(`${label}: the proxy has errors: ${errors.map(textOf).join("; ")}`);
	};
	const attempt = (label, work) => {
		try {
			return work();
		} catch (error) {
			problems.push(`${label}: threw ${error.stack}`);
			return undefined;
		}
	};

	/* The transformer alone, and the same watcher for the builds after, as `rbxtsc -w` keeps it. */
	const alone = robloxTsAt("alone");
	const data = {};
	const first = attempt("alone", () => compile(alone, data, programFor(alone, [entry]), PROXY_ALL));
	if (first === undefined) fail(problems.join("\n"));
	sound("alone", first);
	kept("alone", first, PROXY_KEPT);
	parsed("alone", first, PROXY_CHANGED);

	const value = fs.readFileSync(named("shared/value"), "utf8").replace('"hello"', '"hello again"');
	const script = `${fs.readFileSync(named("server/main.server"), "utf8")}print("saved again");\n`;
	const changes = { "shared/value": value, "server/main.server": script };
	const second = attempt("a later build", () => compile(alone, data, programFor(alone, [entry], changes), ["shared/value", "server/main.server"]));
	if (second !== undefined) {
		sound("a later build", second);
		kept("a later build", second, PROXY_KEPT);
		if (!sourceOf(second, "shared/value")?.text.includes('"hello again"')) problems.push("a later build: shared/value.ts of the proxy is not the one saved last");
		parsed("a later build", second, ["server/main.server"]);
		/* Not compiled again: the text roblox-ts's own watcher has for them, from the build before. */
		parsed("a later build", second, ["shared/net", "client/main.client"], first.printed);
		const third = attempt("a build of nothing", () => compile(alone, data, programFor(alone, [entry], changes), []));
		if (third !== undefined) {
			kept("a build of nothing", third, PROXY_KEPT);
			parsed("a build of nothing", third, ["server/main.server"], second.printed);
			parsed("a build of nothing", third, ["shared/net", "client/main.client"], first.printed);
			if (sourceOf(third, "shared/net") !== sourceOf(second, "shared/net")) problems.push("a build of nothing: shared/net.ts was parsed again, from the text it had");
		}
	}

	/* Each of these has roblox-ts's own proxy, or none, and the transformer changes what it changes. */
	const same = (label, step) => {
		if (step === undefined) return;
		if (step.diagnostics.join() !== first.diagnostics.join()) problems.push(`${label}: the transformer reported ${step.diagnostics.join("; ") || "nothing"}`);
		for (const name of PROXY_ALL) if (step.printed.get(name) !== first.printed.get(name)) problems.push(`${label}: ${name}.ts was printed otherwise than with the transformer alone`);
	};
	const theirs = (label, step) => {
		if (step === undefined) return;
		same(label, step);
		if (step.proxy === undefined) problems.push(`${label}: there is no proxy`);
		else parsed(label, step, PROXY_ALL);
	};
	const besides = robloxTsAt("beside");
	theirs("another transformer beside it", attempt("beside", () => compile(besides, {}, programFor(besides, beside), PROXY_ALL)));

	const unloaded = robloxTsAt("no-watcher", { watcher: false });
	same("no watcher loaded", attempt("no watcher loaded", () => compile(unloaded, {}, programFor(unloaded, [entry]), PROXY_ALL)));
	const notFunction = robloxTsAt("watcher-not-a-function", { watcher: 'exports.createTransformerWatcher = "not a function";\n' });
	same("a watcher export that is not a function", attempt("not a function", () => compile(notFunction, {}, programFor(notFunction, [entry]), PROXY_ALL)));
	if (notFunction.watchers.createTransformerWatcher !== "not a function") problems.push("a watcher export that is not a function was replaced");
	const otherShape = robloxTsAt("watcher-other-shape", { watcher: "exports.made = { service: {}, updateFile() {} };\nexports.createTransformerWatcher = () => exports.made;\n" });
	const shaped = {};
	same("a watcher of another shape", attempt("another shape", () => compile(otherShape, shaped, programFor(otherShape, [entry]), PROXY_ALL)));
	if (shaped.watcher !== otherShape.watchers.made) problems.push("a watcher of another shape was not handed on as it was");
	const throwing = robloxTsAt("configs-throw", { configs: 'exports.getPluginConfigs = () => { throw new Error("unreadable"); };\n' });
	theirs("a getPluginConfigs that throws", attempt("configs throw", () => compile(throwing, {}, programFor(throwing, [entry]), PROXY_ALL)));
	const noConfigs = robloxTsAt("no-configs", { configs: false });
	theirs("no getPluginConfigs loaded", attempt("no configs", () => compile(noConfigs, {}, programFor(noConfigs, [entry]), PROXY_ALL)));
	/* The program is the transformer's to read, and one call of it throws only when the proxy is made from it. */
	const unmade = robloxTsAt("proxy-throws");
	const breaking = program => Object.create(program, { getProjectReferences: { value: () => fail("getProjectReferences, as a proxy that cannot be made") } });
	theirs("a proxy that cannot be made", attempt("proxy throws", () => compile(unmade, {}, breaking(programFor(unmade, [entry])), PROXY_ALL)));

	if (problems.length > 0) fail(problems.join("\n"));
	return `the proxy has the program's own ${PROXY_KEPT.length} files and parses the ${PROXY_CHANGED.length} changed, build after build of one watcher; roblox-ts's own beside another transformer, and in 6 roblox-ts insides it does not expect, none of which threw`;
}

function proxy() {
	return `${proxyBuilds()}; ${proxyCalls()}`;
}

/*
	`rbxtsc -w` over a copy of the proxy fixture: the first compilation, then a module the transformer
	leaves as it is, a script it changes and a module it changes, saved one at a time. Each is compiled
	from what was saved, and the module left as it is keeps its comment as it was written: the proxy of
	every compilation is made from the program of that compilation.
*/
async function proxyWatch() {
	const { folder, project, game } = buildFolder("proxy-watch");
	const source = path.join(folder, "src");
	fs.cpSync(proxySource, source, { recursive: true });
	const config = optionsFor(source, game);
	config.compilerOptions.plugins = pluginsFor(project);
	const tsconfig = tsconfigOf("proxy-watch");
	fs.writeFileSync(tsconfig, JSON.stringify(config, null, "\t"));

	const child = spawn(process.execPath, [cli, "build", "-w", "-p", tsconfig, "--type", "game", "--rojo", project, "--includePath", path.join(folder, "include")], { cwd: root });
	let printed = "";
	let exited;
	for (const stream of [child.stdout, child.stderr]) stream.on("data", chunk => (printed += chunk.toString().replace(/\x1b\[[0-9;]*m|\x1bc/g, "")));
	const gone = new Promise(resolve => child.on("exit", status => resolve((exited = status ?? "killed"))));
	/* As in watch(): the last compilation since `from`, once every one begun is over and rbxtsc is quiet. */
	const compilation = async from => {
		const deadline = Date.now() + WATCH_SECONDS * 1000;
		let length = -1;
		let quiet = 0;
		for (;;) {
			const since = printed.slice(from);
			if (printed.length !== length) [length, quiet] = [printed.length, Date.now()];
			const begun = WATCH_BEGINS.map(words => since.split(words).length - 1).reduce((sum, count) => sum + count);
			const over = since.match(WATCHED)?.length ?? 0;
			if (over > 0 && over === begun && Date.now() - quiet >= WATCH_QUIET) return since;
			if (exited !== undefined) fail(`rbxtsc -w exited with ${exited}\n${printed}`);
			if (Date.now() > deadline) fail(`rbxtsc -w did not finish a compilation in ${WATCH_SECONDS} seconds\n${printed}`);
			await new Promise(resolve => setTimeout(resolve, 25));
		}
	};
	const luau = name => fs.readFileSync(path.join(game, `${name}.luau`), "utf8");
	const problems = [];
	const step = async (label, name, edit, expect) => {
		let output;
		if (name === undefined) output = await compilation(0);
		else {
			const from = printed.length;
			const file = path.join(source, `${name}.ts`);
			fs.writeFileSync(file, edit(fs.readFileSync(file, "utf8")));
			output = await compilation(from);
		}
		if (diagnosticsOf(output).length > 0) problems.push(`${label}: rbxtsc printed\n${output}`);
		for (const [file, words, has = true] of expect) {
			if (luau(file).includes(words) !== has) problems.push(`${label}: ${file}.luau ${has ? "does not have" : "has"} ${JSON.stringify(words)}`);
		}
	};
	const declares = `\n${DECLARES}\n`;
	try {
		await step("the first compilation", undefined, undefined, [
			["shared/value", AS_WRITTEN],
			["server/main.server", declares],
		]);
		await step("a module left as it is, saved", "shared/value", text => text.replace('"hello"', '"hello again"'), [
			["shared/value", 'local greeting = "hello again"'],
			["shared/value", AS_WRITTEN],
		]);
		await step("a script the transformer changes, saved", "server/main.server", text => `${text}print("saved again");\n`, [
			["server/main.server", 'print("saved again")'],
			["server/main.server", declares],
			["shared/value", 'local greeting = "hello again"'],
		]);
		await step("a module the transformer changes, saved", "shared/net", text => `${text}export const extra = 1;\n`, [
			["shared/net", "local extra = 1"],
			["shared/net", '"macros"', false],
			["shared/value", AS_WRITTEN],
		]);
	} finally {
		child.kill();
		await gone;
		fs.rmSync(tsconfig, { force: true });
	}
	if (problems.length > 0) fail(`${problems.join("\n")}\n${printed}`);
	return "rbxtsc -w: 4 compilations, each of what was saved, and the module left as it is with its comment as it was written in each";
}

// init (cli.ts) -------------------------------------------------------------------------------------

/*
	tests/init/<case>/before.jsonc is a tsconfig.json, and after.jsonc what `init` makes of it, byte for
	byte. template is what `npm create roblox-ts` writes: the files of create-roblox-ts 2.0.5's game
	template as they are, with a line on top that says so, and the package.json it wrote for a folder
	named template-game on 2026-11-29. comments is a file with comments of both kinds and trailing
	commas, other-plugin one with another transformer's entry.
*/
const initCases = at("tests", "init");
const initCli = path.join(built, "cli.js");
const installedTransformer = at("node_modules", "rbxts-transformer-netweave");
ELSEWHERE.set(installedTransformer, "consumer.mjs macro-pack");

/* `init`, in `folder`, with the CLI at `cli`: its exit code and what it printed. */
function runInit(folder, cli = initCli) {
	const done = spawnSync(process.execPath, [cli, "init"], { cwd: folder, encoding: "utf8" });
	if (done.error) fail(`node did not start: ${done.error.message}`);
	return { status: done.status, output: `${done.stdout}${done.stderr}`.trimEnd() };
}

/* The lines `init` printed under one heading, without the heading. */
function blockOf(output, heading) {
	const lines = output.split(/\r?\n/);
	const start = lines.indexOf(heading);
	if (start === -1) return [];
	const end = lines.indexOf("", start);
	return lines.slice(start + 1, end === -1 ? undefined : end);
}

/*
	A tsconfig.json through `init` twice: the first run makes `after` of `before` and exits with 0, as
	the packages of this repository are the ones it asks for; the second changes nothing and keeps every
	option.
*/
function initTwice(folder, name, before, after) {
	fs.mkdirSync(folder, { recursive: true });
	const file = path.join(folder, "tsconfig.json");
	fs.writeFileSync(file, before);
	const first = runInit(folder);
	if (first.status !== 0) fail(`${name}: init exited with ${first.status}\n${first.output}`);
	const made = fs.readFileSync(file, "utf8");
	if (made !== after) fail(`${name}: init made\n${made}\nwhere it has to make\n${after}\n${first.output}`);
	const second = runInit(folder);
	const again = fs.readFileSync(file, "utf8");
	const kept = blockOf(second.output, "tsconfig.json");
	if (second.status !== 0 || again !== after || kept.length === 0 || kept.some(line => !line.trimStart().startsWith("kept "))) {
		fail(`${name}: a second init has to change nothing, keep every option and exit with 0, and it exited with ${second.status}\n${second.output}`);
	}
	return blockOf(first.output, "tsconfig.json").filter(line => line.trimStart().startsWith("changed ")).length;
}

/* A package.json under node_modules of `folder`, which `init` finds before the ones of this repository. */
function fakePackage(folder, name, version) {
	const target = path.join(folder, "node_modules", ...name.split("/"));
	fs.mkdirSync(target, { recursive: true });
	fs.writeFileSync(path.join(target, "package.json"), JSON.stringify({ name, version }));
}

/*
	What `init` prints of the packages, with `{version}` and `{range}` for this package's version and peer range,
	`{next}` for the minor after the range and `{minor}` for the range's own, so a new minor needs no edit here.
*/
const INIT_NEWER = [
	"packages",
	"  differs  roblox-ts 2.3.0, which has to be 3.0.0",
	"  ok       typescript 5.5.3, the one roblox-ts loads",
	"  differs  @rbxts/compiler-types 3.0.1, which has to be 3.0.0-types.0",
	"  differs  @rbxts/netweave {next}.0, newer than {range}, which rbxts-transformer-netweave {version} works with as {range}: install the rbxts-transformer-netweave released with it",
	"",
	"To install the versions above, run",
	"  npm install --save-dev rbxts-transformer-netweave@{next}",
	"  npm install --save-dev --save-exact roblox-ts@3.0.0 @rbxts/compiler-types@3.0.0-types.0",
	"",
	"3 things are left to do by hand.",
];
const INIT_OLDER = [
	"  differs  @rbxts/netweave 0.0.9, which rbxts-transformer-netweave {version} works with as {range}",
	"",
	"To install the versions above, run",
	"  npm install @rbxts/netweave@{minor}",
	"",
	"One thing is left to do by hand.",
];

function init() {
	const folder = own(path.join(out, "init"));
	const cases = fs.readdirSync(initCases).filter(name => fs.statSync(path.join(initCases, name)).isDirectory());
	if (cases.length === 0) fail("tests/init holds no case");
	const said = [];
	for (const name of cases) {
		const read = file => fs.readFileSync(path.join(initCases, name, file), "utf8");
		said.push(`${name} ${initTwice(path.join(folder, name), `tests/init/${name}`, read("before.jsonc"), read("after.jsonc"))}`);
	}
	/* Windows line ends stay Windows line ends. */
	const crlf = text => text.replaceAll("\r\n", "\n").replaceAll("\n", "\r\n");
	const comments = file => fs.readFileSync(path.join(initCases, "comments", file), "utf8");
	said.push(`comments with CRLF ${initTwice(path.join(folder, "crlf"), "tests/init/comments with CRLF", crlf(comments("before.jsonc")), crlf(comments("after.jsonc")))}`);
	/* The tutorial's settings are what init makes, so it has nothing to change in them. */
	const tutorial = fs.readFileSync(at("examples", "tutorial", "tsconfig.json"), "utf8");
	said.push(`examples/tutorial ${initTwice(path.join(folder, "tutorial"), "examples/tutorial/tsconfig.json", tutorial, tutorial)}`);

	/* Packages of other versions, where init gives the npm commands and exits with 1. */
	const commands = [];
	const { version, peerDependencies } = JSON.parse(fs.readFileSync(path.join(transformer, "package.json"), "utf8"));
	const range = peerDependencies["@rbxts/netweave"];
	const minor = Number(/^\^0\.(\d+)\.\d+$/.exec(range)?.[1] ?? NaN);
	if (Number.isNaN(minor)) fail(`the transformer's package.json has ${range} for @rbxts/netweave, where these cases are written for ^0.<minor>.<patch>`);
	const fill = lines =>
		lines.map(line =>
			line
				.replaceAll("{version}", version)
				.replaceAll("{range}", range)
				.replaceAll("{next}", `0.${minor + 1}`)
				.replaceAll("{minor}", `0.${minor}`),
		);
	for (const [name, packages, wanted] of [
		["newer", [["roblox-ts", "2.3.0"], ["@rbxts/compiler-types", "3.0.1"], ["@rbxts/netweave", `0.${minor + 1}.0`]], INIT_NEWER],
		["older", [["@rbxts/netweave", "0.0.9"]], INIT_OLDER],
	]) {
		const where = path.join(folder, name);
		for (const [one, given] of packages) fakePackage(where, one, given);
		fs.writeFileSync(path.join(where, "tsconfig.json"), tutorial);
		const done = runInit(where);
		const lines = done.output.split(/\r?\n/);
		const want = fill(wanted);
		const found = lines.some((_, index) => want.every((line, offset) => lines[index + offset] === line));
		if (done.status !== 1 || !found || !lines.at(-1).startsWith(want.at(-1))) fail(`init over packages ${name} than the ones it runs on exited with ${done.status} and printed\n${done.output}\nwhere it has to exit with 1 and print\n${want.join("\n")}`);
		commands.push(`${lines.filter(line => line.startsWith("  npm ")).length} for packages ${name}`);
	}

	/* What init does not change: no tsconfig.json, and one TypeScript cannot read, which stays as it was. */
	const empty = path.join(folder, "none");
	fs.mkdirSync(empty);
	const none = runInit(empty);
	if (none.status !== 1 || !none.output.includes("there is no tsconfig.json here") || fs.existsSync(path.join(empty, "tsconfig.json"))) fail(`init without a tsconfig.json exited with ${none.status} and printed\n${none.output}`);
	const broken = path.join(folder, "broken");
	fs.mkdirSync(broken);
	const wrong = '{\n\t"compilerOptions": {\n\t\t"strict": true\n\t\t"incremental": true\n\t}\n}\n';
	fs.writeFileSync(path.join(broken, "tsconfig.json"), wrong);
	const refused = runInit(broken);
	if (refused.status !== 1 || fs.readFileSync(path.join(broken, "tsconfig.json"), "utf8") !== wrong) fail(`init over a tsconfig.json that does not parse exited with ${refused.status}, and has to leave it and exit with 1\n${refused.output}`);
	return `options changed: ${said.join(", ")}; npm commands: ${commands.join(", ")}; no tsconfig.json, and one that does not parse, left as they are with exit 1`;
}

/*
	The tsconfig.json, Rojo project and package.json of `npm create roblox-ts` (tests/init/template),
	through the init that a game installs, over tests/init/template/src, built by rbxtsc in the project's
	folder as `npx rbxtsc` builds it: in silence, and with no import of the stub of the macros, which a
	build without the transformer has. node_modules is this repository's, through a
	junction, the way tools/check-docs.mjs gives the tutorial's steps theirs.
*/
function initBuild() {
	const folder = own(path.join(out, "init-build"));
	fs.mkdirSync(folder, { recursive: true });
	fs.writeFileSync(path.join(folder, "tsconfig.json"), fs.readFileSync(path.join(initCases, "template", "before.jsonc")));
	/* roblox-ts takes node_modules from beside the nearest package.json. */
	for (const file of ["default.project.json", "package.json"]) fs.copyFileSync(path.join(initCases, "template", file), path.join(folder, file));
	const sources = path.join(initCases, "template", "src");
	fs.cpSync(sources, path.join(folder, "src"), { recursive: true });
	const modules = path.join(folder, "node_modules");
	fs.symlinkSync(at("node_modules"), modules, "junction");
	try {
		const done = runInit(folder, path.join(installedTransformer, "out", "cli.js"));
		if (done.status !== 0) fail(`init exited with ${done.status}\n${done.output}`);
		/* The build first, and then the file: what has to fail when init leaves something undone is the build. */
		const build = spawnSync(process.execPath, [cli, "build"], { cwd: folder, encoding: "utf8" });
		const output = `${build.stdout}${build.stderr}`.replace(/\x1b\[[0-9;]*m/g, "").trimEnd();
		if (build.status !== 0 || output !== "") fail(`rbxtsc exited with ${build.status} over the template after init, and has to build in silence\n${output}`);
		const game = path.join(folder, "out");
		const luau = luauOf(game);
		const count = listFiles(sources).filter(file => file.endsWith(".ts")).length;
		if (luau.length !== count) fail(`${count} sources became ${luau.length} Luau files`);
		/* A build without the transformer goes through as well, and its Luau imports the stub of the macros. */
		for (const file of luau) if (fs.readFileSync(file, "utf8").includes('"macros"')) fail(`${relative(file)} imports the stub of the macros, so the transformer did not run`);
		const made = fs.readFileSync(path.join(folder, "tsconfig.json"), "utf8");
		if (made !== fs.readFileSync(path.join(initCases, "template", "after.jsonc"), "utf8")) fail(`init made a tsconfig.json other than tests/init/template/after.jsonc\n${made}`);
		return `init exit 0, tsconfig.json is tests/init/template/after.jsonc, rbxtsc built ${luau.length} Luau files in silence, none of which imports the stub of the macros`;
	} finally {
		fs.unlinkSync(modules);
	}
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
	{ name: "versions", needs: [built, installed], makes: [path.join(out, "versions")], work: versions },
	{ name: "rojo", needs: [built], makes: [path.join(out, "rojo")], work: () => rojoResolution(path.join(out, "rojo")) },
	{ name: "generated", needs: [built, installed], makes: [path.join(out, "generated")], work: generated },
	{ name: "refused", needs: [built, installed], makes: [path.join(out, "refused")], work: refused },
	{ name: "declared", needs: [built, installed], makes: [path.join(out, "declared")], work: declared },
	{ name: "hints", needs: [built, installed], makes: ["misspelt", "misspelt-bare", "mishandled", "mishandled-bare", "misdeclared", "misdeclared-bare"].map(name => path.join(out, name)), work: hints },
	{ name: "limits", needs: [built, installed], makes: [path.join(out, "limits")], work: limits },
	{ name: "limits-play", needs: [built, installed], makes: [limitsPlay], work: playLimits },
	{ name: "costless", needs: [built, installed], makes: [path.join(out, "costless")], work: costless },
	{ name: "costless-play", needs: [built, installed], makes: [costlessPlay], work: playCostless },
	{ name: "unused", needs: [built, installed], makes: [path.join(out, "unused")], work: unused },
	{ name: "partial", needs: [built, installed], makes: [path.join(out, "partial")], work: partial },
	{ name: "macros", needs: [built, installed], makes: [path.join(out, "macros")], work: macros },
	{ name: "absent-compile", needs: [installed], makes: [absent], work: compileAbsent },
	{ name: "absent-place", needs: [path.join(absent, "game")], makes: [absentPlace], work: () => place(absent, absentPlace) },
	{ name: "absent-play", needs: [absentPlace], makes: [], work: playAbsent },
	{ name: "wire-compile", needs: [built, installed], makes: [wire], work: compileWire },
	{ name: "wire-place", needs: [path.join(wire, "game")], makes: [wirePlace], work: () => place(wire, wirePlace) },
	{ name: "wire-play", needs: [built, wirePlace], makes: [wireSignature], work: playWire },
	{ name: "sizes", needs: [built, installed, wireSignature, consumerSignature, macroSignature], makes: [], work: sizes },
	{ name: "race-compile", needs: [built, installed], makes: [race], work: compileRace },
	{ name: "race-place", needs: [path.join(race, "game")], makes: [racePlace], work: () => place(race, racePlace) },
	{ name: "race-play", needs: [racePlace], makes: [], work: playRace },
	{ name: "race-bare", needs: [studioPlace], makes: [path.join(out, "race-bare")], work: playRaceBare },
	{ name: "studio-macro-bare", needs: [installed], makes: [path.join(out, "studio-macro-bare")], work: playStudioMacroBare },
	{ name: "watch", needs: [built, installed], makes: [path.join(out, "watch")], work: watch },
	{ name: "handlers-bound", needs: [built, installed], makes: [path.join(out, "bound")], work: bound },
	{ name: "handlers-unbound", needs: [built, installed], makes: [path.join(out, "unbound"), path.join(out, "unbound-plain")], work: unbound },
	{ name: "handlers-heard", needs: [built, installed], makes: [path.join(out, "heard")], work: heard },
	{ name: "handlers-compile", needs: [built, installed], makes: [handlers], work: compileHandlers },
	{ name: "handlers-place", needs: [path.join(handlers, "game")], makes: [handlersPlace], work: () => place(handlers, handlersPlace) },
	{ name: "handlers-play", needs: [handlersPlace], makes: [path.join(handlers, "signature.txt")], work: playHandlers },
	{ name: "handlers-bare", needs: [installed], makes: [path.join(out, "handlers-bare")], work: playHandlersBare },
	{ name: "proxy", needs: [built, installed], makes: ["proxy-bare", "proxy-alone", "proxy-beside", "proxy-alone-decl", "proxy-beside-decl", "proxy-calls"].map(name => path.join(out, name)), work: proxy },
	{ name: "proxy-watch", needs: [built, installed], makes: [path.join(out, "proxy-watch")], work: proxyWatch },
	{ name: "init", needs: [built, installed], makes: [path.join(out, "init")], work: init },
	{ name: "init-build", needs: [installed, installedTransformer], makes: [path.join(out, "init-build")], work: initBuild },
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

async function main() {
	const index = STAGES.findIndex(stage => stage.name === process.argv[2]);
	if (index === -1 || process.argv.length > 3) {
		console.error(`check-transformer: takes one of ${STAGES.map(stage => stage.name).join(", ")}`);
		process.exit(1);
	}
	const stage = STAGES[index];
	running = stage;
	const clear = () => {
		for (const { makes } of readersOf(index)) {
			for (const file of makes) fs.rmSync(file, { recursive: true, force: true });
		}
		/* What a build of this stage left in the root if it was killed. Its own only: another stage's may be in use. */
		for (const file of stage.makes) fs.rmSync(tsconfigOf(path.basename(file)), { force: true });
	};
	try {
		clear();
		for (const file of stage.needs) {
			if (fs.existsSync(file)) continue;
			const maker = ELSEWHERE.get(file) ?? `check-transformer.mjs ${STAGES.find(other => other.makes.some(made => file === made || file.startsWith(made + path.sep))).name}`;
			fail(`${relative(file)} is missing; run \`node tools/${maker}\` first, and if it ran, it failed`);
		}
		console.log(`${stage.name}: ${await stage.work()}`);
	} catch (error) {
		clear();
		console.error(`check-transformer ${stage.name}: ${error.message}`);
		process.exit(1);
	}
}

main();
