/*
	Imports netweave's Luau sources, or checks that the imported copy still matches its pin.

	    node tools/vendor.mjs --verify
	    node tools/vendor.mjs --from <path to a netweave clone> --commit <commit>

	The copy under packages/netweave is netweave at one commit plus the patches in
	packages/netweave/patches, applied in name order, and nothing else (PLAN-M0 D-1). It has to be
	provable that nobody edited it any other way. The pin is the git tree hash of `src` and `tests`, for
	netweave's own and for the patched copy, and it is computed from the bytes on disk rather than
	through `git add`: adding normalises line endings first, so a copy rewritten to CRLF would hash the
	same as the original and then ship that way.

	--verify undoes every patch on a scratch copy and checks that what remains is netweave's tree, then
	redoes them and checks that the result is what is on disk. So the patches are the whole difference,
	without a netweave clone to compare against.

	A new patch: edit the copy, write `git diff --relative=packages/netweave` to
	packages/netweave/patches/NNNN-name.patch with a paragraph above it saying why, restore the copy
	with `git checkout`, and import again. A patch that stops applying to a newer netweave stops the
	import; rewrite it or drop it, because the fix may be upstream by then.
*/
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const home = path.join(root, "packages", "netweave");
const pinFile = path.join(home, "PIN.json");
const patchFolder = path.join(home, "patches");
const FOLDERS = ["src", "tests"];
const LICENSE = "LICENSE";
const PATCH_NAME = /^\d{4}-[a-z0-9-]+\.patch$/;

function fail(message) {
	console.error(`vendor: ${message}`);
	process.exit(1);
}

function hashObject(type, body) {
	return createHash("sha1").update(`${type} ${body.length}\0`).update(body).digest();
}

/* git orders a tree as if every directory name ended in a slash. */
function hashTree(folder) {
	const entries = fs.readdirSync(folder, { withFileTypes: true }).map(entry => {
		const full = path.join(folder, entry.name);
		const directory = entry.isDirectory();
		if (!directory && !entry.isFile()) fail(`${full} is neither a file nor a folder`);
		return {
			key: Buffer.from(directory ? `${entry.name}/` : entry.name),
			head: Buffer.from(`${directory ? "40000" : "100644"} ${entry.name}\0`),
			hash: directory ? hashTree(full) : hashObject("blob", fs.readFileSync(full)),
		};
	});
	entries.sort((a, b) => Buffer.compare(a.key, b.key));
	return hashObject("tree", Buffer.concat(entries.flatMap(entry => [entry.head, entry.hash])));
}

function measure(base) {
	const found = {};
	for (const name of FOLDERS) {
		const folder = path.join(base, name);
		found[name] = fs.existsSync(folder) ? hashTree(folder).toString("hex") : "missing";
	}
	const license = path.join(base, LICENSE);
	found[LICENSE] = fs.existsSync(license) ? hashObject("blob", fs.readFileSync(license)).toString("hex") : "missing";
	return found;
}

function differences(want, base) {
	const found = measure(base);
	return [...FOLDERS, LICENSE].filter(name => found[name] !== want[name]).map(name => `${name}: pinned ${want[name]}, found ${found[name]}`);
}

function readPin() {
	return fs.existsSync(pinFile) ? JSON.parse(fs.readFileSync(pinFile, "utf8")) : undefined;
}

/* What the copy on disk has to hash to: netweave's own tree, or the patched one. */
function onDisk(pin) {
	return pin.patched ?? pin;
}

function patchNames() {
	if (!fs.existsSync(patchFolder)) return [];
	const names = fs.readdirSync(patchFolder).sort();
	const wrong = names.filter(name => !PATCH_NAME.test(name));
	if (wrong.length > 0) fail(`packages/netweave/patches holds ${wrong.join(", ")}; every file there is NNNN-name.patch`);
	return names;
}

/*
	`git apply` rather than a parser of our own, outside any repository: the ceiling stops it from
	finding one above the scratch folder, and the whitespace and line-ending settings are pinned so a
	user's git config cannot rewrite the bytes being hashed.
*/
function apply(folder, names, reverse) {
	for (const name of reverse ? [...names].reverse() : names) {
		const run = spawnSync(
			"git",
			["-c", "core.autocrlf=false", "apply", "--whitespace=nowarn", ...(reverse ? ["-R"] : []), path.join(patchFolder, name)],
			{ cwd: folder, encoding: "utf8", env: { ...process.env, GIT_CEILING_DIRECTORIES: path.dirname(folder) } },
		);
		if (run.error) fail(`git did not start: ${run.error.message}`);
		if (run.status !== 0) return `${name} does not ${reverse ? "undo" : "apply"}:\n  ${run.stderr.trim().split(/\r?\n/).join("\n  ")}`;
	}
	return undefined;
}

/* `job` returns what went wrong rather than calling `fail`, whose exit would skip the cleanup. */
function scratch(job) {
	const folder = fs.mkdtempSync(path.join(os.tmpdir(), "netweave-vendor-"));
	let problem;
	try {
		problem = job(folder);
	} finally {
		fs.rmSync(folder, { recursive: true, force: true });
	}
	if (problem) fail(problem);
}

function copyInto(from, to) {
	for (const name of [...FOLDERS, LICENSE]) {
		const source = path.join(from, name);
		if (fs.existsSync(source)) fs.cpSync(source, path.join(to, name), { recursive: true });
	}
}

function verify() {
	const pin = readPin();
	if (!pin) fail("packages/netweave/PIN.json is missing; import a copy with --from and --commit");

	const names = patchNames();
	const pinned = pin.patches ?? [];
	if (names.join("\n") !== pinned.join("\n")) {
		fail(`the patches are not the pinned ones; import again so they are applied.\n  pinned: ${pinned.join(", ") || "none"}\n  found:  ${names.join(", ") || "none"}`);
	}
	if ((pin.patched === undefined) !== (names.length === 0)) fail("PIN.json has patches without a patched tree, or the other way round");

	const wrong = differences(onDisk(pin), home);
	if (wrong.length > 0) {
		fail(
			"the copy is not the pinned one. Write the change as a patch under packages/netweave/patches, or make it in " +
				`netweave, and import again; do not edit the copy.\n  ${wrong.join("\n  ")}`,
		);
	}

	if (names.length > 0) {
		scratch(folder => {
			copyInto(home, folder);
			const undone = apply(folder, names, true);
			if (undone) return undone;
			const upstream = differences(pin, folder);
			if (upstream.length > 0) return `undoing the patches does not give netweave ${pin.commit.slice(0, 7)}.\n  ${upstream.join("\n  ")}`;
			const redone = apply(folder, names, false);
			if (redone) return redone;
			const again = differences(pin.patched, folder);
			if (again.length > 0) return `redoing the patches does not give the copy on disk.\n  ${again.join("\n  ")}`;
			return undefined;
		});
	}

	const patched = names.length > 0 ? ` and ${names.length} patch${names.length === 1 ? "" : "es"}` : "";
	console.log(`vendor: matches netweave ${pin.commit.slice(0, 7)}${patched}`);
}

function importCopy(from, commit) {
	const git = (args, encoding = "utf8") => {
		const run = spawnSync("git", ["-C", from, ...args], { encoding, maxBuffer: 64 * 1024 * 1024 });
		if (run.error) fail(`git did not start: ${run.error.message}`);
		if (run.status !== 0) fail(`git ${args.join(" ")} failed in ${from}\n${run.stderr}`);
		return run.stdout;
	};
	const resolved = git(["rev-parse", "--verify", `${commit}^{commit}`]).trim();
	const names = patchNames();

	const previous = readPin();
	if (previous) {
		const wrong = differences(onDisk(previous), home);
		if (wrong.length > 0) fail(`refusing to overwrite a copy somebody edited.\n  ${wrong.join("\n  ")}`);
	} else if (FOLDERS.some(name => fs.existsSync(path.join(home, name)))) {
		fail("packages/netweave holds sources but no PIN.json; move them away before importing");
	}

	const files = git(["ls-tree", "-r", "-z", resolved, "--", ...FOLDERS, LICENSE])
		.split("\0")
		.filter(line => line !== "")
		.map(line => {
			const [, mode, type, hash, name] = /^(\d+) (\w+) ([0-9a-f]+)\t(.+)$/s.exec(line);
			if (mode !== "100644" || type !== "blob") fail(`${name} is ${mode} ${type}; only plain files can be imported`);
			return { hash, name };
		});
	/* Every blob is read, and every patch applied, before anything on disk is touched, so a failing git
	   or a patch that no longer applies leaves the old copy. */
	const blobs = files.map(file => ({ name: file.name, body: git(["cat-file", "blob", file.hash], "buffer") }));

	const pin = { commit: resolved };
	for (const name of [...FOLDERS, LICENSE]) pin[name] = git(["rev-parse", `${resolved}:${name}`]).trim();

	scratch(folder => {
		for (const { name, body } of blobs) {
			const target = path.join(folder, ...name.split("/"));
			fs.mkdirSync(path.dirname(target), { recursive: true });
			fs.writeFileSync(target, body);
		}
		const failed = apply(folder, names, false);
		if (failed) return `${failed}\n  netweave ${resolved.slice(0, 7)} changed under it; rewrite the patch, or drop it if the fix is upstream`;

		for (const name of FOLDERS) fs.rmSync(path.join(home, name), { recursive: true, force: true });
		fs.rmSync(path.join(home, LICENSE), { force: true });
		copyInto(folder, home);
		return undefined;
	});

	if (names.length > 0) {
		pin.patches = names;
		pin.patched = measure(home);
	}
	fs.writeFileSync(pinFile, `${JSON.stringify(pin, undefined, "\t")}\n`);
	console.log(`vendor: imported ${blobs.length} files${names.length > 0 ? `, then ${names.join(", ")}` : ""}`);
	verify();

	if (previous && previous.commit !== resolved) {
		console.log(`\nWhat index.d.ts may have to follow, ${previous.commit.slice(0, 7)}..${resolved.slice(0, 7)}:`);
		console.log(git(["diff", "--stat", previous.commit, resolved, "--", "src/api", "src/types", "src/netweave.luau"]) || "  nothing public");
	}
	if (names.length > 0) console.log(`Patched here and not in netweave: ${names.join(", ")}. Check whether netweave has fixed them since.`);
}

const { values } = parseArgs({
	options: { verify: { type: "boolean" }, from: { type: "string" }, commit: { type: "string" } },
});

if (values.verify && !values.from && !values.commit) verify();
else if (!values.verify && values.from && values.commit) importCopy(values.from, values.commit);
else fail("use --verify, or --from <path> --commit <commit>");
