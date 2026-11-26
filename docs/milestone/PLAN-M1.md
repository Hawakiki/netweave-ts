# PLAN-M1 — transformer: 타입으로 쓰는 스키마, 선언 자동 등록, 빌드 진단

**Status:** 진행 중. 결정은 2026-11-26 에 확정했다(§9).
**Depends on:** M0(`index.d.ts`, 검사 묶음, 루프백). M0 의 S2, S3 는 Studio 대기 중이며 S3 결과는 D-4 의 근거를 더한다.
**Blocks:** M2 (데코레이터는 이 transformer 위에 얹는다)

근거 표기: **[스파이크]** = `reports/spike/transformer/`(2026-11-23), **[M0]** = `PLAN-M0.md`. 표기가 없으면 설계 판단이다.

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

**D-1. 별도 패키지.** `@rbxts/netweave-transformer`(가칭, devDependency). 런타임 패키지는 Luau 와 `.d.ts` 로 남고, tarball 검사
(M0 기준 10)도 그대로다. flamework 와 같은 배치다.

**D-2. 출력은 손으로 쓸 수 있는 코드뿐이다.** 매크로는 `nw.types.*` 호출을 만들고, 숨은 런타임 API 를 부르지 않는다.
그래서 "같은 선언, 같은 서명"을 M0 의 `hand.luau` 로 검사할 수 있다 [스파이크: 서명 동일].

**D-3. transformer 가 없으면 실행 첫 줄에서 멈춘다.** roblox-ts 는 transformer 를 못 찾아도 경고만 낸다 [스파이크]. 매크로는
`@rbxts/netweave` 의 우리 Luau 파일(사본 밖, 예: `macros.luau`)에 stub 으로 있고, 불리면 "tsconfig plugins 에 transformer 를
넣으라"는 오류를 낸다. transformer 는 호출을 바꿔치기하므로 stub 은 실행되지 않는다.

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
transformer 가 원래 파일의 `getPreEmitDiagnostics` 를 직접 보고하고, 중복은 뺀다.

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
- [ ] T1 뼈대, tsconfig `plugins` 로 로드, D-8 버전 검사
- [ ] D-7 원래 진단 보고
- [ ] D-3 stub 과, transformer 없이 빌드한 소비자가 루프백 첫 줄에서 그 오류로 실패하는 시험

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
| 패키지 이름 | 가칭 `@rbxts/netweave-transformer`. 배포 전에 다시 묻는다 | — |
