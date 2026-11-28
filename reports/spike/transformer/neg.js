// 거부 사례를 하나씩 심어 rbxtsc(변환 있음) / tsc(편집기가 보는 것) 결과를 비교한다
const fs = require("fs"), { spawnSync } = require("child_process");
const head = `import nw from "@rbxts/netweave";\nimport { alive, combat } from "shared/net/combat";\n`;
const cases = {
	"M1 없는 타입": ["src/shared/neg.ts", `import nw from "@rbxts/netweave";\nexport const s = nw.schema<Missing>();\n`],
	"M2 signal 핸들러를 Trusted 로 (데코레이터)": ["src/server/neg.server.ts", `${head}class A {\n\t@nw.On(combat.server.menu)\n\tstatic onMenu(this: void, ctx: nw.Ctx, v: nw.Trusted<{ screen: number }>) {}\n}\nprint(alive, A);\n`],
	"M3 signal 에 authorize": ["src/shared/neg.ts", `${head}export const n = nw.namespace("neg", { a: nw.signal({ data: nw.schema<{ a: nw.u8 }>(), rate: 1, authorize: alive }) });\nprint(combat);\n`],
	"M3b command 에 authorize 없음": ["src/shared/neg.ts", `${head}export const n = nw.namespace("neg", { a: nw.command({ data: nw.schema<{ a: nw.u8 }>(), rate: 1 }) });\nprint(combat, alive);\n`],
	"M4 맨 number": ["src/shared/neg.ts", `import nw from "@rbxts/netweave";\nexport const s = nw.schema<{ gold: number }>();\n`],
	"M5 서버 파일의 namespace": ["src/server/neg.server.ts", `${head}export const n = nw.namespace("admin", { kick: nw.command({ data: nw.schema<{ who: Player }>(), rate: 1, authorize: alive }) });\nprint(combat);\n`],
	"M8 async 핸들러 (데코레이터)": ["src/server/neg.server.ts", `${head}class A {\n\t@nw.On(combat.server.equip)\n\tstatic async onEquip(this: void, ctx: nw.Ctx, v: nw.Trusted<{ slot: number }>) {}\n}\nprint(alive, A);\n`],
	"M10 치환되는 호출에 쓸데없는 인자": ["src/shared/neg.ts", `import nw from "@rbxts/netweave";\nexport const s = nw.schema<{ a: nw.u8 }>("junk" as never, 5);\n`],
	"M6 위치: 10행의 타입 에러": ["src/shared/neg.ts", `import nw from "@rbxts/netweave";\n\n\n\n// 주석\n\n\nexport const s = nw.schema<{ a: nw.u8; b: nw.u8; c: nw.u8 }>();\n\nexport const bad: string = 5;\n`],
};
const run = (cmd, args) => { const r = spawnSync("npx", [cmd, ...args], { shell: true, encoding: "utf8" }); return { code: r.status, out: (r.stdout + r.stderr).replace(/\x1b\[[0-9;]*m/g, "") }; };
for (const [name, [file, text]] of Object.entries(cases)) {
	fs.writeFileSync(file, text);
	const a = run("rbxtsc", []), b = run("tsc", ["--noEmit", "--skipLibCheck", "-p", "."]);
	fs.unlinkSync(file);
	const first = o => (o.split("\n").filter(l => /error|warn|netweave:/i.test(l)).slice(0, 2).map(l => l.trim().slice(0, 230)).join("\n             ") || "(없음)");
	console.log(`## ${name}\n   rbxtsc  ${a.code}: ${first(a.out)}\n   tsc     ${b.code}: ${first(b.out)}`);
}
// M7: transformer 를 못 찾을 때
const cfg = fs.readFileSync("tsconfig.json", "utf8");
fs.writeFileSync("tsconfig.json", cfg.replace("./transformer.js", "./missing.js"));
fs.rmSync("out", { recursive: true, force: true });
const m7 = run("rbxtsc", []);
console.log(`## M7 transformer 없음\n   rbxtsc  ${m7.code}: ${m7.out.trim().split("\n").slice(0, 4).join(" | ").slice(0, 300)}`);
try { console.log("   emit:", fs.readFileSync("out/shared/net/combat.luau", "utf8").split("\n").filter(l => /schema/.test(l)).map(l => l.trim()).join(" ; ")); } catch (e) { console.log("   emit 없음"); }
fs.writeFileSync("tsconfig.json", cfg);
fs.rmSync("out", { recursive: true, force: true });
console.log("복구 컴파일:", run("rbxtsc", []).code);
