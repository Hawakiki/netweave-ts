# Step 8: Types, bytes, and what the decoder refuses

**What you have at the end:** a chat channel that is allowed to be unreliable, because its type
says how large it can be.

## A type with no bound

<!-- docs:file src/shared/chat.ts -->
```ts
import nw from "@rbxts/netweave";
import { schema } from "@rbxts/netweave/macros";

// A line of chat, of any length.
export type Line = string;

export const chat = nw.namespace("chat", {
	say: nw.signal({ data: schema<Line>(), rate: 2 }),
	shout: nw.event({ data: schema<Line>(), audience: nw.audience.everyone, unreliable: true }),
});
```

<!-- docs:run fails -->
```sh
npx rbxtsc
```

The build stops:

<!-- docs:prints -->
```text
src/shared/chat.ts:9:2 - error TS netweave: chat.shout is unreliable and a value of it can be 65542 bytes on the wire, over the 908 an unreliable packet may be. netweave does not send a packet over the limit
  data    string, no upper bound   up to 65537
  frame                            5
  data fits up to nw.Str<0, 902>, which makes the packet 908 bytes; or leave unreliable out
  see https://github.com/Hawakiki/netweave-ts/blob/v0.1.2/docs/reference/build-diagnostics.md#unreliable-size

9  shout: nw.event({ data: schema<Line>(), audience: nw.audience.everyone, unreliable: true }),
   ~~~~~

src/shared/chat.ts:8:2 - warning TS netweave: chat.say is declared and nothing uses it
  "unused" is "warn" by default; "off" turns these off, "error" stops the build on them
  see https://github.com/Hawakiki/netweave-ts/blob/v0.1.2/docs/reference/build-diagnostics.md#unused-channel

8  say: nw.signal({ data: schema<Line>(), rate: 2 }),
   ~~~

src/shared/chat.ts:9:2 - warning TS netweave: chat.shout is declared and nothing uses it
  see https://github.com/Hawakiki/netweave-ts/blob/v0.1.2/docs/reference/build-diagnostics.md#unused-channel

9  shout: nw.event({ data: schema<Line>(), audience: nw.audience.everyone, unreliable: true }),
   ~~~~~
```

An unreliable packet has a size limit, and a `string` with no bound can be far over it. The lines
under the error say what takes the bytes, and the last of them gives the longest bound that fits.
`say` has the same type and is not an error: it is not unreliable.

## The same type, bounded

<!-- docs:file src/shared/chat.ts -->
```ts
import nw from "@rbxts/netweave";
import { schema } from "@rbxts/netweave/macros";

// At most 200 bytes. The bound is what lets `shout` be unreliable: an unreliable packet has a size limit.
export type Line = nw.Str<1, 200>;

export const chat = nw.namespace("chat", {
	say: nw.signal({ data: schema<Line>(), rate: 2 }),
	shout: nw.event({ data: schema<Line>(), audience: nw.audience.everyone, unreliable: true }),
});
```

<!-- docs:run -->
```sh
npx rbxtsc
```

<!-- docs:prints -->
```text
src/shared/chat.ts:8:2 - warning TS netweave: chat.say is declared and nothing uses it
  "unused" is "warn" by default; "off" turns these off, "error" stops the build on them
  see https://github.com/Hawakiki/netweave-ts/blob/v0.1.2/docs/reference/build-diagnostics.md#unused-channel

8  say: nw.signal({ data: schema<Line>(), rate: 2 }),
   ~~~

src/shared/chat.ts:9:2 - warning TS netweave: chat.shout is declared and nothing uses it
  see https://github.com/Hawakiki/netweave-ts/blob/v0.1.2/docs/reference/build-diagnostics.md#unused-channel

9  shout: nw.event({ data: schema<Line>(), audience: nw.audience.everyone, unreliable: true }),
   ~~~~~
```

The build succeeds. The two warnings go away in Step 9, which uses the channels.

## Details

The rest of this page is for looking things up. Step 9 does not depend on it.

### What the channels of this tutorial cost

The bytes of one value, as the build works them out. A channel's id and, where the size varies, a
length go in front.

<!-- docs:sizes -->
| Channel | What it carries | Bytes |
|---|---|---|
| `combat.equip` | `{ slot: nw.u8<0, 9> }` | 1 |
| `combat.loadout` | `{ primary: nw.u16 }` | 2 |
| `vault.inventory subject` | `nw.u16` | 2 |
| `vault.inventory` | `{ hp: nw.u8; gold: nw.u16 }` | 3 |
| `lobby.aim` | `{ yaw: nw.f32<-180, 180> }` | 4 |
| `lobby.wave` | an enum of two names | 1 |
| `lobby.price` | a string of 1 to 24 bytes and a `nw.u8` | up to 26 |
| `lobby.price returns` | `{ total: nw.u32 }` | 4 |
| `lobby.mood` | a `Player` and an enum of two names | 1 |
| `chat.say` | a string of 1 to 200 bytes | up to 201 |
| `chat.shout` | a string of 1 to 200 bytes | up to 201 |

### What a type costs

- A whole number costs its width: `nw.u8` one byte, `nw.u16` two, `nw.u32` four. `nw.u53` and
  `nw.i53` are eight bytes bare, and fewer with a range that fits fewer.
- `nw.f32` is four bytes and `nw.f64` eight. A range on a float is checked and does not make it
  smaller.
- `nw.Quantized<Min, Max, Step>` is a fraction carried as a count of steps, in the narrowest whole
  number that holds the count. The value comes back rounded to the nearest step.
- A `boolean` is one bit, and the bits of a struct share bytes. An optional value costs one bit, and
  its own bytes when it is there. A value with a default is not sent when it is the default.
- A literal costs nothing: both sides already know it.
- A string and a buffer cost their bytes and a length in front. The bounds are in bytes.
- A list costs its elements and a length in front. A list of an exact length has no length in front.
- `Vector3` is three `nw.f32`, and unbounded: any three numbers pass. `nw.Vector3<C>` carries each
  axis as `C`, and a value outside `C` is refused. `CFrame` is twenty-four bytes bare, and `Color3`
  three.
- `nw.UnitVector3` is a direction: a vector whose length is not 1 is refused.
- An instance is not in the bytes. It travels beside them, and the mood above costs one byte for
  that reason.
- The fields of a struct are written in the order of their names, so the order they are declared in
  does not matter.

A few of these together:

<!-- docs:excerpt tests/docs/types/step8_ok.ts -->
```ts
export interface Shot {
	// Where the map is: each axis is a whole number from -2048 to 2048, in two bytes.
	origin: nw.Vector3<nw.i16<-2048, 2048>>;
	// A direction: a length that is not 1 is refused. Each axis is one byte here.
	aim: nw.UnitVector3<nw.Quantized<-1, 1, 0.007874015748031496>>;
	// Absent reads as 1, and 1 is not sent.
	burst: nw.Default<nw.u8<1, 8>, 1>;
	// Word characters only, 1 to 20 bytes.
	tag: nw.Str<1, 20, { charset: "%w_" }>;
}
```

And a value that is one of several shapes:

<!-- docs:excerpt tests/docs/types/step8_ok.ts -->
```ts
// One of several shapes. Comparing `tag` tells TypeScript which `value` it is.
export type Action = { tag: "move"; value: { x: nw.u8; y: nw.u8 } } | { tag: "wait"; value: nw.u8 };

export const Action = schema<Action>();

export function cost(action: Action): number {
	if (action.tag === "move") return action.value.x + action.value.y;
	return action.value;
}
```

[The type vocabulary](../reference/types.md) has every notation.

### The limit of an unreliable packet

908 bytes, or less where `nw.configure` lowers `limits.unreliableBytes`. It is held against the
whole packet: the value, a version byte, the channel id, and the length and instance count where the
value has them (netweave issue #2 is that
the documentation of netweave says "payload"). The build reports a channel that can be over, as
above, when it can read the channel's type where it is declared. netweave also checks every
unreliable packet as it is sent, and does not send one over the limit.

A `Map` or a `Set` cannot say how many entries it holds, so its size is worked out for the most it
could hold (netweave issue #3). The build counts the values its key can take instead, so a
`Map<"a" | "b", nw.u8>` fits in an unreliable channel and a `Map<nw.u16, nw.u8>` does not.

A value sent with a length in front can be at most 16383 bytes. A larger one raises when it is
sent, on a reliable channel too (netweave issue #4, read from the code and not measured).

### What is refused, and where

- A value outside the bounds of its type: `send` raises, on the sender, before anything is written.
  Step 4 showed it.
- The same value from a client that sends it anyway: the server refuses the packet at stage
  `parse`, and no handler sees it.
- A type with no schema: `schema<T>()` is a type error where it is written.

### What does not compile

<!-- docs:excerpt tests/docs/types/step8_reject.ts -->
```ts
export const half = schema<nw.u8<0>>(); // error: has a minimum and no maximum; give both bounds
export const holes = schema<(nw.u8 | undefined)[]>(); // error: holds optionals and has no exact length; write nw.List<T | undefined, 4>
export const pair = schema<[nw.u8, nw.u8]>(); // error: is a tuple, which has no schema; write nw.List<T, 3> for a fixed length
export const keyed = schema<Map<Vector3, nw.u8>>(); // error: key is not a number, a string, a boolean, an enum or an instance
export const mixed = schema<nw.u8 | string>(); // error: is a union netweave has no schema for
export const udim = schema<UDim2>(); // error: is a Roblox type that netweave has no schema for
export const twice = schema<{ a?: nw.Default<nw.u8, 5> }>(); // error: a has a default, so it is never absent; drop the ? or the | undefined
```

**Next:** [Step 9: Naming the types in your own code](step9-naming-the-types.md)
