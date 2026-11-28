// @ts-expect-error 를 지운 사본을 검사해 각 사례가 '어떤' 진단으로 막히는지 적는다.
const ts = require("typescript");
const fs = require("fs");
const path = require("path");
const root = __dirname;
const cfg = ts.parseJsonConfigFileContent(JSON.parse(fs.readFileSync(path.join(root, "tsconfig.json"), "utf8")), ts.sys, root);
for (const f of process.argv.slice(2)) {
	const file = path.join(root, f);
	const src = fs.readFileSync(file, "utf8");
	const lines = src.split(/\r?\n/);
	const tags = {};
	lines.forEach((l, i) => { const m = /@ts-expect-error\s+(.*)/.exec(l); if (m) { tags[i + 1] = m[1].trim(); lines[i] = l.replace("@ts-expect-error", "case"); } });
	const host = ts.createCompilerHost(cfg.options);
	const read = host.readFile.bind(host);
	const get = host.getSourceFile.bind(host);
	const norm = (p) => path.resolve(p).toLowerCase();
	host.getSourceFile = (n, v, e, s) => norm(n) === norm(file) ? ts.createSourceFile(n, lines.join("\n"), v) : get(n, v, e, s);
	host.readFile = (n) => norm(n) === norm(file) ? lines.join("\n") : read(n);
	const prog = ts.createProgram([file], cfg.options, host);
	const sf = prog.getSourceFile(file);
	const diags = prog.getSemanticDiagnostics(sf);
	const seen = {};
	for (const d of diags) {
		const line = sf.getLineAndCharacterOfPosition(d.start).line; // 0-based; 지시문은 바로 윗줄(1-based == line)
		const tag = tags[line] ?? `?? line ${line + 1}`;
		const msg = ts.flattenDiagnosticMessageText(d.messageText, "\n").split("\n").map((s) => s.trim());
		(seen[tag] ??= []).push(`TS${d.code} ${process.env.FULL ? msg.join(" | ") : msg[0].slice(0, 170)}`);
	}
	let miss = 0;
	for (const tag of Object.values(tags)) { if (!seen[tag]) { miss++; console.log(`MISS ${tag}`); } }
	for (const [tag, ms] of Object.entries(seen)) console.log(`${tag}\n    ${ms.join("\n    ")}`);
	console.log(`== ${f}: cases=${Object.keys(tags).length} missed=${miss} diagnostics=${diags.length}`);
}
