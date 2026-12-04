--!strict

--[[
	The channels of tests/transformer/src/edge/shared/net.ts, declared a second time and in Luau, against
	the runtime itself (tools/check-transformer.mjs limits-play).

	The one difference is the bound of `text`, which that file leaves out. `bound` says what it is in
	this game: the longest the build says the channel can be declared with, or one more. The names are
	the same, so each channel has the id the build gave it, and a packet of `line` is framed as the build
	worked out.
]]

local ReplicatedStorage = game:GetService("ReplicatedStorage")

local nw = require(ReplicatedStorage.netweave.netweave)
local bound = require(script.Parent.bound)

local t = nw.types

local anyone = nw.policy(function()
	return function()
		return nw.allow()
	end
end)

return nw.namespace("edge", {
	hash = nw.query({ args = t.boolean, returns = t.u32, rate = 5, timeout = 10, authorize = anyone }),
	line = nw.intent({
		data = t.struct({ text = t.string(0, bound.length), target = t.u16 }),
		rate = 60,
		unreliable = true,
	}),
	report = nw.command({
		data = t.struct({ passed = t.u8, failed = t.array(t.string(0, 160), 0, 8) }),
		rate = 5,
		authorize = anyone,
	}),
})
