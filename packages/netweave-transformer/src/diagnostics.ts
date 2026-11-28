/*
	How this transformer reports: one code, at a node or at no place, as an error unless it says otherwise,
	and with a link to the section of docs/reference/build-diagnostics.md that explains it.
*/
import type * as ts from "typescript";

export type Ts = typeof ts;

export const NAME = "rbxts-transformer-netweave";

/* How roblox-ts prints it: `error TS netweave: ...`, the way it prints its own as `TS roblox-ts`. */
const CODE = " netweave" as unknown as number;
/* DiagnosticCategory.Error and .Warning, which have to be known without a `ts` to read them from. */
const ERROR = 1 as ts.DiagnosticCategory.Error;
const WARNING = 0 as ts.DiagnosticCategory.Warning;

/*
	The page on main, not at a tag: there is no tag of a release yet, and a link to one that is not
	there is a 404. So the page can be ahead of the version a build runs (docs/development.md).
*/
const PAGE = "https://github.com/Hawakiki/netweave-ts/blob/main/docs/reference/build-diagnostics.md";

/*
	The sections of that page a diagnostic links to, as GitHub makes the anchor of a heading.
	`node tools/check-docs.mjs reference` holds each link to a heading of the page, and the link of a
	message to the section that lists it.
*/
export type Section =
	| "the-wrong-typescript-or-roblox-ts"
	| "the-wrong-rbxtsnetweave"
	| "the-plugins-entry"
	| "the-rojo-project"
	| "an-incremental-build"
	| "a-script-left-behind-in-watch-mode"
	| "the-transformer-itself-failed"
	| "macros"
	| "schemat-a-type-with-no-schema"
	| "where-a-namespace-is-declared"
	| "where-netweave-is-configured"
	| "an-unreliable-channel-that-can-be-too-large"
	| "a-channel-the-program-does-not-use-from-both-ends"
	| "the-option"
	| "where-a-decorator-goes"
	| "one-handler-for-a-channel"
	| "the-constructor"
	| "a-class-nothing-constructs"
	| "a-key-a-channel-or-nwconfigure-does-not-have"
	| "a-method-the-decorator-refuses";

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

/*
	The text, and the link on the line under it. TypeScript prints the next of a chain indented under
	the first line, so the first line stays the message alone, which the tests and the page compare.
*/
function linked(category: ts.DiagnosticCategory, text: string, section: Section): ts.DiagnosticMessageChain {
	return { messageText: text, category, code: CODE, next: [{ messageText: `see ${PAGE}#${section}`, category, code: CODE }] };
}

export function textDiagnostic(messageText: string, section: Section, severity: Severity = "error"): ts.Diagnostic {
	const category = categoryOf(severity);
	return { category, code: CODE, messageText: linked(category, messageText, section), file: undefined, start: undefined, length: undefined };
}

export function nodeDiagnostic(node: ts.Node, messageText: string, section: Section, severity: Severity = "error"): ts.Diagnostic {
	const category = categoryOf(severity);
	return {
		category,
		code: CODE,
		messageText: linked(category, messageText, section),
		file: node.getSourceFile(),
		start: node.getStart(),
		length: node.getWidth(),
	};
}

/* DiagnosticCategory.Message: rbxtsc prints it as `message TS netweave: ...` and counts it as nothing. */
const MESSAGE = 3 as ts.DiagnosticCategory.Message;

/* A line about `of`, placed where `of` is. */
export function noteDiagnostic(of: ts.Diagnostic, messageText: string, section: Section): ts.Diagnostic {
	return { category: MESSAGE, code: CODE, messageText: linked(MESSAGE, messageText, section), file: of.file, start: of.start, length: of.length };
}

export function describe(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}
