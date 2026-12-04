/*
	The decorators of @rbxts/netweave/macros that attach a method to a channel, and what each compiles
	to (PLAN-M2).

	    @listen(combat.server.fire)
	    private fire(ctx: nw.Ctx, shot: nw.Trusted<Shot>) { ... }

	becomes the call a game would have written by hand, inside the class that has the method:

	    combat.server.fire.listen((ctx, shot) => this.fire(ctx, shot));

	at the end of the constructor, or for a `static` method in a `static { }` block that is the class's
	last member. Nothing else is written, and nothing is left at run time that says a decorator was there
	(D-1). It stays inside the class because that is the one place the method can always be called from,
	`private` or not: roblox-ts checks what this prints, and an error there is reported at a line the
	game never wrote.

	The runtime gives a channel one handler and no way to take it off, and hands over what was waiting
	the moment one attaches. So what cannot be made right by where the call goes is refused:

	  H0  a decorator in a build that does not have `experimentalDecorators`
	  H1  a decorator where this cannot write the call: not on a method of a named class, a view that is
	      not a name and its properties, a rest parameter
	  H2  a channel with two handlers, of which the second to attach would raise
	  H3  a constructor that returns before its end, where its handlers attach, and a class that extends
	      one whose handlers attach before the fields of the class that extends it are there
	  H4  a view whose first name means something else inside the constructor
	  H5  a class whose handlers attach when it is constructed, and which nothing constructs (a warning)

	Where the program already has an error inside a decorator, that error is the one the build reports
	(PLAN-M1 D-7): TypeScript refuses a decorator on a property or a class by itself.
*/
import type * as ts from "typescript";
import { nodeDiagnostic, textDiagnostic, type Severity, type Ts } from "./diagnostics";
import { MACROS_MODULE, type MacroUse } from "./macros";
import { shortOf } from "./places";
import type { Channel, Declared, Model, Reader } from "./program";

/* One decorator this compiles. */
export interface Bound {
	/* "listen" or "handle": the method of the view it becomes a call of. */
	readonly macro: string;
	readonly decorator: ts.Decorator;
	/* The view, as it is written. */
	readonly view: ts.Expression;
	readonly method: ts.MethodDeclaration;
	readonly klass: ts.ClassDeclaration;
	/* A `static` method, which attaches when its class is defined and not when it is constructed. */
	readonly fixed: boolean;
}

/* What one file becomes: the decorators gone, and each class with the calls they stood for. */
export interface HandlerPlan {
	readonly removed: ReadonlySet<ts.Node>;
	readonly classes: ReadonlyMap<ts.Node, readonly Bound[]>;
}

export interface Handlers {
	readonly diagnostics: ts.Diagnostic[];
	readonly bound: readonly Bound[];
	readonly plans: Map<string, HandlerPlan>;
}

const lineOf = (node: ts.Node): number => node.getSourceFile().getLineAndCharacterOfPosition(node.getStart()).line + 1;

/* `combat.server.fire`: a name and its properties, which means the same wherever it is written again. */
function rootOf(ts: Ts, view: ts.Expression): ts.Identifier | undefined {
	let current = view;
	while (ts.isPropertyAccessExpression(current) && current.questionDotToken === undefined && ts.isIdentifier(current.name)) current = current.expression;
	return ts.isIdentifier(current) ? current : undefined;
}

function constructorOf(ts: Ts, klass: ts.ClassLikeDeclaration): ts.ConstructorDeclaration | undefined {
	return klass.members.find((member): member is ts.ConstructorDeclaration => ts.isConstructorDeclaration(member) && member.body !== undefined);
}

function baseOf(ts: Ts, klass: ts.ClassLikeDeclaration): ts.ExpressionWithTypeArguments | undefined {
	return klass.heritageClauses?.find(clause => clause.token === ts.SyntaxKind.ExtendsKeyword)?.types[0];
}

/* What a decorator is on, for a message. */
function kindOf(ts: Ts, node: ts.Node): string {
	if (ts.isPropertyDeclaration(node)) return "a property";
	if (ts.isAccessor(node)) return "an accessor";
	if (ts.isClassLike(node)) return "a class";
	if (ts.isParameter(node)) return "a parameter";
	return "not one";
}

export function compileHandlers(ts: Ts, program: ts.Program, files: readonly ts.SourceFile[], uses: readonly MacroUse[], originals: readonly ts.Diagnostic[]): Handlers {
	const diagnostics: ts.Diagnostic[] = [];
	const bound: Bound[] = [];
	const plans = new Map<string, HandlerPlan>();
	if (uses.length === 0) return { diagnostics, bound, plans };
	const checker = program.getTypeChecker();

	// H0 ---------------------------------------------------------------------------------------------

	if (program.getCompilerOptions().experimentalDecorators !== true) {
		/* Every decorator has an error of TypeScript's own by now, which says nothing of the option. */
		diagnostics.push(
			textDiagnostic(
				`@listen and @handle of ${MACROS_MODULE} need "experimentalDecorators": true in compilerOptions of tsconfig.json: ` +
					"roblox-ts compiles the decorators TypeScript calls experimental, and has no types for the others",
				"experimental-decorators",
			),
		);
		return { diagnostics, bound, plans };
	}

	/* An error the program has inside `node` already, which is then the one to report. */
	const explained = (node: ts.Node): boolean => {
		const file = node.getSourceFile();
		const from = node.getStart();
		return originals.some(one => one.file?.fileName === file.fileName && one.start !== undefined && one.start >= from && one.start < node.end);
	};

	// H1 ---------------------------------------------------------------------------------------------

	const placed = (use: MacroUse): Bound | string => {
		const name = use.macro;
		const call = use.node;
		const decorator = call.parent;
		if (!ts.isDecorator(decorator) || decorator.expression !== call) {
			return `${name} from ${MACROS_MODULE} is a decorator, and what it attaches is the method under it: write @${name}(view) above a method of a class`;
		}
		const method = decorator.parent;
		if (!ts.isMethodDeclaration(method)) return `@${name} goes on a method, and this is ${kindOf(ts, method)}: a method is what the build can call from the handler it writes`;
		const klass = method.parent;
		if (!ts.isClassDeclaration(klass) || klass.name === undefined) {
			return `@${name} goes on a method of a class declared with a name: the build writes the call that attaches it into that class, and a static method is called by the class's name`;
		}
		if (method.body === undefined) return `@${name} goes on a method with a body: an abstract method or an overload has nothing to attach`;
		if (!ts.isIdentifier(method.name)) return `@${name} goes on a method with a plain name, which the handler the build writes calls: this.name(...)`;
		if (method.asteriskToken !== undefined) return `@${name} cannot attach a generator: calling one runs nothing of it`;
		if (method.parameters.some(parameter => parameter.dotDotDotToken !== undefined)) {
			return `@${name} cannot attach a method with a rest parameter: the handler the build writes passes on the parameters the method names, so name them`;
		}
		const view = call.arguments[0];
		if (call.arguments.length !== 1 || view === undefined || call.typeArguments !== undefined) return `@${name} takes one argument, the view of the channel: @${name}(combat.server.fire)`;
		if (rootOf(ts, view) === undefined) {
			return `@${name} takes the view as a name and its properties, @${name}(combat.server.fire): the build writes that expression again where the handler attaches, so it cannot be a call or a computed key`;
		}
		return { macro: name, decorator, view, method, klass, fixed: (ts.getCombinedModifierFlags(method) & ts.ModifierFlags.Static) !== 0 };
	};

	for (const use of uses) {
		const found = placed(use);
		if (typeof found !== "string") bound.push(found);
		else if (!explained(ts.isDecorator(use.node.parent) ? use.node.parent : use.node)) diagnostics.push(nodeDiagnostic(use.node, found, "decorator-place"));
	}

	// H3, H4: the constructor the handlers attach at the end of ---------------------------------------

	const byClass = new Map<ts.ClassDeclaration, Bound[]>();
	for (const one of bound) byClass.set(one.klass, [...(byClass.get(one.klass) ?? []), one]);

	const constructed = new Map<ts.Symbol, ts.ClassDeclaration>();
	for (const [klass, all] of byClass) {
		const own = all.filter(one => !one.fixed);
		if (own.length === 0) continue;
		const name = klass.name!.text;
		const symbol = checker.getSymbolAtLocation(klass.name!);
		if (symbol !== undefined) constructed.set(symbol, klass);

		const made = constructorOf(ts, klass);
		if (made === undefined) {
			const base = baseOf(ts, klass);
			if (base !== undefined && (!ts.isIdentifier(base.expression) || base.typeArguments !== undefined)) {
				diagnostics.push(
					nodeDiagnostic(
						base,
						`${name} has no constructor of its own, and its handlers attach at the end of one. The build writes one for a class that extends a plain name; ` +
							`for ${base.getText()} write it yourself: constructor(...) { super(...); }`,
						"handler-constructor",
					),
				);
			}
			continue;
		}
		const returns = (node: ts.Node): void => {
			if (ts.isFunctionLike(node) || ts.isClassLike(node)) return;
			if (ts.isReturnStatement(node)) {
				diagnostics.push(
					nodeDiagnostic(node, `the constructor of ${name} returns here, and its handlers attach at the end of the constructor, which this never reaches. Leave a constructor of a class with @listen or @handle by its end`, "handler-constructor"),
				);
				return;
			}
			ts.forEachChild(node, returns);
		};
		made.body!.statements.forEach(returns);

		const inside = checker.getSymbolsInScope(made.body!, ts.SymbolFlags.Value | ts.SymbolFlags.Alias);
		for (const one of own) {
			const root = rootOf(ts, one.view)!;
			const meant = checker.getSymbolAtLocation(root);
			const there = inside.find(other => other.name === root.text);
			if (meant !== undefined && there !== undefined && there !== meant) {
				diagnostics.push(
					nodeDiagnostic(
						root,
						`${root.text} means something else inside the constructor of ${name}, where a parameter or a local of that name hides this one, ` +
							`and the constructor is where @${one.macro} attaches. Rename the one in the constructor`,
						"handler-constructor",
					),
				);
			}
		}
	}

	// H3: a class that extends one whose handlers attach in its constructor ---------------------------

	if (constructed.size > 0) {
		for (const file of files) {
			const visit = (node: ts.Node): void => {
				if (ts.isClassLike(node)) {
					const base = baseOf(ts, node);
					let symbol = base === undefined ? undefined : checker.getSymbolAtLocation(base.expression);
					if (symbol !== undefined && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
					const parent = symbol === undefined ? undefined : constructed.get(symbol);
					if (base !== undefined && parent !== undefined) {
						const name = parent.name!.text;
						diagnostics.push(
							nodeDiagnostic(
								base,
								`${name} attaches its handlers at the end of its own constructor, which is before a class that extends it has its fields: a packet that was waiting ` +
									`would be handled by an object half made. Hold a ${name} instead of extending it`,
								"handler-constructor",
							),
						);
					}
				}
				ts.forEachChild(node, visit);
			};
			visit(file);
		}
	}

	for (const [klass, all] of byClass) {
		const name = klass.getSourceFile().fileName;
		const plan = plans.get(name) ?? { removed: new Set<ts.Node>(), classes: new Map<ts.Node, readonly Bound[]>() };
		for (const one of all) (plan.removed as Set<ts.Node>).add(one.decorator);
		(plan.classes as Map<ts.Node, readonly Bound[]>).set(klass, all);
		plans.set(name, plan);
	}
	return { diagnostics, bound, plans };
}

// H2, H5: what takes the whole program to say ----------------------------------------------------------

/*
	A channel has one handler (H2), and a class whose handlers attach in its constructor has to be
	constructed (H5). Both are about channels and classes this can follow: a namespace held in a `const`
	with its table written out, as for N3, and a class nothing takes as a value. What it cannot follow
	it says nothing of.

	H5 is as loud as `unused` says, and `setting` gives the line that says so, for the first diagnostic
	of the build that the setting decides (index.ts).
*/
export function checkBindings(
	program: ts.Program,
	reader: Reader,
	model: Model,
	bound: readonly Bound[],
	unused: Severity | "off",
	setting: () => readonly string[] = () => [],
): ts.Diagnostic[] {
	const ts = reader.ts;
	const diagnostics: ts.Diagnostic[] = [];
	if (bound.length === 0) return diagnostics;

	const tracked = new Map<ts.Symbol, Declared>();
	for (const one of model.declared) {
		if (one.symbol !== undefined && one.complete && one.name !== undefined) tracked.set(one.symbol, one);
	}

	/* The channel a view is of, when it is `<namespace>.server.<key>` or `.client.<key>` of a namespace this can follow. */
	const channelOf = (written: ts.Expression): { declared: Declared; channel: Channel } | undefined => {
		const view = reader.bare(written);
		if (!ts.isPropertyAccessExpression(view) || !ts.isPropertyAccessExpression(view.expression)) return undefined;
		const side = view.expression;
		if (side.name.text !== "server" && side.name.text !== "client") return undefined;
		const holder = side.expression;
		const name = ts.isPropertyAccessExpression(holder) ? holder.name : holder;
		const symbol = ts.isIdentifier(name) ? reader.symbolOf(name) : undefined;
		const declared = symbol === undefined ? undefined : tracked.get(symbol);
		const channel = declared?.channels.find(one => one.key === view.name.text);
		return declared === undefined || channel === undefined ? undefined : { declared, channel };
	};

	// H2 ---------------------------------------------------------------------------------------------

	interface Attached {
		readonly at: ts.Node;
		/* What another handler's diagnostic shows of this one: where it starts, without the handler's body. */
		readonly shown: ts.Node;
		readonly name: string;
		readonly decorated: boolean;
	}
	const attached = new Map<Channel, Attached[]>();
	const attach = (view: ts.Expression, at: ts.Node, shown: ts.Node, decorated: boolean): void => {
		const found = channelOf(view);
		if (found === undefined) return;
		attached.set(found.channel, [...(attached.get(found.channel) ?? []), { at, shown, name: `${found.declared.name}.${found.channel.key}`, decorated }]);
	};
	for (const one of bound) attach(one.view, one.decorator.expression, one.decorator.expression, true);
	for (const file of model.files) {
		const visit = (node: ts.Node): void => {
			if (ts.isTypeNode(node) || ts.isImportDeclaration(node)) return;
			if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && (node.expression.name.text === "listen" || node.expression.name.text === "handle")) {
				attach(node.expression.expression, node, node.expression, false);
			}
			ts.forEachChild(node, visit);
		};
		visit(file);
	}
	for (const all of attached.values()) {
		if (all.length < 2 || !all.some(one => one.decorated)) continue;
		for (const one of all) {
			const others = all.filter(other => other !== one);
			const places = others.map(other => `${shortOf(program, other.at.getSourceFile())}:${lineOf(other.at)}`);
			const text = others.length === 1 ? `the other handler of ${one.name}` : `another handler of ${one.name}`;
			diagnostics.push(
				nodeDiagnostic(
					one.at,
					`${one.name} is given a handler here and at ${places.join(" and ")}. A channel has one, and the second to attach raises when it runs; ` +
						"keep one and fan out inside it",
					"one-handler",
					"error",
					{ related: others.map(other => ({ node: other.shown, text })) },
				),
			);
		}
	}

	// H5 ---------------------------------------------------------------------------------------------

	if (unused === "off") return diagnostics;
	const waiting = new Map<ts.Symbol, ts.ClassDeclaration>();
	for (const one of bound) {
		const symbol = one.fixed ? undefined : reader.checker.getSymbolAtLocation(one.klass.name!);
		if (symbol !== undefined) waiting.set(symbol, one.klass);
	}
	if (waiting.size === 0) return diagnostics;
	const within = (node: ts.Node, klass: ts.ClassDeclaration): boolean => node.getSourceFile() === klass.getSourceFile() && node.pos >= klass.pos && node.end <= klass.end;
	for (const file of model.files) {
		const visit = (node: ts.Node): void => {
			if (ts.isTypeNode(node) || ts.isImportDeclaration(node)) return;
			if (ts.isIdentifier(node)) {
				const symbol = reader.symbolOf(node);
				const klass = symbol === undefined ? undefined : waiting.get(symbol);
				/* Named as a value anywhere outside itself: constructed there, or handed to something that may. */
				if (symbol !== undefined && klass !== undefined && !within(node, klass)) waiting.delete(symbol);
				return;
			}
			ts.forEachChild(node, visit);
		};
		visit(file);
	}
	for (const klass of waiting.values()) {
		const name = klass.name!.text;
		diagnostics.push(
			nodeDiagnostic(
				klass.name!,
				`${name} has handlers that attach when it is constructed, and nothing in the program constructs it: ` +
					`write new ${name}(...) where the game starts, or make the methods static`,
				"unconstructed-class",
				unused,
				{ notes: setting() },
			),
		);
	}
	return diagnostics;
}

// What a class becomes -----------------------------------------------------------------------------------

/* The names the handler takes and passes on: the method's own, or `a0`, `a1` where those would not do. */
function namesOf(ts: Ts, one: Bound): string[] {
	const parameters = one.method.parameters.filter(parameter => !(ts.isIdentifier(parameter.name) && parameter.name.text === "this"));
	const klass = one.klass.name!.text;
	const written = parameters.map(parameter => (ts.isIdentifier(parameter.name) ? parameter.name.text : undefined));
	const usable = written.every((name, index) => name !== undefined && name !== klass && written.indexOf(name) === index);
	if (usable) return written as string[];
	const prefix = /^a\d+$/.test(klass) ? "p" : "a";
	return parameters.map((_, index) => `${prefix}${index}`);
}

/* `combat.server.fire.listen((ctx, shot) => this.fire(ctx, shot));` */
function attachment(ts: Ts, f: ts.NodeFactory, one: Bound): ts.Statement {
	const names = namesOf(ts, one);
	const receiver = one.fixed ? f.createIdentifier(one.klass.name!.text) : f.createThis();
	const handler = f.createArrowFunction(
		undefined,
		undefined,
		names.map(name => f.createParameterDeclaration(undefined, undefined, name)),
		undefined,
		f.createToken(ts.SyntaxKind.EqualsGreaterThanToken),
		f.createCallExpression(
			f.createPropertyAccessExpression(receiver, (one.method.name as ts.Identifier).text),
			undefined,
			names.map(name => f.createIdentifier(name)),
		),
	);
	return f.createExpressionStatement(f.createCallExpression(f.createPropertyAccessExpression(one.view, one.macro), undefined, [handler]));
}

/* The constructor of a class that wrote none: what it would have had, and then the handlers. */
function constructorFor(ts: Ts, f: ts.NodeFactory, klass: ts.ClassDeclaration, own: readonly Bound[], attached: readonly ts.Statement[]): ts.ConstructorDeclaration {
	const base = baseOf(ts, klass);
	if (base === undefined || !ts.isIdentifier(base.expression)) return f.createConstructorDeclaration(undefined, [], f.createBlock(attached, true));
	const taken = new Set(own.map(one => rootOf(ts, one.view)?.text));
	let name = "args";
	for (let index = 1; taken.has(name); index++) name = `args${index}`;
	const type = f.createTypeReferenceNode("ConstructorParameters", [f.createTypeQueryNode(f.createIdentifier(base.expression.text))]);
	const rest = f.createParameterDeclaration(undefined, f.createToken(ts.SyntaxKind.DotDotDotToken), name, undefined, type);
	const above = f.createExpressionStatement(f.createCallExpression(f.createSuper(), undefined, [f.createSpreadElement(f.createIdentifier(name))]));
	return f.createConstructorDeclaration(undefined, [rest], f.createBlock([above, ...attached], true));
}

function rewrite(ts: Ts, f: ts.NodeFactory, klass: ts.ClassDeclaration, bound: readonly Bound[]): ts.ClassDeclaration {
	const own = bound.filter(one => !one.fixed);
	const members = [...klass.members];
	if (own.length > 0) {
		const attached = own.map(one => attachment(ts, f, one));
		const index = members.findIndex(member => ts.isConstructorDeclaration(member) && member.body !== undefined);
		const made = members[index];
		if (made === undefined || !ts.isConstructorDeclaration(made) || made.body === undefined) {
			members.unshift(constructorFor(ts, f, klass, own, attached));
		} else {
			members[index] = f.updateConstructorDeclaration(made, made.modifiers, made.parameters, f.updateBlock(made.body, [...made.body.statements, ...attached]));
		}
	}
	const fixed = bound.filter(one => one.fixed).map(one => attachment(ts, f, one));
	if (fixed.length > 0) members.push(f.createClassStaticBlockDeclaration(f.createBlock(fixed, true)));
	return f.updateClassDeclaration(klass, klass.modifiers, klass.name, klass.typeParameters, klass.heritageClauses, members);
}

/* A file as its plan says: the decorators taken off, and each class given the calls they stood for. */
export function bind(ts: Ts, context: ts.TransformationContext, file: ts.SourceFile, plan: HandlerPlan): ts.SourceFile {
	const visit = (node: ts.Node): ts.VisitResult<ts.Node | undefined> => {
		/* What compiled the macros may have made the node again; the plan is of the nodes that were written. */
		const written = ts.getOriginalNode(node);
		if (plan.removed.has(written)) return undefined;
		const visited = ts.visitEachChild(node, visit, context);
		const bound = plan.classes.get(written);
		return bound !== undefined && ts.isClassDeclaration(visited) ? rewrite(ts, context.factory, visited, bound) : visited;
	};
	return ts.visitEachChild(file, visit, context);
}
