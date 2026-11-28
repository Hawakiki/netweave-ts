import { proxy } from "shared/net";
import { greeting } from "shared/value";

/*
	A script that loads netweave: the transformer has it import the declaration first.
*/
proxy.server.move.listen((_ctx, value) => print(`${greeting} ${value.x} ${value.y}`));
