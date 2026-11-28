# Step 1: Install, and set up the build

**What you have at the end:** an empty roblox-ts game with netweave installed, and a build that
runs netweave's transformer.

netweave for roblox-ts is two packages. `@rbxts/netweave` is the library: the Luau that runs in the
game, and its types. `rbxts-transformer-netweave` runs inside the roblox-ts build.

## What you need first

- Node.js and npm. The repository is checked with Node 24.
- [Rokit](https://github.com/rojo-rbx/rokit), a tool manager for Roblox projects. Here it installs
  Rojo, which builds the place from the project's folders, at the version written in `rokit.toml`.
- Roblox Studio, from Step 4 on.

## Install

The project starts from `npm init -y`, with each version written out. A project made with
`npm create roblox-ts` works as well, and
[Starting from npm create roblox-ts](#starting-from-npm-create-roblox-ts) says what to do there. In
an empty folder:

<!-- docs:run -->
```sh
npm init -y
npm install --save-dev --save-exact roblox-ts@3.0.0 @rbxts/compiler-types@3.0.0-types.0 @rbxts/types@1.0.963
npm install @rbxts/netweave
npm install --save-dev rbxts-transformer-netweave
rokit init
rokit add rojo-rbx/rojo@7.7.0
```

The versions are exact. The transformer runs on roblox-ts 3.0.0 and the TypeScript it brings,
5.5.3, and stops the build on any other. The two type packages are the versions the repository is
checked with.

`@rbxts/netweave` is a dependency, because its Luau is part of the game. The transformer only runs
in the build, so it is a dev dependency. The two are released together, and a transformer 0.1.x
works with `@rbxts/netweave` 0.1.x. [Details](#details) says what happens when they do not match,
and how to update the two.

Run every command of this tutorial in this folder, the one that now has `package.json`.

## tsconfig.json

Write the options roblox-ts needs:

<!-- docs:file tsconfig.json -->
```json
{
	"compilerOptions": {
		"allowSyntheticDefaultImports": true,
		"downlevelIteration": true,
		"module": "commonjs",
		"moduleResolution": "Node",
		"noLib": true,
		"resolveJsonModule": true,
		"forceConsistentCasingInFileNames": true,
		"moduleDetection": "force",
		"strict": true,
		"target": "ESNext",
		"typeRoots": ["node_modules/@rbxts"],
		"rootDir": "src",
		"outDir": "out",
		"baseUrl": "src"
	},
	"include": ["src"]
}
```

Then have the transformer add its own:

<!-- docs:run -->
```sh
npx rbxts-transformer-netweave init
```

It prints a line for each option it looked at:

<!-- docs:prints among -->
```text
tsconfig.json
  changed  "experimentalDecorators": true; @listen and @handle need it
  changed  "plugins": [{ "transform": "rbxts-transformer-netweave" }]
  kept     "incremental" is not set, which is off
```

Under `packages` it prints `ok` for roblox-ts, TypeScript, `@rbxts/compiler-types` and
`@rbxts/netweave`. A package of another version gets a line that says so, and the output ends with
the `npm install` command that installs the right one. `init` runs no npm itself.

`tsconfig.json` is now:

<!-- docs:written tsconfig.json -->
```json
{
	"compilerOptions": {
		"allowSyntheticDefaultImports": true,
		"downlevelIteration": true,
		"module": "commonjs",
		"moduleResolution": "Node",
		"noLib": true,
		"resolveJsonModule": true,
		"forceConsistentCasingInFileNames": true,
		"moduleDetection": "force",
		"strict": true,
		"target": "ESNext",
		"typeRoots": ["node_modules/@rbxts"],
		"rootDir": "src",
		"outDir": "out",
		"baseUrl": "src",
		"experimentalDecorators": true,
		"plugins": [{ "transform": "rbxts-transformer-netweave" }]
	},
	"include": ["src"]
}
```

`plugins` names the transformer, and is what makes the build run it. `experimentalDecorators` is
for `@listen` and `@handle`, which Step 4 uses. Run `init` again and it changes nothing.
[The options of tsconfig.json](#the-options-of-tsconfigjson) says what the others do.

## default.project.json

<!-- docs:file default.project.json -->
```json
{
	"name": "netweave-tutorial",
	"globIgnorePaths": ["**/package.json", "**/tsconfig.json"],
	"tree": {
		"$className": "DataModel",
		"ServerScriptService": {
			"TS": { "$path": "out/server" }
		},
		"ReplicatedStorage": {
			"rbxts_include": {
				"$path": "include",
				"node_modules": {
					"$className": "Folder",
					"@rbxts": { "$path": "node_modules/@rbxts" }
				}
			},
			"TS": { "$path": "out/shared" }
		},
		"StarterPlayer": {
			"StarterPlayerScripts": {
				"TS": { "$path": "out/client" }
			}
		}
	}
}
```

It puts the three folders of `src` where the rest of the tutorial expects them:

<!-- docs:shape the folders of the project, not code -->
```text
src/
├── shared/    → ReplicatedStorage.TS         both sides
├── server/    → ServerScriptService.TS       the server
└── client/    → StarterPlayerScripts.TS      each client
```

`@rbxts/netweave` reaches the game through the `@rbxts` line. The transformer reads this file too:
it is how the build knows which side can load a module, which Step 2 depends on. A project file
with another name or in another folder is named in the plugins entry, as
`{ "transform": "rbxts-transformer-netweave", "rojo": "path/to/game.project.json" }`.

There is nothing to build yet. Step 2 writes the first file.

## If the transformer does not run

A build whose `tsconfig.json` has no `plugins` entry succeeds. So does a build where roblox-ts
cannot find the transformer, because roblox-ts only warns of that. The game then stops at the
first line that imports from `@rbxts/netweave/macros`, on the server and on every client, with

<!-- docs:stub -->
```text
‹name› from @rbxts/netweave/macros needs rbxts-transformer-netweave, which did not run on this build: add { "transform": "rbxts-transformer-netweave" } to compilerOptions.plugins in tsconfig.json
```

where `‹name›` is what the line imports: `schema`, `listen` or `handle`.

## Starting from npm create roblox-ts

A project made with `npm create roblox-ts` already has a `tsconfig.json` and a Rojo project. In its
folder:

<!-- docs:shape the commands for a project made by npm create roblox-ts, which the tutorial does not follow -->
```sh
npm install @rbxts/netweave
npm install --save-dev rbxts-transformer-netweave
npx rbxts-transformer-netweave init
```

The template has `"experimentalDecorators": true` already, and `"incremental": true` with a
`"tsBuildInfoFile"`. `init` adds the plugins entry, sets `"incremental"` to `false`, and takes out
`"tsBuildInfoFile"`, which TypeScript refuses once `incremental` is off. The end of
`compilerOptions` then reads:

<!-- docs:excerpt tests/init/template/after.jsonc -->
```json
"baseUrl": "src",
"incremental": false,
"plugins": [{ "transform": "rbxts-transformer-netweave" }]
```

The whole file, before [init](../../tests/init/template/before.jsonc) and
[after it](../../tests/init/template/after.jsonc), is the one create-roblox-ts 2.0.5 writes, and
the repository's checks build such a project after `init`.

The template installs roblox-ts and the type packages at their newest versions, and TypeScript 7 as
the project's own. The build uses the TypeScript that roblox-ts brings, 5.5.3, and `init` reads
`tsconfig.json` with that one too, because TypeScript 7 has no JavaScript API for it. Where a
version is not one the transformer runs on, `init` prints the command that installs it.

## Details

### The options of tsconfig.json

Two of the options are netweave's:

| Option | What it does |
|---|---|
| `plugins` | Names the transformer. This entry is what makes the build run it. |
| `experimentalDecorators` | Needed for `@listen` and `@handle`, which Step 4 uses. Without it the build stops and says that the decorators need the option. |

roblox-ts refuses to build unless these are set as they are here:

| Option | What it does |
|---|---|
| `strict` | Turns on all of TypeScript's strict checks. |
| `noLib` | Leaves out the types TypeScript ships for browsers and JavaScript. A Roblox game has its own, in the next row. |
| `typeRoots` | Where those types are: `@rbxts/types` and `@rbxts/compiler-types`, under `node_modules/@rbxts`. |
| `module`, `moduleResolution` | How an `import` is read and how the file it names is found: `commonjs` and `Node`. |
| `moduleDetection` | `force` makes every file a module, so each has its own names. |
| `allowSyntheticDefaultImports` | Allows the form `import nw from "@rbxts/netweave"`. |
| `rootDir`, `outDir` | The TypeScript is in `src`, and the Luau is written to `out`. The Rojo project above takes it from there. |

The rest is not required:

| Option | What it does |
|---|---|
| `baseUrl` | Lets an import be written from `src`, as in `import { combat } from "shared/net"`. The files of this tutorial do that. |
| `include` | The files to compile: everything in `src`. |
| `target`, `downlevelIteration` | With neither, TypeScript refuses a `for...of` over a `Map`. Either one is enough, and this file has both. |
| `resolveJsonModule` | Allows importing a `.json` file. |
| `forceConsistentCasingInFileNames` | Makes an import whose capitals differ from the file's name an error. |

One option is absent on purpose: `incremental`. In an incremental build roblox-ts compiles only the
files that changed and the files that import them, so a script it skips would keep the declarations
of an older build. Once the project has a namespace and a script that loads netweave, the
transformer refuses an incremental build and says to set `"incremental": false`.

### Without init

`init` only edits `tsconfig.json`, and the same can be done by hand. Add the two options to
`compilerOptions`:

<!-- docs:excerpt examples/tutorial/tsconfig.json -->
```json
"experimentalDecorators": true,
"plugins": [{ "transform": "rbxts-transformer-netweave" }]
```

Where `plugins` is there already, with another transformer, add the entry to its list. Take out
`"incremental": true`, or set it to `false`, and take out `"tsBuildInfoFile"` with it.

### When the two packages do not match

A transformer works with the `@rbxts/netweave` of its own minor version, and reads that range from
`peerDependencies` in its `package.json`.

- A transformer newer than the library is not installed: npm stops with `npm error code ERESOLVE`.
- A library newer than the transformer is installed, with an `npm warn ERESOLVE` line, and
  `npm ls --all` then marks it `invalid`. The build stops, with an error that names both versions and
  the command that fixes it:

<!-- docs:shape what a build prints with transformer 0.1.1 and @rbxts/netweave 0.2.0, a version not yet released -->
```text
error TS netweave: rbxts-transformer-netweave 0.1.1 works with @rbxts/netweave ^0.1.0, and this build uses 0.2.0: install the rbxts-transformer-netweave released with it, npm install --save-dev rbxts-transformer-netweave@0.2
  see https://github.com/Hawakiki/netweave-ts/blob/main/docs/reference/build-diagnostics.md#the-wrong-rbxtsnetweave
```

`npx rbxts-transformer-netweave init` says the same before a build: it holds the installed
`@rbxts/netweave` against the range, and prints the command.

To move both to a new minor version, update the library first and the transformer after it, as a
dev dependency. For 0.2, that is `npm install @rbxts/netweave@0.2` and then
`npm install --save-dev rbxts-transformer-netweave@0.2`. In the other order npm stops with
`ERESOLVE`, because the new transformer does not accept the old library.

**Next:** [Step 2: Declare a namespace](step2-declare.md)
