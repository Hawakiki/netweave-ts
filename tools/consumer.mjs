/*
	Builds and plays the consumer game in tests/consumer against the packed package (PLAN-M0 D-11).

	    node tools/consumer.mjs pack          the manifest as it is published, the tarball, its file list, and its installation
	    node tools/consumer.mjs compile       rbxtsc, with declaration files
	    node tools/consumer.mjs declarations  the declaration files rbxtsc wrote, type-checked again
	    node tools/consumer.mjs place         rojo
	    node tools/consumer.mjs play          the place, server and clients joined (tools/place.luau)
	    node tools/consumer.mjs signature     the protocol signature against tests/consumer/hand.luau
	    node tools/consumer.mjs studio-compile, studio-place, studio-play
	                                          the same for tests/studio, the place for the Studio checks
	    node tools/consumer.mjs macro-pack    rbxts-transformer-netweave's manifest and its peer range, packed and installed
	                                          under its name
	    node tools/consumer.mjs macro-hand    the macro consumer writes types.* only where PLAN-M1 lists it
	    node tools/consumer.mjs macro-compile, macro-place, macro-play, macro-signature
	                                          the same game with its schemas written as types (PLAN-M1 T5),
	                                          against the same assertions and tests/consumer/hand.luau
	    node tools/consumer.mjs studio-macro-compile, studio-macro-place, studio-macro-play, studio-macro-race
	                                          the same for tests/studio-macro, the place for the Studio check
	                                          of PLAN-M1 (M1-S1), built with the transformer; -race plays it
	                                          in the order that loses the race of PLAN-M0 S3
	    node tools/consumer.mjs studio-handlers-compile, studio-handlers-place, studio-handlers-play, studio-handlers-race
	                                          the same for tests/studio-handlers, the place for the Studio check
	                                          of PLAN-M2 (M2-S1): handlers written under @listen and @handle

	Each stage reads what an earlier one wrote, so each begins by deleting what it and every stage that
	reads it write, and deletes it again when it fails. A stage whose input is missing says which stage makes it.
	Nothing here can pass over what an older run left behind.
*/
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { gunzipSync } from "node:zlib";
import ts from "typescript";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const at = (...parts) => path.join(root, ...parts);
const relative = file => path.relative(root, file).replaceAll("\\", "/");

const package_ = at("packages", "netweave");
const consumer = at("tests", "consumer");
const tarball = path.join(consumer, "netweave.tgz");
const installed = at("node_modules", "@rbxts", "netweave");
const out = path.join(consumer, "out");
const include = path.join(consumer, "include");
const place = path.join(consumer, "consumer.rbxl");
const signature = path.join(out, "signature.txt");
const tsconfig = at("tsconfig.consumer.json");
const project = path.join(consumer, "default.project.json");

/* The Studio checks (PLAN-M0 S2, S3): played here first, so Studio is not where a mistake in them shows. */
const studio = at("tests", "studio");
const studioOut = path.join(studio, "out");
const studioInclude = path.join(studio, "include");
const studioPlace = path.join(studio, "studio.rbxl");
const studioSignature = path.join(studioOut, "signature.txt");

/*
	The macro consumer (PLAN-M1 T5): tests/consumer's game, with tests/consumer-macro/src in place of the
	files it has of the same name. tsconfig.consumer-macro.json puts both folders in rootDirs, leaves the
	replaced files out, and resolves `shared/*` to the macro version first, so that one copy of the game and
	of its assertions serves both consumers. It names the transformer as a game does, by the installed name.
*/
const macro = at("tests", "consumer-macro");
const macroSource = path.join(macro, "src");
const macroOut = path.join(macro, "out");
const macroInclude = path.join(macro, "include");
const macroPlace = path.join(macro, "consumer-macro.rbxl");
const macroSignature = path.join(macroOut, "signature.txt");
const macroConfig = at("tsconfig.consumer-macro.json");
const transformer = at("packages", "netweave-transformer");
const transformerBuilt = path.join(transformer, "out");
const transformerTarball = path.join(macro, "transformer.tgz");
const transformerInstalled = at("node_modules", "rbxts-transformer-netweave");

/*
	The Studio check of PLAN-M1 (M1-S1): a game written with the macros, whose settings and one of whose
	declarations no file imports, built as a game builds it. Played here first, in both orders.
*/
const studioMacro = at("tests", "studio-macro");
const studioMacroOut = path.join(studioMacro, "out");
const studioMacroInclude = path.join(studioMacro, "include");
const studioMacroPlace = path.join(studioMacro, "studio-macro.rbxl");
const studioMacroSignature = path.join(studioMacroOut, "signature.txt");
const studioMacroRaced = path.join(studioMacroOut, "signature-race.txt");
const studioMacroConfig = at("tsconfig.studio-macro.json");

/*
	The Studio check of PLAN-M2 (M2-S1): the game of tests/studio-macro with everything that receives
	written as a method under `@listen` or `@handle`. Played here first, in both orders.
*/
const studioHandlers = at("tests", "studio-handlers");
const studioHandlersOut = path.join(studioHandlers, "out");
const studioHandlersInclude = path.join(studioHandlers, "include");
const studioHandlersPlace = path.join(studioHandlers, "studio-handlers.rbxl");
const studioHandlersSignature = path.join(studioHandlersOut, "signature.txt");
const studioHandlersRaced = path.join(studioHandlersOut, "signature-race.txt");
const studioHandlersConfig = at("tsconfig.studio-handlers.json");

/*
	Where the macro consumer may write types.* instead of a type, and why: a value that a type cannot
	name (PLAN-M1 §9). By variable, the members it may use.
*/
const HAND = new Map([["Touch", ["struct", "instance"]]]);

function fail(message) {
	throw new Error(message);
}

function run(command, args, options = {}) {
	const done = spawnSync(command, args, { cwd: root, encoding: "utf8", ...options });
	if (done.error) fail(`${command} did not start: ${done.error.message}`);
	const output = `${done.stdout}${done.stderr}`.trimEnd();
	if (done.status !== 0) fail(`${[command, ...args].join(" ")} exited with ${done.status}\n${output}`);
	return output;
}

function listFiles(folder) {
	return fs
		.readdirSync(folder, { recursive: true, withFileTypes: true })
		.filter(entry => entry.isFile())
		.map(entry => path.join(entry.parentPath, entry.name));
}

// pack ----------------------------------------------------------------------------------------------

/* The regular files of an npm tarball, by their path inside the package. */
function readTarball(file) {
	const bytes = gunzipSync(fs.readFileSync(file));
	const text = (from, length) => bytes.subarray(from, from + length).toString("utf8").replace(/\0.*$/s, "");
	const files = new Map();
	for (let offset = 0; offset + 512 <= bytes.length && bytes[offset] !== 0; ) {
		const size = Number.parseInt(text(offset + 124, 12), 8);
		const type = text(offset + 156, 1);
		const prefix = text(offset + 345, 155);
		const name = `${prefix === "" ? "" : `${prefix}/`}${text(offset, 100)}`;
		if (type !== "" && type !== "0") fail(`the tarball holds ${name}, which is of tar type "${type}" and not a plain file`);
		if (!name.startsWith("package/")) fail(`the tarball holds ${name}, which is outside package/`);
		files.set(name.slice("package/".length), bytes.subarray(offset + 512, offset + 512 + size));
		offset += 512 + Math.ceil(size / 512) * 512;
	}
	return files;
}

/* `npm pack` of `folder`, into `target`. */
function npmPack(folder, target) {
	const staging = fs.mkdtempSync(at("node_modules", ".pack-"));
	try {
		/* One string, because npm is a .cmd on Windows and needs the shell, and Node deprecates args with one. */
		const command = `npm pack --silent --offline --ignore-scripts --pack-destination "${staging}"`;
		run(command, [], { cwd: folder, shell: true, env: { ...process.env, npm_config_update_notifier: "false" } });
		const [made, ...more] = fs.readdirSync(staging);
		if (!made || more.length > 0) fail(`npm pack wrote ${1 + more.length} files where one tarball was expected`);
		fs.mkdirSync(path.dirname(target), { recursive: true });
		fs.renameSync(path.join(staging, made), target);
	} finally {
		fs.rmSync(staging, { recursive: true, force: true });
	}
}

/* The tarball's files, each the file on disk, into `into`. */
function install(files, from, into) {
	for (const [name, body] of files) {
		if (!body.equals(fs.readFileSync(path.join(from, name)))) fail(`${name} in the tarball is not the file on disk`);
	}
	for (const [name, body] of files) {
		const target = path.join(into, name);
		fs.mkdirSync(path.dirname(target), { recursive: true });
		fs.writeFileSync(target, body);
	}
}

/*
	What a manifest has to say to be published (PLAN-M0 D-13): no `private`, so that `npm publish` takes it;
	the licence; where its source, its page and its issues are; and for a scoped package public access,
	because npm publishes a scoped package as restricted unless told otherwise, and refuses that for a
	free account with 402 Payment Required.
*/
const REPOSITORY = "Hawakiki/netweave-ts";

function readManifest(folder) {
	return JSON.parse(fs.readFileSync(path.join(folder, "package.json"), "utf8"));
}

function releaseProblems(folder) {
	const manifest = readManifest(folder);
	const where = `${relative(folder)}/package.json`;
	const directory = relative(folder);
	const problems = [];
	if ("private" in manifest) problems.push(`${where} says "private", so npm publish would refuse it; the packages are published (PLAN-M0 D-13)`);
	if (!/^\d+\.\d+\.\d+$/.test(manifest.version ?? "")) problems.push(`${where} has the version ${manifest.version}, and a release is major.minor.patch`);
	if (manifest.license !== "MIT") problems.push(`${where} has the licence ${manifest.license}, and it is MIT`);
	if (manifest.author !== "Hawakiki") problems.push(`${where} has the author ${manifest.author}, and it is Hawakiki`);
	if (typeof manifest.description !== "string" || manifest.description === "") problems.push(`${where} has no description, which npm shows under the name`);
	if (!Array.isArray(manifest.keywords) || manifest.keywords.length === 0) problems.push(`${where} has no keywords, which npm search reads`);
	const repository = manifest.repository ?? {};
	if (repository.type !== "git" || repository.url !== `git+https://github.com/${REPOSITORY}.git` || repository.directory !== directory) {
		problems.push(`${where} has the repository ${JSON.stringify(manifest.repository)}; it is git, git+https://github.com/${REPOSITORY}.git, in ${directory}`);
	}
	if (manifest.homepage !== `https://github.com/${REPOSITORY}/blob/main/${directory}/README.md`) {
		problems.push(`${where} has the homepage ${manifest.homepage}; it is the README of ${directory} on https://github.com/${REPOSITORY}`);
	}
	const bugs = typeof manifest.bugs === "string" ? manifest.bugs : manifest.bugs?.url;
	if (bugs !== `https://github.com/${REPOSITORY}/issues`) problems.push(`${where} sends bugs to ${bugs}, and they go to https://github.com/${REPOSITORY}/issues`);
	const access = manifest.publishConfig?.access;
	if (manifest.name.startsWith("@") ? access !== "public" : access !== undefined && access !== "public") {
		problems.push(`${where} has publishConfig.access ${access}; a scoped package is published as restricted without "public", which npm refuses with 402 Payment Required`);
	}
	if (manifest.dependencies || manifest.scripts) problems.push(`${where} declares dependencies or scripts, and needs neither`);
	return problems;
}

/*
	Whether `range` takes `version`. The transformer's range on the runtime is a caret range, so that is
	the one form read: ^0.y.z takes 0.y.z up to the next minor, ^x.y.z the same major from x.y.z on.
*/
function caretTakes(range, version) {
	const [want, have] = [/^\^(\d+)\.(\d+)\.(\d+)$/.exec(range), /^(\d+)\.(\d+)\.(\d+)$/.exec(version)];
	if (!want || !have) return undefined;
	const [a, b] = [want.slice(1).map(Number), have.slice(1).map(Number)];
	const atLeast = b[0] !== a[0] ? b[0] > a[0] : b[1] !== a[1] ? b[1] > a[1] : b[2] >= a[2];
	if (!atLeast) return false;
	if (a[0] > 0) return b[0] === a[0];
	if (a[1] > 0) return b[0] === 0 && b[1] === a[1];
	return b[0] === 0 && b[1] === 0 && b[2] === a[2];
}

function pack() {
	const manifest = readManifest(package_);
	const companion = readManifest(transformer);
	const problems = releaseProblems(package_);
	if (manifest.name !== "@rbxts/netweave") problems.push(`packages/netweave/package.json names ${manifest.name}`);
	if (manifest.peerDependencies) problems.push("packages/netweave/package.json declares peer dependencies; the package is Luau and one .d.ts, and needs none");
	/* The two are released together, at one version (PLAN-M0 D-13). */
	if (companion.version !== manifest.version) {
		problems.push(`packages/netweave is ${manifest.version} and packages/netweave-transformer is ${companion.version}; the two are released at one version`);
	}
	if (problems.length > 0) fail(problems.join("\n"));

	npmPack(package_, tarball);

	/* `src` is pinned by tools/vendor.mjs, so what is on disk is what has to be in the tarball. */
	const sources = listFiles(path.join(package_, "src")).map(file => path.relative(package_, file).replaceAll("\\", "/"));
	if (sources.length === 0) fail("packages/netweave/src holds no files; import a copy with tools/vendor.mjs");
	/*
		The macros are ours and not the copy's: their stub, and what the transformer replaces (PLAN-M1 D-3).
		README.md is the page npm shows, and npm packs it whether or not `files` names it.
	*/
	const wanted = new Set([...sources, "index.d.ts", "macros.luau", "macros.d.ts", "LICENSE", "README.md", "package.json"]);
	const files = readTarball(tarball);
	const wrong = [
		...[...files.keys()].filter(name => !wanted.has(name)).map(name => `${name} is in the tarball and should not be`),
		...[...wanted].filter(name => !files.has(name)).map(name => `${name} is missing from the tarball`),
	];
	for (const [name, body] of files) {
		if (wanted.has(name) && !body.equals(fs.readFileSync(path.join(package_, name)))) wrong.push(`${name} is not the file on disk`);
	}
	if (wrong.length > 0) {
		fail(`the tarball is not src, index.d.ts, macros.luau, macros.d.ts, LICENSE, README.md and package.json\n  ${wrong.sort().join("\n  ")}`);
	}

	for (const [name, body] of files) {
		const target = path.join(installed, name);
		fs.mkdirSync(path.dirname(target), { recursive: true });
		fs.writeFileSync(target, body);
	}
	return `${files.size} files (${sources.length} in src), installed in ${relative(installed)}`;
}

// compile -------------------------------------------------------------------------------------------

function compileGame(game, config, rojo, includePath, folder, declares) {
	const cli = at("node_modules", "roblox-ts", "out", "CLI", "cli.js");
	run(process.execPath, [cli, "build", "-p", config, "--type", "game", "--rojo", rojo, "--includePath", includePath]);
	const sources = listFiles(path.join(game, "src")).filter(file => file.endsWith(".ts"));
	const made = listFiles(folder);
	const lua = made.filter(file => /\.luau?$/.test(file)).length;
	const declared = made.filter(file => file.endsWith(".d.ts")).length;
	if (sources.length === 0 || lua !== sources.length || declared !== (declares ? sources.length : 0)) {
		const want = declares ? "one of each per source" : "one Luau file per source and no declaration files";
		fail(`${sources.length} sources became ${lua} Luau files and ${declared} declaration files; there must be ${want}`);
	}
	return `${sources.length} sources, ${lua} Luau files${declares ? `, ${declared} declaration files` : ""}`;
}

function compile() {
	return compileGame(consumer, tsconfig, project, include, out, true);
}

function compileStudio() {
	return compileGame(studio, at("tsconfig.studio.json"), path.join(studio, "default.project.json"), studioInclude, studioOut, false);
}

/* What a package that depends on this game would see. An error here is a type that cannot be written down. */
function declarations() {
	const { config } = ts.readConfigFile(tsconfig, ts.sys.readFile);
	const files = listFiles(out).filter(file => file.endsWith(".d.ts"));
	if (files.length === 0) fail(`no declaration files under ${relative(out)}`);
	Object.assign(config.compilerOptions, { baseUrl: relative(out), noEmit: true, declaration: false, skipLibCheck: false });
	delete config.compilerOptions.rootDir;
	const { options, errors } = ts.convertCompilerOptionsFromJson(config.compilerOptions, root);
	const program = ts.createProgram(files, options);
	const found = [...errors, ...program.getOptionsDiagnostics(), ...program.getGlobalDiagnostics()];
	let sealed = 0;
	for (const file of files) {
		const source = program.getSourceFile(file);
		found.push(...program.getSyntacticDiagnostics(source), ...program.getSemanticDiagnostics(source));
		if (/nw\.(Channel|Views)</.test(source.text)) sealed += 1;
		/* `any` is how a type that could not be followed is printed, and it type-checks. */
		const visit = node => {
			if (node.kind === ts.SyntaxKind.AnyKeyword && node.parent.getText(source) !== "nw.Type<any>") {
				const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
				fail(`${relative(file)}:${line + 1} declares any, so a type was lost on the way into the declaration file`);
			}
			ts.forEachChild(node, visit);
		};
		visit(source);
	}
	if (found.length > 0) {
		const host = { getCanonicalFileName: name => name, getCurrentDirectory: () => root, getNewLine: () => "\n" };
		fail(ts.formatDiagnostics(found, host));
	}
	if (sealed === 0) fail("no declaration file names a channel, so nothing about netweave was checked");
	return `${files.length} declaration files, 0 diagnostics`;
}

// run -----------------------------------------------------------------------------------------------

function buildPlace() {
	run("rojo", ["build", project, "--output", place]);
	return `${relative(place)}, ${fs.statSync(place).size} bytes`;
}

function play() {
	return run("lune", ["run", "tools/place", relative(place), relative(path.join(consumer, "expected.json")), relative(signature)]);
}

function compareSignature() {
	return run("lune", ["run", "tests/consumer/hand", relative(signature)]);
}

function buildStudioPlace() {
	run("rojo", ["build", path.join(studio, "default.project.json"), "--output", studioPlace]);
	return `${relative(studioPlace)}, ${fs.statSync(studioPlace).size} bytes; open it in Studio for S2 and S3`;
}

function playStudio() {
	return run("lune", ["run", "tools/place", relative(studioPlace), relative(path.join(studio, "expected.json")), relative(studioSignature)]);
}

// the macro consumer ------------------------------------------------------------------------------

/* The transformer as a game installs it: packed, and unpacked under node_modules by its name. */
function packTransformer() {
	const manifest = readManifest(transformer);
	const runtime = readManifest(package_);
	const where = "packages/netweave-transformer/package.json";
	const problems = releaseProblems(transformer);
	if (manifest.name !== "rbxts-transformer-netweave") problems.push(`${where} names ${manifest.name}`);
	/*
		One peer, the runtime, whose vocabulary, nw.signature and declaration modules the transformer writes
		code against; a minor of 0.x changes them (PLAN-M0 D-13). roblox-ts and TypeScript are not peers: a
		peer npm cannot meet stops the install with ERESOLVE, before the build could say which versions it
		needs (PLAN-M1 D-8).
	*/
	const peers = Object.keys(manifest.peerDependencies ?? {});
	if (peers.join() !== runtime.name) {
		problems.push(`${where} has the peers ${peers.join(", ") || "none"}, and it has one, ${runtime.name}; roblox-ts and TypeScript are not peers, because the build names the versions it needs`);
	} else {
		const range = manifest.peerDependencies[runtime.name];
		const takes = caretTakes(range, runtime.version);
		if (takes === undefined) problems.push(`${where} wants ${runtime.name} ${range}, and the range is ^major.minor.patch`);
		else if (!takes) problems.push(`${where} wants ${runtime.name} ${range}, which does not take ${runtime.version}, the version of packages/netweave`);
	}
	if (problems.length > 0) fail(problems.join("\n"));
	npmPack(transformer, transformerTarball);
	const built = listFiles(transformerBuilt).map(file => path.relative(transformer, file).replaceAll("\\", "/"));
	if (!built.includes(manifest.main)) fail(`${manifest.main}, which package.json names as main, is not built`);
	const wanted = new Set([...built, "LICENSE", "README.md", "package.json"]);
	const files = readTarball(transformerTarball);
	const wrong = [
		...[...files.keys()].filter(name => !wanted.has(name)).map(name => `${name} is in the tarball and should not be`),
		...[...wanted].filter(name => !files.has(name)).map(name => `${name} is missing from the tarball`),
	];
	if (wrong.length > 0) fail(`the transformer's tarball is not out, LICENSE, README.md and package.json\n  ${wrong.sort().join("\n  ")}`);
	install(files, transformer, transformerInstalled);
	return `${files.size} files, installed in ${relative(transformerInstalled)}`;
}

/*
	The macro consumer writes every schema as a type, except where a type cannot say it (HAND). A value
	use of `types` anywhere else is a schema written by hand that the signature would not notice.
*/
function handWritten() {
	const problems = [];
	const used = new Map([...HAND.keys()].map(name => [name, new Set()]));
	const files = listFiles(macroSource).filter(file => file.endsWith(".ts"));
	for (const file of files) {
		const source = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.ESNext, true);
		const named = new Set();
		const whole = new Set();
		for (const statement of source.statements) {
			if (!ts.isImportDeclaration(statement) || statement.moduleSpecifier.text !== "@rbxts/netweave") continue;
			const clause = statement.importClause;
			if (clause?.name) whole.add(clause.name.text);
			const bindings = clause?.namedBindings;
			if (bindings && ts.isNamedImports(bindings)) {
				for (const element of bindings.elements) if ((element.propertyName ?? element.name).text === "types") named.add(element.name.text);
			}
			if (bindings && ts.isNamespaceImport(bindings)) whole.add(bindings.name.text);
		}
		const visit = node => {
			if (ts.isImportDeclaration(node) || ts.isTypeNode(node)) return;
			let member;
			if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression) && named.has(node.expression.text)) member = node.name.text;
			const viaWhole =
				ts.isPropertyAccessExpression(node) &&
				ts.isPropertyAccessExpression(node.expression) &&
				ts.isIdentifier(node.expression.expression) &&
				whole.has(node.expression.expression.text) &&
				node.expression.name.text === "types";
			if (viaWhole) member = node.name.text;
			if (member !== undefined) {
				let owner = node.parent;
				while (owner && !ts.isVariableDeclaration(owner)) owner = owner.parent;
				const name = owner && ts.isIdentifier(owner.name) ? owner.name.text : "(no variable)";
				const { line } = source.getLineAndCharacterOfPosition(node.getStart());
				if (!HAND.get(name)?.includes(member)) problems.push(`${relative(file)}:${line + 1} writes types.${member} in ${name}, which is not listed as written by hand`);
				else used.get(name).add(member);
				return;
			}
			if (ts.isIdentifier(node) && named.has(node.text) && !ts.isImportSpecifier(node.parent)) {
				const { line } = source.getLineAndCharacterOfPosition(node.getStart());
				problems.push(`${relative(file)}:${line + 1} uses types as a value other than to call one of its members`);
			}
			ts.forEachChild(node, visit);
		};
		visit(source);
	}
	for (const [name, members] of HAND) {
		for (const member of members) if (!used.get(name).has(member)) problems.push(`${name} is listed as writing types.${member} by hand, and does not`);
	}
	if (problems.length > 0) fail(problems.join("\n"));
	return `${files.length} files; types.* only in ${[...HAND].map(([name, members]) => `${name} (${members.join(", ")})`).join(", ")}`;
}

/* The files the macro consumer is made of: tests/consumer's, less those tests/consumer-macro replaces. */
function macroSources() {
	const replaced = listFiles(macroSource).filter(file => file.endsWith(".ts"));
	const names = new Set(replaced.map(file => path.relative(macroSource, file)));
	const kept = listFiles(path.join(consumer, "src")).filter(file => file.endsWith(".ts") && !names.has(path.relative(path.join(consumer, "src"), file)));
	return [...kept, ...replaced];
}

/*
	roblox-ts writes rootDirs under their common folder, out/consumer and out/consumer-macro, so the Rojo
	project places each replacing module beside the modules it sits with. That list is the replaced files.
*/
function checkMacroProject() {
	const project = JSON.parse(fs.readFileSync(path.join(macro, "default.project.json"), "utf8"));
	const placed = Object.entries(project.tree.ReplicatedStorage.TS)
		.filter(([key]) => !key.startsWith("$"))
		.map(([key, node]) => `${key}=${node.$path}`)
		.sort();
	const wanted = listFiles(macroSource)
		.filter(file => file.endsWith(".ts"))
		.map(file => path.relative(macroSource, file).replaceAll("\\", "/"))
		.map(name => {
			if (!name.startsWith("shared/")) fail(`tests/consumer-macro/src/${name} is not in shared, the one folder its Rojo project places`);
			return `${path.basename(name, ".ts")}=out/consumer-macro/src/${name.replace(/\.ts$/, ".luau")}`;
		})
		.sort();
	if (placed.join() !== wanted.join()) fail(`tests/consumer-macro/default.project.json places ${placed.join(", ")}, and the replaced files are ${wanted.join(", ")}`);
	const { config } = ts.readConfigFile(macroConfig, ts.sys.readFile);
	const excluded = (config.exclude ?? []).map(name => name.replace("tests/consumer/src/", "")).sort();
	const replaced = wanted.map(entry => entry.split("=")[1].replace("out/consumer-macro/src/", "").replace(/\.luau$/, ".ts")).sort();
	if (excluded.join() !== replaced.join()) fail(`tsconfig.consumer-macro.json leaves out ${excluded.join(", ")}, and the replaced files are ${replaced.join(", ")}`);
}

/* rbxtsc over a game whose tsconfig names the transformer: every source compiled, in silence, and no macro left. */
function compileWithTransformer(config, game, includePath, folder, sources) {
	const cli = at("node_modules", "roblox-ts", "out", "CLI", "cli.js");
	const output = run(process.execPath, [cli, "build", "-p", config, "--type", "game", "--rojo", path.join(game, "default.project.json"), "--includePath", includePath]);
	/* roblox-ts builds without a transformer it cannot load and only warns, which would test nothing. */
	if (output !== "") fail(`rbxtsc printed\n${output}`);
	const lua = listFiles(folder).filter(file => /\.luau?$/.test(file));
	if (sources.length === 0 || lua.length !== sources.length) fail(`${sources.length} sources became ${lua.length} Luau files`);
	for (const file of lua) {
		if (fs.readFileSync(file, "utf8").includes('"macros"')) fail(`${relative(file)} imports the stub of the macros, so the transformer did not run`);
	}
	return lua;
}

function compileMacro() {
	checkMacroProject();
	const sources = macroSources();
	const lua = compileWithTransformer(macroConfig, macro, macroInclude, macroOut, sources);
	const replaced = listFiles(macroSource).filter(file => file.endsWith(".ts")).length;
	return `${sources.length} sources (${replaced} of them tests/consumer-macro's), ${lua.length} Luau files, no import of the stub`;
}

function buildMacroPlace() {
	run("rojo", ["build", path.join(macro, "default.project.json"), "--output", macroPlace]);
	return `${relative(macroPlace)}, ${fs.statSync(macroPlace).size} bytes`;
}

/* tests/consumer's expected.json: the same assertions, as many of them. */
function playMacro() {
	return run("lune", ["run", "tools/place", relative(macroPlace), relative(path.join(consumer, "expected.json")), relative(macroSignature)]);
}

function compareMacroSignature() {
	return run("lune", ["run", "tests/consumer/hand", relative(macroSignature)]);
}

// the place for M1-S1 ----------------------------------------------------------------------------

/* The modules of tests/studio-macro that no file of it may import: loading them is the build's to do (PLAN-M1 D-4, N1). */
const LEFT_TO_THE_BUILD = ["settings", "extra"];

function compileStudioMacro() {
	const sources = listFiles(path.join(studioMacro, "src")).filter(file => file.endsWith(".ts"));
	for (const name of LEFT_TO_THE_BUILD) {
		if (!sources.some(file => relative(file).endsWith(`/shared/${name}.ts`))) fail(`tests/studio-macro has no shared/${name}.ts`);
		const importer = sources.find(file => new RegExp(`from "shared/${name}"|import "shared/${name}"`).test(fs.readFileSync(file, "utf8")));
		if (importer) fail(`${relative(importer)} imports shared/${name}, which this game has to leave to the build`);
	}
	const lua = compileWithTransformer(studioMacroConfig, studioMacro, studioMacroInclude, studioMacroOut, sources);
	return `${sources.length} sources, ${lua.length} Luau files, no import of the stub; no file imports shared/${LEFT_TO_THE_BUILD.join(" or shared/")}`;
}

function buildStudioMacroPlace() {
	run("rojo", ["build", path.join(studioMacro, "default.project.json"), "--output", studioMacroPlace]);
	return `${relative(studioMacroPlace)}, ${fs.statSync(studioMacroPlace).size} bytes; open it in Studio for M1-S1`;
}

/* The loopback's verdict, and the one line that is the verdict in Studio, which the server has to have printed here too. */
function playStudioMacro(signature, ...more) {
	const output = run("lune", ["run", "tools/place", relative(studioMacroPlace), relative(path.join(studioMacro, "expected.json")), relative(signature), ...more, "--log"]);
	const verdict = output.split(/\r?\n/).filter(line => line.includes("[M1-S1] RESULT"));
	if (verdict.length !== 1 || !verdict[0].includes("[M1-S1] RESULT PASS: ")) fail(`the server has to print one line that says [M1-S1] RESULT PASS, and printed ${verdict.length === 0 ? "none" : verdict.join(" | ")}\n${output}`);
	return `${output.split(/\r?\n/).at(-1)}; ${verdict[0].slice(verdict[0].indexOf("[M1-S1]"))}`;
}

// the place for M2-S1 ----------------------------------------------------------------------------

/* Built as a game builds it: the transformer by its installed name, and the option its decorators need in the game's own tsconfig. */
function compileStudioHandlers() {
	const sources = listFiles(path.join(studioHandlers, "src")).filter(file => file.endsWith(".ts"));
	const decorated = sources.filter(file => /^\s*@(listen|handle)\(/m.test(fs.readFileSync(file, "utf8")));
	const called = sources.filter(file => /\.(listen|handle)\(/.test(fs.readFileSync(file, "utf8")));
	if (decorated.length === 0) fail("tests/studio-handlers has no method under @listen or @handle");
	if (called.length > 0) fail(`${relative(called[0])} calls listen or handle itself, and this game has to leave every one to a decorator`);
	const lua = compileWithTransformer(studioHandlersConfig, studioHandlers, studioHandlersInclude, studioHandlersOut, sources);
	return `${sources.length} sources, ${lua.length} Luau files, no import of the stub; ${decorated.length} files with decorators, and no listen or handle written by hand`;
}

function buildStudioHandlersPlace() {
	run("rojo", ["build", path.join(studioHandlers, "default.project.json"), "--output", studioHandlersPlace]);
	return `${relative(studioHandlersPlace)}, ${fs.statSync(studioHandlersPlace).size} bytes; open it in Studio for M2-S1`;
}

/* The loopback's verdict, and the one line that is the verdict in Studio, which the server has to have printed here too. */
function playStudioHandlers(signature, ...more) {
	const output = run("lune", ["run", "tools/place", relative(studioHandlersPlace), relative(path.join(studioHandlers, "expected.json")), relative(signature), ...more, "--log"]);
	const verdict = output.split(/\r?\n/).filter(line => line.includes("[M2-S1] RESULT"));
	if (verdict.length !== 1 || !verdict[0].includes("[M2-S1] RESULT PASS: ")) fail(`the server has to print one line that says [M2-S1] RESULT PASS, and printed ${verdict.length === 0 ? "none" : verdict.join(" | ")}\n${output}`);
	return `${output.split(/\r?\n/).at(-1)}; ${verdict[0].slice(verdict[0].indexOf("[M2-S1]"))}`;
}

/* In order. `needs` is what has to be there, `makes` what it writes. */
const STAGES = [
	{ name: "pack", needs: [], makes: [tarball, installed], work: pack },
	{ name: "compile", needs: [installed], makes: [out, include], work: compile },
	{ name: "declarations", needs: [out], makes: [], work: declarations },
	{ name: "place", needs: [out, include], makes: [place], work: buildPlace },
	{ name: "play", needs: [place], makes: [signature], work: play },
	{ name: "signature", needs: [signature], makes: [], work: compareSignature },
	{ name: "studio-compile", needs: [installed], makes: [studioOut, studioInclude], work: compileStudio },
	{ name: "studio-place", needs: [studioOut, studioInclude], makes: [studioPlace], work: buildStudioPlace },
	{ name: "studio-play", needs: [studioPlace], makes: [studioSignature], work: playStudio },
	{ name: "macro-pack", needs: [transformerBuilt], makes: [transformerTarball, transformerInstalled], work: packTransformer },
	{ name: "macro-hand", needs: [], makes: [], work: handWritten },
	{ name: "macro-compile", needs: [installed, transformerInstalled], makes: [macroOut, macroInclude], work: compileMacro },
	{ name: "macro-place", needs: [macroOut, macroInclude], makes: [macroPlace], work: buildMacroPlace },
	{ name: "macro-play", needs: [macroPlace], makes: [macroSignature], work: playMacro },
	{ name: "macro-signature", needs: [macroSignature], makes: [], work: compareMacroSignature },
	{ name: "studio-macro-compile", needs: [installed, transformerInstalled], makes: [studioMacroOut, studioMacroInclude], work: compileStudioMacro },
	{ name: "studio-macro-place", needs: [studioMacroOut, studioMacroInclude], makes: [studioMacroPlace], work: buildStudioMacroPlace },
	{ name: "studio-macro-play", needs: [studioMacroPlace], makes: [studioMacroSignature], work: () => playStudioMacro(studioMacroSignature) },
	{ name: "studio-macro-race", needs: [studioMacroPlace], makes: [studioMacroRaced], work: () => `${playStudioMacro(studioMacroRaced, "--race")}, in the order that loses the race` },
	{ name: "studio-handlers-compile", needs: [installed, transformerInstalled], makes: [studioHandlersOut, studioHandlersInclude], work: compileStudioHandlers },
	{ name: "studio-handlers-place", needs: [studioHandlersOut, studioHandlersInclude], makes: [studioHandlersPlace], work: buildStudioHandlersPlace },
	{ name: "studio-handlers-play", needs: [studioHandlersPlace], makes: [studioHandlersSignature], work: () => playStudioHandlers(studioHandlersSignature) },
	{ name: "studio-handlers-race", needs: [studioHandlersPlace], makes: [studioHandlersRaced], work: () => `${playStudioHandlers(studioHandlersRaced, "--race")}, in the order that loses the race` },
];

/* The stage and every later one that reads, however indirectly, what it writes. */
function readersOf(index) {
	const written = new Set(STAGES[index].makes);
	const found = [STAGES[index]];
	for (const later of STAGES.slice(index + 1)) {
		if (later.needs.some(file => written.has(file))) {
			found.push(later);
			for (const file of later.makes) written.add(file);
		}
	}
	return found;
}

function main() {
	const index = STAGES.findIndex(stage => stage.name === process.argv[2]);
	if (index === -1 || process.argv.length > 3) {
		console.error(`consumer: takes one of ${STAGES.map(stage => stage.name).join(", ")}`);
		process.exit(1);
	}
	const stage = STAGES[index];
	const clear = () => {
		for (const { makes } of readersOf(index)) {
			for (const file of makes) fs.rmSync(file, { recursive: true, force: true });
		}
	};
	try {
		clear();
		for (const file of stage.needs) {
			const maker = STAGES.find(other => other.makes.includes(file));
			const command = maker === undefined ? "check-transformer.mjs build" : `consumer.mjs ${maker.name}`;
			if (!fs.existsSync(file)) fail(`${relative(file)} is missing; run \`node tools/${command}\` first, and if it ran, it failed`);
		}
		console.log(`${stage.name}: ${stage.work()}`);
	} catch (error) {
		clear();
		console.error(`consumer ${stage.name}: ${error.message}`);
		process.exit(1);
	}
}

main();
