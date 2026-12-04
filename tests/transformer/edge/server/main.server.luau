--!strict

--[[
	Receives `edge.line`, and says how much of it arrived: all of it from both clients where the build
	says the value fits, and nothing where it is one byte longer.

	A client reports after it sent, on a reliable channel, so by the time both reports are here whatever
	was put on the unreliable remote has been delivered.
]]

local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local nw = require(ReplicatedStorage.netweave.netweave)
local bound = require(ReplicatedStorage.Edge.bound)
local checks = require(ReplicatedStorage.Edge.check)
local edge = require(ReplicatedStorage.Edge.net)

local check = checks.check

local refusals: { string } = {}
nw.observe(function(rejection)
	local player = rejection.player
	table.insert(
		refusals,
		`{rejection.channel} at {rejection.stage} from {if player then player.Name else "nobody"}: {rejection.reason}`
	)
end)

local arrived: { number } = {}
edge.server.line:listen(function(_ctx, value)
	table.insert(arrived, #value.text)
end)
edge.server.hash:handle(function()
	return nw.protocol().hash
end)

local reports: { [Player]: { passed: number, failed: { string } } } = {}
local reported = 0
edge.server.report:listen(function(ctx, report)
	reports[ctx.player] = report
	reported += 1
end)

check(
	"game: both reported",
	checks.waitFor(function()
		return reported >= 2
	end, 60),
	`{reported} reported`
)

local lengths = table.concat(arrived, ", ")
if bound.sends then
	check("edge: the longest value arrived from both", #arrived == 2, `{#arrived} arrived`)
	check(
		"edge: all of it",
		arrived[1] == bound.length and arrived[2] == bound.length,
		`{lengths} bytes of text`
	)
else
	check("edge: nothing arrived", #arrived == 0, `{lengths} bytes of text arrived`)
end
check("game: nothing refused on the server", #refusals == 0, table.concat(refusals, "; "))

local players = Players:GetPlayers()
table.sort(players, function(a: Player, b: Player): boolean
	return a.Name < b.Name
end)
for index, player in players do
	local report = reports[player]
	local failed = if report then report.failed else { "no report" }
	check(`client {index}: every check passed`, #failed == 0, table.concat(failed, "; "))
end

print(`server {checks.tally.passed} passed, {#checks.tally.failed} failed`)
print(`SIGNATURE {nw.signature()}`)
