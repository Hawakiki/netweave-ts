import nw, { types as t } from "@rbxts/netweave";

// X3. The other one.
export const twin = nw.namespace("twin", { pong: nw.signal({ data: t.u8, rate: 1 }) }); // expect: netweave the namespace "twin" is declared here and in

// X3. The other two of the three.
export const trio = nw.namespace("trio", { pong: nw.signal({ data: t.u8, rate: 1 }) }); // expect: netweave the namespace "trio" is declared here and in
export const trio2 = nw.namespace("trio", { pang: nw.signal({ data: t.u8, rate: 1 }) }); // expect: netweave the namespace "trio" is declared here and in
