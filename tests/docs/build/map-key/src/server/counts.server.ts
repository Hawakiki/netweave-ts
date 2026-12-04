import { factory } from "shared/net";

// The channel is used from both ends, so the build has nothing to say of it but what its map is keyed by.
factory.server.counts.listen((ctx, counts) => {
	print(`${ctx.player.Name} has ${counts.byKind.get("drill") ?? 0} drills`);
});
