--!strict

--[[ The lines tools/place.luau counts: `CHECK ok <name>` and `CHECK FAILED <name>: <why>`. ]]

local tally = { passed = 0, failed = {} :: { string } }

local function check(name: string, holds: boolean, why: string?)
	if holds then
		tally.passed += 1
		print(`CHECK ok {name}`)
	else
		local reason = why or "it does not hold"
		table.insert(tally.failed, `{name}: {reason}`)
		print(`CHECK FAILED {name}: {reason}`)
	end
end

--[[ Waits until something is true, and says whether it came true in time. ]]
local function waitFor(holds: () -> boolean, seconds: number): boolean
	local deadline = os.clock() + seconds
	while not holds() do
		if os.clock() > deadline then
			return false
		end
		task.wait()
	end
	return true
end

return { tally = tally, check = check, waitFor = waitFor }
