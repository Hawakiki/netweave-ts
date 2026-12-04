# 개발 워크플로우

이 저장소를 고치는 사람을 위한 문서다: 설치, 검사 묶음, 사용자 문서의 검사, 배포, 원본 사본, Studio 확인. 경로와 명령은
모두 저장소 루트 기준이고, 계획과 결정은 `docs/milestone/` 에 있다. 사용자용 소개는 [`README.md`](../README.md)다.

## 설치

필요한 것: Node(24 에서 확인), PowerShell 7(`pwsh`), git, [rokit](https://github.com/rojo-rbx/rokit).

```sh
npm ci                                   # roblox-ts, @rbxts/types (버전 고정)
rokit install                            # rojo, lune, stylua, luau-lsp (rokit.toml)
lune setup                               # lune 의 타입, .luaurc 가 가리킨다
git config core.hooksPath scripts/hooks  # 커밋 전에 검사 전체
```

luau-lsp 검사에는 Roblox 전역 타입 `globalTypes.d.luau` 가 필요하다. 기본 경로는
`~/workspace-roblox/.luau/globalTypes.d.luau` 이고, 다른 곳에 두면 `NETWEAVE_GLOBAL_TYPES` 환경 변수로 위치를 준다.

## 검사

```sh
pwsh scripts/check.ps1               # 전부
pwsh scripts/check.ps1 -Only studio  # 이름에 studio 가 들어간 단계와 그 앞 단계
pwsh scripts/check.ps1 -Show         # 통과한 단계의 출력도
pwsh scripts/check.ps1 -Serial       # 한 번에 한 단계씩, 선언 순서로(단계 하나를 따로 볼 때)
pwsh scripts/check.ps1 -Jobs 4       # 동시에 최대 4단계(기본: 논리 프로세서 수)
```

종료 코드는 실패한 단계 수다. 앞 단계가 실패하면 그 산출물을 읽는 단계는 실행하지 않고 실패한다. 단계별 명령은
`tools/*.mjs` 머리 주석에 있다.

단계는 동시에 돌고, 순서를 정하는 것은 `Add-Step` 의 세 번째 인자(읽는 산출물을 만드는 단계)뿐이다. 출력은 선언 순서로
나온다. 단계를 더할 때는 읽는 것을 모두 적고, 다른 단계와 같은 경로에 쓰지 않는다. `tools/check-transformer.mjs` 의 빌드는
각자 `tests/transformer/out/<빌드>` 와 루트의 `tsconfig.transformer.<빌드>.json`(gitignore)을 쓰고, 자기 단계의 `makes` 밖에
쓰면 실패한다.

transformer(`packages/netweave-transformer`)는 `transformer-build` 단계가 루트의 tsc 로 `out/` 에 빌드한다. 따로 빌드할
때는 `node tools/check-transformer.mjs build`. 시험 픽스처는 `tests/transformer/src/`, 기대 진단은 해당 줄 끝의
`// expect: TS2322` 같은 주석이다.

빌드 진단은 `// expect: netweave <메시지 일부>`, 경고는 `// warn: netweave <메시지 일부>` 로 쓴다(표시 없는 줄에 진단이 나오면
실패). `macros.d.ts` 에 매크로를 더하면 transformer 의 `MACROS` 에도 더해야 한다(`transformer-contract` 가 양쪽을 맞춘다). 채널 spec 의 필수 키나 숫자·불리언 키, `nw.configure` 의 rule·limit 을 바꾸면 `hints.ts` 의 `NEEDS`·`KINDS`·`SETTINGS` 도 바꾼다(같은 단계가 `index.d.ts` 와 맞춘다).

프로그램 전체를 보는 규칙(선언 위치, configure 순서, unreliable 크기, 안 쓰는 채널)의 픽스처는 `declared`, `limits`,
`unused` 다. `limits` 는 오류마다 그 아래에 찍히는 줄(부분별 바이트 내역과 고칠 것을 말하는 줄)을 채널 바로 위의 `// | <줄>` 주석으로
적는다. 마지막 줄이 상한을 말하는 채널(`… fits up to nw.Str<0, 900> …`)은 검사가 그 상한으로 다시 선언해 통과하는지, 하나 더
크면 거부되는지 본다. 그래서 그런 채널의 줄에는 상한이 들어갈 자리(`string`, `t.string`, `X[]`, `t.array(X)`, 개수를 안 적은
`t.map(K, V)`·`t.set(X)` 등)가 하나만 있어야 한다. 타입으로 쓴 `Map`·`Set` 은 개수를 적을 표기가 없어 상한 줄 대신 키의 값 수를 줄이라는 줄이 나온다.
`limits-play` 는 빌드가 `tests/transformer/src/edge` 에 대해 말한 상한을 런타임과 맞춘다: 같은 채널을 Luau 로 선언한
`tests/transformer/edge` 를 그 상한과 하나 큰 상한으로 lune 에서 돌려, 앞은 한도 크기로 보내지고 뒤는 send 단계에서 거부되는지 본다.
그 게임의 Luau 는 인스턴스 경로로 require 하므로, `luau-lsp-new` 단계(`tools/analyze.mjs`)가 임시 폴더에 같은 배치의 Rojo
sourcemap 을 만들어 분석한다. 런타임을 require 하지 않는 `shared/check.luau` 는 두 솔버 모두, 나머지 셋은 새 솔버만 본다.
그 폴더에 `.luau` 파일을 더하면 `tools/analyze.mjs` 의 목록에도 더한다(빠뜨리면 두 단계가 실패한다).

비용이 0 인 원소를 세는 리스트·맵(런타임이 선언 시점에 raise 하는 것, `Ir.luau` `lowerArray`/`lowerMap`)의 픽스처는 `costless` 다.
스키마는 전부 `shared/schemas.ts` 에 export 로만 두고(다른 것은 export 하지 않는다), 거부되는 것은 `shared/net.ts` 의 `costless`
네임스페이스에, 허용되는 것은 `shared/allowed.ts` 의 `allowed` 네임스페이스에 스키마와 같은 이름의 채널로 선언한다. 오류 아래 줄은
`limits` 처럼 `// | <줄>` 로 적는다. `costless-play` 는 `shared/net.ts` 와 `shared/keyed.ts` 를 뺀 같은 폴더를 빌드해 lune 에서 돌린다: 서버가
`shared/schemas.ts` 의 스키마마다 채널을 만들어 보고 `CASE <이름> data|returns|subject declared|refused …` 를 찍으면, 검사가 빌드의
판정과 이름별로 맞춘다. 규칙 자체는 `sizes.ts` 의 `lower` 한 곳에만 있다(`refusedOf`). 비어 있을 수밖에 없는 리스트·맵·셋
(`t.array(x, 0)`, `t.map(k, v, 0)`)도 비용이 0 이고, 개수가 정확한 맵·셋은 개수를 보내지 않아도 거부된다. `subject` 는 런타임이
스키마를 내리기 전에 종류부터 거부하므로(`Channel.luau`, 테이블인 subject), 검사는 빌드가 거부한 스키마를 subject 로 준 선언이
어느 쪽 이유로든 raise 하는지만 본다.

같은 픽스처가 키가 될 수 없는 것을 키로 쓴 맵·셋(런타임이 `t.map`/`t.set` 호출에서 raise 하는 것, `types/init.luau` `MAP_KEYS`)도 본다.
`shared/keys.ts` 는 `export const 이름 = () => <맵이나 셋>;` 한 줄짜리 함수만 export 하고, `shared/keyed.ts` 의 `keyed` 네임스페이스는
같은 이름의 채널에 같은 식을 `data` 로 쓴다(검사가 두 파일의 식이 글자 그대로 같은지 본다). 게임은 함수를 불러 채널을 만들어 보고
`KEY <이름> declared|refused …` 를 찍는다. 키의 값 수보다 많은 최소 개수를 적은 맵·셋(`t.map(t.boolean, t.u8, 3)`, 런타임이 채널을
만들 때 raise 하는 것, `Ir.luau` `lowerMap`·`keySpace`)도 같은 두 파일에 두며, 빌드의 진단은 `counts.ts` 가 쓴다. 이 경우 검사는
거부 여부뿐 아니라 최소 개수와 키의 값 수가 빌드와 런타임에서 같은지도 본다. `schema<T>()` 의 리터럴 키 거부는 타입 단계가 먼저 말하므로(`tests/types/macros_reject.ts`
M39–M44), 빌드 쪽 문구는 `shared/keyed.ts` 의 `typed` 네임스페이스에서 `// @ts-expect-error` 로 타입 오류를 재운 줄로 본다.
`index.d.ts` 를 고친 뒤에는 `node tools/consumer.mjs pack` 을 다시 돌려야 픽스처가 새 타입으로 빌드된다. `wire` 는 루프백으로 재생하는 게임이고, 단언 수는 `tools/check-transformer.mjs` 의 `playWire` 에 있다. 시험 빌드는
`rbxtsc --rojo` 로 프로젝트 파일을 주므로 plugin 항목에도 `"rojo"` 로 같은 파일을 준다(transformer 는 `--rojo` 를 전달받지 못한다).

핸들러 데코레이터(`@listen`, `@handle`, PLAN-M2)의 픽스처는 `bound`(데코레이터로 쓴 `decorated.ts` 와 손으로 쓴 `hand.ts` 의 Luau 가
같아야 한다. 결합 수는 `tools/check-transformer.mjs` 의 `ATTACHED`), `unbound`(거부), `heard`(N3·H5 경고), `handlers`(재생하는 게임)다.
데코레이터를 쓰는 빌드는 `rbxtscDecorated` 가 그 빌드의 옵션에만 `experimentalDecorators` 를 넣는다. 데코레이터의 타입 가드는
`macros.d.ts` 에 있고, `tools/mutate-types.mjs` 의 `macros: true` 변이가 푼다.

transformer 의 크기 계산(`src/sizes.ts`)은 원본 `codec/Ir.luau` 를 한 번 더 쓴 것이다. `transformer-sizes` 가 두 소비자와 `wire`
의 재생이 남긴 `signature.txt` 와 채널마다 맞추므로, 원본을 올리거나 스키마 종류를 더하면 이 단계가 알려 준다. 새 모양은
`tests/transformer/src/wire/shared/net.ts` 의 `shapes` 에 채널로 더한다.

```sh
pwsh scripts/check.ps1 -Only transformer-race   # S3 경쟁 재현(T6): transformer 있으면 통과, 없으면 실패
lune run tools/place <place.rbxl> <expected.json> <signature.txt> --race   # 지는 순서로 재생
lune run tools/place <place.rbxl> <expected.json> <signature.txt> --log    # 통과해도 게임이 찍은 줄을 보임
pwsh scripts/check.ps1 -Only transformer-watch  # 실제 rbxtsc -w: 선언 모듈을 더하고 경고를 확인
node tools/build-time.mjs                       # 빌드 시간 기록(500·2000 채널, 검사 묶음 밖, 약 5분)
```

roblox-ts 의 다른 dist-tag(기본 `next`)로 무엇이 깨지는지는 `node tools/check-next.mjs` 로 본다. 검사 묶음과 pre-commit 밖이고,
네트워크가 필요하며, 결과와 상관없이 종료 코드는 0 이다. 저장소 파일을 캐시 폴더(기본 `os.tmpdir()/netweave-rbxts-next`,
`--cache <폴더>`)의 `repo/` 로 복사해 그 roblox-ts 가 고정한 TypeScript 와 `compiler-<버전>` 태그의 compiler-types 를 설치하고,
먼저 출시 상태의 transformer 가 D-8 로 멈추는지 본 뒤, 사본의 `versionProblem` 이 그 짝도 받게 고쳐 `check.ps1` 의 타입·
transformer·소비자 단계를 돌린다. 단계별 통과/실패와 실패의 첫 줄을 표로 찍고, 전체 출력은 `<캐시>/logs` 에 남긴다.
`--proxy off` 는 사본의 `proxyFor` 도 끈다(proxy 가 깨져 뒤가 가려질 때). 출시되는 transformer 에는 버전 검사를 끄는 설정이 없다.

`tools/build-time.mjs` 는 `pack` 과 `transformer-build` 의 산출물이 있어야 하고, 게임을 `tests/transformer/out/perf` 에 만든다.
측정값은 `docs/milestone/PLAN-M1.md` §6 Phase 4 와 §10 에 적는다.

```sh
pwsh scripts/check.ps1 -Only transformer      # transformer 빌드와 시험(pack 포함)
pwsh scripts/check.ps1 -Only consumer-macro   # 매크로 소비자(tests/consumer-macro)
```

매크로 소비자는 `tests/consumer` 의 게임과 단언을 그대로 쓰고 `tests/consumer-macro/src` 의 파일만 바꿔 끼운다. 파일을
더하면 `tsconfig.consumer-macro.json` 의 `exclude` 와 `tests/consumer-macro/default.project.json` 의 배치에도 더한다
(`consumer-macro-compile` 이 셋을 맞춘다). transformer 는 pack 해서 `node_modules/rbxts-transformer-netweave` 에 설치한
이름으로 부른다. 스키마를 `types.*` 로 직접 쓰는 곳은 `tools/consumer.mjs` 의 `HAND` 에 적힌 것만 허용된다. 게임이 일부러
어기는 두 규칙(함수 안의 선언, 한도를 넘는 unreliable 채널)은 런타임의 거부를 보려는 것이라, transformer 가 읽지 못하는 꼴
(`nw["namespace"]`, `unreliable: unread(true)`)로 쓴다.

## 사용자 문서

사용자 문서(영어)는 `docs/tutorial/`(1~9단계, 거래 예제, 실수 모음), `docs/reference/`, `docs/from-luau.md`, 두 패키지의
`README.md`, 루트 `README.md` 와 그 한국어 번역 `README.ko.md` 다. 예제 프로젝트 `examples/tutorial`(9단계의 결과)과 `examples/trade`(거래 예제)가 먼저이고 문서는 그것을 보여
준다. `docs-*` 네 단계(`tools/check-docs.mjs`)가 맞춘다:

```sh
pwsh scripts/check.ps1 -Only docs   # 네 단계와 그 앞 단계(pack, transformer-build, consumer-macro-pack)
```

- 문서의 코드 블록은 바로 윗줄에 출처 표시(`<!-- docs:file … -->`, `docs:run`, `docs:excerpt <파일>` 등)가 있어야 한다.
  표시의 종류는 `tools/check-docs.mjs` 머리 주석에 있다. `docs-snippets` 가 블록과 출처를 대조한다. 이 단계는 없는 파일로
  가는 링크와, 검토 때 단 `<!-- 지적: ... -->` 주석이 남아 있는 것도 막는다.
- "컴파일되지 않는다"고 보여 주는 줄은 `tests/docs/types/*_reject.ts` 에 `// error: <문구 일부>` 로 쓰고 발췌한다(`docs-types`).
- `docs-reference`: 빌드 진단 목록 = transformer 소스의 문구(양방향), 어휘 표 = `index.d.ts`·`macros.d.ts` 의 이름(양방향)이고
  각 행은 `tests/transformer/src/generated/shared` 의 쌍, 고정 버전과 plugin 키, stub 문구, `nw.configure` 의 rules·limits 표 =
  사본의 `src/api/Config.luau`. transformer 진단마다 붙는 링크도 본다: 링크는 `build-diagnostics.md` 의 절 제목 바로 위에 둔
  `<a id="…"></a>` 이름이고(`diagnostics.ts` 의 `Section` 과 양방향), 링크 없는 진단이 없으며, 문구를 그 자리에서 쓰는 진단은
  그 문구가 적힌 절의 이름으로 링크한다. 0.1.1 이 링크하는 제목 anchor 가 남아 있는지, 문서의 출력 블록에 적힌 진단 링크가
  이 이름 중 하나인지도 본다.
- `docs-tutorial`: 저장소 밖 임시 폴더에서 페이지를 적힌 대로 따라 한다. 1단계(설치)를 한 번 하고, 2~9단계·거래 예제·실수 모음의
  사례는 각자 폴더에서 동시에 빌드하고 루프백으로 돌린다(앞 단계까지의 파일로 시작하고 `node_modules` 는 junction 으로 나눠 쓴다).
  실수 모음의 사례는 소제목 하나가 한 폴더이고, 앞 단계의 파일을 `docs:change`(diff 블록)로 고쳐 만들 수 있다.
  빌드 출력은 터미널 꼴 그대로 대조하고(`docs:prints among` 은 긴 출력 가운데 그 줄들이 있는지만), 실행 출력은 "앞 단계에 없던 줄"을 순서 없이 대조한다.
  출력 블록의 진단 링크에 적힌 버전(`blob/v0.1.2/…`)은 지금 transformer 의 버전으로 읽고 대조하므로, 버전을 올릴 때 블록을
  고치지 않는다. 튜토리얼은 플레이어 1명
  (`tools/place.luau --plain --solo`), 거래 예제는 2명이다. 8단계의 채널 크기 표는 transformer 의 계산과 맞춘다. 두 패키지는
  `pack` 이 만든 tarball 로, 나머지는 문서에 적힌 대로 npm·rokit 으로 설치하므로 npm 캐시나 네트워크가 필요하다. 지은 place 는
  `examples/tutorial/tutorial.rbxl`, `examples/trade/trade.rbxl` 에 둔다. 문서는 레지스트리에서 이름으로 설치하라고 쓰고,
  검사가 그 이름을 tarball 경로로 바꿔 끼운다. `examples/*/package.json` 의 두 패키지 버전은 이름으로 설치할 때 npm 이 쓰는
  `^<버전>` 이어야 한다.
- 두 패키지 README 는 npm 페이지이기도 하므로 상대 링크를 쓰지 않는다. 저장소 안 링크는
  `https://github.com/Hawakiki/netweave-ts/blob/main/<경로>`(폴더는 `tree/main/`)로 쓰고, `docs-snippets` 가 그 경로가 있는지 본다.
  루트의 두 README 는 GitHub 에서만 보이므로 상대 링크를 쓴다. 두 파일의 코드 블록은 같은 출처의 발췌라 바이트가 같다.
  `docs-snippets` 가 두 파일의 표시된 블록을 순서대로 대조하므로, 한쪽 블록을 고치면 다른 쪽도 똑같이 고친다.
- 따라 하지 않는 페이지(루트 README, 레퍼런스)가 빌드 출력을 보일 때는 `<!-- docs:build tests/docs/build/<이름> -->` 을 쓴다.
  그 폴더에는 `src/` 아래 소스만 두고, 나머지는 튜토리얼 1단계가 설치하고 쓴 것이다. `docs-tutorial` 이 그 소스를
  `npx rbxtsc` 로 한 번 빌드해, 폴더를 가리키는 블록마다 출력 전체와 대조한다(진단 링크의 버전은 위와 같이 읽는다).
  어느 페이지도 보이지 않는 폴더는 `docs-snippets` 가 막는다. 출력에 `node_modules` 경로가 찍히는 빌드(TypeScript 가
  `index.d.ts` 의 선언 위치를 덧붙이는 오류 등)에는 이 표시를 쓰지 않는다. 검사가 `node_modules` 를 1단계 폴더와 나눠 쓰므로
  그 경로가 사용자 프로젝트와 달리 `../step1/node_modules/…` 로 찍힌다.
- 로고는 `docs/assets/logo.svg`(루트 README 맨 위, 64px 이상)와 `docs/assets/logo-small.svg`(32px 이하: 아바타, 파비콘)다.
  작은 판은 같은 모양에서 선과 점을 굵게 키운 것이라, 모양을 바꾸면 둘을 함께 바꾼다. 패키지 README 에 넣을 때는 위의 규칙대로
  절대 주소(`https://raw.githubusercontent.com/Hawakiki/netweave-ts/main/docs/assets/logo.svg`)를 쓴다. `docs-snippets` 가 그
  경로의 파일이 저장소에 있는지 본다.

transformer 에 진단 문구를 더하거나 고치면 `docs/reference/build-diagnostics.md` 도, 어휘·매크로를 더하면
`docs/reference/types.md` 도 고쳐야 통과한다. 진단 아래에 덧붙는 줄(`notes`)과 문장이 말하는 다른 위치(`related`)는
`textDiagnostic`·`nodeDiagnostic` 의 마지막 인자로 주고, 그 문구도 `build-diagnostics.md` 에 `docs:parts` 로 적는다.

진단의 링크는 transformer 자기 버전의 태그에 있는 `build-diagnostics.md` 를 가리킨다(`blob/v<버전>/…`, `diagnostics.ts` 의
`PAGE`). 배포할 때마다 `v<버전>` 태그를 push 해야 하고(아래 Release), 빠뜨리면 그 버전의 링크가 모두 404 다. 링크의 `#` 뒤는
절 제목 위의 `<a id>` 이름이다. 절을 더하면 `<a id>` 와 `diagnostics.ts` 의 `Section` 에 같은 이름을 더한다. 0.1.1 은 main 의
제목 anchor 로 링크하므로 그때 있던 제목은 문구를 바꾸지 않는다(`tools/check-docs.mjs` 의 `HEADINGS_OF_0_1_1`).

튜토리얼의 한 단계는 새 파일을 더하고 앞 단계의 파일은 건드리지 않는다
(바꿔 쓰는 곳은 3단계의 `policies.ts`, 8단계의 `chat.ts` 둘).

## Release

두 패키지(`@rbxts/netweave`, `rbxts-transformer-netweave`)는 같은 버전으로 낸다. 배포 전 확인은 `pack`·`consumer-macro-pack`
단계가 한다(PLAN-M0 D-13). 순서:

1. `pwsh scripts/check.ps1` 이 통과한다.
2. 두 패키지 폴더에서 `npm pack --dry-run` 으로 들어갈 파일을 본다. transformer 는 `out/` 이 있어야 하므로
   `node tools/check-transformer.mjs build` 를 먼저 한다.
3. 런타임을 먼저 낸다: `packages/netweave` 에서 `npm publish`. 스코프 패키지라 `publishConfig.access` 가 `public` 이어야
   하고(없으면 `402 Payment Required`), 처음이면 `npm publish --access public` 로도 된다. `@rbxts` 조직 권한이 필요하다.
4. 그다음 transformer: `packages/netweave-transformer` 에서 `npm publish`. peer 로 런타임을 가리키므로 런타임이 먼저 있어야
   설치가 된다.

   `npm login` 과 `npm publish` 는 브라우저 인증을 기다리므로 일반 터미널에서 한다(Claude Code 의 `!` 로는 Enter 를 줄 수
   없다). npm 11 은 처음 내는 이름에 staged publishing 의 자리표시 `0.0.0-stage` 를 먼저 만들고, 실제 버전은 그 뒤에
   올라간다(0.1.0 은 약 1분 30초 뒤). 그 사이의 `npm view` 는 `latest` 를 `0.0.0-stage` 로 보여 준다. 자리표시는 prerelease 라
   `^` 범위에 걸리지 않으므로 그대로 둔다.
5. 태그를 올린다: 배포한 커밋에 `git tag v<버전>`(예: `v0.1.2`)을 달고 `git push origin v<버전>` 으로 push 한다. transformer 의
   진단 링크가 이 태그의 `build-diagnostics.md` 를 가리키므로, 태그가 없으면 그 버전의 링크가 모두 404 다. push 한 뒤 진단
   링크 하나를 브라우저로 열어 그 절로 이동하는지 본다.
6. 버전 올리기: 두 `package.json` 의 `version` 을 함께 올린다. transformer 가 기대는 런타임 약속(어휘 타입, `nw.signature`,
   선언 모듈 관례)이 바뀌면 minor 를 올리고 transformer 의 `peerDependencies` 범위도 `^0.<새 minor>.0` 으로 바꾼다. 그 밖은
   patch. `examples/*/package.json` 의 두 버전도 `^<새 버전>` 으로 바꿔야 `docs-tutorial` 이 통과한다.

## 원본 사본

`packages/netweave/{src,tests,LICENSE}` 는 netweave 한 커밋에 `packages/netweave/patches/` 를 이름 순으로 적용한
것이다. 직접 고치지 않는다(`vendor` 단계가 막는다). 지금 사본은 netweave 1.0.0-beta.1(`d478226`) 그대로이고 패치가 없다.
원본의 런타임 테스트(`tests/*_runtime.luau`)는 원본 저장소의 루트에서 돌도록 쓰여 있어, 검사는 `packages/netweave` 를 현재
폴더로 두고 `lune run tests/<이름>` 으로 돌린다. `editmode_runtime` 이 만드는 `packages/netweave/.editmode-copies/` 는 gitignore 다.

```sh
node tools/vendor.mjs --from <netweave clone> --commit <커밋>   # 반입(패치 적용, PIN.json 갱신)
node tools/vendor.mjs --verify                                  # 사본 = 원본 + 패치인지
```

패치 추가: 사본을 고친 뒤 `git diff --relative=packages/netweave > packages/netweave/patches/NNNN-이름.patch`
(맨 위에 이유 한 단락), `git checkout` 으로 사본을 되돌리고 다시 반입한다. 원본을 올릴 때 패치가 안 맞으면
반입이 멈춘다. 고쳐 쓰거나, 원본이 이미 고쳤으면 지운다.

## Studio 확인

`pwsh scripts/check.ps1 -Only studio` 가 세 place 를 만들고 루프백으로 먼저 돌린다.

M0(S2, S3), transformer 없이 빌드한 place:

1. Studio 에서 `tests/studio/studio.rbxl` 을 연다.
2. Test → Clients and Servers, 플레이어 2명으로 시작한다.
3. Server 창 Output 의 `[STUDIO]` 줄을 확인한다. 마지막 줄이 `RESULT PASS` 면 통과다.

M1(M1-S1), 스키마를 매크로로 쓰고 transformer 로 빌드한 place(`tests/studio-macro`). 설정 모듈과 선언 모듈 하나는 어느 파일도
import 하지 않는다:

1. Studio 에서 `tests/studio-macro/studio-macro.rbxl` 을 연다.
2. Test → Clients and Servers, 플레이어 2명으로 시작한다.
3. Server 창 Output 의 `[M1-S1] RESULT PASS: server 9 passed, 0 failed; client 1 18 passed, 0 failed; client 2 18 passed, 0 failed`
   한 줄이 나오면 통과다. `RESULT FAIL` 이면 그 아래 `[M1-S1] … FAILED` 줄이 이유다.

M2(M2-S1), 받는 코드를 전부 `@listen`·`@handle` 메서드로 쓴 place(`tests/studio-handlers`). 서버는 두 클라이언트의 command 가
도착해 기다릴 때까지 핸들러 클래스를 만들지 않는다:

1. Studio 에서 `tests/studio-handlers/studio-handlers.rbxl` 을 연다.
2. Test → Clients and Servers, 플레이어 2명으로 시작한다.
3. Server 창 Output 의 `[M2-S1] RESULT PASS: server 13 passed, 0 failed; client 1 18 passed, 0 failed; client 2 18 passed, 0 failed`
   한 줄이 나오면 통과다. `RESULT FAIL` 이면 그 아래 `[M2-S1] … FAILED` 줄이 이유다.
