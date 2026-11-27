/*
	Holds the user documentation against what it describes, so that a page cannot go on saying what the
	code no longer does.

	    node tools/check-docs.mjs snippets    every code block of the pages is marked, and is what its mark says
	    node tools/check-docs.mjs types       tests/docs/types: what the pages say compiles, and what they say does not
	    node tools/check-docs.mjs reference   the reference pages against the transformer and the declarations, both ways
	    node tools/check-docs.mjs tutorial    the tutorial, followed in an empty folder: installed, built, played

	The pages are docs/tutorial, docs/reference, docs/from-luau.md and the README of each package. A fenced
	block in one of them has a mark on the line above it, an HTML comment that says where its text comes
	from, and a block without one fails:

	    <!-- docs:file src/shared/net.ts -->      a whole file of the tutorial's project, as it is at that step
	    <!-- docs:run -->                         commands, one a line, which `tutorial` runs in that order
	    <!-- docs:prints -->                      everything the commands above it print, as a terminal shows it
	    <!-- docs:play server -->                 what the finished game prints on the server, or `client`
	    <!-- docs:excerpt <file> -->              consecutive lines of a file of this repository
	    <!-- docs:stub -->                        what the stub of the macros raises (packages/netweave/macros.luau)
	    <!-- docs:messages -->, <!-- docs:parts -->
	                                              diagnostics of the transformer, one a line, and parts of them
	    <!-- docs:shape <why> -->                 not code: a folder tree, a form. The reason is the mark

	and a table can be marked the same way: docs:vocabulary, docs:names, docs:pins, docs:plugin-keys.
	`snippets` also fails on a link to a file that is not there, and on a review remark left in a page,
	`<!-- 지적: ... -->`.

	The example comes first. examples/tutorial is the project the tutorial arrives at, and the last
	docs:file of each path has to be that file byte for byte, so the pages cannot show code that is not
	the example's. `tutorial` then does what the pages say and nothing they do not: it runs their
	commands and writes their files, in page order, in a folder outside this repository, where nothing
	the pages forgot to install can be found by accident. The two packages are not published, so their
	names in an `npm install` line stand for the tarballs the `pack` steps made; everything else comes
	from where the page says. What the game then prints in the loopback is what the pages say it prints.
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

const example = at("examples", "tutorial");
const tutorial = at("docs", "tutorial");
const typesFolder = at("tests", "docs", "types");
const transformerSource = at("packages", "netweave-transformer", "src");
const declaration = at("packages", "netweave", "index.d.ts");
const macrosDeclaration = at("packages", "netweave", "macros.d.ts");
const stub = at("packages", "netweave", "macros.luau");
const generated = at("tests", "transformer", "src", "generated", "shared");
const builtPlace = path.join(example, "tutorial.rbxl");

/* What stands in for a part of a message that changes: ‹the name of the channel›. */
const HOLE = /‹[^‹›]*›/g;
const EMPTY = "‹›";

/* The packages a page installs by name, and the tarball each name stands for until they are published. */
const LOCAL = new Map([
	["@rbxts/netweave", { tarball: at("tests", "consumer", "netweave.tgz"), manifest: at("packages", "netweave", "package.json"), stage: "consumer.mjs pack" }],
	["rbxts-transformer-netweave", { tarball: at("tests", "consumer-macro", "transformer.tgz"), manifest: at("packages", "netweave-transformer", "package.json"), stage: "consumer.mjs macro-pack" }],
]);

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

function pages() {
	const found = [
		...listFiles(tutorial),
		...listFiles(at("docs", "reference")),
		at("docs", "from-luau.md"),
		at("packages", "netweave", "README.md"),
		at("packages", "netweave-transformer", "README.md"),
	].filter(file => file.endsWith(".md"));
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
	for (let index = 0; index < lines.length; index++) {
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
				parts.push({ file, name, line: index + 1, kind: mark.kind, argument: mark.argument, language: language.trim(), lines: body });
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
			parts.push({ file, name, line: index + 1, kind: mark.kind, argument: mark.argument, language: "table", lines: lines.slice(index, end) });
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

const KINDS = new Set(["file", "run", "prints", "play", "excerpt", "stub", "messages", "parts", "shape", "vocabulary", "names", "pins", "plugin-keys"]);
/* The marks that are instructions to follow, and so belong to the steps of the tutorial alone. */
const FOLLOWED = new Set(["file", "run", "prints", "play"]);

/* The files of examples/tutorial that the tutorial has to give in full. */
function exampleFiles() {
	const made = ["out", "include", "node_modules"].map(name => path.join(example, name) + path.sep);
	return listFiles(example)
		.filter(file => !made.some(folder => file.startsWith(folder)) && !file.endsWith(".rbxl") && !file.endsWith(".rbxl.lock"))
		.map(file => path.relative(example, file).replaceAll("\\", "/"));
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
	return found;
}

function snippets() {
	const all = pages().flatMap(partsOf);
	const stepFiles = new Set(steps());
	const latest = new Map();
	let commands = 0;

	for (const part of all) {
		const where = `${part.name}:${part.line}`;
		if (!KINDS.has(part.kind)) {
			fail(`${where} is marked docs:${part.kind}, which is not a mark`);
			continue;
		}
		if (FOLLOWED.has(part.kind) && !stepFiles.has(part.file)) {
			fail(`${where} is marked docs:${part.kind}, which only a step of the tutorial is followed for; mark it docs:excerpt of the step`);
		}
		if (part.kind === "file") {
			if (part.argument === "" || part.argument.includes("..") || path.isAbsolute(part.argument)) fail(`${where} has to name a file inside the project`);
			latest.set(part.argument, part);
		}
		if (part.kind === "run") {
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
		if (part.kind === "play" && part.argument !== "server" && part.argument !== "client") fail(`${where} has to say docs:play server or docs:play client`);
		if (part.kind === "shape" && part.argument === "") fail(`${where} is marked docs:shape and has to say why it is not checked`);
		if (part.kind === "excerpt") {
			const target = at(...part.argument.split("/"));
			if (part.argument === "" || !fs.existsSync(target) || !fs.statSync(target).isFile()) {
				fail(`${where} is an excerpt of ${part.argument || "nothing"}, and there is no such file`);
			} else if (!relative(target).match(/^(examples|tests\/docs|docs\/tutorial|docs\/reference)\//)) {
				fail(`${where} is an excerpt of ${part.argument}, which is not the example, tests/docs or a page`);
			} else if (!isExcerpt(part.lines, read(target))) {
				fail(`${where} is not consecutive lines of ${part.argument} any more; one of the two changed`);
			}
		}
	}

	/* The example comes first: what a step gives last for a path is the example's file. */
	const wanted = exampleFiles().filter(name => !WRITTEN_BY_TOOLS.has(name));
	for (const name of wanted) {
		const part = latest.get(name);
		if (part === undefined) {
			fail(`examples/tutorial/${name} is in the example and no step of the tutorial gives it with docs:file`);
		} else if (`${part.lines.join("\n")}\n` !== read(path.join(example, name))) {
			fail(`${part.name}:${part.line} is the last the tutorial gives of ${name}, and it is not examples/tutorial/${name}; one of the two changed`);
		}
	}
	for (const [name, part] of latest) {
		if (!wanted.includes(name)) fail(`${part.name}:${part.line} gives ${name}, which examples/tutorial does not have`);
	}
	if (commands === 0) fail("the tutorial runs no command, so following it would install nothing");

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
	let links = 0;
	for (const file of pages()) {
		const text = read(file).replace(/^(\s*)(`{3,})[\s\S]*?^\1\2\s*$/gm, "");
		for (const [, target] of text.matchAll(/\]\(([^)\s]+)\)/g)) {
			if (/^[a-z]+:/.test(target) || target.startsWith("#")) continue;
			links += 1;
			const to = path.resolve(path.dirname(file), target.split("#")[0]);
			if (!fs.existsSync(to)) fail(`${relative(file)} links to ${target}, and there is no such file`);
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
]);

function transformerMessages() {
	const files = listFiles(transformerSource).filter(file => file.endsWith(".ts") && !file.endsWith(".d.ts"));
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
	let sinks = 0;
	for (const source of sources) {
		const visit = node => {
			if (ts.isTypeNode(node) || ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return;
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
	return found;
}

function referenceMessages(all) {
	const source = transformerMessages();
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
	return `${source.size} messages and parts of messages`;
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

function reference() {
	const all = pages().flatMap(partsOf);
	return [referenceMessages(all), referenceVocabulary(all), referenceSettings(all)].join("; ");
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

/* The lines among them that open a diagnostic. */
function diagnosticsIn(output) {
	return shownOf(output).filter(line => /^(\S+:\d+:\d+ - )?(error|warning) TS/.test(line.trim()));
}

function tutorialRun() {
	for (const [name, { tarball, stage }] of LOCAL) {
		if (!fs.existsSync(tarball)) stop(`${relative(tarball)}, which stands for ${name}, is missing; run \`node tools/${stage}\` first, and if it ran, it failed`);
	}
	fs.rmSync(builtPlace, { force: true });
	const parts = steps().flatMap(partsOf);
	const folder = fs.mkdtempSync(path.join(os.tmpdir(), "netweave-docs-"));
	const env = { ...process.env, npm_config_prefer_offline: "true", npm_config_audit: "false", npm_config_fund: "false", npm_config_update_notifier: "false" };
	let ran = 0;
	let wrote = 0;
	let last;
	/* A build that prints a diagnostic the page does not show next is a page that left it out. */
	const unshown = () => {
		const got = last === undefined || last.shown ? [] : diagnosticsIn(last.output);
		if (got.length > 0) stop(`the commands at ${last.where} print\n  ${got.join("\n  ")}\nand the page does not say so; put it under them, marked docs:prints`);
	};
	try {
		for (const part of parts) {
			const where = `${part.name}:${part.line}`;
			if (part.kind !== "prints") unshown();
			if (part.kind === "run") {
				const outputs = [];
				for (const written of part.lines.filter(line => line.trim() !== "")) {
					/* The one thing done that the page does not say: an unpublished package is installed from its tarball. */
					const command = /^npm (install|i)\b/.test(written)
						? written.split(/\s+/).map(word => (LOCAL.has(word) ? `"${LOCAL.get(word).tarball}"` : word)).join(" ")
						: written;
					const done = spawnSync(command, { cwd: folder, shell: true, encoding: "utf8", env });
					if (done.error) stop(`${where}: \`${written}\` did not start: ${done.error.message}`);
					const output = `${done.stdout}${done.stderr}`;
					if (done.status !== 0) stop(`${where}: \`${written}\` exited with ${done.status}\n${output.replace(ANSI, "").trimEnd()}`);
					outputs.push(output);
					ran += 1;
				}
				last = { where, output: outputs.join("\n") };
			} else if (part.kind === "file") {
				const target = path.join(folder, ...part.argument.split("/"));
				fs.mkdirSync(path.dirname(target), { recursive: true });
				fs.writeFileSync(target, `${part.lines.join("\n")}\n`);
				wrote += 1;
				last = undefined;
			} else if (part.kind === "prints") {
				if (last === undefined) stop(`${where} says what commands print, and no commands come before it`);
				const got = shownOf(last.output);
				const want = shownOf(part.lines.join("\n"));
				if (got.join("\n") !== want.join("\n")) {
					stop(`${where} says the commands at ${last.where} print\n  ${want.join("\n  ") || "(nothing)"}\nand they print\n  ${got.join("\n  ") || "(nothing)"}`);
				}
				last.shown = true;
			}
		}
		unshown();

		// What the reader has now is the example ---------------------------------------------------------
		const made = name => path.join(folder, ...name.split("/"));
		for (const name of exampleFiles().filter(one => !WRITTEN_BY_TOOLS.has(one))) {
			if (!fs.existsSync(made(name))) stop(`following the tutorial did not make ${name}, which examples/tutorial has`);
			if (read(made(name)) !== read(path.join(example, name))) stop(`following the tutorial leaves ${name} different from examples/tutorial/${name}`);
		}
		const sources = listFiles(path.join(folder, "src")).map(file => path.relative(folder, file).replaceAll("\\", "/"));
		for (const name of sources) if (!fs.existsSync(path.join(example, name))) stop(`following the tutorial makes ${name}, which examples/tutorial does not have`);

		const [got, want] = [JSON.parse(read(made("package.json"))), JSON.parse(read(path.join(example, "package.json")))];
		for (const field of ["dependencies", "devDependencies"]) {
			const [have, wanted] = [got[field] ?? {}, want[field] ?? {}];
			if (Object.keys(have).sort().join() !== Object.keys(wanted).sort().join()) {
				stop(`following the tutorial installs ${Object.keys(have).sort().join(", ") || "nothing"} as ${field}, and examples/tutorial/package.json has ${Object.keys(wanted).sort().join(", ") || "nothing"}`);
			}
			for (const [name, version] of Object.entries(wanted)) {
				const local = LOCAL.get(name);
				if (local) {
					const packed = JSON.parse(read(local.manifest)).version;
					if (version !== packed) stop(`examples/tutorial/package.json wants ${name} ${version}, and the package is ${packed}`);
				} else if (have[name] !== version) {
					stop(`following the tutorial installs ${name} ${have[name]}, and examples/tutorial/package.json says ${version}`);
				}
			}
		}
		const tools = text => (text.match(/^\w[\w-]*\s*=\s*"[^"]+"/gm) ?? []).sort().join("\n");
		if (tools(read(made("rokit.toml"))) !== tools(read(path.join(example, "rokit.toml")))) stop("following the tutorial leaves a rokit.toml whose tools are not those of examples/tutorial/rokit.toml");

		// And it plays ---------------------------------------------------------------------------------
		const places = listFiles(folder).filter(file => file.endsWith(".rbxl") && !file.includes(`${path.sep}node_modules${path.sep}`));
		if (places.length !== 1) stop(`following the tutorial has to build one place, and built ${places.length}`);
		const played = spawnSync("lune", ["run", "tools/place", places[0], at("tests", "docs", "expected.json"), path.join(folder, "signature.txt"), "--plain", "--log"], { cwd: root, encoding: "utf8" });
		if (played.error) stop(`lune did not start: ${played.error.message}`);
		const output = `${played.stdout}${played.stderr}`.trimEnd();
		if (played.status !== 0) stop(`the game the tutorial builds does not play\n${output}`);
		const printed = new Map();
		for (const [, side, line] of output.matchAll(/^ {2}\[(\w+)\] (.*)$/gm)) printed.set(side, [...(printed.get(side) ?? []), line.trimEnd()]);

		const said = side => parts.filter(part => part.kind === "play" && part.argument === side).flatMap(part => part.lines.map(line => line.trimEnd()).filter(line => line !== ""));
		const clients = [...printed.keys()].filter(side => side !== "server");
		if (clients.length !== 2) stop(`the loopback has two clients, and ${clients.length} printed something`);
		if (said("server").length === 0 || said("client").length === 0) stop("the tutorial has to say what the game prints, with docs:play server and docs:play client");
		/* Each client prints what the page says, in that order. The server hears two of them, in no set order. */
		for (const client of clients) {
			if (printed.get(client).join("\n") !== said("client").join("\n")) {
				stop(`the tutorial says a client prints\n  ${said("client").join("\n  ")}\nand ${client} prints\n  ${printed.get(client).join("\n  ")}`);
			}
		}
		const expected = said("server").flatMap(line => (line.search(HOLE) === -1 ? [line] : clients.map(client => line.replace(HOLE, client))));
		if ([...expected].sort().join("\n") !== [...(printed.get("server") ?? [])].sort().join("\n")) {
			stop(`the tutorial says the server prints, for the players ${clients.join(" and ")},\n  ${expected.join("\n  ")}\nand it prints\n  ${(printed.get("server") ?? []).join("\n  ")}`);
		}

		fs.copyFileSync(places[0], builtPlace);
		return `${parts.length} marked blocks of ${steps().length} steps followed in an empty folder: ${ran} commands, ${wrote} files, the project is examples/tutorial, and it plays as the pages say; the place is ${relative(builtPlace)}`;
	} finally {
		fs.rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
	}
}

// ----------------------------------------------------------------------------------------------------

const STAGES = { snippets, types, reference, tutorial: tutorialRun };

function main() {
	const stage = STAGES[process.argv[2]];
	if (stage === undefined || process.argv.length > 3) {
		console.error(`check-docs: takes one of ${Object.keys(STAGES).join(", ")}`);
		process.exit(1);
	}
	let summary;
	try {
		summary = stage();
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
