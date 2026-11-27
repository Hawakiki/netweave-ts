import nw, { types as t } from "@rbxts/netweave";
import { good } from "shared/net";

// N1b. At the top of a script: the declarations are imported above it, and another script may start first.
nw.configure({ rules: { budget: "off" } }); // expect: netweave nw.configure at the top level of a script

// X1. In a script, which nothing can require.
const mine = nw.namespace("mine", { ping: nw.signal({ data: t.u8, rate: 1 }) }); // expect: netweave is declared in a script

print(good.name, mine.name);
