--!strict

--[[
	Runs bench/out/m3-bench.rbxl under lune, the way Studio will: the scripts out of the place file,
	each `require` resolved against the place's own tree.

	    rojo build bench/place.project.json -o bench/out/m3-bench.rbxl
	    lune run bench/check-place

	This is for one question: is the place put together right. A module that is not where a `require`
	says, or a script that raises, shows here instead of in Studio. It is not a measurement: a chunk
	loaded with an environment of its own loses the fast paths the measurement is about, so the times
	it prints mean nothing and it asks for the short run.

	Only the script sees `game`. The modules do not, so netweave takes the path it takes under lune
	and does not install its real transport, which needs an engine: RunService, Players, remotes.
	What netweave does differently inside Roblox is for Studio to run.

	Exit code 1 unless both of the place's runs end in `[M3] RESULT PASS`.
]]

local fs = require("@lune/fs")
local luau = require("@lune/luau")
local process = require("@lune/process")
local lune = require("@lune/roblox")

--[[ Untyped: the declared types leave out the datatypes and every property an instance has. ]]
local roblox: any = lune

local PLACE = "bench/out/m3-bench.rbxl"

if not fs.isFile(PLACE) then
	print(`{PLACE} is not there. Build it: rojo build bench/place.project.json -o {PLACE}`)
	process.exit(1)
end

local game: any = roblox.deserializePlace(fs.readFile(PLACE))
local modules: { [any]: { loaded: boolean, value: any } } = {}
local lines: { string } = {}

--[[ A string require, as Roblox resolves one: `./` is beside the script and `../` beside its parent. ]]
local function resolve(from: any, path: string): any
	local found: any = from.Parent

	for part in string.gmatch(path, "[^/]+") do
		if part == ".." then
			found = found.Parent
		elseif part ~= "." then
			found = found:FindFirstChild(part)
		end

		if not found then
			error(`require("{path}") from {from:GetFullName()} finds nothing at "{part}"`, 0)
		end
	end

	return found
end

local function chunkOf(script: any): () -> ...any
	local environment: { [string]: any } = {
		game = if script.ClassName == "ModuleScript" then nil else game,
		script = script,
		Vector2 = roblox.Vector2,
		Vector3 = roblox.Vector3,
		CFrame = roblox.CFrame,
		Color3 = roblox.Color3,
		task = {
			wait = function() end,
		},
		print = function(...: any)
			local parts: { string } = {}

			for index = 1, select("#", ...) do
				table.insert(parts, tostring((select(index, ...))))
			end

			table.insert(lines, table.concat(parts, " "))
			print(table.concat(parts, " "))
		end,
	}

	environment.require = function(target: any): any
		local module: any = if type(target) == "string" then resolve(script, target) else target

		if typeof(module) ~= "Instance" or module.ClassName ~= "ModuleScript" then
			error(`{script:GetFullName()} requires something that is not a ModuleScript`, 2)
		end

		local known = modules[module]

		if known then
			if not known.loaded then
				error(`{tostring(module)} is still loading: a cycle`, 2)
			end

			return known.value
		end

		local entry = { loaded = false, value = nil :: any }
		modules[module] = entry
		entry.value = chunkOf(module)()
		entry.loaded = true

		return entry.value
	end

	return luau.load(luau.compile(script.Source, { optimizationLevel = 1, debugLevel = 1 }), {
		debugName = `={script:GetFullName()}`,
		environment = environment,
	})
end

local run: any = game:GetService("ServerScriptService").M3.Run

run:SetAttribute("Quick", true)
chunkOf(run)()

local passed, rows = 0, 0

for _, line in lines do
	if string.find(line, "[M3] RESULT PASS", 1, true) == 1 then
		passed += 1
	elseif string.find(line, "[M3] ROW ", 1, true) == 1 then
		rows += 1
	end
end

if passed ~= 2 or rows ~= 14 or lines[#lines] ~= "[M3] DONE" then
	print(
		`the place did not pass twice with seven rows each: {passed} passes, {rows} rows, last line {lines[#lines]}`
	)
	process.exit(1)
end

print(`OK      the place runs: {#lines} lines, {passed} passes, {rows} rows`)
