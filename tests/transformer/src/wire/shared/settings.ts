import nw from "@rbxts/netweave";
import { loaded } from "shared/log";

/*
	No file of this game imports this module. The build has every script that loads netweave load it
	first, ahead of the modules that declare (PLAN-M1 N1), and reads the limit it sets (N2).
*/
loaded.push("settings");

nw.configure({ limits: { queueCapacity: 7, unreliableBytes: 200 } });
