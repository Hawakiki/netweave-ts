import nw from "@rbxts/netweave";

// What the console prints for each kind of refusal. A policy's refusal is "off" unless it is set here.
// No file imports this module. The build makes every script load it before the modules that declare.
nw.configure({
	rules: { authorize: "warn" },
});
