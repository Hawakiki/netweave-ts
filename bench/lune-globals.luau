--!nocheck
--!nolint BuiltinGlobalWrite

--[[
	The Roblox datatypes netweave's codec names, as globals, for lune.

	The vendored codec says `Vector3.new` and `CFrame.new` and expects Roblox to have put them there.
	Under lune a global one module sets is seen by the modules required after it, so this has to be
	the first require of bench/run.luau. They are @lune/roblox's userdata: right in what they
	compute, and nothing like Roblox's own in what a field read costs.
]]

local roblox = require("@lune/roblox")

Vector2 = roblox.Vector2
Vector3 = roblox.Vector3
CFrame = roblox.CFrame
Color3 = roblox.Color3

return true
