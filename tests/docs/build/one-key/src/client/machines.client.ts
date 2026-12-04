import { factory } from "shared/net";

factory.client.machines.send({ kinds: new Set<"drill">(["drill"]), byKind: new Map<"drill", number>([["drill", 3]]) });
