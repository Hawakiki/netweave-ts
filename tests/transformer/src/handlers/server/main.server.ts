import nw from "@rbxts/netweave";
import { Combat } from "server/combat";
import { check, waitFor } from "shared/check";
import { arena } from "shared/net";

const Players = game.GetService("Players");

const refusals = new Array<string>();
nw.observe(rejection => {
	refusals.push(`${rejection.channel} at ${rejection.stage} from ${rejection.player?.Name}: ${rejection.reason}`);
});

/* Long enough for both clients' first command to be waiting on a channel nothing listens to yet. */
waitFor(() => Players.GetPlayers().size() >= 2, 60);
task.wait(1);
check("static: the handler was attached when its class was defined", waitFor(() => Combat.looks >= 2, 10), `looked ${Combat.looks} times`);

const made = new Combat(10);
/* No yield since `new`: what was waiting was handled inside it, by an object with its fields and its constructor's body behind it. */
check(
	"new: the commands that waited ran inside it, after the constructor's body",
	made.fired === 22 && made.seen[0] === "constructor body" && made.seen.size() === 3,
	`fired ${made.fired}, saw ${made.seen.join(" | ")}`,
);

const [constructed, why] = pcall(() => new Combat(1));
check("new: a second instance is refused by the runtime", !constructed && tostring(why).find("arena.fire already has a handler", 1, true)[0] !== undefined, tostring(why));

task.wait(0.5);
arena.server.over.broadcast(1);
task.wait(2);
check("game: nothing refused on the server", refusals.isEmpty(), refusals.join("; "));
print(`SIGNATURE ${nw.protocol().hash}`);
