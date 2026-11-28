/* How this transformer reports: one code, at a node or at no place, as an error unless it says otherwise. */
import type * as ts from "typescript";

export type Ts = typeof ts;

export const NAME = "rbxts-transformer-netweave";

/* How roblox-ts prints it: `error TS netweave: ...`, the way it prints its own as `TS roblox-ts`. */
const CODE = " netweave" as unknown as number;
/* DiagnosticCategory.Error and .Warning, which have to be known without a `ts` to read them from. */
const ERROR = 1 as ts.DiagnosticCategory.Error;
const WARNING = 0 as ts.DiagnosticCategory.Warning;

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

export function textDiagnostic(messageText: string, severity: Severity = "error"): ts.Diagnostic {
	return { category: categoryOf(severity), code: CODE, messageText, file: undefined, start: undefined, length: undefined };
}

export function nodeDiagnostic(node: ts.Node, messageText: string, severity: Severity = "error"): ts.Diagnostic {
	return {
		category: categoryOf(severity),
		code: CODE,
		messageText,
		file: node.getSourceFile(),
		start: node.getStart(),
		length: node.getWidth(),
	};
}

/* DiagnosticCategory.Message: rbxtsc prints it as `message TS netweave: ...` and counts it as nothing. */
const MESSAGE = 3 as ts.DiagnosticCategory.Message;

/* A line about `of`, placed where `of` is. */
export function noteDiagnostic(of: ts.Diagnostic, messageText: string): ts.Diagnostic {
	return { category: MESSAGE, code: CODE, messageText, file: of.file, start: of.start, length: of.length };
}

export function describe(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}
