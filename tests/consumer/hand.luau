--!strict

--[[
	The declarations of tests/consumer/src/shared, a second time and in Luau, against the same runtime.

	    lune run tests/consumer/hand <signature.txt>

	The protocol signature is the text both peers hash, so equal bytes mean that what roblox-ts compiled
	declares the same wire as what a Luau game would have written. Rates, policies, audiences and stores
	are not in it and are as short here as they can be. The first argument is what the consumer printed.
]]

local fs = require("@lune/fs")
local process = require("@lune/process")
local roblox = require("@lune/roblox")

local nw = require("../../packages/netweave/src/netweave")
local t = nw.types

local alive = nw.policy(function()
	return function()
		return nw.allow()
	end
end)

local everyone = nw.audience.everyone
local store = nw.store.of({})

local Everything = t.struct({
	u8 = t.u8,
	u8In = t.u8(10, 20),
	u16 = t.u16,
	u32 = t.u32,
	u53 = t.u53,
	i8 = t.i8,
	i16 = t.i16(-300, 300),
	i32 = t.i32,
	i53 = t.i53,
	f32 = t.f32(-1000, 1000),
	f64 = t.f64,
	steps = t.quantized(0, 1, 0.25),
	flag = t.boolean,
	text = t.string,
	bounded = t.string(1, 16),
	utf8 = t.string(1, 24, { utf8 = true }),
	charset = t.string(1, 8, { charset = "%w_" }),
	pattern = t.string(1, 8, { pattern = "%a%d" }),
	blob = t.buffer,
	blobIn = t.buffer(0, 16),
	flat = t.vector2,
	flatIn = t.vector2(t.i16(-1024, 1024)),
	point = t.vector3,
	pointIn = t.vector3(t.i16(-2048, 2048)),
	facing = t.unitVector3,
	facingIn = t.unitVector3(t.quantized(-1, 1, 2 / 254)),
	frame = t.cframe,
	frameIn = t.cframe(t.i16(-2048, 2048)),
	color = t.color3,
	mode = t.enum({ primary = true, secondary = true }),
	version = t.literal("v1"),
	answer = t.literal(42),
	yes = t.literal(true),
	present = t.optional(t.u8),
	absent = t.optional(t.u8),
	fallback = t.optional(t.u8, 5),
	fallbackSent = t.optional(t.string(0, 8), "none"),
	fixed = t.array(t.u8, 3),
	sparse = t.array(t.optional(t.u8), 3),
	list = t.array(t.string(0, 8), 0, 4),
	loose = t.array(t.u16),
	scores = t.map(t.string(1, 8), t.u16),
	byMode = t.map(t.enum({ primary = true, secondary = true }), t.struct({ ammo = t.u8 })),
	tags = t.set(t.string(1, 8)),
	ids = t.set(t.u16),
	nested = t.struct({
		inner = t.struct({ depth = t.u8 }),
		maybe = t.optional(t.struct({ depth = t.u8 })),
	}),
	act = t.union({
		idle = t.literal(true),
		move = t.vector3,
		say = t.struct({ words = t.string(1, 32), loud = t.boolean }),
	}),
	onlyAct = t.union({ only = t.u8 }),
	onlyMode = t.enum({ only = true }),
})

local Act = t.union({
	idle = t.literal(true),
	heal = t.u8(1, 100),
	trade = t.struct({ offer = t.map(t.string(1, 8), t.u8), note = t.optional(t.string(1, 16)) }),
})

local Equip = t.struct({ slot = t.u8(0, 9), mode = t.enum({ primary = true, secondary = true }) })

local Touch = t.struct({
	any = t.instance,
	part = t.instance("Part", { descendantOf = roblox.Instance.new("Folder") :: any }),
	who = t.player,
})

local Profile = t.struct({
	hp = t.u8,
	gold = t.u32,
	bag = t.map(t.string(1, 8), t.u16),
	perks = t.set(t.string(1, 8)),
	slots = t.array(t.u8, 2),
	title = t.optional(t.string(1, 16)),
})

nw.namespace("combat", {
	everything = nw.command({ data = Everything, rate = 1, authorize = alive }),
	act = nw.command({ data = Act, rate = 1, authorize = alive }),
	touch = nw.command({ data = Touch, rate = 1, authorize = alive }),

	equip = nw.command({ data = Equip, rate = 1, authorize = alive }),
	equipBare = nw.command({ data = Equip, rate = 1, authorize = alive }),
	spend = nw.command({ data = t.u16, rate = 1, authorize = alive }),
	buy = nw.command({ data = t.u8, rate = 1, authorize = alive }),
	refused = nw.command({ data = t.u8, rate = 1, authorize = alive }),

	aim = nw.intent({ data = t.struct({ pitch = t.f32(-90, 90) }), rate = 1 }),
	lean = nw.intent({ data = t.i8(-1, 1), rate = 1 }),

	menu = nw.signal({ data = t.struct({ screen = t.u8(0, 8) }), rate = 1 }),
	flood = nw.signal({ data = t.u8, rate = 1 }),
	broken = nw.signal({ data = t.u8, rate = 1 }),
	late = nw.signal({ data = t.u8, rate = 1 }),
	steps = nw.signal({ data = t.array(t.u8, 0, 8), rate = 1 }),
	maybe = nw.signal({ data = t.optional(t.struct({ a = t.u8 })), rate = 1 }),

	price = nw.query({ args = t.u8, returns = t.u32, rate = 1, timeout = 1, authorize = alive }),
	echo = nw.query({ args = Everything, returns = Everything, rate = 1, timeout = 1, authorize = alive }),
	slow = nw.query({ args = t.u8, returns = t.string(0, 64), rate = 1, timeout = 1, authorize = alive }),
	breaks = nw.query({ args = t.boolean, returns = t.u8(0, 9), rate = 1, timeout = 1, authorize = alive }),
	distinct = nw.query({
		args = t.array(t.u8, 0, 8),
		returns = t.set(t.u8),
		rate = 1,
		timeout = 1,
		authorize = alive,
	}),
	nobody = nw.query({ args = t.u8, returns = t.u8, rate = 1, timeout = 1, authorize = alive }),
})

nw.namespace("world", {
	clock = nw.state({ data = t.struct({ round = t.u8 }), audience = everyone }),
	where = nw.state({ data = t.struct({ at = t.vector3 }), audience = everyone }),
	wallet = nw.state({ data = t.u32, audience = everyone }),
	heavy = nw.state({ data = t.string(0, 200), audience = everyone }),
	notice = nw.event({ data = t.string(1, 64), audience = everyone }),
	whisper = nw.event({ data = Act, audience = everyone }),
	loot = nw.event({ data = t.map(t.string(1, 8), t.u16), audience = everyone }),
	guest = nw.event({ data = t.optional(t.player), audience = everyone }),

	profiles = nw.replicate({ subject = t.u16, data = Profile, audience = everyone, store = store }),
	wallets = nw.replicate({
		subject = t.player,
		data = t.struct({ gold = t.u32 }),
		audience = everyone,
		store = store,
	}),
	doors = nw.replicate({
		subject = t.string(1, 16),
		data = t.struct({ open = t.boolean }),
		audience = everyone,
		store = store,
	}),
	flags = nw.replicate({
		subject = t.string(1, 16),
		data = t.struct({ on = t.boolean }),
		audience = everyone,
		store = store,
	}),
	beacons = nw.replicate({
		subject = t.string(1, 16),
		data = t.struct({ lit = t.boolean }),
		audience = everyone,
		store = store,
	}),
	tallies = nw.replicate({
		subject = t.enum({ red = true, blue = true }),
		data = t.u32,
		audience = everyone,
		store = store,
	}),
	moods = nw.replicate({ subject = t.boolean, data = Act, audience = everyone, store = store }),
})

nw.namespace("session", {
	ready = nw.signal({ data = t.literal(true), rate = 1 }),
	asked = nw.signal({ data = t.literal(true), rate = 1 }),
	heard = nw.signal({ data = t.literal(true), rate = 1 }),
	step = nw.event({ data = t.u8, audience = everyone }),
	hash = nw.query({ args = t.literal(true), returns = t.u32, rate = 1, timeout = 1, authorize = alive }),
})

local path = process.args[1]
if not path then
	print("usage: lune run tests/consumer/hand <signature.txt>")
	process.exit(1)
end

local compiled = fs.readFile(path)
local written = nw.signature()

if compiled == "" or compiled ~= written then
	--[[ A channel's lines follow its name, so a difference is reported under the last name above it. ]]
	local theirs = string.split(compiled, "\n")
	local ours = string.split(written, "\n")
	local channel = "the first channel"
	local shown = 0
	for index = 1, math.max(#theirs, #ours) do
		local there, here = theirs[index] or "(nothing)", ours[index] or "(nothing)"
		if string.match(here, "^%w+%.%w+|") then
			channel = here
		end
		if there ~= here and shown < 5 then
			shown += 1
			print(`line {index}, under {channel}`)
			print(`  compiled: {there}`)
			print(`  by hand:  {here}`)
		end
	end
	print(`the consumer's signature is not the hand-written one ({#compiled} and {#written} bytes)`)
	process.exit(1)
end

print(`{#written} bytes, {nw.protocol().count} channels, hash {nw.protocol().hash}`)
