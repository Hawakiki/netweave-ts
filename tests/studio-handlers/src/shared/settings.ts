import nw from "@rbxts/netweave";
import { loaded } from "shared/log";

/*
	No file of this game imports this module. The build has every script that loads netweave load it
	first, ahead of the modules that declare (PLAN-M1 N1). A limit raised rather than lowered, so that
	what it changes in a real server is nothing but the number net.ts reads back.
*/
loaded.push("settings");

nw.configure({ limits: { queueCapacity: 512 } });
