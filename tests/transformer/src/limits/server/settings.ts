import nw from "@rbxts/netweave";

/* The limit of the server alone. A client is left with 908, which is where netweave starts. */
nw.configure({ limits: { unreliableBytes: 50 } });
