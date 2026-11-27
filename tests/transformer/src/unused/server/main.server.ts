import { listen } from "server/wrong";
import { use } from "shared/net";
import { channels, lostSight } from "shared/relay";

use.server.both.listen(() => {});
use.server.asked.handle((_ctx, value) => value);
use.server.told.broadcast(1);
use.server.star.listen(() => {});

use.server.shout.broadcast(1);
use.server.lost.broadcast(1);
use.server.deaf.listen(() => {});

listen();
print(channels, lostSight);
