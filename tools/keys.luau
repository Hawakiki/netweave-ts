--!strict

--[[
	Prints, as JSON, every name the runtime makes public: what tools/exports.mjs holds index.d.ts to.

	    lune run tools/keys

	The views are not read off the source but off a declaration of each class, because which methods a
	view has is decided when it is built. A class that takes an audience is declared twice.
]]

local serde = require("@lune/serde")
local stdio = require("@lune/stdio")

local nw = require("../packages/netweave/src/netweave")
local t = nw.types

local function keys(of: any): { string }
	local names: { string } = {}
	for name in of do
		table.insert(names, tostring(name))
	end
	table.sort(names)
	return names
end

local allow = nw.policy(function()
	return function()
		return nw.allow()
	end
end)
local everyone = nw.audience.everyone
local owner = nw.audience.owner

local declared: any = nw.namespace("keys", {
	command = nw.command({ data = t.u8, rate = 1, authorize = allow }),
	intent = nw.intent({ data = t.u8, rate = 1 }),
	signal = nw.signal({ data = t.u8, rate = 1 }),
	query = nw.query({ args = t.u8, returns = t.u8, rate = 1, timeout = 1, authorize = allow }),
	state = nw.state({ data = t.u8, audience = everyone }),
	stateSubset = nw.state({ data = t.u8, audience = owner }),
	event = nw.event({ data = t.u8, audience = everyone }),
	eventSubset = nw.event({ data = t.u8, audience = owner }),
	replicate = nw.replicate({ subject = t.u8, data = t.u8, audience = everyone, store = nw.store.of({}) }),
})

local found: { [string]: { string } } = {
	nw = keys(nw),
	types = keys(nw.types),
	audience = keys(nw.audience),
	store = keys(nw.store),
	config = keys(nw.config),
	views = keys(declared),
}
for _, side in { "server", "client" } do
	for class, view in declared[side] do
		found[`{side}.{class}`] = keys(view)
	end
end

stdio.write(serde.encode("json", found))
