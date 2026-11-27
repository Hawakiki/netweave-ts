/*
	Builds and plays the consumer game in tests/consumer against the packed package (PLAN-M0 D-11).

	    node tools/consumer.mjs pack          the tarball, its file list, and its installation
	    node tools/consumer.mjs compile       rbxtsc, with declaration files
	    node tools/consumer.mjs declarations  the declaration files rbxtsc wrote, type-checked again
	    node tools/consumer.mjs place         rojo
	    node tools/consumer.mjs play          the place, server and clients joined (tools/place.luau)
	    node tools/consumer.mjs signature     the protocol signature against tests/consumer/hand.luau
	    node tools/consumer.mjs studio-compile, studio-place, studio-play
	                                          the same for tests/studio, the place for the Studio checks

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

function pack() {
	const manifest = JSON.parse(fs.readFileSync(path.join(package_, "package.json"), "utf8"));
	if (manifest.private !== true) fail('packages/netweave/package.json has to say "private": true, so that npm publish refuses (PLAN-M0 D-13)');
	if (manifest.dependencies || manifest.peerDependencies || manifest.scripts) {
		fail("packages/netweave/package.json declares dependencies or scripts; the package is Luau and one .d.ts, and needs neither");
	}

	const staging = fs.mkdtempSync(at("node_modules", ".pack-"));
	try {
		/* One string, because npm is a .cmd on Windows and needs the shell, and Node deprecates args with one. */
		const command = `npm pack --silent --offline --ignore-scripts --pack-destination "${staging}"`;
		run(command, [], { cwd: package_, shell: true, env: { ...process.env, npm_config_update_notifier: "false" } });
		const [made, ...more] = fs.readdirSync(staging);
		if (!made || more.length > 0) fail(`npm pack wrote ${1 + more.length} files where one tarball was expected`);
		fs.renameSync(path.join(staging, made), tarball);
	} finally {
		fs.rmSync(staging, { recursive: true, force: true });
	}

	/* `src` is pinned by tools/vendor.mjs, so what is on disk is what has to be in the tarball. */
	const sources = listFiles(path.join(package_, "src")).map(file => path.relative(package_, file).replaceAll("\\", "/"));
	if (sources.length === 0) fail("packages/netweave/src holds no files; import a copy with tools/vendor.mjs");
	/* The macros are ours and not the copy's: their stub, and what the transformer replaces (PLAN-M1 D-3). */
	const wanted = new Set([...sources, "index.d.ts", "macros.luau", "macros.d.ts", "LICENSE", "package.json"]);
	const files = readTarball(tarball);
	const wrong = [
		...[...files.keys()].filter(name => !wanted.has(name)).map(name => `${name} is in the tarball and should not be`),
		...[...wanted].filter(name => !files.has(name)).map(name => `${name} is missing from the tarball`),
	];
	for (const [name, body] of files) {
		if (wanted.has(name) && !body.equals(fs.readFileSync(path.join(package_, name)))) wrong.push(`${name} is not the file on disk`);
	}
	if (wrong.length > 0) {
		fail(`the tarball is not src, index.d.ts, macros.luau, macros.d.ts, LICENSE and package.json\n  ${wrong.sort().join("\n  ")}`);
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
			if (!fs.existsSync(file)) fail(`${relative(file)} is missing; run \`node tools/consumer.mjs ${maker.name}\` first, and if it ran, it failed`);
		}
		console.log(`${stage.name}: ${stage.work()}`);
	} catch (error) {
		clear();
		console.error(`consumer ${stage.name}: ${error.message}`);
		process.exit(1);
	}
}

main();
