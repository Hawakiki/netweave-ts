/*
	Runs luau-lsp over the Luau that is ours, under one of the two type solvers (PLAN-M0 D-12).

	    node tools/analyze.mjs old    tools/place.luau, tools/edit.luau, packages/netweave/macros.luau,
	                                  tests/transformer/edge/shared/check.luau
	    node tools/analyze.mjs new    the same, and what requires the vendored runtime

	The vendored runtime needs the new solver, and analysing a file that requires it analyses it too, so
	those files have one solver only. That is also what analyses the files packages/netweave/patches
	changes: a diagnostic in one is reported like one in ours. Roblox's types come from globalTypes.d.luau, which is not in this
	repository: NETWEAVE_GLOBAL_TYPES says where it is, and without it it is looked for at
	~/workspace-roblox/.luau/globalTypes.d.luau. lune's come from the alias in .luaurc.

	The game of tests/transformer/edge requires by instance path, `require(ReplicatedStorage.Edge.net)`,
	which luau-lsp follows through a Rojo sourcemap. `new` makes one in a folder of its own under the
	system's temporary folder and removes it: the tree `limits-play` of tools/check-transformer.mjs places
	the game in, with the vendored runtime as `ReplicatedStorage.netweave`. Three of the game's four files
	require the runtime and so are analysed under the new solver only. The fourth requires nothing and is
	analysed under both. A .luau file of that folder that is in neither list fails the step.
*/
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_GLOBAL_TYPES = path.join(os.homedir(), "workspace-roblox", ".luau", "globalTypes.d.luau");
const globalTypes = process.env.NETWEAVE_GLOBAL_TYPES || DEFAULT_GLOBAL_TYPES;
const EDGE = "tests/transformer/edge";
const STANDALONE = ["tools/place.luau", "tools/edit.luau", "packages/netweave/macros.luau", `${EDGE}/shared/check.luau`];
/* The files of the game that require the runtime, each by the place the sourcemap gives it. */
const EDGE_GAME = [`${EDGE}/shared/net.luau`, `${EDGE}/server/main.server.luau`, `${EDGE}/client/main.client.luau`];
const SOLVERS = {
	old: { flag: "false", files: STANDALONE, sourcemap: false },
	new: { flag: "true", files: [...STANDALONE, "tools/keys.luau", "tests/consumer/hand.luau", ...EDGE_GAME], sourcemap: true },
};
/* What luau-lsp says of the editor it is not running in when it is given a sourcemap. It is no diagnostic. */
const NOT_A_DIAGNOSTIC = "[WARN] client does not allow didChangeWatchedFiles registration";

function fail(message) {
	console.error(`analyze: ${message}`);
	process.exit(1);
}

const solver = SOLVERS[process.argv[2]];
if (!solver || process.argv.length > 3) fail(`takes one of ${Object.keys(SOLVERS).join(", ")}`);

if (!fs.existsSync(globalTypes)) {
	const said = process.env.NETWEAVE_GLOBAL_TYPES ? "NETWEAVE_GLOBAL_TYPES says" : "NETWEAVE_GLOBAL_TYPES is not set, and the default is";
	fail(
		`Roblox's global types are not at ${globalTypes} (${said} that). Download globalTypes.d.luau from the luau-lsp ` +
			`repository (scripts/globalTypes.d.luau) and set NETWEAVE_GLOBAL_TYPES to where you put it, or put it at ${DEFAULT_GLOBAL_TYPES}.`,
	);
}
for (const file of solver.files) {
	if (!fs.existsSync(path.join(root, file))) fail(`${file} does not exist, so it was not analysed`);
}
/* Read from the folder, because a hand-kept list drifts: a file added to the game is one this has to be told of. */
const inGame = fs
	.readdirSync(path.join(root, EDGE), { recursive: true, withFileTypes: true })
	.filter(entry => entry.isFile() && entry.name.endsWith(".luau"))
	.map(entry => path.relative(root, path.join(entry.parentPath, entry.name)).replaceAll("\\", "/"));
for (const file of inGame) {
	if (!SOLVERS.new.files.includes(file)) fail(`${file} is in neither list of tools/analyze.mjs, so it was not analysed; add it to EDGE_GAME, or to STANDALONE when it requires nothing`);
}

/*
	The sourcemap of the game of tests/transformer/edge, written into `folder`, and its path.

	The tree is the one `limits-play` builds (tools/check-transformer.mjs, playLimits), with the vendored
	runtime where that step puts the installed package, and with `bound`, the module that step writes for
	each game, in the shape it writes it. Rojo gives each path from the project's folder and luau-lsp
	reads them from where it runs, so they are written out whole here.
*/
function sourcemapOf(folder) {
	const to = target => path.join(root, target).replaceAll("\\", "/");
	fs.writeFileSync(path.join(folder, "bound.luau"), "return { length = 0, sends = true }\n");
	const project = {
		name: "edge",
		tree: {
			$className: "DataModel",
			ServerScriptService: { Edge: { $path: to(`${EDGE}/server`) } },
			ReplicatedStorage: {
				netweave: { $path: to("packages/netweave/src") },
				Edge: { $path: to(`${EDGE}/shared`), bound: { $path: "bound.luau" } },
			},
			StarterPlayer: { StarterPlayerScripts: { Edge: { $path: to(`${EDGE}/client`) } } },
		},
	};
	const projectFile = path.join(folder, "default.project.json");
	const file = path.join(folder, "sourcemap.json");
	fs.writeFileSync(projectFile, JSON.stringify(project, null, "\t"));
	const made = spawnSync("rojo", ["sourcemap", projectFile, "--include-non-scripts", "-o", file], { cwd: root, encoding: "utf8" });
	if (made.error) fail(`rojo did not start: ${made.error.message}`);
	if (made.status !== 0 || !fs.existsSync(file)) fail(`rojo sourcemap exited with ${made.status}\n${made.stdout}${made.stderr}`);
	const whole = node => {
		if (node.filePaths) node.filePaths = node.filePaths.map(one => path.resolve(folder, one).replaceAll("\\", "/"));
		for (const child of node.children ?? []) whole(child);
	};
	const map = JSON.parse(fs.readFileSync(file, "utf8"));
	whole(map);
	fs.writeFileSync(file, JSON.stringify(map));
	return file;
}

const scratch = solver.sourcemap ? fs.mkdtempSync(path.join(os.tmpdir(), "netweave-analyze-")) : undefined;
let done;
try {
	const sourcemap = scratch === undefined ? [] : [`--sourcemap=${sourcemapOf(scratch)}`];
	const args = ["analyze", `--flag:LuauSolverV2=${solver.flag}`, `--definitions=${globalTypes}`, ...sourcemap, ...solver.files];
	done = spawnSync("luau-lsp", args, { cwd: root, encoding: "utf8" });
} finally {
	if (scratch !== undefined) fs.rmSync(scratch, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
if (done.error) fail(`luau-lsp did not start: ${done.error.message}`);
const reported = `${done.stdout}${done.stderr}`
	.split(/\r?\n/)
	.filter(line => line !== "" && !line.startsWith("[INFO]") && !line.startsWith(NOT_A_DIAGNOSTIC));
if (done.status !== 0 || reported.length > 0) {
	if (reported.some(line => line.includes("@lune/"))) reported.push("lune's types come from `lune setup`; .luaurc says where");
	fail(`luau-lsp exited with ${done.status}\n${reported.join("\n")}`);
}
console.log(`analyze: ${solver.files.length} files, LuauSolverV2=${solver.flag}, 0 diagnostics`);
