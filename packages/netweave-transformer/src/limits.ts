/*
	How large each channel can be, and the unreliable channels that can be larger than an unreliable
	packet may (PLAN-M1 N2).

	netweave does not look at this when a channel is declared. It looks each time one is sent
	(Outbound.luau pushUnreliable): the whole batch of one, against `limits.unreliableBytes` or 908,
	whichever is lower, and a packet over it is not sent and is reported at the `send` stage. Roblox
	would drop it without a word. So a channel that can be too large works until the day a value is,
	and this says so when the game is built.

	Only what the build can read is judged: `unreliable: true` written out, a schema static.ts can
	read, and a limit that is a number where a module configures at load. Anything else is left to the
	runtime, which still checks every send.
*/
import type * as ts from "typescript";
import { nodeDiagnostic } from "./diagnostics";
import { shortOf } from "./places";
import type { Channel, Class, Configured, Declared, Model, Reader, Side } from "./program";
import { layoutOf, packetOf, Unsized, type Layout } from "./sizes";
import type { Schemas } from "./static";

/* Roblox's own ceiling on an unreliable payload, which `limits.unreliableBytes` can only lower: Outbound.luau. */
const UNRELIABLE_CEILING = 908;

/* The classes that may be unreliable, and the side that sends each. */
const SENDER: Partial<Record<Class, Side>> = { intent: "client", signal: "client", state: "server", event: "server" };

/* A channel as the build measures it. */
export interface Measured {
	/* `combat.fire`, as the runtime names it. */
	readonly name: string;
	readonly klass: Class | undefined;
	/* Its wire id: its place among every channel of the program, in name order. */
	readonly id: number;
	/* Whether `id` is the id, or the least it can be because some declaration could not be read. */
	readonly exact: boolean;
	/* What `unreliable` is, when the declaration writes it out. */
	readonly unreliable: boolean | undefined;
	/* The layouts `nw.signature()` prints for it, each where its schema could be read. */
	readonly layouts: { data?: Layout; returns?: Layout; subject?: Layout };
	readonly channel: Channel;
	readonly declared: Declared;
}

/* Name order as Luau's `table.sort` has it: by byte, which for UTF-8 is by code point. */
function byBytes(a: string, b: string): number {
	const left = Array.from(a, one => one.codePointAt(0)!);
	const right = Array.from(b, one => one.codePointAt(0)!);
	for (let index = 0; index < Math.min(left.length, right.length); index++) {
		if (left[index] !== right[index]) return left[index]! - right[index]!;
	}
	return left.length - right.length;
}

export function measure(reader: Reader, model: Model, schemas: Schemas): Measured[] {
	const ts = reader.ts;
	const named = model.declared.filter(one => one.name !== undefined);
	const names = named.flatMap(one => one.channels.map(channel => `${one.name}.${channel.key}`)).sort(byBytes);
	const exact = model.strays.length === 0 && model.declared.every(one => one.name !== undefined && one.complete);

	const layout = (expression: ts.Expression | undefined): Layout | undefined => {
		const schema = expression === undefined ? undefined : schemas.of(expression);
		if (schema === undefined) return undefined;
		try {
			return layoutOf(schema);
		} catch (error) {
			if (error instanceof Unsized) return undefined;
			throw error;
		}
	};
	const flag = (expression: ts.Expression | undefined): boolean | undefined => {
		if (expression === undefined) return false;
		const value = reader.resolve(expression);
		if (value.kind === ts.SyntaxKind.TrueKeyword) return true;
		if (value.kind === ts.SyntaxKind.FalseKeyword) return false;
		const said = reader.checker.typeToString(reader.checker.getTypeAtLocation(value));
		return said === "true" ? true : said === "false" ? false : undefined;
	};

	const found: Measured[] = [];
	for (const declared of named) {
		for (const channel of declared.channels) {
			const name = `${declared.name}.${channel.key}`;
			const spec = channel.spec;
			const layouts: Measured["layouts"] = {};
			/* A query's request is its `args`, and the runtime calls that layout `data` like any other. */
			const data = spec === undefined ? undefined : layout(spec.get(channel.klass === "query" ? "args" : "data"));
			const returns = spec === undefined || channel.klass !== "query" ? undefined : layout(spec.get("returns"));
			const subject = spec === undefined || channel.klass !== "replicate" ? undefined : layout(spec.get("subject"));
			if (data !== undefined) layouts.data = data;
			if (returns !== undefined) layouts.returns = returns;
			if (subject !== undefined) layouts.subject = subject;
			found.push({
				name,
				klass: channel.klass,
				id: names.indexOf(name) + 1,
				exact,
				unreliable: spec === undefined ? undefined : flag(spec.get("unreliable")),
				layouts,
				channel,
				declared,
			});
		}
	}
	return found;
}

/*
	The most an unreliable packet may be on a side, as far as the build can read it: what the modules
	that configure at load set `limits.unreliableBytes` to, the last of them deciding, and 908 wherever
	one of them says it in a way the build cannot read.
*/
function limitOf(reader: Reader, calls: readonly Configured[]): { limit: number; from: ts.SourceFile | undefined } {
	let limit = UNRELIABLE_CEILING;
	let from: ts.SourceFile | undefined;
	for (const { call, file } of calls) {
		const settings = call.arguments[0] === undefined ? undefined : reader.fields(call.arguments[0]);
		const limits = settings?.get("limits");
		if (settings !== undefined && limits === undefined) continue;
		const given = limits === undefined ? undefined : reader.fields(limits);
		const bytes = given?.get("unreliableBytes");
		if (given !== undefined && bytes === undefined) continue;
		const value = bytes === undefined ? undefined : reader.number(bytes);
		const read = value !== undefined && value < UNRELIABLE_CEILING;
		limit = read ? value : UNRELIABLE_CEILING;
		from = read ? file : undefined;
	}
	return { limit, from };
}

export function checkLimits(program: ts.Program, reader: Reader, measured: readonly Measured[], configuring: Record<Side, Configured[]>): ts.Diagnostic[] {
	const diagnostics: ts.Diagnostic[] = [];
	const limits: Record<Side, { limit: number; from: ts.SourceFile | undefined }> = {
		server: limitOf(reader, configuring.server),
		client: limitOf(reader, configuring.client),
	};
	for (const one of measured) {
		const sender = one.klass === undefined ? undefined : SENDER[one.klass];
		const data = one.layouts.data;
		if (sender === undefined || one.unreliable !== true || data === undefined) continue;
		const { limit, from } = limits[sender];
		const packet = packetOf(data, one.id);
		if (packet <= limit) continue;
		const set = from === undefined ? "" : `, which ${shortOf(program, from)} sets as limits.unreliableBytes`;
		const unbounded = data.reach >= 65535 ? " Something in it has no upper bound: a string, a buffer, an array or a map." : "";
		diagnostics.push(
			nodeDiagnostic(
				one.channel.at,
				`${one.name} is unreliable and a value of it can be ${packet} bytes on the wire, over the ${limit} an unreliable packet may be${set}. ` +
					`netweave does not send a packet over the limit.${unbounded} Bound what it carries, as in nw.Str<0, 64> and nw.List<T, 0, 8>, or leave unreliable out`,
				"an-unreliable-channel-that-can-be-too-large",
			),
		);
	}
	return diagnostics;
}
