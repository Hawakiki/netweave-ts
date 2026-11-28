// 실험용 netweave transformer: 타입→스키마 매크로, 선언 모듈 자동 등록, 맞춤 진단
const path = require("path");
module.exports.default = function (program, config, { ts }) {
	const ck = program.getTypeChecker(), f = ts.factory;
	const isNw = (n, name) => ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === name
		&& ts.isIdentifier(n.expression.expression) && n.expression.expression.text === "nw";

	// 네임스페이스를 선언하는 파일 전수
	const declFiles = [];
	for (const sf of program.getSourceFiles()) {
		if (sf.isDeclarationFile) continue;
		let has = false;
		(function v(n) { if (isNw(n, "namespace")) has = true; ts.forEachChild(n, v); })(sf);
		if (has) declFiles.push(sf.fileName);
	}
	declFiles.sort();

	return ctx => sf => {
		if (sf.isDeclarationFile) return sf;
		for (const d of ts.getPreEmitDiagnostics(program, sf)) ctx.addDiagnostic(d);
		const err = (node, messageText) => ctx.addDiagnostic({
			category: ts.DiagnosticCategory.Error, code: 90001, file: sf,
			start: node.getStart(sf), length: node.getWidth(sf), messageText,
		});
		const t = n => f.createPropertyAccessExpression(f.createPropertyAccessExpression(f.createIdentifier("nw"), "types"), n);
		const call = (e, ...a) => f.createCallExpression(e, undefined, a);
		const num = n => n < 0 ? f.createPrefixUnaryExpression(ts.SyntaxKind.MinusToken, f.createNumericLiteral(-n)) : f.createNumericLiteral(n);
		const obj = (entries, multi) => f.createObjectLiteralExpression(entries.map(([k, v]) => f.createPropertyAssignment(k, v)), multi);

		function enc(type) {
			const p = ck.getPropertyOfType(type, "__nw");
			if (!p) return;
			return ck.getTypeArguments(ck.getNonNullableType(ck.getTypeOfSymbol(p))).map(a => a.value);
		}
		function build(type, node, where) {
			if (type.isUnion()) {
				const rest = type.types.filter(x => !(x.flags & ts.TypeFlags.Undefined));
				if (rest.length < type.types.length) return call(t("optional"), build(ck.getNonNullableType(type), node, where));
				if (rest.every(x => x.flags & ts.TypeFlags.BooleanLiteral)) return t("boolean");
				if (rest.every(x => x.isStringLiteral())) return call(t("enum"), obj(rest.map(x => x.value).sort().map(v => [v, f.createTrue()])));
				if (rest.every(x => x.getProperty("tag") && x.getProperty("value")))
					return call(t("union"), obj(rest.map(x => [ck.getTypeOfSymbol(x.getProperty("tag")).value, build(ck.getTypeOfSymbol(x.getProperty("value")), node, where)])));
			}
			const e = enc(type);
			if (e) {
				const [k, a, b] = e;
				if (k === "array") return call(t("array"), build(ck.getIndexTypeOfType(type, ts.IndexKind.Number), node, where + "[]"), num(a), num(b));
				return a === undefined ? t(k) : call(t(k), num(a), num(b));
			}
			if (type.flags & ts.TypeFlags.Boolean) return t("boolean");
			if (type.flags & ts.TypeFlags.Number) {
				err(node, `netweave: "${where}" is a plain number, which has no wire encoding. Write nw.u8, nw.u16, nw.f32, or nw.Range<"u8", min, max>.`);
				return t("u8");
			}
			if (type.flags & ts.TypeFlags.String) {
				err(node, `netweave: "${where}" is a plain string, which has no length bound. Write nw.Str<min, max>.`);
				return t("string");
			}
			const name = type.symbol && type.symbol.name;
			const datatype = { Player: "player", Vector3: "vector3", Color3: "color3", CFrame: "cframe" }[name];
			if (datatype) return t(datatype);
			return call(t("struct"), obj(ck.getPropertiesOfType(type).map(p => [p.name, build(ck.getTypeOfSymbol(p), node, where + "." + p.name)]), true));
		}

		const extra = [];
		const visit = n => {
			if (isNw(n, "schema") && n.typeArguments && n.typeArguments.length === 1) {
				const tn = n.typeArguments[0];
				return build(ck.getTypeFromTypeNode(tn), tn, tn.getText(sf));
			}
			if (isNw(n, "namespace") && /[\\/]src[\\/]server[\\/]/.test(sf.fileName))
				err(n, "netweave: a namespace declared in a server file can never agree with any client. Declare it in a shared module; reach server-only code from the policy's server stage.");
			if (ts.isExpressionStatement(n) && isNw(n.expression, "declareAll")) {
				for (const d of declFiles) {
					if (d === sf.fileName) continue;
					let r = path.relative(path.dirname(sf.fileName), d).replace(/\\/g, "/").replace(/\.ts$/, "");
					if (!r.startsWith(".")) r = "./" + r;
					extra.push(f.createImportDeclaration(undefined, undefined, f.createStringLiteral(r)));
				}
				return f.createNotEmittedStatement(n);
			}
			return ts.visitEachChild(n, visit, ctx);
		};
		const out = ts.visitEachChild(sf, visit, ctx);
		return extra.length ? f.updateSourceFile(out, [...extra, ...out.statements]) : out;
	};
};
