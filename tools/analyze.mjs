/*
	Runs luau-lsp over the Luau that is ours, under one of the two type solvers (PLAN-M0 D-12).

	    node tools/analyze.mjs old    tools/place.luau, tools/edit.luau, packages/netweave/macros.luau
	    node tools/analyze.mjs new    the same, and what requires the vendored runtime

	The vendored runtime needs the new solver, and analysing a file that requires it analyses it too, so
	those files have one solver only. That is also what analyses the files packages/netweave/patches
	changes: a diagnostic in one is reported like one in ours. Roblox's types come from globalTypes.d.luau, which is not in this
	repository: NETWEAVE_GLOBAL_TYPES says where it is, and without it it is looked for at
	~/workspace-roblox/.luau/globalTypes.d.luau. lune's come from the alias in .luaurc.
*/
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_GLOBAL_TYPES = path.join(os.homedir(), "workspace-roblox", ".luau", "globalTypes.d.luau");
const globalTypes = process.env.NETWEAVE_GLOBAL_TYPES || DEFAULT_GLOBAL_TYPES;
const STANDALONE = ["tools/place.luau", "tools/edit.luau", "packages/netweave/macros.luau"];
const SOLVERS = {
	old: { flag: "false", files: STANDALONE },
	new: { flag: "true", files: [...STANDALONE, "tools/keys.luau", "tests/consumer/hand.luau"] },
};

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

const args = ["analyze", `--flag:LuauSolverV2=${solver.flag}`, `--definitions=${globalTypes}`, ...solver.files];
const done = spawnSync("luau-lsp", args, { cwd: root, encoding: "utf8" });
if (done.error) fail(`luau-lsp did not start: ${done.error.message}`);
const reported = `${done.stdout}${done.stderr}`
	.split(/\r?\n/)
	.filter(line => line !== "" && !line.startsWith("[INFO]"));
if (done.status !== 0 || reported.length > 0) {
	if (reported.some(line => line.includes("@lune/"))) reported.push("lune's types come from `lune setup`; .luaurc says where");
	fail(`luau-lsp exited with ${done.status}\n${reported.join("\n")}`);
}
console.log(`analyze: ${solver.files.length} files, LuauSolverV2=${solver.flag}, 0 diagnostics`);
