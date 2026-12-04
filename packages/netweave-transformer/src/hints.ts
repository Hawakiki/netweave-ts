/*
	A line of netweave's own after an error of the program's, when that error is one of the mistakes
	netweave knows how to fix. TypeScript prints an error several lines deep, and what it means to
	netweave is often the last of them, or not in any:

	  - A key a channel or nw.configure does not have. index.d.ts refuses it in netweave's words and
	    suggests the key it is but for case; this suggests the closest by edit distance, so `rates` is
	    told of `rate`, and says it in one line.
	  - A method under `@listen` or `@handle` that TypeScript refuses (TS1241, TS1240, TS1238), when the
	    view and the method show which mistake it is: see `handlerHint`.
	  - A channel declared without a key its class needs (TS2345). TypeScript names the key on the second
	    line, between two types written out in full; this says which class needs it and what it is.
	  - A key of a channel or of nw.configure whose value is of the wrong kind, a string where a number
	    goes (TS2322 at the key, or TS2345 when the spec is passed in a variable). The types TypeScript
	    names are index.d.ts's own; this names the key, the kind it takes and the kind that was written.

	The last two read the class and the key off the call the error is in, `nw.command({ ... })` or
	`nw.configure({ ... })`, and say nothing of an error anywhere else (PLAN-M4 D-7).

	Only a build that stops reads this, so a build that goes through pays nothing for it. A diagnostic
	this has nothing to say of gets nothing. The line is in the message category, so it is not one more
	error, and it is placed where the error it explains is.
*/
import type * as ts from "typescript";
import { noteDiagnostic, type Ts } from "./diagnostics";
import type { MacroUse } from "./macros";
import { CLASSES, Reader, type Class } from "./program";

/* The refusals of index.d.ts (`OnlyKeys`, `KnownKeys`), as their text reads. */
const CLASS_KEY = /(nw\.\w+) has no `([^`]+)`\.(?: Did you mean `[^`]+`\?)? It takes ([\w, ]+) — /;
const SETTING_KEY = /nw\.configure: no such (setting|rule|limit) `([^`]+)`\.(?: Did you mean `[^`]+`\?)? Known \1s: ([\w, ]+)/;

/* TypeScript's "Unable to resolve signature of method / property / class decorator". */
const METHOD_DECORATOR = 1241;
const PROPERTY_DECORATOR = 1240;
const CLASS_DECORATOR = 1238;

/* "Argument of type ... is not assignable to parameter of type ...", and "Type ... is not assignable to type ...". */
const ARGUMENT = 2345;
const ASSIGNED = 2322;
/* The second line of an argument that lacks one key of its parameter's, and of one that lacks several. */
const LACKS_ONE = /^Property '([^']+)' is missing in type '.*' but required in type '.*'\.$/;
const LACKS_SOME = /^Type '.*' is missing the following properties from type '.*': (.+)$/;
/* The line of a chain that goes into a key, on the way to the value that does not fit. */
const INTO_KEY = /^Types of property '([^']+)' are incompatible\.$/;

/*
	The keys a class has to be given, in the order its refusal of an unknown key lists what it takes
	(index.d.ts `CommandTakes` and the rest). `node tools/check-transformer.mjs contract` holds this
	and KINDS to the specs of index.d.ts, both ways.
*/
export const NEEDS = {
	command: ["data", "rate", "authorize"],
	intent: ["data", "rate"],
	signal: ["data", "rate"],
	query: ["args", "returns", "rate", "timeout", "authorize"],
	state: ["data", "audience"],
	event: ["data", "audience"],
	replicate: ["subject", "data", "audience", "store"],
} as const satisfies Readonly<Record<Class, readonly string[]>>;

type Needed = (typeof NEEDS)[Class][number];
const needsOf = (where: Class): readonly Needed[] => NEEDS[where];

/* What each of those keys is, in the words of the tutorial (Steps 2, 6 and 7). */
const WHAT: Readonly<Record<Needed, string>> = {
	data: "the schema of the value it carries",
	args: "the schema of what the client asks",
	returns: "the schema of what the server answers",
	subject: "the schema of the key, and the client keeps one value for each key",
	rate: "how many times a second one player may send it",
	timeout: "how many seconds the client waits for the answer",
	authorize: "who may send it, as a policy made with nw.policy",
	audience: "which players it reaches, as in nw.audience.everyone",
	store: "where the values are, as in nw.store.of(map)",
};

/*
	The kind of value a key takes, for the kinds that can be said in a word. A key that takes a schema, a
	policy, an audience or a store is not here: TypeScript's error for one of those names two types the
	game wrote, and which of them is wrong is not for this to say.
*/
type Kind = "number" | "boolean" | "severity" | "rules" | "limits";

/* The keys of each class that take a number or a boolean. A key the class forbids has netweave's own refusal. */
export const KINDS: Readonly<Record<Class, Readonly<Record<string, "number" | "boolean">>>> = {
	command: { rate: "number", burst: "number", maxBytes: "number" },
	intent: { rate: "number", burst: "number", maxBytes: "number", unreliable: "boolean" },
	signal: { rate: "number", burst: "number", maxBytes: "number", unreliable: "boolean" },
	query: { rate: "number", burst: "number", maxBytes: "number", timeout: "number" },
	state: { unreliable: "boolean" },
	event: { unreliable: "boolean" },
	replicate: {},
};

/* What nw.configure takes: every rule a severity, every limit a number. */
export const SETTINGS: Readonly<Record<string, Kind>> = { rules: "rules", limits: "limits", contextGuard: "boolean" };
export const SEVERITIES: readonly string[] = ["off", "warn", "error"];

/* How a kind is said after "takes `key` as". */
const AS: Readonly<Record<Kind, string>> = {
	number: "a number",
	boolean: "a boolean",
	severity: '"off", "warn" or "error"',
	rules: 'an object such as { parse: "warn" }',
	limits: "an object such as { queueCapacity: 512 }",
};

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

type Where = Class | "configure";

/*
	Where an error is in a declaration: the call it is in, the keys from the call's argument down to the
	key the error is at, which are none when it is at the argument itself, and what is written there.
*/
interface Place {
	readonly where: Where;
	readonly path: readonly string[];
	readonly value: ts.Node;
}

/* The innermost node that is exactly the text an error marks. */
function nodeAt(ts: Ts, file: ts.SourceFile, start: number, length: number): ts.Node | undefined {
	let found: ts.Node | undefined;
	const visit = (node: ts.Node): void => {
		if (start < node.pos || start + length > node.end) return;
		if (node.getStart(file) === start && node.end === start + length) found = node;
		ts.forEachChild(node, visit);
	};
	visit(file);
	return found;
}

/*
	Read off the syntax, and only in the forms a declaration is written in: the error is at the first
	argument of `nw.<class>(...)` or `nw.configure(...)`, at a key of the object written there, or at a
	key of the object written as `rules` or `limits` there. Anything else is no place of a declaration.
*/
function placeOf(ts: Ts, reader: Reader, file: ts.SourceFile, start: number, length: number): Place | undefined {
	const node = nodeAt(ts, file, start, length);
	if (node === undefined) return undefined;
	const calledWith = (argument: ts.Node): Where | undefined => {
		const call = argument.parent;
		if (!ts.isCallExpression(call) || call.arguments[0] !== argument) return undefined;
		const member = reader.member(call.expression);
		if (member === "configure") return member;
		return CLASSES.find(one => one === member);
	};
	const named = (name: ts.Node): name is ts.Identifier | ts.StringLiteral => ts.isIdentifier(name) || ts.isStringLiteral(name);

	const assignment = node.parent;
	if ((ts.isPropertyAssignment(assignment) || ts.isShorthandPropertyAssignment(assignment)) && assignment.name === node && named(node)) {
		const value = ts.isPropertyAssignment(assignment) ? assignment.initializer : node;
		const written = assignment.parent;
		const direct = calledWith(written);
		if (direct !== undefined) return { where: direct, path: [node.text], value };
		const outer = written.parent;
		if (!ts.isPropertyAssignment(outer) || outer.initializer !== written || !named(outer.name)) return undefined;
		return calledWith(outer.parent) === "configure" ? { where: "configure", path: [outer.name.text, node.text], value } : undefined;
	}
	const where = calledWith(node);
	return where === undefined ? undefined : { where, path: [], value: node };
}

/*
	The lines of a chain that says one thing at each depth, the first line first. A chain that branches,
	as "No overload matches this call" does, is not one this reads.
*/
function spineOf(text: string | ts.DiagnosticMessageChain): string[] | undefined {
	const lines: string[] = [];
	let at: string | ts.DiagnosticMessageChain | undefined = text;
	while (at !== undefined) {
		if (typeof at === "string") {
			lines.push(at);
			break;
		}
		lines.push(at.messageText);
		if (at.next !== undefined && at.next.length > 1) return undefined;
		at = at.next?.[0];
	}
	return lines;
}

/* `a`, `b` and `c`. */
function listed(keys: readonly string[]): string {
	const quoted = keys.map(key => `\`${key}\``);
	return quoted.length === 1 ? quoted[0]! : `${quoted.slice(0, -1).join(", ")} and ${quoted.at(-1)}`;
}

/*
	A channel declared without what its class needs. The keys are the ones of NEEDS that the argument
	does not have, and a line is given only when TypeScript's second line names the same ones. One key
	is one line; several are named on the line and said one a line under it.
*/
function neededHint(checker: ts.TypeChecker, place: Place, lines: readonly string[]): { text: string; notes: string[] } | undefined {
	if (place.where === "configure" || place.path.length > 0) return undefined;
	const second = lines[1] ?? "";
	const named = LACKS_ONE.exec(second)?.[1] ?? LACKS_SOME.exec(second)?.[1];
	if (named === undefined) return undefined;
	const type = checker.getTypeAtLocation(place.value);
	const missing = needsOf(place.where).filter(key => type.getProperty(key) === undefined);
	const said = named.split(", ");
	if (missing.length === 0 || said.length !== missing.length || missing.some(key => !said.includes(key))) return undefined;
	const [only] = missing;
	if (missing.length === 1 && only !== undefined) return { text: `nw.${place.where} needs \`${only}\`: ${WHAT[only]}`, notes: [] };
	return { text: `nw.${place.where} needs ${listed(missing)}`, notes: missing.map(key => `\`${key}\`: ${WHAT[key]}`) };
}

/* The kind a key takes, by the keys that lead to it. */
function kindAt(where: Where, path: readonly string[]): Kind | undefined {
	const [first, second] = path;
	if (first === undefined || path.length > 2) return undefined;
	if (where !== "configure") return second === undefined ? KINDS[where][first] : undefined;
	const setting = Object.hasOwn(SETTINGS, first) ? SETTINGS[first] : undefined;
	if (second === undefined) return setting;
	return setting === "rules" ? "severity" : setting === "limits" ? "number" : undefined;
}

const partsOf = (type: ts.Type): readonly ts.Type[] => (type.isUnion() ? type.types : [type]);

/* Whether a value of `type` is of `kind`. An object is one of rules or of limits, whatever its keys are. */
function fits(ts: Ts, type: ts.Type, kind: Kind, optional: boolean): boolean {
	if (type.flags & ts.TypeFlags.Any) return true;
	return partsOf(type).every(part => {
		if (part.flags & ts.TypeFlags.Undefined) return optional;
		if (kind === "number") return (part.flags & ts.TypeFlags.NumberLike) !== 0;
		if (kind === "boolean") return (part.flags & ts.TypeFlags.BooleanLike) !== 0;
		if (kind === "severity") return part.isStringLiteral() && SEVERITIES.includes(part.value);
		return (part.flags & ts.TypeFlags.Object) !== 0;
	});
}

/* The kind a value was written as, when all of its type is the one kind: a string for "60" and for string. */
function writtenAs(ts: Ts, type: ts.Type): string | undefined {
	const parts = partsOf(type);
	if (parts.every(part => part.flags & ts.TypeFlags.StringLike)) return "a string";
	if (parts.every(part => part.flags & ts.TypeFlags.NumberLike)) return "a number";
	if (parts.every(part => part.flags & ts.TypeFlags.BooleanLike)) return "a boolean";
	return parts.every(part => part.flags & ts.TypeFlags.Undefined) ? "undefined" : undefined;
}

/*
	A key whose value is of the wrong kind. The key is the one the error is at, or, when the error is
	at a value written somewhere else, a variable, the key TypeScript's chain goes into from there.
	The line is given only when this knows the kind that key takes, and the type of what was written
	there is not of it: so an error about something else in the same place gets none.
*/
function kindHint(ts: Ts, checker: ts.TypeChecker, place: Place, code: number, lines: readonly string[]): string | undefined {
	const into = lines.flatMap(line => INTO_KEY.exec(line)?.[1] ?? []);
	if (code === ARGUMENT ? place.path.length > 0 || into.length === 0 : place.path.length === 0) return undefined;
	const path = [...place.path, ...into];
	const kind = kindAt(place.where, path);
	if (kind === undefined) return undefined;

	let type = checker.getTypeAtLocation(place.value);
	for (const key of into) {
		const member = checker.getNonNullableType(type).getProperty(key);
		if (member === undefined) return undefined;
		type = checker.getTypeOfSymbolAtLocation(member, place.value);
	}
	const optional = place.where === "configure" || !needsOf(place.where).some(key => key === path[0]);
	if (fits(ts, type, kind, optional)) return undefined;

	/* `"loud"` is a string, and so is each of the three it is not: saying so would say nothing. */
	const literal = kind === "severity" && partsOf(type).every(part => part.isStringLiteral());
	const written = literal ? undefined : writtenAs(ts, type);
	const key = path.join(".");
	return written === undefined ? `nw.${place.where} takes \`${key}\` as ${AS[kind]}` : `nw.${place.where} takes \`${key}\` as ${AS[kind]}, and this is ${written}`;
}

/* The line to put after each diagnostic of `originals` that netweave can say more of. */
export function hintsOf(ts: Ts, program: ts.Program, originals: readonly ts.Diagnostic[], decorators: readonly MacroUse[]): Map<ts.Diagnostic, ts.Diagnostic> {
	const hints = new Map<ts.Diagnostic, ts.Diagnostic>();
	let checker: ts.TypeChecker | undefined;
	let reader: Reader | undefined;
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
				hints.set(one, noteDiagnostic(one, key, "unknown-key"));
				continue;
			}
			if (one.file !== undefined && one.start !== undefined && one.length !== undefined && (one.code === ARGUMENT || one.code === ASSIGNED)) {
				const lines = spineOf(one.messageText);
				checker ??= program.getTypeChecker();
				reader ??= new Reader(ts, checker, program.getSourceFiles().filter(file => !file.isDeclarationFile));
				const place = lines === undefined ? undefined : placeOf(ts, reader, one.file, one.start, one.length);
				if (lines === undefined || place === undefined) continue;
				const needed = one.code === ARGUMENT ? neededHint(checker, place, lines) : undefined;
				if (needed !== undefined) {
					hints.set(one, noteDiagnostic(one, needed.text, "missing-key", { notes: needed.notes }));
					continue;
				}
				const kind = kindHint(ts, checker, place, one.code, lines);
				if (kind !== undefined) hints.set(one, noteDiagnostic(one, kind, "wrong-kind"));
				continue;
			}
			if (decorated && one.file !== undefined && one.start !== undefined && [METHOD_DECORATOR, PROPERTY_DECORATOR, CLASS_DECORATOR].includes(one.code)) {
				const start = one.start;
				const use = decorators.find(
					call => call.node.getSourceFile().fileName === one.file!.fileName && ts.isDecorator(call.node.parent) && start >= call.node.parent.getStart() && start < call.node.parent.end,
				);
				const text = use === undefined ? undefined : handlerHint(ts, (checker ??= program.getTypeChecker()), one.code, use);
				if (text !== undefined) hints.set(one, noteDiagnostic(one, text, "refused-method"));
			}
		} catch {
			continue;
		}
	}
	return hints;
}
