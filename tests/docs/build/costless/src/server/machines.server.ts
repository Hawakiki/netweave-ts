import { factory } from "shared/net";

// The channel is used from both ends, so the build has nothing to say of it but what its list holds.
factory.server.machines.listen((ctx, machines) => {
	print(`${ctx.player.Name} has ${machines.kinds.size()} machines`);
});
