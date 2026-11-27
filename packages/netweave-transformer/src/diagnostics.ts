/* How this transformer reports: one code, always an error, at a node or at no place. */
import type * as ts from "typescript";

export type Ts = typeof ts;

export const NAME = "rbxts-transformer-netweave";

/* How roblox-ts prints it: `error TS netweave: ...`, the way it prints its own as `TS roblox-ts`. */
const CODE = " netweave" as unknown as number;
/* DiagnosticCategory.Error, which has to be known without a `ts` to read it from. */
const ERROR = 1 as ts.DiagnosticCategory.Error;

export function textDiagnostic(messageText: string): ts.Diagnostic {
	return { category: ERROR, code: CODE, messageText, file: undefined, start: undefined, length: undefined };
}

export function nodeDiagnostic(node: ts.Node, messageText: string): ts.Diagnostic {
	return {
		category: ERROR,
		code: CODE,
		messageText,
		file: node.getSourceFile(),
		start: node.getStart(),
		length: node.getWidth(),
	};
}

export function describe(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}
