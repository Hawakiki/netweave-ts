local roblox = require("@lune/roblox")
local fs = require("@lune/fs")
local luau = require("@lune/luau")
local process = require("@lune/process")
local stdio = require("@lune/stdio")
local task = require("@lune/task")

local testPlacePath = process.args[1]
local ROLE = process.args[2] or "server"

local game = roblox.deserializePlace(fs.readFile(testPlacePath))

local function tableJoin(...)
	local result = {}
	for i = 1, select("#", ...) do
		for k, v in select(i, ...) do
			result[k] = v
		end
	end
	return result
end

-- not 100% accurate to tick() functionality, but good enough for TestEZ usage
local function tick()
	return os.clock()
end

-- roblox.spec.ts assumes Workspace already exists
game:GetService("Workspace")

-- RuntimeLib uses :WaitForChild(), but tests don't need networking so :FindFirstChild() should be fine
roblox.implementMethod("Instance", "WaitForChild", function(self, ...)
	return self:FindFirstChild(...)
end)

-- TestEZ uses TestService:Error() when tests fail
roblox.implementMethod("TestService", "Error", function(self, description: string, source: Instance?, line: number?)
	stdio.ewrite(`{description}\n`)
end)

-- Promise.lua indexes RunService.Heartbeat, but only uses it in Promise.defer and Promise.delay
roblox.implementProperty("RunService", "Heartbeat", function()
	return {}
end, function() end)

local SharedTable = {}

function SharedTable.new()
	return setmetatable({
		items = {},
	}, {
		__index = function(self, key)
			return self.items[key]
		end,
		__newindex = function(self, key, value)
			self.items[key] = value
		end,
		__iter = function(self)
			return next, self.items
		end,
	})
end

local robloxRequire

local function runRobloxScript(script: LuaSourceContainer)
	local callableFn = luau.load(luau.compile((script :: any).Source), {
		debugName = script:GetFullName(),
		environment = tableJoin(roblox, {
			game = game,
			script = script,
			require = function(target)
				if type(target) == "string" then
					local node = script.Parent
					local parts = string.split(target, "/")
					for _, part in parts do
						if part == ".." then node = node.Parent
						elseif part == "@self" then node = script
						elseif part ~= "." then node = node:FindFirstChild(part) end
					end
					return robloxRequire(node)
				end
				return robloxRequire(target)
			end,
			_G = {},
			tick = tick,
			task = task,
			SharedTable = SharedTable,
			vector = { create = vector },
		}),
	})

	return callableFn()
end

local requireCache = {}
for name, v in { IsServer = ROLE == "server", IsClient = ROLE == "client", IsStudio = true, IsRunning = false } do
	roblox.implementMethod("RunService", name, function() return v end)
end
roblox.implementProperty("RunService", "PostSimulation", function() return { Connect = function() end } end, function() end)
for _, cls in { "RemoteEvent", "UnreliableRemoteEvent" } do
	roblox.implementProperty(cls, "OnServerEvent", function() return { Connect = function() end } end, function() end)
end
for _, p in { "PlayerAdded", "PlayerRemoving" } do
	roblox.implementProperty("Players", p, function() return { Connect = function() end } end, function() end)
end
roblox.implementMethod("Players", "GetPlayers", function() return {} end)
game:GetService("Players"); game:GetService("RunService")

function robloxRequire(moduleScript: ModuleScript)
	-- the same script instance sometimes gives a different ref
	-- unsure why, but using :GetFullName() fixes this for now
	local scriptPath = moduleScript:GetFullName()
	local cached = requireCache[scriptPath]
	if cached then
		return table.unpack(cached)
	end

	local result = table.pack(runRobloxScript(moduleScript))
	requireCache[scriptPath] = result
	return table.unpack(result)
end

if ROLE == "server" then
	runRobloxScript(game:GetService("ServerScriptService").TS.main)
else
	local folder = roblox.Instance.new("Folder"); folder.Name = "NETWEAVE"
	for name, class in { NETWEAVE_RELIABLE = "RemoteEvent", NETWEAVE_UNRELIABLE = "UnreliableRemoteEvent" } do
		local r = roblox.Instance.new(class); r.Name = name; r.Parent = folder
	end
	folder.Parent = game:GetService("ReplicatedStorage")
	for _, cls in { "RemoteEvent", "UnreliableRemoteEvent" } do
		roblox.implementProperty(cls, "OnClientEvent", function() return { Connect = function() end } end, function() end)
	end
	runRobloxScript(game:GetService("StarterPlayer").StarterPlayerScripts.TS.main)
end
