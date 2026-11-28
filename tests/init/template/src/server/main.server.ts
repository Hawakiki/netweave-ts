import { plain } from "shared/net";

plain.server.ping.listen((ctx, value) => plain.server.pong.publish(ctx.player, value.n + 1));
