/*
	Which modules every script has to load before it does anything else, and the declarations a build
	cannot make that true for (PLAN-M1 D-4, X1 to X3, N1).

	A channel's wire id depends on every channel of the program, so every namespace has to be declared
	before the first packet moves in either direction, whichever script the engine starts first. The
	transformer makes it so: each script that loads netweave imports, above everything it wrote itself,
	the modules that configure and then the modules that declare. What it refuses is what that cannot
	reach: a declaration one side cannot load, one that does not run when its module loads, two of one
	name, and a configuration that the declarations would run ahead of.
*/
import type * as ts from "typescript";
import { nodeDiagnostic, textDiagnostic, NAME } from "./diagnostics";
import { specifierOf, shortOf, type Place, type Places } from "./places";
import { closureOf, type Configured, type Declared, type Model, type Side } from "./program";

export interface Registered {
	readonly diagnostics: ts.Diagnostic[];
	/* By the file name of a script: what it imports first, in order. */
	readonly imports: Map<string, string[]>;
	/* The configurations that run at load on each side, in the order they run. */
	readonly configuring: Record<Side, Configured[]>;
}

const lineOf = (node: ts.Node): number => node.getSourceFile().getLineAndCharacterOfPosition(node.getStart()).line + 1;

/*
	What another diagnostic shows of a call as a second place: `nw.namespace` or `nw.configure`, which
	starts where the call does and leaves out the table it is given, so the frame is one line.
*/
const shownOf = (call: ts.CallExpression): ts.Node => call.expression;

const WHO: Readonly<Record<Place, string>> = { server: "only the server loads", client: "only a client loads", shared: "both sides load" };

export function register(program: ts.Program, model: Model, places: Places): Registered {
	const diagnostics: ts.Diagnostic[] = [];
	const short = (file: ts.SourceFile) => shortOf(program, file);

	// X2: declarations the build cannot load in time -------------------------------------------------

	for (const stray of model.strays) {
		diagnostics.push(
			nodeDiagnostic(
				stray.node,
				stray.called
					? "nw.namespace is called where it does not run when its module loads: in a function, a block or a condition. Every channel id depends " +
							"on every namespace, so one declared later than the rest finds the protocol sealed. Call it at the top level of a module"
					: "nw.namespace can only be called, at the top level of a module: a declaration the build cannot see is one it cannot load before the first packet",
				"namespace-place",
			),
		);
	}

	// X1, X3: declarations both sides cannot agree on ------------------------------------------------

	const byName = new Map<string, Declared[]>();
	for (const one of model.declared) {
		if (one.name !== undefined) byName.set(one.name, [...(byName.get(one.name) ?? []), one]);
	}
	const sound = new Set<Declared>();
	for (const one of model.declared) {
		const name = one.name;
		if (name === undefined) {
			diagnostics.push(
				nodeDiagnostic(one.call.arguments[0] ?? one.call, "a namespace's name has to be a string literal: it is half of every channel id, and the build reads it where it is written", "namespace-place"),
			);
			continue;
		}
		const place = places.of(one.file);
		if (model.scripts.has(one.file)) {
			diagnostics.push(
				nodeDiagnostic(one.call, `the namespace "${name}" is declared in a script, which nothing can require, so the other side never declares it. Declare it in a module both sides load`, "namespace-place"),
			);
			continue;
		}
		if (place === "server" || place === "client") {
			diagnostics.push(
				nodeDiagnostic(
					one.call,
					`the namespace "${name}" is declared in ${places.named(one.file)}, which ${WHO[place]}, so the two sides could never agree on the protocol. ` +
						"Declare it in a module both sides load, under ReplicatedStorage",
					"namespace-place",
				),
			);
			continue;
		}
		const others = (byName.get(name) ?? []).filter(other => other !== one);
		if (others.length > 0) {
			const where = others.map(other => `${short(other.file)}:${lineOf(other.call)}`).join(" and ");
			const text = others.length === 1 ? `the other namespace "${name}"` : `another namespace "${name}"`;
			diagnostics.push(
				nodeDiagnostic(
					one.call,
					`the namespace "${name}" is declared here and in ${where}. A channel id is the namespace and the key, so two namespaces of one name collide; rename one`,
					"namespace-place",
					"error",
					{ related: others.map(other => ({ node: shownOf(other.call), text })) },
				),
			);
			continue;
		}
		sound.add(one);
	}

	/* The modules that declare, in an order that is the same on every build. */
	const declaring = [...new Set([...sound].map(one => one.file))].sort((a, b) => (a.fileName < b.fileName ? -1 : a.fileName > b.fileName ? 1 : 0));
	const declares = new Set(model.declared.filter(one => !model.scripts.has(one.file)).map(one => one.file));

	// N1: configuration before declaration -----------------------------------------------------------

	const modules = new Map<ts.SourceFile, Configured[]>();
	for (const one of model.configured) {
		if (model.scripts.has(one.file)) {
			diagnostics.push(
				nodeDiagnostic(
					one.call,
					"nw.configure at the top level of a script runs after the declarations, which the build imports above it, and after any script the engine starts first. " +
						"Move it to a module: the build loads a module that configures before every module that declares",
					"configure-place",
				),
			);
			continue;
		}
		modules.set(one.file, [...(modules.get(one.file) ?? []), one]);
	}

	const configuring: Record<Place, ts.SourceFile | undefined> = { shared: undefined, server: undefined, client: undefined };
	const ordered = [...modules.keys()].sort((a, b) => (a.fileName < b.fileName ? -1 : a.fileName > b.fileName ? 1 : 0));
	for (const file of ordered) {
		const calls = modules.get(file)!;
		const place = places.of(file);
		if (place === undefined) continue;
		const first = configuring[place];
		if (first !== undefined) {
			diagnostics.push(
				nodeDiagnostic(
					calls[0]!.call,
					`${short(first)} configures netweave when it loads too, and ${WHO[place]} both: which of the two runs last is not for the build to choose. Configure in one module`,
					"configure-place",
					"error",
					{ related: [{ node: shownOf(modules.get(first)![0]!.call), text: "the other nw.configure" }] },
				),
			);
			continue;
		}
		configuring[place] = file;

		/* The declarations this module would run before its own configuration is done. */
		const loads = [...closureOf(model, file)].find(other => other !== file && declares.has(other));
		const before = model.declared.find(one => one.file === file && one.call.getStart() < calls[0]!.call.getStart());
		/* The declaration that runs ahead of this configuration, as a second place to show. */
		const ahead = (declared: Declared | undefined) => (declared === undefined ? {} : { related: [{ node: shownOf(declared.call), text: "the declaration that runs first" }] });
		if (loads !== undefined) {
			diagnostics.push(
				nodeDiagnostic(
					calls[0]!.call,
					`this module configures netweave and loads ${short(loads)}, which declares a namespace, so the declaration runs before the configuration meant for it. ` +
						"Configure in a module that imports no declaration",
					"configure-place",
					"error",
					ahead(model.declared.find(one => one.file === loads)),
				),
			);
		} else if (before !== undefined) {
			diagnostics.push(
				nodeDiagnostic(
					calls[0]!.call,
					`nw.configure comes after nw.namespace("${before.name ?? "..."}") in this module, and limits are read when a channel is built. Configure first`,
					"configure-place",
					"error",
					ahead(before),
				),
			);
		}
	}

	// D-4: what each script imports first ------------------------------------------------------------

	const imports = new Map<string, string[]>();
	for (const [script, side] of model.scripts) {
		const loaded = closureOf(model, script);
		if (![...loaded].some(file => model.direct.has(file))) continue;
		const first = [configuring.shared, configuring[side], ...declaring].filter((file): file is ts.SourceFile => file !== undefined);
		const specifiers = [...new Set(first)].map(file => specifierOf(script, file));
		if (specifiers.length > 0) imports.set(script.fileName, specifiers);
	}

	const options = program.getCompilerOptions();
	if (imports.size > 0 && (options.incremental === true || options.composite === true)) {
		diagnostics.push(
			textDiagnostic(
				`${NAME} cannot keep its imports right in an incremental build: roblox-ts compiles only the files that changed and what imports them, ` +
					'and a script it skips keeps the declarations of an older build. Set "incremental": false in tsconfig.json',
				"incremental-build",
			),
		);
	}

	const callsOf = (file: ts.SourceFile | undefined): Configured[] => (file === undefined ? [] : modules.get(file)!);
	return {
		diagnostics,
		imports,
		configuring: {
			server: [...callsOf(configuring.shared), ...callsOf(configuring.server)],
			client: [...callsOf(configuring.shared), ...callsOf(configuring.client)],
		},
	};
}

/*
	What each script was last compiled with, by project, for as long as this process lives: `rbxtsc -w`
	calls the transformer again for every change, and compiles only the files that changed and what
	imports them. A script it leaves alone keeps the imports it has, so when those are no longer the
	ones it should have, somebody has to be told (PLAN-M1 Phase 3, P).
*/
interface Remembered {
	/* By script: the imports it was given when it last came through. */
	readonly given: Map<string, string>;
	/* By file: its text when the transformer last ran. */
	texts: Map<string, string>;
}
const remembered = new Map<string, Remembered>();

export interface Tracking {
	readonly diagnostics: ts.Diagnostic[];
	/* To be called for each file the build compiles. */
	compiled(file: ts.SourceFile): void;
}

export function track(project: string, model: Model, imports: ReadonlyMap<string, string[]>): Tracking {
	const diagnostics: ts.Diagnostic[] = [];
	const keyOf = (file: ts.SourceFile): string => (imports.get(file.fileName) ?? []).join("\n");
	const texts = new Map(model.files.map(file => [file.fileName, file.text]));
	const before = remembered.get(project);
	const memory: Remembered = before ?? { given: new Map(), texts };

	if (before !== undefined) {
		const changed = (file: ts.SourceFile): boolean => before.texts.get(file.fileName) !== file.text;
		for (const script of model.scripts.keys()) {
			const had = before.given.get(script.fileName);
			if (had === undefined || had === keyOf(script)) continue;
			/* roblox-ts compiles a file again when it or anything it imports, for values or for types, changed. */
			if ([...closureOf(model, script, true)].some(changed)) continue;
			const now = imports.get(script.fileName) ?? [];
			const old = had === "" ? [] : had.split("\n");
			const added = now.filter(one => !old.includes(one));
			const removed = old.filter(one => !now.includes(one));
			const what = [added.length > 0 ? `now also ${added.join(", ")}` : "", removed.length > 0 ? `no longer ${removed.join(", ")}` : ""].filter(part => part !== "").join(", and ");
			diagnostics.push(
				nodeDiagnostic(
					script.statements[0] ?? script,
					`this script was compiled before the modules that configure and declare changed (${what}), and this build does not compile it again, ` +
						"so it does not load them first. Save it again, or restart rbxtsc",
					"stale-script",
					"warn",
				),
			);
		}
		before.texts = texts;
	} else {
		remembered.set(project, memory);
	}

	return {
		diagnostics,
		compiled(file) {
			if (model.scripts.has(file)) memory.given.set(file.fileName, keyOf(file));
		},
	};
}
