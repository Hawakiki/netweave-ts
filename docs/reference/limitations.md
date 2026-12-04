# Known limitations

## Of the roblox-ts packages

### Versions are exact

The transformer runs on TypeScript 5.5.3 and roblox-ts 3.0.0 and stops the
build on any other ([Settings and versions](configuration.md)). It also stops the build when the
`@rbxts/netweave` the program imports is not of the transformer's minor version.

### No incremental builds

`"incremental": true` is a build error once the project has
declarations for a script to load. In watch mode a script that was not compiled again after the
list of declaring modules changed is warned of, and has to be saved again.

### The editor does not show the transformer's diagnostics

They appear when the project is built.
Whatever could be written as a type error is one, and the editor shows those.

### Decorators are the ones TypeScript calls experimental

`@listen` and `@handle` need
`"experimentalDecorators": true`. Standard decorators cannot be used with roblox-ts 3.0.0.

### A class with handlers is constructed once

A channel has one handler and nothing detaches it,
so a second instance of a class with a non-`static` `@listen` or `@handle` method raises. Such a
class cannot be extended, and its constructor cannot `return` early.

### No handler is async

A function given to `listen`, a policy's check and a method under a
decorator may not return a Promise, and that is a type error. What answers a `query` may yield; it
may not be `async` either.

### What the build cannot follow, it does not report

Three checks read how a namespace is used: the warnings for unused channels, the error for two
handlers on one channel, and the warning for a class nothing constructs. They apply to a namespace
that is held in a `const` and has its table of channels written out in the call:

<!-- docs:shape the form of a namespace the checks follow, not code to copy -->
```text
export const combat = nw.namespace("combat", { equip: nw.command({ ... }) });
combat.server.equip.listen(...);
```

A namespace or a channel that is passed to a function, stored or re-exported counts as used.

The size check of unreliable channels applies to a schema and an `unreliable` the build can read
where they are written. A declaration or a configuration made
inside the Luau of another package is not seen at all.

### A schema nests eight levels deep

A type nested deeper is refused as if it were recursive,
also when it is not.

### A value cannot be written in a type

`t.instance("Part", { descendantOf: Workspace })` has no
type notation. The field is written with `types.*`.

### A map written as a type has no count

`t.map(k, v, 0, 32)` and `t.set(x, 0, 32)` say how many entries a table holds. `Map<K, V>` and
`Set<T>` in `schema<T>()` have no notation for it, so such a map is measured for one entry for each
value its key can take, up to 65535. The field is written with `types.*` to give it a count.

### Other transformers

Building together with another transformer or another library's
decorators, such as Flamework's, has not been tried.

### What compiles and is refused when it runs

TypeScript accepts these, and netweave raises:

- A value outside a declared range: `send` raises, as Step 4 of the tutorial shows.
- `t.array(t.optional(t.u8, 5))`: an optional with a default as a list element, a map key, a set
  element, the inside of another optional, a vector component or what a query returns. It raises
  when the channel is declared.
- `t.map(t.literal("a"), ...)`: a literal as a map key or a set element. It raises when the channel
  is declared.
- `t.map(t.boolean, t.u8, 3)`: a map or a set declared with more entries than its key has values. It
  raises when the channel is declared.
- `t.unitVector3(t.u8)`: a whole-number component for a direction. It raises when the channel is
  declared.
- `rate: 0`, a negative rate or `math.huge`. It raises when the channel is declared.
- A replicated value handed to a function whose parameter has writable fields: the value is frozen,
  and the write raises.

## Of netweave itself

netweave for roblox-ts runs the Luau of netweave itself: netweave 1.0.0-beta.1, commit `d478226`,
with nothing changed. A roblox-ts game meets what that version does as a Luau game does. It closed
the issues this page listed before, netweave#2 to netweave#15.

### An instance the receiver cannot see

An Instance the receiving side cannot see, such as a Part in `ServerStorage` or a Part streamed out
for that client, arrives as a hole. The packet that names it is refused at `parse`, with a reason
that starts with `missing instance`, also when the field is optional. The other packets of the same
batch arrive. On a replicated channel the client keeps what it last had for that key, as [Step 6 of
the tutorial](../tutorial/step6-replicate.md) says. An honest client can cause it, by sending or
being sent an instance the other side does not have.
