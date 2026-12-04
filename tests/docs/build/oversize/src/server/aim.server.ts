import { combat } from "shared/net";

// The channel is used from both ends, so the build has nothing to say of it but its size.
combat.server.aim.listen((ctx, aim) => {
	print(`${ctx.player.Name} aims at ${aim.target}: ${aim.text}`);
});
