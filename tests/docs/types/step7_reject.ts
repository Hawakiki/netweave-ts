/* What Step 7 of the tutorial says does not compile (docs/tutorial/step7-the-other-classes.md). */
import nw from "@rbxts/netweave";
import { listen, schema } from "@rbxts/netweave/macros";
import { Aim, lobby, Order, Quote, Wave } from "shared/lobby";
import { playing } from "shared/policies";

// An intent and a signal take no policy.
export const approved = nw.intent({ data: schema<Aim>(), rate: 20, authorize: playing }); // error: A channel that authorizes is a command or a query.

// A query has a timeout, has to arrive, and cannot answer with a value that may be absent.
export const endless = nw.query({ args: schema<Order>(), returns: schema<Quote>(), rate: 5, authorize: playing }); // error: Property 'timeout' is missing
export const lossy = nw.query({ args: schema<Order>(), returns: schema<Quote>(), rate: 5, timeout: 5, authorize: playing, unreliable: true }); // error: This class has to arrive.
export const maybe = nw.query({ args: schema<Order>(), returns: schema<nw.u32 | undefined>(), rate: 5, timeout: 5, authorize: playing }); // error: A query cannot return a top-level optional

// `broadcast` is there only when the audience is everyone.
export const near = nw.state({ data: schema<Wave>(), audience: nw.audience.nearby(120) });
export const views = nw.namespace("views", { near });
views.server.near.broadcast({ emote: "hello" }); // error: Property 'broadcast' does not exist

// What a signal carries does not go where a trusted value is asked for.
function remember(_wave: nw.Trusted<Wave>) {}
lobby.server.wave.listen((_ctx, wave) => remember(wave)); // error: is not assignable to parameter of type 'Wave & TrustedMark'

export class Wrong {
	// A signal's value, claimed as trusted by a method.
	@listen(lobby.server.wave) // error: Type 'Wave & UntrustedMark' is not assignable to type 'Wave & TrustedMark'
	private trusts(_ctx: nw.Ctx, _wave: nw.Trusted<Wave>) {}
}
