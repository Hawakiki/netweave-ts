# PLAN-M1 — transformer: 타입으로 쓰는 스키마, 선언 자동 등록, 빌드 진단

**Status:** 진행 중. 결정은 2026-11-26 에 확정했다(§9).
**Depends on:** M0(`index.d.ts`, 검사 묶음, 루프백). M0 의 S2, S3 는 Studio 대기 중이며 S3 결과는 D-4 의 근거를 더한다.
**Blocks:** M2 (데코레이터는 이 transformer 위에 얹는다)

근거 표기: **[스파이크]** = `reports/spike/transformer/`(2026-11-23), **[M0]** = `PLAN-M0.md`, **[Phase 1]** = §6 Phase 1 결과.
표기가 없으면 설계 판단이다.

---

## 1. Goal

roblox-ts 게임이 tsconfig 의 `plugins` 에 netweave transformer 를 넣으면:

1. 페이로드를 TS 타입으로 쓴다. `data: nw.schema<Equip>()` 가 손으로 쓴 `t.struct({ ... })` 와 **같은 Luau** 가 되고,
   프로토콜 서명이 바이트 단위로 같다.
2. 선언 모듈을 빠뜨리거나 늦게 require 할 수 없다. 실행되는 모든 스크립트가 맨 처음 모든 선언 모듈을 require 한다.
3. 타입으로 막지 못하는 실수(서버 전용 위치의 namespace, 인코딩 없는 `number` 등)가 빌드 에러다.

transformer 없이 빌드하면 다른 코드가 조용히 나오지 않고, 실행 첫 줄에서 무엇을 설치하라는 오류로 멈춘다.

## 2. Why now

- **S3 의 위험은 규약으로만 막혀 있다** [M0 §8]. 클라이언트 스크립트의 실행 순서와 이미 도착해 기다리는 서버 패킷에
  따라, netweave 만 import 한 스크립트가 선언 전에 봉인할 수 있다. 자동 등록은 순서와 무관하게 이것을 없앤다.
- **TS 다운 선언.** M0 에서도 `nw.PayloadOf<typeof S>` 로 타입을 얻을 수 있지만, 쓰는 것은 `t.*` 어휘다. 매크로가 있으면
  interface, `?`, 리터럴 union 을 그대로 쓰고 같은 타입을 함수 인자에도 쓴다.
- **M2 의 전제.** 데코레이터의 핸들러 결합도 transformer 가 한다.

## 3. Scope

| # | 산출물 | 경로 |
|---|---|---|
| T1 | transformer 패키지 | `packages/netweave-transformer/` (D-1) |
| T2 | 매크로와 타입 어휘의 선언, transformer 없을 때 멈추는 Luau stub | `packages/netweave/` (D-3, D-5) |
| T3 | 매크로 대응표(타입 표기 ↔ `t.*`) | `docs/milestone/PLAN-M1.md` §5 D-5 의 표 |
| T4 | transformer 시험: 진단 거부/허용, 생성 코드 | `tests/transformer/`, `tools/check-transformer.mjs` |
| T5 | 매크로 소비자: M0 소비자의 스키마를 타입으로 다시 쓴 판 | `tests/consumer-macro/` |
| T6 | 루프백의 S3 경쟁 재현(스크립트 순서, 먼저 도착한 패킷) | `tools/place.luau` 옵션 |
| T7 | 검사 묶음 단계 | `scripts/check.ps1` |

## 4. Non-goals

| 미룸 | 어디로 |
|---|---|
| 데코레이터 | M2 |
| 직렬화 코드 생성 | M3 |
| 편집기 안의 transformer 진단(language service plugin) | 뒤로. M1 은 타입으로 옮길 수 있는 규칙을 타입으로 둔다(D-6) |
| flamework 등 다른 transformer 와 함께 쓰기 | 기록만. 순서 문제가 보이면 적는다 |
| 런타임 변경 | 하지 않음. 매크로 출력은 M0 의 손으로 쓴 API 뿐이다 |
| npm publish | 사용자 |

## 5. Design decisions

**D-1. 별도 패키지.** `rbxts-transformer-netweave`(devDependency, 폴더는 `packages/netweave-transformer`). 런타임 패키지는 Luau 와
`.d.ts` 로 남고, tarball 검사(M0 기준 10)도 그대로다. flamework 와 같은 배치이고 이름도 같은 꼴이다. `@rbxts` 범위 밖이어야 한다:
범위 안이면 typeRoots 가 타입 라이브러리로 읽어 빌드가 실패하고 place 에 빈 폴더가 생긴다(§6 Phase 1 실측).

**D-2. 출력은 손으로 쓸 수 있는 코드뿐이다.** 매크로는 `nw.types.*` 호출을 만들고, 숨은 런타임 API 를 부르지 않는다.
그래서 "같은 선언, 같은 서명"을 M0 의 `hand.luau` 로 검사할 수 있다 [스파이크: 서명 동일].

**D-3. transformer 가 없으면 실행 첫 줄에서 멈춘다.** roblox-ts 는 transformer 를 못 찾아도 경고만 낸다 [스파이크]. 매크로는
`@rbxts/netweave` 의 우리 Luau 파일(사본 밖, `macros.luau`)에 stub 으로 있고, 그 모듈에서 이름을 **읽으면**(`__index`) "tsconfig
plugins 에 transformer 를 넣으라"는 오류를 읽은 줄 위치로 낸다. roblox-ts 는 named import 를 import 줄에서 읽으므로 매크로를 쓰는
모듈의 첫 문장에서 멈춘다(Phase 1 에서 "불리면" 을 고침, 이유는 §6 Phase 1). transformer 는 사용을 바꿔치기하므로 stub 은 실행되지
않는다.

**D-4. 선언 자동 등록, 수동 모드 없음.** transformer 가 프로그램 전체에서 최상위 `nw.namespace(...)` 를 가진 모듈을 찾아,
netweave 를 (간접으로라도) 불러오는 진입 스크립트(`*.server.ts`, `*.client.ts`) 맨 위에 그 모듈들의 import 를 넣는다. 어느
스크립트가 먼저 돌든 첫 송수신 전에 모든 namespace 가 선언된다. netweave 를 불러오지 않는 스크립트(예: ReplicatedFirst
의 로딩 화면)는 봉인할 수 없으므로 건드리지 않는다. 선언 모듈은 그 import 대상에서 자기 자신을 뺀다(순환 없음).
수동 모드(`nw.declareAll()`)는 두지 않는다: 선언은 어차피 양쪽 모두 첫 송수신 전에 끝나야 하므로 수동이 줄 수 있는 것은
S3 위험뿐이다. 실제로 필요한 경우가 나오면 plugin 설정 하나로 더한다.

**D-5. 타입 어휘는 M0 의 `t.*` 와 1:1.** 대응표(Phase 1 산출물)의 원칙:

| TS 표기 | 출력 | 비고 |
|---|---|---|
| `boolean`, `string`, `Vector3`, `CFrame`, `Color3`, `Vector2`, `Player`, `buffer` | `t.boolean`, `t.string`, … | 원본이 맨값을 허용하는 것만 |
| `nw.u8` … `nw.f64`, `nw.Range<"u8", 0, 9>`, `nw.Str<1, 16>` | `t.u8`, `t.u8(0, 9)`, `t.string(1, 16)` | 폭이 없는 `number` 는 진단(원본도 폭을 요구) |
| `T \| undefined`, `a?: T` | `t.optional(T)` | 기본값 optional 은 표기를 Phase 1 에서 정한다 |
| `"a" \| "b"`, 리터럴 하나 | `t.enum`, `t.literal` | |
| `nw.List<T, 0, 8>`, `ReadonlyMap<K, V>`, `ReadonlySet<T>` | `t.array`, `t.map`, `t.set` | |
| interface·객체 타입 | `t.struct` | 키 순서는 원본이 정렬한다 |
| `{ tag: "a"; value: A } \| …` | `t.union` | |
| `nw.Quantized<…>`, `nw.Instance<"Sound">` 등 | `t.quantized`, `t.instance("Sound")` | |

표현할 수 없는 것(`any`, `unknown`, 함수, 재귀 타입, 일반 index signature, 풀리지 않는 제네릭)은 진단이다.

**D-6. 진단은 타입이 먼저.** 편집기는 transformer 진단을 보지 못한다 [스파이크]. 그래서 규칙을 타입으로 쓸 수 있으면
`index.d.ts` 의 `Forbidden<"…">` 방식으로(예: `nw.schema<T>` 의 `T` 를 검사하는 조건 타입) 두고, 위치·프로그램 전체를
봐야 하는 것만 transformer 진단으로 둔다:

| # | 빌드 진단 |
|---|---|
| X1 | 양쪽이 모두 불러오지 않는 위치(서버 전용, 클라이언트 전용)의 `nw.namespace` |
| X2 | 최상위가 아닌 `nw.namespace`(함수 안, 조건 안), 이름이 문자열 리터럴이 아님 |
| X3 | 같은 namespace 이름이 두 파일에 |
| X4 | 매크로에 타입 인자가 없거나 풀 수 없음 |

**D-7. 원래 타입 오류를 가리지 않는다.** roblox-ts 는 바뀐 프로그램만 진단하므로, 바뀐 식 안의 오류가 사라진다 [스파이크].
transformer 가 빌드를 멈출 때(자기 오류가 있거나 원래 프로그램에 오류가 있을 때)는 원래 프로그램 모든 파일의
`getPreEmitDiagnostics` 를 그대로, 같은 것은 한 번만 보고한다. 멈추지 않을 때는 보고하지 않는다(roblox-ts 가 보고한다). 바뀐
것이 없어도 필요하다: roblox-ts 는 transformer 가 있으면 다시 찍은 텍스트로 검사해 줄 번호가 어긋난다 [Phase 1].

**D-8. 버전 고정.** TypeScript 5.5.3, roblox-ts 3.0.0 과 정확히 맞을 때만 동작하고, 다르면 어느 버전이 필요한지 말하는
**진단**으로 빌드를 멈춘다(로드 중 예외는 roblox-ts 가 경고로 바꾸고 transformer 없이 빌드한다, Phase 0). 올리는 것은
별도 작업이다.

**D-9. TypeScript 로 쓰고 tsc 로 빌드한다.** AST 를 다루는 코드라 타입의 이득이 크다. 출력은 roblox-ts 가 `plugins` 로
`require` 하는 CommonJS 이고, 빌드는 검사 묶음의 한 단계다. 의존성은 이미 고정된 `typescript` 뿐이다.

## 6. Tasks

### Phase 0 — 확인
- [x] roblox-ts 가 패키지 하위 경로 import(`@rbxts/netweave/macros`)를 Luau require 로 풀어 주는지. 안 되면 D-3 의 stub 위치를
      다시 정한다
- [x] X1 에 roblox-ts 의 rojo 해석(어느 파일이 클라이언트에 복제되는지)을 쓸 수 있는지. 내부 API 면 경로 규칙으로 물러난다
- [x] D-7 의 중복 보고가 실제로 생기는지
- [x] (더함) 진입 스크립트가 netweave 를 간접으로 불러오는지 알 수 있는지(D-4)

결과(2026-11-26, 임시 프로젝트, 탐침은 `reports/spike/m1-phase0/transformer.js`):

| 확인 | 결과 | 계획에 주는 영향 |
|---|---|---|
| 하위 경로 import | `TS.import(..., "@rbxts", "netweave", "macros")` 로 풀리고 rojo 가 `macros` ModuleScript 를 만든다. transformer 가 호출을 바꾸면 import 는 빠진다. 없으면 stub 이 모듈 로드 때 오류를 낸다 | D-3 그대로. 오류 위치는 호출한 줄을 가리키게 한다 |
| rojo 해석 | `@roblox-ts/rojo-resolver`(roblox-ts 가 `=1.1.0` 으로 고정한 공개 패키지)의 `getNetworkType`: ServerScriptService → Server, StarterPlayerScripts → Client, ReplicatedStorage·ReplicatedFirst → Unknown | X1 = Server 또는 Client 위치의 namespace. rojo 설정은 tsconfig 폴더에서 찾고, 다른 곳이면 plugin 설정 `rojo` 로 준다(이 저장소의 시험이 그렇다) |
| 원래 진단 | transformer 를 켜면 매크로 인자 안의 오류(`Cannot find name`)가 사라지고 exit 0. transformer 가 `getPreEmitDiagnostics` 를 보고하면 한 번만 나온다: roblox-ts 는 transformer 오류가 있으면 자기 검사 전에 멈춘다(`compileFiles.js` 114행) | D-7: 중복 걱정은 없다. 대신 실패한 실행에서는 transformer 가 보고한 것만 보이므로 바꾼 파일만이 아니라 전부 보고한다 |
| 로드 실패 | transformer 가 로드 중 예외를 던지면 roblox-ts 는 "not found" 경고만 내고 transformer 없이 빌드를 계속한다 | D-8: 버전 불일치는 예외가 아니라 진단으로 낸다(진단은 빌드를 멈춘다). TypeScript 는 roblox-ts 가 넘기는 `ts` 만 쓴다 |
| 간접 import | `ts.resolveModuleName` 으로 import 그래프를 따라가면, netweave 를 불러오지 않는 진입 스크립트(일반 LocalScript, ReplicatedFirst 로딩)를 가려낸다 | D-4 그대로 |

### Phase 1 — 패키지와 안전장치
- [x] T1 뼈대, tsconfig `plugins` 로 로드, D-8 버전 검사
- [x] D-7 원래 진단 보고
- [x] D-3 stub 과, transformer 없이 빌드한 소비자가 루프백 첫 줄에서 그 오류로 실패하는 시험

결과(2026-11-27). 만든 것: `packages/netweave-transformer/`(src/index.ts, tsconfig, package.json), `packages/netweave/macros.luau`,
`macros.d.ts`(`schema<T>(): nw.Type<T>` 하나), `tests/transformer/src/`(픽스처 4개), `tools/check-transformer.mjs`.

정한 것과 이유:

| 항목 | 정한 것 | 이유 |
|---|---|---|
| stub 시점 | 모듈에서 이름을 읽을 때(`__index`, `error(..., 2)`). 위치는 읽은 사용자 줄 | roblox-ts 는 `local schema = TS.import(...).schema` 처럼 import 줄에서 읽으므로 그 모듈의 첫 문장에서 멈춘다. 호출 때면 import 와 호출 사이 코드가 돈다(음성 대조에서 "before" 가 찍히고 위치는 호출 줄). require 때면 Roblox 는 요구한 쪽에 "Requested module experienced an error while loading" 만 주므로 사용자 줄을 가리킬 수 없다 |
| roblox-ts 버전 | factory 를 부른 함수의 파일(V8 스택, `Error.captureStackTrace(holder, factory)`)에서 가장 가까운 package.json 이 `"name": "roblox-ts"` 이면 그 `version`. 아니면 "none (…에서 불림)" 으로 진단 | 이 빌드를 실제로 돌리는 것은 factory 를 부른 roblox-ts(`createTransformerList.js`)다. tsconfig 옆 설치본은 전역 rbxtsc 일 때 틀리고, `require.cache` 는 사본이 여럿이면 모호하다. 시험은 가짜 `roblox-ts` package.json 아래 파일에서 부르는 것으로 바꾸므로 제품 코드에 뒷문이 없다 |
| Phase 2 전 macros | macros 의 함수를 값으로 쓰는 곳마다(호출이면 호출 전체 위치) 오류 진단. re-export, `export *` 도 | transformer 를 켠 빌드가 stub 을 내보내지 않게. re-export 는 런타임에 stub 을 읽는다 |
| 오류가 아닌 진단 | 빌드를 멈출 때는 원래 진단을 범주와 상관없이 전부, 멈추지 않을 때는 하나도 | 멈추면 roblox-ts 는 자기 검사를 하지 않아 경고도 사라진다. 멈추지 않으면 roblox-ts 가 내므로 두 번이 된다 |
| 모르는 설정 키 | `transform`, `import`(roblox-ts 의 것), `rojo`(Phase 3 자리, 문자열만) 밖은 오류 진단 | 읽히지 않는 키는 조용히 적용되지 않는 설정이고, `rojo` 오타가 가장 그럴듯하다 |
| `"type"` 이 있는 항목 | checker·compilerOptions·config·raw 도 예외 대신 진단 | 이때 roblox-ts 는 `ts` 를 넘기지 않아, 그냥 두면 예외 → 경고로 transformer 가 조용히 빠진다 |
| 진단 코드 | `" netweave"`, 출력은 `error TS netweave: …` | roblox-ts 가 자기 것을 `TS roblox-ts` 로 내는 방식과 같다 |
| 시험 배치 | 빌드마다 루트에 `tsconfig.transformer.json` 을 쓰고 지운다(gitignore). 산출물은 `tests/transformer/out/<빌드>` | D-11 실측: roblox-ts 는 `typeRoots` 에 `<tsconfig 폴더>/node_modules/@rbxts` 를 요구한다(`validateCompilerOptions.js`). 픽스처마다 루트 tsconfig 를 두는 것보다 한 파일이 덜 어지럽다 |
| 시험이 부르는 경로 | `"transform": "./packages/netweave-transformer"`(폴더 → `main`) | 이름으로 설치하면 아래 이름 문제가 시험 place 에도 들어온다 |
| `tools/exports.mjs` | macros 는 대조하지 않는다(머리 주석에 사유) | 이름이 런타임 것이 아니고 stub 에는 이름이 없다. 두 파일은 check-transformer 가 맞춘다 |

실측한 roblox-ts 3.0.0 동작:

- factory 는 `(program, entry, { ts })`. `entry` 는 plugins 항목에서 `after`, `afterDeclarations`, `type` 을 뺀 것이라 `transform`
  (과 `import`)이 들어 있다.
- `context.addDiagnostic` 은 TypeScript 내부 API(공개 d.ts 에 없음)다. roblox-ts 가 `ts.transformNodes` 의 diagnostics 를 읽는다.
  D-8 고정이 이것도 지킨다.
- transformer 가 하나라도 로드되면 roblox-ts 는 결과를 printer 로 다시 찍은 프로그램으로 검사한다. 바꾼 것이 없어도 원래 오류의
  **줄 번호가 다시 찍힌 텍스트 기준**이 된다(`typeerror/shared/b.ts:4` → `:3`, 빈 줄이 빠짐). Luau 출력은 같다. D-7 이 이것도 막는다.
- 파일마다 `getPreEmitDiagnostics` 를 불러 옵션·전역 진단을 파일 수만큼 되풀이한다. transformer 는 한 번씩만 낸다.
- 숨은 옵션 `--writeTransformedFiles` 는 transformer 가 하나 이상 로드됐을 때만 `<파일>.transformed.ts` 를 쓴다. (a) 의 증인이다.
- 주석 지시문 검사(`getCustomPreEmitDiagnostics`)는 roblox-ts 자기 검사 안에 있어, transformer 가 멈춘 빌드에서는 나오지 않는다.
  멈춘 원인을 고친 다음 빌드에서 나온다.
- lune 루프백은 스레드 오류 앞에 `runtime error: ` 를 붙인다(lune 의 것). (d) 의 기대값에 반영했다.

시험(`tools/check-transformer.mjs`, 검사 묶음의 `transformer-*`):

| 단계 | 확인 |
|---|---|
| build | 시작할 때 out 삭제, tsc(`noEmitOnError`), `main` 파일 존재 |
| load (a) | `plain` 을 transformer 유·무로: 둘 다 exit 0·출력 없음, 소스 3개 모두 `.transformed.ts`, Luau 3개 바이트 동일 |
| originals (b) | `typeerror`(두 파일에 오류), `mixed`(오류 + 다른 파일의 매크로): `// expect:` 줄마다 정확히 한 번, 그 밖 없음, transformer 없는 빌드와 문구 동일, Luau 안 씀. 매크로 인자 안의 오류(기준 5)는 Phase 2 에서 더할 자리를 주석으로 남김 |
| versions (c) | factory 직접 12가지(맞는 버전, TS 5.5.4, roblox-ts 3.0.1, 둘 다, roblox-ts 가 아닌 호출자, `type` checker·config·raw, 모르는 키, `rojo` 비문자열, `rojo` 문자열, ts 가 아닌 값): 예외 없음, 진단이 기대와 정확히 같음 |
| macros (e) | `macros` 를 transformer 로: exit≠0, 호출 줄에 진단 하나, Luau 안 씀 |
| absent-compile / -place / -play (d) | 같은 `macros` 를 transformer 없이 → rojo → 루프백: server·Alice·Bob 이 각각 한 번 `ReplicatedStorage.TS.schemas:3`(import 줄, `local TS` 다음 첫 문장)에서 stub 메시지로 멈춤, 그 뒤 print 없음 |

검사 묶음: 34 → 42단계, 41.2s·41.7s(transformer 단계 합 약 13s). 산출물(transformer out, `node_modules/@rbxts/netweave`,
`tests/transformer/out`, tarball)을 지운 상태에서 두 번 연속 exit 0.

음성 대조(각각 되돌린 뒤 `git status -s` 동일, `vendor --verify` 통과):

| 바꾼 것 | 결과 |
|---|---|
| `ROBLOX_TS` 를 3.0.1 로 | 실제 rbxtsc exit 1, `error TS netweave: … needs TypeScript 5.5.3 and roblox-ts 3.0.1 exactly, and this build runs … roblox-ts 3.0.0` → load 실패 |
| `TYPESCRIPT` 를 5.5.2 로 | 같은 진단으로 macros 실패(기대한 호출 진단 대신 버전 진단) |
| 모듈 로드 때 throw | rbxtsc 는 경고 `Transformer … was not found!` 만 내고 exit 0 → load·originals·versions·macros 실패 |
| D-7 보고 끔 | originals 실패(`b.ts:4` 0번, 다시 찍힌 `b.ts:3` 이 나옴) |
| D-7 두 번 보고 | originals 실패(`a.ts:2`, `b.ts:4` 각 2번) |
| macros 사용을 보고하지 않음 | macros 실패(exit 0 으로 빌드됨) |
| stub 이 오류를 내지 않음 | absent-play 실패(`schemas:6: attempt to call a nil value`) |
| stub 메시지 변경 | absent-play 실패 |
| stub 위치가 stub 안(level 1) | absent-play 실패(`…netweave.macros:19`) |
| 호출 때 오류(탐침 모양) | absent-play 실패(`schemas:6`, "before the first macro" 출력) |
| `files` 에서 `macros.luau` 제거 | pack 실패(`macros.luau is missing from the tarball`) |
| transformer 소스에 타입 오류 | transformer-build 실패, load·originals·versions·macros 는 "not run, because transformer-build failed". 직접 `load` 를 돌려도 `out is missing` |
| `macros.luau` 에 타입 오류 | luau-lsp-old, luau-lsp-new 둘 다 실패 |

패키지 이름 실측(보고만, 이름은 그대로): 임시 소비자(M0 소비자와 같은 tsconfig·rojo 배치, `typeRoots` 만 있고 `types` 없음)에
`npm pack` 한 transformer 를 `node_modules/@rbxts/netweave-transformer` 로 넣었다.

- rbxtsc 가 `error TS2688: Cannot find type definition file for 'netweave-transformer'` 로 **실패**한다. `typeRoots` 의 모든 폴더가
  암묵 타입 라이브러리이기 때문이다. 이 진단은 transformer 가 D-7 로 낸 것이다(없어도 roblox-ts 가 낸다).
- place 에는 `ReplicatedStorage.rbxts_include.node_modules.@rbxts.netweave-transformer` Folder 와 빈 `out` Folder 가 생긴다(rojo 는
  `.js` 를 무시).
- 패키지에 빈 `index.d.ts` 를 넣으면 빌드는 통과한다(place 의 빈 Folder 는 남는다). `@rbxts` 밖 이름(예: flamework 식
  `rbxts-transformer-netweave`)이면 빌드가 통과하고 place 에 아무것도 생기지 않는다.

Phase 2 에 넘길 것: 매크로 치환과 그때 `macroUses` 를 지원 목록과의 대조로 바꾸기, 매크로 인자 안 오류 픽스처(`originals`),
`import * as m` 처럼 모듈 자체를 값으로 쓰는 경우의 처리, transformer 가 원래 프로그램을 한 번 더 검사하는 비용(Phase 4 시간 기록).

### Phase 2 — 스키마 매크로
- [ ] D-5 대응표 확정, 타입 어휘를 `index.d.ts` 에 추가
- [ ] `nw.schema<T>()`, 표현 못 하는 타입의 타입 수준 거부(D-6)와 빌드 진단(X4)
- [ ] T5: M0 소비자의 스키마를 전부 타입으로 다시 쓰고, 서명이 `hand.luau` 와 같고 단언 수가 같음

### Phase 3 — 선언 자동 등록
- [ ] D-4 주입, X1~X3
- [ ] T6: 루프백에 "스크립트를 이름 순으로, 서버 패킷을 스크립트 시작 전에" 옵션. M0 의 Studio place(`tests/studio`)를
      그 옵션으로 돌리면 transformer 없이 실패하고 있으면 통과

### Phase 4 — 마무리
- [ ] 검사 묶음, 빌드 시간 기록(500·2000채널, transformer 유무)
- [ ] Studio 확인 M1-S1(사용자): 매크로로 쓴 place 가 왕복한다
- [ ] Result

## 7. Acceptance criteria

| # | 기준 |
|---|---|
| 1 | `pwsh scripts/check.ps1` exit 0 |
| 2 | 매크로 소비자의 서명이 `hand.luau` 와 바이트 단위로 같고, 루프백 단언 수가 M0 소비자와 같다 |
| 3 | D-5 표의 행마다 허용 시험 1건 이상, 표현 못 하는 타입마다 거부 시험 1건 이상(타입 수준인지 빌드 진단인지 표시) |
| 4 | X1~X4 마다 거부 시험, 표시한 줄에 진단이 정확히 하나 |
| 5 | 매크로 인자 안의 타입 오류가 transformer 를 켠 빌드에서도 보고된다(D-7) |
| 6 | transformer 없이 빌드한 소비자가 실행 첫 줄에서 D-3 의 오류로 실패한다 |
| 7 | S3 경쟁 재현 옵션에서 자동 등록이 없으면 실패, 있으면 통과. netweave 를 불러오지 않는 진입 스크립트의 출력은 transformer 유무와 같다 |
| 8 | 버전이 다르면 빌드가 진단으로 멈추고 필요한 버전을 말한다 |

## 8. Risks

| 위험 | 대응 |
|---|---|
| TS·roblox-ts 를 올리면 transformer 가 깨진다 | D-8 고정과 로드 시 검사. 올리는 것은 별도 작업 |
| 매크로가 손으로 쓴 것과 다른 코드를 낸다 | 서명 비교(기준 2). 출력은 공개 API 뿐(D-2) |
| 편집기와 빌드의 진단이 다르다 | 타입 먼저(D-6). 빌드 진단은 X1~X4 로 좁힌다 |
| 자동 등록이 시작 시간을 늘린다 | require 는 캐시된다. 선언 모듈 수와 시간을 Result 에 기록 |
| 생성 코드를 디버깅하기 어렵다 | 출력이 손으로 쓴 API 라 읽을 수 있다. 원래 위치를 진단에 쓴다 |

## 9. 확정한 결정

| 결정 | 답 | 날짜 |
|---|---|---|
| D-1 transformer 패키지 | 별도 | 2026-11-26 |
| D-4 선언 등록 | 자동. 수동 모드는 두지 않고, 필요가 생기면 설정으로 더한다 | 2026-11-26 |
| D-3 transformer 없이 빌드했을 때 | 실행 첫 줄에서 멈춘다 | 2026-11-26 |
| D-9 구현 언어 | TypeScript | 2026-11-26 |
| 패키지 이름 | `rbxts-transformer-netweave`(범위 밖, Phase 1 실측) | 2026-11-27 |
