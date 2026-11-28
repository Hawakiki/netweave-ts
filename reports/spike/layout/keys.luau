local nw = require("./packages/netweave/src/netweave")
local function keys(x) local k = {} for n in x do table.insert(k, n) end table.sort(k) return table.concat(k, " ") end
print("nw", keys(nw)); print("t", keys(nw.types)); print("audience", keys(nw.audience)); print("store", keys(nw.store)); print("config", keys(nw.config))
