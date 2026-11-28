// S1 확인용 place 를 만든다: 커밋된 사본을 tarball 로 묶어 rbxts 게임에 설치하고 빌드한다.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = "~/netweave-typescript";
const run = (cmd, args, cwd) => {
	const r = spawnSync(cmd, args, { cwd, shell: process.platform === "win32", encoding: "utf8" });
	if (r.status !== 0) { console.error(cmd, args.join(" "), "\n", r.stdout, r.stderr); process.exit(1); }
	return r.stdout;
};
const w = (f, c) => { const t = path.join(here, f); fs.mkdirSync(path.dirname(t), { recursive: true }); fs.writeFileSync(t, c); };

// 1. 패키지 (사본 + 스파이크 d.ts)
fs.rmSync(path.join(here, "pkg"), { recursive: true, force: true });
fs.cpSync(`${repo}/packages/netweave/src`, path.join(here, "pkg/src"), { recursive: true });
fs.cpSync(`${repo}/packages/netweave/LICENSE`, path.join(here, "pkg/LICENSE"));
fs.cpSync(`${repo}/reports/spike/types/index.d.ts`, path.join(here, "pkg/index.d.ts"));
w("pkg/package.json", JSON.stringify({ name: "@rbxts/netweave", version: "0.0.0", private: true, main: "src/netweave.luau", types: "index.d.ts", files: ["src", "index.d.ts", "LICENSE"] }));
run("npm", ["pack", "--silent", "--pack-destination", ".."], path.join(here, "pkg"));

// 2. 소비자 게임
w("package.json", JSON.stringify({ name: "s1", version: "0.0.0", private: true }));
if (!fs.existsSync(path.join(here, "node_modules/roblox-ts"))) run("npm", ["install", "--ignore-scripts", "--silent", "--no-audit", "--no-fund", "roblox-ts@3.0.0", "@rbxts/types@1.0.963", "@rbxts/compiler-types@3.0.0-types.0"], here);
fs.rmSync(path.join(here, "node_modules/@rbxts/netweave"), { recursive: true, force: true });
fs.mkdirSync(path.join(here, "node_modules/@rbxts/netweave"), { recursive: true });
run("tar", ["-xzf", "rbxts-netweave-0.0.0.tgz", "--strip-components=1", "-C", "node_modules/@rbxts/netweave"], here);
w("tsconfig.json", JSON.stringify({ compilerOptions: { allowSyntheticDefaultImports: true, downlevelIteration: true, module: "commonjs", moduleResolution: "Node", noLib: true, resolveJsonModule: true, forceConsistentCasingInFileNames: true, moduleDetection: "force", strict: true, target: "ESNext", typeRoots: ["node_modules/@rbxts"], rootDir: "src", outDir: "out", baseUrl: "src" }, include: ["src"] }));
w("default.project.json", JSON.stringify({ name: "netweave-s1", globIgnorePaths: ["**/package.json", "**/tsconfig.json"], tree: { $className: "DataModel",
	ServerScriptService: { TS: { $path: "out/server" } },
	ReplicatedStorage: { rbxts_include: { $path: "include", node_modules: { $className: "Folder", "@rbxts": { $path: "node_modules/@rbxts" } } }, TS: { $path: "out/shared" } },
	StarterPlayer: { StarterPlayerScripts: { TS: { $path: "out/client" } } } } }));
w("src/shared/net.ts", `import nw, { types as t } from "@rbxts/netweave";

const anyone = nw.policy<unknown>(() => () => nw.allow());
export const world = new Map<number, { hp: number; gold: number }>();

export const s1 = nw.namespace("s1", {
	ping: nw.command({ data: t.struct({ n: t.u8(0, 9) }), rate: 5, authorize: anyone }),
	pong: nw.event({ data: t.struct({ n: t.u16, where: t.vector3 }), audience: nw.audience.owner }),
	double: nw.query({ args: t.u16, returns: t.u32, rate: 5, timeout: 5, authorize: anyone }),
	vault: nw.replicate({ subject: t.u16, data: t.struct({ hp: t.u8, gold: t.u16 }), audience: nw.audience.everyone, store: nw.store.of(world) }),
});
`);
w("src/server/main.server.ts", `import nw from "@rbxts/netweave";
import { s1, world } from "shared/net";

print(\`[S1] server 1/3 require 성공, milestone \${nw.milestone}, hash \${nw.protocol().hash}\`);
nw.observe(r => warn(\`[S1] 거부됨: \${r.channel} / \${r.stage} / \${r.reason}\`));

s1.server.ping.listen((ctx, v) => {
	print(\`[S1] server 2/3 command 받음: \${ctx.player.Name} n=\${v.n}\`);
	s1.server.pong.publish(ctx.player, { n: v.n + 100, where: new Vector3(1, 2, 3) });
});
s1.server.double.handle((_ctx, n) => n * 2);

world.set(1, { hp: 10, gold: 500 });
task.delay(6, () => {
	world.get(1)!.gold = 480;
	print("[S1] server 3/3 replicate 값 변경 (gold 480)");
});
`);
w("src/client/a.client.ts", `import nw from "@rbxts/netweave";

print(\`[S1] client A: netweave 만 import, milestone \${nw.milestone}\`);
`);
w("src/client/b.client.ts", `import nw from "@rbxts/netweave";
import { s1 } from "shared/net";

print(\`[S1] client 1/4 require 성공, hash \${nw.protocol().hash}\`);
s1.client.pong.listen(v => print(\`[S1] client 2/4 event 받음: n=\${v.n} where=\${v.where}\`));
s1.client.vault.listen((subject, v) => print(\`[S1] client 4/4 replicate: \${subject} hp=\${v?.hp} gold=\${v?.gold}\`));
s1.client.ping.send({ n: 7 });
task.spawn(() => {
	const [answer, why] = s1.client.double.invoke(21);
	print(\`[S1] client 3/4 query 답: \${answer} \${why ?? ""}\`);
});
`);
fs.rmSync(path.join(here, "out"), { recursive: true, force: true });
console.log(run("npx", ["rbxtsc"], here) || "rbxtsc ok");
fs.copyFileSync(`${repo}/rokit.toml`, path.join(here, "rokit.toml"));
console.log(run("rojo", ["build", "default.project.json", "-o", `${repo}/netweave-s1.rbxl`], here).trim());
