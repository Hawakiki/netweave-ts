--!strict

--[[
	Sends the longest value `edge.line` can carry, and says what became of it.

	Nothing here knows the limit. `bound.sends` is what the build expects of this game: that the value
	is sent, where `text` is as long as the build says it can be declared, or that the runtime refuses
	it at the send stage, where it is one longer.
]]

local ReplicatedStorage = game:GetService("ReplicatedStorage")

local nw = require(ReplicatedStorage.netweave.netweave)
local bound = require(ReplicatedStorage.Edge.bound)
local checks = require(ReplicatedStorage.Edge.check)
local edge = require(ReplicatedStorage.Edge.net)

local check = checks.check

local refusals: { string } = {}
nw.observe(function(rejection)
	table.insert(refusals, `{rejection.channel} at {rejection.stage}: {rejection.reason}`)
end)

--[[ Every byte of `text` the schema allows, and the largest `target`. ]]
edge.client.line:send({ text = string.rep("x", bound.length), target = 65535 })

local theirs, failure = edge.client.hash:invoke(true)
check(
	"edge: the server is on the same protocol",
	theirs == nw.protocol().hash,
	`{theirs or failure} against {nw.protocol().hash}`
)

local said = table.concat(refusals, "; ")
if bound.sends then
	check("edge: the longest value was not refused", #refusals == 0, said)
else
	local wanted =
		"^edge%.line at send: unreliable packet is %d+ bytes on the wire, envelope included, over the %d+ byte limit$"
	local refused = #refusals == 1 and string.match(refusals[1], wanted) ~= nil
	check("edge: the longest value was refused at the send stage, and nothing else was", refused, said)
end
--[[ For the check that plays this game, which reads the sizes the runtime gave. ]]
print(`REFUSED {said}`)

local failed: { string } = {}
for index = 1, math.min(#checks.tally.failed, 8) do
	failed[index] = string.sub(checks.tally.failed[index], 1, 160)
end
edge.client.report:send({ passed = checks.tally.passed, failed = failed })
print(`SIGNATURE {nw.signature()}`)
