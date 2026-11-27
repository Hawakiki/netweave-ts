--!strict
--!optimize 2

--[[
	The codecs of bench/Schemas.luau, written out by hand for one schema each.

	This is what PLAN-M3 would have the transformer emit, written the way a person would to find out
	how fast that can be: the bytes, the refusals and the raised errors of netweave's own codec
	(packages/netweave/src/codec/Serdes.luau), with every decision the schema already made spelled as a
	constant. bench/Measure.luau checks the bytes against netweave's before it times anything.

	What is different from Serdes, and all of it is what generated code could do:

	  * no closure per field and no table of flags: a field is a few lines, a flag is a bit of a local
	  * every primitive is named (`buffer.writeu8(...)`), so each is a fastcall; Serdes can do that
	    only inside a struct of up to eight numbers
	  * one `Buffer.claim` or `Buffer.span` per run of bytes whose size is known, and where sizes
	    depend on the value they are added up first
	  * a check the schema makes impossible is not written (a full-range `u8` cannot arrive out of range)

	What is the same: a writer raises on a value the schema forbids and a reader never raises, it
	rejects through `Buffer.reject`. A reader here returns at the first rejection where Serdes reads on
	with placeholder values; what the caller sees is the same, because Serdes drops the value once
	anything was rejected. A payload with two faults can be refused for the other one of the two.

	Everything goes through functions the vendored Buffer module already has (`claim`, `reserve`,
	`span`, `limit`, `seek`, `reject`), which is the point: this plugs in with no change to netweave.
]]

local Buffer = require("../packages/netweave/src/codec/Buffer")

local claim = Buffer.claim
local reserve = Buffer.reserve
local span = Buffer.span
local reject = Buffer.reject
local rejected = Buffer.rejected
local clearRejection = Buffer.clearRejection

export type Codec = {
	write: (value: any) -> (),
	read: () -> (any, string?),
}

export type Delta = {
	write: (old: any, new: any) -> boolean,
	apply: (base: any) -> (any, string?),
}

local FLT_MAX = 3.4028234663852886e+38
local DBL_MAX = 1.7976931348623157e+308
local WHOLE_MAX = 9007199254740992
local UNIT_TOLERANCE = 1e-3
local QUATERNION_SCALE = 32767 * math.sqrt(2)
local QUATERNION_MAX_REST = 0.75 + 3 * (1 / QUATERNION_SCALE)

local TRUNCATED = "truncated"
local NUMBER = "number out of range"
local LENGTH = "length out of range"
local NO_BASELINE = "a change patched a subject this endpoint has no baseline for"

-- ---------------------------------------------------------------------------------------------
-- The cold halves. Each is reached when an error is about to be raised, never otherwise.
-- ---------------------------------------------------------------------------------------------

local function missing(name: string): never
	error(`[netweave] field "{name}" is missing`)
end

--[[ `Serdes.refuseField`, word for word: asked again here because getting here means raising. ]]
local function refuseNumber(name: string?, value: any, min: number, max: number, storage: string): never
	if value == nil and name then
		error(`[netweave] field "{name}" is missing`)
	end

	if not (value >= min and value <= max) then
		error(`[netweave] {value} is outside the declared range {min}..{max}`)
	end

	error(`[netweave] {value} is not a whole number, and this field is stored as {storage}`)
end

local function refuseLength(label: string, count: number, min: number, max: number): never
	if min == max then
		error(`[netweave] {label} must hold exactly {min}, got {count}`)
	end

	error(`[netweave] {label} holds {count}, outside the declared {min}..{max}`)
end

local function refuseBoolean(name: string, value: any): never
	if value == nil then
		error(`[netweave] field "{name}" is missing`)
	end

	error(`[netweave] a boolean field was given {typeof(value)}`)
end

local function refuseVariant(name: string?, value: any): never
	if value == nil and name then
		error(`[netweave] field "{name}" is missing`)
	end

	error(`[netweave] "{tostring(value)}" is not a variant of this enum`)
end

local function refuseBranch(value: any): never
	if type(value) ~= "table" then
		error(
			`[netweave] a union field was given {typeof(value)}, and it takes a tag and a value: `
				.. `\{ tag = "move", value = ... \}`
		)
	end

	error(`[netweave] "{tostring(value.tag)}" is not a branch of this union`)
end

local function refuseLiteral(name: string, value: any, literal: any): never
	if value == nil then
		error(`[netweave] field "{name}" is missing`)
	end

	error(`[netweave] {tostring(value)} is not the literal {tostring(literal)} this field declares`)
end

local function refusePattern(value: string, pattern: string): never
	error(`[netweave] "{value}" does not match the pattern {pattern} the schema declares`)
end

--[[ What a reader returns when it stops. The first reason wins, as in `Buffer.reject`. ]]
local function refused(reason: string): (any, string?)
	reject(reason)
	return nil, rejected()
end

-- ---------------------------------------------------------------------------------------------
-- equip: [flags u8: mode][slot u8]
-- ---------------------------------------------------------------------------------------------

local function writeEquip(value: any)
	local mode = value.mode
	local tag: number

	if mode == "primary" then
		tag = 0
	elseif mode == "secondary" then
		tag = 1
	else
		tag = refuseVariant("mode", mode)
	end

	local slot = value.slot

	if slot == nil or not (slot >= 0 and slot <= 9) or slot % 1 ~= 0 then
		refuseNumber("slot", slot, 0, 9, "u8")
	end

	local out, at = claim(2)
	buffer.writeu8(out, at, tag)
	buffer.writeu8(out, at + 1, slot)
end

local function readEquip(): (any, string?)
	clearRejection()

	local src, at = span(2)

	if src == nil then
		return nil, rejected()
	end

	local slot = buffer.readu8(src, at + 1)

	if slot > 9 then
		return refused(NUMBER)
	end

	return { mode = if buffer.readu8(src, at) % 2 == 1 then "secondary" else "primary", slot = slot }, nil
end

-- ---------------------------------------------------------------------------------------------
-- move: [dx f32][dz f32][pitch f32][seq u16][yaw f32]
-- ---------------------------------------------------------------------------------------------

local function writeMove(value: any)
	local dx, dz, pitch, seq, yaw = value.dx, value.dz, value.pitch, value.seq, value.yaw

	if dx == nil or not (dx >= -1 and dx <= 1) then
		refuseNumber("dx", dx, -1, 1, "f32")
	end

	if dz == nil or not (dz >= -1 and dz <= 1) then
		refuseNumber("dz", dz, -1, 1, "f32")
	end

	if pitch == nil or not (pitch >= -90 and pitch <= 90) then
		refuseNumber("pitch", pitch, -90, 90, "f32")
	end

	if seq == nil or not (seq >= 0 and seq <= 65535) or seq % 1 ~= 0 then
		refuseNumber("seq", seq, 0, 65535, "u16")
	end

	if yaw == nil or not (yaw >= -180 and yaw <= 180) then
		refuseNumber("yaw", yaw, -180, 180, "f32")
	end

	local out, at = claim(18)
	buffer.writef32(out, at, dx)
	buffer.writef32(out, at + 4, dz)
	buffer.writef32(out, at + 8, pitch)
	buffer.writeu16(out, at + 12, seq)
	buffer.writef32(out, at + 14, yaw)
end

local function readMove(): (any, string?)
	clearRejection()

	local src, at = span(18)

	if src == nil then
		return nil, rejected()
	end

	local dx = buffer.readf32(src, at)
	local dz = buffer.readf32(src, at + 4)
	local pitch = buffer.readf32(src, at + 8)
	local yaw = buffer.readf32(src, at + 14)

	if
		not (dx >= -1 and dx <= 1)
		or not (dz >= -1 and dz <= 1)
		or not (pitch >= -90 and pitch <= 90)
		or not (yaw >= -180 and yaw <= 180)
	then
		return refused(NUMBER)
	end

	return { dx = dx, dz = dz, pitch = pitch, seq = buffer.readu16(src, at + 12), yaw = yaw }, nil
end

-- ---------------------------------------------------------------------------------------------
-- entities: 100 x [animation u8][id u8][orientation u8][x u8][y u8][z u8]
-- ---------------------------------------------------------------------------------------------

local ENTITIES = 100

local function writeEntities(value: any)
	if #value ~= ENTITIES then
		refuseLength("array", #value, ENTITIES, ENTITIES)
	end

	local out, at = claim(ENTITIES * 6)

	for index = 1, ENTITIES do
		local entity = value[index]
		local animation, id, orientation = entity.animation, entity.id, entity.orientation
		local x, y, z = entity.x, entity.y, entity.z

		if animation == nil or not (animation >= 0 and animation <= 255) or animation % 1 ~= 0 then
			refuseNumber("animation", animation, 0, 255, "u8")
		end

		if id == nil or not (id >= 0 and id <= 255) or id % 1 ~= 0 then
			refuseNumber("id", id, 0, 255, "u8")
		end

		if orientation == nil or not (orientation >= 0 and orientation <= 255) or orientation % 1 ~= 0 then
			refuseNumber("orientation", orientation, 0, 255, "u8")
		end

		if x == nil or not (x >= 0 and x <= 255) or x % 1 ~= 0 then
			refuseNumber("x", x, 0, 255, "u8")
		end

		if y == nil or not (y >= 0 and y <= 255) or y % 1 ~= 0 then
			refuseNumber("y", y, 0, 255, "u8")
		end

		if z == nil or not (z >= 0 and z <= 255) or z % 1 ~= 0 then
			refuseNumber("z", z, 0, 255, "u8")
		end

		buffer.writeu8(out, at, animation)
		buffer.writeu8(out, at + 1, id)
		buffer.writeu8(out, at + 2, orientation)
		buffer.writeu8(out, at + 3, x)
		buffer.writeu8(out, at + 4, y)
		buffer.writeu8(out, at + 5, z)
		at += 6
	end
end

local function readEntities(): (any, string?)
	clearRejection()

	local available = Buffer.remaining()

	if ENTITIES * 6 > available then
		return refused(
			`array claims {ENTITIES} elements, needing {ENTITIES * 6} bytes, and {available} remain`
		)
	end

	local src, at = span(ENTITIES * 6)

	if src == nil then
		return nil, rejected()
	end

	local result = table.create(ENTITIES)

	for index = 1, ENTITIES do
		result[index] = {
			animation = buffer.readu8(src, at),
			id = buffer.readu8(src, at + 1),
			orientation = buffer.readu8(src, at + 2),
			x = buffer.readu8(src, at + 3),
			y = buffer.readu8(src, at + 4),
			z = buffer.readu8(src, at + 5),
		}
		at += 6
	end

	return result, nil
end

-- ---------------------------------------------------------------------------------------------
-- snapshot: [count u8] then count x [flags u8: alive, team x2][hp u8][id u16][x f32][y f32][z f32]
-- ---------------------------------------------------------------------------------------------

local function writeSnapshot(value: any)
	local count = #value

	if count > 32 then
		refuseLength("array", count, 0, 32)
	end

	local out, at = claim(1 + count * 16)
	buffer.writeu8(out, at, count)
	at += 1

	for index = 1, count do
		local entry = value[index]
		local alive, hp, id, team = entry.alive, entry.hp, entry.id, entry.team
		local x, y, z = entry.x, entry.y, entry.z
		local flags = 0

		if alive == true then
			flags = 1
		elseif alive ~= false then
			refuseBoolean("alive", alive)
		end

		if hp == nil or not (hp >= 0 and hp <= 100) or hp % 1 ~= 0 then
			refuseNumber("hp", hp, 0, 100, "u8")
		end

		if id == nil or not (id >= 0 and id <= 65535) or id % 1 ~= 0 then
			refuseNumber("id", id, 0, 65535, "u16")
		end

		if team == "green" then
			flags += 2
		elseif team == "red" then
			flags += 4
		elseif team ~= "blue" then
			refuseVariant("team", team)
		end

		if x == nil or not (x >= -FLT_MAX and x <= FLT_MAX) then
			refuseNumber("x", x, -FLT_MAX, FLT_MAX, "f32")
		end

		if y == nil or not (y >= -FLT_MAX and y <= FLT_MAX) then
			refuseNumber("y", y, -FLT_MAX, FLT_MAX, "f32")
		end

		if z == nil or not (z >= -FLT_MAX and z <= FLT_MAX) then
			refuseNumber("z", z, -FLT_MAX, FLT_MAX, "f32")
		end

		buffer.writeu8(out, at, flags)
		buffer.writeu8(out, at + 1, hp)
		buffer.writeu16(out, at + 2, id)
		buffer.writef32(out, at + 4, x)
		buffer.writef32(out, at + 8, y)
		buffer.writef32(out, at + 12, z)
		at += 16
	end
end

local TEAMS = { "blue", "green", "red" }

local function readSnapshot(): (any, string?)
	clearRejection()

	local head, headAt = span(1)

	if head == nil then
		return nil, rejected()
	end

	local count = buffer.readu8(head, headAt)

	if count > 32 then
		return refused(LENGTH)
	end

	local available = Buffer.remaining()

	if count * 15 > available then
		return refused(`array claims {count} elements, needing {count * 15} bytes, and {available} remain`)
	end

	local src, at = span(count * 16)

	if src == nil then
		return nil, rejected()
	end

	local result = table.create(count)

	for index = 1, count do
		local flags = buffer.readu8(src, at)
		local hp = buffer.readu8(src, at + 1)
		local team = TEAMS[flags // 2 % 4 + 1]
		local x = buffer.readf32(src, at + 4)
		local y = buffer.readf32(src, at + 8)
		local z = buffer.readf32(src, at + 12)

		if hp > 100 then
			return refused(NUMBER)
		end

		if team == nil then
			return refused("unknown enum variant")
		end

		if
			not (x >= -FLT_MAX and x <= FLT_MAX)
			or not (y >= -FLT_MAX and y <= FLT_MAX)
			or not (z >= -FLT_MAX and z <= FLT_MAX)
		then
			return refused(NUMBER)
		end

		result[index] = {
			alive = flags % 2 == 1,
			hp = hp,
			id = buffer.readu16(src, at + 2),
			team = team,
			x = x,
			y = y,
			z = z,
		}
		at += 16
	end

	return result, nil
end

-- ---------------------------------------------------------------------------------------------
-- profile: [flags u8: title][bag: u16, (len-1 u8, bytes, u16)...][gold u32][hp u8]
--          [perks: u16, (len-1 u8, bytes)...][slots u8 u8][title: len-1 u8, bytes]
-- ---------------------------------------------------------------------------------------------

local function writeProfile(value: any)
	local bag, gold, hp, perks, slots, title =
		value.bag, value.gold, value.hp, value.perks, value.slots, value.title

	if bag == nil then
		missing("bag")
	end

	if gold == nil or not (gold >= 0 and gold <= 4294967295) or gold % 1 ~= 0 then
		refuseNumber("gold", gold, 0, 4294967295, "u32")
	end

	if hp == nil or not (hp >= 0 and hp <= 255) or hp % 1 ~= 0 then
		refuseNumber("hp", hp, 0, 255, "u8")
	end

	if perks == nil then
		missing("perks")
	end

	if slots == nil then
		missing("slots")
	end

	--[[ The sizes first, so the whole payload is one claim. A map is walked twice either way: Serdes
	     counts it before it writes it. ]]
	local size = 12
	local bagCount = 0

	for key in bag do
		local length = #key

		if length < 1 or length > 8 then
			refuseLength("string", length, 1, 8)
		end

		bagCount += 1
		size += length + 3
	end

	local perkCount = 0

	for key, entry in perks do
		local length = #key

		if length < 1 or length > 8 then
			refuseLength("string", length, 1, 8)
		end

		if entry ~= true then
			refuseLiteral("perks", entry, true)
		end

		perkCount += 1
		size += length + 1
	end

	if bagCount > 65535 then
		refuseLength("map", bagCount, 0, 65535)
	end

	if perkCount > 65535 then
		refuseLength("map", perkCount, 0, 65535)
	end

	if #slots ~= 2 then
		refuseLength("array", #slots, 2, 2)
	end

	local first, second = slots[1], slots[2]

	if not (first >= 0 and first <= 255) or first % 1 ~= 0 then
		refuseNumber(nil, first, 0, 255, "u8")
	end

	if not (second >= 0 and second <= 255) or second % 1 ~= 0 then
		refuseNumber(nil, second, 0, 255, "u8")
	end

	local titleLength = 0

	if title ~= nil then
		titleLength = #title

		if titleLength < 1 or titleLength > 16 then
			refuseLength("string", titleLength, 1, 16)
		end

		size += titleLength + 1
	end

	local out, at = claim(size)
	buffer.writeu8(out, at, if title ~= nil then 1 else 0)
	buffer.writeu16(out, at + 1, bagCount)
	at += 3

	for key, entry in bag do
		local length = #key

		if not (entry >= 0 and entry <= 65535) or entry % 1 ~= 0 then
			refuseNumber(nil, entry, 0, 65535, "u16")
		end

		buffer.writeu8(out, at, length - 1)
		buffer.writestring(out, at + 1, key, length)
		buffer.writeu16(out, at + 1 + length, entry)
		at += length + 3
	end

	buffer.writeu32(out, at, gold)
	buffer.writeu8(out, at + 4, hp)
	buffer.writeu16(out, at + 5, perkCount)
	at += 7

	for key in perks do
		local length = #key
		buffer.writeu8(out, at, length - 1)
		buffer.writestring(out, at + 1, key, length)
		at += length + 1
	end

	buffer.writeu8(out, at, first)
	buffer.writeu8(out, at + 1, second)

	if title ~= nil then
		buffer.writeu8(out, at + 2, titleLength - 1)
		buffer.writestring(out, at + 3, title, titleLength)
	end
end

local function readProfile(): (any, string?)
	clearRejection()

	--[[ The buffer and where it is, once. Every read below checks itself against the packet's end. ]]
	local src, at = span(0)

	if src == nil then
		return nil, rejected()
	end

	local limit = Buffer.limit()

	if at + 3 > limit then
		return refused(TRUNCATED)
	end

	local flags = buffer.readu8(src, at)
	local bagCount = buffer.readu16(src, at + 1)
	at += 3

	local bag = {}

	for _ = 1, bagCount do
		if at + 1 > limit then
			return refused(TRUNCATED)
		end

		local length = buffer.readu8(src, at) + 1

		if length > 8 then
			return refused(LENGTH)
		end

		if at + 3 + length > limit then
			return refused(TRUNCATED)
		end

		bag[buffer.readstring(src, at + 1, length)] = buffer.readu16(src, at + 1 + length)
		at += length + 3
	end

	if at + 7 > limit then
		return refused(TRUNCATED)
	end

	local gold = buffer.readu32(src, at)
	local hp = buffer.readu8(src, at + 4)
	local perkCount = buffer.readu16(src, at + 5)
	at += 7

	local perks = {}

	for _ = 1, perkCount do
		if at + 1 > limit then
			return refused(TRUNCATED)
		end

		local length = buffer.readu8(src, at) + 1

		if length > 8 then
			return refused(LENGTH)
		end

		if at + 1 + length > limit then
			return refused(TRUNCATED)
		end

		perks[buffer.readstring(src, at + 1, length)] = true
		at += length + 1
	end

	if at + 2 > limit then
		return refused(TRUNCATED)
	end

	local slots = { buffer.readu8(src, at), buffer.readu8(src, at + 1) }
	at += 2

	local title: string? = nil

	if flags % 2 == 1 then
		if at + 1 > limit then
			return refused(TRUNCATED)
		end

		local length = buffer.readu8(src, at) + 1

		if length > 16 then
			return refused(LENGTH)
		end

		if at + 1 + length > limit then
			return refused(TRUNCATED)
		end

		title = buffer.readstring(src, at + 1, length)
		at += length + 1
	end

	Buffer.seek(at)

	return { bag = bag, gold = gold, hp = hp, perks = perks, slots = slots, title = title }, nil
end

-- ---------------------------------------------------------------------------------------------
-- everything: 49 fields in name order behind a 15-bit field of flags. The bits, low to high:
--   absent, act x2, act.say.loud, fallback, fallbackSent, flag, frameIn x2, mode, nested.maybe,
--   present, sparse[1], sparse[2], sparse[3]
-- ---------------------------------------------------------------------------------------------

local FACING_STEP = 2 / 254
local FACING_SCALE = 1 / FACING_STEP
local FACING_MAX = math.max(1, -1 + 254 * FACING_STEP)
local FACING_SLACK = UNIT_TOLERANCE + math.sqrt(3) * FACING_STEP / 2
local STEPS_MAX = math.max(1, 4 * 0.25)

local function writeEverything(value: any)
	local flagsAt = reserve(2)
	local flags = 0

	-- absent, act -----------------------------------------------------------------------------

	local absent = value.absent

	if absent ~= nil then
		if not (absent >= 0 and absent <= 255) or absent % 1 ~= 0 then
			refuseNumber(nil, absent, 0, 255, "u8")
		end

		flags += 1

		local out, at = claim(1)
		buffer.writeu8(out, at, absent)
	end

	local act = value.act

	if act == nil then
		missing("act")
	elseif type(act) ~= "table" then
		refuseBranch(act)
	end

	local branch = act.tag

	if branch == "idle" then
		if act.value ~= true then
			refuseLiteral("value", act.value, true)
		end
	elseif branch == "move" then
		local to = act.value
		local out, at = claim(12)

		flags += 2
		buffer.writef32(out, at, to.X)
		buffer.writef32(out, at + 4, to.Y)
		buffer.writef32(out, at + 8, to.Z)
	elseif branch == "say" then
		local say = act.value
		local loud, words = say.loud, say.words

		flags += 4

		if loud == true then
			flags += 8
		elseif loud ~= false then
			refuseBoolean("loud", loud)
		end

		if words == nil then
			missing("words")
		end

		local length = #words

		if length < 1 or length > 32 then
			refuseLength("string", length, 1, 32)
		end

		local out, at = claim(1 + length)
		buffer.writeu8(out, at, length - 1)
		buffer.writestring(out, at + 1, words, length)
	else
		refuseBranch(act)
	end

	if value.answer ~= 42 then
		refuseLiteral("answer", value.answer, 42)
	end

	-- blob, blobIn, bounded --------------------------------------------------------------------

	local blob, blobIn, bounded = value.blob, value.blobIn, value.bounded

	if blob == nil then
		missing("blob")
	elseif blobIn == nil then
		missing("blobIn")
	elseif bounded == nil then
		missing("bounded")
	end

	local blobLength, blobInLength, boundedLength = buffer.len(blob), buffer.len(blobIn), #bounded

	if blobLength > 65535 then
		refuseLength("buffer", blobLength, 0, 65535)
	end

	if blobInLength > 16 then
		refuseLength("buffer", blobInLength, 0, 16)
	end

	if boundedLength < 1 or boundedLength > 16 then
		refuseLength("string", boundedLength, 1, 16)
	end

	do
		local out, at = claim(4 + blobLength + blobInLength + boundedLength)
		buffer.writeu16(out, at, blobLength)
		buffer.copy(out, at + 2, blob, 0, blobLength)
		at += 2 + blobLength
		buffer.writeu8(out, at, blobInLength)
		buffer.copy(out, at + 1, blobIn, 0, blobInLength)
		at += 1 + blobInLength
		buffer.writeu8(out, at, boundedLength - 1)
		buffer.writestring(out, at + 1, bounded, boundedLength)
	end

	-- byMode ------------------------------------------------------------------------------------

	local byMode = value.byMode

	if byMode == nil then
		missing("byMode")
	end

	do
		local count = 0

		for _ in byMode do
			count += 1
		end

		if count > 65535 then
			refuseLength("map", count, 0, 65535)
		end

		local out, at = claim(2 + count * 2)
		buffer.writeu16(out, at, count)
		at += 2

		for key, entry in byMode do
			local ammo = entry.ammo

			if ammo == nil or not (ammo >= 0 and ammo <= 255) or ammo % 1 ~= 0 then
				refuseNumber("ammo", ammo, 0, 255, "u8")
			end

			if key == "primary" then
				buffer.writeu8(out, at, 0)
			elseif key == "secondary" then
				buffer.writeu8(out, at, 1)
			else
				refuseVariant(nil, key)
			end

			buffer.writeu8(out, at + 1, ammo)
			at += 2
		end
	end

	-- charset -----------------------------------------------------------------------------------

	local charset = value.charset

	if charset == nil then
		missing("charset")
	end

	local charsetLength = #charset

	if not string.find(charset, "^[%w_]*$") then
		refusePattern(charset, "[%w_]*")
	end

	if charsetLength < 1 or charsetLength > 8 then
		refuseLength("string", charsetLength, 1, 8)
	end

	-- color .. i8, one claim -------------------------------------------------------------------

	local color, f32, f64 = value.color, value.f32, value.f64
	local facing, facingIn = value.facing, value.facingIn
	local fallback, fallbackSent, fixed = value.fallback, value.fallbackSent, value.fixed
	local flag, flat, flatIn = value.flag, value.flat, value.flatIn
	local frame, frameIn = value.frame, value.frameIn
	local i16, i32, i53, i8 = value.i16, value.i32, value.i53, value.i8

	if color == nil then
		missing("color")
	end

	if f32 == nil or not (f32 >= -1000 and f32 <= 1000) then
		refuseNumber("f32", f32, -1000, 1000, "f32")
	end

	if f64 == nil or not (f64 >= -DBL_MAX and f64 <= DBL_MAX) then
		refuseNumber("f64", f64, -DBL_MAX, DBL_MAX, "f64")
	end

	if facing == nil then
		missing("facing")
	elseif facingIn == nil then
		missing("facingIn")
	end

	local facingX, facingY, facingZ = facingIn.X, facingIn.Y, facingIn.Z

	if not (facingX >= -1 and facingX <= 1) then
		refuseNumber(nil, facingX, -1, 1, "u8")
	end

	if not (facingY >= -1 and facingY <= 1) then
		refuseNumber(nil, facingY, -1, 1, "u8")
	end

	if not (facingZ >= -1 and facingZ <= 1) then
		refuseNumber(nil, facingZ, -1, 1, "u8")
	end

	local size = 97 + charsetLength
	local sendFallback = fallback ~= nil and fallback ~= 5
	local sendFallbackSent = fallbackSent ~= nil and fallbackSent ~= "none"
	local fallbackSentLength = 0

	if sendFallback then
		if not (fallback >= 0 and fallback <= 255) or fallback % 1 ~= 0 then
			refuseNumber(nil, fallback, 0, 255, "u8")
		end

		flags += 16
		size += 1
	end

	if sendFallbackSent then
		fallbackSentLength = #fallbackSent

		if fallbackSentLength > 8 then
			refuseLength("string", fallbackSentLength, 0, 8)
		end

		flags += 32
		size += 1 + fallbackSentLength
	end

	if fixed == nil then
		missing("fixed")
	elseif #fixed ~= 3 then
		refuseLength("array", #fixed, 3, 3)
	end

	local fixed1, fixed2, fixed3 = fixed[1], fixed[2], fixed[3]

	if not (fixed1 >= 0 and fixed1 <= 255) or fixed1 % 1 ~= 0 then
		refuseNumber(nil, fixed1, 0, 255, "u8")
	end

	if not (fixed2 >= 0 and fixed2 <= 255) or fixed2 % 1 ~= 0 then
		refuseNumber(nil, fixed2, 0, 255, "u8")
	end

	if not (fixed3 >= 0 and fixed3 <= 255) or fixed3 % 1 ~= 0 then
		refuseNumber(nil, fixed3, 0, 255, "u8")
	end

	if flag == true then
		flags += 64
	elseif flag ~= false then
		refuseBoolean("flag", flag)
	end

	if flat == nil then
		missing("flat")
	elseif flatIn == nil then
		missing("flatIn")
	end

	local flatX, flatY = flatIn.X, flatIn.Y

	if not (flatX >= -1024 and flatX <= 1024) or flatX % 1 ~= 0 then
		refuseNumber(nil, flatX, -1024, 1024, "u16")
	end

	if not (flatY >= -1024 and flatY <= 1024) or flatY % 1 ~= 0 then
		refuseNumber(nil, flatY, -1024, 1024, "u16")
	end

	if frame == nil then
		missing("frame")
	elseif frameIn == nil then
		missing("frameIn")
	end

	local framePosition = frame.Position
	local frameAxis, frameAngle = frame:ToAxisAngle()

	local inPosition = frameIn.Position
	local inX, inY, inZ = inPosition.X, inPosition.Y, inPosition.Z

	if not (inX >= -2048 and inX <= 2048) or inX % 1 ~= 0 then
		refuseNumber(nil, inX, -2048, 2048, "u16")
	end

	if not (inY >= -2048 and inY <= 2048) or inY % 1 ~= 0 then
		refuseNumber(nil, inY, -2048, 2048, "u16")
	end

	if not (inZ >= -2048 and inZ <= 2048) or inZ % 1 ~= 0 then
		refuseNumber(nil, inZ, -2048, 2048, "u16")
	end

	--[[ Smallest three, as `Serdes` writes a compact cframe: the largest component is left out and
	     its index is two flags. ]]
	local inAxis, inAngle = frameIn:ToAxisAngle()
	local half = inAngle / 2
	local sine = math.sin(half)
	local qx, qy, qz, qw = inAxis.X * sine, inAxis.Y * sine, inAxis.Z * sine, math.cos(half)
	local largest = 0
	local magnitude = math.abs(qx)

	if math.abs(qy) > magnitude then
		largest, magnitude = 1, math.abs(qy)
	end

	if math.abs(qz) > magnitude then
		largest, magnitude = 2, math.abs(qz)
	end

	if math.abs(qw) > magnitude then
		largest = 3
	end

	local sign = if (largest == 0 and qx < 0)
			or (largest == 1 and qy < 0)
			or (largest == 2 and qz < 0)
			or (largest == 3 and qw < 0)
		then -1
		else 1

	flags += largest * 128

	if i16 == nil or not (i16 >= -300 and i16 <= 300) or i16 % 1 ~= 0 then
		refuseNumber("i16", i16, -300, 300, "u16")
	end

	if i32 == nil or not (i32 >= -2147483648 and i32 <= 2147483647) or i32 % 1 ~= 0 then
		refuseNumber("i32", i32, -2147483648, 2147483647, "u32")
	end

	if i53 == nil or not (i53 >= -WHOLE_MAX and i53 <= WHOLE_MAX) or i53 % 1 ~= 0 then
		refuseNumber("i53", i53, -WHOLE_MAX, WHOLE_MAX, "f64")
	end

	if i8 == nil or not (i8 >= -128 and i8 <= 127) or i8 % 1 ~= 0 then
		refuseNumber("i8", i8, -128, 127, "u8")
	end

	do
		local out, at = claim(size)

		buffer.writeu8(out, at, charsetLength - 1)
		buffer.writestring(out, at + 1, charset, charsetLength)
		at += 1 + charsetLength

		buffer.writeu8(out, at, math.clamp(math.round(color.R * 255), 0, 255))
		buffer.writeu8(out, at + 1, math.clamp(math.round(color.G * 255), 0, 255))
		buffer.writeu8(out, at + 2, math.clamp(math.round(color.B * 255), 0, 255))
		buffer.writef32(out, at + 3, f32)
		buffer.writef64(out, at + 7, f64)
		buffer.writef32(out, at + 15, facing.X)
		buffer.writef32(out, at + 19, facing.Y)
		buffer.writef32(out, at + 23, facing.Z)
		buffer.writeu8(out, at + 27, (facingX + 1) * FACING_SCALE + 0.5)
		buffer.writeu8(out, at + 28, (facingY + 1) * FACING_SCALE + 0.5)
		buffer.writeu8(out, at + 29, (facingZ + 1) * FACING_SCALE + 0.5)
		at += 30

		if sendFallback then
			buffer.writeu8(out, at, fallback)
			at += 1
		end

		if sendFallbackSent then
			buffer.writeu8(out, at, fallbackSentLength)
			buffer.writestring(out, at + 1, fallbackSent, fallbackSentLength)
			at += 1 + fallbackSentLength
		end

		buffer.writeu8(out, at, fixed1)
		buffer.writeu8(out, at + 1, fixed2)
		buffer.writeu8(out, at + 2, fixed3)
		buffer.writef32(out, at + 3, flat.X)
		buffer.writef32(out, at + 7, flat.Y)
		buffer.writeu16(out, at + 11, flatX + 1024)
		buffer.writeu16(out, at + 13, flatY + 1024)
		buffer.writef32(out, at + 15, framePosition.X)
		buffer.writef32(out, at + 19, framePosition.Y)
		buffer.writef32(out, at + 23, framePosition.Z)
		buffer.writef32(out, at + 27, frameAxis.X * frameAngle)
		buffer.writef32(out, at + 31, frameAxis.Y * frameAngle)
		buffer.writef32(out, at + 35, frameAxis.Z * frameAngle)
		buffer.writeu16(out, at + 39, inX + 2048)
		buffer.writeu16(out, at + 41, inY + 2048)
		buffer.writeu16(out, at + 43, inZ + 2048)
		at += 45

		if largest ~= 0 then
			buffer.writei16(out, at, math.clamp(math.round(qx * sign * QUATERNION_SCALE), -32767, 32767))
			at += 2
		end

		if largest ~= 1 then
			buffer.writei16(out, at, math.clamp(math.round(qy * sign * QUATERNION_SCALE), -32767, 32767))
			at += 2
		end

		if largest ~= 2 then
			buffer.writei16(out, at, math.clamp(math.round(qz * sign * QUATERNION_SCALE), -32767, 32767))
			at += 2
		end

		if largest ~= 3 then
			buffer.writei16(out, at, math.clamp(math.round(qw * sign * QUATERNION_SCALE), -32767, 32767))
			at += 2
		end

		buffer.writeu16(out, at, i16 + 300)
		buffer.writeu32(out, at + 2, i32 + 2147483648)
		buffer.writef64(out, at + 6, i53)
		buffer.writeu8(out, at + 14, i8 + 128)
	end

	-- ids, list, loose -------------------------------------------------------------------------

	local ids, list, loose = value.ids, value.list, value.loose

	if ids == nil then
		missing("ids")
	elseif list == nil then
		missing("list")
	elseif loose == nil then
		missing("loose")
	end

	do
		local idCount = 0

		for _ in ids do
			idCount += 1
		end

		if idCount > 65535 then
			refuseLength("map", idCount, 0, 65535)
		end

		local listCount = #list

		if listCount > 4 then
			refuseLength("array", listCount, 0, 4)
		end

		local listBytes = listCount

		for index = 1, listCount do
			local length = #list[index]

			if length > 8 then
				refuseLength("string", length, 0, 8)
			end

			listBytes += length
		end

		local looseCount = #loose

		if looseCount > 65535 then
			refuseLength("array", looseCount, 0, 65535)
		end

		local out, at = claim(5 + idCount * 2 + listBytes + looseCount * 2)
		buffer.writeu16(out, at, idCount)
		at += 2

		for key, entry in ids do
			if not (key >= 0 and key <= 65535) or key % 1 ~= 0 then
				refuseNumber(nil, key, 0, 65535, "u16")
			end

			if entry ~= true then
				refuseLiteral("ids", entry, true)
			end

			buffer.writeu16(out, at, key)
			at += 2
		end

		buffer.writeu8(out, at, listCount)
		at += 1

		for index = 1, listCount do
			local item = list[index]
			local length = #item
			buffer.writeu8(out, at, length)
			buffer.writestring(out, at + 1, item, length)
			at += 1 + length
		end

		buffer.writeu16(out, at, looseCount)
		at += 2

		for index = 1, looseCount do
			local item = loose[index]

			if not (item >= 0 and item <= 65535) or item % 1 ~= 0 then
				refuseNumber(nil, item, 0, 65535, "u16")
			end

			buffer.writeu16(out, at, item)
			at += 2
		end
	end

	-- mode .. present, one claim ---------------------------------------------------------------

	local mode = value.mode

	if mode == "secondary" then
		flags += 512
	elseif mode ~= "primary" then
		refuseVariant("mode", mode)
	end

	local nested = value.nested

	if nested == nil then
		missing("nested")
	end

	local inner, maybe = nested.inner, nested.maybe

	if inner == nil then
		missing("inner")
	end

	local innerDepth = inner.depth

	if innerDepth == nil or not (innerDepth >= 0 and innerDepth <= 255) or innerDepth % 1 ~= 0 then
		refuseNumber("depth", innerDepth, 0, 255, "u8")
	end

	local maybeDepth = 0
	size = 21

	if maybe ~= nil then
		maybeDepth = maybe.depth

		if maybeDepth == nil or not (maybeDepth >= 0 and maybeDepth <= 255) or maybeDepth % 1 ~= 0 then
			refuseNumber("depth", maybeDepth, 0, 255, "u8")
		end

		flags += 1024
		size += 1
	end

	local onlyAct = value.onlyAct

	if onlyAct == nil then
		missing("onlyAct")
	elseif type(onlyAct) ~= "table" or onlyAct.tag ~= "only" then
		refuseBranch(onlyAct)
	end

	local only = onlyAct.value

	if not (only >= 0 and only <= 255) or only % 1 ~= 0 then
		refuseNumber(nil, only, 0, 255, "u8")
	end

	if value.onlyMode ~= "only" then
		refuseVariant("onlyMode", value.onlyMode)
	end

	local pattern, point, pointIn, present = value.pattern, value.point, value.pointIn, value.present

	if pattern == nil then
		missing("pattern")
	end

	local patternLength = #pattern

	if not string.find(pattern, "^%a%d$") then
		refusePattern(pattern, "%a%d")
	end

	if patternLength < 1 or patternLength > 8 then
		refuseLength("string", patternLength, 1, 8)
	end

	if point == nil then
		missing("point")
	elseif pointIn == nil then
		missing("pointIn")
	end

	local pointX, pointY, pointZ = pointIn.X, pointIn.Y, pointIn.Z

	if not (pointX >= -2048 and pointX <= 2048) or pointX % 1 ~= 0 then
		refuseNumber(nil, pointX, -2048, 2048, "u16")
	end

	if not (pointY >= -2048 and pointY <= 2048) or pointY % 1 ~= 0 then
		refuseNumber(nil, pointY, -2048, 2048, "u16")
	end

	if not (pointZ >= -2048 and pointZ <= 2048) or pointZ % 1 ~= 0 then
		refuseNumber(nil, pointZ, -2048, 2048, "u16")
	end

	if present ~= nil then
		if not (present >= 0 and present <= 255) or present % 1 ~= 0 then
			refuseNumber(nil, present, 0, 255, "u8")
		end

		flags += 2048
		size += 1
	end

	do
		local out, at = claim(size + patternLength)

		buffer.writeu8(out, at, innerDepth)
		at += 1

		if maybe ~= nil then
			buffer.writeu8(out, at, maybeDepth)
			at += 1
		end

		buffer.writeu8(out, at, only)
		buffer.writeu8(out, at + 1, patternLength - 1)
		buffer.writestring(out, at + 2, pattern, patternLength)
		at += 2 + patternLength

		buffer.writef32(out, at, point.X)
		buffer.writef32(out, at + 4, point.Y)
		buffer.writef32(out, at + 8, point.Z)
		buffer.writeu16(out, at + 12, pointX + 2048)
		buffer.writeu16(out, at + 14, pointY + 2048)
		buffer.writeu16(out, at + 16, pointZ + 2048)

		if present ~= nil then
			buffer.writeu8(out, at + 18, present)
		end
	end

	-- scores ------------------------------------------------------------------------------------

	local scores = value.scores

	if scores == nil then
		missing("scores")
	end

	do
		local count = 0
		local bytes = 2

		for key in scores do
			local length = #key

			if length < 1 or length > 8 then
				refuseLength("string", length, 1, 8)
			end

			count += 1
			bytes += length + 3
		end

		if count > 65535 then
			refuseLength("map", count, 0, 65535)
		end

		local out, at = claim(bytes)
		buffer.writeu16(out, at, count)
		at += 2

		for key, entry in scores do
			local length = #key

			if not (entry >= 0 and entry <= 65535) or entry % 1 ~= 0 then
				refuseNumber(nil, entry, 0, 65535, "u16")
			end

			buffer.writeu8(out, at, length - 1)
			buffer.writestring(out, at + 1, key, length)
			buffer.writeu16(out, at + 1 + length, entry)
			at += length + 3
		end
	end

	-- sparse, steps -----------------------------------------------------------------------------

	local sparse, steps = value.sparse, value.steps

	if sparse == nil then
		missing("sparse")
	end

	if steps == nil or not (steps >= 0 and steps <= 1) then
		refuseNumber("steps", steps, 0, 1, "u8")
	end

	do
		local sparse1, sparse2, sparse3 = sparse[1], sparse[2], sparse[3]
		local bytes = 1

		if sparse1 ~= nil then
			if not (sparse1 >= 0 and sparse1 <= 255) or sparse1 % 1 ~= 0 then
				refuseNumber(nil, sparse1, 0, 255, "u8")
			end

			flags += 4096
			bytes += 1
		end

		if sparse2 ~= nil then
			if not (sparse2 >= 0 and sparse2 <= 255) or sparse2 % 1 ~= 0 then
				refuseNumber(nil, sparse2, 0, 255, "u8")
			end

			flags += 8192
			bytes += 1
		end

		if sparse3 ~= nil then
			if not (sparse3 >= 0 and sparse3 <= 255) or sparse3 % 1 ~= 0 then
				refuseNumber(nil, sparse3, 0, 255, "u8")
			end

			flags += 16384
			bytes += 1
		end

		local out, at = claim(bytes)

		if sparse1 ~= nil then
			buffer.writeu8(out, at, sparse1)
			at += 1
		end

		if sparse2 ~= nil then
			buffer.writeu8(out, at, sparse2)
			at += 1
		end

		if sparse3 ~= nil then
			buffer.writeu8(out, at, sparse3)
			at += 1
		end

		buffer.writeu8(out, at, steps * 4 + 0.5)
	end

	-- tags --------------------------------------------------------------------------------------

	local tags = value.tags

	if tags == nil then
		missing("tags")
	end

	do
		local count = 0
		local bytes = 2

		for key, entry in tags do
			local length = #key

			if length < 1 or length > 8 then
				refuseLength("string", length, 1, 8)
			end

			if entry ~= true then
				refuseLiteral("tags", entry, true)
			end

			count += 1
			bytes += length + 1
		end

		if count > 65535 then
			refuseLength("map", count, 0, 65535)
		end

		local out, at = claim(bytes)
		buffer.writeu16(out, at, count)
		at += 2

		for key in tags do
			local length = #key
			buffer.writeu8(out, at, length - 1)
			buffer.writestring(out, at + 1, key, length)
			at += length + 1
		end
	end

	-- text .. yes, one claim --------------------------------------------------------------------

	local text, u16, u32, u53 = value.text, value.u16, value.u32, value.u53
	local u8, u8In, utf = value.u8, value.u8In, value.utf8

	if text == nil then
		missing("text")
	end

	local textLength = #text

	if textLength > 65535 then
		refuseLength("string", textLength, 0, 65535)
	end

	if u16 == nil or not (u16 >= 0 and u16 <= 65535) or u16 % 1 ~= 0 then
		refuseNumber("u16", u16, 0, 65535, "u16")
	end

	if u32 == nil or not (u32 >= 0 and u32 <= 4294967295) or u32 % 1 ~= 0 then
		refuseNumber("u32", u32, 0, 4294967295, "u32")
	end

	if u53 == nil or not (u53 >= 0 and u53 <= WHOLE_MAX) or u53 % 1 ~= 0 then
		refuseNumber("u53", u53, 0, WHOLE_MAX, "f64")
	end

	if u8 == nil or not (u8 >= 0 and u8 <= 255) or u8 % 1 ~= 0 then
		refuseNumber("u8", u8, 0, 255, "u8")
	end

	if u8In == nil or not (u8In >= 10 and u8In <= 20) or u8In % 1 ~= 0 then
		refuseNumber("u8In", u8In, 10, 20, "u8")
	end

	if utf == nil then
		missing("utf8")
	end

	local utfLength = #utf

	if utf8.len(utf) == nil then
		error("[netweave] this string is not valid UTF-8, and the schema says it must be")
	end

	if utfLength < 1 or utfLength > 24 then
		refuseLength("string", utfLength, 1, 24)
	end

	if value.version ~= "v1" then
		refuseLiteral("version", value.version, "v1")
	end

	if value.yes ~= true then
		refuseLiteral("yes", value.yes, true)
	end

	do
		local out, at = claim(19 + textLength + utfLength)
		buffer.writeu16(out, at, textLength)
		buffer.writestring(out, at + 2, text, textLength)
		at += 2 + textLength
		buffer.writeu16(out, at, u16)
		buffer.writeu32(out, at + 2, u32)
		buffer.writef64(out, at + 6, u53)
		buffer.writeu8(out, at + 14, u8)
		buffer.writeu8(out, at + 15, u8In - 10)
		buffer.writeu8(out, at + 16, utfLength - 1)
		buffer.writestring(out, at + 17, utf, utfLength)
	end

	Buffer.patchU16(flagsAt, flags)
end

local ACT_IDLE = "idle"
local ACT_MOVE = "move"
local ACT_SAY = "say"

local function readEverything(): (any, string?)
	clearRejection()

	local src, at = span(0)

	if src == nil then
		return nil, rejected()
	end

	local limit = Buffer.limit()

	if at + 2 > limit then
		return refused(TRUNCATED)
	end

	local flags = buffer.readu16(src, at)
	at += 2

	-- absent, act -----------------------------------------------------------------------------

	local absent: number? = nil

	if flags % 2 == 1 then
		if at + 1 > limit then
			return refused(TRUNCATED)
		end

		absent = buffer.readu8(src, at)
		at += 1
	end

	local act: any
	local branch = flags // 2 % 4

	if branch == 0 then
		act = { tag = ACT_IDLE, value = true }
	elseif branch == 1 then
		if at + 12 > limit then
			return refused(TRUNCATED)
		end

		local x, y, z = buffer.readf32(src, at), buffer.readf32(src, at + 4), buffer.readf32(src, at + 8)
		at += 12

		if x - x ~= 0 or y - y ~= 0 or z - z ~= 0 then
			return refused("non-finite vector3")
		end

		act = { tag = ACT_MOVE, value = Vector3.new(x, y, z) }
	elseif branch == 2 then
		if at + 1 > limit then
			return refused(TRUNCATED)
		end

		local length = buffer.readu8(src, at) + 1

		if length > 32 then
			return refused(LENGTH)
		end

		if at + 1 + length > limit then
			return refused(TRUNCATED)
		end

		act = {
			tag = ACT_SAY,
			value = { loud = flags // 8 % 2 == 1, words = buffer.readstring(src, at + 1, length) },
		}
		at += 1 + length
	else
		return refused("unknown union branch")
	end

	-- blob, blobIn, bounded --------------------------------------------------------------------

	if at + 2 > limit then
		return refused(TRUNCATED)
	end

	local blobLength = buffer.readu16(src, at)

	if at + 2 + blobLength > limit then
		return refused(TRUNCATED)
	end

	local blob = buffer.create(blobLength)
	buffer.copy(blob, 0, src, at + 2, blobLength)
	at += 2 + blobLength

	if at + 1 > limit then
		return refused(TRUNCATED)
	end

	local blobInLength = buffer.readu8(src, at)

	if blobInLength > 16 then
		return refused(LENGTH)
	end

	if at + 1 + blobInLength > limit then
		return refused(TRUNCATED)
	end

	local blobIn = buffer.create(blobInLength)
	buffer.copy(blobIn, 0, src, at + 1, blobInLength)
	at += 1 + blobInLength

	if at + 1 > limit then
		return refused(TRUNCATED)
	end

	local boundedLength = buffer.readu8(src, at) + 1

	if boundedLength > 16 then
		return refused(LENGTH)
	end

	if at + 1 + boundedLength > limit then
		return refused(TRUNCATED)
	end

	local bounded = buffer.readstring(src, at + 1, boundedLength)
	at += 1 + boundedLength

	-- byMode ------------------------------------------------------------------------------------

	if at + 2 > limit then
		return refused(TRUNCATED)
	end

	local byModeCount = buffer.readu16(src, at)
	at += 2

	if byModeCount > limit - at then
		return refused(
			`map claims {byModeCount} entries, needing {byModeCount} bytes, and {limit - at} remain`
		)
	end

	if at + byModeCount * 2 > limit then
		return refused(TRUNCATED)
	end

	local byMode = {}

	for _ = 1, byModeCount do
		byMode[if buffer.readu8(src, at) % 2 == 1 then "secondary" else "primary"] =
			{ ammo = buffer.readu8(src, at + 1) }
		at += 2
	end

	-- charset -----------------------------------------------------------------------------------

	if at + 1 > limit then
		return refused(TRUNCATED)
	end

	local charsetLength = buffer.readu8(src, at) + 1

	if charsetLength > 8 then
		return refused(LENGTH)
	end

	if at + 1 + charsetLength > limit then
		return refused(TRUNCATED)
	end

	local charset = buffer.readstring(src, at + 1, charsetLength)
	at += 1 + charsetLength

	if not string.find(charset, "^[%w_]*$") then
		return refused("string does not match the declared pattern")
	end

	-- color .. facingIn -------------------------------------------------------------------------

	if at + 30 > limit then
		return refused(TRUNCATED)
	end

	local color =
		Color3.fromRGB(buffer.readu8(src, at), buffer.readu8(src, at + 1), buffer.readu8(src, at + 2))
	local f32 = buffer.readf32(src, at + 3)
	local f64 = buffer.readf64(src, at + 7)

	if not (f32 >= -1000 and f32 <= 1000) or not (f64 >= -DBL_MAX and f64 <= DBL_MAX) then
		return refused(NUMBER)
	end

	local facing
	do
		local x, y, z =
			buffer.readf32(src, at + 15), buffer.readf32(src, at + 19), buffer.readf32(src, at + 23)

		if x - x ~= 0 or y - y ~= 0 or z - z ~= 0 then
			return refused("non-finite vector3")
		end

		facing = Vector3.new(x, y, z)

		if math.abs(facing.Magnitude - 1) > UNIT_TOLERANCE then
			return refused("vector3 is not a unit vector")
		end
	end

	local facingIn
	do
		local x = buffer.readu8(src, at + 27) * FACING_STEP - 1
		local y = buffer.readu8(src, at + 28) * FACING_STEP - 1
		local z = buffer.readu8(src, at + 29) * FACING_STEP - 1

		if x > FACING_MAX or y > FACING_MAX or z > FACING_MAX then
			return refused(NUMBER)
		end

		facingIn = Vector3.new(x, y, z)

		if math.abs(facingIn.Magnitude - 1) > FACING_SLACK then
			return refused("vector3 is not a unit vector")
		end
	end

	at += 30

	-- fallback, fallbackSent --------------------------------------------------------------------

	local fallback = 5

	if flags // 16 % 2 == 1 then
		if at + 1 > limit then
			return refused(TRUNCATED)
		end

		fallback = buffer.readu8(src, at)
		at += 1
	end

	local fallbackSent = "none"

	if flags // 32 % 2 == 1 then
		if at + 1 > limit then
			return refused(TRUNCATED)
		end

		local length = buffer.readu8(src, at)

		if length > 8 then
			return refused(LENGTH)
		end

		if at + 1 + length > limit then
			return refused(TRUNCATED)
		end

		fallbackSent = buffer.readstring(src, at + 1, length)
		at += 1 + length
	end

	-- fixed .. i8 -------------------------------------------------------------------------------

	if at + 66 > limit then
		return refused(TRUNCATED)
	end

	local fixed = { buffer.readu8(src, at), buffer.readu8(src, at + 1), buffer.readu8(src, at + 2) }

	local flat
	do
		local x, y = buffer.readf32(src, at + 3), buffer.readf32(src, at + 7)

		if x - x ~= 0 or y - y ~= 0 then
			return refused("non-finite vector2")
		end

		flat = Vector2.new(x, y)
	end

	local flatIn
	do
		local x, y = buffer.readu16(src, at + 11) - 1024, buffer.readu16(src, at + 13) - 1024

		if x > 1024 or y > 1024 then
			return refused(NUMBER)
		end

		flatIn = Vector2.new(x, y)
	end

	local frame
	do
		local px, py, pz =
			buffer.readf32(src, at + 15), buffer.readf32(src, at + 19), buffer.readf32(src, at + 23)
		local ax, ay, az =
			buffer.readf32(src, at + 27), buffer.readf32(src, at + 31), buffer.readf32(src, at + 35)

		if px - px ~= 0 or py - py ~= 0 or pz - pz ~= 0 or ax - ax ~= 0 or ay - ay ~= 0 or az - az ~= 0 then
			return refused("non-finite cframe")
		end

		local rotation = Vector3.new(ax, ay, az)
		local angle = rotation.Magnitude

		if angle < 1e-6 then
			frame = CFrame.new(px, py, pz)
		else
			frame = CFrame.new(px, py, pz) * CFrame.fromAxisAngle(rotation / angle, angle)
		end
	end

	local frameIn
	do
		local px = buffer.readu16(src, at + 39) - 2048
		local py = buffer.readu16(src, at + 41) - 2048
		local pz = buffer.readu16(src, at + 43) - 2048

		if px > 2048 or py > 2048 or pz > 2048 then
			return refused(NUMBER)
		end

		local a = buffer.readi16(src, at + 45) / QUATERNION_SCALE
		local b = buffer.readi16(src, at + 47) / QUATERNION_SCALE
		local c = buffer.readi16(src, at + 49) / QUATERNION_SCALE
		local rest = a * a + b * b + c * c

		if rest > QUATERNION_MAX_REST then
			return refused("cframe rotation is not a unit quaternion")
		end

		local d = math.sqrt(math.max(0, 1 - rest))
		local largest = flags // 128 % 4

		if largest == 0 then
			frameIn = CFrame.new(px, py, pz, d, a, b, c)
		elseif largest == 1 then
			frameIn = CFrame.new(px, py, pz, a, d, b, c)
		elseif largest == 2 then
			frameIn = CFrame.new(px, py, pz, a, b, d, c)
		else
			frameIn = CFrame.new(px, py, pz, a, b, c, d)
		end
	end

	local i16 = buffer.readu16(src, at + 51) - 300
	local i32 = buffer.readu32(src, at + 53) - 2147483648
	local i53 = buffer.readf64(src, at + 57)
	local i8 = buffer.readu8(src, at + 65) - 128

	if i16 > 300 or not (i53 >= -WHOLE_MAX and i53 <= WHOLE_MAX) or i53 % 1 ~= 0 then
		return refused(NUMBER)
	end

	at += 66

	-- ids ---------------------------------------------------------------------------------------

	if at + 2 > limit then
		return refused(TRUNCATED)
	end

	local idCount = buffer.readu16(src, at)
	at += 2

	if idCount * 2 > limit - at then
		return refused(`map claims {idCount} entries, needing {idCount * 2} bytes, and {limit - at} remain`)
	end

	local ids = {}

	for _ = 1, idCount do
		ids[buffer.readu16(src, at)] = true
		at += 2
	end

	-- list --------------------------------------------------------------------------------------

	if at + 1 > limit then
		return refused(TRUNCATED)
	end

	local listCount = buffer.readu8(src, at)
	at += 1

	if listCount > 4 then
		return refused(LENGTH)
	end

	local list = table.create(listCount)

	for index = 1, listCount do
		if at + 1 > limit then
			return refused(TRUNCATED)
		end

		local length = buffer.readu8(src, at)

		if length > 8 then
			return refused(LENGTH)
		end

		if at + 1 + length > limit then
			return refused(TRUNCATED)
		end

		list[index] = buffer.readstring(src, at + 1, length)
		at += 1 + length
	end

	-- loose -------------------------------------------------------------------------------------

	if at + 2 > limit then
		return refused(TRUNCATED)
	end

	local looseCount = buffer.readu16(src, at)
	at += 2

	if looseCount * 2 > limit - at then
		return refused(
			`array claims {looseCount} elements, needing {looseCount * 2} bytes, and {limit - at} remain`
		)
	end

	local loose = table.create(looseCount)

	for index = 1, looseCount do
		loose[index] = buffer.readu16(src, at)
		at += 2
	end

	-- nested, onlyAct, pattern ------------------------------------------------------------------

	local hasMaybe = flags // 1024 % 2 == 1
	local fixedRun = if hasMaybe then 4 else 3

	if at + fixedRun > limit then
		return refused(TRUNCATED)
	end

	local nested = { inner = { depth = buffer.readu8(src, at) }, maybe = nil :: any }
	at += 1

	if hasMaybe then
		nested.maybe = { depth = buffer.readu8(src, at) }
		at += 1
	end

	local onlyAct = { tag = "only", value = buffer.readu8(src, at) }
	local patternLength = buffer.readu8(src, at + 1) + 1
	at += 2

	if patternLength > 8 then
		return refused(LENGTH)
	end

	if at + patternLength > limit then
		return refused(TRUNCATED)
	end

	local pattern = buffer.readstring(src, at, patternLength)
	at += patternLength

	if not string.find(pattern, "^%a%d$") then
		return refused("string does not match the declared pattern")
	end

	-- point, pointIn, present -------------------------------------------------------------------

	local hasPresent = flags // 2048 % 2 == 1

	if at + (if hasPresent then 19 else 18) > limit then
		return refused(TRUNCATED)
	end

	local point
	do
		local x, y, z = buffer.readf32(src, at), buffer.readf32(src, at + 4), buffer.readf32(src, at + 8)

		if x - x ~= 0 or y - y ~= 0 or z - z ~= 0 then
			return refused("non-finite vector3")
		end

		point = Vector3.new(x, y, z)
	end

	local pointIn
	do
		local x = buffer.readu16(src, at + 12) - 2048
		local y = buffer.readu16(src, at + 14) - 2048
		local z = buffer.readu16(src, at + 16) - 2048

		if x > 2048 or y > 2048 or z > 2048 then
			return refused(NUMBER)
		end

		pointIn = Vector3.new(x, y, z)
	end

	at += 18

	local present: number? = nil

	if hasPresent then
		present = buffer.readu8(src, at)
		at += 1
	end

	-- scores ------------------------------------------------------------------------------------

	if at + 2 > limit then
		return refused(TRUNCATED)
	end

	local scoreCount = buffer.readu16(src, at)
	at += 2

	local scores = {}

	for _ = 1, scoreCount do
		if at + 1 > limit then
			return refused(TRUNCATED)
		end

		local length = buffer.readu8(src, at) + 1

		if length > 8 then
			return refused(LENGTH)
		end

		if at + 3 + length > limit then
			return refused(TRUNCATED)
		end

		scores[buffer.readstring(src, at + 1, length)] = buffer.readu16(src, at + 1 + length)
		at += length + 3
	end

	-- sparse, steps -----------------------------------------------------------------------------

	local sparse = table.create(3)

	if flags // 4096 % 2 == 1 then
		if at + 1 > limit then
			return refused(TRUNCATED)
		end

		sparse[1] = buffer.readu8(src, at)
		at += 1
	end

	if flags // 8192 % 2 == 1 then
		if at + 1 > limit then
			return refused(TRUNCATED)
		end

		sparse[2] = buffer.readu8(src, at)
		at += 1
	end

	if flags // 16384 % 2 == 1 then
		if at + 1 > limit then
			return refused(TRUNCATED)
		end

		sparse[3] = buffer.readu8(src, at)
		at += 1
	end

	if at + 1 > limit then
		return refused(TRUNCATED)
	end

	local steps = buffer.readu8(src, at) * 0.25
	at += 1

	if steps > STEPS_MAX then
		return refused(NUMBER)
	end

	-- tags --------------------------------------------------------------------------------------

	if at + 2 > limit then
		return refused(TRUNCATED)
	end

	local tagCount = buffer.readu16(src, at)
	at += 2

	local tags = {}

	for _ = 1, tagCount do
		if at + 1 > limit then
			return refused(TRUNCATED)
		end

		local length = buffer.readu8(src, at) + 1

		if length > 8 then
			return refused(LENGTH)
		end

		if at + 1 + length > limit then
			return refused(TRUNCATED)
		end

		tags[buffer.readstring(src, at + 1, length)] = true
		at += length + 1
	end

	-- text .. utf8 ------------------------------------------------------------------------------

	if at + 2 > limit then
		return refused(TRUNCATED)
	end

	local textLength = buffer.readu16(src, at)

	if at + 19 + textLength > limit then
		return refused(TRUNCATED)
	end

	local text = buffer.readstring(src, at + 2, textLength)
	at += 2 + textLength

	local u53 = buffer.readf64(src, at + 6)
	local u8In = buffer.readu8(src, at + 15) + 10

	if not (u53 >= 0 and u53 <= WHOLE_MAX) or u53 % 1 ~= 0 or u8In > 20 then
		return refused(NUMBER)
	end

	local utfLength = buffer.readu8(src, at + 16) + 1

	if utfLength > 24 then
		return refused(LENGTH)
	end

	if at + 17 + utfLength > limit then
		return refused(TRUNCATED)
	end

	local utf = buffer.readstring(src, at + 17, utfLength)

	if utf8.len(utf) == nil then
		return refused("string is not valid UTF-8")
	end

	local result = {
		absent = absent,
		act = act,
		answer = 42,
		blob = blob,
		blobIn = blobIn,
		bounded = bounded,
		byMode = byMode,
		charset = charset,
		color = color,
		f32 = f32,
		f64 = f64,
		facing = facing,
		facingIn = facingIn,
		fallback = fallback,
		fallbackSent = fallbackSent,
		fixed = fixed,
		flag = flags // 64 % 2 == 1,
		flat = flat,
		flatIn = flatIn,
		frame = frame,
		frameIn = frameIn,
		i16 = i16,
		i32 = i32,
		i53 = i53,
		i8 = i8,
		ids = ids,
		list = list,
		loose = loose,
		mode = if flags // 512 % 2 == 1 then "secondary" else "primary",
		nested = nested,
		onlyAct = onlyAct,
		onlyMode = "only",
		pattern = pattern,
		point = point,
		pointIn = pointIn,
		present = present,
		scores = scores,
		sparse = sparse,
		steps = steps,
		tags = tags,
		text = text,
		u16 = buffer.readu16(src, at),
		u32 = buffer.readu32(src, at + 2),
		u53 = u53,
		u8 = buffer.readu8(src, at + 14),
		u8In = u8In,
		utf8 = utf,
		version = "v1",
		yes = true,
	}

	Buffer.seek(at + 17 + utfLength)

	return result, nil
end

-- ---------------------------------------------------------------------------------------------
-- stats, as a change: [flags u8][gold u32]?[hp u8]?[level u8]?[stamina f32]?[xp u32]?
--   bit 1 the subject is there, 2 alive moved, 4 alive, then one bit per field in name order
-- ---------------------------------------------------------------------------------------------

local function writeStats(old: any, new: any): boolean
	if new == nil then
		if old == nil then
			return false
		end

		local gone, goneAt = claim(1)
		buffer.writeu8(gone, goneAt, 0)
		return true
	end

	local alive, gold, hp, level, stamina, xp = new.alive, new.gold, new.hp, new.level, new.stamina, new.xp
	local flags = 1
	local size = 1

	if old == nil then
		--[[ A subject this client has not seen: every field that is there is sent. ]]
		if alive ~= nil then
			flags += 2
		end

		if gold ~= nil then
			flags += 8
			size += 4
		end

		if hp ~= nil then
			flags += 16
			size += 1
		end

		if level ~= nil then
			flags += 32
			size += 1
		end

		if stamina ~= nil then
			flags += 64
			size += 4
		end

		if xp ~= nil then
			flags += 128
			size += 4
		end
	else
		if alive ~= old.alive then
			flags += 2
		end

		if gold ~= old.gold then
			flags += 8
			size += 4
		end

		if hp ~= old.hp then
			flags += 16
			size += 1
		end

		if level ~= old.level then
			flags += 32
			size += 1
		end

		if stamina ~= old.stamina then
			flags += 64
			size += 4
		end

		if xp ~= old.xp then
			flags += 128
			size += 4
		end

		if flags == 1 then
			return false
		end
	end

	if flags // 2 % 2 == 1 then
		if alive == true then
			flags += 4
		elseif alive ~= false then
			refuseBoolean("alive", alive)
		end
	end

	local out, at = claim(size)
	local to = at + 1

	if flags // 8 % 2 == 1 then
		if not (gold >= 0 and gold <= 4294967295) or gold % 1 ~= 0 then
			refuseNumber(nil, gold, 0, 4294967295, "u32")
		end

		buffer.writeu32(out, to, gold)
		to += 4
	end

	if flags // 16 % 2 == 1 then
		if not (hp >= 0 and hp <= 100) or hp % 1 ~= 0 then
			refuseNumber(nil, hp, 0, 100, "u8")
		end

		buffer.writeu8(out, to, hp)
		to += 1
	end

	if flags // 32 % 2 == 1 then
		if not (level >= 0 and level <= 255) or level % 1 ~= 0 then
			refuseNumber(nil, level, 0, 255, "u8")
		end

		buffer.writeu8(out, to, level)
		to += 1
	end

	if flags // 64 % 2 == 1 then
		if not (stamina >= 0 and stamina <= 1) then
			refuseNumber(nil, stamina, 0, 1, "f32")
		end

		buffer.writef32(out, to, stamina)
		to += 4
	end

	if flags // 128 % 2 == 1 then
		if not (xp >= 0 and xp <= 4294967295) or xp % 1 ~= 0 then
			refuseNumber(nil, xp, 0, 4294967295, "u32")
		end

		buffer.writeu32(out, to, xp)
	end

	buffer.writeu8(out, at, flags)
	return true
end

local function applyStats(base: any): (any, string?)
	clearRejection()

	local src, at = span(0)

	if src == nil then
		return nil, rejected()
	end

	local limit = Buffer.limit()

	if at + 1 > limit then
		return refused(TRUNCATED)
	end

	local flags = buffer.readu8(src, at)
	at += 1

	if flags % 2 == 0 then
		Buffer.seek(at)
		return nil, nil
	end

	if flags == 1 then
		--[[ Nothing moved. Against no baseline that is a value with no fields, which the checks
		     below then refuse, as Delta's merger does. ]]
		if base ~= nil then
			Buffer.seek(at)
			return base, nil
		end

		return refused(NO_BASELINE)
	end

	--[[ Against no baseline every field has to be in the change: 250 is the six "moved" bits. ]]
	if base == nil and bit32.band(flags, 250) ~= 250 then
		return refused(NO_BASELINE)
	end

	local result: any = if base == nil then {} else table.clone(base)

	if flags // 2 % 2 == 1 then
		result.alive = flags // 4 % 2 == 1
	end

	if flags // 8 % 2 == 1 then
		if at + 4 > limit then
			return refused(TRUNCATED)
		end

		result.gold = buffer.readu32(src, at)
		at += 4
	end

	if flags // 16 % 2 == 1 then
		if at + 1 > limit then
			return refused(TRUNCATED)
		end

		local hp = buffer.readu8(src, at)

		if hp > 100 then
			return refused(NUMBER)
		end

		result.hp = hp
		at += 1
	end

	if flags // 32 % 2 == 1 then
		if at + 1 > limit then
			return refused(TRUNCATED)
		end

		result.level = buffer.readu8(src, at)
		at += 1
	end

	if flags // 64 % 2 == 1 then
		if at + 4 > limit then
			return refused(TRUNCATED)
		end

		local stamina = buffer.readf32(src, at)

		if not (stamina >= 0 and stamina <= 1) then
			return refused(NUMBER)
		end

		result.stamina = stamina
		at += 4
	end

	if flags // 128 % 2 == 1 then
		if at + 4 > limit then
			return refused(TRUNCATED)
		end

		result.xp = buffer.readu32(src, at)
		at += 4
	end

	Buffer.seek(at)
	return result, nil
end

local Specialized = {}

Specialized.codecs = {
	equip = { write = writeEquip, read = readEquip },
	move = { write = writeMove, read = readMove },
	entities = { write = writeEntities, read = readEntities },
	snapshot = { write = writeSnapshot, read = readSnapshot },
	profile = { write = writeProfile, read = readProfile },
	everything = { write = writeEverything, read = readEverything },
} :: { [string]: Codec }

Specialized.stats = { write = writeStats, apply = applyStats } :: Delta

return Specialized
