import nw from "@rbxts/netweave";
import { Hud } from "client/hud";
import { check, waitFor } from "shared/check";
import { arena } from "shared/net";

const me = game.GetService("Players").LocalPlayer;

/* Sent before the server has constructed what handles them. */
arena.client.fire.send({ slot: 1 });
arena.client.look.send(7);

check("static: the handler heard the event with no instance made", waitFor(() => Hud.overs === 1, 20), `heard ${Hud.overs}`);

/* The score the command set has been replicated by now, and nothing here listened to it. */
const hud = new Hud();
check("new: what was replicated before it was handed over inside it", hud.points.get(me) === 11, `points ${hud.points.get(me)}`);

const [points, failure] = arena.client.stock.invoke(3);
check("handle: the query was answered by the method", points === 322, `${points} ${failure}`);
print(`SIGNATURE ${nw.protocol().hash}`);
