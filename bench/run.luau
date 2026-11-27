--!strict

--[[
	PLAN-M3's measurement under lune.

	    lune run bench/run                    the whole measurement, about half a minute
	    lune run bench/run ballast 16         the same with 16 MB kept alive, as a game's heap is
	    lune run bench/run quick              a few passes: does it run, not what does it cost
	    lune run bench/run json <path>        also write the report as JSON

	Exit code 1 when a hand-written codec disagrees with netweave's, because then the times are of
	two different pieces of work.

	The `spin` lines say what the machine was doing: the same loop timed before and after, five
	times each. When the two differ, or the slowest of five is far from the fastest, something else
	had the processor and the run is worth repeating.
]]

require("./lune-globals")

local fs = require("@lune/fs")
local process = require("@lune/process")
local serde = require("@lune/serde")

local Measure = require("./Measure")

local function spin(): (number, number)
	local fastest, slowest = math.huge, 0

	for _ = 1, 5 do
		local started = os.clock()
		local total = 0

		for index = 1, 5000000 do
			total += index % 7 * 0.5
		end

		local elapsed = (os.clock() - started) * 1e9 / 5000000

		fastest = math.min(fastest, elapsed)
		slowest = math.max(slowest, elapsed)
	end

	return fastest, slowest
end

local quick = false
local ballast = 0
local json: string? = nil
local index = 1

while index <= #process.args do
	local argument = process.args[index]

	if argument == "quick" then
		quick = true
	elseif argument == "json" and process.args[index + 1] then
		index += 1
		json = process.args[index]
	elseif argument == "ballast" and tonumber(process.args[index + 1]) then
		index += 1
		ballast = tonumber(process.args[index]) :: number
	else
		print("usage: lune run bench/run [quick] [ballast <megabytes>] [json <path>]")
		process.exit(1)
	end

	index += 1
end

local beforeFast, beforeSlow = spin()
local started = os.clock()

local report = Measure.run({ quick = quick, ballast = ballast })

local seconds = os.clock() - started
local afterFast, afterSlow = spin()

print(
	`[M3] {os.date("!%Y-%m-%dT%H:%M:%SZ")}, {_VERSION}, {process.os} {process.arch}, {string.format(
		"%.0f",
		seconds
	)} s`
)
print(
	string.format(
		"[M3] spin before %.2f..%.2f ns, after %.2f..%.2f ns",
		beforeFast,
		beforeSlow,
		afterFast,
		afterSlow
	)
)

for _, line in Measure.lines(report) do
	print(line)
end

if json then
	fs.writeFile(json, serde.encode("json", report, true))
	print(`[M3] wrote {json}`)
end

process.exit(if #report.failures == 0 then 0 else 1)
