--!strict
--!optimize 2
--!nolint DeprecatedApi

--[[
	PLAN-M3's measurement: netweave's own codec against one written out by hand for the same schema.

	    lune run bench/run            under lune
	    bench/out/m3-bench.rbxl       in Studio, where bench/studio/Run.server.luau calls this

	Five parts, and the first decides whether the rest mean anything:

	  same      the hand-written codec writes netweave's bytes and reads them back to netweave's
	            value, and the two readers give one verdict on every truncation and every damaged byte
	  codec     one encode and one decode, timed alone
	  alloc     heap growth per encode and per decode
	  declare   what a channel costs when it is declared: lowering the schema, building the closures
	  path      a whole packet through netweave: `:send` to the handler, and `:broadcast` to the
	            listener, with netweave's codec and then with the hand-written one put in its place

	**A decode is timed together with the collector**, and that is most of why the same run is asked
	for twice. What a reader returns is garbage a moment later, the two readers make the same bytes
	of it, and what collecting it costs depends on how much else is alive: with a megabyte alive the
	collector comes back often, with sixteen it comes back rarely. So `ballast` holds that much alive
	for the whole run, which is nearer a game than an empty process is, and the two runs bracket the
	answer. An encode allocates nothing and does not move.

	`path` is there because of what netweave's own bench learnt twice (bench/RESULTS.md there, M4 phase
	7): a codec measured alone cannot say what share of a packet it owns.

	Every time is the fastest of the passes with the median and the slowest beside it. The work is
	the same every pass, so anything else on the machine can only add to it. The two codecs take
	turns pass by pass, so whatever the machine is doing reaches both.
]]

local Buffer = require("../packages/netweave/src/codec/Buffer")
local Ir = require("../packages/netweave/src/codec/Ir")
local Serdes = require("../packages/netweave/src/codec/Serdes")
local Baseline = require("../packages/netweave/src/replication/Baseline")
local Delta = require("../packages/netweave/src/replication/Delta")
local Budget = require("../packages/netweave/src/transport/Budget")
local Inbound = require("../packages/netweave/src/transport/Inbound")
local Link = require("../packages/netweave/src/transport/Link")
local Namespace = require("../packages/netweave/src/api/Namespace")
local Observer = require("../packages/netweave/src/api/Observer")
local Outbound = require("../packages/netweave/src/transport/Outbound")
local Recipients = require("../packages/netweave/src/transport/Recipients")
local Transport = require("../packages/netweave/src/api/Transport")
local nw = require("../packages/netweave/src/netweave")

local Schemas = require("./Schemas")
local Specialized = require("./Specialized")

export type Options = {
	--[[ Fewer passes: a check that the place works, not a measurement. ]]
	quick: boolean?,
	--[[ Megabytes of tables to keep alive for the whole run. ]]
	ballast: number?,
	--[[ Called between passes. Studio stops a script that runs too long without yielding. ]]
	yield: (() -> ())?,
	log: ((line: string) -> ())?,
}

export type Timing = { fastest: number, median: number, slowest: number }

export type Pair = { netweave: Timing, specialized: Timing }

export type Alloc = { median: number?, low: number?, high: number?, usable: number, windows: number }

export type CaseReport = {
	name: string,
	about: string,
	roblox: boolean,
	bytes: number,
	same: { values: number, truncations: number, damaged: number, reasons: number, examples: { string } },
	encode: Pair,
	decode: Pair,
	encodeAlloc: { netweave: Alloc, specialized: Alloc },
	decodeAlloc: { netweave: Alloc, specialized: Alloc },
	declare: { lower: Timing, build: Timing },
	command: Pair,
	event: Pair,
}

export type Report = {
	vm: string,
	passes: number,
	--[[ What was asked for, and the heap in megabytes when the timing began. ]]
	ballast: number,
	heap: number,
	cases: { CaseReport },
	stats: {
		bytesFirst: number,
		bytesMoved: number,
		writeFirst: Pair,
		writeMoved: Pair,
		writeSame: Pair,
		applyFirst: Pair,
		applyMoved: Pair,
		build: Timing,
	},
	failures: { string },
}

local ROBLOX = typeof(game) == "Instance"

local TARGET_SECONDS = 0.002
local PACKETS_PER_FRAME = 100

-- ---------------------------------------------------------------------------------------------
-- Comparing
-- ---------------------------------------------------------------------------------------------

local function same(a: any, b: any): boolean
	if a == b then
		return true
	end

	local kind = typeof(a)

	if kind ~= typeof(b) then
		return false
	end

	if kind == "number" then
		--[[ NaN is the one number that is not itself. ]]
		return a ~= a and b ~= b
	elseif kind == "buffer" then
		return buffer.tostring(a) == buffer.tostring(b)
	elseif kind == "table" then
		for key, value in a do
			if not same(value, b[key]) then
				return false
			end
		end

		for key in b do
			if a[key] == nil then
				return false
			end
		end

		return true
	end

	--[[ A datatype with no equality of its own under lune still prints what it holds. ]]
	return tostring(a) == tostring(b)
end

local function sameBytes(a: buffer, b: buffer): boolean
	return buffer.len(a) == buffer.len(b) and buffer.tostring(a) == buffer.tostring(b)
end

-- ---------------------------------------------------------------------------------------------
-- Timing
-- ---------------------------------------------------------------------------------------------

local function summarize(samples: { number }): Timing
	table.sort(samples)

	return {
		fastest = samples[1],
		median = samples[math.ceil(#samples / 2)],
		slowest = samples[#samples],
	}
end

--[[ How many times `run` fits in a pass of about two milliseconds. ]]
local function sizeOf(run: (count: number) -> ()): number
	local count = 4

	while true do
		local started = os.clock()
		run(count)
		local elapsed = os.clock() - started

		if elapsed >= TARGET_SECONDS / 4 or count >= 200000 then
			return math.clamp(math.ceil(count * TARGET_SECONDS / math.max(elapsed, 1e-7)), 4, 200000)
		end

		count *= 4
	end
end

--[[
	Two runs of the same work, timed in turns. Each takes a count and does the work that many times;
	what comes back is nanoseconds for one.
]]
local function race(
	passes: number,
	pause: () -> (),
	first: (count: number) -> (),
	second: (count: number) -> ()
): (Timing, Timing)
	local count = sizeOf(first)
	local firstSamples: { number } = {}
	local secondSamples: { number } = {}

	for _ = 1, 3 do
		first(count)
		second(count)
	end

	for pass = 1, passes do
		local started = os.clock()
		first(count)
		local between = os.clock()
		second(count)
		local ended = os.clock()

		firstSamples[pass] = (between - started) * 1e9 / count
		secondSamples[pass] = (ended - between) * 1e9 / count
		pause()
	end

	return summarize(firstSamples), summarize(secondSamples)
end

local function alone(passes: number, pause: () -> (), run: (count: number) -> ()): Timing
	local count = sizeOf(run)
	local samples: { number } = {}

	for _ = 1, 3 do
		run(count)
	end

	for pass = 1, passes do
		local started = os.clock()
		run(count)
		samples[pass] = (os.clock() - started) * 1e9 / count
		pause()
	end

	return summarize(samples)
end

-- ---------------------------------------------------------------------------------------------
-- Allocation
-- ---------------------------------------------------------------------------------------------

local function heapBytes(): number
	return collectgarbage("count") * 1024
end

--[[ Roblox counts the heap in whole kilobytes and lune in bytes, so a window there has to grow by
     far more to say anything. ]]
local ALLOC_TARGET = if ROBLOX then 131072 else 8192
local ALLOC_MOST = 16384

--[[
	Heap growth for one `run`, over windows of as many runs as grow the heap by `ALLOC_TARGET`.

	The collector can be neither stopped nor asked to run, here or in Roblox. A window it worked in
	shows less growth than was allocated, or none, or a loss, so the windows that lost are dropped
	and what is left is a lower bound: the high is the nearest to what was allocated, and a median
	equal to it says most windows were left alone. Under lune they are, to the byte.
]]
local function allocation(windows: number, pause: () -> (), run: (count: number) -> ()): Alloc
	local count = 1

	while count < ALLOC_MOST do
		--[[ Once outside the window, so whatever `run` sets up for this count is not charged to it. ]]
		run(count)

		local before = heapBytes()
		run(count)

		if heapBytes() - before >= ALLOC_TARGET then
			break
		end

		count *= 4
	end

	local samples: { number } = {}

	run(count)

	for _ = 1, windows do
		local before = heapBytes()
		run(count)
		local grown = heapBytes() - before

		if grown >= 0 then
			table.insert(samples, grown / count)
		end

		pause()
	end

	table.sort(samples)

	return {
		median = samples[math.ceil(#samples / 2)],
		low = samples[1],
		high = samples[#samples],
		usable = #samples,
		windows = windows,
	}
end

-- ---------------------------------------------------------------------------------------------
-- same
-- ---------------------------------------------------------------------------------------------

type Reader = () -> (any, string?)

local function encoded(write: (value: any) -> (), value: any): buffer
	Buffer.load(nil)
	write(value)
	return (Buffer.take())
end

--[[ One reader over one buffer: what it made of it, why it refused, and where it stopped. ]]
local function decoded(read: Reader, bytes: buffer): (any, string?, number)
	Buffer.beginRead(bytes, nil)
	local ok, value, failure = pcall(read)

	if not ok then
		return nil, `RAISED: {value}`, -1
	end

	return value, failure, Buffer.cursor()
end

local function checkSame(
	name: string,
	codec: Serdes.Codec,
	special: Specialized.Codec,
	values: { any },
	failures: { string }
): (number, number, number, number, { string })
	local truncations, damaged, reasons = 0, 0, 0
	local examples: { string } = {}

	local function fail(what: string)
		if #failures < 40 then
			table.insert(failures, `{name}: {what}`)
		end
	end

	for index, value in values do
		local ours = encoded(codec.write, value)
		local theirs = encoded(special.write, value)

		if not sameBytes(ours, theirs) then
			fail(
				`value {index} is {buffer.len(ours)} bytes from netweave and {buffer.len(theirs)} by hand, or differs inside`
			)
			continue
		end

		local expected, refusal, stopped = decoded(codec.read, ours)
		local got, gotRefusal, gotStopped = decoded(special.read, ours)

		if refusal or gotRefusal then
			fail(
				`value {index} was refused on the way back: {refusal or "accepted"} / {gotRefusal or "accepted"}`
			)
		elseif not same(expected, got) then
			fail(`value {index} reads back differently by hand`)
		elseif stopped ~= gotStopped or stopped ~= buffer.len(ours) then
			fail(`value {index} left the cursor at {gotStopped} by hand and {stopped} in netweave`)
		end

		local function compare(what: string, bytes: buffer)
			local a, why, at = decoded(codec.read, bytes)
			local b, whyNot, atNot = decoded(special.read, bytes)

			if atNot == -1 or (why == nil) ~= (whyNot == nil) then
				fail(
					`{what} of value {index}: netweave says {why or "accepted"}, by hand {whyNot or "accepted"}`
				)
			elseif why == nil then
				if not same(a, b) then
					fail(`{what} of value {index}: both accept and read different values`)
				elseif at ~= atNot then
					fail(`{what} of value {index}: both accept, cursors {at} and {atNot}`)
				end
			elseif why ~= whyNot then
				reasons += 1

				if #examples < 3 then
					table.insert(
						examples,
						`{what} of value {index}: "{why}" from netweave, "{whyNot}" by hand`
					)
				end
			end
		end

		local length = buffer.len(ours)

		for cut = 0, length - 1 do
			local short = buffer.create(cut)
			buffer.copy(short, 0, ours, 0, cut)
			compare(`the first {cut} bytes`, short)
			truncations += 1
		end

		--[[ Every byte, damaged four ways. On a long payload every third byte, which still reaches
		     every field of a 600-byte array of six-byte structs. ]]
		local stride = if length > 300 then 3 else 1

		for at = 0, length - 1, stride do
			local original = buffer.readu8(ours, at)

			for _, wrong in { 0, 255, bit32.bxor(original, 1), bit32.bxor(original, 128) } do
				if wrong ~= original then
					local bad = buffer.create(length)
					buffer.copy(bad, 0, ours, 0, length)
					buffer.writeu8(bad, at, wrong)
					compare(`byte {at} set to {wrong}`, bad)
					damaged += 1
				end
			end
		end
	end

	Buffer.load(nil)
	return #values, truncations, damaged, reasons, examples
end

-- ---------------------------------------------------------------------------------------------
-- path
-- ---------------------------------------------------------------------------------------------

type Frame = { packed: buffer, instances: { unknown } }

type Path = {
	command: (channel: any, view: any, value: any, special: Specialized.Codec, passes: number) -> Pair,
	event: (channel: any, view: any, value: any, special: Specialized.Codec, passes: number) -> Pair,
	close: () -> (),
	delivered: () -> number,
	refusals: () -> number,
}

--[[
	Two peers in one process, as netweave's tests/example_runtime.luau builds them: the real
	`Outbound`, `Inbound` and `Budget`, and a link that is a queue instead of a remote. What it leaves
	out is the engine: the remote itself, and the frame around it.
]]
local function openPath(pause: () -> (), failures: { string }): Path
	local alice: any = {
		Name = "alice",
		Character = {
			FindFirstChildOfClass = function(): any
				return { Health = 100 }
			end,
		},
	}

	local toServer: { Frame } = {}
	local toClient: { Frame } = {}
	local carried: { Frame } = {}

	local function linkInto(queue: { Frame }): Link.Link
		return {
			send = function(_reliable, _destination, packed, instances)
				table.insert(queue, { packed = packed, instances = instances :: { unknown } })
			end,

			sendAll = function(_reliable, packed, instances)
				table.insert(queue, { packed = packed, instances = instances :: { unknown } })
			end,

			receive = function() end,
		}
	end

	local roster: Recipients.Roster = {
		all = function()
			return { alice }
		end,

		owner = function(subject: any): any?
			return subject
		end,

		within = function(_subject: any, _studs: number, out: { any }): number
			out[1] = alice
			return 1
		end,
	}

	local clientOut = Outbound.new(linkInto(toServer), roster)
	local serverOut = Outbound.new(linkInto(toClient), roster)

	--[[ A second a frame, so a budget of `PACKETS_PER_FRAME` a second is never the limit. ]]
	local now = 0
	local budget = Budget.new(function(): number
		return now
	end)

	local serverIn = Inbound.new({
		resolve = Namespace.channelById,
		admit = budget.admit,
		isServer = true,
		baselines = Baseline.new(true),
	})

	local clientIn = Inbound.new({
		resolve = Namespace.channelById,
		admit = function(): string?
			return nil
		end,
		isServer = false,
		baselines = Baseline.new(false),
	})

	local previous = Transport.peek()

	Transport.uninstall()
	Transport.install({
		send = function(channel: any, value: any)
			Namespace.seal()
			clientOut.push(channel, Outbound.SERVER, value)
		end,

		publish = function(channel: any, subject: any, value: any)
			Namespace.seal()
			serverOut.publish(channel, subject, value)
		end,

		broadcast = function(channel: any, value: any)
			Namespace.seal()
			serverOut.broadcast(channel, value)
		end,

		invoke = function(): (any?, string?)
			return nil, "this path does not query"
		end,

		dispatch = function(channel: any)
			serverIn.drain(channel)
		end,
	} :: any)

	local function drain(queue: { Frame }, into: Inbound.Inbound, from: any?)
		table.clear(carried)
		table.move(queue, 1, #queue, 1, carried)
		table.clear(queue)

		for _, frame in carried do
			into.receive(frame.packed, frame.instances, from)
		end
	end

	local delivered = 0
	local refusals = 0

	nw.observe(function(rejection)
		refusals += 1

		if refusals == 1 then
			table.insert(
				failures,
				`path: {rejection.channel} refused at {rejection.stage}: {rejection.reason}`
			)
		end
	end)

	local function count()
		delivered += 1
	end

	--[[ One codec for the frames of a pass, then the other. The swap is two fields of the record
	     `Serdes.build` returned, which nothing freezes: this is the seam PLAN-M3 would use. ]]
	local function measure(
		channel: any,
		special: Specialized.Codec,
		passes: number,
		frame: (frames: number) -> ()
	): Pair
		local codec = channel.codec
		local write, read = codec.write, codec.read

		local function ours(frames: number)
			frame(frames)
		end

		local function theirs(frames: number)
			codec.write, codec.read = special.write, special.read
			frame(frames)
			codec.write, codec.read = write, read
		end

		local a, b = race(passes, pause, ours, theirs)

		--[[ `race` counts frames; a frame is `PACKETS_PER_FRAME` packets. ]]
		for _, timing in { a, b } do
			timing.fastest /= PACKETS_PER_FRAME
			timing.median /= PACKETS_PER_FRAME
			timing.slowest /= PACKETS_PER_FRAME
		end

		return { netweave = a, specialized = b }
	end

	return {
		command = function(
			channel: any,
			view: any,
			value: any,
			special: Specialized.Codec,
			passes: number
		): Pair
			view.server:listen(count)

			return measure(channel, special, passes, function(frames: number)
				local send = view.client

				for _ = 1, frames do
					now += 1

					for _ = 1, PACKETS_PER_FRAME do
						send:send(value)
					end

					clientOut.flush()
					drain(toServer, serverIn, alice)
				end
			end)
		end,

		event = function(
			channel: any,
			view: any,
			value: any,
			special: Specialized.Codec,
			passes: number
		): Pair
			view.client:listen(count)

			return measure(channel, special, passes, function(frames: number)
				local publish = view.server

				for _ = 1, frames do
					for _ = 1, PACKETS_PER_FRAME do
						publish:broadcast(value)
					end

					serverOut.flush()
					drain(toClient, clientIn, nil)
					clientIn.tick()
				end
			end)
		end,

		delivered = function(): number
			return delivered
		end,

		refusals = function(): number
			return refusals
		end,

		close = function()
			Transport.uninstall()

			if previous then
				Transport.install(previous)
			end

			Namespace.reset()
			Observer.reset()
		end,
	}
end

-- ---------------------------------------------------------------------------------------------

local Measure = {}

function Measure.run(options: Options?): Report
	local quick = options ~= nil and options.quick == true
	local pause: () -> () = (options and options.yield) or function() end
	local log: (string) -> () = (options and options.log) or function() end

	local passes = if quick then 7 else 41
	local windows = if quick then 5 else 31
	local failures: { string } = {}
	local cases = Schemas.cases()
	local reports: { CaseReport } = {}

	Namespace.reset()
	Observer.reset()
	nw.configure({ contextGuard = false })

	--[[ A command and an event for each schema, declared together: a namespace cannot be added once
	     a packet has moved. ]]
	local allow = nw.policy(function()
		return function()
			return nw.allow()
		end
	end)

	--[[ Through `any`: netweave types a channel from the fields written at the call, and these are
	     built in a loop. The types are not what is measured. ]]
	local declare: any = nw
	local declared: { [string]: any } = {}

	for _, case in cases do
		declared[`{case.name}Command`] = declare.command({
			data = case.schema,
			rate = PACKETS_PER_FRAME * 2,
			authorize = allow,
		})
		declared[`{case.name}Event`] = declare.event({ data = case.schema, audience = nw.audience.everyone })
	end

	local space: any = declare.namespace("m3", declared)

	local megabytes = (options and options.ballast) or 0
	local ballast: { any } = {}

	if megabytes > 0 then
		local target = heapBytes() + megabytes * 1048576

		while heapBytes() < target do
			for _ = 1, 1000 do
				table.insert(ballast, { a = 1, b = 2, c = { 3 } })
			end
		end
	end

	local heap = heapBytes() / 1048576
	local path = openPath(pause, failures)
	local expected = 0

	for _, case in cases do
		log(`measuring {case.name}`)

		local special = Specialized.codecs[case.name]
		local layout = Ir.lower(case.schema)
		local codec = Serdes.build(layout)
		local value = case.value

		local values, truncations, damaged, reasons, examples =
			checkSame(case.name, codec, special, Schemas.values(case.name), failures)

		local bytes = encoded(codec.write, value)
		local size = buffer.len(bytes)

		-- codec ---------------------------------------------------------------------------------

		Buffer.load(nil)

		local encodeOurs, encodeTheirs = race(passes, pause, function(count: number)
			local write = codec.write
			Buffer.rollback(0, 0)

			for _ = 1, count do
				write(value)
			end
		end, function(count: number)
			local write = special.write
			Buffer.rollback(0, 0)

			for _ = 1, count do
				write(value)
			end
		end)

		Buffer.load(nil)

		--[[ One buffer of many payloads back to back, read in order: what a batch is. Sized by the
		     decode it is for, so a pass never reads past what was laid down. ]]
		local laid = 0
		local train = buffer.create(0)

		local function lay(count: number)
			if count > laid then
				train = buffer.create(count * size)

				for index = 0, count - 1 do
					buffer.copy(train, index * size, bytes, 0, size)
				end

				laid = count
			end
		end

		local decodeOurs, decodeTheirs = race(passes, pause, function(count: number)
			local read = codec.read
			lay(count)
			Buffer.beginRead(train, nil)

			for _ = 1, count do
				read()
			end
		end, function(count: number)
			local read = special.read
			lay(count)
			Buffer.beginRead(train, nil)

			for _ = 1, count do
				read()
			end
		end)

		-- alloc ---------------------------------------------------------------------------------

		local function encodeWith(write: (value: any) -> ()): (count: number) -> ()
			return function(count: number)
				Buffer.rollback(0, 0)

				for _ = 1, count do
					write(value)
				end
			end
		end

		local function decodeWith(read: Reader): (count: number) -> ()
			return function(count: number)
				lay(count)
				Buffer.beginRead(train, nil)

				for _ = 1, count do
					read()
				end
			end
		end

		local encodeAlloc = {
			netweave = allocation(windows, pause, encodeWith(codec.write)),
			specialized = allocation(windows, pause, encodeWith(special.write)),
		}

		local decodeAlloc = {
			netweave = allocation(windows, pause, decodeWith(codec.read)),
			specialized = allocation(windows, pause, decodeWith(special.read)),
		}

		Buffer.load(nil)

		-- declare -------------------------------------------------------------------------------

		local schema = case.schema

		local lower = alone(passes, pause, function(count: number)
			for _ = 1, count do
				Ir.lower(schema)
			end
		end)

		local build = alone(passes, pause, function(count: number)
			for _ = 1, count do
				Serdes.build(layout)
			end
		end)

		-- path ----------------------------------------------------------------------------------

		local commandName, eventName = `{case.name}Command`, `{case.name}Event`
		local before = path.delivered()

		local command = path.command(
			space.channels[commandName],
			{ client = space.client[commandName], server = space.server[commandName] },
			value,
			special,
			passes
		)

		local event = path.event(
			space.channels[eventName],
			{ client = space.client[eventName], server = space.server[eventName] },
			value,
			special,
			passes
		)

		if path.delivered() == before then
			table.insert(failures, `{case.name}: no packet reached a handler on the path`)
		end

		expected += 1

		table.insert(reports, {
			name = case.name,
			about = case.about,
			roblox = case.roblox,
			bytes = size,
			same = {
				values = values,
				truncations = truncations,
				damaged = damaged,
				reasons = reasons,
				examples = examples,
			},
			encode = { netweave = encodeOurs, specialized = encodeTheirs },
			decode = { netweave = decodeOurs, specialized = decodeTheirs },
			encodeAlloc = encodeAlloc,
			decodeAlloc = decodeAlloc,
			declare = { lower = lower, build = build },
			command = command,
			event = event,
		})
	end

	if path.refusals() > 0 then
		table.insert(
			failures,
			`path: {path.refusals()} packets were refused, so the path times are not of {expected} clean runs`
		)
	end

	path.close()

	-- stats, as a change ------------------------------------------------------------------------

	log("measuring stats")

	local schema, first, moved = Schemas.stats()
	local delta = Delta.build(Ir.lower(schema))
	local special = Specialized.stats

	local function change(write: (old: any, new: any) -> boolean, old: any, new: any): buffer?
		Buffer.load(nil)

		if not write(old, new) then
			return nil
		end

		return (Buffer.take())
	end

	local firstBytes = change(delta.write, nil, first) :: buffer
	local movedBytes = change(delta.write, first, moved) :: buffer

	local changes: { { any } } = {
		{ "the first value", nil, first },
		{ "one field moved", first, moved },
		{ "nothing moved", first, table.clone(first) },
		{ "the subject gone", first, nil },
		{
			"every field moved",
			first,
			{ hp = 1, level = 2, gold = 3, xp = 4, stamina = 0.25, alive = false },
		},
	}

	for _, pair in changes do
		local what, old, new = pair[1], pair[2], pair[3]
		local ours = change(delta.write, old, new)
		local theirs = change(special.write, old, new)

		if (ours == nil) ~= (theirs == nil) then
			table.insert(failures, `stats, {what}: one side wrote and the other did not`)
		elseif ours and theirs then
			if not sameBytes(ours, theirs) then
				table.insert(failures, `stats, {what}: the change differs by hand`)
			end

			for _, base in { old, nil :: any } do
				Buffer.beginRead(ours, nil)
				local a, why = delta.apply(base)
				local at = Buffer.cursor()

				Buffer.beginRead(ours, nil)
				local b, whyNot = special.apply(base)

				if (why == nil) ~= (whyNot == nil) or not same(a, b) then
					table.insert(
						failures,
						`stats, {what}: applied differently by hand ({why or "ok"} / {whyNot or "ok"})`
					)
				elseif why == nil and at ~= Buffer.cursor() then
					table.insert(failures, `stats, {what}: applied to a different cursor by hand`)
				end
			end
		end
	end

	Buffer.load(nil)

	local function writing(write: (old: any, new: any) -> boolean, old: any, new: any): (count: number) -> ()
		return function(count: number)
			Buffer.rollback(0, 0)

			for _ = 1, count do
				write(old, new)
			end
		end
	end

	local function applying(
		apply: (base: any) -> (any, string?),
		bytes: buffer,
		base: any
	): (count: number) -> ()
		local size = buffer.len(bytes)
		local laid = 0
		local train = buffer.create(0)

		return function(count: number)
			if count > laid then
				train = buffer.create(count * size)

				for index = 0, count - 1 do
					buffer.copy(train, index * size, bytes, 0, size)
				end

				laid = count
			end

			Buffer.beginRead(train, nil)

			for _ = 1, count do
				apply(base)
			end
		end
	end

	local unmoved = table.clone(first)

	local function pairOf(a: (count: number) -> (), b: (count: number) -> ()): Pair
		local ours, theirs = race(passes, pause, a, b)
		return { netweave = ours, specialized = theirs }
	end

	local statsReport = {
		bytesFirst = buffer.len(firstBytes),
		bytesMoved = buffer.len(movedBytes),
		writeFirst = pairOf(writing(delta.write, nil, first), writing(special.write, nil, first)),
		writeMoved = pairOf(writing(delta.write, first, moved), writing(special.write, first, moved)),
		writeSame = pairOf(writing(delta.write, first, unmoved), writing(special.write, first, unmoved)),
		applyFirst = pairOf(applying(delta.apply, firstBytes, nil), applying(special.apply, firstBytes, nil)),
		applyMoved = pairOf(
			applying(delta.apply, movedBytes, first),
			applying(special.apply, movedBytes, first)
		),
		build = alone(passes, pause, function(count: number)
			for _ = 1, count do
				Delta.build(Ir.lower(schema))
			end
		end),
	}

	Buffer.load(nil)

	--[[ Alive until here, which is the point of it. ]]
	table.clear(ballast)

	return {
		vm = if ROBLOX then "Studio" else "lune",
		passes = passes,
		ballast = megabytes,
		heap = heap,
		cases = reports,
		stats = statsReport,
		failures = failures,
	}
end

-- ---------------------------------------------------------------------------------------------
-- Printing
-- ---------------------------------------------------------------------------------------------

local function ns(value: number): string
	if value >= 100 then
		return string.format("%.0f", value)
	end

	return string.format("%.1f", value)
end

local function bytesOf(alloc: Alloc): string
	if alloc.median == nil then
		return "no window the collector left alone"
	end

	return string.format(
		"%.0f [%.0f..%.0f] %d/%d",
		alloc.median,
		alloc.low :: number,
		alloc.high :: number,
		alloc.usable,
		alloc.windows
	)
end

local function pairLine(label: string, pair: Pair): string
	local a, b = pair.netweave, pair.specialized

	return string.format(
		"%-22s netweave %s (median %s, slowest %s) | by hand %s (median %s, slowest %s) | x%.2f (median x%.2f)",
		label,
		ns(a.fastest),
		ns(a.median),
		ns(a.slowest),
		ns(b.fastest),
		ns(b.median),
		ns(b.slowest),
		a.fastest / b.fastest,
		a.median / b.median
	)
end

--[=[
	The report as lines, each starting `[M3]` so they can be picked out of a Studio output window.
	The lines that start `[M3] ROW` are the ones PLAN-M3's tables are filled from.
]=]
function Measure.lines(report: Report): { string }
	local out: { string } = {}

	local function say(line: string)
		table.insert(out, `[M3] {line}`)
	end

	local tag = if report.ballast > 0 then `ballast{report.ballast}` else "plain"

	say(
		`vm {report.vm}, {report.passes} passes a time, ns for one unless it says bytes; `
			.. `{string.format("%.1f", report.heap)} MB alive, of which {report.ballast} MB is ballast`
	)

	for _, case in report.cases do
		say("")
		say(`{case.name}: {case.about}; {case.bytes} bytes`)

		if case.roblox and report.vm == "lune" then
			say("  holds Roblox datatypes, which under lune are slow stand-ins: do not quote these times")
		end

		say(
			`  same: {case.same.values} values, {case.same.truncations} truncations and {case.same.damaged} damaged `
				.. `payloads, one verdict on each; {case.same.reasons} refused for a different reason`
		)

		for _, example in case.same.examples do
			say(`    {example}`)
		end

		say("  " .. pairLine("encode", case.encode))
		say("  " .. pairLine("decode", case.decode))
		say("  " .. pairLine("path, command", case.command))
		say("  " .. pairLine("path, event", case.event))
		say(
			`  alloc, encode          netweave {bytesOf(case.encodeAlloc.netweave)} | by hand {bytesOf(
				case.encodeAlloc.specialized
			)}`
		)
		say(
			`  alloc, decode          netweave {bytesOf(case.decodeAlloc.netweave)} | by hand {bytesOf(
				case.decodeAlloc.specialized
			)}`
		)
		say(
			`  declare                lower {ns(case.declare.lower.fastest)} (median {ns(
				case.declare.lower.median
			)}) | `
				.. `build {ns(case.declare.build.fastest)} (median {ns(case.declare.build.median)})`
		)

		local codecOurs = case.encode.netweave.fastest + case.decode.netweave.fastest
		local codecTheirs = case.encode.specialized.fastest + case.decode.specialized.fastest

		say(
			string.format(
				"ROW %s %s | %d | enc %s -> %s x%.2f | dec %s -> %s x%.2f | cmd %s -> %s x%.2f | evt %s -> %s x%.2f | codec share of cmd %.0f%%, of evt %.0f%% | saved of cmd %.0f%%, of evt %.0f%%",
				tag,
				case.name,
				case.bytes,
				ns(case.encode.netweave.fastest),
				ns(case.encode.specialized.fastest),
				case.encode.netweave.fastest / case.encode.specialized.fastest,
				ns(case.decode.netweave.fastest),
				ns(case.decode.specialized.fastest),
				case.decode.netweave.fastest / case.decode.specialized.fastest,
				ns(case.command.netweave.fastest),
				ns(case.command.specialized.fastest),
				case.command.netweave.fastest / case.command.specialized.fastest,
				ns(case.event.netweave.fastest),
				ns(case.event.specialized.fastest),
				case.event.netweave.fastest / case.event.specialized.fastest,
				codecOurs / case.command.netweave.fastest * 100,
				codecOurs / case.event.netweave.fastest * 100,
				(codecOurs - codecTheirs) / case.command.netweave.fastest * 100,
				(codecOurs - codecTheirs) / case.event.netweave.fastest * 100
			)
		)
	end

	local stats = report.stats

	say("")
	say(
		`stats, as a change: the first value is {stats.bytesFirst} bytes, one field moved is {stats.bytesMoved}`
	)
	say("  " .. pairLine("write, first value", stats.writeFirst))
	say("  " .. pairLine("write, one field", stats.writeMoved))
	say("  " .. pairLine("write, nothing moved", stats.writeSame))
	say("  " .. pairLine("apply, first value", stats.applyFirst))
	say("  " .. pairLine("apply, one field", stats.applyMoved))
	say(
		`  declare                lower and Delta.build {ns(stats.build.fastest)} (median {ns(
			stats.build.median
		)})`
	)
	say(
		string.format(
			"ROW %s stats | first %s -> %s x%.2f | moved %s -> %s x%.2f | same %s -> %s x%.2f | apply first %s -> %s x%.2f | apply moved %s -> %s x%.2f",
			tag,
			ns(stats.writeFirst.netweave.fastest),
			ns(stats.writeFirst.specialized.fastest),
			stats.writeFirst.netweave.fastest / stats.writeFirst.specialized.fastest,
			ns(stats.writeMoved.netweave.fastest),
			ns(stats.writeMoved.specialized.fastest),
			stats.writeMoved.netweave.fastest / stats.writeMoved.specialized.fastest,
			ns(stats.writeSame.netweave.fastest),
			ns(stats.writeSame.specialized.fastest),
			stats.writeSame.netweave.fastest / stats.writeSame.specialized.fastest,
			ns(stats.applyFirst.netweave.fastest),
			ns(stats.applyFirst.specialized.fastest),
			stats.applyFirst.netweave.fastest / stats.applyFirst.specialized.fastest,
			ns(stats.applyMoved.netweave.fastest),
			ns(stats.applyMoved.specialized.fastest),
			stats.applyMoved.netweave.fastest / stats.applyMoved.specialized.fastest
		)
	)

	say("")

	for _, failure in report.failures do
		say(`FAIL {failure}`)
	end

	say(
		if #report.failures == 0
			then `RESULT PASS: the hand-written codecs agree with netweave on {#report.cases} schemas and stats, and every packet on the path arrived`
			else `RESULT FAIL: {#report.failures} disagreements, so the times above are not of the same work`
	)

	return out
end

return Measure
