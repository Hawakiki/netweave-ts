local nw = require("./packages/netweave/src/netweave")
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
