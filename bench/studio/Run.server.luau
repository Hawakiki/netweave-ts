--!strict

--[[
	PLAN-M3's measurement in Studio: bench/Measure.luau on the engine's own VM.

	Open bench/out/m3-bench.rbxl and press Run (F8). No player is needed. It measures twice and after
	about three minutes the Output window ends with `[M3] DONE`. The lines that start `[M3] ROW`,
	`[M3] spin` and `[M3] RESULT` are what PLAN-M3 asks for: fourteen, two and two of them.

	It yields between passes, so Studio stays responsive and the script is not stopped for running
	too long. A pass itself is about two milliseconds and is never split.
]]

local ReplicatedStorage = game:GetService("ReplicatedStorage")

local Measure = require(ReplicatedStorage.M3.bench.Measure)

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
		task.wait()
	end

	return fastest, slowest
end

--[[ Studio is still loading the place and its own plugins for the first seconds of a run. ]]
task.wait(5)

print("[M3] started; this takes about three minutes and ends with [M3] DONE")

--[[ Twice: as the place is, and with 16 MB kept alive, which is nearer what a game's server holds.
     What a decode costs moves with that, because the collector does (bench/Measure.luau). ]]
for _, ballast in { 0, 16 } do
	local beforeFast, beforeSlow = spin()
	local started = os.clock()

	local report = Measure.run({
		--[[ An attribute nothing in Studio sets: bench/check-place.luau asks for the short run with it. ]]
		quick = script:GetAttribute("Quick") == true,
		ballast = ballast,

		yield = function()
			task.wait()
		end,

		log = function(line: string)
			print(`[M3] {line}`)
		end,
	})

	local seconds = os.clock() - started
	local afterFast, afterSlow = spin()

	print(`[M3] {os.date("!%Y-%m-%dT%H:%M:%SZ")}, Roblox Studio, {string.format("%.0f", seconds)} s`)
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
end

print("[M3] DONE")
