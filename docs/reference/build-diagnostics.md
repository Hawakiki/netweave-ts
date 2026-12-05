# Build errors and warnings

Everything `rbxts-transformer-netweave` can say during a build, with what causes it and what to do.
Each diagnostic ends with a link to its section of this page.

A diagnostic of the transformer is printed by `rbxtsc` the way its own are, under the code
`TS netweave`:

<!-- docs:shape the form of what rbxtsc prints, with made-up places -->
```text
src/shared/net.ts:17:2 - warning TS netweave: combat.equip is declared and nothing uses it
  "unused" is "warn" by default; "off" turns these off, "error" stops the build on them
  see https://github.com/Hawakiki/netweave-ts/blob/v0.1.2/docs/reference/build-diagnostics.md#unused-channel

17  equip: nw.command({
    ~~~~~

src/server/combat.ts:9:3 - error TS netweave: combat.fire is given a handler here and at src/server/audit.ts:6. A channel has one, ...
  see https://github.com/Hawakiki/netweave-ts/blob/v0.1.2/docs/reference/build-diagnostics.md#one-handler

9  @listen(combat.server.fire)
    ~~~~~~~~~~~~~~~~~~~~~~~~~~

  src/server/audit.ts:6:1
    6 combat.server.fire.listen(ctx => record(ctx));
      ~~~~~~~~~~~~~~~~~~~~~~~~~
    the other handler of combat.fire

error TS netweave: rbxts-transformer-netweave cannot keep its imports right in an incremental build: ...
  see https://github.com/Hawakiki/netweave-ts/blob/v0.1.2/docs/reference/build-diagnostics.md#incremental-build
```

A diagnostic that is about a place shows the line of source with a mark under the part it means.
The path is from the folder `rbxtsc` ran in. One that is about the whole build has no place.

Under the message come the lines that add to it, and last the link. The link names the version of
the transformer that printed it, so it opens this page as it was at that release.

A diagnostic that speaks of a second place shows that place as well, in a second frame under the
first, with a few words under it that say what it is. The place is in the message too.

- An error stops the build, and nothing is written. Together with its own errors the
  transformer then prints every error TypeScript has for the program, each once, because roblox-ts
  does not get as far as printing them itself.
- A warning is printed and the build goes on.
- One place gets one diagnostic. Where TypeScript already reports an error inside a macro call or
  on a decorator, the transformer reports no error of its own there. When it knows what that error
  means to netweave, it prints one `message` line after it ([A line after an error of
  TypeScript's](#a-line-after-an-error-of-typescripts)).
- The editor shows none of these. They are found by building. What can be said as a type error is
  a type error instead, and the editor shows those.

In the messages below, `‹...›` stands for a part that changes: a name, a file, a number.

## Versions and the plugins entry

<a id="wrong-compiler"></a>
### The wrong TypeScript or roblox-ts

<!-- docs:messages -->
```text
rbxts-transformer-netweave needs TypeScript 5.5.3 and roblox-ts 3.0.0 exactly, and this build runs TypeScript ‹version› and roblox-ts ‹version›. Install those versions, or the version of rbxts-transformer-netweave made for these.
```

Error. The transformer is written against one version of each and does not run on another.
Install the versions it names, exactly; [Settings and versions](configuration.md) has the commands.
In place of a roblox-ts version the message can say one of these:

<!-- docs:parts -->
```text
unknown (the caller could not be read off the stack)
none (the transformer was called from ‹file›, which is not part of roblox-ts)
```

Both mean that something other than `rbxtsc` loaded the transformer. It runs only inside a
roblox-ts build.

<a id="wrong-netweave"></a>
### The wrong @rbxts/netweave

<!-- docs:messages -->
```text
rbxts-transformer-netweave ‹version› works with @rbxts/netweave ‹range›, and this build uses ‹version›: ‹what to do›
```

Error. The two packages are released together, and the transformer works with the library of its
own minor version: `peerDependencies` in its `package.json` gives the range, such as `^0.1.0`, which
is 0.1.0 and later 0.1.x but no prerelease. The version checked is the one the build imports: the
`package.json` of the `@rbxts/netweave` that `import ... from "@rbxts/netweave"` resolves to. What to
do is one of:

<!-- docs:parts -->
```text
install the rbxts-transformer-netweave released with it, npm install --save-dev rbxts-transformer-netweave@‹version›
install the @rbxts/netweave it works with, npm install @rbxts/netweave@‹version›
```

The first is for a library newer than the range, the second for one older than it or a prerelease.
In place of the version the build uses, the message can say:

<!-- docs:parts -->
```text
a package.json with no version
```

npm installs a newer library under an older transformer with only a warning, so a build that
updated `@rbxts/netweave` alone meets this one. A build that imports nothing from `@rbxts/netweave`
is not checked, and neither is one whose import resolves to a folder that has no `package.json` of
`@rbxts/netweave`.

<a id="plugins-entry"></a>
### The plugins entry

<!-- docs:messages -->
```text
rbxts-transformer-netweave: its tsconfig plugins entry is not an object
rbxts-transformer-netweave does not know "‹key›" in its tsconfig plugins entry; it knows ‹the keys it reads›
rbxts-transformer-netweave: "rojo" in its tsconfig plugins entry has to be the path of a Rojo project file
rbxts-transformer-netweave: "unused" in its tsconfig plugins entry has to be "off", "warn" or "error"
rbxts-transformer-netweave is a program transformer: its tsconfig plugins entry takes no "type", and roblox-ts passes TypeScript only to a program transformer
```

Errors. The entry is `{ "transform": "rbxts-transformer-netweave" }`, with `"rojo"` and `"unused"`
where they are needed; [Settings and versions](configuration.md) lists the keys. A key the
transformer does not read is refused, so that a misspelt setting is not one that silently does
nothing. Take `"type"` out of the entry.

`npx rbxts-transformer-netweave init` adds the entry to a `tsconfig.json` that does not have it
([Step 1 of the tutorial](../tutorial/step1-install.md)).

<a id="rojo-project"></a>
### The Rojo project

<!-- docs:messages -->
```text
rbxts-transformer-netweave: ‹what is wrong›
```

Error. The transformer reads the game's Rojo project to know which side loads each module, and
could not. What is wrong is one of:

<!-- docs:parts -->
```text
there is no Rojo project file (default.project.json) in ‹folder›; name the one this game is built with as "rojo" in the tsconfig plugins entry
"rojo" in its tsconfig plugins entry names ‹path›, and there is no such file in ‹folder›
the Rojo project ‹file› could not be read: ‹why›
tsconfig.json has no outDir and rootDir, which roblox-ts needs as well
roblox-ts, whose Rojo resolver this uses, could not be found from the call
roblox-ts's Rojo resolver could not be loaded: ‹why›
```

The first two are about where the project file is: it is looked for next to `tsconfig.json`, and
`"rojo"` in the plugins entry names one that is elsewhere, as a path from the folder of
`tsconfig.json`. The third is a project file Rojo's own resolver cannot read. The fourth is a
`tsconfig.json` without `rootDir` (or `rootDirs`) and `outDir`. The last two mean the transformer
was not loaded by a roblox-ts it can use; reinstall roblox-ts at the pinned version.

<a id="incremental-build"></a>
### An incremental build

<!-- docs:messages -->
```text
rbxts-transformer-netweave cannot keep its imports right in an incremental build: roblox-ts compiles only the files that changed and what imports them, and a script it skips keeps the declarations of an older build. Set "incremental": false in tsconfig.json
```

Error. `incremental` or `composite` is on, and the project has declarations for its scripts to
load. Take `"incremental": true` out of `tsconfig.json`, or set it to `false`.

`npx rbxts-transformer-netweave init` sets it to `false`, and takes out `"tsBuildInfoFile"`, which
TypeScript refuses once `incremental` is off.

<a id="stale-script"></a>
### A script left behind in watch mode

<!-- docs:messages -->
```text
this script was compiled before the modules that configure and declare changed (‹what changed›), and this build does not compile it again, so it does not load them first. Save it again, or restart rbxtsc
```

Warning, under `rbxtsc -w`. A module that declares or configures was added or removed, and this
script was not compiled again, so the Luau it has still loads the old list. Save the script, or
restart `rbxtsc`. What changed is given as one or both of:

<!-- docs:parts -->
```text
now also ‹modules›
no longer ‹modules›
```

<a id="transformer-failure"></a>
### The transformer itself failed

<!-- docs:messages -->
```text
rbxts-transformer-netweave failed: ‹what was raised›
rbxts-transformer-netweave cannot compile ‹macro›: ‹why›
```

Errors. Neither comes from what a game writes. The first is an error inside the transformer. The second, and the first when it says one of the lines below, means the
`@rbxts/netweave` that is installed is not the one this transformer was written for. Install the
two packages at versions that belong together.

<!-- docs:parts -->
```text
@rbxts/netweave/macros does not import @rbxts/netweave
‹file› declares no Mark, Fallback and Known, so it is not the @rbxts/netweave this compiles against
‹file› has no Known.‹name›
Known.‹name› in ‹file› has no symbol
```

When the first says the line below, the transformer's own `package.json` has lost its version or
its range of `@rbxts/netweave`. Install the transformer again.

<!-- docs:parts -->
```text
its package.json, ‹file›, does not give its version and the range of @rbxts/netweave it works with in the form ^1.2.3
```

<a id="macro-use"></a>
## Macros

`schema`, `listen` and `handle` of `@rbxts/netweave/macros` exist only for the build to replace.
Anything that would make a running game read that module is an error.

<!-- docs:messages -->
```text
@rbxts/netweave/macros is not a value; call its macros, as in schema<T>()
‹name› from @rbxts/netweave/macros is a macro, and a macro can only be called: ‹name›<T>()
‹name› from @rbxts/netweave/macros is a decorator, and a decorator can only be written above a method: @‹name›(view)
‹what› would load the stub of @rbxts/netweave/macros at run time; import the macros where they are called
‹name› from @rbxts/netweave/macros is not a macro this version of rbxts-transformer-netweave compiles
```

Errors.

- The first is the module used as a value, as with `import * as macros` and then `macros` passed
  somewhere. `macros.schema<T>()` is fine.
- The second and third are a macro named and not called: stored in a variable, passed as an
  argument.
- The fourth is a re-export, `export { schema } from ...` or `export *`. Import the macros in the
  file that uses them.
- The fifth is a name the installed `@rbxts/netweave` declares and this transformer does not know.
  Install the two packages at versions that belong together.

<!-- docs:messages -->
```text
‹macro› needs its type argument written: ‹macro›<T>(). One TypeScript infers is not checked where it is written
‹macro› takes one type argument, T; the second is T again and is filled in for you
```

Errors. Write `schema<Equip>()`, with the type between the brackets and nothing else. A call whose
type TypeScript would have to infer from where it is used, `const s: nw.Type<Equip> = schema()`, is
refused.

<a id="no-schema"></a>
## `schema<T>`: a type with no schema

<!-- docs:messages -->
```text
schema<T>: ‹where in T› ‹why›
```

Error. `T`, or the part of it the message names, cannot be carried. `‹where in T›` is a path such
as `inner.depth` or `tags[]`, and `T` for the whole type. Most of these are also type errors, with
the same words, and then the type error is the one you see; the transformer reports what the type
level cannot catch, such as `any` at the top and a template literal type.

A type that has no schema at all:

<!-- docs:parts -->
```text
is any, which has no schema; name the type
is unknown, which has no schema; name the type
is never, which has no schema
is void, which has no schema
is undefined alone; a value that may be absent is T | undefined
is a type parameter, which has no schema until it is a type
is a function, which cannot cross the network
is a tuple, which has no schema; write nw.List<T, 3> for a fixed length
is a template literal type, which has no schema; write string or nw.Str<Min, Max>
is a Roblox type that netweave has no schema for
is ‹the type›, which has no schema
is ‹the type›, which is not a class of Instances
is nested more than 8 deep, and a schema cannot be recursive
```

A number, a string or a list that does not say enough:

<!-- docs:parts -->
```text
is a number without a width; write nw.u8, nw.i16<-300, 300>, nw.f32 or nw.Quantized<0, 1, 0.25>
is not a number with a width; write nw.f32, nw.i16<-2048, 2048> or nw.Quantized<-1, 1, 0.25>
has a maximum and no minimum; give both bounds
has a minimum and no maximum; give both bounds
has ‹what› that is ‹what it is›; write one literal
has ‹what› that is never
holds optionals and has no exact length; write nw.List<T | undefined, 4>
is marked ‹how› on a type it does not fit
```

In the fifth and sixth, `‹what›` is one of the first six lines below and `‹what it is›` is `number`,
`string` or one of the next two. In the last, `‹how›` is `with no kind` or `as` and a kind.

<!-- docs:parts -->
```text
a bound
a length
a step
a default
a value
a ‹name› option
a union
not a literal
with no kind
```

A default, a key, a struct or a union that is not one:

<!-- docs:parts -->
```text
has a default, so it is never absent; drop the ? or the | undefined
has a default on some of its members only
may be absent, and a Luau table has no nil key
is not a number, a string, a boolean, an enum or an instance. Anything else decodes to a fresh value nobody can look up; key by an id or a name.
is one value, so a map keyed by it holds one entry at most; write an optional field instead, or key by nw.Enum of the name, a union of names, a number or a string
is one value, so a set of it holds one entry at most; write a boolean field instead, or hold a union of names, a number or a string
has an index signature; a record of any keys is a Map
has no fields, and a struct needs one
has a key that is not a name
is a union of numbers; use a union of names, which is an enum, or a number with a range
is a union of instance classes; name a class they share
is one of several objects that are not each { tag, value }; write nw.Union<{ a: A; b: B }>
is a union netweave has no schema for: only string literals (an enum) and { tag, value } objects (a union) can be one of several
has a tag that is not one string literal
has the tag "‹tag›" twice
```

Each says what to write instead. [The type vocabulary](types.md) has the notations.

The two that say `is one value` are about the key of a `Map` and the element of a `Set`, named
`byKind.key` and `kinds.element`. One literal is no key: `"drill"`, `5`, `true`, a type alias for
one of those, or an enum of TypeScript's with one member. netweave raises where a map or a set is
made with such a key, so the module that holds the schema does not load. With
`type MachineKind = "drill"`, write `Map<nw.Enum<MachineKind>, nw.u8>` in place of
`Map<MachineKind, nw.u8>`. It stays right when `MachineKind` becomes a union of names. A set of one
name says only whether the name is there, which a `boolean` field says in one bit. The same key
written with `t.*` is [a map or a set keyed by what is not a key](#map-key).

These two are type errors as well, so the type error is what the build prints. This is the build of
a game with `type MachineKind = "drill"` that declares a channel in the namespace `factory` with
`data: schema<{ kinds: ReadonlySet<MachineKind>; byKind: ReadonlyMap<MachineKind, nw.u8> }>()`:

<!-- docs:build tests/docs/build/one-key -->
```text
src/shared/net.ts:7:37 - error TS2344: Type '{ kinds: ReadonlySet<"drill">; byKind: ReadonlyMap<"drill", u8<never, never>>; }' does not satisfy the constraint 'Forbidden<"schema<T>: kinds.element is one value, so a set of it holds one entry at most; write a boolean field instead, or hold a union of names, a number or a string"> | Forbidden<...>'.

7  machines: nw.intent({ data: schema<{ kinds: ReadonlySet<MachineKind>; byKind: ReadonlyMap<MachineKind, nw.u8> }>(), rate: 5 }),
                                      ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
```

The type has two such places, and TypeScript prints the first in full and the second as
`Forbidden<...>`. With the set changed, the next build names `byKind.key`.

<a id="namespace-place"></a>
## Where a namespace is declared

Every script has to load every declaration before the first packet moves. The build arranges
that, and refuses a declaration it cannot arrange it for.

<!-- docs:messages -->
```text
the namespace "‹name›" is declared in ‹where in the game›, which ‹who loads it›, so the two sides could never agree on the protocol. Declare it in a module both sides load, under ReplicatedStorage
the namespace "‹name›" is declared in a script, which nothing can require, so the other side never declares it. Declare it in a module both sides load
```

Errors. The module is where one side cannot load it: under `ServerScriptService`, or under
`StarterPlayerScripts`, as the Rojo project places it, or in a `*.server.ts` or `*.client.ts`. Move
the declaration to a module under `ReplicatedStorage`, and keep server-only code in the policy
and the handler. `‹who loads it›` is one of the first two:

<!-- docs:parts -->
```text
only the server loads
only a client loads
both sides load
```

<!-- docs:messages -->
```text
nw.namespace is called where it does not run when its module loads: in a function, a block or a condition. Every channel id depends on every namespace, so one declared later than the rest finds the protocol sealed. Call it at the top level of a module
nw.namespace can only be called, at the top level of a module: a declaration the build cannot see is one it cannot load before the first packet
a namespace's name has to be a string literal: it is half of every channel id, and the build reads it where it is written
```

Errors. Write `export const combat = nw.namespace("combat", { ... })` as a statement of the module
itself: not in a function or a condition, with the name as a string between quotes, and with
`nw.namespace` called there and not passed on as a value.

<!-- docs:messages -->
```text
the namespace "‹name›" is declared here and in ‹file and line›. A channel id is the namespace and the key, so two namespaces of one name collide; rename one
```

Error, on each of the two declarations. Rename one. The second frame shows the other declaration,
or each of the others when there are more than two:

<!-- docs:parts -->
```text
the other namespace "‹name›"
another namespace "‹name›"
```

<a id="configure-place"></a>
## Where netweave is configured

A module that calls `nw.configure` at its top level is loaded by the build before every module that
declares, on the sides that can load it. There may be one such module for both sides, one for the
server and one for the clients; the one for both sides runs first. A call inside a function is not
touched and not reported.

<!-- docs:messages -->
```text
nw.configure at the top level of a script runs after the declarations, which the build imports above it, and after any script the engine starts first. Move it to a module: the build loads a module that configures before every module that declares
‹file› configures netweave when it loads too, and ‹who loads it› both: which of the two runs last is not for the build to choose. Configure in one module
this module configures netweave and loads ‹file›, which declares a namespace, so the declaration runs before the configuration meant for it. Configure in a module that imports no declaration
nw.configure comes after nw.namespace("‹name›") in this module, and limits are read when a channel is built. Configure first
```

Errors.

- The first: move the call out of the script into a module of its own.
- The second: two modules that the same side loads both configure. Keep one of them.
- The third and fourth: the configuring module declares, or imports a module that declares, before
  it configures. Keep `nw.configure` in a module that imports no declaration.

The second shows the call in the other module in a second frame, and the third and fourth show
the declaration:

<!-- docs:parts -->
```text
the other nw.configure
the declaration that runs first
```

<a id="unreliable-size"></a>
## An unreliable channel that can be too large

<!-- docs:messages -->
```text
‹channel› is unreliable and a value of it can be ‹bytes› bytes on the wire, over the ‹limit› an unreliable packet may be‹which module set the limit›. netweave does not send a packet over the limit
```

Error, on an `intent`, a `signal`, a `state` or an `event` declared `unreliable: true`. The largest
packet one value of the channel can make is over the limit of the side that sends it. The limit is
908 bytes, or what a module that configures sets `limits.unreliableBytes` to. It is held against
the whole packet, which is the payload and a few bytes in front of it. A string, a buffer or an
array with no upper bound is always over. So is a map or a set that says no count and whose key can
take many values.

When a module set the limit, the message names the module, and a second frame shows the setting:

<!-- docs:parts -->
```text
, which ‹file› sets as limits.unreliableBytes
where the limit is set
```

Under the message the build prints what takes the bytes, and then one line that says what to
change. This is the build of a game that declares
`aim: nw.intent({ data: schema<{ text: string; target: nw.u16 }>(), rate: 20, unreliable: true })`
in the namespace `combat`:

<!-- docs:build tests/docs/build/oversize -->
```text
src/shared/net.ts:5:2 - error TS netweave: combat.aim is unreliable and a value of it can be 65544 bytes on the wire, over the 908 an unreliable packet may be. netweave does not send a packet over the limit
  text     string, no upper bound   up to 65537
  target   nw.u16                   2
  frame                             5
  text fits up to nw.Str<0, 900>, which makes the packet 908 bytes; or leave unreliable out
  see https://github.com/Hawakiki/netweave-ts/blob/v0.1.2/docs/reference/build-diagnostics.md#unreliable-size

5  aim: nw.intent({ data: schema<{ text: string; target: nw.u16 }>(), rate: 20, unreliable: true }),
   ~~~
```

Each line of the breakdown is one named part of the payload: its path, what it is, and the most
bytes it takes. The largest part comes first, and the numbers add up to the packet in the message.

- A path is the name of a field, with a dot for a field of a field: `inventory.gold`. An array ends
  in `[]` and a map or a set in `{}`: `inventory.items[]`, `tags{}`. A payload that is not a struct
  is `data`.
- What a part is, is written the way the schema was: `nw.u16` and `nw.Str<0, 64>` for a schema from
  a type, `t.u16` and `t.string(0, 64)` for one written with `t.*`. An array is shown without what
  it holds, as `nw.List<T, 0, 8>` or `t.array(x, 0, 8)`. A map or a set written with `t.*` that says
  how many entries it holds is shown the same way, as `t.map(k, v, 0, 8)` or `t.set(x, 0, 8)`.
- `up to` stands before a size that depends on the value. A part that takes only flags, such as a
  boolean, shows its bits.
- Five parts are shown. The rest are counted in one line, with the bytes they take together.
- `flags` is the bytes the flags of those parts take together: one bit for a boolean, one for
  each optional, and what an enum or a union needs to say which.
- `frame` is what is in front of the payload: the version byte, the id of the channel, the length
  of the payload when it varies, and a count of the instances it carries when that varies.

The parts of those lines that are words:

<!-- docs:parts -->
```text
‹what it is›, no upper bound
up to ‹bytes›
and ‹how many› more, ‹bytes›
t.map(k, v, ‹how many entries›)
```

The last line is one of these:

<!-- docs:parts -->
```text
‹part› fits up to ‹bound›, which makes the packet ‹bytes› bytes; or leave unreliable out
‹part› fits up to ‹bound›, which keeps the packet within the ‹limit› bytes; or leave unreliable out
‹parts› have no upper bound, and ‹bytes› of the ‹limit› bytes are left for them, each with its length in front; or leave unreliable out
everything but ‹parts› takes ‹bytes› bytes, over the ‹limit›; carry less, or leave unreliable out
with ‹parts› as short as can be the packet is ‹bytes› bytes, over the ‹limit›; carry less, or leave unreliable out
‹parts› cannot be given a length: a map written as a type has as many entries as its key has values; give the key fewer values, or leave unreliable out
‹bytes› over the limit; carry less, or leave unreliable out
```

- The first: one string, buffer or array has no upper bound, or one map or set written with
  `t.map` or `t.set` says no count, and this is the longest it can be declared. Write the bound as
  the line gives it, with the element in place of `T` or `x` for an array, and the key and the value
  in place of `k` and `v` for a map. One longer, and the channel is refused again. The build finds
  the bound by measuring the schema with it, the same way it measured the packet in the message.
- The second is the first for a program with a namespace the build cannot read all of, one with a
  spread in its table for example. The id of the channel may then take a byte more than the build
  counted, and the bound leaves room for that.
- The third: two or more parts have no upper bound. The line gives the bytes the rest of the
  packet leaves. How to share them is yours to decide. Each bounded string, buffer or array takes
  one or two bytes for its length besides what it holds.
- The fourth and fifth: the rest of the packet is over the limit by itself, so no bound on those
  parts is enough.
- The sixth: a map or a set written as a type has no count to declare. It can have one entry for
  each value its key can take, so a key of few values, an enum or a small number range, is what
  bounds it. Written with `t.map` or `t.set` it takes a count, and gets the first line.
- The seventh: every part has a bound, and together they are over by that many bytes.

A part inside an array or a map is named from it: `items[].name` is the field `name` of each
element of `items`, and what an array or a map holds directly is named with one of:

<!-- docs:parts -->
```text
each of
each key of
each value of
```

The build reports this only for a channel whose schema and `unreliable` it can read where they are
declared. Whatever the build could read, netweave checks every unreliable packet when it is sent,
and does not send one over the limit.

<a id="costless-element"></a>
## A list or a map whose entries cost nothing

<!-- docs:messages -->
```text
‹channel›: ‹path› is ‹what it holds› on the wire, so ‹what follows›. netweave raises on this declaration when its module loads
```

Error, on a channel of any kind. A list is sent as a count and then its elements. Here an element
takes no bytes, no flags and no instances, so the count is all the list sends. Two bytes from a
peer could then claim 65535 entries, and a packet from an honest peer looks the same. netweave
raises an error where such a channel is declared, so the module that declares it does not load. The
build says it first.

What costs nothing:

- one literal: `"drill"`, `5`, `true`, a type alias for one of those, or an enum of TypeScript's
  with one member
- `nw.Enum` of one name
- `nw.Str<0, 0>` and `nw.Buf<0, 0>`
- a list, a map or a set that can only be empty, whatever it would hold: `nw.List<T, 0>`,
  `t.array(x, 0)`, `t.map(k, v, 0)`, `t.set(x, 0)`
- a struct, a union of one branch or a list of exact length that holds only those

A key that is one literal is refused before any of this, as [no key](#map-key).

A map is refused when its key and its value together cost nothing, and a set when its element
does. What the message says the list or the map holds is one of:

<!-- docs:parts -->
```text
a list of ‹element›, which costs nothing
a set of ‹element›, which costs nothing
a map of ‹key› to ‹value›, which together cost nothing
```

What follows from it is one of:

<!-- docs:parts -->
```text
‹bytes› from a peer could claim ‹count› entries
a ‹map or set› of exactly ‹count› says nothing
```

The second is for a map or a set written with `t.map` or `t.set` and an exact count, such as
`t.set(t.string(0, 0), 2)`. It sends no count, and its entries cost nothing, so a value of it is no
bytes at all. netweave raises on it like on the others.

The element is named as it was written. A name alone is followed by what it stands for, in
brackets. This is
the build of a game with `type MachineKind = "drill"` that declares
`machines: nw.intent({ data: schema<{ kinds: MachineKind[] }>(), rate: 5 })` in the namespace
`factory`:

<!-- docs:build tests/docs/build/costless -->
```text
src/shared/net.ts:7:46 - error TS netweave: factory.machines: kinds is a list of MachineKind ("drill"), which costs nothing on the wire, so 2 bytes from a peer could claim 65535 entries. netweave raises on this declaration when its module loads
  send the count itself, as nw.u16, or give the element something that tells one entry from another; a list of exact length, nw.List<T, 4>, is allowed
  see https://github.com/Hawakiki/netweave-ts/blob/v0.1.3/docs/reference/build-diagnostics.md#costless-element

7  machines: nw.intent({ data: schema<{ kinds: MachineKind[] }>(), rate: 5 }),
                                               ~~~~~~~~~~~~~
```

The path is written as in the breakdown of [an unreliable channel that can be too
large](#unreliable-size): `inventory.rows[].kinds`, and `data` for the payload itself. In a schema
other than the channel's `data` it starts with the key: `args.kinds`, `returns`, `subject`. The
mark is under the type or the `t.*` call that says the list. A list written once and reached by two
paths, or by two channels, gets one error for each at that one place.

The line under the message is one of:

<!-- docs:parts -->
```text
send the count itself, as ‹an integer›, or give the element something that tells one entry from another; a list of exact length, ‹a list of four›, is allowed
such a ‹map or set› has one entry at most; give the ‹key or element› something that tells one entry from another
```

- Send the count. A list of one kind of thing says only how many there are, and `nw.u16` says that
  in two bytes that are checked as a number.
- Give the element a second value. `("drill" | "saw")[]` takes a bit for each element, and so does
  `{ kind?: "drill" }[]`.
- Give the list an exact length, `nw.List<MachineKind, 4>` or `t.array(x, 4)`. It sends no count,
  so there is nothing for a peer to claim. A range such as `nw.List<MachineKind, 0, 8>` sends a
  count and is refused. A map or a set is refused with an exact count too.

The build reports this for a channel in the table of an `nw.namespace` whose name is written as a
string, and for a schema it can read there: `schema<T>()`, the `t.*` calls, and a `const` of
either, in the same module or imported by name. It reads the `data` of a channel, the `args` and
`returns` of a query, and the `subject` of a replicated channel. A schema it cannot read, one a
function returns or one reached as `all.kinds` through `import * as all`, is left to netweave,
which raises its own error when the module loads.

<a id="map-key"></a>
## A map or a set keyed by what is not a key

<!-- docs:messages -->
```text
‹channel›: ‹path› is ‹a map or a set and its key›, ‹why›. netweave raises on this ‹t.map or t.set› when its module loads
```

Error, on a channel of any kind, for a map or a set written with `t.map` or `t.set`. A key of a map
and an element of a set is a number, a string, a boolean, an enum or an instance. netweave raises an
error where a map or a set is made with anything else, so the module that makes it does not load.
The build says it first.

The types of `t.map` and `t.set` refuse most such keys where they are written. They let a literal
through, because the payload of `t.literal("drill")` is a string like a key's. The parts of the
message:

<!-- docs:parts -->
```text
a map keyed by
a set of
which is one value, so the map holds one entry at most
which is one value, so the set holds one entry at most
which is not a number, a string, a boolean, an enum or an instance, so nobody can look an entry up by it
```

The key is named as it was written, and a name alone is followed by what it stands for, in
brackets. The path is written as for [a list or a map whose entries cost
nothing](#costless-element), and the mark is under the `t.map` or `t.set` call. This is the build
of a game that declares
`counts: nw.intent({ data: t.struct({ byKind: t.map(t.literal("drill"), t.u8) }), rate: 5 })` in the
namespace `factory`:

<!-- docs:build tests/docs/build/map-key -->
```text
src/shared/net.ts:4:47 - error TS netweave: factory.counts: byKind is a map keyed by t.literal("drill"), which is one value, so the map holds one entry at most. netweave raises on this t.map when its module loads
  write an optional field instead, or key by t.enum of the names, a number or a string
  see https://github.com/Hawakiki/netweave-ts/blob/v0.1.3/docs/reference/build-diagnostics.md#map-key

4  counts: nw.intent({ data: t.struct({ byKind: t.map(t.literal("drill"), t.u8) }), rate: 5 }),
                                                ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
```

The line under the message is one of:

<!-- docs:parts -->
```text
write an optional field instead, or key by t.enum of the names, a number or a string
write a boolean field instead, or hold t.enum of the names, a number or a string
key by an id or a name, and put the rest in the value
```

- The first is for a map keyed by a literal. A map with one possible key says only whether the
  entry is there and what its value is, which `t.optional(t.u8)` as a field says. To keep the map,
  key it by `t.enum({ drill: true })`, which takes more names later.
- The second is for a set of a literal. `t.boolean` says whether the one name is there. A set of
  `t.enum` needs two names or more: a set of one name is [a set whose entries cost
  nothing](#costless-element).
- The third is for every other key, one that the types refuse unless it is passed as another type.

`schema<T>()` refuses the same keys where the type is written, as [a type with no
schema](#no-schema), and that is also a type error. The build reports this one for the schemas it
reads for [a list or a map whose entries cost nothing](#costless-element), and leaves the rest to
netweave in the same way.

<a id="map-count"></a>
## A map or a set declared with more entries than its key has values

<!-- docs:messages -->
```text
‹channel›: ‹path› is ‹a map or a set and its key›, which has ‹how many values›, and is declared with at least ‹how many entries›, so no table fits it. netweave raises on this declaration when its module loads
```

Error, on a channel of any kind, for a map or a set written with `t.map` or `t.set`. Both take how
many entries the table holds, as `t.array` takes a length: `t.map(k, v, 3)` is exactly three,
`t.map(k, v, 0, 8)` is up to eight, and with no count it is up to 65535. A map has one entry for
each key, so a key of two values makes a map of two entries at most. When the least count is past
the values of the key, no table is a value of the schema. netweave raises an error where a channel
is made of such a map, so the module that declares the channel does not load. The build says it
first.

netweave counts the values of a boolean, which has two, of an enum, which has one for each name,
and of a whole number with a range, such as `t.u8(1, 4)`. A string, an instance and
`t.quantized` are not counted, and any count of them is declared. The map or the set and its key
are named as for [a key that is not one](#map-key), and the path and the mark are the same. This is
the build of a game that declares
`doors: nw.intent({ data: t.struct({ open: t.map(t.boolean, t.u8, 3) }), rate: 5 })` in the
namespace `factory`:

<!-- docs:build tests/docs/build/map-count -->
```text
src/shared/net.ts:4:44 - error TS netweave: factory.doors: open is a map keyed by t.boolean, which has 2 values, and is declared with at least 3 entries, so no table fits it. netweave raises on this declaration when its module loads
  declare 2 entries or fewer, or key by a type with more values
  see https://github.com/Hawakiki/netweave-ts/blob/v0.2.0/docs/reference/build-diagnostics.md#map-count

4  doors: nw.intent({ data: t.struct({ open: t.map(t.boolean, t.u8, 3) }), rate: 5 }),
                                             ~~~~~~~~~~~~~~~~~~~~~~~~~
```

The line under the message says how many entries the key allows, for a map and for a set:

<!-- docs:parts -->
```text
declare ‹how many entries› or fewer, or key by a type with more values
declare ‹how many entries› or fewer, or hold a type with more values
```

A most count past the values of the key is allowed: `t.map(t.boolean, t.u8, 0, 9)` holds two entries
at most, and is measured so. A map written as a type, `Map<K, V>`, has no count, so this is reported
only for a schema written with `t.*`, among the schemas the build reads for [a list or a map whose
entries cost nothing](#costless-element). The rest is left to netweave in the same way.

<a id="unused-channel"></a>
## A channel the program does not use from both ends

<!-- docs:messages -->
```text
‹channel› is declared and nothing uses it
‹channel› is sent and nothing listens to it
‹channel› is replicated and no client listens to it
‹channel› is listened to and nothing sends it
‹channel› is listened to on its ‹server or client› view only from code that runs on the ‹other side›, where it never arrives
```

Warnings by default. `"unused"` in the plugins entry makes them errors, or turns them off. The
first diagnostic of a build that this setting decides has one more line, which says what the
setting is and what its other values do. It is one of:

<!-- docs:parts -->
```text
"unused" is "warn" by default; "off" turns these off, "error" stops the build on them
"unused" is "warn" in the tsconfig plugins entry; "off" turns these off, "error" stops the build on them
"unused" is "error" in the tsconfig plugins entry; "warn" lets the build go on
```

A use is `combat.server.equip.listen(...)`, `combat.client.equip.send(...)` and the like, written
on the constant that holds the namespace, or the same view under `@listen` or `@handle`. A
`replicate` channel is sent by its store, so it only needs a client that listens.

The last one is a `listen` or a `handle` that is written, and in code that only the other side
runs: `combat.client.loadout.listen(...)` in a module under `ServerScriptService`.

The build says nothing of a channel it cannot follow: a namespace or a
channel that is passed to a function, stored, destructured, re-exported or reached by a computed
key counts as used in every way.

## Handlers: `@listen` and `@handle`

<a id="experimental-decorators"></a>
### The option

<!-- docs:messages -->
```text
@listen and @handle of @rbxts/netweave/macros need "experimentalDecorators": true in compilerOptions of tsconfig.json: roblox-ts compiles the decorators TypeScript calls experimental, and has no types for the others
```

Error, once for the build, next to an error of TypeScript's own on each decorator. Set
`"experimentalDecorators": true`.

<a id="decorator-place"></a>
### Where a decorator goes

<!-- docs:messages -->
```text
‹name› from @rbxts/netweave/macros is a decorator, and what it attaches is the method under it: write @‹name›(view) above a method of a class
@‹name› goes on a method, and this is ‹what it is on›: a method is what the build can call from the handler it writes
@‹name› goes on a method of a class declared with a name: the build writes the call that attaches it into that class, and a static method is called by the class's name
@‹name› goes on a method with a body: an abstract method or an overload has nothing to attach
@‹name› goes on a method with a plain name, which the handler the build writes calls: this.name(...)
@‹name› cannot attach a generator: calling one runs nothing of it
@‹name› cannot attach a method with a rest parameter: the handler the build writes passes on the parameters the method names, so name them
@‹name› takes one argument, the view of the channel: @‹name›(combat.server.fire)
@‹name› takes the view as a name and its properties, @‹name›(combat.server.fire): the build writes that expression again where the handler attaches, so it cannot be a call or a computed key
```

Errors. A decorator goes directly above a method that has a body and an ordinary name, in a class
declared with a name, and takes the view written out: `@listen(combat.server.equip)`. The method
may be `static`, `private` or `protected`. For several of these places TypeScript has an error of
its own, and then that one is shown instead. `‹what it is on›` is one of:

<!-- docs:parts -->
```text
a property
an accessor
a class
a parameter
not one
```

<a id="one-handler"></a>
### One handler for a channel

<!-- docs:messages -->
```text
‹channel› is given a handler here and at ‹file and line›. A channel has one, and the second to attach raises when it runs; keep one and fan out inside it
```

Error, on each of the places. A channel has one handler. Keep one, and call the other code from
it. The build reports this when at least one of the handlers is under a decorator; two `listen`
calls written by hand are reported by netweave when the second one runs. The second frame shows
the other handler, or each of the others when there are more than two:

<!-- docs:parts -->
```text
the other handler of ‹channel›
another handler of ‹channel›
```

<a id="handler-constructor"></a>
### The constructor

A method that is not `static` attaches at the end of its class's constructor.

<!-- docs:messages -->
```text
the constructor of ‹class› returns here, and its handlers attach at the end of the constructor, which this never reaches. Leave a constructor of a class with @listen or @handle by its end
‹name› means something else inside the constructor of ‹class›, where a parameter or a local of that name hides this one, and the constructor is where @‹decorator› attaches. Rename the one in the constructor
‹class› has no constructor of its own, and its handlers attach at the end of one. The build writes one for a class that extends a plain name; for ‹what it extends› write it yourself: constructor(...) { super(...); }
‹class› attaches its handlers at the end of its own constructor, which is before a class that extends it has its fields: a packet that was waiting would be handled by an object half made. Hold a ‹class› instead of extending it
```

Errors.

- The first: a `return` in the constructor would skip the handlers. Restructure the constructor so
  that it ends at its end.
- The second: the view is `combat.server.equip`, and the constructor has a parameter or a variable
  named `combat`. Rename that one.
- The third: the class has no constructor and extends something other than a plain class name,
  such as `Base<number>`. Write the constructor.
- The fourth: a class with such handlers cannot be extended. Give the other class a field that
  holds one. A class whose handlers are all `static` can be extended.

<a id="unconstructed-class"></a>
### A class nothing constructs

<!-- docs:messages -->
```text
‹class› has handlers that attach when it is constructed, and nothing in the program constructs it: write new ‹class›(...) where the game starts, or make the methods static
```

Warning by default, with the unused channels: `"unused"` in the plugins entry makes it an error or
turns it off, and when this is the first diagnostic of the build that the setting decides, it has
the line that says so
([A channel the program does not use from both ends](#a-channel-the-program-does-not-use-from-both-ends)).
The handlers of the class never attach, because nothing does `new`. The build says
nothing when the class is passed somewhere as a value, since what receives it may construct it.

## A line after an error of TypeScript's

When the build stops, some errors of TypeScript's are followed by one line of the transformer's,
in the `message` category, at the same place. The error is TypeScript's and stays as it is. The line
says what to write instead. It is not an error of its own, and a build that goes through never
works it out.

<!-- docs:shape the form of what rbxtsc prints, with a made-up place -->
```text
src/shared/net.ts:9:33 - error TS2322: Type 'number' is not assignable to type 'Forbidden<"nw.command has no `rates`. It takes data, rate, burst, maxBytes, authorize — check the spelling, because a key that is ignored looks exactly like one that worked.">'.

9  fire: nw.command({ data: schema<Shot>(), rates: 10, authorize: anyone }),
                                            ~~~~~

src/shared/net.ts:9:33 - message TS netweave: nw.command has no `rates`. Did you mean `rate`?
  see https://github.com/Hawakiki/netweave-ts/blob/v0.1.2/docs/reference/build-diagnostics.md#unknown-key

9  fire: nw.command({ data: schema<Shot>(), rates: 10, authorize: anyone }),
                                            ~~~~~
```

<a id="unknown-key"></a>
### A key a channel or nw.configure does not have

<!-- docs:messages -->
```text
‹class› has no `‹key›`. Did you mean `‹key›`?
‹class› has no `‹key›`. It takes ‹keys›.
nw.configure has no ‹setting, rule or limit› `‹key›`. Did you mean `‹key›`?
nw.configure has no ‹setting, rule or limit› `‹key›`. Known ‹setting, rule or limit›s: ‹keys›.
```

After the error for a key the declaration does not take. The error itself already lists the keys,
and names the right one when the two differ only in case (`timeOut` for `timeout`). This line names
the closest key by spelling (`rates` for `rate`, `queueCapacitiy` for `queueCapacity`), or lists the
keys when none is close: at most a third of the letters may differ, and at least one.

<a id="missing-key"></a>
### A key a channel needs

<!-- docs:messages -->
```text
nw.‹class› needs `‹key›`: ‹what the key is›
nw.‹class› needs ‹keys›
```

After the error for a channel declared without a key its class needs. TypeScript's error names
the key on its second line (`Property 'rate' is missing in type …`), between two types written out
in full. This line names the class and the key, and says what the key is:

<!-- docs:parts -->
```text
the schema of the value it carries
the schema of what the client asks
the schema of what the server answers
the schema of the key, and the client keeps one value for each key
how many times a second one player may send it
how many seconds the client waits for the answer
who may send it, as a policy made with nw.policy
which players it reaches, as in nw.audience.everyone
where the values are, as in nw.store.of(map)
```

| Class | Needs |
| --- | --- |
| `nw.command` | `data`, `rate`, `authorize` |
| `nw.intent`, `nw.signal` | `data`, `rate` |
| `nw.query` | `args`, `returns`, `rate`, `timeout`, `authorize` |
| `nw.state`, `nw.event` | `data`, `audience` |
| `nw.replicate` | `subject`, `data`, `audience`, `store` |

When several keys are missing, the line names them all, and each has a line of its own under it:

<!-- docs:shape the form of what rbxtsc prints, with a made-up place -->
```text
src/shared/net.ts:9:19 - message TS netweave: nw.command needs `rate` and `authorize`
  `rate`: how many times a second one player may send it
  `authorize`: who may send it, as a policy made with nw.policy
  see https://github.com/Hawakiki/netweave-ts/blob/v0.1.2/docs/reference/build-diagnostics.md#missing-key
```

The line is the same when the spec is kept in a variable or spread from one.

<a id="wrong-kind"></a>
### A value of the wrong kind

<!-- docs:messages -->
```text
nw.‹class or configure› takes `‹key›` as ‹kind›, and this is ‹kind›
nw.‹class or configure› takes `‹key›` as ‹kind›
```

After the error for a key of a channel or of `nw.configure` whose value is of the wrong kind, such
as a string where a number goes. TypeScript's error is `Type 'string' is not assignable to type
'number'` at the key. This line names the key, the kind it takes and the kind that was written.
A kind is one of these:

<!-- docs:parts -->
```text
a number
a boolean
a string
"off", "warn" or "error"
an object such as { parse: "warn" }
an object such as { queueCapacity: 512 }
```

| Where | Key | Takes |
| --- | --- | --- |
| `nw.command`, `nw.intent`, `nw.signal`, `nw.query` | `rate`, `burst`, `maxBytes` | a number |
| `nw.query` | `timeout` | a number |
| `nw.intent`, `nw.signal`, `nw.state`, `nw.event` | `unreliable` | a boolean |
| `nw.configure` | `rules.‹rule›` | `"off"`, `"warn"` or `"error"` |
| `nw.configure` | `limits.‹limit›` | a number |
| `nw.configure` | `contextGuard` | a boolean |
| `nw.configure` | `rules`, `limits` | an object |

The line ends after the kind the key takes when the value is not all of one kind, and when a rule
is given a string that is none of the three.

When the spec or the settings are passed in a variable, TypeScript's error is at the variable, and
it is a chain that goes into the key (`Types of property 'burst' are incompatible`). The line is
the same. A rule kept in a variable is the usual case: `{ rules: { parse: "warn" } }` in a `const`
has `parse` as a `string`, so the line ends with `and this is a string`. Pass the object where
`nw.configure` is called, or write `as const` after it.

A key that takes a schema, a policy, an audience or a store gets no line, because TypeScript's
error names the two types. A key the class does not take has its own message
([A key a channel or nw.configure does not have](#a-key-a-channel-or-nwconfigure-does-not-have)).

<a id="refused-method"></a>
### A method the decorator refuses

<!-- docs:messages -->
```text
‹decorator› goes on a method of the class, not on the class: move it above the method that handles ‹view›.
‹decorator› goes on a method, and `‹property›` is a property that holds a function: write it as a method, ‹property›(‹parameters›) { ... }.
`‹method›` is async, and what it returns is the answer itself, not a Promise of one: remove `async`, and answer before the method returns.
`‹method›` is async, and a handler must not be: ctx is recycled the moment it returns. Remove `async`, copy the fields you need and task.spawn the rest.
‹view› is a client's view, and a client is handed no ctx: remove `‹parameter›`, so the method is ‹method›(‹parameters›).
‹view› hands the method ‹count› values and no more: remove ‹parameters›.
‹view› is a signal's view, whose payload is nw.Untrusted<T>: take `‹parameter›` as ‹type›, or declare the channel with nw.command and a policy, whose handler receives nw.Trusted<T>.
‹view› hands `‹parameter›` undefined when its subject goes away: take it as ‹type› | undefined.
```

After TypeScript's "Unable to resolve signature of … decorator" on `@listen` or `@handle`, when
the method and the view show which mistake it is:

| Written | The line |
| --- | --- |
| `@listen` above a class | goes on a method of the class |
| `@listen` above a property that holds an arrow function | write it as a method |
| `async` on a method under `@handle` | what it returns is the answer itself |
| `async` on a method under `@listen` | a handler must not be async |
| `ctx` first on a method that listens to a client's view | a client is handed no ctx |
| A parameter after the value | the view hands the method that many values |
| `nw.Trusted<T>` for the payload of a signal | take it as `nw.Untrusted<T>`, or declare a command |
| A replicated value without `undefined` | take it as `T \| undefined` |

Any other refusal, such as a payload or an answer of another type, gets no line: TypeScript's
error names the two types.
