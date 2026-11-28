# Known limitations

## Of the roblox-ts packages

### Versions are exact

The transformer runs on TypeScript 5.5.3 and roblox-ts 3.0.0 and stops the
build on any other ([Settings and versions](configuration.md)).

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

The warnings for unused channels, the error
for two handlers on one channel and the warning for a class nothing constructs apply to a
namespace held in a `const` with its table of channels written out, used as
`combat.server.equip.listen(...)`. A namespace or a channel that is passed to a function, stored
or re-exported counts as used. The size check of unreliable channels applies to a schema and an
`unreliable` the build can read where they are written. A declaration or a configuration made
inside the Luau of another package is not seen at all.

### A schema nests eight levels deep

A type nested deeper is refused as if it were recursive,
also when it is not.

### A value cannot be written in a type

`t.instance("Part", { descendantOf: Workspace })` has no
type notation. The field is written with `types.*`.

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
- `t.unitVector3(t.u8)`: a whole-number component for a direction. It raises when the channel is
  declared.
- `rate: 0`, a negative rate or `math.huge`. It raises when the channel is declared.
- A replicated value handed to a function whose parameter has writable fields: the value is frozen,
  and the write raises.

## Open issues of netweave

netweave for roblox-ts runs the Luau of netweave itself, at commit `d9f6185` with one patch. These
are open in netweave's repository, and a roblox-ts game meets them as a Luau game does.

| Issue | What happens |
|---|---|
| [netweave#5](https://github.com/Hawakiki/netweave/issues/5) | An instance that does not exist on the receiving side arrives as a hole, and the rest of the same batch is then dropped with `instance count runs past the sidecar`. An honest client can cause it, by sending or being sent an instance the other side does not have. Seen in Studio as well as in the checks. |
| [netweave#6](https://github.com/Hawakiki/netweave/issues/6) | A query that no handler answers is not reported on the server at any stage, though the documentation of `Observer` says the server has reported it. |
| [netweave#7](https://github.com/Hawakiki/netweave/issues/7) | `Rejection.bytes` and `Tally.bytes` are documented as the size of the payload, and count from the channel id. |
| [netweave#2](https://github.com/Hawakiki/netweave/issues/2) | `limits.unreliableBytes` is documented as the largest unreliable payload, and is held against the whole packet: the payload with its version byte, channel id and length in front. |
| [netweave#3](https://github.com/Hawakiki/netweave/issues/3) | `t.map` and `t.set` cannot declare how many entries they hold, so the ceiling of a channel that carries one is always worked out for 65535 entries. |
| [netweave#4](https://github.com/Hawakiki/netweave/issues/4) | A channel with a length prefix can carry at most 16383 bytes in one value. A larger value of a type that declares more, such as an unbounded `t.string`, raises when it is sent. This one was read from the code and not measured. |
| [netweave#11](https://github.com/Hawakiki/netweave/issues/11) | When two builds declare different namespaces, the client is refused at `protocol` as it should be, and the reason can name the wrong namespace. It happens when one namespace's name is another's followed by a character that sorts before `.`, such as `-` in `a` and `a-b`. |
| [netweave#9](https://github.com/Hawakiki/netweave/issues/9) | A proposal to widen netweave's faster encoding path to structs that mix flags with numbers. Generating encoders at build time was measured for these packages and put on hold until that issue is decided. |

These are open in netweave and do not reach a roblox-ts game the same way:

| Issue | In these packages |
|---|---|
| [netweave#10](https://github.com/Hawakiki/netweave/issues/10) | A client that called `nw.protocol()` or `nw.signature()` before its first packet never said hello, so a server on another build decoded its payloads as the wrong channels. `@rbxts/netweave` carries the fix as its one patch (`0001-hello-after-early-seal`). |
| [netweave#8](https://github.com/Hawakiki/netweave/issues/8) | netweave's own types let the result of `nw.all` be configured, and calling it always raises. In `@rbxts/netweave` the result cannot be called. |
| [netweave#12](https://github.com/Hawakiki/netweave/issues/12) | netweave's Luau types say a replicated client listener always receives a value, and it receives `nil` when a key goes away. In `@rbxts/netweave` the value is typed with `undefined`, as [Step 6 of the tutorial](../tutorial/step6-replicate.md) shows. |
| [netweave#13](https://github.com/Hawakiki/netweave/issues/13) | Five places in netweave's own documentation say what its code does not do, two of them in its Step 5: that `authorize` refusals are printed by default, and that an observer replaces the console output. These pages say what the code does: [Step 5 of the tutorial](../tutorial/step5-refusals.md) turns `authorize` on, and an observer is in addition to the console. |
