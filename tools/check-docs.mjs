/*
	Holds the user documentation against what it describes, so that a page cannot go on saying what the
	code no longer does.

	    node tools/check-docs.mjs snippets    every code block of the pages is marked, and is what its mark says
	    node tools/check-docs.mjs types       tests/docs/types: what the pages say compiles, and what they say does not
	    node tools/check-docs.mjs reference   the reference pages against the transformer and the declarations, both ways,
	                                          and the link of each diagnostic to a fixed name (`<a id>`) of
	                                          build-diagnostics.md
	    node tools/check-docs.mjs tutorial    the tutorial, its worked example and its mistakes, followed in empty folders:
	                                          installed, built, played; and the builds a page shows with docs:build

	The pages are docs/tutorial, docs/reference, docs/from-luau.md, the README of each package and the
	README of the repository with its Korean translation, README.ko.md. A fenced
	block in one of them has a mark on the line above it, an HTML comment that says where its text comes
	from, and a block without one fails:

	    <!-- docs:file src/shared/net.ts -->      a whole file of the tutorial's project, as it is at that step
	    <!-- docs:written tsconfig.json -->       a whole file as the commands above it left it, which
	                                              `tutorial` holds against the file in the folder
	    <!-- docs:change tsconfig.json -->        a mistake made in a file a step gave, as a ```diff block
	    <!-- docs:run -->                         commands, one a line, which `tutorial` runs in that order;
	                                              `docs:run fails` when the last of them has to fail
	    <!-- docs:prints -->                      everything the commands above it print, as a terminal shows it;
	                                              `docs:prints among` for lines that are part of a longer output
	    <!-- docs:play server -->                 what the game prints on the server that it did not print a step
	                                              earlier, or `client`; `first` and `second` for a game of two players
	    <!-- docs:excerpt <file> -->              consecutive lines of a file of this repository
	    <!-- docs:build <folder> -->              everything `npx rbxtsc` prints for the sources of a folder of
	                                              tests/docs/build, in a project set up as Step 1 says
	    <!-- docs:stub -->                        what the stub of the macros raises (packages/netweave/macros.luau)
	    <!-- docs:messages -->, <!-- docs:parts -->
	                                              diagnostics of the transformer, one a line, and parts of them
	    <!-- docs:shape <why> -->                 not code: a folder tree, a form. The reason is the mark

	and a table can be marked the same way: docs:vocabulary, docs:names, docs:pins, docs:plugin-keys,
	docs:rules, docs:limits and docs:sizes.
	`snippets` also fails on a link to a file that is not there, on a relative link in the README of a
	package, which is also its page on npm, on a picture taken from raw.githubusercontent.com that is no
	file of this repository, and on a review remark left in a page, `<!-- 지적: ... -->`.

	The link under a diagnostic names the version of the transformer that printed it. A page shows one
	such link as it was printed once, and `tutorial` reads the version in it as the present one, so a
	release does not have to edit every block of output (PRINTED_LINK).

	A page that is not followed, the README or a page of the reference, shows a build with docs:build.
	The folder it names holds sources only, under src. `tutorial` puts them in a project that has what
	Step 1 installed and wrote, builds it once, and holds every block that names the folder against all
	that was printed. `snippets` fails on a folder of tests/docs/build that no page shows. It also holds
	the marked blocks of README.ko.md to those of README.md, in order and byte for byte: the translation
	shows the same code and the same output.

	The example comes first. examples/tutorial is the project the tutorial arrives at, and the last
	docs:file of each path has to be that file byte for byte, so the pages cannot show code that is not
	the example's. examples/trade is the same for the worked example. `tutorial` then does what the pages
	say and nothing they do not: it runs their commands and writes their files, in page order, in folders
	outside this repository, where nothing the pages forgot to install can be found by accident. The two
	packages are what this repository builds, so their names in an `npm install` line stand for the
	tarballs the `pack` steps made, and the registry is not asked for them; everything else comes from
	where the page says. What each game then prints in the loopback
	is what its page says it prints.

	Step 1 installs, once. Each later step is followed in a folder of its own, which starts with the
	files the steps before it gave and shares what Step 1 installed, so the steps are built and played
	side by side and the whole takes about as long as the slowest of them. The worked example starts
	where Step 1 ends, and each mistake in the finished game of the tutorial.
*/
import { spawn } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const at = (...parts) => path.join(root, ...parts);
const relative = file => path.relative(root, file).replaceAll("\\", "/");

const example = at("examples", "tutorial");
const tutorial = at("docs", "tutorial");
const typesFolder = at("tests", "docs", "types");
const transformerSource = at("packages", "netweave-transformer", "src");
const declaration = at("packages", "netweave", "index.d.ts");
const macrosDeclaration = at("packages", "netweave", "macros.d.ts");
const stub = at("packages", "netweave", "macros.luau");
const generated = at("tests", "transformer", "src", "generated", "shared");
const builtPlace = path.join(example, "tutorial.rbxl");
/* The worked example: a project of its own, which its page gives in full and which starts where Step 1 ends. */
const tradeExample = at("examples", "trade");
const tradePage = path.join(tutorial, "example-trade.md");
const tradePlace = path.join(tradeExample, "trade.rbxl");
/* The mistakes: each section of the page that gives a file makes one, in the finished game of the tutorial. */
const mistakesPage = path.join(tutorial, "mistakes.md");
const runtimeConfig = at("packages", "netweave", "src", "api", "Config.luau");
/* The builds a page shows with docs:build: each folder here is the sources of one. */
const BUILDS = "tests/docs/build";

/* What stands in for a part of a message that changes: ‹the name of the channel›. */
const HOLE = /‹[^‹›]*›/g;
const EMPTY = "‹›";

/* The packages a page installs by name, and the tarball each name stands for: the one this checkout packed. */
const LOCAL = new Map([
	["@rbxts/netweave", { tarball: at("tests", "consumer", "netweave.tgz"), manifest: at("packages", "netweave", "package.json"), stage: "consumer.mjs pack" }],
	["rbxts-transformer-netweave", { tarball: at("tests", "consumer-macro", "transformer.tgz"), manifest: at("packages", "netweave-transformer", "package.json"), stage: "consumer.mjs macro-pack" }],
]);

/*
	The link under a diagnostic, as a page shows it in printed output: to a fixed name of the page of
	build diagnostics, at the tag of the version that printed it (diagnostics.ts). SHOWN_LINK reads
	the tag and the name. PRINTED_LINK takes the link apart around the version, for `tutorial`, which
	reads whatever version a page shows as the one this checkout packs: the pages then stay as they are
	when the version goes up.
*/
const SHOWN_LINK = /https:\/\/github\.com\/Hawakiki\/netweave-ts\/blob\/([^/\s]+)\/docs\/reference\/build-diagnostics\.md#([A-Za-z0-9_-]+)/g;
const PRINTED_LINK = /(https:\/\/github\.com\/Hawakiki\/netweave-ts\/blob\/v)\d+\.\d+\.\d+[^/\s]*(\/docs\/reference\/build-diagnostics\.md#)/g;

const problems = [];
const fail = message => problems.push(message);

function stop(message) {
	throw new Error(message);
}

const read = file => fs.readFileSync(file, "utf8").replaceAll("\r\n", "\n");

function listFiles(folder) {
	if (!fs.existsSync(folder)) return [];
	return fs
		.readdirSync(folder, { recursive: true, withFileTypes: true })
		.filter(entry => entry.isFile())
		.map(entry => path.join(entry.parentPath, entry.name));
}

// The pages ------------------------------------------------------------------------------------------

/* A link into this repository as GitHub serves it: whether it is a folder (tree) or a file (blob), and the path. */
const REPOSITORY_LINK = /^https:\/\/github\.com\/Hawakiki\/netweave-ts\/(blob|tree)\/main\/([^?\s]+)$/;
/* A file of this repository as raw.githubusercontent.com serves it from main: what a picture in a package's README is. */
const RAW = "https://raw.githubusercontent.com/Hawakiki/netweave-ts/";
const RAW_LINK = /^https:\/\/raw\.githubusercontent\.com\/Hawakiki\/netweave-ts\/main\/([^?#\s]+)$/;

const packageReadmes = () => [at("packages", "netweave", "README.md"), at("packages", "netweave-transformer", "README.md")];
/* The README of the repository and its translation: GitHub shows them and npm does not, so their links may be relative. */
const rootReadmes = () => [at("README.md"), at("README.ko.md")];

function pages() {
	const found = [...listFiles(tutorial), ...listFiles(at("docs", "reference")), at("docs", "from-luau.md"), ...packageReadmes(), ...rootReadmes()].filter(file => file.endsWith(".md"));
	for (const file of found) if (!fs.existsSync(file)) stop(`${relative(file)} is missing, and it is one of the pages`);
	if (found.length === 0) stop("there are no pages; a run that checks nothing must not pass");
	return found.sort();
}

/* The steps of the tutorial, in the order a reader takes them. */
function steps() {
	const found = listFiles(tutorial)
		.filter(file => /^step\d+-.*\.md$/.test(path.basename(file)))
		.sort((a, b) => Number(path.basename(a).match(/\d+/)[0]) - Number(path.basename(b).match(/\d+/)[0]));
	if (found.length === 0) stop("docs/tutorial holds no step");
	return found;
}

/*
	The marked parts of one page, in order: fenced blocks, and tables under a mark. `kind` is the word
	after `docs:`, `argument` what follows it, `lines` the text.
*/
function partsOf(file) {
	const lines = read(file).split("\n");
	const parts = [];
	const name = relative(file);
	const markOf = index => {
		let above = index - 1;
		while (above >= 0 && lines[above].trim() === "") above -= 1;
		const found = above >= 0 ? lines[above].match(/^\s*<!-- docs:([a-z-]+)(?: (.*?))? -->\s*$/) : null;
		return found ? { kind: found[1], argument: (found[2] ?? "").trim(), line: above } : undefined;
	};
	const used = new Set();
	let section = 0;
	for (let index = 0; index < lines.length; index++) {
		if (/^#{2,3} /.test(lines[index])) section += 1;
		const fence = lines[index].match(/^(\s*)(`{3,})(.*)$/);
		if (fence) {
			const [, indent, ticks, language] = fence;
			let end = index + 1;
			while (end < lines.length && lines[end].trim() !== ticks) end += 1;
			if (end === lines.length) stop(`${name}:${index + 1} opens a code block that never closes`);
			const mark = markOf(index);
			const body = lines.slice(index + 1, end).map(line => (line.startsWith(indent) ? line.slice(indent.length) : line));
			if (mark === undefined) {
				fail(`${name}:${index + 1} is a code block with no mark above it, so nothing says where its text comes from; see the head of tools/check-docs.mjs`);
			} else {
				used.add(mark.line);
				parts.push({ file, name, line: index + 1, section, kind: mark.kind, argument: mark.argument, language: language.trim(), lines: body });
			}
			index = end;
			continue;
		}
		if (/^\s*\|/.test(lines[index]) && (index === 0 || !/^\s*\|/.test(lines[index - 1]))) {
			const mark = markOf(index);
			if (mark === undefined) continue;
			let end = index;
			while (end < lines.length && /^\s*\|/.test(lines[end])) end += 1;
			used.add(mark.line);
			parts.push({ file, name, line: index + 1, section, kind: mark.kind, argument: mark.argument, language: "table", lines: lines.slice(index, end) });
			index = end - 1;
		}
	}
	lines.forEach((line, index) => {
		if (/<!-- docs:/.test(line) && !used.has(index)) fail(`${name}:${index + 1} is a mark with no code block or table under it`);
	});
	return parts;
}

/* The cells of a marked table's rows, without the header and the rule under it. */
function rowsOf(part) {
	return part.lines
		.slice(2)
		.map(line => line.trim().replace(/^\||\|$/g, ""))
		.map(line => line.split(/(?<!\\)\|/).map(cell => cell.trim().replaceAll("\\|", "|")));
}

const codeIn = cell => [...cell.matchAll(/`([^`]+)`/g)].map(found => found[1]);

function dedent(lines) {
	const indent = Math.min(...lines.filter(line => line.trim() !== "").map(line => line.match(/^\s*/)[0].length));
	return lines.map(line => (line.trim() === "" ? "" : line.slice(Number.isFinite(indent) ? indent : 0).trimEnd()));
}

/* Whether `wanted` is consecutive lines of `text`, however far the whole of it is indented there. */
function isExcerpt(wanted, text) {
	const all = text.split("\n");
	const short = dedent(wanted).join("\n");
	if (short.trim() === "") return false;
	for (let from = 0; from + wanted.length <= all.length; from++) {
		if (dedent(all.slice(from, from + wanted.length)).join("\n") === short) return true;
	}
	return false;
}

// snippets -------------------------------------------------------------------------------------------

const KINDS = new Set(["file", "written", "run", "prints", "play", "excerpt", "build", "stub", "messages", "parts", "shape", "vocabulary", "names", "pins", "plugin-keys", "sizes", "rules", "limits", "change"]);
/* The marks that are instructions to follow: they belong to the steps of the tutorial, the worked example and the mistakes. */
const FOLLOWED = new Set(["file", "written", "change", "run", "prints", "play"]);

/* The files of an example that its pages have to give in full. */
function exampleFiles(example) {
	const made = ["out", "include", "node_modules"].map(name => path.join(example, name) + path.sep);
	return listFiles(example)
		.filter(file => !made.some(folder => file.startsWith(folder)) && !file.endsWith(".rbxl") && !file.endsWith(".rbxl.lock"))
		.map(file => path.relative(example, file).replaceAll("\\", "/"));
}

/* The folders a page can show the build of, as a mark names them: by their path from the root. */
function shownFolders() {
	const folder = at(...BUILDS.split("/"));
	if (!fs.existsSync(folder)) return [];
	return fs
		.readdirSync(folder, { withFileTypes: true })
		.filter(entry => entry.isDirectory())
		.map(entry => `${BUILDS}/${entry.name}`)
		.sort();
}

/* The files of one of them, by their path in the project, or undefined when the name is not one of them. */
function sourcesOf(name) {
	if (!shownFolders().includes(name)) return undefined;
	const folder = at(...name.split("/"));
	return new Map(listFiles(folder).map(file => [path.relative(folder, file).replaceAll("\\", "/"), read(file)]));
}

/* What npm and rokit write, which the tutorial makes by command and `tutorial` compares in its own way. */
const WRITTEN_BY_TOOLS = new Set(["package.json", "rokit.toml"]);

function pins() {
	const manifest = JSON.parse(read(at("package.json"))).devDependencies;
	const rokit = read(at("rokit.toml")).match(/^rojo\s*=\s*"rojo-rbx\/rojo@([^"]+)"/m);
	const source = read(path.join(transformerSource, "index.ts"));
	const constant = name => source.match(new RegExp(`^const ${name} = "([^"]+)";`, "m"))?.[1];
	const found = new Map([
		["TypeScript", constant("TYPESCRIPT")],
		["roblox-ts", constant("ROBLOX_TS")],
		["@rbxts/types", manifest["@rbxts/types"]],
		["@rbxts/compiler-types", manifest["@rbxts/compiler-types"]],
		["Rojo", rokit?.[1]],
	]);
	for (const [name, version] of found) if (typeof version !== "string") stop(`the pinned version of ${name} could not be read`);
	if (manifest["roblox-ts"] !== found.get("roblox-ts")) {
		stop(`package.json installs roblox-ts ${manifest["roblox-ts"]} and the transformer wants ${found.get("roblox-ts")}`);
	}
	/* What `init` installs is the transformer's to say, and this repository is checked with the same. */
	if (constant("COMPILER_TYPES") !== found.get("@rbxts/compiler-types")) {
		stop(`package.json installs @rbxts/compiler-types ${found.get("@rbxts/compiler-types")} and the transformer's init asks for ${constant("COMPILER_TYPES")}`);
	}
	return found;
}

function snippets() {
	const all = pages().flatMap(partsOf);
	const stepFiles = new Set(steps());
	const followedPages = new Set([...stepFiles, tradePage, mistakesPage]);
	/* By example: the last block that gives each of its files. A mistake's files are no example's. */
	const latest = new Map();
	const traded = new Map();
	let commands = 0;

	for (const part of all) {
		const where = `${part.name}:${part.line}`;
		if (!KINDS.has(part.kind)) {
			fail(`${where} is marked docs:${part.kind}, which is not a mark`);
			continue;
		}
		if (FOLLOWED.has(part.kind) && !followedPages.has(part.file)) {
			fail(`${where} is marked docs:${part.kind}, which only a step of the tutorial, its worked example and its mistakes are followed for; mark it docs:excerpt of one of them`);
		}
		if (part.kind === "file" || part.kind === "written") {
			if (part.argument === "" || part.argument.includes("..") || path.isAbsolute(part.argument)) fail(`${where} has to name a file inside the project`);
			if (stepFiles.has(part.file)) latest.set(part.argument, part);
			if (part.file === tradePage) traded.set(part.argument, part);
		}
		if (part.kind === "change") {
			if (part.argument === "" || part.argument.includes("..") || path.isAbsolute(part.argument)) fail(`${where} has to name a file inside the project`);
			if (part.language !== "diff") fail(`${where} is a change to a file, so its block is \`\`\`diff: a line to take out starts with -, one to put in with +, and one that stays with a space`);
			if (!part.lines.some(line => /^[+-]/.test(line))) fail(`${where} changes nothing`);
			if (part.file !== mistakesPage) fail(`${where} is marked docs:change, which is for a mistake made in a file a step gave; a step gives a file whole, with docs:file`);
		}
		if (part.kind === "prints" && part.argument !== "" && part.argument !== "among") fail(`${where} is marked docs:prints ${part.argument}; it is docs:prints, or docs:prints among for lines that are part of what is printed`);
		if (part.kind === "run") {
			if (part.argument !== "" && part.argument !== "fails") fail(`${where} is marked docs:run ${part.argument}; it is docs:run, or docs:run fails for commands whose last one has to fail`);
			if (part.language !== "sh") fail(`${where} is commands, so its block is \`\`\`sh`);
			for (const line of part.lines.filter(line => line.trim() !== "")) {
				commands += 1;
				for (const [, name, version] of line.matchAll(/(?<=\s)(@?[\w./-]+)@(\d[\w.-]*)/g)) {
					const short = name === "rojo-rbx/rojo" ? "Rojo" : name;
					const pinned = pins().get(short);
					if (pinned === undefined) fail(`${where} installs ${name}@${version}, which is not one of the pinned versions`);
					else if (pinned !== version) fail(`${where} installs ${name}@${version}, and the version this repository is checked with is ${pinned}`);
				}
			}
		}
		if (part.kind === "play") {
			/* The tutorial's game is played by one player, and the worked example by two. */
			const sides = part.file === tradePage ? ["server", "first", "second"] : ["server", "client"];
			if (!sides.includes(part.argument)) fail(`${where} has to say docs:play ${sides.join(", docs:play ")}`);
		}
		if (part.kind === "shape" && part.argument === "") fail(`${where} is marked docs:shape and has to say why it is not checked`);
		if (part.kind === "build") {
			const sources = sourcesOf(part.argument);
			const outside = sources === undefined ? [] : [...sources.keys()].filter(name => !name.startsWith("src/"));
			if (sources === undefined) fail(`${where} is marked docs:build ${part.argument || "and names nothing"}; it names a folder of ${BUILDS}, as in docs:build ${BUILDS}/oversize`);
			else if (outside.length > 0) fail(`${where} shows the build of ${part.argument}, which has ${outside.join(", ")}; such a folder holds sources under src, and the rest of its project is what Step 1 of the tutorial sets up`);
			else if (![...sources.keys()].some(name => name.endsWith(".ts"))) fail(`${where} shows the build of ${part.argument}, which has no source under src`);
			if (part.language !== "text") fail(`${where} is what a build prints, so its block is \`\`\`text`);
			if (part.lines.every(line => line.trim() === "")) fail(`${where} shows a build that prints nothing`);
		}
		if (part.kind === "excerpt") {
			const target = at(...part.argument.split("/"));
			if (part.argument === "" || !fs.existsSync(target) || !fs.statSync(target).isFile()) {
				fail(`${where} is an excerpt of ${part.argument || "nothing"}, and there is no such file`);
			} else if (!relative(target).match(/^(examples|tests\/docs|tests\/init|docs\/tutorial|docs\/reference)\//)) {
				fail(`${where} is an excerpt of ${part.argument}, which is not the example, tests/docs, tests/init or a page`);
			} else if (!isExcerpt(part.lines, read(target))) {
				fail(`${where} is not consecutive lines of ${part.argument} any more; one of the two changed`);
			}
		}
	}

	/* The example comes first: what a step gives last for a path is the example's file. */
	const held = (kept, given, wanted, who) => {
		for (const name of wanted) {
			const part = given.get(name);
			if (part === undefined) {
				fail(`${relative(kept)}/${name} is in the example and ${who} does not give it with docs:file`);
			} else if (`${part.lines.join("\n")}\n` !== read(path.join(kept, name))) {
				fail(`${part.name}:${part.line} is the last ${who} gives of ${name}, and it is not ${relative(kept)}/${name}; one of the two changed`);
			}
		}
		for (const [name, part] of given) {
			if (!wanted.includes(name)) fail(`${part.name}:${part.line} gives ${name}, which ${relative(kept)} does not have`);
		}
	};
	const settings = exampleFiles(example).filter(name => !WRITTEN_BY_TOOLS.has(name) && !name.startsWith("src/"));
	held(example, latest, exampleFiles(example).filter(name => !WRITTEN_BY_TOOLS.has(name)), "the tutorial");
	/* The worked example is set up as Step 1 says, so its page gives its sources and its settings are the tutorial's. */
	held(tradeExample, traded, exampleFiles(tradeExample).filter(name => name.startsWith("src/")), "the worked example");
	for (const name of [...settings, "rokit.toml"]) {
		if (!fs.existsSync(path.join(tradeExample, name)) || read(path.join(tradeExample, name)) !== read(path.join(example, name))) {
			fail(`examples/trade/${name} is not examples/tutorial/${name}, and the worked example is set up as Step 1 of the tutorial says`);
		}
	}
	if (commands === 0) fail("the tutorial runs no command, so following it would install nothing");

	/* A folder no page shows is a build nothing is held against. */
	const built = new Set(all.filter(part => part.kind === "build").map(part => part.argument));
	for (const name of shownFolders()) if (!built.has(name)) fail(`${name} is shown by no page; a docs:build has to name it`);

	/*
		README.ko.md is README.md in Korean. Its sentences are its own, and what it shows is the README's:
		the same marked blocks in the same order, byte for byte, so the two cannot come to show different
		code or a different build.
	*/
	const [readme, translation] = rootReadmes().map(file => all.filter(part => part.file === file && part.language !== "table"));
	const markOf = part => `docs:${part.kind}${part.argument === "" ? "" : ` ${part.argument}`}`;
	/* The first place they differ is the one reported: a block one of them lacks puts every later pair out of step. */
	for (let index = 0; index < Math.max(readme.length, translation.length); index++) {
		const [one, other] = [readme[index], translation[index]];
		if (one !== undefined && other !== undefined && markOf(one) === markOf(other) && one.language === other.language && one.lines.join("\n") === other.lines.join("\n")) continue;
		if (one === undefined) fail(`${other.name}:${other.line} is a block (${markOf(other)}) that README.md does not have; the two show the same blocks in the same order`);
		else if (other === undefined) fail(`${one.name}:${one.line} is a block (${markOf(one)}) that README.ko.md does not have; the two show the same blocks in the same order`);
		else fail(`${other.name}:${other.line} (${markOf(other)}) is not the block ${one.name}:${one.line} has in the same place (${markOf(one)}); the two show the same blocks in the same order, byte for byte`);
		break;
	}

	/*
		The owner reviews a page by leaving `<!-- 지적: ... -->` in it. One that is still there is a remark
		nobody answered, and it must not be committed with the page.
	*/
	for (const file of pages()) {
		read(file)
			.split("\n")
			.forEach((line, index) => {
				if (/<!--\s*지적/.test(line)) fail(`${relative(file)}:${index + 1} still has a review remark (<!-- 지적: ... -->); answer it in the page and take the comment out`);
			});
	}

	/* A link to a file that is not there is a page that says less than it seems to. */
	/*
		A package's README is also the page npm shows, away from the repository, where a relative link
		leads nowhere. Its links into the repository are written whole, as REPOSITORY_LINK, and those are
		held to the files of this checkout like a relative one.
	*/
	const readmes = new Set(packageReadmes());
	let links = 0;
	for (const file of pages()) {
		const text = read(file).replace(/^(\s*)(`{3,})[\s\S]*?^\1\2\s*$/gm, "");
		const targets = [...text.matchAll(/\]\(([^)\s]+)\)|^\s*\[[^\]]+\]:\s*(\S+)|\b(?:href|src)="([^"]+)"/gm)].map(match => match[1] ?? match[2] ?? match[3]);
		for (const target of targets) {
			if (target.startsWith("#")) continue;
			if (target.startsWith(RAW)) {
				/* npm shows a README away from the repository, so a picture in it is fetched from here by its whole address. */
				links += 1;
				const raw = RAW_LINK.exec(target);
				const to = raw ? at(...raw[1].split("/")) : undefined;
				if (to === undefined) fail(`${relative(file)} shows ${target}; a file of this repository is ${RAW}main/<path>`);
				else if (!fs.existsSync(to) || !fs.statSync(to).isFile()) fail(`${relative(file)} shows ${target}, and this repository has no file ${raw[1]}`);
				continue;
			}
			const whole = REPOSITORY_LINK.exec(target);
			if (/^[a-z]+:/.test(target) && !whole) continue;
			links += 1;
			if (!whole && readmes.has(file)) {
				fail(`${relative(file)} links to ${target}, which npm cannot follow from the package's page; write it as https://github.com/Hawakiki/netweave-ts/blob/main/<path>`);
				continue;
			}
			const to = whole ? at(...whole[2].split("#")[0].split("/")) : path.resolve(path.dirname(file), target.split("#")[0]);
			if (!fs.existsSync(to)) fail(`${relative(file)} links to ${target}, and there is no such file`);
			else if (whole && (whole[1] === "tree") !== fs.statSync(to).isDirectory()) fail(`${relative(file)} links to ${target}; GitHub shows a folder under tree/ and a file under blob/`);
		}
	}
	return `${pages().length} pages, ${all.length} marked blocks and tables, ${latest.size} files of the example given in full, ${links} links`;
}

// types ----------------------------------------------------------------------------------------------

/*
	tests/docs/types is what the pages show of code that is not in the running example: `*_ok.ts` has no
	diagnostic, and in `*_reject.ts` every line that ends `// error: <fragment>` has exactly one, which
	contains the fragment, and no other line has any. The convention is tools/check-types.mjs's, with a
	mark a page can show as it is.
*/
function types() {
	const configFile = path.join(typesFolder, "tsconfig.json");
	const config = ts.getParsedCommandLineOfConfigFile(configFile, { noEmit: true }, { ...ts.sys, onUnRecoverableConfigFileDiagnostic: one => stop(ts.flattenDiagnosticMessageText(one.messageText, " ")) });
	if (!config) stop(`${relative(configFile)} could not be read`);
	const files = listFiles(typesFolder).filter(file => file.endsWith(".ts"));
	const tests = files.filter(file => /_(ok|reject)\.ts$/.test(file));
	for (const file of files) if (!tests.includes(file)) fail(`${relative(file)} is neither *_ok.ts nor *_reject.ts, so nothing says what it should do`);
	if (tests.length === 0) stop("tests/docs/types holds no test");

	const program = ts.createProgram(config.fileNames, config.options);
	const text = one => ts.flattenDiagnosticMessageText(one.messageText, " ").replace(/\s+/g, " ");
	for (const one of [...config.errors, ...program.getOptionsDiagnostics(), ...program.getGlobalDiagnostics()]) fail(`compiler options: ${text(one)}`);
	for (const other of program.getSourceFiles()) {
		if (/\/node_modules\/@rbxts\/netweave\//.test(other.fileName)) fail(`${relative(other.fileName)} is an installed copy; these have to see the working tree`);
	}

	let rejected = 0;
	for (const file of tests.sort()) {
		const name = relative(file);
		const source = program.getSourceFile(file);
		if (!source) {
			fail(`${name} is not covered by "include" in ${relative(configFile)}`);
			continue;
		}
		const byLine = new Map();
		for (const one of [...program.getSyntacticDiagnostics(source), ...program.getSemanticDiagnostics(source)]) {
			const { line } = source.getLineAndCharacterOfPosition(one.start ?? 0);
			byLine.set(line, [...(byLine.get(line) ?? []), text(one)]);
		}
		const marks = new Map();
		source.text.split(/\r?\n/).forEach((line, index) => {
			const mark = line.match(/\/\/ error: (\S.*?)\s*$/);
			if (mark) marks.set(index, mark[1]);
		});
		if (file.endsWith("_ok.ts") && marks.size > 0) fail(`${name} is an _ok file and marks an error; move the line to a _reject file`);
		if (file.endsWith("_reject.ts") && marks.size === 0) fail(`${name} marks no line, so it rejects nothing`);
		for (const [line, fragment] of marks) {
			const got = byLine.get(line) ?? [];
			if (got.length === 1 && got[0].includes(fragment)) rejected += 1;
			else if (got.length === 0) fail(`${name}:${line + 1} is shown as an error saying "${fragment}", and it compiles`);
			else if (got.length > 1) fail(`${name}:${line + 1} produces ${got.length} diagnostics; give each a line: ${got.join(" | ")}`);
			else fail(`${name}:${line + 1} is shown as an error saying "${fragment}"; it says: ${got[0]}`);
		}
		for (const [line, got] of byLine) {
			if (!marks.has(line)) for (const one of got) fail(`${name}:${line + 1} is shown as code that compiles; it says: ${one}`);
		}
	}

	/* A file no page shows is a test of nothing that is written down. */
	const shown = new Set(pages().flatMap(partsOf).filter(part => part.kind === "excerpt").map(part => part.argument));
	for (const file of tests) if (!shown.has(relative(file))) fail(`${relative(file)} is shown by no page; a docs:excerpt has to name it`);
	return `${tests.length} files, ${rejected} lines rejected as the pages say`;
}

// reference: the transformer's diagnostics -----------------------------------------------------------------

/*
	Every sentence the transformer can put in a diagnostic, and every part of one, read off its source:
	each string of two words or more, and whatever is passed as the text of a diagnostic however short. A `${...}` is a hole,
	unless it is one of the constants a message spells out (the package's name, a pinned version).

	It reads the text and not the flow, on purpose: a message reaches a diagnostic through returns,
	variables and thrown errors, and following those would be a second program to keep right. A sentence
	in the source that is not a diagnostic has to be named in NOT_MESSAGES with the reason, and a name
	there that matches nothing fails.
*/
const NOT_MESSAGES = new Map([
	/* ["the text as it is read", "why it is not something a build prints"] */
	["https://github.com/Hawakiki/netweave-ts/blob/‹›/docs/reference/build-diagnostics.md", "the page every diagnostic links to, at the tag of the transformer's version; referenceLinks holds each link to a fixed name of the page"],
]);

function transformerMessages() {
	/* cli.ts is `init`, a program of its own: a build prints none of it, and Step 1 of the tutorial shows what it prints. */
	const files = listFiles(transformerSource).filter(file => file.endsWith(".ts") && !file.endsWith(".d.ts") && path.basename(file) !== "cli.ts");
	const sources = files.map(file => ts.createSourceFile(file, read(file), ts.ScriptTarget.ESNext, true));

	const constants = new Map();
	for (const source of sources) {
		for (const statement of source.statements) {
			if (!ts.isVariableStatement(statement)) continue;
			for (const one of statement.declarationList.declarations) {
				if (ts.isIdentifier(one.name) && one.initializer && ts.isStringLiteral(one.initializer) && /^[A-Z_]+$/.test(one.name.text)) {
					constants.set(one.name.text, one.initializer.text);
				}
			}
		}
	}

	const isText = node => ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateExpression(node);
	const textOf = node => {
		if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
		if (ts.isTemplateExpression(node)) {
			return node.head.text + node.templateSpans.map(span => (ts.isIdentifier(span.expression) && constants.has(span.expression.text) ? constants.get(span.expression.text) : EMPTY) + span.literal.text).join("");
		}
		return undefined;
	};
	/* `"a" + "b"`, as the one string it is, or undefined when a part of it is not text. */
	const joined = node => {
		if (ts.isParenthesizedExpression(node)) return joined(node.expression);
		if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
			const [left, right] = [joined(node.left), joined(node.right)];
			return left === undefined || right === undefined ? undefined : left + right;
		}
		return isText(node) ? textOf(node) : undefined;
	};
	const sinkOf = node => {
		const call = node.parent;
		if (ts.isCallExpression(call) && ts.isIdentifier(call.expression)) {
			if (call.expression.text === "textDiagnostic" && call.arguments[0] === node) return true;
			if (call.expression.text === "nodeDiagnostic" && call.arguments[1] === node) return true;
		}
		/* The frame of a reason: what the error that carries one says around it. */
		if (ts.isCallExpression(call) && call.expression.kind === ts.SyntaxKind.SuperKeyword && call.arguments[0] === node) return true;
		return ts.isNewExpression(call) && ts.isIdentifier(call.expression) && call.expression.text === "Unschemable" && call.arguments?.[1] === node;
	};

	const found = new Map();
	const calls = [];
	let sinks = 0;
	for (const source of sources) {
		const visit = node => {
			if (ts.isTypeNode(node) || ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return;
			const made = madeBy(node);
			if (made !== undefined) {
				const { line } = source.getLineAndCharacterOfPosition(node.getStart());
				const [message, section] = [node.arguments[made.message], node.arguments[made.message + 1]];
				calls.push({ where: `${relative(source.fileName)}:${line + 1}`, made: node.expression.text, text: message && joined(message)?.trim(), sections: section && sectionsOf(section) });
			}
			if (isDiagnostic(node) && !isLinked(node)) {
				const { line } = source.getLineAndCharacterOfPosition(node.getStart());
				calls.push({ where: `${relative(source.fileName)}:${line + 1}`, made: "an object literal", text: undefined, sections: undefined, unlinked: true });
			}
			const whole = joined(node)?.trim();
			if (whole !== undefined) {
				const passed = sinkOf(node);
				if (passed) sinks += 1;
				const words = whole.replace(HOLE, " ").trim().split(/\s+/).filter(word => /[A-Za-z]/.test(word)).length;
				if (passed || words >= 2) {
					const { line } = source.getLineAndCharacterOfPosition(node.getStart());
					if (!found.has(whole)) found.set(whole, `${relative(source.fileName)}:${line + 1}`);
				}
				/* What fills a hole may be text too: `${many ? "a union" : kind}`. */
				const holes = inner => {
					if (ts.isTemplateExpression(inner)) for (const span of inner.templateSpans) visit(span.expression);
					else if (ts.isBinaryExpression(inner) || ts.isParenthesizedExpression(inner)) ts.forEachChild(inner, holes);
				};
				holes(node);
				return;
			}
			ts.forEachChild(node, visit);
		};
		visit(source);
	}
	if (sinks < 20) stop(`only ${sinks} diagnostics were found in ${relative(transformerSource)}; the transformer reports through textDiagnostic, nodeDiagnostic and Unschemable, or this has to learn how it does now`);

	for (const [text, why] of NOT_MESSAGES) {
		if (!found.has(text)) fail(`tools/check-docs.mjs lists "${text}" as not a message (${why}), and the transformer has no such text any more; take it off the list`);
		found.delete(text);
	}
	return { found, calls };
}

/*
	The functions that make a diagnostic, each with where its text is among its arguments: the section
	it links to comes right after the text (diagnostics.ts).
*/
const MAKERS = { textDiagnostic: 0, nodeDiagnostic: 1, noteDiagnostic: 1 };

const madeBy = node =>
	ts.isCallExpression(node) && ts.isIdentifier(node.expression) && Object.hasOwn(MAKERS, node.expression.text) ? { message: MAKERS[node.expression.text] } : undefined;

/* The sections an argument can be: a string, or a condition between strings. Undefined when it is something else. */
function sectionsOf(node) {
	if (ts.isParenthesizedExpression(node)) return sectionsOf(node.expression);
	if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return [node.text];
	if (ts.isConditionalExpression(node)) {
		const [yes, no] = [sectionsOf(node.whenTrue), sectionsOf(node.whenFalse)];
		return yes === undefined || no === undefined ? undefined : [...yes, ...no];
	}
	return undefined;
}

/* `{ category, code, messageText, ... }` written out: a diagnostic, or a chain, made without the three functions. */
const isDiagnostic = node =>
	ts.isObjectLiteralExpression(node) && ["category", "code", "messageText"].every(name => node.properties.some(one => one.name !== undefined && ts.isIdentifier(one.name) && one.name.text === name));

/*
	Whether the text of such a literal is what `linked` makes of it, or the literal is the chain `linked`
	itself makes: then the link is there. Or it is another place of a diagnostic, which `relatedTo` makes
	for the three functions and which is printed under the diagnostic that has the link.
*/
function isLinked(node) {
	const text = node.properties.find(one => one.name !== undefined && ts.isIdentifier(one.name) && one.name.text === "messageText");
	if (text !== undefined && ts.isPropertyAssignment(text) && ts.isCallExpression(text.initializer) && ts.isIdentifier(text.initializer.expression) && text.initializer.expression.text === "linked") return true;
	for (let up = node.parent; up !== undefined; up = up.parent) if (ts.isFunctionDeclaration(up)) return up.name?.text === "linked" || up.name?.text === "relatedTo";
	return false;
}

/* The anchor GitHub gives a heading: its text in lower case, without what is not a letter, a digit, a space, - or _, and a space a -. */
const anchorOf = heading =>
	heading
		.replace(/`/g, "")
		.trim()
		.toLowerCase()
		.replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, "")
		.replace(/ /g, "-");

/* The headings of the page of build diagnostics, by anchor, and the anchor each line of it is under. */
function headingsOf(file) {
	const anchors = new Map();
	const under = [];
	let current;
	read(file)
		.split("\n")
		.forEach((line, index) => {
			const heading = /^#{1,6} (.*)$/.exec(line);
			if (heading) {
				const base = anchorOf(heading[1]);
				let anchor = base;
				for (let n = 1; anchors.has(anchor); n++) anchor = `${base}-${n}`;
				anchors.set(anchor, index + 1);
				current = anchor;
			}
			under.push(current);
		});
	return { anchors, under };
}

/*
	The anchors of headings that rbxts-transformer-netweave 0.1.1 links to, on main. It is installed
	and its links are not ours to change, so these headings stay worded as they are. From 0.1.2 a
	diagnostic links to a fixed name at the tag of its own version, and a heading may then be worded
	again in a later one.
*/
const HEADINGS_OF_0_1_1 = [
	"the-wrong-typescript-or-roblox-ts",
	"the-wrong-rbxtsnetweave",
	"the-plugins-entry",
	"the-rojo-project",
	"an-incremental-build",
	"a-script-left-behind-in-watch-mode",
	"the-transformer-itself-failed",
	"macros",
	"schemat-a-type-with-no-schema",
	"where-a-namespace-is-declared",
	"where-netweave-is-configured",
	"an-unreliable-channel-that-can-be-too-large",
	"a-channel-the-program-does-not-use-from-both-ends",
	"the-option",
	"where-a-decorator-goes",
	"one-handler-for-a-channel",
	"the-constructor",
	"a-class-nothing-constructs",
	"a-key-a-channel-or-nwconfigure-does-not-have",
	"a-method-the-decorator-refuses",
];

/*
	The fixed names of the page of build diagnostics: each `<a id="name"></a>` on a line of its own,
	by name, with the anchor of the heading it stands above. A diagnostic links to a name and not to
	a heading's anchor, which changes with the heading's words (PLAN-M4 D-6).
*/
function namesOf(file, { anchors, under }) {
	const lines = read(file).split("\n");
	const names = new Map();
	lines.forEach((line, index) => {
		if (!line.includes("<a id")) return;
		const where = `${relative(file)}:${index + 1}`;
		const found = /^<a id="([a-z][a-z0-9-]*)"><\/a>$/.exec(line);
		if (!found) return fail(`${where} has an <a id> that is not a line of its own of the form <a id="a-name"></a>, so it is not read as the name of a section`);
		const [, name] = found;
		let below = index + 1;
		while (below < lines.length && lines[below].trim() === "") below += 1;
		if (below === lines.length || !/^#{1,6} /.test(lines[below])) return fail(`${where} names "${name}", and what is under it is not a heading; the name goes right above the heading of its section`);
		if (names.has(name)) return fail(`${where} names "${name}", which ${relative(file)} has above another heading already`);
		if (anchors.has(name)) return fail(`${where} names "${name}", which is also the anchor of a heading of the page; a link to it could lead to either`);
		names.set(name, under[below]);
	});
	return names;
}

/* The members of `Section` in diagnostics.ts: the names a diagnostic can link to. */
function sectionsDeclared() {
	const file = path.join(transformerSource, "diagnostics.ts");
	const source = ts.createSourceFile(file, read(file), ts.ScriptTarget.ESNext, true);
	const alias = source.statements.find(one => ts.isTypeAliasDeclaration(one) && one.name.text === "Section");
	const members = alias === undefined ? [] : ts.isUnionTypeNode(alias.type) ? alias.type.types : [alias.type];
	const found = members.map(one => (ts.isLiteralTypeNode(one) && ts.isStringLiteral(one.literal) ? one.literal.text : undefined));
	if (found.length === 0 || found.includes(undefined)) stop(`${relative(file)} has no type Section that is a union of string literals; this has to learn how the sections are named now`);
	return found;
}

/*
	Every diagnostic links to a fixed name of docs/reference/build-diagnostics.md, the names are the
	ones `Section` has, and a diagnostic whose text is written where it is made links to the name of the
	section that lists that text. The headings an installed 0.1.1 links to are still there, and a
	link shown in a page, as printed output, names a section too.
*/
function referenceLinks(calls, written) {
	const page = at("docs", "reference", "build-diagnostics.md");
	const headings = headingsOf(page);
	const { anchors, under } = headings;
	const names = namesOf(page, headings);
	const declared = sectionsDeclared();
	for (const name of declared) if (!names.has(name)) fail(`Section in diagnostics.ts has "${name}", and ${relative(page)} has no <a id="${name}"></a> above a heading`);
	for (const name of names.keys()) if (!declared.includes(name)) fail(`${relative(page)} names "${name}", which Section in diagnostics.ts does not have, so no diagnostic links to it`);
	for (const anchor of HEADINGS_OF_0_1_1) {
		if (!anchors.has(anchor)) fail(`${relative(page)} has no heading with the anchor #${anchor} any more, and rbxts-transformer-netweave 0.1.1 links to it; word the heading as it was`);
	}
	let links = 0;
	for (const one of calls) {
		if (one.unlinked) {
			fail(`${one.where} writes a diagnostic out whose text is not what linked() in diagnostics.ts makes, so it has no link; make it with textDiagnostic, nodeDiagnostic or noteDiagnostic`);
			continue;
		}
		if (one.sections === undefined) {
			fail(`${one.where} makes a diagnostic with ${one.made} and no section of ${relative(page)} to link to; pass one, as a string`);
			continue;
		}
		for (const section of one.sections) {
			links += 1;
			if (!names.has(section)) fail(`${one.where} links to #${section}, and ${relative(page)} has no <a id="${section}"></a> above a heading`);
		}
		const listed = one.text === undefined ? undefined : written.get(one.text);
		const at_ = listed === undefined ? undefined : /^(.*):(\d+)$/.exec(listed);
		if (at_ === undefined || at_ === null || at_[1] !== relative(page)) continue;
		const section = under[Number(at_[2]) - 1];
		if (!one.sections.some(name => names.get(name) === section)) {
			const named = [...names].filter(([, anchor]) => anchor === section).map(([name]) => `#${name}`);
			fail(`${one.where} links to #${one.sections.join(" or #")}, and ${listed} lists its text in the section ${named.join(" or ") || `under #${section}, which has no name`}`);
		}
	}
	if (calls.length < 20) stop(`only ${calls.length} diagnostics are made in ${relative(transformerSource)}; this has to learn how they are made now`);

	/* A page that shows a diagnostic shows its link. Most of those blocks are a form and nothing builds them, so the name is held here. */
	let shown = 0;
	for (const file of pages()) {
		read(file)
			.split("\n")
			.forEach((line, index) => {
				for (const [, tag, name] of line.matchAll(SHOWN_LINK)) {
					shown += 1;
					if (!/^v\d+\.\d+\.\d+/.test(tag)) fail(`${relative(file)}:${index + 1} shows a diagnostic's link at ${tag}, and a diagnostic links to the page at the tag of its version, as in blob/v0.1.2/`);
					if (!names.has(name)) fail(`${relative(file)}:${index + 1} shows a link to #${name}, and ${relative(page)} has no <a id="${name}"></a> above a heading`);
				}
			});
	}
	return `${links} links of ${calls.length} diagnostics to the ${names.size} fixed names of ${relative(page)}, and ${shown} links shown in the pages`;
}

function referenceMessages(all) {
	const { found: source, calls } = transformerMessages();
	const written = new Map();
	for (const part of all.filter(one => one.kind === "messages" || one.kind === "parts")) {
		part.lines.forEach((line, index) => {
			if (line.trim() === "") return;
			const text = line.trim().replace(HOLE, EMPTY);
			const where = `${part.name}:${part.line + 1 + index}`;
			if (written.has(text)) fail(`${where} is written at ${written.get(text)} already`);
			else written.set(text, where);
		});
	}
	for (const [text, where] of source) {
		if (!written.has(text)) fail(`the transformer says "${text}" (${where}), and the reference does not list it; add it to docs/reference/build-diagnostics.md`);
	}
	for (const [text, where] of written) {
		if (!source.has(text)) fail(`${where} lists "${text}", and the transformer says no such thing; it changed, or it is gone`);
	}
	return `${source.size} messages and parts of messages; ${referenceLinks(calls, written)}`;
}

// reference: the vocabulary --------------------------------------------------------------------------

/* What the declarations make public of the vocabulary: its type names, the members of `types`, the macros. */
function declaredNames() {
	const source = ts.createSourceFile(declaration, read(declaration), ts.ScriptTarget.ESNext, true);
	const notation = new Set();
	const members = new Set();
	const visit = node => {
		if (ts.isModuleDeclaration(node) && node.name.text === "nw" && node.body && ts.isModuleBlock(node.body)) {
			for (const statement of node.body.statements) {
				/* A type of the vocabulary is one that carries a mark, and the constraint that reads them. */
				if (ts.isTypeAliasDeclaration(statement) && /\b(Numeric|Mark|Fallback|Fit)</.test(statement.type.getText(source))) notation.add(`nw.${statement.name.text}`);
				if (ts.isInterfaceDeclaration(statement) && statement.name.text === "Types") {
					for (const member of statement.members) if (member.name) members.add(`t.${member.name.getText(source)}`);
				}
			}
		}
		ts.forEachChild(node, visit);
	};
	visit(source);
	const macros = ts.createSourceFile(macrosDeclaration, read(macrosDeclaration), ts.ScriptTarget.ESNext, true);
	const exported = new Set();
	for (const statement of macros.statements) {
		const isExported = ts.canHaveModifiers(statement) && ts.getModifiers(statement)?.some(one => one.kind === ts.SyntaxKind.ExportKeyword);
		if (isExported && ts.isFunctionDeclaration(statement) && statement.name) exported.add(statement.name.text);
	}
	if (notation.size === 0 || members.size === 0 || exported.size === 0) stop("the vocabulary could not be read off index.d.ts and macros.d.ts");
	return { notation, members, macros: exported };
}

/* Each type the fixtures of `transformer-generated` write, with the types.* expression that step proves it compiles to. */
function provenPairs() {
	const parse = name => {
		const file = path.join(generated, name);
		return ts.createSourceFile(file, read(file), ts.ScriptTarget.ESNext, true);
	};
	const [typed, hand] = [parse("macro.ts"), parse("hand.ts")];
	const flat = text => text.replace(/\s+/g, " ").trim();
	const elements = source => {
		const found = new Map();
		for (const statement of source.statements) {
			if (!ts.isVariableStatement(statement)) continue;
			for (const one of statement.declarationList.declarations) {
				const value = one.initializer;
				if (!value || !ts.isIdentifier(one.name)) continue;
				found.set(one.name.text, ts.isArrayLiteralExpression(value) ? [...value.elements] : [value]);
			}
		}
		return found;
	};
	const [left, right] = [elements(typed), elements(hand)];
	const pairs = new Set();
	for (const [name, written] of left) {
		const by = right.get(name);
		if (by === undefined || by.length !== written.length) stop(`${name} is not written the same number of times in generated/shared/macro.ts and hand.ts`);
		written.forEach((call, index) => {
			if (!ts.isCallExpression(call) || call.typeArguments?.length !== 1) stop(`${name}[${index}] in generated/shared/macro.ts is not schema<T>()`);
			pairs.add(`${flat(call.typeArguments[0].getText(typed))} => ${flat(by[index].getText(hand))}`);
		});
	}
	if (pairs.size === 0) stop("tests/transformer/src/generated/shared holds no pair of a type and its schema");
	return pairs;
}

function referenceVocabulary(all) {
	const declared = declaredNames();
	const proven = provenPairs();
	const flat = text => text.replace(/\s+/g, " ").trim();
	const seen = { notation: new Set(), members: new Set(), macros: new Set() };
	let rows = 0;
	const tables = all.filter(part => part.kind === "vocabulary");
	if (tables.length === 0) fail("no table is marked docs:vocabulary");
	for (const part of tables) {
		rowsOf(part).forEach((cells, index) => {
			const where = `${part.name}:${part.line + 2 + index}`;
			const [typed, schema] = [codeIn(cells[0] ?? ""), codeIn(cells[1] ?? "")];
			if (typed.length !== 1 || schema.length !== 1) {
				fail(`${where} has to give one type in its first cell and one types.* expression in its second`);
				return;
			}
			rows += 1;
			if (!proven.has(`${flat(typed[0])} => ${flat(schema[0])}`)) {
				fail(`${where} says ${typed[0]} is ${schema[0]}, and that pair is not in tests/transformer/src/generated/shared, where the build is shown to compile one to the other`);
			}
			for (const [name] of typed[0].matchAll(/\bnw\.\w+/g)) seen.notation.add(name);
			for (const [name] of schema[0].matchAll(/\bt\.\w+/g)) seen.members.add(name);
		});
	}
	for (const part of all.filter(one => one.kind === "names")) {
		for (const cells of rowsOf(part)) {
			for (const name of codeIn(cells[0] ?? "")) {
				if (name.startsWith("nw.")) seen.notation.add(name);
				else if (name.startsWith("t.")) seen.members.add(name);
				else seen.macros.add(name);
			}
		}
	}
	const both = (label, written, real, file) => {
		for (const name of real) if (!written.has(name)) fail(`${file} makes ${name} public, and the reference does not have it; add a row to docs/reference/types.md`);
		for (const name of written) if (!real.has(name)) fail(`docs/reference/types.md has ${name}, and ${file} declares no such ${label}`);
	};
	both("type of the vocabulary", seen.notation, declared.notation, "packages/netweave/index.d.ts");
	both("member of types", seen.members, declared.members, "packages/netweave/index.d.ts");
	both("macro", seen.macros, declared.macros, "packages/netweave/macros.d.ts");
	return `${rows} rows, ${declared.notation.size} types, ${declared.members.size} members of types and ${declared.macros.size} macros`;
}

// reference: versions, settings, the stub ------------------------------------------------------------------

function referenceSettings(all) {
	const pinned = pins();
	const tables = all.filter(part => part.kind === "pins");
	if (tables.length === 0) fail("no table is marked docs:pins");
	/* A page may give some of them; what it gives is right, and between them the pages give them all. */
	const given = new Set();
	for (const part of tables) {
		for (const cells of rowsOf(part)) {
			const [name, version] = [cells[0].replaceAll("`", ""), (cells[1] ?? "").replaceAll("`", "")];
			given.add(name);
			if (!pinned.has(name)) fail(`${part.name}:${part.line} pins ${name}, which this repository does not`);
			else if (pinned.get(name) !== version) fail(`${part.name}:${part.line} says ${name} ${version}, and the version this repository is checked with is ${pinned.get(name)}`);
		}
	}
	for (const [name, version] of pinned) if (!given.has(name)) fail(`no page says that ${name} is pinned to ${version}; add it to the table in docs/reference/configuration.md`);

	const source = read(path.join(transformerSource, "index.ts"));
	const list = name => [...(source.match(new RegExp(`^const ${name} = \\[(.*)\\];`, "m"))?.[1] ?? "").matchAll(/"([^"]+)"/g)].map(found => found[1]);
	const [keys, levels] = [list("KEYS"), list("UNUSED")];
	if (keys.length === 0 || levels.length === 0) stop("KEYS and UNUSED could not be read off the transformer's index.ts");
	const keyTables = all.filter(part => part.kind === "plugin-keys");
	if (keyTables.length === 0) fail("no table is marked docs:plugin-keys");
	for (const part of keyTables) {
		const rows = rowsOf(part);
		const written = rows.flatMap(cells => codeIn(cells[0] ?? "")).map(name => name.replaceAll('"', ""));
		for (const key of keys) if (!written.includes(key)) fail(`${part.name}:${part.line} leaves out "${key}", which the transformer reads from its plugins entry`);
		for (const key of written) if (!keys.includes(key)) fail(`${part.name}:${part.line} has "${key}", which the transformer refuses in its plugins entry`);
		const unused = rows.find(cells => codeIn(cells[0] ?? "").some(name => name.replaceAll('"', "") === "unused"));
		const said = unused ? codeIn(unused.slice(1).join(" ")).map(value => value.replaceAll('"', "")) : [];
		for (const level of levels) if (!said.includes(level)) fail(`${part.name}:${part.line} has to give "${level}" as a value of "unused"`);
	}

	/* What a build without the transformer stops with: the two halves of the stub's one message. */
	const halves = read(stub).match(/error\(\s*`([^`]*)`\s*\.\.\s*`([^`]*)`/);
	const name = read(stub).match(/^local TRANSFORMER = "([^"]+)"/m)?.[1];
	if (!halves || !name) stop("the message of packages/netweave/macros.luau could not be read");
	const message = (halves[1] + halves[2]).replace("{tostring(key)}", EMPTY).replaceAll("{TRANSFORMER}", name).replaceAll("\\{", "{");
	const stubs = all.filter(part => part.kind === "stub");
	if (stubs.length === 0) fail("no block is marked docs:stub");
	for (const part of stubs) {
		const written = part.lines.join(" ").trim().replace(HOLE, EMPTY);
		if (written !== message) fail(`${part.name}:${part.line} is not what packages/netweave/macros.luau raises, which is: ${message}`);
	}
	return `${pinned.size} pinned versions, ${keys.length} keys of the plugins entry, the stub's message in ${stubs.length} places`;
}

/*
	What `nw.configure` takes, read off the runtime: every rule with its default and what it reports,
	every limit with its default and its range. A table marked docs:rules or docs:limits is those rows.
*/
function referenceRuntime(all) {
	const source = read(runtimeConfig);
	const block = name => source.match(new RegExp(`^local ${name}: [^\\n]*= \\{\\n([\\s\\S]*?)\\n\\}\\n`, "m"))?.[1] ?? stop(`${name} could not be read off ${relative(runtimeConfig)}`);
	const withoutComments = text => text.replace(/--\[\[[\s\S]*?\]\]/g, "");
	const rules = new Map([...withoutComments(block("RULES")).matchAll(/(\w+) = \{\s*default = "(\w+)",\s*floor = "\w+",\s*wire = \w+,\s*summary = "([^"]+)",?\s*\}/g)].map(([, name, standard, summary]) => [name, `"${standard}" | ${summary}`]));
	const limits = new Map([...withoutComments(block("LIMITS")).matchAll(/(\w+) = \{ default = (\d+), min = (\d+), max = (\d+) \}/g)].map(([, name, standard, min, max]) => [name, `${standard} | ${min} to ${max}`]));
	if (rules.size === 0 || limits.size === 0) stop(`the rules and limits could not be read off ${relative(runtimeConfig)}`);

	const both = (kind, real, cellsOf) => {
		const tables = all.filter(part => part.kind === kind);
		if (tables.length === 0) fail(`no table is marked docs:${kind}`);
		for (const part of tables) {
			const written = new Map(rowsOf(part).map(cells => [cells[0].replaceAll("`", ""), cellsOf(cells).map(cell => cell.replaceAll("`", "")).join(" | ")]));
			for (const [name, row] of real) {
				if (!written.has(name)) fail(`${part.name}:${part.line} leaves out ${name}, which nw.configure takes`);
				else if (written.get(name) !== row) fail(`${part.name}:${part.line} says of ${name}: ${written.get(name)}; the runtime has: ${row}`);
			}
			for (const name of written.keys()) if (!real.has(name)) fail(`${part.name}:${part.line} has ${name}, which nw.configure does not take`);
		}
	};
	both("rules", rules, cells => [cells[1] ?? "", cells[2] ?? ""]);
	both("limits", limits, cells => [cells[1] ?? "", cells[2] ?? ""]);
	return `${rules.size} rules and ${limits.size} limits of nw.configure`;
}

function reference() {
	const all = pages().flatMap(partsOf);
	return [referenceMessages(all), referenceVocabulary(all), referenceSettings(all), referenceRuntime(all)].join("; ");
}

// tutorial -------------------------------------------------------------------------------------------

const ANSI = /\u001b\[[0-9;]*m/g;

/*
	What commands printed, as a terminal shows it less its colours: rbxtsc prints a diagnostic the way
	TypeScript's pretty format does, with the line of source and a squiggle under it, whether or not it
	is writing to a terminal. A page shows that, and is compared with all of it.
*/
function shownOf(output) {
	const lines = output
		.replace(ANSI, "")
		.split(/\r?\n/)
		.map(line => line.trimEnd());
	while (lines.length > 0 && lines[0] === "") lines.shift();
	while (lines.length > 0 && lines.at(-1) === "") lines.pop();
	return lines;
}

/*
	A line a page shows as printed, with the link under a diagnostic at the version of the transformer
	this checkout packs, whatever version the page was written at. What the build prints is compared
	as it is, so a link at another version, or at none, still fails.
*/
let packed;
function atThisVersion(line) {
	packed ??= JSON.parse(read(LOCAL.get("rbxts-transformer-netweave").manifest)).version;
	return line.replace(PRINTED_LINK, (_, before, after) => `${before}${packed}${after}`);
}

/* The lines among them that open a diagnostic. */
function diagnosticsIn(output) {
	return shownOf(output).filter(line => /^(\S+:\d+:\d+ - )?(error|warning) TS/.test(line.trim()));
}

/* One command, and what it printed on either stream in the order it came. It never rejects. */
function run(command, args, options) {
	return new Promise(resolve => {
		let output = "";
		const child = args === undefined ? spawn(command, { ...options, shell: true }) : spawn(command, args, options);
		child.stdout.on("data", data => (output += data));
		child.stderr.on("data", data => (output += data));
		child.on("error", error => resolve({ status: -1, output: `${output}${error.message}` }));
		child.on("close", status => resolve({ status, output }));
	});
}

/*
	Does what the marked blocks of a page say, in their order, in `folder`: writes its files, runs its
	commands, and holds what they print against what the page shows. The last command of a block marked
	`docs:run fails` has to fail, and every other has to succeed.
*/
async function follow(folder, parts, env, counts) {
	let last;
	/* A build that prints a diagnostic the page does not show next is a page that left it out. */
	const unshown = () => {
		const got = last === undefined || last.shown ? [] : diagnosticsIn(last.output);
		if (got.length > 0) stop(`the commands at ${last.where} print\n  ${got.join("\n  ")}\nand the page does not say so; put it under them, marked docs:prints`);
	};
	for (const part of parts) {
		const where = `${part.name}:${part.line}`;
		if (part.kind !== "prints") unshown();
		if (part.kind === "run") {
			const commands = part.lines.filter(line => line.trim() !== "");
			const outputs = [];
			for (const [index, written] of commands.entries()) {
				/* The one thing done that the page does not say: a package of this repository is installed from its tarball. */
				const command = /^npm (install|i)\b/.test(written)
					? written.split(/\s+/).map(word => (LOCAL.has(word) ? `"${LOCAL.get(word).tarball}"` : word)).join(" ")
					: written;
				const done = await run(command, undefined, { cwd: folder, env });
				const output = done.output.replace(ANSI, "").trimEnd();
				const hasToFail = part.argument === "fails" && index === commands.length - 1;
				if (hasToFail && done.status === 0) stop(`${where}: \`${written}\` is shown as failing, and it succeeded\n${output}`);
				if (!hasToFail && done.status !== 0) stop(`${where}: \`${written}\` exited with ${done.status}\n${output}`);
				outputs.push(done.output);
				counts.ran += 1;
			}
			last = { where, output: outputs.join("\n"), shown: false };
		} else if (part.kind === "file") {
			const target = path.join(folder, ...part.argument.split("/"));
			fs.mkdirSync(path.dirname(target), { recursive: true });
			fs.writeFileSync(target, `${part.lines.join("\n")}\n`);
			counts.wrote += 1;
			last = undefined;
		} else if (part.kind === "written") {
			/* A file a command wrote or changed, as the page says it is now. */
			const target = path.join(folder, ...part.argument.split("/"));
			const want = `${part.lines.join("\n")}\n`;
			const got = fs.existsSync(target) ? read(target) : undefined;
			if (got !== want) stop(`${where} says the commands above it leave ${part.argument} as\n${want}and it is\n${got ?? "(no such file)\n"}`);
			last = undefined;
		} else if (part.kind === "change") {
			/* A mistake made in a file an earlier step gave: the lines the block takes out and puts in, where they are. */
			const target = path.join(folder, ...part.argument.split("/"));
			if (!fs.existsSync(target)) stop(`${where} changes ${part.argument}, which no step has given`);
			const marked = part.lines.map(line => (line === "" ? " " : line));
			const wrong = marked.find(line => !/^[ +-]/.test(line));
			if (wrong !== undefined) stop(`${where} has the line "${wrong}", which starts with none of -, + and a space`);
			const old = marked.filter(line => !line.startsWith("+")).map(line => line.slice(1));
			const fresh = marked.filter(line => !line.startsWith("-")).map(line => line.slice(1));
			const lines = read(target).split("\n");
			const places = lines.map((_, index) => index).filter(index => old.every((line, offset) => lines[index + offset] === line));
			if (places.length !== 1) stop(`${where} changes lines that are in ${part.argument} ${places.length} times, and they have to be there once`);
			lines.splice(places[0], old.length, ...fresh);
			fs.writeFileSync(target, lines.join("\n"));
			counts.wrote += 1;
			last = undefined;
		} else if (part.kind === "prints") {
			if (last === undefined) stop(`${where} says what commands print, and no commands come before it`);
			const got = shownOf(last.output);
			const want = shownOf(part.lines.join("\n")).map(atThisVersion);
			if (part.argument === "among") {
				/* A long output, of which the page shows the lines that matter: they are in it, together and in that order. */
				const found = got.some((_, index) => want.every((line, offset) => got[index + offset] === line));
				if (want.length === 0 || !found) stop(`${where} says the commands at ${last.where} print, among other lines,\n  ${want.join("\n  ") || "(nothing)"}\nand they print\n  ${got.join("\n  ") || "(nothing)"}`);
			} else if (got.join("\n") !== want.join("\n")) {
				stop(`${where} says the commands at ${last.where} print\n  ${want.join("\n  ") || "(nothing)"}\nand they print\n  ${got.join("\n  ") || "(nothing)"}`);
			}
			last.shown = true;
		}
	}
	unshown();
}

/*
	Plays the one place a folder holds, in the loopback, and gives what each side printed. One client
	is what pressing Play in Studio gives; two is its "Clients and Servers" test.
*/
async function playIn(folder, solo, what) {
	const places = fs.readdirSync(folder).filter(name => name.endsWith(".rbxl"));
	if (places.length !== 1) stop(`${what} has to build one place, and built ${places.length}`);
	const place = path.join(folder, places[0]);
	const expected = at("tests", "docs", solo ? "solo.json" : "expected.json");
	const options = ["--plain", "--log", ...(solo ? ["--solo"] : [])];
	const done = await run("lune", ["run", "tools/place", place, expected, path.join(folder, "signature.txt"), ...options], { cwd: root });
	const output = done.output.trimEnd();
	if (done.status !== 0) stop(`the game ${what} builds does not play\n${output}`);
	const printed = new Map();
	/* The runner marks what went through `warn`. Studio shows it as a line like any other, in another colour. */
	for (const [, side, line] of output.matchAll(/^ {2}\[(\w+)\] (?:warn: )?(.*)$/gm)) printed.set(side, [...(printed.get(side) ?? []), line.trimEnd()]);
	const clients = [...printed.keys()].filter(side => side !== "server").sort();
	const sides = solo ? { server: printed.get("server") ?? [], client: printed.get(clients[0]) ?? [] } : { server: printed.get("server") ?? [], first: printed.get("Alice") ?? [], second: printed.get("Bob") ?? [] };
	return { place, sides, names: solo ? { "‹your name›": "Alice" } : { "‹the first player›": "Alice", "‹the second player›": "Bob" } };
}

/* The lines of `now` that `before` does not account for, each line of `before` accounting for one. */
function added(now, before) {
	const left = new Map();
	for (const line of before) left.set(line, (left.get(line) ?? 0) + 1);
	return now.filter(line => {
		const count = left.get(line) ?? 0;
		if (count > 0) left.set(line, count - 1);
		return count === 0;
	});
}

/*
	Holds what a page says the game prints against what it printed, side by side. A page shows the
	lines its own step adds, so `before` is what the game printed after the step before it. The lines
	are compared as a set with counts and not in order: a game is several scripts, and which of two
	scripts prints first is the engine's to choose.
*/
function comparePlay(parts, played, before, what) {
	for (const [side, lines] of Object.entries(played.sides)) {
		const said = parts
			.filter(part => part.kind === "play" && part.argument === side)
			.flatMap(part => part.lines.map(line => line.trimEnd()).filter(line => line !== ""))
			.map(line =>
				line.replace(HOLE, hole => {
					if (played.names[hole] === undefined) stop(`${what} writes ${hole} in what the game prints; the names it can stand for are ${Object.keys(played.names).join(" and ")}`);
					return played.names[hole];
				}),
			);
		const got = added(lines, before?.[side] ?? []);
		if ([...said].sort().join("\n") !== [...got].sort().join("\n")) {
			stop(`${what} says that the game now prints, on the ${side},\n  ${said.join("\n  ") || "(nothing)"}\nand what it prints that it did not before is\n  ${got.join("\n  ") || "(nothing)"}`);
		}
	}
	for (const part of parts) {
		if (part.kind === "play" && played.sides[part.argument] === undefined) stop(`${part.name}:${part.line} is docs:play ${part.argument}, and this game is played with ${Object.keys(played.sides).join(", ")}`);
	}
}

/* The sizes the transformer works out for the channels of the tutorial's example, by channel and part. */
function exampleSizes() {
	const built = at("packages", "netweave-transformer", "out", "index.js");
	if (!fs.existsSync(built)) stop(`${relative(built)} is missing; run \`node tools/check-transformer.mjs build\` first, and if it ran, it failed`);
	const configFile = path.join(typesFolder, "tsconfig.json");
	const config = ts.getParsedCommandLineOfConfigFile(configFile, { noEmit: true }, { ...ts.sys, onUnRecoverableConfigFileDiagnostic: one => stop(ts.flattenDiagnosticMessageText(one.messageText, " ")) });
	const files = listFiles(path.join(example, "src")).filter(file => file.endsWith(".ts"));
	const program = ts.createProgram(files, config.options);
	const found = new Map();
	for (const one of createRequire(import.meta.url)(built).channelSizes(ts, program)) {
		for (const [part, layout] of [["", one.data], [" returns", one.returns], [" subject", one.subject]]) {
			if (layout === undefined) continue;
			found.set(`${one.name}${part}`, layout.framing === "static" ? String(layout.fixedSize) : `up to ${layout.maxSize}`);
		}
	}
	if (found.size === 0) stop("the transformer worked out no size for the tutorial's example");
	return found;
}

/* A table marked docs:sizes says what each channel of the example costs, and the build agrees, both ways. */
function compareSizes(all) {
	const tables = all.filter(part => part.kind === "sizes");
	if (tables.length === 0) stop("no table is marked docs:sizes");
	const real = exampleSizes();
	const written = new Map();
	for (const part of tables) {
		rowsOf(part).forEach((cells, index) => {
			const name = cells[0].replaceAll("`", "");
			const bytes = (cells.at(-1) ?? "").replaceAll("`", "");
			written.set(name, bytes);
			const where = `${part.name}:${part.line + 2 + index}`;
			if (!real.has(name)) stop(`${where} gives the size of ${name}, and the example declares no such channel`);
			if (real.get(name) !== bytes) stop(`${where} says ${name} is ${bytes} bytes, and the build works it out as ${real.get(name)}`);
		});
	}
	for (const name of real.keys()) if (!written.has(name)) stop(`the example declares ${name}, and no table marked docs:sizes gives its size`);
	return real.size;
}

async function tutorialRun() {
	for (const [name, { tarball, stage }] of LOCAL) {
		if (!fs.existsSync(tarball)) stop(`${relative(tarball)}, which stands for ${name}, is missing; run \`node tools/${stage}\` first, and if it ran, it failed`);
	}
	fs.rmSync(builtPlace, { force: true });
	fs.rmSync(tradePlace, { force: true });
	const sized = compareSizes(pages().flatMap(partsOf));

	const followed = file => partsOf(file).filter(part => FOLLOWED.has(part.kind));
	const pagesOfSteps = steps().map(file => ({ file, parts: followed(file) }));
	const top = fs.mkdtempSync(path.join(os.tmpdir(), "netweave-docs-"));
	const env = { ...process.env, npm_config_prefer_offline: "true", npm_config_audit: "false", npm_config_fund: "false", npm_config_update_notifier: "false" };
	const counts = { ran: 0, wrote: 0 };
	try {
		/* Step 1 installs, once. Every later step is followed in a folder of its own that shares what was installed. */
		const base = path.join(top, "step1");
		fs.mkdirSync(base);
		await follow(base, pagesOfSteps[0].parts, env, counts);
		if (!fs.existsSync(path.join(base, "node_modules"))) stop("following Step 1 installed nothing");

		/* The files a reader has when each step begins: what the steps before it gave, the last of each path. */
		const given = new Map();
		const before = pagesOfSteps.map(step => {
			const had = new Map(given);
			for (const part of step.parts) if (part.kind === "file" || part.kind === "written") given.set(part.argument, `${part.lines.join("\n")}\n`);
			return had;
		});
		const prepare = (name, files) => {
			const folder = path.join(top, name);
			fs.mkdirSync(folder);
			for (const made of WRITTEN_BY_TOOLS) fs.copyFileSync(path.join(base, made), path.join(folder, made));
			fs.symlinkSync(path.join(base, "node_modules"), path.join(folder, "node_modules"), "junction");
			for (const [file, text] of files) {
				const target = path.join(folder, ...file.split("/"));
				fs.mkdirSync(path.dirname(target), { recursive: true });
				fs.writeFileSync(target, text);
			}
			return folder;
		};

		const later = pagesOfSteps.slice(1).map((step, index) => ({ what: relative(step.file), parts: step.parts, folder: prepare(`step${index + 2}`, before[index + 1]), solo: true }));
		/* The worked example starts where Step 1 ends: the same settings, and no file of the tutorial's game. */
		const settings = new Map([...before[1]].filter(([file]) => !file.startsWith("src/")));
		const trade = { what: relative(tradePage), parts: followed(tradePage), folder: prepare("trade", settings), solo: false };
		/* A mistake is made in the finished game of the tutorial: each section of the page that gives a file is one. */
		const bySection = new Map();
		for (const part of followed(mistakesPage)) bySection.set(part.section, [...(bySection.get(part.section) ?? []), part]);
		const cases = [...bySection.values()].map((parts, index) => ({ what: `${parts[0].name}:${parts[0].line}`, parts, folder: prepare(`mistake${index + 1}`, given), solo: true }));

		/*
			A build a page shows with docs:build: the sources of its folder in a project of their own, which
			has what Step 1 installed and the settings Step 1 wrote and no file of the tutorial's game.
		*/
		const shown = new Map();
		for (const part of pages().flatMap(partsOf).filter(part => part.kind === "build")) shown.set(part.argument, [...(shown.get(part.argument) ?? []), part]);
		const builds = [...shown].map(([name, parts], index) => {
			const sources = sourcesOf(name) ?? stop(`${parts[0].name}:${parts[0].line} shows the build of ${name}, which is not a folder of ${BUILDS}`);
			return { name, parts, folder: prepare(`build${index + 1}`, new Map([...settings, ...sources])) };
		});

		const walks = [...later, trade, ...cases];
		const done = await Promise.allSettled([
			...walks.map(async walk => {
				await follow(walk.folder, walk.parts, env, counts);
				if (walk.parts.some(part => part.kind === "play")) walk.played = await playIn(walk.folder, walk.solo, walk.what);
			}),
			...builds.map(async build => {
				/* The command the tutorial builds with, and everything it prints, whether it stops or goes through. */
				const got = shownOf((await run("npx rbxtsc", undefined, { cwd: build.folder, env })).output);
				const differing = build.parts.flatMap(part => {
					const want = shownOf(part.lines.join("\n")).map(atThisVersion);
					if (want.length > 0 && got.join("\n") === want.join("\n")) return [];
					return [`${part.name}:${part.line} says that \`npx rbxtsc\` prints, for the sources of ${build.name},\n  ${want.join("\n  ") || "(nothing)"}\nand it prints\n  ${got.join("\n  ") || "(nothing)"}`];
				});
				if (differing.length > 0) stop(differing.join("\n"));
			}),
		]);
		const broken = done.filter(one => one.status === "rejected").map(one => one.reason.message);
		if (broken.length > 0) stop(broken.join("\n"));

		// What each game prints ------------------------------------------------------------------------
		let earlier;
		for (const walk of later) {
			if (walk.played === undefined) continue;
			comparePlay(walk.parts, walk.played, earlier, walk.what);
			earlier = walk.played.sides;
		}
		if (earlier === undefined) stop("no step of the tutorial says what the game prints, with docs:play");
		if (trade.played === undefined) stop(`${trade.what} has to say what its game prints, with docs:play`);
		comparePlay(trade.parts, trade.played, undefined, trade.what);
		for (const walk of cases) if (walk.played !== undefined) comparePlay(walk.parts, walk.played, earlier, walk.what);

		// What the reader has now is the example ---------------------------------------------------------
		const same = (folder, kept, what, names) => {
			for (const name of names) {
				const made = path.join(folder, ...name.split("/"));
				if (!fs.existsSync(made)) stop(`following ${what} did not make ${name}, which ${relative(kept)} has`);
				if (read(made) !== read(path.join(kept, name))) stop(`following ${what} leaves ${name} different from ${relative(kept)}/${name}`);
			}
			for (const file of listFiles(path.join(folder, "src"))) {
				const name = path.relative(folder, file).replaceAll("\\", "/");
				if (!fs.existsSync(path.join(kept, name))) stop(`following ${what} makes ${name}, which ${relative(kept)} does not have`);
			}
		};
		const last = later.at(-1);
		same(last.folder, example, "the tutorial", exampleFiles(example).filter(name => !WRITTEN_BY_TOOLS.has(name)));
		same(trade.folder, tradeExample, trade.what, exampleFiles(tradeExample).filter(name => name.startsWith("src/")));

		const [got, want] = [JSON.parse(read(path.join(base, "package.json"))), JSON.parse(read(path.join(example, "package.json")))];
		for (const field of ["dependencies", "devDependencies"]) {
			const [have, wanted] = [got[field] ?? {}, want[field] ?? {}];
			if (Object.keys(have).sort().join() !== Object.keys(wanted).sort().join()) {
				stop(`following the tutorial installs ${Object.keys(have).sort().join(", ") || "nothing"} as ${field}, and examples/tutorial/package.json has ${Object.keys(wanted).sort().join(", ") || "nothing"}`);
			}
			for (const [name, version] of Object.entries(wanted)) {
				const local = LOCAL.get(name);
				if (local) {
					/* What `npm install <name>` writes for a package taken from the registry: a caret on its version. */
					const packed = JSON.parse(read(local.manifest)).version;
					if (version !== `^${packed}`) stop(`examples/tutorial/package.json wants ${name} ${version}, and installing the package by name writes ^${packed}`);
				} else if (have[name] !== version) {
					stop(`following the tutorial installs ${name} ${have[name]}, and examples/tutorial/package.json says ${version}`);
				}
			}
		}
		const tools = text => (text.match(/^\w[\w-]*\s*=\s*"[^"]+"/gm) ?? []).sort().join("\n");
		if (tools(read(path.join(base, "rokit.toml"))) !== tools(read(path.join(example, "rokit.toml")))) stop("following the tutorial leaves a rokit.toml whose tools are not those of examples/tutorial/rokit.toml");

		if (last.played === undefined) stop("the last step of the tutorial has to build the place and say what the game prints");
		fs.copyFileSync(last.played.place, builtPlace);
		fs.copyFileSync(trade.played.place, tradePlace);
		const blocks = pagesOfSteps[0].parts.length + walks.reduce((sum, walk) => sum + walk.parts.length, 0);
		return `${blocks} marked blocks followed in empty folders (${pagesOfSteps.length} steps, the worked example, ${cases.length} mistakes): ${counts.ran} commands, ${counts.wrote} files; the projects are examples/tutorial and examples/trade, and they play as the pages say; ${sized} sizes are the build's; ${builds.reduce((sum, build) => sum + build.parts.length, 0)} blocks marked docs:build are what rbxtsc prints for the sources they name (${builds.map(build => build.name).join(", ") || "none"}); the places are ${relative(builtPlace)} and ${relative(tradePlace)}`;
	} finally {
		fs.rmSync(top, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
	}
}

// ----------------------------------------------------------------------------------------------------

const STAGES = { snippets, types, reference, tutorial: tutorialRun };

async function main() {
	const stage = STAGES[process.argv[2]];
	if (stage === undefined || process.argv.length > 3) {
		console.error(`check-docs: takes one of ${Object.keys(STAGES).join(", ")}`);
		process.exit(1);
	}
	let summary;
	try {
		summary = await stage();
	} catch (error) {
		problems.push(error.message);
	}
	if (problems.length > 0) {
		for (const one of problems) console.error(`check-docs ${process.argv[2]}: ${one}`);
		process.exit(1);
	}
	console.log(`${process.argv[2]}: ${summary}`);
}

main();
