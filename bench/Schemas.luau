--!strict

--[[
	The schemas PLAN-M3 measures, and one honest value for each.

	Six shapes, chosen for where they land in netweave's own codec (packages/netweave/src/codec/Serdes.luau):

	  equip       a small command with a flag: the per-field closure loop, inside one claimed block
	  move        five numbers and nothing else: the fused writer, netweave's best case
	  entities    100 structs of six u8, netweave's own ArrayHeavy (bench/profile.luau there), for a
	              number that can be set beside the ones netweave recorded
	  snapshot    a dynamic array of structs that carry flags: a scope per element, counted framing
	  profile     strings, a map, a set, an optional: the shape PLAN-M0's consumer replicates
	  everything  PLAN-M0's consumer's 49-field struct, every kind of type at once

	`stats` is the flat struct a game replicates per player, measured through the patch codec
	(replication/Delta.luau) rather than the payload one.

	Under lune `Vector2`, `Vector3`, `CFrame` and `Color3` are globals bench/run.luau sets from
	@lune/roblox, where they are userdata and each field read is a call into Rust. So `everything`
	under lune is a check that the bytes agree and not a time worth quoting; its time is Studio's.
]]

local t = require("../packages/netweave/src/types")

export type Case = {
	name: string,
	about: string,
	schema: any,
	value: any,
	--[[ Whether the value holds Roblox datatypes, which under lune are slow stand-ins. ]]
	roblox: boolean,
}

local Schemas = {}

local Equip = t.struct({ slot = t.u8(0, 9), mode = t.enum({ primary = true, secondary = true }) })

local Move = t.struct({
	dx = t.f32(-1, 1),
	dz = t.f32(-1, 1),
	yaw = t.f32(-180, 180),
	pitch = t.f32(-90, 90),
	seq = t.u16,
})

local ENTITIES = 100

local Entities = t.array(
	t.struct({
		id = t.u8,
		x = t.u8,
		y = t.u8,
		z = t.u8,
		orientation = t.u8,
		animation = t.u8,
	}),
	ENTITIES,
	ENTITIES
)

local SNAPSHOT = 16

local Snapshot = t.array(
	t.struct({
		id = t.u16,
		x = t.f32,
		y = t.f32,
		z = t.f32,
		hp = t.u8(0, 100),
		alive = t.boolean,
		team = t.enum({ red = true, blue = true, green = true }),
	}),
	0,
	32
)

local Profile = t.struct({
	hp = t.u8,
	gold = t.u32,
	bag = t.map(t.string(1, 8), t.u16),
	perks = t.set(t.string(1, 8)),
	slots = t.array(t.u8, 2),
	title = t.optional(t.string(1, 16)),
})

local Stats = t.struct({
	hp = t.u8(0, 100),
	level = t.u8,
	gold = t.u32,
	xp = t.u32,
	stamina = t.f32(0, 1),
	alive = t.boolean,
})

--[[ tests/consumer/hand.luau, field for field. ]]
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

local function entities(): any
	local list = table.create(ENTITIES)

	for index = 1, ENTITIES do
		list[index] = {
			id = (index * 7) % 256,
			x = (index * 13) % 256,
			y = (index * 29) % 256,
			z = (index * 31) % 256,
			orientation = (index * 37) % 256,
			animation = (index * 41) % 256,
		}
	end

	return list
end

local TEAMS = { "red", "blue", "green" }

local function snapshot(): any
	local list = table.create(SNAPSHOT)

	for index = 1, SNAPSHOT do
		list[index] = {
			id = index * 257,
			x = index * 1.5,
			y = 4,
			z = -index * 2.25,
			hp = (index * 13) % 101,
			alive = index % 3 ~= 0,
			team = TEAMS[index % 3 + 1],
		}
	end

	return list
end

--[[ tests/consumer/src/shared/values.ts, value for value. ]]
local function everything(): any
	return {
		u8 = 255,
		u8In = 10,
		u16 = 65535,
		u32 = 4294967295,
		u53 = 9007199254740992,
		i8 = -128,
		i16 = -300,
		i32 = -2147483648,
		i53 = -9007199254740992,
		f32 = -12.5,
		f64 = 0.1,
		steps = 0.75,
		flag = false,
		text = "",
		bounded = "sixteen bytes ok",
		utf8 = "한글",
		charset = "a_1",
		pattern = "b7",
		blob = buffer.fromstring("\0\xff\x01"),
		blobIn = buffer.fromstring(""),
		flat = Vector2.new(1.5, -2),
		flatIn = Vector2.new(-1024, 7),
		point = Vector3.new(1, 2.5, -3),
		pointIn = Vector3.new(100, -200, 300),
		facing = Vector3.new(0, -1, 0),
		facingIn = Vector3.new(1, 0, 0),
		frame = CFrame.new(1, 2, 3) * CFrame.fromAxisAngle(Vector3.new(0, 1, 0), 1),
		frameIn = CFrame.new(-4, 5, 6) * CFrame.fromAxisAngle(Vector3.new(1, 0, 0), -2),
		color = Color3.fromRGB(255, 0, 51),
		mode = "secondary",
		version = "v1",
		answer = 42,
		yes = true,
		present = 9,
		fallback = 5,
		fallbackSent = "sent",
		fixed = { 1, 2, 3 },
		sparse = { 4, nil :: any, 6 },
		list = { "a", "", "c" },
		loose = {},
		scores = { red = 3, blue = 0 },
		byMode = { primary = { ammo = 30 } },
		tags = { x = true, y = true },
		ids = { [1] = true, [65535] = true },
		nested = { inner = { depth = 1 } },
		act = { tag = "say", value = { words = "hello", loud = true } },
		onlyAct = { tag = "only", value = 5 },
		onlyMode = "only",
	}
end

--[=[
	The payload cases, in the order the tables print them.

	Built on call rather than at require, because `everything` needs the Roblox datatypes to exist
	and under lune they are set after this module's own requires resolve.
]=]
function Schemas.cases(): { Case }
	return {
		{
			name = "equip",
			about = "command, u8 + enum (2 B, static)",
			schema = Equip,
			value = { slot = 3, mode = "secondary" },
			roblox = false,
		},
		{
			name = "move",
			about = "intent, 4 f32 + u16 (18 B, static, fused)",
			schema = Move,
			value = { dx = 0.25, dz = -1, yaw = 135.5, pitch = -12.25, seq = 40000 },
			roblox = false,
		},
		{
			name = "entities",
			about = "100 x 6 u8 (600 B, static, fused): netweave's ArrayHeavy",
			schema = Entities,
			value = entities(),
			roblox = false,
		},
		{
			name = "snapshot",
			about = "16 of 0..32 x { u16, 3 f32, u8, boolean, enum } (257 B, counted)",
			schema = Snapshot,
			value = snapshot(),
			roblox = false,
		},
		{
			name = "profile",
			about = "u8, u32, map, set, u8[2], optional string (counted)",
			schema = Profile,
			value = {
				hp = 100,
				gold = 500,
				bag = { potion = 2, arrow = 40 },
				perks = { swift = true },
				slots = { 1, 2 },
			},
			roblox = false,
		},
		{
			name = "everything",
			about = "49 fields, every kind (counted)",
			schema = Everything,
			value = everything(),
			roblox = true,
		},
	}
end

--[=[
	Every value the hand-written codec of a case is checked against netweave's with. The first is
	the one the times are of; the rest take the branches it does not: the other side of each
	optional, each branch of a union, an empty and a full container, each component a compact
	cframe can leave out.
]=]
function Schemas.values(name: string): { any }
	local timed: any = nil

	for _, case in Schemas.cases() do
		if case.name == name then
			timed = case.value
		end
	end

	if name == "equip" then
		return { timed, { slot = 0, mode = "primary" }, { slot = 9, mode = "secondary" } }
	elseif name == "move" then
		return { timed, { dx = -1, dz = 1, yaw = -180, pitch = 90, seq = 0 } }
	elseif name == "snapshot" then
		local full = table.create(32)

		for index = 1, 32 do
			full[index] = {
				id = 65535 - index,
				x = -1e30,
				y = 0,
				z = 1e-30,
				hp = 100,
				alive = index % 2 == 0,
				team = TEAMS[index % 3 + 1],
			}
		end

		return { timed, {}, full }
	elseif name == "profile" then
		return {
			timed,
			{ hp = 0, gold = 0, bag = {}, perks = {}, slots = { 0, 255 }, title = "a" },
			{
				hp = 255,
				gold = 4294967295,
				bag = { a = 65535, abcdefgh = 0, mid = 7 },
				perks = { a = true, abcdefgh = true },
				slots = { 255, 0 },
				title = "sixteen bytes ok",
			},
		}
	elseif name == "everything" then
		local moving = everything()
		moving.absent = 7
		moving.act = { tag = "move", value = Vector3.new(-1, 0.5, 2) }
		moving.fallback = 6
		moving.fallbackSent = "none"
		moving.flag = true
		moving.mode = "primary"
		moving.present = nil
		moving.sparse = { nil :: any, 5, nil :: any }
		moving.loose = { 1, 2, 65535 }
		moving.list = { "abcdefgh", "abcdefgh", "abcdefgh", "abcdefgh" }
		moving.nested = { inner = { depth = 255 }, maybe = { depth = 2 } }
		moving.byMode = { primary = { ammo = 0 }, secondary = { ammo = 255 } }
		moving.frameIn = CFrame.new(2048, -2048, 0) * CFrame.fromAxisAngle(Vector3.new(0, 0, 1), 3)
		moving.text = "some text that is longer than the rest"
		moving.blob = buffer.fromstring("")
		moving.blobIn = buffer.fromstring("0123456789abcdef")
		moving.steps = 0
		moving.facingIn = Vector3.new(0, 0, -1)

		local idle = everything()
		idle.act = { tag = "idle", value = true }
		idle.fallback = nil
		idle.fallbackSent = nil
		idle.sparse = { 1, 2, 3 }
		idle.scores = {}
		idle.tags = {}
		idle.ids = {}
		idle.byMode = {}
		idle.list = {}
		idle.frameIn = CFrame.new(1, 2, 3) * CFrame.fromAxisAngle(Vector3.new(0, 1, 0), 0.1)
		idle.frame = CFrame.new(0, 0, 0)
		idle.steps = 1
		idle.act = { tag = "idle", value = true }

		local turned = everything()
		turned.frameIn = CFrame.new(0, 0, 0) * CFrame.fromAxisAngle(Vector3.new(0, 1, 0), -3)
		turned.act = { tag = "say", value = { words = "a", loud = false } }

		return { timed, moving, idle, turned }
	end

	return { timed }
end

--[=[
	The replicated shape: the schema, the value a client is first sent, and the same value after
	one field moved.
]=]
function Schemas.stats(): (any, any, any)
	local first = { hp = 100, level = 7, gold = 1500, xp = 123456, stamina = 0.5, alive = true }
	local moved = table.clone(first)
	moved.gold = 1501

	return Stats, first, moved
end

return Schemas
