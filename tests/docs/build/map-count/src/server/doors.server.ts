import { factory } from "shared/net";

// The channel is used from both ends, so the build has nothing to say of it but how many entries its map is declared with.
factory.server.doors.listen((ctx, doors) => {
	print(`${ctx.player.Name} has ${doors.open.get(true) ?? 0} doors open`);
});
