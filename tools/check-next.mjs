/*
	What breaks under the roblox-ts of a dist-tag other than the one package.json pins (`next` by default).
	For information only: it is not part of scripts/check.ps1 or the pre-commit hook, it needs the network,
	and it exits 0 whatever it finds.

	    node tools/check-next.mjs                 roblox-ts@next, in os.tmpdir()/netweave-rbxts-next
	    node tools/check-next.mjs --cache <dir>   another cache folder
	    node tools/check-next.mjs --tag <tag>     another dist-tag of roblox-ts
	    node tools/check-next.mjs --jobs 4        at most four stages at a time (default: one per processor)
	    node tools/check-next.mjs --proxy off     the copy's proxyFor (src/proxy.ts) also returns undefined, so
	                                              builds compile roblox-ts's own proxy program: for what is behind
	                                              a break of the proxy

	The pair it installs with that roblox-ts:

	  - typescript: the exact version the roblox-ts manifest depends on (it pins one, `=5.9.3` for next).
	  - @rbxts/compiler-types: the dist-tag `compiler-<major.minor.patch>` of that roblox-ts, which is how
	    compiler-types names the release made for each compiler; `latest` when there is no such tag.
	  - @rbxts/types: what package.json pins. It follows Roblox's API, not the compiler.

	Nothing of the repository changes. Its files (tracked, and untracked that git does not ignore) are copied
	to <cache>/repo, the pair above is installed there, and the stages run in that copy, where every tool finds
	TypeScript and roblox-ts in the copy's node_modules as it would in the repository's.

	The transformer refuses any other TypeScript or roblox-ts (PLAN-M1 D-8), so first the copy as it is builds
	the `plain` fixture (transformer-load), which has to stop with that refusal. Then versionProblem in the
	copy's src/index.ts also takes the installed pair, besides its own, and every stage of scripts/check.ps1
	that runs check-types.mjs, mutate-types.mjs, check-docs.mjs types, check-transformer.mjs or consumer.mjs
	runs with the needs that file declares. The published transformer has no switch for this, on purpose: a
	switch would be a way past D-8 for everyone.

	The table gives each stage's result and the first line of what it printed when it failed, with the first
	line below it that names an error, when that is another; the whole output of every stage is in <cache>/logs.
*/
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/* The tools whose stages this runs, by what scripts/check.ps1 runs them with. */
const SELECTED = [/^tools\/check-types\.mjs$/, /^tools\/mutate-types\.mjs$/, /^tools\/check-transformer\.mjs /, /^tools\/consumer\.mjs /, /^tools\/check-docs\.mjs types$/];

/* The one line of versionProblem the copy changes. If it is not there once, index.ts moved on: say so. */
const GUARD = "\tif (typescript === TYPESCRIPT && robloxTs.version === ROBLOX_TS) return undefined;";
/* The first line of proxyFor's body, for --proxy off. */
const PROXY = "\ttry {\n\t\tif (caller === undefined) return undefined;\n\t\tconst folder = path.dirname(pathOf(caller));";

/* A line that says what went wrong, rather than which build it was. */
const ERROR = /\b(?:error TS|[A-Z]\w*Error\b)|\bexpected\b|\bwhere it has to\b/;

function fail(message) {
	throw new Error(message);
}

function argumentsOf(argv) {
	const options = { cache: path.join(os.tmpdir(), "netweave-rbxts-next"), tag: "next", jobs: os.availableParallelism(), proxy: true };
	for (let index = 0; index < argv.length; index += 2) {
		const [name, value] = [argv[index], argv[index + 1]];
		if (value === undefined) fail(`${name} needs a value`);
		if (name === "--cache") options.cache = path.resolve(value);
		else if (name === "--tag") options.tag = value;
		else if (name === "--jobs" && Number.isInteger(Number(value)) && Number(value) > 0) options.jobs = Number(value);
		else if (name === "--proxy" && (value === "on" || value === "off")) options.proxy = value === "on";
		else fail(`takes --cache <dir>, --tag <dist-tag>, --jobs <n> and --proxy on|off, not ${name} ${value}`);
	}
	const inside = path.relative(root, options.cache);
	if (!inside.startsWith("..") && !path.isAbsolute(inside)) fail(`the cache folder ${options.cache} is inside the repository, whose files it must not touch`);
	/* Its repo/ and logs/ are emptied every run, so a drive's root would lose folders of those names. */
	if (path.parse(options.cache).root === options.cache) fail(`the cache folder ${options.cache} is the root of a drive; give a folder of its own`);
	return options;
}

/* npm is npm.cmd on Windows, which only a shell starts. Every argument here is a plain word. */
function npm(args, cwd) {
	const done = spawnSync(["npm", ...args].join(" "), { cwd, encoding: "utf8", shell: true });
	if (done.error) fail(`npm did not start: ${done.error.message}`);
	if (done.status !== 0) fail(`npm ${args.join(" ")} exited with ${done.status}\n${done.stdout}${done.stderr}`);
	return done.stdout;
}

const viewed = args => JSON.parse(npm(["view", ...args, "--json"], root));

/* The roblox-ts of `tag`, and the TypeScript and compiler types that go with it. */
function pairOf(tag) {
	const manifest = viewed([`roblox-ts@${tag}`, "version", "dependencies"]);
	const pinned = manifest.dependencies?.typescript;
	if (typeof pinned !== "string" || !/^=?\d+\.\d+\.\d+$/.test(pinned)) fail(`roblox-ts@${tag} depends on typescript ${pinned}, which is not one version`);
	const core = /^(\d+\.\d+\.\d+)/.exec(manifest.version)[1];
	const tags = viewed(["@rbxts/compiler-types", "dist-tags"]);
	const compilerTag = tags[`compiler-${core}`] === undefined ? "latest" : `compiler-${core}`;
	const own = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).devDependencies;
	return {
		"roblox-ts": manifest.version,
		typescript: pinned.replace(/^=/, ""),
		"@rbxts/compiler-types": tags[compilerTag],
		"@rbxts/types": own["@rbxts/types"],
		why: {
			typescript: `roblox-ts@${manifest.version} depends on typescript ${pinned}`,
			"@rbxts/compiler-types": `dist-tag ${compilerTag} of @rbxts/compiler-types`,
			"@rbxts/types": "what package.json pins",
		},
	};
}

/* The repository's files in <cache>/repo, over what an older run left there but its node_modules. */
function copyRepository(cache) {
	const copy = path.join(cache, "repo");
	fs.mkdirSync(copy, { recursive: true });
	for (const entry of fs.readdirSync(copy)) {
		if (entry !== "node_modules") fs.rmSync(path.join(copy, entry), { recursive: true, force: true });
	}
	const listed = spawnSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], { cwd: root, encoding: "utf8" });
	if (listed.status !== 0) fail(`git ls-files exited with ${listed.status}: ${listed.stderr}`);
	const files = listed.stdout.split("\0").filter(file => file !== "" && fs.existsSync(path.join(root, file)));
	for (const file of files) {
		fs.mkdirSync(path.dirname(path.join(copy, file)), { recursive: true });
		fs.copyFileSync(path.join(root, file), path.join(copy, file));
	}
	return { copy, count: files.length };
}

/* The pair in the copy's package.json, installed when it is not what the copy's node_modules already holds. */
function install(copy, pair) {
	const manifestFile = path.join(copy, "package.json");
	const manifest = JSON.parse(fs.readFileSync(manifestFile, "utf8"));
	manifest.devDependencies = { ...manifest.devDependencies };
	for (const name of ["roblox-ts", "typescript", "@rbxts/compiler-types", "@rbxts/types"]) manifest.devDependencies[name] = pair[name];
	fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, "\t") + "\n");
	/* The lock is the repository's, for roblox-ts 3.0.0. */
	fs.rmSync(path.join(copy, "package-lock.json"), { force: true });

	const stamp = path.join(copy, "node_modules", ".check-next.json");
	const wanted = JSON.stringify(manifest.devDependencies);
	if (fs.existsSync(stamp) && fs.readFileSync(stamp, "utf8") === wanted) return "already installed";
	const clock = Date.now();
	npm(["install", "--no-audit", "--no-fund"], copy);
	fs.writeFileSync(stamp, wanted);
	return `installed in ${((Date.now() - clock) / 1000).toFixed(1)}s`;
}

/* The steps of scripts/check.ps1 that run the selected tools, with the steps they need, in its order. */
function stepsOf() {
	const text = fs.readFileSync(path.join(root, "scripts", "check.ps1"), "utf8");
	const quoted = part => [...part.matchAll(/"([^"]*)"/g)].map(match => match[1]);
	const all = [];
	for (const line of text.split(/\r?\n/)) {
		const match = /^\s*Add-Step\s+"([^"]+)"\s+@\(([^)]*)\)(.*)$/.exec(line);
		if (match) all.push({ name: match[1], command: quoted(match[2]), needs: quoted(match[3]) });
	}
	const wanted = new Set(all.filter(step => step.command[0] === "node" && SELECTED.some(pattern => pattern.test(step.command.slice(1).join(" ")))).map(step => step.name));
	if (wanted.size === 0) fail("scripts/check.ps1 declares no step this runs; has the shape of its Add-Step lines changed?");
	/* Backwards, because a step only needs an earlier one, as check.ps1 -Only does. */
	for (const step of [...all].reverse()) if (wanted.has(step.name)) for (const need of step.needs) wanted.add(need);
	return all.filter(step => wanted.has(step.name));
}

const clean = text => text.replace(/\x1b\[[0-9;]*m/g, "").replace(/\r/g, "");

function runStep(copy, step) {
	return new Promise(resolve => {
		const clock = Date.now();
		const [exe, ...rest] = step.command;
		const child = spawn(exe === "node" ? process.execPath : exe, rest, { cwd: copy });
		let output = "";
		child.stdout.on("data", chunk => (output += chunk));
		child.stderr.on("data", chunk => (output += chunk));
		child.on("error", error => resolve({ code: -1, output: `${output}${error.message}`, seconds: (Date.now() - clock) / 1000 }));
		child.on("close", code => resolve({ code: code ?? -1, output: clean(output), seconds: (Date.now() - clock) / 1000 }));
	});
}

/* Every step, at most `jobs` at a time, each once what it needs is over; one whose need failed does not run. */
async function runSteps(copy, steps, jobs, logs) {
	const results = new Map();
	const running = new Map();
	while (results.size < steps.length) {
		for (const step of steps) {
			if (results.has(step.name) || running.has(step.name)) continue;
			if (step.needs.some(need => !results.has(need))) continue;
			const blocked = step.needs.filter(need => results.get(need).code !== 0);
			if (blocked.length > 0) {
				results.set(step.name, { code: null, output: `not run, because ${blocked.join(" and ")} failed`, seconds: 0 });
			} else if (running.size < jobs) {
				running.set(
					step.name,
					runStep(copy, step).then(result => {
						running.delete(step.name);
						results.set(step.name, result);
						fs.writeFileSync(path.join(logs, `${step.name}.log`), `${step.command.join(" ")}\nexit ${result.code}\n\n${result.output}`);
					}),
				);
			}
		}
		if (running.size > 0) await Promise.race(running.values());
	}
	return results;
}

const linesOf = output =>
	output
		.split("\n")
		.map(line => line.trim())
		.filter(line => line !== "");

const cut = (text, width) => (text.length > width ? `${text.slice(0, width - 1)}…` : text);

function table(steps, results) {
	const width = Math.max(...steps.map(step => step.name.length));
	const lines = [];
	for (const step of steps) {
		const result = results.get(step.name);
		const label = result.code === 0 ? "OK  " : result.code === null ? "SKIP" : "FAIL";
		const [first = "", ...rest] = result.code === 0 ? [] : linesOf(result.output);
		lines.push(`${label}  ${step.name.padEnd(width)}  ${result.seconds.toFixed(1).padStart(6)}s  ${cut(first, 200)}`.trimEnd());
		const error = ERROR.test(first) ? undefined : rest.find(line => ERROR.test(line));
		if (error !== undefined) lines.push(`${" ".repeat(width + 18)}${cut(error, 200)}`);
	}
	return lines.join("\n");
}

async function main() {
	const clock = Date.now();
	const options = argumentsOf(process.argv.slice(2));
	const pair = pairOf(options.tag);
	console.log(`roblox-ts@${options.tag} = ${pair["roblox-ts"]}`);
	for (const name of ["typescript", "@rbxts/compiler-types", "@rbxts/types"]) console.log(`  ${name} ${pair[name]}  (${pair.why[name]})`);
	console.log(`cache: ${options.cache}`);

	const { copy, count } = copyRepository(options.cache);
	console.log(`copy: ${count} files in ${copy}`);
	console.log(`install: ${install(copy, pair)}`);
	const logs = path.join(options.cache, "logs");
	fs.rmSync(logs, { recursive: true, force: true });
	fs.mkdirSync(logs, { recursive: true });
	const steps = stepsOf();

	/* D-8 on the transformer as it ships: the plain fixture's build has to stop with the refusal. */
	const d8 = steps.filter(step => ["transformer-build", "pack", "transformer-load"].includes(step.name));
	const d8Logs = path.join(logs, "d8");
	fs.mkdirSync(d8Logs);
	const refused = await runSteps(copy, d8, options.jobs, d8Logs);
	const load = refused.get("transformer-load");
	const said = load.output.split("\n").find(line => line.includes("needs TypeScript"));
	console.log("");
	console.log("D-8, the transformer as published:");
	if (load.code !== 0 && said !== undefined) console.log(`  transformer-load stopped (exit ${load.code}):\n  ${said.trim()}`);
	else console.log(`  transformer-load did not stop with D-8 (exit ${load.code}):\n${table(d8, refused).replace(/^/gm, "  ")}`);

	/* The copy's guard takes the installed pair as well as its own. */
	const index = path.join(copy, "packages", "netweave-transformer", "src", "index.ts");
	const source = fs.readFileSync(index, "utf8");
	if (source.split(GUARD).length !== 2) fail(`${index} does not have the line of versionProblem this changes once:\n${GUARD}`);
	const typescripts = `typescript === TYPESCRIPT || typescript === ${JSON.stringify(pair.typescript)}`;
	const robloxTses = `robloxTs.version === ROBLOX_TS || robloxTs.version === ${JSON.stringify(pair["roblox-ts"])}`;
	fs.writeFileSync(index, source.replace(GUARD, `\t/* check-next.mjs */ if ((${typescripts}) && (${robloxTses})) return undefined;`));
	if (!options.proxy) {
		const proxy = path.join(copy, "packages", "netweave-transformer", "src", "proxy.ts");
		const text = fs.readFileSync(proxy, "utf8").replace(/\r\n/g, "\n");
		if (text.split(PROXY).length !== 2) fail(`${proxy} does not begin proxyFor as --proxy off expects:\n${PROXY}`);
		fs.writeFileSync(proxy, text.replace(PROXY, `\ttry {\n\t\t/* check-next.mjs --proxy off */ if (caller !== "") return undefined;\n${PROXY.slice("\ttry {\n".length)}`));
	}

	console.log("");
	const proxy = options.proxy ? "" : ", and proxyFor returning undefined (--proxy off)";
	console.log(`${steps.length} stages, versionProblem taking TypeScript ${pair.typescript} and roblox-ts ${pair["roblox-ts"]} as well${proxy}:`);
	const results = await runSteps(copy, steps, options.jobs, logs);
	console.log(table(steps, results));
	const counts = { OK: 0, FAIL: 0, SKIP: 0 };
	for (const result of results.values()) counts[result.code === 0 ? "OK" : result.code === null ? "SKIP" : "FAIL"] += 1;
	console.log("");
	console.log(`${counts.OK} passed, ${counts.FAIL} failed, ${counts.SKIP} not run, in ${((Date.now() - clock) / 1000).toFixed(1)}s; every output in ${logs}`);
}

/* For information only: whatever happens, the exit code is 0. */
main()
	.catch(error => console.error(`check-next could not finish: ${error.message}`))
	.finally(() => (process.exitCode = 0));
