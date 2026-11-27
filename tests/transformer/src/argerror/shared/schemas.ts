import nw from "@rbxts/netweave";
import { schema } from "@rbxts/netweave/macros";

/*
	Errors inside a macro's type argument (PLAN-M1 criterion 5). The transformer replaces the calls, so
	only it can report these, and it reports them where they are written.

	The blank lines and this comment are what the printer drops: a report from the printed program,
	which is roblox-ts's when the transformer reports nothing, would land on another line.
*/


export const Missing = schema<{ a: NoSuchType }>(); // expect: TS2304


/* One the transformer could compile all the same, so that with D-7 off nothing at all would stop it. */
export const Bound = schema<nw.u8<0, "nine">>(); // expect: TS2344
