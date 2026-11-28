/*
	A line of netweave's own after an error of the program's, when that error is one of the mistakes
	netweave knows how to fix. TypeScript prints an error several lines deep, and what it means to
	netweave is often the last of them, or not in any:

	  - A key a channel or nw.configure does not have. index.d.ts refuses it in netweave's words and
	    suggests the key it is but for case; this suggests the closest by edit distance, so `rates` is
	    told of `rate`, and says it in one line.
	  - A method under `@listen` or `@handle` that TypeScript refuses (TS1241, TS1240, TS1238), when the
	    view and the method show which mistake it is: see `handlerHint`.

	Only a build that stops reads this, so a build that goes through pays nothing for it. A diagnostic
	this has nothing to say of gets nothing. The line is in the message category, so it is not one more
	error, and it is placed where the error it explains is.
*/
import type * as ts from "typescript";
import { noteDiagnostic, type Ts } from "./diagnostics";
import type { MacroUse } from "./macros";

/* The refusals of index.d.ts (`OnlyKeys`, `KnownKeys`), as their text reads. */
const CLASS_KEY = /(nw\.\w+) has no `([^`]+)`\.(?: Did you mean `[^`]+`\?)? It takes ([\w, ]+) — /;
const SETTING_KEY = /nw\.configure: no such (setting|rule|limit) `([^`]+)`\.(?: Did you mean `[^`]+`\?)? Known \1s: ([\w, ]+)/;

/* TypeScript's "Unable to resolve signature of method / property / class decorator". */
const METHOD_DECORATOR = 1241;
const PROPERTY_DECORATOR = 1240;
const CLASS_DECORATOR = 1238;

/* The edit distance of `a` and `b` where a swap of two neighbours is one edit, as `teh` for `the`. */
export function distance(a: string, b: string): number {
	const rows: number[][] = [];
	for (let i = 0; i <= a.length; i++) {
		rows.push([i]);
		for (let j = 1; j <= b.length; j++) {
			if (i === 0) {
				rows[i]![j] = j;
				continue;
			}
			const cost = a[i - 1] === b[j - 1] ? 0 : 1;
			let best = Math.min(rows[i - 1]![j]! + 1, rows[i]![j - 1]! + 1, rows[i - 1]![j - 1]! + cost);
			if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) best = Math.min(best, rows[i - 2]![j - 2]! + 1);
			rows[i]![j] = best;
		}
	}
	return rows[a.length]![b.length]!;
}

/*
	The key of `known` closest to `written`, case aside, or undefined when none is close enough to be what
	was meant: a third of the written key's letters at most, and one at least. A tie goes to the first,
	so the answer is the same every build.
*/
export function closest(written: string, known: readonly string[]): string | undefined {
	let found: string | undefined;
	let least = Math.max(1, Math.floor(written.length / 3)) + 1;
	for (const one of known) {
		const far = distance(written.toLowerCase(), one.toLowerCase());
		if (far < least) {
			found = one;
			least = far;
		}
	}
	return found;
}

function keyHint(text: string): string | undefined {
	const owned = CLASS_KEY.exec(text);
	if (owned) {
		const [, where, written, list] = owned as unknown as [string, string, string, string];
		const meant = closest(written, list.split(", "));
		return meant !== undefined ? `${where} has no \`${written}\`. Did you mean \`${meant}\`?` : `${where} has no \`${written}\`. It takes ${list}.`;
	}
	const set = SETTING_KEY.exec(text);
	if (set) {
		const [, field, written, list] = set as unknown as [string, string, string, string];
		const meant = closest(written, list.split(", "));
		return meant !== undefined
			? `nw.configure has no ${field} \`${written}\`. Did you mean \`${meant}\`?`
			: `nw.configure has no ${field} \`${written}\`. Known ${field}s: ${list}.`;
	}
	return undefined;
}

/* The mark of netweave's that a type carries, if it is one of `nw.Trusted<T>` and `nw.Untrusted<T>`. */
function markOf(ts: Ts, type: ts.Type): "trusted" | "untrusted" | undefined {
	const parts = type.isIntersection() ? type.types : [type];
	for (const part of parts) {
		const name = part.getSymbol()?.getName();
		const inNw = part.getSymbol()?.declarations?.some(one => ts.isModuleBlock(one.parent) && ts.isModuleDeclaration(one.parent.parent) && one.parent.parent.name.getText() === "nw");
		if (!inNw) continue;
		if (name === "TrustedMark") return "trusted";
		if (name === "UntrustedMark") return "untrusted";
	}
	return undefined;
}

/* Whether a type is netweave's `nw.Ctx`. */
function isCtx(ts: Ts, type: ts.Type): boolean {
	const symbol = type.getSymbol();
	return symbol?.getName() === "Ctx" && (symbol.declarations ?? []).some(one => ts.isModuleBlock(one.parent) && ts.isModuleDeclaration(one.parent.parent) && one.parent.parent.name.getText() === "nw");
}

function admitsUndefined(ts: Ts, type: ts.Type): boolean {
	const loose = ts.TypeFlags.Any | ts.TypeFlags.Unknown | ts.TypeFlags.Undefined | ts.TypeFlags.Void;
	if (type.flags & loose) return true;
	return type.isUnion() && type.types.some(one => (one.flags & loose) !== 0);
}

/* What the view hands a function given to its `listen` or `handle`, one type a parameter. */
function handedBy(ts: Ts, checker: ts.TypeChecker, view: ts.Expression, macro: string): ts.Type[] | undefined {
	const member = checker.getTypeAtLocation(view).getProperty(macro);
	if (member === undefined) return undefined;
	const [signature] = checker.getTypeOfSymbolAtLocation(member, view).getCallSignatures();
	const handler = signature?.getParameters()[0];
	if (handler === undefined) return undefined;
	const [called] = checker.getTypeOfSymbolAtLocation(handler, view).getCallSignatures();
	if (called === undefined) return undefined;
	const parameters = called.getParameters();
	if (parameters.some(one => one.valueDeclaration !== undefined && ts.isParameter(one.valueDeclaration) && one.valueDeclaration.dotDotDotToken !== undefined)) return undefined;
	return parameters.map(one => checker.getTypeOfSymbolAtLocation(one, view));
}

/*
	What a refused decorator is, said as what to write instead. Each case is one the tests name
	(tests/transformer/src/mishandled); anything else is left to TypeScript's own words.
*/
function handlerHint(ts: Ts, checker: ts.TypeChecker, code: number, use: MacroUse): string | undefined {
	const call = use.node;
	const decorator = call.parent;
	const view = call.arguments[0];
	if (!ts.isDecorator(decorator) || view === undefined) return undefined;
	const at = `@${use.macro}(${view.getText()})`;
	const target = decorator.parent;

	if (code === CLASS_DECORATOR && ts.isClassDeclaration(target)) {
		return `${at} goes on a method of the class, not on the class: move it above the method that handles ${view.getText()}.`;
	}
	if (code === PROPERTY_DECORATOR && ts.isPropertyDeclaration(target) && target.initializer !== undefined) {
		const held = target.initializer;
		if (!ts.isArrowFunction(held) && !ts.isFunctionExpression(held)) return undefined;
		return `${at} goes on a method, and \`${target.name.getText()}\` is a property that holds a function: write it as a method, ${target.name.getText()}(${held.parameters.map(one => one.getText()).join(", ")}) { ... }.`;
	}
	if (code !== METHOD_DECORATOR || !ts.isMethodDeclaration(target)) return undefined;

	const name = target.name.getText();
	const isAsync = (target.modifiers ?? []).some(one => one.kind === ts.SyntaxKind.AsyncKeyword);
	if (isAsync) {
		return use.macro === "handle"
			? `\`${name}\` is async, and what it returns is the answer itself, not a Promise of one: remove \`async\`, and answer before the method returns.`
			: `\`${name}\` is async, and a handler must not be: ctx is recycled the moment it returns. Remove \`async\`, copy the fields you need and task.spawn the rest.`;
	}

	const handed = handedBy(ts, checker, view, use.macro);
	if (handed === undefined) return undefined;
	const written = target.parameters.map(one => checker.getTypeAtLocation(one));
	const first = target.parameters[0];
	const expectsCtx = handed[0] !== undefined && isCtx(ts, handed[0]);

	if (!expectsCtx && first !== undefined && written[0] !== undefined && isCtx(ts, written[0])) {
		const rest = target.parameters.slice(1).map(one => one.getText());
		return `${view.getText()} is a client's view, and a client is handed no ctx: remove \`${first.name.getText()}\`, so the method is ${name}(${rest.join(", ")}).`;
	}
	if (target.parameters.length > handed.length) {
		const extra = target.parameters.slice(handed.length).map(one => `\`${one.name.getText()}\``);
		return `${view.getText()} hands the method ${handed.length} values and no more: remove ${extra.join(" and ")}.`;
	}

	const index = handed.length - 1;
	const expected = handed[index];
	const parameter = target.parameters[index];
	const got = written[index];
	if (expected === undefined || parameter === undefined || got === undefined || parameter.type === undefined) return undefined;
	const pname = parameter.name.getText();

	if (markOf(ts, expected) === "untrusted" && markOf(ts, got) === "trusted") {
		/* `nw.Trusted<Shot>` as `nw.Untrusted<Shot>`; a type written some other way, as the rule. */
		const annotation = parameter.type.getText();
		const wanted = /^(?:\w+\.)?Trusted</.test(annotation) ? annotation.replace(/^(\w+\.)?Trusted</, "$1Untrusted<") : "nw.Untrusted<T>";
		return (
			`${view.getText()} is a signal's view, whose payload is nw.Untrusted<T>: take \`${pname}\` as ${wanted}, ` +
			"or declare the channel with nw.command and a policy, whose handler receives nw.Trusted<T>."
		);
	}
	const isMirror = checker.getTypeAtLocation(view).getSymbol()?.getName() === "Mirror";
	if (isMirror && admitsUndefined(ts, expected) && !admitsUndefined(ts, got)) {
		return `${view.getText()} hands \`${pname}\` undefined when its subject goes away: take it as ${parameter.type.getText()} | undefined.`;
	}
	return undefined;
}

/* The line to put after each diagnostic of `originals` that netweave can say more of. */
export function hintsOf(ts: Ts, program: ts.Program, originals: readonly ts.Diagnostic[], decorators: readonly MacroUse[]): Map<ts.Diagnostic, ts.Diagnostic> {
	const hints = new Map<ts.Diagnostic, ts.Diagnostic>();
	let checker: ts.TypeChecker | undefined;
	/* Without the option every decorator is refused for that alone, which handlers.ts says (H0). */
	const decorated = program.getCompilerOptions().experimentalDecorators === true;
	for (const one of originals) {
		if (one.category !== ts.DiagnosticCategory.Error) continue;
		/*
			A line is extra, and the errors it follows are the build's answer. A throw here would reach
			applying() in index.ts, which reports the failure in place of every one of them, so a mistake
			in working out a line costs that line and nothing else.
		*/
		try {
			const key = keyHint(ts.flattenDiagnosticMessageText(one.messageText, "\n"));
			if (key !== undefined) {
				hints.set(one, noteDiagnostic(one, key, "a-key-a-channel-or-nwconfigure-does-not-have"));
				continue;
			}
			if (decorated && one.file !== undefined && one.start !== undefined && [METHOD_DECORATOR, PROPERTY_DECORATOR, CLASS_DECORATOR].includes(one.code)) {
				const start = one.start;
				const use = decorators.find(
					call => call.node.getSourceFile().fileName === one.file!.fileName && ts.isDecorator(call.node.parent) && start >= call.node.parent.getStart() && start < call.node.parent.end,
				);
				const text = use === undefined ? undefined : handlerHint(ts, (checker ??= program.getTypeChecker()), one.code, use);
				if (text !== undefined) hints.set(one, noteDiagnostic(one, text, "a-method-the-decorator-refuses"));
			}
		} catch {
			continue;
		}
	}
	return hints;
}
