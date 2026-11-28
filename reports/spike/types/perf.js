// 스키마 크기별 타입 체크 비용. 각 사례를 파일 하나로 만들어 tsc --extendedDiagnostics 를 3회 돌리고 중앙값을 적는다.
const fs = require("fs"), path = require("path"), cp = require("child_process");
const root = __dirname, dir = path.join(root, "perf");
fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir);
const head = `import nw, { types as t } from "@rbxts/netweave";\nconst allow = nw.policy(() => () => nw.allow());\n`;
const kinds = ["t.u8", "t.u16(0, 1000)", "t.boolean", "t.string(0, 32)", "t.vector3", "t.optional(t.u16)", "t.enum({ a: true, b: true, c: true })", "t.array(t.u8, 0, 8)"];
const vals = ["1", "2", "true", '"s"', "Vector3.zero", "undefined", '"a"', "[1]"];
const fields = (n) => Array.from({ length: n }, (_, i) => `f${i}: ${kinds[i % kinds.length]}`).join(", ");
const values = (n) => Array.from({ length: n }, (_, i) => `f${i}: ${vals[i % vals.length]}`).join(", ");
const use = (schema, value, read) => `${head}const S = ${schema};
export const ns = nw.namespace("p", { c: nw.command({ data: S, rate: 1, authorize: allow }) });
ns.server.c.listen((_c, v) => print(${read}));
ns.client.c.send(${value});
`;
const cases = { empty: head };
for (const n of [10, 50, 100, 250, 500, 1000]) cases[`width${n}`] = use(`t.struct({ ${fields(n)} })`, `{ ${values(n)} }`, `v.f${n - 1}`);
for (const n of [5, 10, 20, 40, 60, 100]) {
	let s = "t.u8", v = "1", r = "v";
	for (let i = 0; i < n; i++) { s = `t.struct({ a: t.u8, n: ${s} })`; v = `{ a: 1, n: ${v} }`; r += ".n"; }
	cases[`depth${n}`] = use(s, v, r);
}
for (const n of [10, 50, 100, 250, 500]) {
	const b = Array.from({ length: n }, (_, i) => `b${i}: t.struct({ x${i}: t.u8, y: t.vector3, z: t.optional(t.u8) })`).join(", ");
	cases[`union${n}`] = use(`t.union({ ${b} })`, `{ tag: "b0", value: { x0: 1, y: Vector3.zero } }`, `v.tag === "b${n - 1}" ? v.value.x${n - 1} : 0`);
}
for (const n of [50, 200, 500, 1000]) {
	let ch = [], uses = [];
	for (let i = 0; i < n; i++) {
		const d = `t.struct({ ${fields(8)}, k${i}: t.u8 })`;
		const k = i % 5;
		ch.push(`c${i}: ` + [
			`nw.command({ data: ${d}, rate: 1, authorize: nw.policy(() => (_c, p) => (p.k${i} > 0 ? nw.allow() : nw.deny(""))) })`,
			`nw.signal({ data: ${d}, rate: 1 })`,
			`nw.event({ data: ${d}, audience: nw.audience.everyone })`,
			`nw.query({ args: t.u8, returns: ${d}, rate: 1, timeout: 1, authorize: allow })`,
			`nw.replicate({ subject: t.u16, data: ${d}, audience: nw.audience.owner, store: nw.store.of(new Map<number, never>()) })`,
		][k]);
		const val = `{ ${values(8)}, k${i}: 1 }`;
		uses.push([
			`ns.server.c${i}.listen((_c, v) => print(v.k${i})); ns.client.c${i}.send(${val});`,
			`ns.server.c${i}.listen((_c, v) => print(v.k${i})); ns.client.c${i}.send(${val});`,
			`ns.client.c${i}.listen((v) => print(v.k${i})); ns.server.c${i}.broadcast(${val});`,
			`ns.server.c${i}.handle(() => (${val})); { const [r] = ns.client.c${i}.invoke(1); if (r !== undefined) print(r.k${i}); }`,
			`ns.client.c${i}.listen((_s, v) => print(v?.k${i}));`,
		][k]);
	}
	cases[`channels${n}`] = `${head}export const ns = nw.namespace("p", {\n${ch.join(",\n")}\n});\n${uses.join("\n")}\n`;
}
const only = process.argv[2];
console.log("case | check s | total s | instantiations | types | mem MB | errors");
for (const [name, src] of Object.entries(cases)) {
	if (only && !name.startsWith(only) && name !== "empty") continue;
	const d = path.join(dir, name); fs.mkdirSync(d);
	fs.writeFileSync(path.join(d, "case.ts"), src);
	const cfg = JSON.parse(fs.readFileSync(path.join(root, "tsconfig.json"), "utf8"));
	cfg.compilerOptions.typeRoots = ["../../node_modules/@rbxts"]; cfg.compilerOptions.rootDir = "."; cfg.compilerOptions.baseUrl = "."; cfg.include = ["case.ts"];
	fs.writeFileSync(path.join(d, "tsconfig.json"), JSON.stringify(cfg));
	const runs = [];
	let errs = "";
	for (let i = 0; i < 3; i++) {
		const r = cp.spawnSync(process.execPath, [path.join(root, "node_modules/typescript/lib/tsc.js"), "--noEmit", "--skipLibCheck", "--extendedDiagnostics", "-p", d], { encoding: "utf8" });
		const g = (k) => { const m = new RegExp(`^${k}:\\s+([\\d.]+)`, "m").exec(r.stdout); return m ? Number(m[1]) : NaN; };
		runs.push({ check: g("Check time"), total: g("Total time"), inst: g("Instantiations"), types: g("Types"), mem: g("Memory used") / 1024 });
		errs = (r.stdout.match(/error TS\d+: .*/g) || []);
	}
	runs.sort((a, b) => a.check - b.check); const m = runs[1];
	console.log(`${name} | ${m.check} | ${m.total} | ${m.inst} | ${m.types} | ${m.mem.toFixed(0)} | ${errs.length}${errs.length ? " " + errs[0].slice(0, 160) : ""}`);
}
