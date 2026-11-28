// Phase 0 probe: what a netweave transformer can rely on inside roblox-ts 3.0.0.
const path = require("path");
module.exports = function (program, config, { ts }) {
	const log = (...a) => console.log("[p0]", ...a);
	log("ts passed", ts.version);
	const options = program.getCompilerOptions();
	const projectDir = path.dirname(options.configFilePath);
	// rojo: where each file lands, and whether both sides load it
	const rojoResolver = require(require.resolve("@roblox-ts/rojo-resolver", { paths: [process.argv[1]] }));
	const found = rojoResolver.RojoResolver.findRojoConfigFilePath(projectDir);
	const rojo = rojoResolver.RojoResolver.fromPath(found.path);
	const outOf = file => path.join(options.outDir, path.relative(options.rootDir, file)).replace(/\.ts$/, ".luau");
	const names = { 0: "Unknown", 1: "Client", 2: "Server" };
	// import graph: does an entry script reach @rbxts/netweave?
	const reaches = new Map();
	const reach = (sf, seen = new Set()) => {
		if (reaches.has(sf.fileName)) return reaches.get(sf.fileName);
		if (seen.has(sf.fileName)) return false;
		seen.add(sf.fileName);
		let hit = false;
		for (const statement of sf.statements) {
			if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) continue;
			const spec = statement.moduleSpecifier;
			if (!spec || !ts.isStringLiteral(spec)) continue;
			if (spec.text === "@rbxts/netweave" || spec.text.startsWith("@rbxts/netweave/")) { hit = true; continue; }
			const resolved = ts.resolveModuleName(spec.text, sf.fileName, options, ts.sys).resolvedModule;
			const target = resolved && program.getSourceFile(resolved.resolvedFileName);
			if (target && !target.isDeclarationFile && reach(target, seen)) hit = true;
		}
		reaches.set(sf.fileName, hit);
		return hit;
	};
	for (const sf of program.getSourceFiles()) {
		if (sf.isDeclarationFile) continue;
		const rbx = rojo.getRbxPathFromFilePath(outOf(sf.fileName));
		log(path.relative(projectDir, sf.fileName), "->", rbx ? rbx.join(".") : "(not in rojo)", "| network", rbx ? names[rojo.getNetworkType(rbx)] : "-", "| reaches netweave", reach(sf));
	}
	return context => sf => {
		if (process.env.NW_P0_REPORT === "1") for (const d of ts.getPreEmitDiagnostics(program, sf)) context.addDiagnostic(d);
		if (process.env.NW_P0_VERSION === "1" && /net\.ts$/.test(sf.fileName)) {
			context.addDiagnostic({ category: ts.DiagnosticCategory.Error, code: 90000, file: undefined, start: undefined, length: undefined,
				messageText: "netweave transformer: needs TypeScript 5.5.3 (probe)" });
		}
		const visit = node => {
			if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "schema") {
				return ts.factory.createPropertyAccessExpression(ts.factory.createPropertyAccessExpression(ts.factory.createIdentifier("nw"), "types"), "u8");
			}
			return ts.visitEachChild(node, visit, context);
		};
		return ts.visitNode(sf, visit);
	};
};
