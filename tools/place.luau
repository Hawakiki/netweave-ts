--!strict

--[[
	Plays a place file under lune: one server and two clients, joined by their remotes.

	    lune run tools/place <place.rbxl> <expected.json> <signature.txt> [--race] [--log] [--times] [--plain] [--solo]

	Each side is a DataModel of its own with its own modules, so nothing is shared between them but what
	crosses a remote: a copy of the buffer, and the other side's instance for each instance. Everything
	above the remotes is the compiled game and the real netweave. What is stood in for is the engine,
	and only where those two touch it: RunService, Players, the two remote classes, `task`, the clock.

	Time is the runner's. A frame is a sixtieth of a second on every clock the game can read, however
	long it takes here, so a timeout expires on the same frame every time and waiting for it costs
	nothing. Order is not the runner's: what netweave and the game keep in tables is walked in whatever
	order the tables give.

	What the scripts print is the result (tests/consumer/src/shared/check.ts). The exit code is 1 when
	an assertion fails, when a side makes a different number of them than expected.json says, when a
	thread raises, when a script does not finish, when nothing crossed the wire in some direction, or
	when a client's first batch does not open with its hello.

	What this is not: Roblox. Order within a frame, the engine's own serialisation, throttling, packet
	loss and the client's instance streaming are not here, and the Studio checks in PLAN-M0 section 7
	are for them.

	--race plays the one order that loses the race PLAN-M0 calls S3 (PLAN-M1 T6). The clients are in
	the game and the server runs for a few frames before any of their scripts starts, so its first
	packets are waiting on their remotes. A client's scripts start in name order. And what was waiting is delivered where
	the engine delivers it, at the next point a script yields or ends, which is between two scripts. So
	a script that loads netweave and none of the declarations has the numbering sealed under the
	scripts that start after it. Without --race the scripts start in the order the place file holds
	them, all of them before anything is delivered, and no script can lose.

	--log prints what the game printed when it passes too, which is otherwise only shown beside a
	failure. --times prints, for each script, how long it ran before it first yielded, on this
	machine's clock and not the game's: the time its imports took, which is where a build puts the
	modules that declare (PLAN-M1 D-4).

	--plain plays a game that asserts nothing and prints no signature, such as the tutorial's example
	(tools/check-docs.mjs): its scripts wait for nothing they expect, so it is played for a set time after
	the last of them ends, and what it printed is for the caller to judge, with --log. expected.json then
	says 0 for every side.

	--solo plays one client, as pressing Play in Studio does, and expected.json then names no second one.
]]

local fs = require("@lune/fs")
local luau = require("@lune/luau")
local process = require("@lune/process")
local lune = require("@lune/roblox")
local serde = require("@lune/serde")

--[[ Untyped: the declared types leave out the datatypes and every property an instance has. ]]
local roblox: any = lune

local FRAME = 1 / 60
local LIMIT_SECONDS = 120
local CLIENTS = { "Alice", "Bob" }
--[[ Far enough apart that one is never near the other. ]]
local STUDS_APART = 1000
--[[ What the engine silently drops on an UnreliableRemoteEvent. ]]
local UNRELIABLE_LIMIT = 1000
--[[ How long the server runs before a client joins, under --race: long enough for a tick to send. ]]
local RACE_FRAMES = 3
--[[ How long a game is played on under --plain once its scripts have ended: none of them waits for what it expects. ]]
local PLAIN_FRAMES = 120

type Signal = {
	handlers: { (...any) -> () },
	--[[ What arrived before anything was connected. The engine keeps it too. ]]
	backlog: { { any } },
}

type Module = { loaded: boolean, value: any }

type World = {
	name: string,
	isServer: boolean,
	game: any,
	globals: { [string]: any },
	modules: { [any]: Module },
	signals: { [string]: Signal },
	players: { any },
	me: any,
	--[[ `seconds`: how long the script ran before it first yielded, on the real clock. ]]
	scripts: { { name: string, thread: thread, seconds: number } },
	log: { string },
	seen: { [string]: boolean },
	groups: { [string]: number },
	count: number,
	signature: string?,
	--[[ Packets and bytes this side was sent. ]]
	packets: number,
	bytes: number,
	--[[ The largest packet this side put on an unreliable remote. ]]
	largest: number,
	--[[ A client's first batch on the reliable remote, and whether it opened with a hello. ]]
	greeted: boolean?,
}

type Timer = { at: number, world: World, thread: thread, arguments: { any } }
type Delivery = { to: World, key: string, arguments: { any } }

local worlds: { World } = {}
local failures: { string } = {}
local now = 1000
local timers: { Timer } = {}
local deferred: { Timer } = {}
local wire: { Delivery } = {}
local racing = false
local plain = false

local function failed(world: World?, message: string)
	table.insert(failures, if world then `{world.name}: {message}` else message)
end

--[[ For an error netweave may be the one to catch: raising it would not be enough to be heard. ]]
local function noted(world: World?, message: string): string
	failed(world, message)
	return message
end

-- Threads ------------------------------------------------------------------------------------------

local function resume(world: World, thread: thread, ...: any)
	local ok, failure = coroutine.resume(thread, ...)
	if not ok then
		failed(world, `a thread raised: {tostring(failure)}\n{debug.traceback(thread)}`)
	end
end

local function threadOf(target: any): thread
	return if type(target) == "thread" then target else coroutine.create(target)
end

local function taskLibrary(world: World): any
	return {
		spawn = function(target: any, ...: any): thread
			local thread = threadOf(target)
			resume(world, thread, ...)
			return thread
		end,

		defer = function(target: any, ...: any): thread
			local thread = threadOf(target)
			table.insert(
				deferred,
				{ at = now, world = world, thread = thread, arguments = table.pack(...) :: any }
			)
			return thread
		end,

		delay = function(seconds: number?, target: any, ...: any): thread
			local thread = threadOf(target)
			local at = now + (seconds or 0)
			table.insert(
				timers,
				{ at = at, world = world, thread = thread, arguments = table.pack(...) :: any }
			)
			return thread
		end,

		wait = function(seconds: number?): number
			local started = now
			local at = now + (seconds or 0)
			local thread = coroutine.running()
			table.insert(timers, { at = at, world = world, thread = thread, arguments = { n = 0 } :: any })
			coroutine.yield()
			return now - started
		end,

		cancel = function(thread: thread)
			coroutine.close(thread)
		end,
	}
end

local function unpackAll(packed: any): ...any
	return table.unpack(packed, 1, packed.n)
end

--[[ A thread that was cancelled is dead by the time its turn comes, and has none. ]]
local function take(timer: Timer)
	if coroutine.status(timer.thread) == "suspended" then
		resume(timer.world, timer.thread, unpackAll(timer.arguments))
	end
end

local function runDeferred()
	while #deferred > 0 do
		local batch = deferred
		deferred = {}
		for _, timer in batch do
			take(timer)
		end
	end
end

local function runTimers()
	local due: { Timer } = {}
	local later: { Timer } = {}
	for _, timer in timers do
		table.insert(if timer.at <= now then due else later, timer)
	end
	timers = later
	for _, timer in due do
		take(timer)
	end
	runDeferred()
end

-- Signals ------------------------------------------------------------------------------------------

local function signalOf(world: World, key: string): Signal
	local signal = world.signals[key]
	if not signal then
		signal = { handlers = {}, backlog = {} }
		world.signals[key] = signal
	end
	return signal
end

local function call(world: World, handler: (...any) -> (), arguments: { any })
	resume(world, coroutine.create(handler), unpackAll(arguments))
end

local function fire(world: World, key: string, ...: any)
	local arguments: any = table.pack(...)
	for _, handler in table.clone(signalOf(world, key).handlers) do
		call(world, handler, arguments)
	end
end

--[[ What a script sees as an RBXScriptSignal. ]]
local function connectable(world: World, key: string): any
	local signal = signalOf(world, key)
	return {
		Connect = function(_self: any, handler: (...any) -> ()): any
			table.insert(signal.handlers, handler)
			local backlog = signal.backlog
			signal.backlog = {}
			for _, arguments in backlog do
				if racing then
					--[[ Not inside Connect: at the next point the script that connected yields or ends. ]]
					table.insert(deferred, {
						at = now,
						world = world,
						thread = coroutine.create(handler),
						arguments = arguments :: any,
					})
				else
					call(world, handler, arguments)
				end
			end
			return {
				Disconnect = function()
					local index = table.find(signal.handlers, handler)
					if index then
						table.remove(signal.handlers, index)
					end
				end,
			}
		end,
	}
end

-- The wire -----------------------------------------------------------------------------------------

local function worldOf(instance: any): World
	for _, world in worlds do
		if instance == world.game or instance:IsDescendantOf(world.game) then
			return world
		end
	end
	error(noted(nil, `{instance.ClassName} {instance.Name} is in no DataModel of this run`), 0)
end

--[[ The same instance on the other side, by its path, or nothing when it is not replicated there. ]]
local function counterpart(instance: any, from: World, to: World): any
	if not instance:IsDescendantOf(from.game) then
		return nil
	end
	local path: { string } = {}
	local current = instance
	while current ~= from.game do
		table.insert(path, 1, current.Name)
		current = current.Parent
	end
	local found: any = to.game
	for _, name in path do
		found = found:FindFirstChild(name)
		if not found then
			return nil
		end
	end
	return if found.ClassName == instance.ClassName then found else nil
end

--[[ What a remote does to a value on its way across: copies, never references. ]]
local function carry(value: any, from: World, to: World): any
	local kind = typeof(value)
	if kind == "buffer" then
		local copy = buffer.create(buffer.len(value))
		buffer.copy(copy, 0, value)
		return copy
	end
	if kind == "Instance" then
		return counterpart(value, from, to)
	end
	if kind == "table" then
		--[[ Sized, so that an instance with no counterpart is a hole in it and not the end of it. ]]
		local copy: { [any]: any } = table.create(#value)
		for key, inner in value do
			if type(key) ~= "number" then
				error(
					noted(
						from,
						`a table with a {type(key)} key was put on a remote, where netweave puts arrays`
					),
					0
				)
			end
			copy[key] = carry(inner, from, to)
		end
		return copy
	end
	error(
		noted(from, `a {kind} was put on a remote, where netweave puts a buffer and an array of instances`),
		0
	)
end

local function keyOf(instance: any, event: string): string
	return `{instance:GetFullName()}.{event}`
end

local function send(remote: any, from: World, to: World, sender: any, ...: any)
	local packed = (...)
	if type(packed) == "buffer" then
		to.packets += 1
		to.bytes += buffer.len(packed)
		if remote:IsA("UnreliableRemoteEvent") then
			from.largest = math.max(from.largest, buffer.len(packed))
			if buffer.len(packed) > UNRELIABLE_LIMIT then
				failed(
					from,
					`{buffer.len(packed)} bytes were put on {remote.Name}, and the engine drops those`
				)
			end
		end
		--[[ The batch version, then channel id 0 and kind 1: a hello (WIRE-FORMAT.md §4). Read off the
		     wire because a client that skips it is not refused by a server on another build, and
		     nothing above the remotes can see the difference. ]]
		if not from.isServer and remote.ClassName == "RemoteEvent" and from.greeted == nil then
			from.greeted = buffer.len(packed) >= 3
				and buffer.readu8(packed, 0) == 1
				and buffer.readu8(packed, 1) == 0
				and buffer.readu8(packed, 2) == 1
		end
	end
	local arguments: any = { n = 0 }
	if sender then
		arguments.n = 1
		arguments[1] = sender
	end
	for _, value in { ... } do
		arguments.n += 1
		arguments[arguments.n] = carry(value, from, to)
	end
	local event = if to.isServer then "OnServerEvent" else "OnClientEvent"
	table.insert(wire, { to = to, key = keyOf(remote, event), arguments = arguments })
end

local function deliver()
	local batch = wire
	wire = {}
	for _, delivery in batch do
		local signal = signalOf(delivery.to, delivery.key)
		if #signal.handlers == 0 then
			table.insert(signal.backlog, delivery.arguments)
		end
		for _, handler in table.clone(signal.handlers) do
			call(delivery.to, handler, delivery.arguments)
		end
	end
	runDeferred()
end

-- The engine ---------------------------------------------------------------------------------------

local function server(): World
	return worlds[1]
end

local function clientOf(player: any): World
	for index, known in server().players do
		if known == player then
			return worlds[index + 1]
		end
	end
	error(noted(server(), `{tostring(player)} is not a player of this server`), 0)
end

local function expectSide(instance: any, isServer: boolean, what: string): World
	local world = worldOf(instance)
	if world.isServer ~= isServer then
		error(noted(world, `{what} can only be used from {if isServer then "the server" else "a client"}`), 0)
	end
	return world
end

local function implement()
	roblox.implementMethod("DataModel", "IsLoaded", function()
		return true
	end)

	roblox.implementMethod("Instance", "WaitForChild", function(self: any, name: string, seconds: number?)
		local world = worldOf(self)
		local deadline = now + (seconds or 5)
		local found = self:FindFirstChild(name)
		while not found do
			if now > deadline then
				failed(world, `{self:GetFullName()}:WaitForChild("{name}") never ended`)
				return nil
			end
			world.globals.task.wait()
			found = self:FindFirstChild(name)
		end
		return found
	end)

	roblox.implementMethod("RunService", "IsServer", function(self)
		return worldOf(self).isServer
	end)
	roblox.implementMethod("RunService", "IsClient", function(self)
		return not worldOf(self).isServer
	end)
	roblox.implementMethod("RunService", "IsStudio", function()
		return true
	end)
	roblox.implementMethod("RunService", "IsRunning", function()
		return true
	end)
	for _, event in { "PostSimulation", "Heartbeat" } do
		roblox.implementProperty("RunService", event, function(self)
			return connectable(worldOf(self), event)
		end)
	end

	roblox.implementMethod("Players", "GetPlayers", function(self)
		return table.clone(worldOf(self).players)
	end)
	roblox.implementMethod("Players", "GetPlayerFromCharacter", function(self, character: any)
		for _, player in worldOf(self).players do
			if player.Character == character then
				return player
			end
		end
		return nil
	end)
	roblox.implementMethod("Players", "GetPlayerByUserId", function(self, userId: number)
		for _, player in worldOf(self).players do
			if player.UserId == userId then
				return player
			end
		end
		return nil
	end)
	for _, event in { "PlayerAdded", "PlayerRemoving" } do
		roblox.implementProperty("Players", event, function(self)
			return connectable(worldOf(self), event)
		end)
	end

	for _, class in { "RemoteEvent", "UnreliableRemoteEvent" } do
		roblox.implementMethod(class, "FireServer", function(self, ...: any)
			local world = expectSide(self, false, "FireServer")
			send(self, world, server(), counterpart(world.me, world, server()), ...)
		end)
		roblox.implementMethod(class, "FireClient", function(self, player: any, ...: any)
			send(self, expectSide(self, true, "FireClient"), clientOf(player), nil, ...)
		end)
		roblox.implementMethod(class, "FireAllClients", function(self, ...: any)
			local world = expectSide(self, true, "FireAllClients")
			for _, player in world.players do
				send(self, world, clientOf(player), nil, ...)
			end
		end)
		roblox.implementProperty(class, "OnServerEvent", function(self)
			return connectable(expectSide(self, true, "OnServerEvent"), keyOf(self, "OnServerEvent"))
		end)
		roblox.implementProperty(class, "OnClientEvent", function(self)
			return connectable(expectSide(self, false, "OnClientEvent"), keyOf(self, "OnClientEvent"))
		end)
	end
end

-- Scripts ------------------------------------------------------------------------------------------

local compiled: { [string]: string } = {}

local function compile(source: string): string
	local known = compiled[source]
	if not known then
		known = luau.compile(source, { optimizationLevel = 2, debugLevel = 1 })
		compiled[source] = known
	end
	return known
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

local function isModule(value: any): boolean
	return typeof(value) == "Instance" and value.ClassName == "ModuleScript"
end

local function chunkOf(world: World, script: any): () -> ...any
	local environment = table.clone(world.globals)
	environment.script = script
	environment.require = function(target: any): any
		local module: any = if type(target) == "string" then resolve(script, target) else target
		if not isModule(module) then
			error(`{script:GetFullName()} requires something that is not a ModuleScript`, 2)
		end
		local known: Module? = world.modules[module]
		if known then
			if not known.loaded then
				error(`{module:GetFullName()} is still loading: a cycle, or a module that yields`, 2)
			end
			return known.value
		end
		local entry: Module = { loaded = false, value = nil }
		world.modules[module] = entry
		local returned: any = table.pack(chunkOf(world, module)())
		if returned.n ~= 1 then
			error(`{module:GetFullName()} returned {returned.n} values and a module returns one`, 0)
		end
		entry.loaded = true
		entry.value = returned[1]
		return entry.value
	end
	--[[ The equals sign makes the chunk's name the path itself, which is what the engine reports and
	     what `nw.namespace` reads off the stack. ]]
	return luau.load(compile(script.Source), {
		debugName = `={script:GetFullName()}`,
		environment = environment,
	})
end

local function text(...: any): string
	local parts: { string } = {}
	for index = 1, select("#", ...) do
		table.insert(parts, tostring((select(index, ...))))
	end
	return table.concat(parts, " ")
end

local function printed(world: World, line: string)
	local verdict, rest = string.match(line, "^CHECK (%u*%l*) (.*)$")
	if verdict == nil then
		local signature = string.match(line, "^SIGNATURE (.*)$")
		if signature then
			world.signature = signature
		else
			table.insert(world.log, line)
		end
		return
	end
	local name = if verdict == "ok" then rest else string.match(rest :: string, "^(.-: [^:]*)")
	local group = string.match(rest :: string, "^([^:]+): ")
	if not name or not group then
		failed(world, `"{rest}" is not named "<group>: <what>"`)
		return
	end
	if world.seen[name] then
		failed(world, `"{name}" was asserted twice, and the name is how one is told from another`)
	end
	world.seen[name] = true
	world.count += 1
	world.groups[group] = (world.groups[group] or 0) + 1
	if verdict ~= "ok" then
		failed(world, `{rest}`)
	end
end

local function newWorld(name: string, isServer: boolean, source: string): World
	local world: World = {
		name = name,
		isServer = isServer,
		game = roblox.deserializePlace(source),
		globals = {},
		modules = {},
		signals = {},
		players = {},
		me = nil,
		scripts = {},
		log = {},
		seen = {},
		groups = {},
		count = 0,
		signature = nil,
		packets = 0,
		bytes = 0,
		largest = 0,
		greeted = nil,
	}
	local globals: { [string]: any } = {}
	for key, value in roblox do
		globals[key] = value
	end
	globals.game = world.game
	globals.workspace = world.game:GetService("Workspace")
	globals.task = taskLibrary(world)
	globals._G = {}
	globals.shared = {}
	globals.os = {
		clock = function()
			return now
		end,
		time = os.time,
		date = os.date,
	}
	globals.print = function(...: any)
		printed(world, text(...))
	end
	globals.warn = function(...: any)
		table.insert(world.log, `warn: {text(...)}`)
	end
	world.globals = globals
	table.insert(worlds, world)
	return world
end

local function character(name: string, index: number): any
	local model: any = roblox.Instance.new("Model")
	model.Name = name
	local root: any = roblox.Instance.new("Part")
	root.Name = "HumanoidRootPart"
	root.Position = roblox.Vector3.new((index - 1) * STUDS_APART, 0, 0)
	root.Parent = model
	model.PrimaryPart = root
	local humanoid: any = roblox.Instance.new("Humanoid")
	humanoid.Parent = model
	return model
end

local function addPlayers(world: World)
	for index, name in CLIENTS do
		local player: any = roblox.Instance.new("Player")
		player.Name = name
		--[[ Negative, as the players of a local test in Studio are: an id declared unsigned does not get by here. ]]
		player.UserId = -index
		player.Parent = world.game:GetService("Players")
		player.Character = world.game:GetService("Workspace"):FindFirstChild(name)
		table.insert(world.players, player)
		if name == world.name then
			world.me = player
			world.game:GetService("Players").LocalPlayer = player
		end
	end
end

--[[ What a joining client is sent: whatever the server has there by now and the place file did not. ]]
local function mirror(from: any, to: any)
	for _, child in from:GetChildren() do
		local existing = to:FindFirstChild(child.Name)
		if existing then
			mirror(child, existing)
		else
			child:Clone().Parent = to
		end
	end
end

local function start(world: World, container: any, class: string)
	local scripts: { any } = {}
	for _, script in container:GetDescendants() do
		if script.ClassName == class then
			table.insert(scripts, script)
		end
	end
	if racing then
		table.sort(scripts, function(a: any, b: any): boolean
			return a:GetFullName() < b:GetFullName()
		end)
	end
	for _, script in scripts do
		local thread = coroutine.create(chunkOf(world, script))
		local entry = { name = script:GetFullName(), thread = thread, seconds = 0 }
		table.insert(world.scripts, entry)
		local began = os.clock()
		resume(world, thread)
		entry.seconds = os.clock() - began
		if racing then
			--[[ Where the engine runs what was put off: the script has yielded or ended. ]]
			runDeferred()
		end
	end
	if #world.scripts == 0 then
		failed(world, `the place holds no {class} for this side, so nothing on it ran`)
	end
	runDeferred()
end

-- The run ------------------------------------------------------------------------------------------

local function play(source: string)
	implement()

	local main = newWorld("server", true, source)
	for index, name in CLIENTS do
		character(name, index).Parent = main.game:GetService("Workspace")
	end
	addPlayers(main)
	for _, name in CLIENTS do
		newWorld(name, false, source)
	end

	start(main, main.game:GetService("ServerScriptService"), "Script")
	local frames = 0
	local function frame()
		frames += 1
		now += FRAME
		deliver()
		runTimers()
		for _, event in { "PostSimulation", "Heartbeat" } do
			for _, world in worlds do
				fire(world, event, FRAME)
			end
		end
		runDeferred()
	end
	local function replicate(client: World)
		for _, service in { "ReplicatedStorage", "Workspace" } do
			mirror(main.game:GetService(service), client.game:GetService(service))
		end
	end
	if racing then
		--[[ The clients are in the game, with their players and what the server made, and none of
		     their scripts has started: what the server sends meanwhile waits on their remotes. ]]
		for index = 2, #worlds do
			replicate(worlds[index])
			addPlayers(worlds[index])
		end
		for _ = 1, RACE_FRAMES do
			frame()
		end
		deliver()
	end
	for index = 2, #worlds do
		local client = worlds[index]
		replicate(client)
		if not racing then
			addPlayers(client)
		end
		local scripts: any = client.game:GetService("StarterPlayer"):FindFirstChild("StarterPlayerScripts")
		start(client, scripts, "LocalScript")
	end

	local function running(): string?
		for _, world in worlds do
			for _, script in world.scripts do
				if coroutine.status(script.thread) ~= "dead" then
					return `{world.name}: {script.name} did not finish\n{debug.traceback(script.thread)}`
				end
			end
		end
		return nil
	end

	local quiet = 0
	while frames < LIMIT_SECONDS / FRAME do
		local busy = running() ~= nil
		quiet = if busy then 0 else quiet + 1
		if not busy and (not plain or quiet > PLAIN_FRAMES) then
			break
		end
		frame()
	end
	local unfinished = running()
	if unfinished then
		failed(nil, `{unfinished}\n  after {LIMIT_SECONDS} seconds of game time`)
	end
	return frames
end

local function judge(expected: { [string]: number })
	local total = 0
	for _, world in worlds do
		local want = expected[world.name]
		if want == nil then
			failed(world, "expected.json does not say how many assertions this side makes")
		elseif (want < 1 and not plain) or want ~= world.count then
			failed(world, `{world.count} assertions ran where expected.json says {want}`)
		end
		if world.packets == 0 or world.bytes == 0 then
			failed(world, "nothing arrived here over the wire")
		end
		if not world.isServer and world.greeted ~= true then
			failed(
				world,
				if world.greeted == nil
					then "sent nothing on the reliable remote, so it never said hello"
					else "its first batch did not open with a hello, so a server on another build would not refuse it"
			)
		end
		if plain then
			--[[ A game that prints no signature. Two sides that disagree refuse each other, and that is in the log. ]]
		elseif world.signature == nil then
			failed(world, "nothing printed a signature")
		elseif world.signature ~= worlds[1].signature then
			failed(world, "the signature is not the server's")
		end
		total += world.count
	end
	for name in expected do
		local known = false
		for _, world in worlds do
			known = known or world.name == name
		end
		if not known then
			failed(nil, `expected.json names {name}, and no such side ran`)
		end
	end
	return total
end

local function report()
	local groups: { [string]: number } = {}
	for _, world in worlds do
		for group, count in world.groups do
			groups[group] = (groups[group] or 0) + count
		end
		print(
			`{world.name}: {world.count} assertions, received {world.packets} packets and {world.bytes} bytes, `
				.. `sent unreliable packets up to {world.largest} bytes`
		)
	end
	local names: { string } = {}
	for group in groups do
		table.insert(names, group)
	end
	table.sort(names)
	for index, group in names do
		names[index] = `{group} {groups[group]}`
	end
	print(`by group: {table.concat(names, ", ")}`)
end

local placePath, expectedPath, signaturePath = process.args[1], process.args[2], process.args[3]
local chosen =
	{ ["--race"] = false, ["--log"] = false, ["--times"] = false, ["--plain"] = false, ["--solo"] = false }
local usable = placePath ~= nil and expectedPath ~= nil and signaturePath ~= nil
for index = 4, #process.args do
	local option = process.args[index]
	usable = usable and chosen[option] ~= nil
	chosen[option] = true
end
if not usable then
	print(
		"usage: lune run tools/place <place.rbxl> <expected.json> <signature.txt> [--race] [--log] [--times] [--plain] [--solo]"
	)
	process.exit(1)
end
racing = chosen["--race"]
plain = chosen["--plain"]
if chosen["--solo"] then
	table.remove(CLIENTS)
end

local frames = play(fs.readFile(placePath))
local total = judge(serde.decode("json", fs.readFile(expectedPath)))
report()

if chosen["--times"] then
	for _, world in worlds do
		for _, script in world.scripts do
			print(
				`{world.name}: {script.name} ran {string.format("%.1f", script.seconds * 1000)} ms before it first yielded`
			)
		end
	end
end

if #failures > 0 or chosen["--log"] then
	for _, world in worlds do
		for _, line in world.log do
			local first = string.split(line, "\n")[1]
			print(`  [{world.name}] {first}`)
		end
	end
end

if #failures > 0 then
	for _, failure in failures do
		print(`FAILED {failure}`)
	end
	print(`{#failures} failures in {total} assertions`)
	process.exit(1)
end

fs.writeFile(signaturePath, worlds[1].signature or "")
print(`{total} assertions, {frames} frames`)
