local roblox = require("@lune/roblox")
local fs = require("@lune/fs")
local luau = require("@lune/luau")
local game = roblox.deserializePlace(fs.readFile("p0.rbxl"))
local pkg = game:GetService("ReplicatedStorage").rbxts_include.node_modules["@rbxts"].netweave
for _, child in pkg:GetChildren() do
	print(child.ClassName, child.Name)
end
local ok, failure = pcall(function()
	return luau.load(pkg.macros.Source)().schema()
end)
print("stub call ok:", ok, "|", failure)
