<p align="center"><img src="https://raw.githubusercontent.com/Hawakiki/netweave-ts/main/docs/assets/logo.svg" width="96" alt="netweave"></p>

<h1 align="center">rbxts-transformer-netweave</h1>

The build half of [`@rbxts/netweave`](https://github.com/Hawakiki/netweave-ts/blob/main/packages/netweave/README.md): a roblox-ts transformer.

## What it does

- Turns `schema<T>()` into the `types.*` call the type `T` describes.
- Turns a method under `@listen` or `@handle` into the `listen` or `handle` call it stands for.
- Makes every script that loads netweave import, before anything else, the module that configures
  netweave and every module that declares a namespace, so that no script can run ahead of a
  declaration.
- Stops the build where a running game would fail: a namespace declared where one side cannot load
  it, a configuration that would run after the declarations, an unreliable channel that can be
  larger than a packet may be, two handlers on one channel.
- Warns of a channel the program does not use from both ends.

What it writes is code a game could have written by hand, and no part of this package reaches the
game.

## Setup

Install it next to [`@rbxts/netweave`](https://github.com/Hawakiki/netweave-ts/blob/main/packages/netweave/README.md#install),
of the same minor version, the library first:

<!-- docs:excerpt docs/tutorial/step1-install.md -->
```sh
npm install @rbxts/netweave
npm install --save-dev rbxts-transformer-netweave
```

Then, in the folder of `tsconfig.json`:

<!-- docs:excerpt docs/tutorial/step1-install.md -->
```sh
npx rbxts-transformer-netweave init
```

It adds these to `compilerOptions`, where they are not there yet:

<!-- docs:excerpt examples/tutorial/tsconfig.json -->
```json
"experimentalDecorators": true,
"plugins": [{ "transform": "rbxts-transformer-netweave" }]
```

It sets `"incremental"` to `false` where it is on, and takes out `"tsBuildInfoFile"`, which
TypeScript refuses once `incremental` is off. Comments and layout of the file stay as they were, and
a second run changes nothing. It also holds the installed roblox-ts, TypeScript,
`@rbxts/compiler-types` and `@rbxts/netweave` against the versions below, and prints the
`npm install` command for each that is not one of them. It runs no npm itself, and exits with 1
while something is left to do.

- `plugins` is what runs the transformer. A build without it succeeds, and the game then stops at
  the first line that imports from `@rbxts/netweave/macros`, saying that the transformer did not
  run.
- `experimentalDecorators` is for `@listen` and `@handle`.
- `"incremental"` has to be off: the transformer refuses an incremental build once there are
  declarations for a script to load.

The entry also takes `"rojo"`, the Rojo project file when it is not a `default.project.json` next
to `tsconfig.json`, and `"unused"`: `"off"`, `"warn"` (the default) or `"error"` for a channel the
program does not use from both ends and for a class with handlers that nothing constructs.

## Versions

The transformer runs on exactly these, and stops the build on any other, saying which it needs.

<!-- docs:pins -->
| Package | Version |
|---|---|
| TypeScript | 5.5.3 |
| roblox-ts | 3.0.0 |

roblox-ts 3.0.0 brings TypeScript 5.5.3. The transformer uses the TypeScript and the Rojo resolver of
the roblox-ts that runs the build.

Its one dependency is a peer, `@rbxts/netweave` of the same minor version: transformer 0.1.x with
library 0.1.x. The build stops when the library it imports is outside that range, and the message
gives the `npm install` line that fixes it.

## Documentation

- [Build errors and warnings](https://github.com/Hawakiki/netweave-ts/blob/main/docs/reference/build-diagnostics.md): every message, its cause
  and the fix
- [Settings and versions](https://github.com/Hawakiki/netweave-ts/blob/main/docs/reference/configuration.md)
- [Tutorial](https://github.com/Hawakiki/netweave-ts/blob/main/docs/tutorial/README.md)

## Licence

MIT.
