local function missing(name: string): never
	error(`{name} needs the netweave transformer in tsconfig plugins`, 2)
end
return table.freeze({
	schema = function()
		return missing("schema")
	end,
})
