// 빌드 시간: 손으로 쓴 스키마(플러그인 없음) vs 매크로(플러그인 있음), 500채널
const fs = require("fs"), { spawnSync } = require("child_process");
const FILES = 50, PER = 10;
const base = { compilerOptions: JSON.parse(fs.readFileSync("tsconfig.json", "utf8")).compilerOptions, include: ["perfsrc"] };
function gen(kind) {
	fs.rmSync("perfsrc", { recursive: true, force: true });
	fs.mkdirSync("perfsrc/shared", { recursive: true }); fs.mkdirSync("perfsrc/server"); fs.mkdirSync("perfsrc/client");
	for (let i = 0; i < FILES; i++) {
		let s = `import nw from "@rbxts/netweave";\nconst ok = nw.policy<unknown>(() => () => nw.allow());\n`, ch = "";
		for (let j = 0; j < PER; j++) {
			s += `interface P${j} { a: nw.u8; b: nw.u16; c: nw.Range<"u8", 0, 9>; d?: nw.u32; e: boolean; f: "x" | "y" | "z"; g: nw.Str<1, 16>; h: nw.List<nw.u16, 0, 8>; i: Player }\n`;
			const data = kind === "macro" ? `nw.schema<P${j}>()` : `nw.types.struct({ a: nw.types.u8, b: nw.types.u16, c: nw.types.u8(0, 9), d: nw.types.optional(nw.types.u32), e: nw.types.boolean, f: nw.types.enum({ x: true, y: true, z: true }), g: nw.types.string(1, 16), h: nw.types.array(nw.types.u16, 0, 8), i: nw.types.player })`;
			ch += `\tc${j}: nw.command({ data: ${data}, rate: 5, authorize: ok }),\n`;
		}
		fs.writeFileSync(`perfsrc/shared/n${i}.ts`, s + `export const ns = nw.namespace("n${i}", {\n${ch}});\n`);
	}
	fs.writeFileSync("perfsrc/server/m.server.ts", `import { ns } from "shared/n0";\nns.server.c0.listen((ctx, v) => print(ctx.player, v.a));\n`);
	fs.writeFileSync("perfsrc/client/m.client.ts", `import { ns } from "shared/n0";\nprint(ns.name);\n`);
}
const rows = {};
for (const [label, kind, plugin] of [["손으로 쓴 스키마, 플러그인 없음", "hand", false], ["손으로 쓴 스키마, 플러그인 있음", "hand", true], ["매크로, 플러그인 있음", "macro", true]]) {
	gen(kind);
	const c = JSON.parse(JSON.stringify(base)); c.compilerOptions.rootDir = "perfsrc"; c.compilerOptions.baseUrl = "perfsrc"; c.compilerOptions.outDir = "out";
	if (!plugin) delete c.compilerOptions.plugins;
	fs.writeFileSync("tsconfig.perf.json", JSON.stringify(c));
	const t = [];
	let code;
	for (let k = 0; k < 5; k++) { fs.rmSync("out", { recursive: true, force: true }); const s = Date.now(); const r = spawnSync("npx", ["rbxtsc", "-p", "tsconfig.perf.json"], { shell: true, encoding: "utf8" }); t.push(Date.now() - s); code = r.status; if (code) { console.log(r.stdout.slice(0, 500)); break; } }
	t.sort((a, b) => a - b); rows[label] = { 종료: code, 중앙값ms: t[t.length >> 1], 최소: t[0], 최대: t[t.length - 1] };
}
console.table(rows);
fs.rmSync("perfsrc", { recursive: true, force: true }); fs.rmSync("out", { recursive: true, force: true });
