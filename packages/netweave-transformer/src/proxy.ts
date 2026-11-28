/*
	The program roblox-ts compiles once the transformers have run (candidate S of the build time report).

	roblox-ts prints every file the transformers were given, hands the text to a language service it
	keeps in `data.transformerWatcher`, and compiles that service's program, the proxy: every file of it
	parsed again from printed text (compileFiles.js, createTransformerWatcher.js). This makes the proxy
	with `ts.createProgram({ oldProgram })` over the program the transformer was given, so a file the
	transformer left as it was is the SourceFile that program already has, and only a file it changed
	is parsed from what was printed.

	How it gets there. compileFiles.js reads `createTransformerWatcher` off its module each time it makes
	a watcher, so that export is replaced, once per process, by one that makes roblox-ts's own watcher and
	wraps it. That is the one place this touches roblox-ts, and it does so as narrowly as it can:

	  - It only reads modules roblox-ts has already loaded (require.cache), next to the file that called
	    the factory, and loads none itself. TypeScript is not changed at all.
	  - Every call goes on to roblox-ts's watcher as well, so its service is always up to date, and the
	    proxy is the service's own program whenever this does not make it.
	  - Anything that is not the shape it expects, and anything that throws, means roblox-ts's proxy.

	It makes the proxy only when the transformer can know which files changed: when this build runs no
	transformer but this one, because it sees what it returns and not what another makes of it. Each
	build says so again, with the program it was given, because in watch mode the watcher outlives the
	build it was made in and the program it was made with.
*/
import type * as ts from "typescript";
import type { Ts } from "./diagnostics";
import { pathOf } from "./places";

/* What this needs of Node, which the package is otherwise written without. */
declare const require: { (id: string): unknown; readonly cache: Readonly<Record<string, { readonly exports: unknown } | undefined>> };
const path = require("path") as { dirname(path: string): string; join(...parts: string[]): string };

interface Watcher {
	readonly service: ts.LanguageService;
	updateFile(fileName: string, text: string): void;
}

/* roblox-ts's transformers/getPluginConfigs.js. */
interface ConfigsModule {
	getPluginConfigs(tsConfigPath: string): readonly unknown[];
}

/* One build, as its factory call saw it. */
interface Build {
	readonly ts: Ts;
	readonly program: ts.Program;
	/* Whether this transformer is the only one: whether `changed` is all that changed. */
	readonly alone: boolean;
	readonly changed: Set<string>;
}

/* What the replaced export and every factory call share: the build that is running, until its proxy is made. */
interface Hook {
	current: Build | undefined;
}

const HOOK = Symbol.for("rbxts-transformer-netweave.proxy");

function isObject(value: unknown): value is Record<PropertyKey, unknown> {
	return typeof value === "object" && value !== null;
}

/* A module roblox-ts has loaded, by its file. */
function loaded(file: string): unknown {
	return require.cache[file]?.exports;
}

function isWatcher(value: unknown): value is Watcher {
	return isObject(value) && typeof value["updateFile"] === "function" && isObject(value["service"]) && typeof value["service"]["getProgram"] === "function";
}

/* A SourceFile of a package TypeScript found twice stands for another; what a host reads is that other. */
function unredirected(file: ts.SourceFile): ts.SourceFile {
	const redirect: unknown = (file as unknown as { redirectInfo?: unknown }).redirectInfo;
	const real = isObject(redirect) ? redirect["unredirected"] : undefined;
	return isObject(real) ? (real as unknown as ts.SourceFile) : file;
}

/*
	The proxy of one build. `texts` holds the printed text of each file a transformer changed, in this
	build or in one before it that the file was last compiled in, which is the text roblox-ts's service
	has for it. `parsed` keeps what was parsed of those across builds, as the service does.
*/
function proxyOf(build: Build, texts: ReadonlyMap<string, string>, parsed: Map<string, ts.SourceFile>): ts.Program {
	const { ts, program } = build;
	const options = program.getCompilerOptions();
	const host = ts.createCompilerHost(options, true);
	const read = host.getSourceFile;
	host.getSourceFile = (fileName, language, onError, create) => {
		const old = program.getSourceFile(fileName);
		const name = old?.fileName ?? fileName;
		const text = texts.get(name);
		if (text === undefined) return old !== undefined ? unredirected(old) : read.call(host, fileName, language, onError, create);
		const version = typeof language === "object" ? language.languageVersion : language;
		const format = typeof language === "object" ? language.impliedNodeFormat : undefined;
		const kept = parsed.get(name);
		if (kept !== undefined && kept.text === text && kept.languageVersion === version && kept.impliedNodeFormat === format) return kept;
		const made = ts.createSourceFile(name, text, language, true);
		parsed.set(name, made);
		return made;
	};
	const references = program.getProjectReferences();
	return ts.createProgram({ rootNames: program.getRootFileNames(), options, host, oldProgram: program, ...(references === undefined ? {} : { projectReferences: references }) });
}

/* roblox-ts's watcher, with the proxy made here when the build allows it. */
function wrap(hook: Hook, made: Watcher): Watcher {
	const texts = new Map<string, string>();
	const parsed = new Map<string, ts.SourceFile>();
	const service: ts.LanguageService = Object.create(made.service);
	service.getProgram = () => {
		const build = hook.current;
		hook.current = undefined;
		if (build?.alone === true) {
			try {
				return proxyOf(build, texts, parsed);
			} catch {
				/* roblox-ts's own, below. */
			}
		}
		return made.service.getProgram();
	};
	return {
		service,
		updateFile(fileName, text) {
			made.updateFile(fileName, text);
			const build = hook.current;
			/*
				A file this transformer changed, or one some build gave that it cannot speak for, is the text
				it was given. One it left as it was is its program's. And between builds, roblox-ts gives the
				text of a declaration file that changed on disk, which the next program reads as well.
			*/
			if (build !== undefined && (!build.alone || build.changed.has(fileName))) texts.set(fileName, text);
			else texts.delete(fileName);
		},
	};
}

/* The hook on roblox-ts's watcher module: put there by the first build that finds the module, and found there after. */
function hookOn(module: Record<PropertyKey, unknown>): Hook | undefined {
	const found = module[HOOK];
	if (isObject(found)) return found as unknown as Hook;
	const real = module["createTransformerWatcher"];
	if (typeof real !== "function") return undefined;
	const hook: Hook = { current: undefined };
	const replaced = (program: ts.Program): unknown => {
		const made: unknown = real(program);
		return isWatcher(made) ? wrap(hook, made) : made;
	};
	module["createTransformerWatcher"] = replaced;
	if (module["createTransformerWatcher"] !== replaced) return undefined;
	Object.defineProperty(module, HOOK, { value: hook });
	return hook;
}

/* Whether the tsconfig of `program` has roblox-ts run one transformer, as roblox-ts reads it. */
function aloneIn(configs: ConfigsModule, program: ts.Program): boolean {
	const file = (program.getCompilerOptions() as { configFilePath?: unknown }).configFilePath;
	if (typeof file !== "string") return false;
	return configs.getPluginConfigs(file).length === 1;
}

/*
	Called by the factory of each build, after the versions are known to be right. What it returns is
	told of each file the transformer changes, before roblox-ts prints it; undefined when this build's
	proxy is roblox-ts's own. It never throws.
*/
export function proxyFor(ts: Ts, program: ts.Program, caller: string | undefined): ((file: ts.SourceFile) => void) | undefined {
	try {
		if (caller === undefined) return undefined;
		const folder = path.dirname(pathOf(caller));
		const watchers = loaded(path.join(folder, "createTransformerWatcher.js"));
		const configs = loaded(path.join(folder, "getPluginConfigs.js"));
		if (!isObject(watchers) || !isObject(configs) || typeof configs["getPluginConfigs"] !== "function") return undefined;
		const hook = hookOn(watchers);
		if (hook === undefined) return undefined;
		hook.current = undefined;
		const build: Build = { ts, program, alone: aloneIn(configs as unknown as ConfigsModule, program), changed: new Set() };
		hook.current = build;
		return build.alone ? file => build.changed.add(file.fileName) : undefined;
	} catch {
		return undefined;
	}
}
