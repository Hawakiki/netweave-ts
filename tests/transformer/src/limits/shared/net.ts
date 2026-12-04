import nw, { types as t } from "@rbxts/netweave";
import { schema } from "@rbxts/netweave/macros";

/*
	Unreliable channels that can be larger than an unreliable packet may be (N2), each refused once at
	its key, between ones that cannot and say nothing. What is on the wire is the version byte, the id
	of the channel, a length where the size varies, and the payload.

	The `// |` lines above a channel are the lines the build prints under its error, before the link:
	what each part of the payload takes, and what to change (PLAN-M4 N1). tools/check-transformer.mjs
	`limits` holds them to what is printed, declares each channel again with the bound its last line
	names, and with one more.
*/

/* What the build cannot read is left to the runtime, which checks every send. */
const lossy = (): boolean => true;
const built = (): nw.Type<number[]> => t.array(t.u8);

export const limits = nw.namespace("limits", {
	// A client sends an intent or a signal, and here its limit is 908: 1 + 1 + 2 + (2 + 902) is 908.
	fits: nw.intent({ data: t.buffer(0, 902), rate: 1, unreliable: true }),
	// | data    t.buffer(0, 903)   up to 905
	// | frame                      4
	// | 1 byte over the limit; carry less, or leave unreliable out
	over: nw.intent({ data: t.buffer(0, 903), rate: 1, unreliable: true }), // expect: netweave limits.over is unreliable and a value of it can be 909 bytes on the wire, over the 908 an unreliable packet may be. netweave does not send a packet over the limit

	// The server sends a state or an event, and settings.ts lowers its limit to 50: 1 + 1 + 1 + (1 + 46).
	snug: nw.state({ data: schema<nw.Str<0, 46>>(), audience: nw.audience.everyone, unreliable: true }),
	// | data    nw.Str<0, 47>   up to 48
	// | frame                   3
	// | 1 byte over the limit; carry less, or leave unreliable out
	wide: nw.state({ data: schema<nw.Str<0, 47>>(), audience: nw.audience.everyone, unreliable: true }), // expect: netweave limits.wide is unreliable and a value of it can be 51 bytes on the wire, over the 50 an unreliable packet may be, which tests/transformer/src/limits/server/settings.ts sets as limits.unreliableBytes. netweave does not send a packet over the limit
	fixed: nw.event({ data: t.struct({ at: t.cframe, on: t.boolean }), audience: nw.audience.everyone, unreliable: true }),
	// | data[]   t.array(x, 5)   60
	// | frame                    2
	// | 12 bytes over the limit; carry less, or leave unreliable out
	long: nw.event({ data: t.array(t.vector3, 5), audience: nw.audience.everyone, unreliable: true }), // expect: netweave limits.long is unreliable and a value of it can be 62 bytes
	// One part with no upper bound, on the side whose limit a module set: 1 + 1 + 1 + (1 + 45) + 1 is 50.
	// | text    string, no upper bound   up to 65537
	// | kind    nw.u8                    1
	// | frame                            5
	// | text fits up to nw.Str<0, 45>, which makes the packet 50 bytes; or leave unreliable out
	loud: nw.event({ data: schema<{ text: string; kind: nw.u8 }>(), audience: nw.audience.everyone, unreliable: true }), // expect: netweave limits.loud is unreliable and a value of it can be 65543 bytes on the wire, over the 50 an unreliable packet may be, which tests/transformer/src/limits/server/settings.ts sets as limits.unreliableBytes. netweave does not send a packet over the limit

	// Nothing says how long, and one part is all that has no bound: the last line names the longest it can be.
	// | data[]   t.array, no upper bound   up to 65537
	// | frame                              5
	// | data[] fits up to t.array(x, 0, 902), which makes the packet 908 bytes; or leave unreliable out
	open: nw.signal({ data: t.array(t.u8), rate: 1, unreliable: true }), // expect: netweave limits.open is unreliable and a value of it can be 65542 bytes
	// | note    string, no upper bound   up to 65537
	// | frame                            5
	// | note fits up to nw.Str<0, 902>, which makes the packet 908 bytes; or leave unreliable out
	text: nw.signal({ data: schema<{ note: string }>(), rate: 1, unreliable: true }), // expect: netweave limits.text is unreliable
	// | text     t.string, no upper bound   up to 65537
	// | target   t.u16                      2
	// | frame                               5
	// | text fits up to t.string(0, 900), which makes the packet 908 bytes; or leave unreliable out
	said: nw.signal({ data: t.struct({ text: t.string, target: t.u16 }), rate: 1, unreliable: true }), // expect: netweave limits.said is unreliable and a value of it can be 65544 bytes
	// | blob    t.buffer, no upper bound   up to 65537
	// | on      t.boolean                  1 bit
	// | flags   1 bit                      1
	// | frame                              5
	// | blob fits up to t.buffer(0, 901), which makes the packet 908 bytes; or leave unreliable out
	raw: nw.signal({ data: t.struct({ blob: t.buffer, on: t.boolean }), rate: 1, unreliable: true }), // expect: netweave limits.raw is unreliable and a value of it can be 65543 bytes
	// | data    buffer, no upper bound   up to 65537
	// | frame                            5
	// | data fits up to nw.Buf<0, 902>, which makes the packet 908 bytes; or leave unreliable out
	bytes: nw.signal({ data: schema<buffer>(), rate: 1, unreliable: true }), // expect: netweave limits.bytes is unreliable and a value of it can be 65542 bytes
	// | ids[]   array, no upper bound   up to 131072
	// | seq     nw.u32                  4
	// | frame                           5
	// | ids[] fits up to nw.List<T, 0, 449>, which makes the packet 908 bytes; or leave unreliable out
	list: nw.signal({ data: schema<{ ids: nw.u16[]; seq: nw.u32 }>(), rate: 1, unreliable: true }), // expect: netweave limits.list is unreliable and a value of it can be 131081 bytes

	// A path through a struct, and through an array into what it holds.
	// | inventory.items[]   array, no upper bound   up to 65537
	// | inventory.gold      nw.u32                  4
	// | open                boolean                 1 bit
	// | flags               1 bit                   1
	// | frame                                       5
	// | inventory.items[] fits up to nw.List<T, 0, 897>, which makes the packet 908 bytes; or leave unreliable out
	bag: nw.signal({ data: schema<{ inventory: { items: nw.u8[]; gold: nw.u32 }; open: boolean }>(), rate: 1, unreliable: true }), // expect: netweave limits.bag is unreliable and a value of it can be 65547 bytes
	// | data[]   nw.List<T, 0, 8>   up to 524305
	// | frame                       5
	// | data[].name fits up to nw.Str<0, 110>, which makes the packet 901 bytes; or leave unreliable out
	crew: nw.signal({ data: schema<nw.List<{ name: string; rank: nw.u8 }, 0, 8>>(), rate: 1, unreliable: true }), // expect: netweave limits.crew is unreliable and a value of it can be 524310 bytes
	// | names[]   nw.List<T, 0, 8>   up to 524297
	// | frame                        5
	// | each of names[] fits up to nw.Str<0, 111>, which makes the packet 901 bytes; or leave unreliable out
	roll: nw.signal({ data: schema<{ names: nw.List<string, 0, 8> }>(), rate: 1, unreliable: true }), // expect: netweave limits.roll is unreliable and a value of it can be 524302 bytes

	// Two parts with no upper bound: how to share what is left is not for the build to say.
	// | text     string, no upper bound   up to 65537
	// | note     string, no upper bound   up to 65537
	// | target   nw.u16                   2
	// | frame                             5
	// | text and note have no upper bound, and 904 of the 908 bytes are left for them, each with its length in front; or leave unreliable out
	pair: nw.signal({ data: schema<{ text: string; note: string; target: nw.u16 }>(), rate: 1, unreliable: true }), // expect: netweave limits.pair is unreliable and a value of it can be 131081 bytes
	// The rest alone is over the limit, whatever the bound.
	// | text    t.string, no upper bound   up to 65537
	// | blob    t.buffer(950, 950)         950
	// | frame                              5
	// | everything but text takes 952 bytes, over the 908; carry less, or leave unreliable out
	heavy: nw.signal({ data: t.struct({ blob: t.buffer(950, 950), text: t.string }), rate: 1, unreliable: true }), // expect: netweave limits.heavy is unreliable and a value of it can be 66492 bytes

	// More than five parts: the five that take the most, and the rest in one line.
	// | text    t.string, no upper bound   up to 65537
	// | at      t.cframe                   24
	// | aim     t.vector3                  12
	// | when    t.f64                      8
	// | seq     t.u32                      4
	// | and 3 more, 3 bytes
	// | flags   1 bit                      1
	// | frame                              5
	// | text fits up to t.string(0, 850), which makes the packet 908 bytes; or leave unreliable out
	many: nw.signal({ data: t.struct({ slot: t.u8, hits: t.u16, seq: t.u32, when: t.f64, aim: t.vector3, at: t.cframe, on: t.boolean, text: t.string }), rate: 1, unreliable: true }), // expect: netweave limits.many is unreliable and a value of it can be 65594 bytes

	// A map is as long as its keys are many, whatever it is declared to hold: two here, and three there.
	flags: nw.signal({ data: t.map(t.boolean, t.u8), rate: 1, unreliable: true }),
	kinds: nw.signal({ data: schema<Map<"a" | "b" | "c", nw.u16>>(), rate: 1, unreliable: true }),
	// A map and a set written with types.* say how many entries they hold, as a list does.
	// | data{}   t.map, no upper bound   up to 655352
	// | frame                            5
	// | data{} fits up to t.map(k, v, 0, 90), which makes the packet 905 bytes; or leave unreliable out
	tags: nw.signal({ data: t.map(t.string(1, 8), t.u8), rate: 1, unreliable: true }), // expect: netweave limits.tags is unreliable
	// | data{}   t.set, no upper bound   up to 262142
	// | frame                            5
	// | data{} fits up to t.set(x, 0, 225), which makes the packet 905 bytes; or leave unreliable out
	ids: nw.signal({ data: t.set(t.u32), rate: 1, unreliable: true }), // expect: netweave limits.ids is unreliable
	fewTags: nw.signal({ data: t.map(t.string(1, 8), t.u8, 0, 90), rate: 1, unreliable: true }),
	// | data{}   t.map(k, v, 0, 200)   up to 2001
	// | frame                          4
	// | 1097 bytes over the limit; carry less, or leave unreliable out
	manyTags: nw.signal({ data: t.map(t.string(1, 8), t.u8, 0, 200), rate: 1, unreliable: true }), // expect: netweave limits.manyTags is unreliable
	// A map written as a type has no count to declare.
	// | seen{}   Map, no upper bound   up to 262142
	// | id       nw.u16                2
	// | frame                          5
	// | seen{} cannot be given a length: a map written as a type has as many entries as its key has values; give the key fewer values, or leave unreliable out
	seen: nw.signal({ data: schema<{ id: nw.u16; seen: Map<nw.u16, nw.u16> }>(), rate: 1, unreliable: true }), // expect: netweave limits.seen is unreliable

	// Not unreliable, or not for the build to say.
	reliable: nw.signal({ data: t.array(t.u8), rate: 1 }),
	unsaid: nw.signal({ data: t.array(t.u8), rate: 1, unreliable: lossy() }),
	unread: nw.signal({ data: built(), rate: 1, unreliable: true }),
});
