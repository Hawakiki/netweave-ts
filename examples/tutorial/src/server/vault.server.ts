import { world } from "shared/vault";

const Players = game.GetService("Players");

// Wait for a player, so that somebody is there to see the three changes below.
while (Players.GetPlayers().isEmpty()) task.wait();

// The server writes to its own table and calls nothing. netweave reads the table and sends what changed.
world.set(1, { hp: 10, gold: 500 });
task.wait(1);
world.get(1)!.gold = 480;
task.wait(1);
world.delete(1);
