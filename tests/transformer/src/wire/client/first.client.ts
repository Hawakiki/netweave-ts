import nw from "@rbxts/netweave";
import { check } from "shared/check";

/*
	A script that imports netweave and no declaration, and that the engine may start before any other.
	The build has it load every declaration first, so the numbering it could seal is the whole one.
*/
const names = nw.protocol().names;
check("first: a script that imports only netweave has every namespace", names.includes("wire.edge") && names.includes("extra.only"), names.join(", "));
