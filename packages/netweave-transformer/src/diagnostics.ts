/*
	How this transformer reports: one code, at a node or at no place, as an error unless it says otherwise.
	Under the message come the lines that add to it, then a link to the section of
	docs/reference/build-diagnostics.md that explains it. Another place the message speaks of goes with
	it as related information, which rbxtsc prints as a second code frame.
*/
import type * as ts from "typescript";

export type Ts = typeof ts;

export const NAME = "rbxts-transformer-netweave";

/* How roblox-ts prints it: `error TS netweave: ...`, the way it prints its own as `TS roblox-ts`. */
const CODE = " netweave" as unknown as number;
/* DiagnosticCategory.Error and .Warning, which have to be known without a `ts` to read them from. */
const ERROR = 1 as ts.DiagnosticCategory.Error;
const WARNING = 0 as ts.DiagnosticCategory.Warning;
/* DiagnosticCategory.Message: rbxtsc prints it as `message TS netweave: ...` and counts it as nothing. */
const MESSAGE = 3 as ts.DiagnosticCategory.Message;

/* The one name of Node's CommonJS module wrapper this reads, as node.d.ts has `__dirname`. */
declare const require: (id: string) => unknown;

const REPOSITORY = "https://github.com/Hawakiki/netweave-ts";
const FILE = "docs/reference/build-diagnostics.md";

/*
	The page at the tag of this package's own version, `v<version>`, so that a link opens the page as
	it was when this transformer was released. The tag is pushed with every release
	(docs/development.md), and a release whose tag was not pushed has links that are a 404. Only a
	package.json that cannot be read, or that has no version, leaves the link on main.
*/
function pageOf(): string {
	let version: unknown;
	try {
		version = (require("../package.json") as { version?: unknown }).version;
	} catch {
		version = undefined;
	}
	const tag = typeof version === "string" && /^\d+\.\d+\.\d+/.test(version) ? `v${version}` : "main";
	return `${REPOSITORY}/blob/${tag}/${FILE}`;
}
const PAGE = pageOf();

/*
	The sections of that page a diagnostic links to, each by the `<a id="...">` above its heading. An id
	stays when the heading is worded again, so a link of an older release keeps its place.
	`node tools/check-docs.mjs reference` holds each link to one of those ids, and the id to the section
	that lists the message.
*/
export type Section =
	| "wrong-compiler"
	| "wrong-netweave"
	| "plugins-entry"
	| "rojo-project"
	| "incremental-build"
	| "stale-script"
	| "transformer-failure"
	| "macro-use"
	| "no-schema"
	| "namespace-place"
	| "configure-place"
	| "unreliable-size"
	| "costless-element"
	| "map-key"
	| "map-count"
	| "unused-channel"
	| "experimental-decorators"
	| "decorator-place"
	| "one-handler"
	| "handler-constructor"
	| "unconstructed-class"
	| "unknown-key"
	| "missing-key"
	| "wrong-kind"
	| "refused-method";

/*
	An error stops the build. A warning is printed and the build goes on: roblox-ts stops for the error
	category alone (PLAN-M1 Phase 3, measured). The suggestion category is never used, because rbxtsc
	dies printing one.
*/
export type Severity = "error" | "warn";

const categoryOf = (severity: Severity) => (severity === "error" ? ERROR : WARNING);

export function isError(diagnostic: ts.Diagnostic): boolean {
	return diagnostic.category === ERROR;
}

/* Another place a diagnostic speaks of: what is written there, and a few words that say what it is. */
export interface Related {
	readonly node: ts.Node;
	readonly text: string;
}

/*
	What a diagnostic has besides its message (PLAN-M4 D-1, D-5). `notes` are lines under the message and
	above the link. `related` are the other places, which stay in the sentence as well, for a log or a
	tool that shows no related information.
*/
export interface More {
	readonly notes?: readonly string[];
	readonly related?: readonly Related[];
}

/* Lines for the first diagnostic that asks for them, and none for any after it. */
export function once(...lines: string[]): () => readonly string[] {
	let told = false;
	return () => {
		if (told) return [];
		told = true;
		return lines;
	};
}

/*
	The text, the notes under it, and the link on the last line. TypeScript prints the next of a chain
	indented under the first line, each on a line of its own with its spaces kept, so the first line
	stays the message alone, which the tests and the page compare.
*/
function linked(category: ts.DiagnosticCategory, text: string, section: Section, notes: readonly string[] = []): ts.DiagnosticMessageChain {
	const line = (messageText: string): ts.DiagnosticMessageChain => ({ messageText, category, code: CODE });
	return { ...line(text), next: [...notes.map(line), line(`see ${PAGE}#${section}`)] };
}

/* The related information of a diagnostic, when it speaks of other places. */
function relatedTo(related: readonly Related[] | undefined): Pick<ts.Diagnostic, "relatedInformation"> {
	if (related === undefined || related.length === 0) return {};
	return {
		relatedInformation: related.map(one => ({
			category: MESSAGE,
			code: CODE,
			messageText: one.text,
			file: one.node.getSourceFile(),
			start: one.node.getStart(),
			length: one.node.getWidth(),
		})),
	};
}

export function textDiagnostic(messageText: string, section: Section, severity: Severity = "error", more: More = {}): ts.Diagnostic {
	const category = categoryOf(severity);
	return { category, code: CODE, messageText: linked(category, messageText, section, more.notes), file: undefined, start: undefined, length: undefined, ...relatedTo(more.related) };
}

export function nodeDiagnostic(node: ts.Node, messageText: string, section: Section, severity: Severity = "error", more: More = {}): ts.Diagnostic {
	const category = categoryOf(severity);
	return {
		category,
		code: CODE,
		messageText: linked(category, messageText, section, more.notes),
		file: node.getSourceFile(),
		start: node.getStart(),
		length: node.getWidth(),
		...relatedTo(more.related),
	};
}

/* A line about `of`, placed where `of` is, with the lines that add to it under it. */
export function noteDiagnostic(of: ts.Diagnostic, messageText: string, section: Section, more: Pick<More, "notes"> = {}): ts.Diagnostic {
	return { category: MESSAGE, code: CODE, messageText: linked(MESSAGE, messageText, section, more.notes), file: of.file, start: of.start, length: of.length };
}

export function describe(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}
