import nw from "@rbxts/netweave";

/*
	Configured before anything is declared, which is when netweave reads its limits. The numbers are low
	so that the game can reach them.
*/
export const applied = nw.configure({
	rules: { authorize: "warn", query: "off" },
	limits: { queueCapacity: 2, unreliableBytes: 64, callsInFlight: 2 },
	contextGuard: true,
});
