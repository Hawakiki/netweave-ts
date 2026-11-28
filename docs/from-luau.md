# Coming from Luau

For someone who knows netweave in Luau. `@rbxts/netweave` is the same library: the Luau of netweave
at one commit, with two patches, under TypeScript types. The names are the same, and the same
declarations give the same protocol signature, byte for byte, as they do in Luau. This page lists
how the code is spelt, what the build does, and where the types are stricter.

## The same thing, spelt in roblox-ts

| In Luau | In roblox-ts |
|---|---|
| `local nw = require(ReplicatedStorage.netweave.netweave)` | `import nw from "@rbxts/netweave"` |
| `local t = require(ReplicatedStorage.netweave.types)` | `import nw, { types as t } from "@rbxts/netweave"` |
| `combat.server.equip:listen(function(ctx, chosen) ... end)` | `combat.server.equip.listen((ctx, chosen) => { ... })` |
| `combat.client.equip:send({ slot = 1 })` | `combat.client.equip.send({ slot: 1 })` |
| `t.struct({ slot = t.u8(0, 9) })` | the same with `:`, or `schema<{ slot: nw.u8<0, 9> }>()` |
| `t.enum({ primary = true, secondary = true })` | the same with `:`, or the type `"primary" \| "secondary"` in a `schema<T>()` |
| `type Equip = t.PayloadOf<typeof(Equip)>` | `type Equip = t.PayloadOf<typeof Equip>`, or with `schema<Equip>()` the interface `Equip` itself |
| `local value, reason = nw.validate(Equip, row)` | `const [value, failure] = nw.validate(Equip, row)` |
| `local answer, reason = shop.client.price:invoke(args)` | `const [answer, failure] = shop.client.price.invoke(args)` |
| a policy factory that ends `return check, stage` | `return $tuple(check, stage)` |
| a table keyed by a number or a player | a `Map` |
| a list, counted from 1 | an array, counted from 0 |
| `nil` | `undefined` |
| `--!strict`, and the new type solver turned on | `"strict": true` in `tsconfig.json`; there is no solver to choose |

The methods, the classes, the policies, the audiences and the stores are otherwise as the Luau
documentation describes them.

## What the build does that Luau leaves to you

| In Luau | In roblox-ts |
|---|---|
| Every namespace has to be required on both sides before anything yields, or a script loses the race and its declaration is refused. | The build makes every script that loads netweave import every module that declares, above everything the script wrote. No import is written for it, and no order has to be kept. |
| `nw.configure` has to run before the declarations it is meant for. | A module that configures at its top level is loaded by the build before the modules that declare. |
| A namespace declared under `ServerScriptService` or `ServerStorage` raises when it runs. | A namespace declared where only one side can load it, the client's side included, or in a script, is a build error. |
| A second handler on a channel raises when it runs. | The same; and when one of the two is under `@listen` or `@handle`, the build reports both places. |
| An unreliable packet over the limit is refused when it is sent. | The same; and a channel the build can read, whose largest value would be over the limit, is a build error. |
| A channel that one end never uses shows, if at all, when the game runs. | The build warns of it. |

[Build errors and warnings](reference/build-diagnostics.md) has every message.

## What roblox-ts adds

- `schema<T>()`: a payload written as a TypeScript type. The build turns it into the `types.*`
  call the type describes ([the type vocabulary](reference/types.md)).
- `@listen` and `@handle`: a handler written as a method of a class
  ([Step 4 of the tutorial](tutorial/step4-send-and-listen.md)).

Both are optional. Everything can be written with `types.*` and `listen(...)` as in Luau, and a
project that imports nothing from `@rbxts/netweave/macros` still gets the checks of the table above.

## Where the types are stricter

Each of these compiles, or passes the analyzer, in Luau and is a type error in roblox-ts.

| What | In Luau | In roblox-ts |
|---|---|---|
| A trusted number | `Trusted<number>` is `number`: only tables carry the mark | `nw.Trusted<number>` is not `number`, and neither is `nw.Untrusted<number>` |
| `nw.validate` given an `Untrusted` value | accepted | refused: it would turn "fits the schema" into "was authorized" |
| A policy whose request is not what the channel carries | accepted | refused where the channel is declared |
| A store whose keys and values are not the channel's `subject` and `data` | accepted | refused |
| The value a `replicate` listener receives | typed as always present and writable | `DeepReadonly<T> \| undefined`: it is `undefined` when the subject goes away, and it is frozen |
| A channel's own fields | readable | opaque |
| `t.instance("Sound")` | its payload is `Instance` | its payload is `Sound` |
| The result of `nw.all` | typed as a policy that can be configured, and configuring it always raises | cannot be called |
| A key a class does not have, passed in a variable | accepted | refused: ``nw.command has no `maxbytes`. Did you mean `maxBytes`?`` |
| An `async` handler | does not exist | refused, on `listen`, on a policy's check and on `handle` |

## What is left out

`nw.internal`, `nw.types.isType` and every member of `nw.config` but `snapshot` and `describe` are
not declared; they are the library's own seams. The types `Descriptor` and `Encoding` and the six
`...Payload` types are not declared either: a schema is opaque here, and TypeScript infers a
payload without them.

## Reading the two tutorials side by side

[The tutorial](tutorial/README.md) of these packages has the same nine steps as the Luau tutorial
of netweave, under the same titles, then the same worked example and the same list of mistakes.
Three things in the Luau one do not apply here: installing by copying `src`, turning the type
solver on, and requiring the declarations before anything yields.

Two things the Luau pages say were measured differently in this repository, and the pages here
follow the measurement:

- A policy's refusal is not printed on the console by default. The rule `authorize` is `"off"`
  until `nw.configure` sets it ([Step 5](tutorial/step5-refusals.md)).
- An observer attached with `nw.observe` does not replace the console's output. Both print.
