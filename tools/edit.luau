--!strict

--[[
	Requires netweave in a DataModel that is in Studio's Edit mode, under lune.

	    lune run tools/edit [<netweave src folder>]

	The folder defaults to packages/netweave/src. It is laid out the way Rojo lays it out, one ModuleScript
	per file and a folder with an init.luau as that module, and required the way the engine requires it,
	in a DataModel whose RunService answers what Studio's Edit DataModel answered on 2026-11-28:
	IsEdit true, IsRunning false, IsServer false, IsClient true, IsStudio true, and no LocalPlayer.

	That is where a unit test of a module that imports netweave runs, and there is nothing to talk to
	there. So the require has to come back without yielding, without creating or waiting for the remotes
	and without connecting to anything (netweave#15). What is left has to work as it does under lune:
	schemas, nw.validate, policies, declaring a namespace, attaching a handler, the protocol. What needs a
	transport has to raise the message that says none is installed, rather than wait for one.

	The exit code is 1 when any of that does not hold. What is stood in for is the engine where netweave
	touches it: RunService, Players.LocalPlayer, WaitForChild and the signals, all of them recorded.
]]

local fs = require("@lune/fs")
local luau = require("@lune/luau")
local process = require("@lune/process")
local lune = require("@lune/roblox")

--[[ Untyped: the declared types leave out every property an instance has. ]]
local roblox: any = lune

local failures: { string } = {}
--[[ What the require reached for that Edit mode does not have: a wait, a connection, a remote. ]]
local reached: { string } = {}

local function fail(message: string)
	table.insert(failures, message)
end

local function check(name: string, condition: boolean)
	if not condition then
		fail(name)
	end
end

local function raises(name: string, fn: () -> (), fragment: string)
	local ok, err = pcall(fn :: any)
	if ok then
		fail(`{name}: expected it to raise, and it returned`)
	elseif not string.find(tostring(err), fragment, 1, true) then
		fail(`{name}: raised without "{fragment}": {tostring(err)}`)
	end
end

-- The engine, as Edit mode has it -----------------------------------------------------------------

local game: any = roblox.Instance.new("DataModel")

local function implement()
	local answers: { [string]: boolean } =
		{ IsEdit = true, IsRunning = false, IsServer = false, IsClient = true, IsStudio = true }
	for method, answer in answers do
		roblox.implementMethod("RunService", method, function()
			return answer
		end)
	end

	roblox.implementMethod("Instance", "WaitForChild", function(self: any, name: string)
		local found = self:FindFirstChild(name)
		if found then
			return found
		end
		--[[ Nothing will ever replicate here, so the engine waits out the timeout. A yield is the
		     part a test runner sees: the require does not come back. ]]
		table.insert(reached, `{self:GetFullName()}:WaitForChild("{name}")`)
		coroutine.yield()
		return nil
	end)

	local function connectable(owner: string, event: string): any
		return {
			Connect = function(): any
				table.insert(reached, `{owner}.{event}:Connect`)
				return { Disconnect = function() end }
			end,
		}
	end
	for _, event in { "PostSimulation", "Heartbeat", "PreSimulation", "PreRender", "Stepped" } do
		roblox.implementProperty("RunService", event, function()
			return connectable("RunService", event)
		end)
	end
	for _, event in { "PlayerAdded", "PlayerRemoving" } do
		roblox.implementProperty("Players", event, function()
			return connectable("Players", event)
		end)
	end
	roblox.implementMethod("Players", "GetPlayers", function()
		return {}
	end)
end

-- The package, as Rojo builds it ------------------------------------------------------------------

local function moduleOf(name: string, source: string): any
	local module: any = roblox.Instance.new("ModuleScript")
	module.Name = name
	module.Source = source
	return module
end

local function build(folder: string, into: any)
	for _, name in fs.readDir(folder) do
		local full = `{folder}/{name}`
		if fs.isDir(full) then
			local init = `{full}/init.luau`
			local made: any = if fs.isFile(init)
				then moduleOf(name, fs.readFile(init))
				else roblox.Instance.new("Folder")
			made.Name = name
			build(full, made)
			made.Parent = into
		elseif name ~= "init.luau" and string.sub(name, -5) == ".luau" then
			moduleOf(string.sub(name, 1, -6), fs.readFile(full)).Parent = into
		end
	end
end

local function resolve(from: any, path: string): any
	local parts = string.split(path, "/")
	local found: any = if parts[1] == "@self" then from else from.Parent
	for index, part in parts do
		if part == ".." then
			found = found.Parent
		elseif part ~= "." and not (part == "@self" and index == 1) then
			found = found:FindFirstChild(part)
		end
		if not found then
			error(`require("{path}") from {from:GetFullName()} finds nothing at "{part}"`, 0)
		end
	end
	return found
end

local globals: { [string]: any } = {}
for key, value in roblox do
	globals[key] = value
end
globals.game = game
globals.workspace = game:GetService("Workspace")
globals.task = {
	wait = function(): number
		table.insert(reached, "task.wait")
		coroutine.yield()
		return 0
	end,
	spawn = function(target: any, ...: any)
		table.insert(reached, "task.spawn")
		return if type(target) == "thread" then target else coroutine.create(target)
	end,
	defer = function(target: any)
		table.insert(reached, "task.defer")
		return if type(target) == "thread" then target else coroutine.create(target)
	end,
	delay = function(_seconds: number?, target: any)
		table.insert(reached, "task.delay")
		return if type(target) == "thread" then target else coroutine.create(target)
	end,
}

local loaded: { [any]: { done: boolean, value: any } } = {}

local function load(module: any): any
	local known = loaded[module]
	if known then
		if not known.done then
			error(`{module:GetFullName()} is still loading: a cycle, or a module that yields`, 0)
		end
		return known.value
	end
	local entry = { done = false, value = nil :: any }
	loaded[module] = entry
	local environment = table.clone(globals)
	environment.script = module
	environment.require = function(target: any): any
		return load(if type(target) == "string" then resolve(module, target) else target)
	end
	local chunk = luau.load(luau.compile(module.Source, { optimizationLevel = 2, debugLevel = 1 }), {
		debugName = `={module:GetFullName()}`,
		environment = environment,
	})
	entry.value = chunk()
	entry.done = true
	return entry.value
end

-- The run -----------------------------------------------------------------------------------------

local folder = process.args[1] or "packages/netweave/src"
if not fs.isDir(folder) or not fs.isFile(`{folder}/netweave.luau`) then
	print(`usage: lune run tools/edit [<netweave src folder>]; {folder} holds no netweave.luau`)
	process.exit(1)
end

implement()

local package: any = roblox.Instance.new("Folder")
package.Name = "netweave"
build(folder, package)
package.Parent = game:GetService("ReplicatedStorage")

local nw: any = nil
local thread = coroutine.create(function()
	nw = load(package.netweave)
end)
local ok, failure = coroutine.resume(thread)

if not ok then
	fail(`requiring netweave raised: {tostring(failure)}`)
elseif coroutine.status(thread) ~= "dead" then
	fail("requiring netweave yielded, so a test runner's require does not come back")
end
for _, what in reached do
	fail(`requiring netweave reached for {what}, which Edit mode has nothing behind`)
end
check(
	"requiring netweave created ReplicatedStorage.NETWEAVE",
	game:GetService("ReplicatedStorage"):FindFirstChild("NETWEAVE") == nil
)

if nw ~= nil then
	reached = {}
	local t = nw.types
	local Transport = nw.internal.transport

	check("the transport is not installed", not Transport.installed())

	--[[ Schemas and nw.validate. ]]
	local Settings = t.struct({ volume = t.u8(0, 100), muted = t.boolean })
	local value, reason = nw.validate(Settings, { volume = 40, muted = false })
	check(`nw.validate allows what fits: {tostring(reason)}`, value ~= nil)
	check(
		"nw.validate refuses what does not",
		(nw.validate(Settings, { volume = 400, muted = false })) == nil
	)

	--[[ Settings, before anything is declared. ]]
	nw.configure({ rules = { budget = "warn" }, limits = { queueCapacity = 256 } })
	check("nw.configure takes effect", nw.config.snapshot().limits.queueCapacity == 256)

	--[[ A policy, its check, and nw.all. ]]
	local positive = nw.policy(function()
		return function(_ctx: any, payload: number)
			return if payload > 0 then nw.allow() else nw.deny("not positive")
		end
	end)
	local both = nw.all(positive, positive)
	check("a policy's check allows", both.__nwCheck(nil, 1).ok == true)
	check("and denies", both.__nwCheck(nil, 0).ok == false)

	--[[ Every class, declared, and the handlers attached. ]]
	local ns = nw.namespace("edit", {
		shoot = nw.command({ data = t.u8, rate = 10, authorize = positive }),
		aim = nw.intent({ data = t.u8, rate = 30 }),
		ping = nw.signal({ data = t.u8, rate = 4 }),
		ask = nw.query({ args = t.u8, returns = t.u8, rate = 2, timeout = 5, authorize = positive }),
		score = nw.state({ data = t.u8, audience = nw.audience.owner }),
		news = nw.event({ data = t.u8, audience = nw.audience.everyone }),
	})
	ns.server.shoot:listen(function() end)
	ns.server.ask:handle(function()
		return 1
	end)
	ns.client.news:listen(function() end)
	check("listen attaches the handler", type(ns.channels.shoot.handler) == "function")
	nw.observe(function() end)
	check("nw.diagnostics answers", type(nw.diagnostics().channels) == "table")

	--[[ What needs the other end raises, with the message that says nothing is installed. ]]
	local missing = "needs a transport, and none is installed"
	raises("client send", function()
		ns.client.shoot:send(1)
	end, missing)
	raises("client send on an intent", function()
		ns.client.aim:send(1)
	end, missing)
	raises("client invoke", function()
		ns.client.ask:invoke(1)
	end, missing)
	raises("server publish", function()
		ns.server.score:publish(nil, 1)
	end, missing)
	raises("server broadcast", function()
		ns.server.news:broadcast(1)
	end, missing)

	--[[ The protocol, which seals the numbering. ]]
	check("nw.protocol hashes", type(nw.protocol().hash) == "number")
	check(
		"nw.signature names the channels",
		string.find(nw.signature(), "edit.shoot|command", 1, true) ~= nil
	)

	for _, what in reached do
		fail(`using netweave reached for {what}, which Edit mode has nothing behind`)
	end
end

if #failures > 0 then
	for _, message in failures do
		print(`FAILED {message}`)
	end
	print(`{#failures} failures`)
	process.exit(1)
end

print("edit: netweave required in Edit mode without yielding or installing; declarations work, sends raise")
