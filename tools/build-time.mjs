/*
	Measures what the transformer costs a build, and what the imports it adds cost a game when it starts
	(PLAN-M1 Phase 4, section 8). A record, not a check: nothing here passes or fails on a time, and
	scripts/check.ps1 does not run it.

	    node tools/build-time.mjs                       500 and 2000 channels, five builds of each
	    node tools/build-time.mjs --channels 500 --runs 3

	It needs what `node tools/consumer.mjs pack` installs and what `node tools/check-transformer.mjs build`
	builds, and says so when they are missing.

	For each size it writes a game under tests/transformer/out/perf: one module that declares per ten
	channels, a server module that listens to them and a client module that sends them (imported in
	groups of fifty: Luau holds 200 locals in a function, and an import is one), a server script, a
	client script, and a client script that imports netweave alone. The game is written twice, its
	schemas with types.* and as types for the macro, and built four ways:

	    bare    types.*, no transformer            what M0 builds
	    idle    types.*, a transformer that does   what roblox-ts itself does once any transformer is
	            nothing                            loaded: it prints every file and checks the program again
	    with    types.*, with the transformer      what the transformer costs a game that changes nothing
	    macro   types, with the transformer        and what the macros cost on top

	A time is the wall clock of the whole `rbxtsc build` process, as a developer waits for it. The
	builds of one size take turns, run after run, so that a machine that slows down slows them all; the
	median, the fastest and the slowest of each are printed.

	Then the game is played in the loopback (tools/place.luau --times), bare and with the transformer:
	how long each script ran before it first yielded, which is the time its imports took. The build
	moves the loading of every module that declares to the first script of each side, so the game with
	the transformer is played a second time with the script that imports netweave alone started first
	(--race, an order the bare game cannot be played in). The loopback is lune on this machine and not
	the engine, so these say how the cost scales and who pays it, not what a player waits.
*/
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const at = (...parts) => path.join(root, ...parts);
const relative = file => path.relative(root, file).replaceAll("\\", "/");

const perf = at("tests", "transformer", "out", "perf");
const cli = at("node_modules", "roblox-ts", "out", "CLI", "cli.js");
/* A transformer that changes nothing: what roblox-ts itself does differently once any transformer is loaded. */
const idle = path.join(perf, "idle.js");
const NEEDS = [
	[at("node_modules", "@rbxts", "netweave"), "consumer.mjs pack"],
	[at("packages", "netweave-transformer", "out"), "check-transformer.mjs build"],
];
const PER_MODULE = 10;
/* Luau holds 200 locals in a function and an import is one, so the feature modules are imported through groups. */
const PER_GROUP = 50;
const PLAYS = 3;

function fail(message) {
	console.error(`build-time: ${message}`);
	process.exit(1);
}

function option(name, fallback) {
	const index = process.argv.indexOf(name);
	return index === -1 ? fallback : process.argv[index + 1];
}

// The game ------------------------------------------------------------------------------------------

/* One payload, as types.* and as a type: nine fields, of the kinds a game's payloads are made of. */
const HAND = "t.struct({ a: t.u8, b: t.u16, c: t.u8(0, 9), d: t.optional(t.u32), e: t.boolean, f: t.enum({ x: true, y: true, z: true }), g: t.string(1, 16), h: t.array(t.u16, 0, 8), i: t.player })";
const TYPE = '{ a: nw.u8; b: nw.u16; c: nw.u8<0, 9>; d?: nw.u32; e: boolean; f: "x" | "y" | "z"; g: nw.Str<1, 16>; h: nw.List<nw.u16, 0, 8>; i: Player }';
const VALUE = '{ a: 1, b: 2, c: 3, e: true, f: "x", g: "a", h: [1], i: me }';
const numbers = Array.from({ length: PER_MODULE }, (_, index) => index);

function declaring(index, macro) {
	const head = macro
		? `import nw from "@rbxts/netweave";\nimport { schema } from "@rbxts/netweave/macros";\n\n${numbers.map(n => `interface P${n} ${TYPE}`).join("\n")}\n`
		: 'import nw, { types as t } from "@rbxts/netweave";\n';
	const channels = numbers.map(n => `\tc${n}: nw.command({ data: ${macro ? `schema<P${n}>()` : HAND}, rate: 5, authorize: ok }),`);
	return `${head}\nconst ok = nw.policy<unknown>(() => () => nw.allow());\n\nexport const ns = nw.namespace("n${index}", {\n${channels.join("\n")}\n});\n`;
}

const listening = index =>
	`import { ns } from "shared/n${index}";\n\nexport function listen(heard: { count: number }) {\n${numbers.map(n => `\tns.server.c${n}.listen((_ctx, value) => {\n\t\theard.count += value.a;\n\t});`).join("\n")}\n}\n`;

const sending = index => `import { ns } from "shared/n${index}";\n\nexport function send(me: Player) {\n${numbers.map(n => `\tns.client.c${n}.send(${VALUE});`).join("\n")}\n}\n`;

const OVER = `import nw, { types as t } from "@rbxts/netweave";

/* How the server says that every command of every client arrived. */
export const game_ = nw.namespace("game", {
	over: nw.event({ data: t.u32, audience: nw.audience.everyone }),
});
`;

const listeningGroup = modules =>
	`${modules.map(index => `import { listen as listen${index} } from "./h${index}";`).join("\n")}\n\nexport function listen(heard: { count: number }) {\n${modules.map(index => `\tlisten${index}(heard);`).join("\n")}\n}\n`;

const sendingGroup = modules => `${modules.map(index => `import { send as send${index} } from "./s${index}";`).join("\n")}\n\nexport const sends = [${modules.map(index => `send${index}`).join(", ")}];\n`;

const serverScript = (modules, channels) => `import nw from "@rbxts/netweave";
import { game_ } from "shared/game";
${modules.map(index => `import { listen as listen${index} } from "./g${index}";`).join("\n")}

const heard = { count: 0 };
${modules.map(index => `listen${index}(heard);`).join("\n")}

const deadline = os.clock() + 60;
while (heard.count < ${channels * 2} && os.clock() < deadline) task.wait();
print(heard.count === ${channels * 2} ? "CHECK ok game: every command of both clients arrived" : \`CHECK FAILED game: every command of both clients arrived: \${heard.count} of ${channels * 2}\`);
game_.server.over.broadcast(heard.count);
print(\`SIGNATURE \${nw.protocol().hash}\`);
`;

const clientScript = (modules, channels) => `import nw from "@rbxts/netweave";
import { game_ } from "shared/game";
${modules.map(index => `import { sends as sends${index} } from "./g${index}";`).join("\n")}

const me = game.GetService("Players").LocalPlayer;
let heard: number | undefined;
game_.client.over.listen(count => {
	heard = count;
});

/* A module's channels a frame, as a game sends over time and not all at once. */
for (const send of [${modules.map(index => `...sends${index}`).join(", ")}]) {
	send(me);
	task.wait();
}

const deadline = os.clock() + 60;
while (heard === undefined && os.clock() < deadline) task.wait();
print(heard === ${channels * 2} ? "CHECK ok game: the server heard everything" : \`CHECK FAILED game: the server heard everything: \${heard}\`);
print(\`SIGNATURE \${nw.protocol().hash}\`);
`;

/* The script the transformer is for: it loads netweave and no module that declares, and its name puts it first. */
const ALONE = 'import nw from "@rbxts/netweave";\n\nnw.observe(() => {});\n';

function writeGame(folder, channels, macro) {
	const modules = Array.from({ length: channels / PER_MODULE }, (_, index) => index);
	const groups = Array.from({ length: Math.ceil(modules.length / PER_GROUP) }, (_, index) => index);
	const files = new Map([
		["shared/game.ts", OVER],
		["server/main.server.ts", serverScript(groups, channels)],
		["client/main.client.ts", clientScript(groups, channels)],
		["client/a.client.ts", ALONE],
	]);
	for (const group of groups) {
		const members = modules.slice(group * PER_GROUP, (group + 1) * PER_GROUP);
		files.set(`server/g${group}.ts`, listeningGroup(members));
		files.set(`client/g${group}.ts`, sendingGroup(members));
	}
	for (const index of modules) {
		files.set(`shared/n${index}.ts`, declaring(index, macro));
		files.set(`server/h${index}.ts`, listening(index));
		files.set(`client/s${index}.ts`, sending(index));
	}
	for (const [name, text] of files) {
		const file = path.join(folder, "src", name);
		fs.mkdirSync(path.dirname(file), { recursive: true });
		fs.writeFileSync(file, text);
	}
	return { sources: files.size, declaring: modules.length + 1 };
}

// Builds --------------------------------------------------------------------------------------------

/* What tools/check-transformer.mjs gives its builds: the consumer's options, and a Rojo project of the build's own. */
function prepare(name, plugin) {
	const folder = path.join(perf, name);
	const project = path.join(folder, "default.project.json");
	const packages = path.relative(folder, at("node_modules", "@rbxts")).replaceAll("\\", "/");
	fs.writeFileSync(
		project,
		JSON.stringify({
			name,
			globIgnorePaths: ["**/package.json", "**/tsconfig.json"],
			tree: {
				$className: "DataModel",
				ServerScriptService: { TS: { $path: "game/server" } },
				ReplicatedStorage: { rbxts_include: { $path: "include", node_modules: { $className: "Folder", "@rbxts": { $path: packages } } }, TS: { $path: "game/shared" } },
				StarterPlayer: { StarterPlayerScripts: { TS: { $path: "game/client" } } },
			},
		}),
	);
	const { config } = ts.readConfigFile(at("tsconfig.consumer.json"), ts.sys.readFile);
	const source = relative(path.join(folder, "src"));
	Object.assign(config.compilerOptions, { rootDir: source, outDir: relative(path.join(folder, "game")), baseUrl: source, declaration: false });
	config.compilerOptions.plugins = plugin === "ours" ? [{ transform: "./packages/netweave-transformer", rojo: relative(project) }] : [];
	config.include = [source];
	const tsconfig = at(`tsconfig.transformer.perf-${name}.json`);
	fs.writeFileSync(tsconfig, JSON.stringify(config));
	return { name, folder, project, tsconfig };
}

function build(one) {
	const started = performance.now();
	const done = spawnSync(process.execPath, [cli, "build", "-p", one.tsconfig, "--type", "game", "--rojo", one.project, "--includePath", path.join(one.folder, "include")], { cwd: root, encoding: "utf8" });
	const seconds = (performance.now() - started) / 1000;
	const output = `${done.stdout}${done.stderr}`.trim();
	if (done.status !== 0 || output !== "") fail(`rbxtsc exited with ${done.status} on ${one.name} and printed\n${output.slice(0, 2000)}`);
	return seconds;
}

const median = times => [...times].sort((a, b) => a - b)[Math.floor(times.length / 2)];
const spread = times => `${median(times).toFixed(2)} (${Math.min(...times).toFixed(2)} to ${Math.max(...times).toFixed(2)})`;

// The game, played --------------------------------------------------------------------------------

function play(one, ...more) {
	const place = path.join(one.folder, "game.rbxl");
	const made = spawnSync("rojo", ["build", one.project, "--output", place], { cwd: root, encoding: "utf8" });
	if (made.status !== 0) fail(`rojo exited with ${made.status} on ${one.name}\n${made.stdout}${made.stderr}`);
	const expected = path.join(one.folder, "expected.json");
	fs.writeFileSync(expected, JSON.stringify({ server: 1, Alice: 1, Bob: 1 }));
	const times = new Map();
	for (let run = 0; run < PLAYS; run++) {
		const done = spawnSync("lune", ["run", "tools/place", relative(place), relative(expected), relative(path.join(one.folder, "signature.txt")), "--times", ...more], { cwd: root, encoding: "utf8" });
		if (done.status !== 0) fail(`${one.name} did not play through\n${`${done.stdout}${done.stderr}`.slice(-3000)}`);
		for (const [, side, script, ms] of done.stdout.matchAll(/^(\w+): \S+\.(\w+) ran ([\d.]+) ms before it first yielded$/gm)) {
			const key = `${side === "server" ? "server" : "client"} ${script}`;
			/* Alice and Bob are the same client twice. */
			if (side === "Bob") continue;
			times.set(key, [...(times.get(key) ?? []), Number(ms)]);
		}
	}
	return new Map([...times].map(([key, values]) => [key, median(values)]));
}

// ---------------------------------------------------------------------------------------------------

for (const [file, maker] of NEEDS) {
	if (!fs.existsSync(file)) fail(`${relative(file)} is missing; run \`node tools/${maker}\` first`);
}
const sizes = option("--channels", "500,2000").split(",").map(Number);
const runs = Number(option("--runs", "5"));
if (sizes.some(size => !(size >= PER_MODULE) || size % PER_MODULE !== 0) || !(runs >= 1)) fail("--channels takes multiples of ten, and --runs a count");

fs.rmSync(perf, { recursive: true, force: true });
fs.mkdirSync(perf, { recursive: true });
fs.writeFileSync(idle, "module.exports = () => () => file => file;\n");
const built = [];
const played = [];
try {
	for (const channels of sizes) {
		const games = { hand: writeGame(path.join(perf, `${channels}-bare`), channels, false) };
		writeGame(path.join(perf, `${channels}-with`), channels, false);
		writeGame(path.join(perf, `${channels}-macro`), channels, true);
		/* The idle build is of the bare game's sources: one game, with a tsconfig more. */
		const kinds = [prepare(`${channels}-bare`, "none"), prepare(`${channels}-with`, "ours"), prepare(`${channels}-macro`, "ours")];
		const idling = { ...kinds[0], tsconfig: at(`tsconfig.transformer.perf-${channels}-idle.json`) };
		const config = JSON.parse(fs.readFileSync(kinds[0].tsconfig, "utf8"));
		config.compilerOptions.plugins = [{ transform: `./${relative(idle)}` }];
		fs.writeFileSync(idling.tsconfig, JSON.stringify(config));
		kinds.splice(1, 0, idling);
		const times = kinds.map(() => []);
		for (let run = 0; run < runs; run++) kinds.forEach((one, index) => times[index].push(build(one)));
		built.push({ channels, ...games.hand, times });
		/* Last, because the idle build wrote over the bare game's Luau, with the same Luau. */
		played.push({ channels, bare: play(kinds[0]), with: play(kinds[2]), first: play(kinds[2], "--race") });
	}
} finally {
	for (const left of fs.readdirSync(root).filter(name => name.startsWith("tsconfig.transformer.perf-"))) fs.rmSync(at(left));
}

console.log(`${os.cpus()[0].model.trim()}, ${os.availableParallelism()} threads, Node ${process.version}; ${runs} builds of each, in turns; seconds as median (fastest to slowest)\n`);
console.log("| channels | modules that declare | sources | bare | a transformer that does nothing | with the transformer | macros, with the transformer |");
console.log("|---|---|---|---|---|---|---|");
for (const one of built) {
	const [bare, idling, withIt, macro] = one.times;
	const over = times => `${spread(times)}, +${(((median(times) - median(bare)) / median(bare)) * 100).toFixed(0)}%`;
	console.log(`| ${one.channels} | ${one.declaring} | ${one.sources} | ${spread(bare)} | ${over(idling)} | ${over(withIt)} | ${over(macro)} |`);
}
console.log(`\nlune loopback, ${PLAYS} plays of each, median milliseconds a script ran before it first yielded\n`);
console.log("| channels | script | bare | with the transformer | with it, and the script that imports netweave alone first |");
console.log("|---|---|---|---|---|");
for (const one of played) {
	for (const key of one.bare.keys()) console.log(`| ${one.channels} | ${key} | ${one.bare.get(key).toFixed(1)} | ${one.with.get(key).toFixed(1)} | ${one.first.get(key).toFixed(1)} |`);
}
