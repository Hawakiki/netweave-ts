// analyze.luau 의 ok/reject 규약을 TS 컴파일러 API 로 옮긴 것 (스파이크)
import ts from "../node_modules/typescript/lib/typescript.js";
import path from "node:path";
const cfg = ts.getParsedCommandLineOfConfigFile("tests/types/tsconfig.json", {}, { ...ts.sys, onUnRecoverableConfigFileDiagnostic: console.error });
const program = ts.createProgram(cfg.fileNames, cfg.options);
let failed = 0;
const fail = (m) => { failed++; console.log("FAILED ", m); };
for (const sf of program.getSourceFiles()) {
	if (sf.isDeclarationFile) continue;
	const rel = path.relative(".", sf.fileName);
	const diags = [...program.getSyntacticDiagnostics(sf), ...program.getSemanticDiagnostics(sf)];
	const marks = new Map(), got = new Map();
	sf.text.split("\n").forEach((l, i) => { const m = l.match(/\/\/ netweave:reject (.+?)\s*$/); if (m) marks.set(i, m[1]); });
	const expect = sf.text.match(/\/\/ netweave:expect (\d+)/);
	for (const d of diags) { const l = sf.getLineAndCharacterOfPosition(d.start).line; (got.get(l) ?? got.set(l, []).get(l)).push(ts.flattenDiagnosticMessageText(d.messageText, " ")); }
	const before = failed;
	if (expect && +expect[1] !== marks.size) fail(`${rel}: header ${expect[1]} marks ${marks.size}`);
	for (const l of new Set([...marks.keys(), ...got.keys()])) {
		const w = marks.get(l), g = got.get(l);
		if (w === undefined) fail(`${rel}:${l + 1} unmarked: ${g[0]}`);
		else if (!g) fail(`${rel}:${l + 1} expected "${w}", none`);
		else if (g.length > 1) fail(`${rel}:${l + 1} ${g.length} diagnostics`);
		else if (!g[0].includes(w)) fail(`${rel}:${l + 1} expected "${w}", got "${g[0]}"`);
	}
	if (failed === before) console.log("OK     ", rel, `${diags.length} diagnostics`);
}
process.exit(failed ? 1 : 0);
