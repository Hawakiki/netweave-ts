import nw from "@rbxts/netweave";
import { good } from "shared/net";

// N1c. A module that configures, and that loads a declaration on its way there.
nw.configure({ limits: { pendingPerBatch: 64 } }); // expect: netweave configures netweave and loads

print(good.name);
