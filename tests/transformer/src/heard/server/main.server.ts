import { Given, Service } from "server/service";
import { heard } from "shared/net";

const made = new Service();
const construct = (what: unknown) => what;

heard.server.told.broadcast(1);
heard.server.shout.broadcast(1);
print(made, construct(Given));
