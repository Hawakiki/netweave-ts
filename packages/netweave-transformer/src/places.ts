/*
	Where each file of a game ends up, and so which side can load it (PLAN-M1 Phase 0, X1): under
	ServerScriptService only the server, under StarterPlayerScripts only a client, under
	ReplicatedStorage both.

	The answer is roblox-ts's own. @roblox-ts/rojo-resolver and @roblox-ts/path-translator are what it
	compiles imports with, and they are loaded from the roblox-ts that called this transformer, which
	pins both to one version as this pins roblox-ts (D-8). So the package depends on neither, and
	cannot hold a copy that disagrees with the build it is part of.
*/
import type * as ts from "typescript";
import type { Ts } from "./diagnostics";

/* What this needs of Node, which the package is otherwise written without. */
declare const require: { (id: string): unknown; resolve(id: string, options: { paths: string[] }): string };
interface Path {
	readonly sep: string;
	dirname(path: string): string;
	join(...parts: string[]): string;
	normalize(path: string): string;
	relative(from: string, to: string): string;
	resolve(...parts: string[]): string;
}
const path = require("path") as Path;

interface RojoResolver {
	getRbxPathFromFilePath(file: string): readonly string[] | undefined;
	getNetworkType(rbxPath: readonly string[]): number;
}
interface RojoModule {
	readonly RojoResolver: {
		findRojoConfigFilePath(folder: string): { path: string | undefined };
		fromPath(file: string): RojoResolver;
	};
	readonly NetworkType: { readonly Client: number; readonly Server: number };
}
interface TranslatorModule {
	readonly PathTranslator: new (rootDir: string, outDir: string, buildInfo: undefined, declaration: boolean, luau: boolean) => { getOutputPath(file: string): string };
}

/* Who can load a module: the server alone, a client alone, or both. */
export type Place = "server" | "client" | "shared";

export interface Places {
	/* Where a file is, or undefined when the Rojo project puts it nowhere. */
	of(file: ts.SourceFile): Place | undefined;
	/* Its path in the game, for a message: `ServerScriptService.TS.net`. */
	named(file: ts.SourceFile): string;
}

/* A caller in an ES module is a file URL. */
export function pathOf(file: string): string {
	if (!file.startsWith("file://")) return file;
	const decoded = decodeURIComponent(file.slice("file://".length));
	return /^\/[A-Za-z]:/.test(decoded) ? decoded.slice(1) : decoded;
}

/* The folder a program's tsconfig.json is in, which is the folder roblox-ts builds. */
export function projectOf(program: ts.Program): string {
	const config = (program.getCompilerOptions() as { configFilePath?: unknown }).configFilePath;
	return typeof config === "string" ? path.dirname(config) : program.getCurrentDirectory();
}

/* How `from` imports `to`: a relative path, as TypeScript and roblox-ts both resolve one. */
export function specifierOf(from: ts.SourceFile, to: ts.SourceFile): string {
	const relative = path.relative(path.dirname(from.fileName), to.fileName).replaceAll("\\", "/").replace(/\.tsx?$/, "");
	return relative.startsWith(".") ? relative : `./${relative}`;
}

/* A file as a message names it: from the project's folder. */
export function shortOf(program: ts.Program, file: ts.SourceFile): string {
	return path.relative(projectOf(program), file.fileName).replaceAll("\\", "/");
}

/* The folder every one of `folders` is in: roblox-ts's findAncestorDir. */
function ancestorOf(folders: readonly string[]): string {
	const ended = folders.map(folder => path.normalize(folder)).map(folder => (folder.endsWith(path.sep) ? folder : folder + path.sep));
	let current = ended[0]!;
	while (!ended.every(folder => folder.startsWith(current))) {
		const above = path.join(current, "..");
		if (above === current) break;
		current = above.endsWith(path.sep) ? above : above + path.sep;
	}
	return current;
}

/*
	The places of `program`'s files, or why they cannot be known. `caller` is the file of roblox-ts that
	called the transformer, and `setting` the plugin entry's "rojo": the project file, from the folder
	of tsconfig.json, for a build that names one roblox-ts would not find itself (`rbxtsc --rojo`).
*/
export function placesOf(ts: Ts, program: ts.Program, caller: string | undefined, setting: string | undefined): Places | string {
	const options = program.getCompilerOptions();
	const project = projectOf(program);
	if (caller === undefined) return "roblox-ts, whose Rojo resolver this uses, could not be found from the call";

	let rojo: RojoModule;
	let translator: TranslatorModule;
	try {
		const from = { paths: [path.dirname(pathOf(caller))] };
		rojo = require(require.resolve("@roblox-ts/rojo-resolver", from)) as RojoModule;
		translator = require(require.resolve("@roblox-ts/path-translator", from)) as TranslatorModule;
	} catch (error) {
		return `roblox-ts's Rojo resolver could not be loaded: ${error instanceof Error ? error.message : String(error)}`;
	}

	const roots = options.rootDir !== undefined ? [options.rootDir] : options.rootDirs;
	if (options.outDir === undefined || roots === undefined) return "tsconfig.json has no outDir and rootDir, which roblox-ts needs as well";

	let file: string | undefined;
	if (setting !== undefined) {
		file = path.resolve(project, setting);
		if (!ts.sys.fileExists(file)) return `"rojo" in its tsconfig plugins entry names ${setting}, and there is no such file in ${project}`;
	} else {
		file = rojo.RojoResolver.findRojoConfigFilePath(project).path;
		if (file === undefined) {
			return `there is no Rojo project file (default.project.json) in ${project}; name the one this game is built with as "rojo" in the tsconfig plugins entry`;
		}
	}

	let resolver: RojoResolver;
	try {
		resolver = rojo.RojoResolver.fromPath(file);
	} catch (error) {
		return `the Rojo project ${file} could not be read: ${error instanceof Error ? error.message : String(error)}`;
	}

	/* Where roblox-ts takes its root from (createPathTranslator.js). TypeScript has it and does not declare it. */
	const common = (program as unknown as { getCommonSourceDirectory(): string }).getCommonSourceDirectory();
	const root = ancestorOf([common, ...roots]);
	/* roblox-ts writes .luau unless it is told otherwise, and this is not told which. */
	const translators = [true, false].map(luau => new translator.PathTranslator(root, options.outDir!, undefined, false, luau));
	const rbxPathOf = (source: ts.SourceFile): readonly string[] | undefined => {
		for (const one of translators) {
			const found = resolver.getRbxPathFromFilePath(one.getOutputPath(source.fileName));
			if (found !== undefined) return found;
		}
		return undefined;
	};

	return {
		of(source) {
			const rbxPath = rbxPathOf(source);
			if (rbxPath === undefined) return undefined;
			const network = resolver.getNetworkType(rbxPath);
			return network === rojo.NetworkType.Server ? "server" : network === rojo.NetworkType.Client ? "client" : "shared";
		},
		named(source) {
			return rbxPathOf(source)?.join(".") ?? shortOf(program, source);
		},
	};
}
