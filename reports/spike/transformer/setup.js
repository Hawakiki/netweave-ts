const fs = require("fs"), path = require("path");
const S = path.resolve(__dirname, "..");
fs.mkdirSync("node_modules/@rbxts/netweave", { recursive: true });
fs.cpSync(S + "/w1/pkg/netweave", "node_modules/@rbxts/netweave", { recursive: true });
const p = "node_modules/@rbxts/netweave/index.d.ts";
let s = fs.readFileSync(p, "utf8").replace(/\r\n/g, "\n");
s = s.replace("declare namespace nw {\n", `declare namespace nw {
	// ---- 실험: 타입 어휘와 매크로 ----
	type Enc<B, E> = B & { readonly __nw?: E };
	type u8 = Enc<number, ["u8"]>; type u16 = Enc<number, ["u16"]>; type u32 = Enc<number, ["u32"]>; type f32 = Enc<number, ["f32"]>;
	type Range<N extends "u8"|"u16"|"u32"|"f32", Min extends number, Max extends number> = Enc<number, [N, Min, Max]>;
	type Str<Min extends number, Max extends number> = Enc<string, ["string", Min, Max]>;
	type List<T, Min extends number, Max extends number> = Enc<T[], ["array", Min, Max]>;
	type Plain<T> = T extends { readonly __nw?: any } ? (T extends number ? number : T extends string ? string : T extends (infer E)[] ? Plain<E>[] : PlainObject<T>)
		: T extends Prim | Datatype | undefined ? T : PlainObject<T>;
	type PlainObject<T> = { [K in keyof T]: Plain<T[K]> };
	function schema<T>(): Type<Plain<T>>;
	function declareAll(): void;
	function On<V>(channel: Inbound<V>): <R>(target: unknown, key: string, descriptor: TypedPropertyDescriptor<(ctx: Ctx, value: V) => R & Sync<R>>) => void;
`);
fs.writeFileSync(p, s);
const w = (f, c) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, c); };
w("tsconfig.json", JSON.stringify({ compilerOptions: { allowSyntheticDefaultImports: true, downlevelIteration: true, module: "commonjs", moduleResolution: "Node", noLib: true, resolveJsonModule: true, forceConsistentCasingInFileNames: true, moduleDetection: "force", strict: true, target: "ESNext", experimentalDecorators: true, typeRoots: ["node_modules/@rbxts"], rootDir: "src", outDir: "out", baseUrl: "src", plugins: [{ transform: "./transformer.js" }] }, include: ["src"] }, null, 1));
w("src/shared/net/combat.ts", `import nw from "@rbxts/netweave";

export interface Equip {
	slot: nw.Range<"u8", 0, 9>;
	mode: "primary" | "secondary";
	note?: nw.Str<1, 16>;
	targets: nw.List<nw.u16, 0, 8>;
	who: Player;
	aim: boolean;
	action: { tag: "move"; value: { x: nw.u8; y: nw.u8 } } | { tag: "wait"; value: nw.u8 };
}

export const alive = nw.policy<unknown>(() => ctx => (ctx.humanoid !== undefined ? nw.allow() : nw.deny("dead")));

export const combat = nw.namespace("combat", {
	equip: nw.command({ data: nw.schema<Equip>(), rate: 5, authorize: alive }),
	menu: nw.signal({ data: nw.schema<{ screen: nw.u8 }>(), rate: 2 }),
	loadout: nw.event({ data: nw.schema<{ primary: nw.u16 }>(), audience: nw.audience.owner }),
});
`);
w("src/shared/hand.ts", `import nw from "@rbxts/netweave";

export const handSchema = nw.types.struct({
	slot: nw.types.u8(0, 9),
	mode: nw.types.enum({ primary: true, secondary: true }),
	note: nw.types.optional(nw.types.string(1, 16)),
	targets: nw.types.array(nw.types.u16, 0, 8),
	who: nw.types.player,
	aim: nw.types.boolean,
	action: nw.types.union({ move: nw.types.struct({ x: nw.types.u8, y: nw.types.u8 }), wait: nw.types.u8 }),
});
`);
w("src/server/main.server.ts", `import nw from "@rbxts/netweave";
import { combat } from "shared/net/combat";

function equipFor(player: Player, slot: number) {
	print(player, slot);
}

class CombatServer {
	@nw.On(combat.server.equip)
	static onEquip(this: void, ctx: nw.Ctx, chosen: nw.Trusted<{ slot: number }>) {
		equipFor(ctx.player, chosen.slot);
	}
}
`);
w("src/client/main.client.ts", `import nw from "@rbxts/netweave";
import type { Equip } from "shared/net/combat";

nw.declareAll();

export function describe(value: Equip): string {
	return \`\${value.slot}\`;
}
`);
