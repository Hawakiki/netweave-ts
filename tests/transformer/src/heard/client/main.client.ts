import { Hud } from "client/hud";
import { heard } from "shared/net";

const hud = new Hud();

heard.client.both.send(1);
heard.client.fixed.send(1);
heard.client.idle.send(1);
heard.client.given.send(1);
heard.client.stray.send(1);
print(hud, heard.client.asked.invoke(1));
