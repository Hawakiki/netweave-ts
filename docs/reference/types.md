# The type vocabulary

`schema<T>()` reads a TypeScript type and becomes the schema that type describes. This page lists
every notation it reads, with the call of `types.*` that the build writes in its place. `t` is
`types`, as in `import nw, { types as t } from "@rbxts/netweave"`. The right-hand side is code, not
a type: it builds the schema when the game runs. The Luau that roblox-ts prints has no type
annotations; `t.u8(0, 9)` becomes a call such as `netweaveTypes.u8(0, 9)`.

Every row is a pair the repository's checks compile both ways and compare, so the right-hand side
is what the build writes for the left.

## How to read a notation

A notation is the payload type. `{ slot: 3 }` is an `{ slot: nw.u8<0, 9> }`, and the slot is a
number: any two of these types are assignable to each other and to the plain type under them, so a
value needs no cast on its way in or out. What the notation adds is how the value is carried. A
range such as `<0, 9>` is not checked by TypeScript. `send` checks it before anything is written,
and the receiver checks it when it decodes.

## Numbers

<!-- docs:vocabulary -->
| A type | What the build writes |
|---|---|
| `nw.u8` | `t.u8` |
| `nw.u16` | `t.u16` |
| `nw.u32` | `t.u32` |
| `nw.u53` | `t.u53` |
| `nw.i8` | `t.i8` |
| `nw.i16` | `t.i16` |
| `nw.i32` | `t.i32` |
| `nw.i53` | `t.i53` |
| `nw.f32` | `t.f32` |
| `nw.f64` | `t.f64` |
| `nw.u8<0, 9>` | `t.u8(0, 9)` |
| `nw.i16<-300, 300>` | `t.i16(-300, 300)` |
| `nw.f32<-1000, 1000.5>` | `t.f32(-1000, 1000.5)` |
| `nw.u53<0, 9007199254740992>` | `t.u53(0, 9007199254740992)` |
| `nw.Quantized<0, 1, 0.25>` | `t.quantized(0, 1, 0.25)` |
| `nw.Quantized<-1, 1, 0.007874015748031496>` | `t.quantized(-1, 1, 0.007874015748031496)` |

A plain `number` has no schema: it does not say how wide it is. Every width takes a range, and a
range needs both bounds. The bounds and the step are number literals. A step that is a quotient is
written as the number it comes to: `2 / 254` is `0.007874015748031496`.

## Booleans, strings and buffers

<!-- docs:vocabulary -->
| A type | What the build writes |
|---|---|
| `boolean` | `t.boolean` |
| `string` | `t.string` |
| `nw.Str<1, 16>` | `t.string(1, 16)` |
| `nw.Str<1, 24, { utf8: true }>` | `t.string(1, 24, { utf8: true })` |
| `nw.Str<1, 8, { charset: "%w_" }>` | `t.string(1, 8, { charset: "%w_" })` |
| `nw.Str<1, 8, { pattern: "%a%d"; utf8: true }>` | `t.string(1, 8, { pattern: "%a%d", utf8: true })` |
| `buffer` | `t.buffer` |
| `nw.Buf<0, 16>` | `t.buffer(0, 16)` |

The lengths are in bytes. `charset` and `pattern` cannot both be given.

## Vectors, colours and frames

<!-- docs:vocabulary -->
| A type | What the build writes |
|---|---|
| `Vector2` | `t.vector2` |
| `Vector3` | `t.vector3` |
| `CFrame` | `t.cframe` |
| `Color3` | `t.color3` |
| `nw.Vector2<nw.i16<-1024, 1024>>` | `t.vector2(t.i16(-1024, 1024))` |
| `nw.Vector3<nw.f32>` | `t.vector3(t.f32)` |
| `nw.CFrame<nw.i16<-2048, 2048>>` | `t.cframe(t.i16(-2048, 2048))` |
| `nw.UnitVector3` | `t.unitVector3` |
| `nw.UnitVector3<nw.Quantized<-1, 1, 0.007874015748031496>>` | `t.unitVector3(t.quantized(-1, 1, 0.007874015748031496))` |

The type argument is what each component is carried at, and is one of the numbers above.

## Instances

<!-- docs:vocabulary -->
| A type | What the build writes |
|---|---|
| `Instance` | `t.instance` |
| `Part` | `t.instance("Part")` |
| `BasePart` | `t.instance("BasePart")` |
| `Sound` | `t.instance("Sound")` |
| `Player` | `t.player` |

A class is written as the class. `t.instance` also takes an option that is a value,
`t.instance("Part", { descendantOf: Workspace })`, and a type cannot hold a value. A field that
needs it is written with `t.*`, in a `t.struct` whose other fields may each be a `schema<...>()`.

## Literals and enums

<!-- docs:vocabulary -->
| A type | What the build writes |
|---|---|
| `"v1"` | `t.literal("v1")` |
| `42` | `t.literal(42)` |
| `-0.5` | `t.literal(-0.5)` |
| `true` | `t.literal(true)` |
| `false` | `t.literal(false)` |
| `"secondary" \| "primary"` | `t.enum({ primary: true, secondary: true })` |
| `nw.Enum<"only">` | `t.enum({ only: true })` |
| `nw.Enum<"b" \| "a">` | `t.enum({ a: true, b: true })` |

A union of two or more string literals is an enum already. `nw.Enum` is for an enum of one name,
which would otherwise read as a literal. The names are written in alphabetical order, whatever
order the type has them in.

## Optional values and defaults

<!-- docs:vocabulary -->
| A type | What the build writes |
|---|---|
| `nw.u8 \| undefined` | `t.optional(t.u8)` |
| `{ a?: nw.u8; b: Player \| undefined }` | `t.struct({ a: t.optional(t.u8), b: t.optional(t.player) })` |
| `nw.Default<nw.u8, 5>` | `t.optional(t.u8, 5)` |
| `nw.Default<nw.Str<0, 8>, "none">` | `t.optional(t.string(0, 8), "none")` |
| `nw.Default<"a" \| "b", "b">` | `t.optional(t.enum({ a: true, b: true }), "b")` |
| `nw.Default<boolean, true>` | `t.optional(t.boolean, true)` |

A field with a default takes no `?`: the payload always has it, and the default is what it reads
as when it was not sent. A default goes on a number, a string, a boolean or an enum.

## Lists, maps and sets

<!-- docs:vocabulary -->
| A type | What the build writes |
|---|---|
| `nw.u16[]` | `t.array(t.u16)` |
| `ReadonlyArray<string>` | `t.array(t.string)` |
| `nw.List<nw.u8, 3>` | `t.array(t.u8, 3)` |
| `nw.List<nw.u8 \| undefined, 3>` | `t.array(t.optional(t.u8), 3)` |
| `nw.List<nw.Str<0, 8>, 0, 4>` | `t.array(t.string(0, 8), 0, 4)` |
| `Map<nw.Str<1, 8>, nw.u16>` | `t.map(t.string(1, 8), t.u16)` |
| `ReadonlyMap<Part, boolean>` | `t.map(t.instance("Part"), t.boolean)` |
| `Set<nw.u16>` | `t.set(t.u16)` |
| `ReadonlySet<"a" \| "b">` | `t.set(t.enum({ a: true, b: true }))` |

`nw.List<T, 3>` is exactly three elements, and the only list whose elements may be optional. A key
of a map and an element of a set is a number, a string, a boolean, an enum or an instance. One
literal, `"drill"` for one, is no key: `Map<"drill", nw.u8>` is refused, and
`Map<nw.Enum<"drill">, nw.u8>` is a map keyed by an enum of one name.

A map or a set written as a type says no count. Written with `types.*` it takes one, as
`t.array` takes a length: `t.map(t.u16, t.u8, 3)` is exactly three entries and
`t.set(t.u16, 0, 32)` is up to 32. A least count past the values of the key is an error of the
build: [A map or a set declared with more entries than its key has
values](build-diagnostics.md#map-count).

A list with no exact length whose element costs nothing on the wire, `"drill"[]` for one, is an
error of the build, and so is a map whose key and value together cost nothing: [A list or a map
whose entries cost nothing](build-diagnostics.md#costless-element).

## Structs and unions

An interface, an object type, an intersection of them and an instance of a generic one are each a
`t.struct`, its fields in the order they are declared; the second row of the optional values above
is one. A union of `{ tag, value }` objects is a `t.union`:

<!-- docs:vocabulary -->
| A type | What the build writes |
|---|---|
| `{ tag: "idle"; value: true } \| { tag: "heal"; value: nw.u8<1, 100> }` | `t.union({ heal: t.u8(1, 100), idle: t.literal(true) })` |
| `nw.Union<{ move: Vector3; say: { words: nw.Str<1, 32>; loud: boolean } }>` | `t.union({ move: t.vector3, say: t.struct({ words: t.string(1, 32), loud: t.boolean }) })` |
| `nw.Union<{ only: nw.u8 }>` | `t.union({ only: t.u8 })` |

`nw.Union` writes the same objects from a table of branches, and is the way to write a union of
one branch. The branches are written in alphabetical order of their tags.

## The other names

<!-- docs:names -->
| Name | What it is |
|---|---|
| `nw.Schemable` | The constraint of `schema<T>()`: `unknown` when `T` has a schema, and otherwise a type no value has, whose text says what is wrong with `T` and where. |
| `schema` | The macro, from `@rbxts/netweave/macros`: `schema<T>()` is a `nw.Type<T>`. |
| `listen` | A decorator, from `@rbxts/netweave/macros`: `@listen(view)` above a method makes it the handler of a `command`, an `intent`, a `signal`, a `state`, an `event` or a `replicate`. |
| `handle` | A decorator, from `@rbxts/netweave/macros`: `@handle(view)` above a method makes it what answers a `query`. |

## What has no schema

A type the vocabulary cannot carry is refused where `schema<T>()` is written, as a type error that
names the place in `T` and the reason: `schema<T>: slot is a number without a width; ...`. That
type error is the one you will normally see. The transformer walks the type again when it builds,
and its own reasons, mostly in the same words, are listed in
[Build errors and warnings](build-diagnostics.md). A type may nest eight levels deep, and cannot be
recursive.
