const fs = require("fs"), path = require("path");
const X = __dirname, C = X + "/consumer";
const w = (f, c) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, c); };
w(C + "/tsconfig.json", JSON.stringify({ compilerOptions: { allowSyntheticDefaultImports: true, downlevelIteration: true, module: "commonjs", moduleResolution: "Node", noLib: true, resolveJsonModule: true, forceConsistentCasingInFileNames: true, moduleDetection: "force", strict: true, target: "ESNext", declaration: true, typeRoots: ["node_modules/@rbxts"], rootDir: "src", outDir: "out", baseUrl: "src" }, include: ["src"] }, null, 1));
w(C + "/src/shared/combat.ts", `import nw, { types as t } from "@rbxts/netweave";

const Equip = t.struct({ slot: t.u8(0, 9), mode: t.enum({ primary: true, secondary: true }), note: t.optional(t.string(1, 16)), tags: t.set(t.string(1, 8)) });
export type Equip = t.PayloadOf<typeof Equip>;
const alive = nw.policy<unknown>(() => ctx => (ctx.humanoid !== undefined ? nw.allow() : nw.deny("dead")));
const owns = nw.policy<Equip>((config: { slots?: number }) => {
	const slots = config.slots ?? 3;
	return (_ctx, request) => (request.slot > slots ? nw.deny("slot") : nw.allow(request));
});
export const world = new Map<number, { hp: number; gold: number }>();

export const combat = nw.namespace("combat", {
	equip: nw.command({ data: Equip, rate: 5, authorize: nw.all(alive, owns({ slots: 3 })) }),
	aim: nw.intent({ data: t.struct({ pitch: t.f32(-90, 90) }), rate: 60, unreliable: true }),
	menu: nw.signal({ data: t.struct({ screen: t.u8(0, 8) }), rate: 2 }),
	price: nw.query({ args: t.u16, returns: t.u32(0, 1000000), rate: 5, timeout: 5, authorize: alive }),
	where: nw.state({ data: t.struct({ id: t.u16 }), audience: nw.audience.nearby(120), unreliable: true }),
	notice: nw.event({ data: t.string(1, 64), audience: nw.audience.everyone }),
	vault: nw.replicate({ subject: t.u16, data: t.struct({ hp: t.u8, gold: t.u16 }), audience: nw.audience.everyone, store: nw.store.of(world) }),
});
`);
w(C + "/src/server/main.server.ts", `import nw from "@rbxts/netweave";
import { combat, world } from "shared/combat";

combat.server.equip.listen((ctx, v) => print(ctx.player, v.slot));
combat.server.aim.listen((_ctx, v) => print(v.pitch));
combat.server.menu.listen((_ctx, v) => print(v.screen));
combat.server.price.handle((_ctx, id) => id * 2);
combat.server.notice.broadcast("hello");
world.set(1, { hp: 10, gold: 500 });
const [ok, why] = nw.validate(nw.types.u8(0, 9), 12);
print("validate", ok, why);
const detach = nw.observe(r => print(r.channel, r.stage));
detach();
print("rules", nw.config.describe().size(), nw.diagnostics().total);
print("hash", nw.protocol().hash);
print(nw.signature());
`);
w(C + "/src/client/main.client.ts", `import nw from "@rbxts/netweave";
import { combat } from "shared/combat";

combat.client.notice.listen(v => print(v));
combat.client.where.listen(v => print(v.id));
combat.client.vault.listen((subject, v) => print(subject, v?.hp));
combat.client.equip.send({ slot: 1, mode: "primary", tags: new Set(["a"]) });
combat.client.menu.send({ screen: 2 });
const [sent, err] = pcall(() => combat.client.menu.send({ screen: 99 }));
print("out of range send", sent, err);
print("hash", nw.protocol().hash);
`);
w(X + "/repo/hand.luau", `local nw = require("./packages/netweave/src/netweave")
local t = require("./packages/netweave/src/types")
local alive = nw.policy(function() return function(ctx) return if ctx.humanoid ~= nil then nw.allow() else nw.deny("dead") end end)
nw.namespace("combat", {
	equip = nw.command({ data = t.struct({ slot = t.u8(0, 9), mode = t.enum({ primary = true, secondary = true }), note = t.optional(t.string(1, 16)), tags = t.set(t.string(1, 8)) }), rate = 5, authorize = nw.all(alive, alive) }),
	aim = nw.intent({ data = t.struct({ pitch = t.f32(-90, 90) }), rate = 60, unreliable = true }),
	menu = nw.signal({ data = t.struct({ screen = t.u8(0, 8) }), rate = 2 }),
	price = nw.query({ args = t.u16, returns = t.u32(0, 1000000), rate = 5, timeout = 5, authorize = alive }),
	where = nw.state({ data = t.struct({ id = t.u16 }), audience = nw.audience.nearby(120), unreliable = true }),
	notice = nw.event({ data = t.string(1, 64), audience = nw.audience.everyone }),
	vault = nw.replicate({ subject = t.u16, data = t.struct({ hp = t.u8, gold = t.u16 }), audience = nw.audience.everyone, store = nw.store.of({}) }),
})
print("hash", nw.protocol().hash)
print(nw.signature())
`);
// 역할(server|client)을 받는 place 실행기. W3 의 place.luau 를 고친 것
let p = fs.readFileSync(X + "/../w3/lunerun/place.luau", "utf8");
p = p.replace('local testPlacePath = process.args[1]', 'local testPlacePath = process.args[1]\nlocal ROLE = process.args[2] or "server"')
	.replace('{ IsServer = true, IsClient = false, IsStudio = true, IsRunning = false }', '{ IsServer = ROLE == "server", IsClient = ROLE == "client", IsStudio = true, IsRunning = false }')
	.replace('runRobloxScript(game:GetService("ServerScriptService").TS.main)', `if ROLE == "server" then
	runRobloxScript(game:GetService("ServerScriptService").TS.main)
else
	local folder = roblox.Instance.new("Folder"); folder.Name = "NETWEAVE"
	for name, class in { Reliable = "RemoteEvent", Unreliable = "UnreliableRemoteEvent" } do
		local r = roblox.Instance.new(class); r.Name = name; r.Parent = folder
	end
	folder.Parent = game:GetService("ReplicatedStorage")
	for _, cls in { "RemoteEvent", "UnreliableRemoteEvent" } do
		roblox.implementProperty(cls, "OnClientEvent", function() return { Connect = function() end } end, function() end)
	end
	runRobloxScript(game:GetService("StarterPlayer").StarterPlayerScripts.TS.main)
end`);
w(X + "/repo/place.luau", p);
