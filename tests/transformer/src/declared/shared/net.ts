import nw, { types as t } from "@rbxts/netweave";

/*
	Declarations the build cannot load on both sides before the first packet (X1 to X3), each refused
	once and where it is written. The first is as it should be, and says nothing.
*/
export const good = nw.namespace("good", { ping: nw.signal({ data: t.u8, rate: 1 }) });

// X2a. In a function: it runs when somebody calls, which is after the protocol is sealed.
export function later() {
	return nw.namespace("later", { ping: nw.signal({ data: t.u8, rate: 1 }) }); // expect: netweave is called where it does not run when its module loads
}

// X2b. In a condition: one side may take the other branch.
export const maybe = game.GetService("RunService").IsStudio()
	? nw.namespace("maybe", { ping: nw.signal({ data: t.u8, rate: 1 }) }) // expect: netweave is called where it does not run when its module loads
	: undefined;

// X2c. A name the build cannot read.
const computed = `${"dyna"}mic`;
export const named = nw.namespace(computed, { ping: nw.signal({ data: t.u8, rate: 1 }) }); // expect: netweave name has to be a string literal

// X2d. Not called: whoever is handed it declares where the build cannot see.
export const declare = nw.namespace; // expect: netweave nw.namespace can only be called

// X3. Twice, here and in other.ts.
export const twin = nw.namespace("twin", { ping: nw.signal({ data: t.u8, rate: 1 }) }); // expect: netweave the namespace "twin" is declared here and in

/* Not at the top level, so not for the build to move or to judge: a game may tune itself while it runs. */
export function quieter() {
	nw.configure({ rules: { budget: "off" } });
}

// X3. Three times: here, and twice in other.ts. Each names the two others.
export const trio = nw.namespace("trio", { ping: nw.signal({ data: t.u8, rate: 1 }) }); // expect: netweave the namespace "trio" is declared here and in
