import nw from "@rbxts/netweave";
import { Trades } from "server/trades";
import { wallet } from "server/wallet";
import { server } from "shared/trade";

// The wallet goes where the policy's stage looks for it. This runs before the first packet arrives.
server.wallet = wallet;

new Trades();

nw.observe(rejection => {
	print(`refused: ${rejection.channel} at ${rejection.stage}: ${rejection.reason}`);
});
