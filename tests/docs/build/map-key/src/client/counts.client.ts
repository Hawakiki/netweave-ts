import { factory } from "shared/net";

factory.client.counts.send({ byKind: new Map<"drill", number>([["drill", 3]]) });
