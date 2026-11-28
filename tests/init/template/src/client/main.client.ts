import { plain } from "shared/net";

plain.client.pong.listen(value => print(`pong ${value}`));
plain.client.ping.send({ n: 1 });
