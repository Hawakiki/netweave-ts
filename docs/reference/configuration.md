# Settings and versions

## tsconfig.json

What netweave needs of `compilerOptions`, beside what roblox-ts needs:

<!-- docs:excerpt examples/tutorial/tsconfig.json -->
```json
"experimentalDecorators": true,
"plugins": [{ "transform": "rbxts-transformer-netweave" }]
```

| Option | Value | Why |
|---|---|---|
| `plugins` | an entry whose `transform` is `rbxts-transformer-netweave` | It is what runs the transformer. Without it the build succeeds and the game stops where it first imports from `@rbxts/netweave/macros`. |
| `experimentalDecorators` | `true` | For `@listen` and `@handle`. A project that uses neither does not need it. |
| `incremental`, `composite` | absent, or `false` | In an incremental build roblox-ts compiles only the files that changed and the files that import them, and a script it skips would keep the declarations of an older build. The transformer refuses such a build once there are declarations for a script to load. |
| `strict` | `true` | Much of what netweave promises is a type error, and is checked only where types are. |

[Step 1 of the tutorial](../tutorial/step1-install.md) has a whole file.

## The plugins entry

<!-- docs:plugin-keys -->
| Key | Value | What it does |
|---|---|---|
| `"transform"` | `"rbxts-transformer-netweave"` | Names the transformer. It is roblox-ts that reads this key. |
| `"import"` | | Also read by roblox-ts, and accepted here for that reason. The transformer needs no value for it. |
| `"rojo"` | a path from the folder of `tsconfig.json` | The Rojo project the game is built with, when it is not a `default.project.json` next to `tsconfig.json`. A build started as `rbxtsc --rojo <file>` has to name the same file here. |
| `"unused"` | `"off"`, `"warn"` or `"error"`; `"warn"` when left out | How loud a channel the program does not use from both ends is, and a class with handlers that nothing constructs. |

Any other key is a build error. So is `"type"`: the transformer is the kind roblox-ts loads when
the entry has none.

## Watch mode

`rbxtsc -w` compiles, after a change, only the files that changed and the files that import them.
When a module that declares or configures is added or removed, the scripts that were not compiled
again still load the old list, and the transformer warns of each such script until it is saved or
`rbxtsc` is restarted.

## Versions

The transformer runs on exactly these versions of TypeScript and roblox-ts, and stops the build on
any other. The rest are the versions the repository is checked with.

<!-- docs:pins -->
| Package | Version |
|---|---|
| TypeScript | 5.5.3 |
| roblox-ts | 3.0.0 |
| @rbxts/types | 1.0.963 |
| @rbxts/compiler-types | 3.0.0-types.0 |
| Rojo | 7.7.0 |

TypeScript is not installed by itself: roblox-ts 3.0.0 brings 5.5.3. The commands are those of
[Step 1 of the tutorial](../tutorial/step1-install.md):

<!-- docs:excerpt docs/tutorial/step1-install.md -->
```sh
npm install --save-dev --save-exact roblox-ts@3.0.0 @rbxts/compiler-types@3.0.0-types.0 @rbxts/types@1.0.963
```

`@rbxts/netweave` and `rbxts-transformer-netweave` are released together, and a transformer works
with the library of its own minor version: 0.1.x with 0.1.x. The transformer reads that range from
`peerDependencies` in its `package.json`, and stops the build when the `@rbxts/netweave` the
program imports is outside it ([the message](build-diagnostics.md#the-wrong-rbxtsnetweave)).

## Settings at run time: `nw.configure`

`nw.configure({ rules, limits, contextGuard })` sets what the console prints and how much netweave
holds. Anything left out keeps its value. Call it at the top level of a module of its own; the
build loads that module before the modules that declare
([Step 5 of the tutorial](../tutorial/step5-refusals.md)).

A rule is `"off"`, `"warn"` or `"error"`. It changes what the console prints and never what is
refused. There is one for each stage a packet can be refused at, and `rateUnbounded`.

<!-- docs:rules -->
| Rule | Default | What it reports |
|---|---|---|
| `parse` | `"warn"` | bytes that did not decode against the channel's schema |
| `budget` | `"warn"` | a sender over the channel's declared rate |
| `authorize` | `"off"` | a policy refused the payload |
| `handler` | `"error"` | the game's own handler threw, or an nw.observe callback yielded or first raised |
| `queue` | `"warn"` | a channel with no listener overflowed its queue, or a query arrived with no handler |
| `protocol` | `"error"` | a peer joined on a different set of channel definitions |
| `send` | `"warn"` | an outgoing payload was refused before it left |
| `query` | `"warn"` | a call came back without an answer; on a server, a repeated call id or a player at callsInFlight |
| `direction` | `"error"` | a peer sent on a channel it is the receiver of |
| `replicate` | `"warn"` | a replicated channel is holding more baselines than its limit allows |
| `rateUnbounded` | `"warn"` | a rate or burst large enough that it cannot bind |

A limit is a number inside its range.

<!-- docs:limits -->
| Limit | Default | Range | What it bounds |
|---|---|---|---|
| `queueCapacity` | 256 | 1 to 65536 | Packets held for a channel whose listener has not attached yet. |
| `pendingPerBatch` | 256 | 1 to 65536 | Decoded packets held while a batch is read. Server only. |
| `unreliableBytes` | 908 | 1 to 908 | The largest unreliable packet that will be sent. It can be lowered and not raised. |
| `repeatsPerDiagnostic` | 3 | 1 to 1000 | How many times the console prints one channel and stage before it goes quiet. |
| `callsInFlight` | 16 | 1 to 4096 | Unanswered queries one player may hold at once. |
| `baselinesPerClient` | 256 | 1 to 65536 | Channel and subject pairs one client's replication may hold. |
| `resyncTicks` | 30 | 1 to 3600 | Ticks a peer waits between resyncs that are acted on. |

`contextGuard` is a boolean: the Studio-only check that a `ctx` has not outlived its packet.

`nw.config.snapshot()` returns what is in force, and `nw.config.describe()` every rule with its
setting, its default and what it reports.

## What the build adds to a game

- Each `schema<T>()` becomes a call of `types.*`.
- Each method under `@listen` or `@handle` becomes a `listen` or a `handle` call in its class: at
  the end of the constructor, or for a `static` method in a `static` block.
- Each script that loads netweave gets, as its first statements, an import of the module that
  configures and of every module that declares.

All three are code a game could have written by hand. A script that does not load netweave, such
as a loading screen under `ReplicatedFirst`, is left as it is.
