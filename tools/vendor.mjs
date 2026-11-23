/*
	Imports netweave's Luau sources, or checks that the imported copy still matches its pin.

	    node tools/vendor.mjs --verify
	    node tools/vendor.mjs --from <path to a netweave clone> --commit <commit>

	The copy under packages/netweave is never edited here (PLAN-M0 D-1), so it has to be provable that
	nobody did. The pin is the git tree hash of `src` and `tests`, and it is computed from the bytes on
	disk rather than through `git add`: adding normalises line endings first, so a copy rewritten to
	CRLF would hash the same as the original and then ship that way.
*/
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const home = path.join(root, "packages", "netweave");
const pinFile = path.join(home, "PIN.json");
const FOLDERS = ["src", "tests"];
const LICENSE = "LICENSE";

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

function measure() {
	const found = {};
	for (const name of FOLDERS) {
		const folder = path.join(home, name);
		found[name] = fs.existsSync(folder) ? hashTree(folder).toString("hex") : "missing";
	}
	const license = path.join(home, LICENSE);
	found[LICENSE] = fs.existsSync(license) ? hashObject("blob", fs.readFileSync(license)).toString("hex") : "missing";
	return found;
}

function differences(pin) {
	const found = measure();
	return [...FOLDERS, LICENSE].filter(name => found[name] !== pin[name]).map(name => `${name}: pinned ${pin[name]}, on disk ${found[name]}`);
}

function readPin() {
	return fs.existsSync(pinFile) ? JSON.parse(fs.readFileSync(pinFile, "utf8")) : undefined;
}

function verify() {
	const pin = readPin();
	if (!pin) fail("packages/netweave/PIN.json is missing; import a copy with --from and --commit");
	const wrong = differences(pin);
	if (wrong.length > 0) {
		fail(`the copy is not the pinned one. Change netweave itself and import it again, do not edit the copy.\n  ${wrong.join("\n  ")}`);
	}
	console.log(`vendor: matches netweave ${pin.commit.slice(0, 7)}`);
}

function importCopy(from, commit) {
	const git = (args, encoding = "utf8") => {
		const run = spawnSync("git", ["-C", from, ...args], { encoding, maxBuffer: 64 * 1024 * 1024 });
		if (run.error) fail(`git did not start: ${run.error.message}`);
		if (run.status !== 0) fail(`git ${args.join(" ")} failed in ${from}\n${run.stderr}`);
		return run.stdout;
	};
	const resolved = git(["rev-parse", "--verify", `${commit}^{commit}`]).trim();

	const previous = readPin();
	if (previous) {
		const wrong = differences(previous);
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
	/* Every blob is read before anything on disk is touched, so a failing git leaves the old copy. */
	const blobs = files.map(file => ({ name: file.name, body: git(["cat-file", "blob", file.hash], "buffer") }));

	for (const name of FOLDERS) fs.rmSync(path.join(home, name), { recursive: true, force: true });
	for (const { name, body } of blobs) {
		const target = path.join(home, ...name.split("/"));
		fs.mkdirSync(path.dirname(target), { recursive: true });
		fs.writeFileSync(target, body);
	}

	const pin = { commit: resolved };
	for (const name of [...FOLDERS, LICENSE]) pin[name] = git(["rev-parse", `${resolved}:${name}`]).trim();
	fs.writeFileSync(pinFile, `${JSON.stringify(pin, undefined, "\t")}\n`);
	console.log(`vendor: imported ${blobs.length} files`);
	verify();

	if (previous && previous.commit !== resolved) {
		console.log(`\nWhat index.d.ts may have to follow, ${previous.commit.slice(0, 7)}..${resolved.slice(0, 7)}:`);
		console.log(git(["diff", "--stat", previous.commit, resolved, "--", "src/api", "src/types", "src/netweave.luau"]) || "  nothing public");
	}
}

const { values } = parseArgs({
	options: { verify: { type: "boolean" }, from: { type: "string" }, commit: { type: "string" } },
});

if (values.verify && !values.from && !values.commit) verify();
else if (!values.verify && values.from && values.commit) importCopy(values.from, values.commit);
else fail("use --verify, or --from <path> --commit <commit>");
