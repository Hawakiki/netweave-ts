--!strict

--[[
	What `import { schema } from "@rbxts/netweave/macros"` finds when the build did not run
	@rbxts/netweave-transformer (PLAN-M1 D-3). The transformer replaces every use of a macro, so with it
	nothing requires this module.

	Reading anything off it raises, at the line of the game that reads it. roblox-ts reads a named import
	off its module where it imports it, at the top of the file, so the game stops there and not at the
	first call, which may come after other code has run or never come at all. Loading the module does
	not raise: Roblox tells the requirer only that the required module failed, and so would not name
	the game's line.
]]

local TRANSFORMER = "@rbxts/netweave-transformer"

local macros = setmetatable({}, {
	__index = function(_: {}, key: any): never
		error(
			`{tostring(key)} from @rbxts/netweave/macros needs {TRANSFORMER}, which did not run on this build: `
				.. `add \{ "transform": "{TRANSFORMER}" } to compilerOptions.plugins in tsconfig.json`,
			2
		)
	end,
})

return table.freeze(macros)
