import * as net from "shared/net";
import { use } from "shared/net";
import { send } from "shared/relay";

use.client.both.send(1);
use.client.asked.invoke(1);
use.client.told.listen(() => {});
use.client.kept.listen(() => {});
/* Through the module as a whole, which is the same namespace. */
net.use.client.star.send(1);

use.client.ask.invoke(1);
/* Under StarterPlayerScripts, so on a client: the server view of a signal never hears anything here. */
use.server.stray.listen(() => {});
use.client.stray.send(1);

send(1);
