# PLAN-M1 — transformer: 타입으로 쓰는 스키마, 선언 자동 등록, 빌드 진단

**Status:** 끝났다. M1-S1 은 2026-11-27 Studio 에서 통과(§10). 결정은 §9.
**Depends on:** M0(`index.d.ts`, 검사 묶음, 루프백). M0 의 S2, S3 는 2026-11-27 에 Studio 에서 통과했다 [M0 §10].
**Blocks:** M2 (데코레이터는 이 transformer 위에 얹는다)

근거 표기: **[스파이크]** = `reports/spike/transformer/`(2026-11-23), **[M0]** = `PLAN-M0.md`, **[Phase 1]** = §6 Phase 1 결과.
표기가 없으면 설계 판단이다.

---

## 1. Goal

roblox-ts 게임이 tsconfig 의 `plugins` 에 netweave transformer 를 넣으면:

1. 페이로드를 TS 타입으로 쓴다. `data: schema<Equip>()`(`import { schema } from "@rbxts/netweave/macros"`)가 손으로 쓴
   `t.struct({ ... })` 와 **같은 Luau** 가 되고,
   프로토콜 서명이 바이트 단위로 같다.
2. 선언 모듈을 빠뜨리거나 늦게 require 할 수 없다. 실행되는 모든 스크립트가 맨 처음 모든 선언 모듈을 require 한다.
3. 타입으로 막지 못하는 실수(서버 전용 위치의 namespace, 인코딩 없는 `number` 등)가 빌드 에러다.
4. (2026-11-27 더함) Luau 에서는 실행해야 드러나던 것을 빌드가 말한다: 선언보다 늦은 `nw.configure`, 한도를 넘을 수 있는
   unreliable 채널, 양 끝에서 쓰이지 않는 채널.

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
| T6 | 루프백의 S3 경쟁 재현(스크립트 순서, 먼저 도착한 패킷) | `tools/place.luau --race` |
| T7 | 검사 묶음 단계 | `scripts/check.ps1` |
| T8 | (Phase 4) Studio 확인 M1-S1 의 place | `tests/studio-macro/` |
| T9 | (Phase 4) 빌드 시간과 시작 비용 측정 | `tools/build-time.mjs` |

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
(2026-11-27, Phase 3) 같은 주입이 `nw.configure` 를 최상위에서 부르는 모듈을 선언 모듈보다 앞에 넣는다(N1). 그리고 주입은
전체 빌드에서만 옳다: `incremental` 은 빌드 오류로 막고, watch 는 낡은 스크립트를 경고한다(§6 Phase 3 의 P).

**D-5. 타입 어휘는 M0 의 `t.*` 와 1:1.** (2026-11-27 확정, §9) 사용은 `import nw from "@rbxts/netweave"` 와
`import { schema } from "@rbxts/netweave/macros"`. 표의 `t` 는 출력이 쓰는 `types` import 다.

| # | TS 표기 | 출력 |
|---|---|---|
| N1 | `nw.u8` `nw.u16` `nw.u32` `nw.u53` `nw.i8` `nw.i16` `nw.i32` `nw.i53` `nw.f32` `nw.f64` | `t.u8` … `t.f64` |
| N2 | `nw.u8<0, 9>`(열 폭 모두, 두 경계 모두) | `t.u8(0, 9)` |
| N3 | `nw.Quantized<0, 1, 0.25>` | `t.quantized(0, 1, 0.25)` |
| B1 | `boolean`(= `true \| false`, checker 가 구분하지 않음) | `t.boolean` |
| S1 | `string` | `t.string` |
| S2 | `nw.Str<1, 16>` | `t.string(1, 16)` |
| S3 | `nw.Str<1, 24, { utf8: true }>`, `{ charset: "%w_" }`, `{ pattern: "%a%d" }`, 조합 | `t.string(1, 24, { utf8 = true })` … |
| F1 | `buffer` / `nw.Buf<0, 16>` | `t.buffer` / `t.buffer(0, 16)` |
| V1 | `Vector2` `Vector3` `CFrame` `Color3`(전역 타입 그대로) | `t.vector2` `t.vector3` `t.cframe` `t.color3` |
| V2 | `nw.Vector2<C>` `nw.Vector3<C>` `nw.CFrame<C>`(C 는 N1~N3) | `t.vector2(C)` … |
| V3 | `nw.UnitVector3` / `nw.UnitVector3<C>` | `t.unitVector3` / `t.unitVector3(C)` |
| I1 | `Instance` | `t.instance` |
| I2 | 클래스 타입 `Part`, `Sound`(`Instances` 의 키) | `t.instance("Part")` |
| I3 | `Player` | `t.player` |
| L1 | 리터럴 `"v1"`, `42`, `true` | `t.literal("v1")` … |
| E1 | 문자열 리터럴 둘 이상의 union `"a" \| "b"` | `t.enum({ a = true, b = true })`(이름순) |
| E2 | `nw.Enum<"only">`(변형 하나, 또는 명시) | `t.enum({ only = true })` |
| O1 | `a?: T`, `T \| undefined` | `t.optional(T)` |
| O2 | `nw.Default<nw.u8, 5>`(필드에 `?` 없음: 값은 늘 있다) | `t.optional(t.u8, 5)` |
| A1 | `T[]`, `ReadonlyArray<T>` | `t.array(T)` |
| A2 | `nw.List<T, 3>` / `nw.List<T, 0, 4>` | `t.array(T, 3)` / `t.array(T, 0, 4)` |
| M1 | `Map<K, V>`, `ReadonlyMap<K, V>` / `Set<E>`, `ReadonlySet<E>` | `t.map(K, V)` / `t.set(E)` |
| R1 | interface, 객체 타입, 교차, 제네릭 인스턴스(다른 파일 포함) | `t.struct({ … })`(선언 순) |
| U1 | `{ tag: "a"; value: A } \| { tag: "b"; value: B }`(둘 이상) | `t.union({ a = A, b = B })`(태그순) |
| U2 | `nw.Union<{ a: A; b: B }>`(가지 하나도 됨) | 같음 |

정한 것과 이유:

- **페이로드 = `T`.** `schema<T>()` 는 `nw.Type<T>` 다. 표기 타입은 `number & { readonly [mark]?: Note<…> }` 처럼 선택적
  브랜드이고 `Note<D>` 는 `D` 를 쓰지 않는 빈 interface 라, 평범한 숫자·객체가 들어가고 어떤 두 표기도 서로 할당된다
  (`nw.u8` 값 → `nw.u16`, `number`). 범위는 타입이 아니라 원본처럼 `send` 와 수신 검사가 지킨다. 실측(임시 프로젝트):
  핸들러 값 `Trusted<Equip>` 을 `(e: Equip) => …` 에 넘기기, `PayloadOf<typeof S>` ↔ `Equip` 양방향, 다른 파일의 제네릭 interface.
- **경계 없는 것도 허용**(`string`, `buffer`, `T[]`, `nw.u8`): 원본이 허용한다.
- **`Player` 는 `t.player`**, 다른 클래스는 `t.instance("…")`. 클래스 타입을 바로 받는다: `t.instance("Sound")` 의 페이로드가
  이미 `Sound` 라 `nw.Instance<"Sound">` 는 같은 것을 두 번 쓰는 표기다.
- **enum·union 은 이름순으로 낸다**: checker 의 union 순서는 선언 순이 아니다. 원본이 어차피 정렬하므로 서명은 같다.
- **값이 필요한 것은 타입이 없다**: `t.instance("Part", { descendantOf: Workspace })` 는 그 필드만 `t.*` 로 쓰고 나머지는
  `schema<…>()` 로 둔 `t.struct` 에 섞는다(아래 대안 참고). 계산된 수(`2 / 254`)는 같은 double 의 십진 표기
  (`0.007874015748031496`)로 쓴다: JS 의 최단 표기를 Luau 가 같은 값으로 읽는다(lune 0.10.5 에서 `==` true, `tostring` 동일).
- **출력은 `t.*` 식 `as unknown as import("@rbxts/netweave").Type<T>`**: roblox-ts 는 바뀐 파일을 다시 찍어 새 프로그램으로
  검사하므로, 캐스트가 없으면 변수의 타입이 `t.*` 가 추론한 것으로 바뀌어 원래 없던 오류가 생길 수 있다(예: `ReadonlyMap`
  필드). `as` 는 Luau 에 남지 않는다.
- **import**: 파일에 `@rbxts/netweave` 의 `types` 값 import 가 있고 호출 자리에서 가려지지 않으면 그 이름을 쓰고, 없으면 파일의
  어느 식별자와도 겹치지 않는 이름으로 `import { types as … }` 를 macros import 자리에 넣는다. macros import 는 사라진다.

표현할 수 없는 것: 타입 수준(D-6, `schema<T extends nw.Schemable<Checked>, Checked = T>` 의 제약, 깊이 8)으로 `unknown`,
`never`, `undefined` 단독, 폭 없는 `number`, 숫자 union, 섞인 union, 태그 없는 객체 union, 인스턴스 클래스 union, 함수·메서드,
튜플, index signature, 빈 객체, 이름이 아닌 키, 스키마 없는 Roblox 타입(`UDim2` 등), 재귀(깊이 8 초과), 기본값 + `?`, 기본값의
기반이 리터럴·비원시, 경계 하나만, 리터럴이 아닌 경계, map 키(비원시·optional), 정확한 길이 없는 optional 배열, 제네릭 `T`.
빌드 진단(X4): 타입 인자 없음(문맥에서 추론된 것 포함), 최상위 `any`·`never`(어떤 제약도 만족한다), 타입 인자 둘(`Checked` 를 직접 줌),
template literal 타입, 그 밖에 타입 수준이 놓친 것(안전망).

**D-6. 진단은 타입이 먼저.** 편집기는 transformer 진단을 보지 못한다 [스파이크]. 그래서 규칙을 타입으로 쓸 수 있으면
`index.d.ts` 의 `Forbidden<"…">` 방식으로(예: `schema<T>` 의 `T` 를 검사하는 조건 타입 `nw.Schemable`) 두고, 위치·프로그램 전체를
봐야 하는 것만 transformer 진단으로 둔다:

| # | 빌드 진단 |
|---|---|
| X1 | 양쪽이 모두 불러오지 않는 위치(서버 전용, 클라이언트 전용)의 `nw.namespace` |
| X2 | 최상위가 아닌 `nw.namespace`(함수 안, 조건 안), 이름이 문자열 리터럴이 아님 |
| X3 | 같은 namespace 이름이 두 파일에 |
| X4 | 매크로에 타입 인자가 없음(문맥 추론 포함), 둘, 또는 타입 수준이 막지 못한 표현 불가(최상위 `any`·`never`, template literal) |
| N1 | (2026-11-27) `nw.configure` 가 선언보다 먼저 돌게 할 수 없는 배치 |
| N2 | (2026-11-27) 최대 패킷이 한도를 넘는 unreliable 채널 |
| N3 | (2026-11-27) 양 끝에서 쓰이지 않는 채널. 경고(설정 `unused`) |

X1~X3 와 N1~N3 의 정확한 규칙은 §6 Phase 3 의 표에 있다.

**D-7. 원래 타입 오류를 가리지 않는다.** roblox-ts 는 바뀐 프로그램만 진단하므로, 바뀐 식 안의 오류가 사라진다 [스파이크].
transformer 가 빌드를 멈출 때(자기 오류가 있거나 원래 프로그램에 오류가 있을 때)는 원래 프로그램 모든 파일의
`getPreEmitDiagnostics` 를 그대로, 같은 것은 한 번만 보고한다. 멈추지 않을 때는 보고하지 않는다(roblox-ts 가 보고한다). 바뀐
것이 없어도 필요하다: roblox-ts 는 transformer 가 있으면 다시 찍은 텍스트로 검사해 줄 번호가 어긋난다 [Phase 1].

**D-8. 버전 고정.** TypeScript 5.5.3, roblox-ts 3.0.0 과 정확히 맞을 때만 동작하고, 다르면 어느 버전이 필요한지 말하는
**진단**으로 빌드를 멈춘다(로드 중 예외는 roblox-ts 가 경고로 바꾸고 transformer 없이 빌드한다, Phase 0). 올리는 것은
별도 작업이다.

2026-11-28 결정: `@rbxts/netweave` 도 본다. 프로그램의 import 가 푼 파일의 `package.json` 버전이 transformer `package.json` 의 peer `^` 범위(prerelease 제외)에 없으면 같은 자리에서 진단으로 멈춘다. npm 은 라이브러리만 올리면 경고 뒤 어긋난 짝을 설치하므로, 0.1.0 에 있어야 나중에 라이브러리만 0.2 로 올린 프로젝트를 이 transformer 가 잡는다.

2026-11-29 정보용 검사(`tools/check-next.mjs`, 고친 것 없음, D-8 은 그대로): roblox-ts `next` = `3.0.0-dev-68648b0`(2026-10-01)와
그것이 고정한 TypeScript 5.9.3, compiler-types `3.0.0-types.0`(태그 `compiler-3.0.0`), @rbxts/types `1.0.963`. 출시 상태의
transformer 는 D-8 진단으로 빌드를 멈춘다. 사본의 버전 검사가 이 짝을 받게 하면 60단계 가운데 23 통과, 21 실패, 16 미실행이다.
- transformer 를 쓰는 rbxtsc 빌드가 모두 `TypeError: updateProgram is not a function` 로 죽는다. next 의 `compileFiles.js` 는
  watcher 의 새 메서드 `updateProgram(program)` 을 부르는데, `proxy.ts` 의 `wrap` 이 감싼 watcher 는 `service`·`updateFile` 만
  돌려준다. next 의 watcher 는 바뀌지 않은 파일의 버전을 원래 program 에서 가져오므로, proxy(후보 S)가 하던 일의 일부를 스스로 한다.
- 사본의 `proxyFor` 도 끄면(`--proxy off`) 56 통과, 4 실패. 타입 테스트 둘·변이, 소비자 빌드와 루프백, 매크로·핸들러 Luau 대조,
  `sizes` 는 통과해 출력 Luau 차이는 보이지 않았다. 남은 실패: `transformer-proxy`·`proxy-watch` 는 proxy 를 끈 탓이다.
  `transformer-versions` 는 검사가 사본의 `ts`(5.9.3)로 factory 를 불러 기대 문구의 5.5.3 과 어긋나는 것이라 transformer 문제가
  아니다. `transformer-watch` 는 실제 차이다: next 의 watch(`ProjectBuild` 로 다시 씀)는 선언 모듈을 더하면 두 스크립트도 다시
  컴파일해 새 import 가 들어가는데, transformer 는 3.0.0 의 규칙(파일이나 그 import 가 바뀔 때만 다시 컴파일)으로 "다시
  컴파일하지 않는다"는 P 경고를 낸다. next 가 어떤 규칙으로 그 파일을 고르는지는 확인하지 않았다.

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

Phase 2 에 넘길 것(Phase 2 에서 모두 처리, §6 Phase 2): 매크로 치환과 그때 `macroUses` 를 지원 목록과의 대조로 바꾸기, 매크로 인자 안 오류 픽스처(`originals`),
`import * as m` 처럼 모듈 자체를 값으로 쓰는 경우의 처리, transformer 가 원래 프로그램을 한 번 더 검사하는 비용(Phase 4 시간 기록).

### Phase 2 — 스키마 매크로
- [x] D-5 대응표 확정, 타입 어휘를 `index.d.ts` 에 추가
- [x] `schema<T>()`, 표현 못 하는 타입의 타입 수준 거부(D-6)와 빌드 진단(X4)
- [x] T5: M0 소비자의 스키마를 타입으로 다시 쓰고(값이 필요한 `Touch.part` 만 `t.*`), 서명이 `hand.luau` 와 같고 단언 수가 같음

결과(2026-11-27). 만든 것: transformer `src/{diagnostics,macros,schema}.ts`(index.ts 는 factory·버전·D-7 만),
`index.d.ts` 의 어휘와 `Fit`/`nw.Schemable`, `macros.d.ts` 의 제약, `tests/types/macros_{ok,reject}.ts`,
`tests/transformer/src/{generated,refused,argerror}`, `tests/consumer-macro/`, `tsconfig.consumer-macro.json`.

정한 것과 이유(D-5 의 것 밖):

| 항목 | 정한 것 | 이유 |
|---|---|---|
| 타입 수준 검사 | `schema<T extends nw.Schemable<Checked>, Checked = T>()`. `Fit<T>` 가 transformer 와 같은 순서로 걷고 자리마다 `Unfit<경로, 이유>`, 깊이 8 | `T extends F<T>` 는 TS2313(순환 제약). 기본값 둘째 인자는 순환이 아니다. 오류는 호출 자리 TS2344 `does not satisfy the constraint 'Forbidden<"schema<T>: inner.depth is a number without a width ...">'`. 깊이 8 은 재귀 타입을 TS2589 대신 우리 문장으로 멈추고, 경로를 캐시되지 않는 인자로 들고 다니지 않아(접두는 돌아오며 붙임) 일이 타입 수 × 깊이로 묶인다. 실측: M0 소비자 대비 types +3%, instantiations +6%, check time 같음(1.57s) |
| 타입으로 못 막는 것 | 최상위 `any`·`never`(어떤 제약도 만족), 타입 인자 없음(추론은 제약 실패 시 제약으로 대체돼 오류가 없음), 인자 둘, template literal 타입 → X4 | 타입 수준에서 template literal 을 리터럴과 가를 싼 방법이 없다 |
| X4 와 원래 오류 | 호출 안에 원래 진단이 이미 있으면 X4 를 내지 않는다 | 기준 4·5: 한 줄에 진단 하나. 타입 인자 안 오류(`NoSuchType`)는 TS 오류 하나로 보고된다 |
| 제네릭 `T` | 타입 수준(TS2344, 제약 없는 `T` 와 `T extends nw.u8` 모두) | 지연된 조건 타입에 `T` 를 맞출 수 없다. transformer 도 TypeParameter 를 거부하지만(안전망) 원래 오류가 있어 내지 않는다 |
| macros 사용 | 호출은 컴파일. 모듈 자체를 값으로(`import * as m` 의 `m`), 호출하지 않은 매크로(`m.schema` 포함), re-export, `export *`, 모르는 이름은 진단 | 치환 뒤에도 런타임에 stub 을 읽는다. `m.schema<T>()` 는 지원 |
| 대조 | transformer 가 `MACROS` 를 내보내고 `transformer-contract` 가 `macros.d.ts` 의 값 export 와 양방향 비교 | 선언만 있고 컴파일되지 않는 매크로는 stub 을 싣는다 |
| 생성 순서 | struct 필드는 선언 순, enum 변형·union 가지는 이름순 | checker 의 union 순서는 선언 순이 아니다(타입 id). 원본이 정렬하므로 서명은 같다 |
| T5 배치 | `tests/consumer-macro/src/shared/{schemas,net}.ts` 만 두고 나머지(게임·단언·`expected.json`·`hand.luau`)는 `tests/consumer` 것을 그대로. `rootDirs` 두 폴더, `exclude` 로 바뀌는 두 파일을 빼고, `paths` 의 `shared/*` 가 매크로 판을 먼저 찾는다 | 복사본이 없어 어긋날 수 없다. roblox-ts 는 `rootDirs` 를 공통 조상 아래로 써서(`out/consumer/...`, `out/consumer-macro/...`) Rojo 프로젝트가 두 모듈을 `ReplicatedStorage.TS` 에 따로 놓는다. `macro-compile` 이 바뀐 파일 = `exclude` = Rojo 배치를 맞춘다 |
| T5 의 transformer | `npm pack` 한 것을 `node_modules/rbxts-transformer-netweave` 에 풀고 tsconfig 는 이름으로 부른다 | 배포되는 꼴. tarball 은 `out/*` 와 package.json 만, 디스크와 바이트 동일 |
| T5 의 `t.*` | `Touch` 의 `t.struct` 와 `t.instance("Part", { descendantOf: Workspace })` 만(`tools/consumer.mjs` 의 `HAND`) | §9. `macro-hand` 가 바뀐 파일의 `types` 값 사용을 모두 찾아 목록과 양방향 대조 |
| 시험 기대 문구 | `// expect: netweave <문구 일부>` | Phase 1 은 문구 하나만 있었다 |
| mutate 범위 | 스키마 가드는 `only` 로 `macros_reject.ts`(또는 `macros_ok.ts`)만 검사 | 결과는 같고 조금 빠르다(31.5s → 27.7s). 대부분은 변이마다 새 프로그램을 만드는 비용이다 |

시험 목록(기준 3·4·5). [타입] = `tests/types`(TS 진단), [빌드] = transformer 진단.

| 무엇 | 어디 | 수 |
|---|---|---|
| D-5 행마다 허용(25행 N1~U2), 페이로드 = `T` | [타입] `macros_ok.ts`, [빌드] `generated/shared/macro.ts`(행마다 `// N1` 등, 단계가 25행 모두 있는지 확인) | 25 |
| 표현 못 하는 타입 거부 M1~M38, M15b: 폭 없는 number, 경로, unknown, 안의 any, undefined 단독, void, 함수, 메서드, 재귀, index signature, 빈 객체, 이름 아닌 키, 숫자 union, 섞인 union, 태그 없는 객체 union, 태그 외 키, string 태그, 인스턴스 클래스 union, datatype union, 튜플, UDim2, 기본값 + `?`, 폭 없는 기본값, 리터럴 아닌 기본값, 리터럴의 기본값, 경계 하나, number 경계, number step, boolean 옵션, `nw.Enum<string>`, number 성분, 객체 map 키, optional 키, Vector3 set, 길이 없는 optional 배열, 범위 길이 optional 배열, 배열 원소, 제네릭 T, struct 안 unknown | [타입] `macros_reject.ts` | 39 |
| X4a~X4j, X4l~X4n: 문맥 추론, 인자 없음, 최상위 any, never, 인자 둘, template literal(최상위·경로), 호출 안 한 매크로, 모듈 값, `m.schema` 값, re-export 둘, `export *` | [빌드] `refused/` | 13 |
| X4k 제약 있는 제네릭 | [타입] `refused/`(TS2344 하나, X4 없음) | 1 |
| 기준 5: `schema<{ a: NoSuchType }>()`(TS2304), `schema<nw.u8<0, "nine">>()`(TS2344, transformer 는 컴파일할 수 있는 것) | [빌드] `originals` 의 `argerror`(앞에 printer 가 지우는 빈 줄·주석) | 2 |

Phase 1 시험의 변경: `macros` 픽스처는 `schema<nw.u8>()`(Phase 1 의 `schema<number>()` 는 이제 타입 오류). (e) `macros` 는
"transformer 가 있으면 빌드되고 Luau 에 stub import 가 없다"로, `mixed` 의 매크로 진단은 X4(인자 없음)로 바꿨다. load·versions·
absent 는 그대로 통과한다.

생성 코드 비교(`transformer-generated`): `macro.ts` 와 손으로 쓴 `hand.ts` 의 Luau 가 주석을 뺀 97줄 모두 같다. 다른 곳은
주석뿐이다(roblox-ts 가 TS 주석을 옮긴다). 그 밖의 파일은 import 확인: `t` 재사용(macro, `import * as macros` 의 whole),
새 이름(`netweaveTypes` 가 이미 있는 fresh → `netweaveTypes1`, 함수 안에서 `t` 가 가려진 shadow → `netweaveTypes`).
`macro.transformed.ts` 에 `as unknown as import("@rbxts/netweave").Type<Equip>` 가 남는다.

T5: `consumer-macro-play` server 157·Alice 65·Bob 38(260), `consumer-macro-signature` 29426 bytes·42 channels·hash 1159572635,
`hand.luau` 와 바이트 동일.

검사 묶음: 42 → 51단계(`transformer-contract`, `-generated`, `-refused`, `consumer-macro-{pack,hand,compile,place,play,signature}`).
산출물(transformer out, `node_modules/@rbxts/netweave`, `node_modules/rbxts-transformer-netweave`, 시험·소비자 out/include,
place, tarball)을 지운 상태에서 83.8s, 이어서 83.8s, 83.0s, 모두 exit 0. 늘어난 시간의 대부분은 `types-mutate`(HEAD 의 50 가드
9.6s → 82 가드 27s, 같은 기계에서 잼)와 transformer 단계(Phase 1 약 13s → 26.5s)다. stylua·luau-lsp 대상은 그대로(새 Luau 없음).

음성 대조(각각 되돌린 뒤 `git status -s` 동일, `vendor --verify` 통과):

| 바꾼 것 | 결과 |
|---|---|
| 출력의 범위 하나(`u8(10, 20)` → `u8(10, 21)`) | `macro-signature` 실패(`u8In ... max=21` vs `max=20`, 29426 bytes 양쪽). 다른 바꿈(`u8` 최대를 모두 255)은 그보다 앞서 `macro-play` 의 reject 단언 7개가 실패, `generated` 도 실패 |
| struct 필드 하나 빠뜨림(필드가 둘 이상이면 첫 필드) | `macro-play` 실패(Bob 이 hello 를 못 보냄, 0 assertions) |
| optional 을 optional 아닌 것으로 | `macro-play` 실패(23 failures, 서명 불일치) |
| 타입 수준 거부 하나 제거(폭 없는 number) | types 실패(M1, M2, M36 진단 없음) |
| X4 끔 | `refused` 실패(X4a~X4g 0번) |
| D-7 의 원래 진단 보고 끔 | `originals` 실패(다시 찍힌 줄 `b.ts:3` 등) |
| `macros.d.ts` 에 `other()` 추가 | `contract` 실패(`macros.d.ts declares other, which the transformer does not compile`) |
| consumer-macro 의 `spend` 를 `nw.types.u16` 로 | `macro-hand` 실패(`net.ts:23 writes types.u16 in combat, which is not listed`) |
| consumer-macro 를 transformer 없이 | `macro-compile` 실패(`net.luau imports the stub`). 직접 rbxtsc·rojo·lune 으로 돌리면 server·Alice·Bob 이 `ReplicatedStorage.TS.net:4`(macros import 줄)에서 stub 메시지로 멈춤 |
| transformer 소스 타입 오류 | `transformer-build` 실패 → `macro-pack` "out is missing", `macro-compile` "rbxts-transformer-netweave is missing", `check.ps1 -Only consumer-macro-signature` 는 6 단계 "not run" |

`index.d.ts`·`tests/types` 변경: 어휘 22개 이름(`nw.u8`…`nw.f64`, `Quantized`, `Str`, `Buf`, `Vector2`, `Vector3`, `UnitVector3`,
`CFrame`, `List`, `Default`, `Enum`, `Union`, `Schemable`), 비공개 `Note`/`Mark`/`Fallback`/`Known`/`Fit…`. namespace 안의
`Vector2`/`Vector3`/`CFrame` 가 전역을 가리므로 `types.vector2` 등의 선언은 `GlobalVector2` 등으로 바꿨다(같은 타입).
기존 타입은 느슨해지지 않았다(기존 153 거부, 50 가드, `names`, consumer 그대로 통과). `tests/types/tsconfig.json` 에
`@rbxts/netweave/macros` 경로를 더했다. `.gitignore` 에 `/tests/consumer-macro/{include,out}/` 를 더했다.

발견한 원본 결함·문서 모순: 없음. 참고로 `t.player` 와 `t.instance("Player")` 는 같은 서술자(`class = "Player"`)다.

남은 불확실성: 타입 수준 `Fit` 은 checker 의 표현에 기대는 부분이 있다(빈 interface 의 독립 변성, `keyof` 로 브랜드 찾기,
`"length" extends keyof T` 로 튜플 가르기). TS 5.5.3 고정(D-8)이 지킨다. 같은 struct 가 같은 타입으로 다시 나오면 transformer 는
"recursive" 로, 타입 수준은 깊이 8 로 거부하는데, 재귀가 아닌 깊은 struct(9층 이상)도 거부된다. Studio 확인(M1-S1)은 Phase 4.

Phase 3 에 넘길 것: X1~X3 는 `macros.ts` 와 같은 자리(프로그램 전체를 한 번 보는 `compileMacros` 옆)에 두면 된다. 자동 등록은
파일을 바꾸므로 `FilePlan` 에 import 주입을 더한다. 시험은 `// expect: netweave <문구>` 와 `refused` 꼴을 쓴다.

### Phase 3 — 선언 자동 등록과 빌드 시점 검사
- [x] D-4 주입, X1~X3
- [x] T6: 루프백에 "스크립트를 이름 순으로, 서버 패킷을 스크립트 시작 전에" 옵션. M0 의 Studio place(`tests/studio`)를
      그 옵션으로 돌리면 transformer 없이 실패하고 있으면 통과
- [x] (2026-11-27 더함) N1 configure 먼저, N2 unreliable 크기 한도를 빌드에서, N3 안 쓰는 채널, P 부분 컴파일

결과(2026-11-27). 만든 것: transformer `src/{program,places,declarations,sizes,static,limits,unused}.ts`(index.ts 는 설정·연결,
diagnostics.ts 에 경고 범주, macros.ts 는 컴파일한 호출의 식을 내보냄), `tools/place.luau` 의 `--race`,
`tests/transformer/src/{declared,limits,unused,wire}` 와 `plain/client/loading.client.ts`, `tools/check-transformer.mjs` 의 단계 12개.
규칙은 구현 전에 초안으로 묻고 2026-11-27 에 승인받았다(§9).

**구현 전에 읽고 잰 것**(임시 프로젝트, roblox-ts 3.0.0):

| 확인 | 결과 | 영향 |
|---|---|---|
| 경고 범주 | transformer 가 `DiagnosticCategory.Warning` 을 내면 `file:line - warning TS netweave: …` 로 찍히고 exit 0, Luau 도 쓴다. `Message` 도 같다. `Suggestion` 은 rbxtsc 가 `Debug Failure` 로 죽는다 | N3 은 경고. Suggestion 은 쓰지 않는다 |
| 부분 컴파일 | `"incremental": true`(roblox-ts 템플릿 기본값)의 두 번째 빌드부터, 그리고 `rbxtsc -w` 는 **바뀐 파일과 그것을 import 하는 파일만** transformer 와 컴파일에 넣는다. 실측: 선언 모듈 `extra.ts` 를 더하고 `main.client.ts` 만 import → 그 둘만 변환되고 `a.client.ts`, `main.server.ts` 는 그대로. factory 는 매번 전체 프로그램을 받고(바뀐 것이 없어도 불린다) 어느 파일이 이번에 컴파일되는지는 알 수 없다: `ts.transformNodes` 의 인자이고, `ts` 의 export 는 getter 라 가로챌 수도 없다 | 주입은 "전체를 보고 정한 것을 파일마다 넣는" 것이라 건너뛴 진입 스크립트는 옛 등록을 갖는다. P |
| 원본의 서버 전용 선언 | `Namespace.declare` 가 `ServerScriptService.`/`ServerStorage.` 아래 모듈의 선언을 실행 때 오류로 막는다(`debug.info(2, "s")`). 클라이언트 전용 위치는 막지 않는다 | X1 은 같은 규칙을 빌드로 당기고 클라이언트 쪽과 스크립트를 더한다 |
| 원본의 크기 검사 | 선언 때는 unreliable 한도를 보지 않는다. `Ir.lower` 가 스키마마다 상한 `maxSize` 를 만들어(`codec/Ir.luau` 의 `ceiling`) 수신 쪽 길이 검사(`Batch.read`)와 `maxBytes` 선언 검증(`Channel.make`)에 쓴다. unreliable 은 **보낼 때마다** 실제 패킷 길이를 본다: `Outbound.pushUnreliable` 이 `1(버전) + varint(채널 id) + [길이 varint] + [인스턴스 수 varint] + payload` 를 `min(limits.unreliableBytes, 908)` 과 비교해, 넘으면 보내지 않고 `send` 단계 거부로 보고한다 | N2 는 같은 식의 최댓값을 빌드에서 계산한다. `maxSize`·framing·instances 는 `nw.signature()` 가 채널마다 찍으므로(`data=counted/nil/201/0:`) 공개 API 만으로 대조한다 |
| `maxSize` 는 상한 | `t.map(k, v)` 는 길이 인자가 없어 늘 65535 항목으로 계산된다(`t.map(t.boolean, t.u8)` 도 131072 바이트). 경계 없는 `string`·`buffer`·`T[]` 도 65535 | 그대로면 unreliable 채널의 map/set 은 무조건 오류다. N2 는 map 항목 수를 키가 가질 수 있는 값의 수로 줄여서 판단한다. 런타임 대조는 줄이기 전 값으로 한다 |
| 주입한 import | `import "../shared/net"`(side-effect, 상대 경로)를 스크립트 맨 위에 넣으면 roblox-ts 가 `local TS = …` 바로 다음 줄에 `TS.import(script, game:GetService("ReplicatedStorage"), "TS", "net")` 를 낸다. `rootDirs` 두 폴더 사이의 상대 경로도 된다(매크로 소비자) | D-4 의 주입 꼴. 출력은 손으로 쓸 수 있는 import 뿐이다(D-2) |
| roblox-ts 의 메서드 | 호출하지 않은 메서드 참조(`x.client.ping.send` 를 값으로)는 roblox-ts 가 `Cannot index a method without calling it!` 로 막는다 | N3 에서 "메서드를 값으로 꺼냄"은 생길 수 없다. 채널을 값으로 두는 것만 추적 불가 사용이다 |

**규칙**(오류는 빌드를 멈추고 경고는 멈추지 않는다. 한 호출·한 채널에 진단은 하나):

| # | 무엇 | 범주 |
|---|---|---|
| X1 | 한쪽만 불러오는 위치(rojo 해석이 Server 또는 Client)의 모듈, 또는 스크립트(`*.server.ts`, `*.client.ts`)에서 선언한 namespace | 오류 |
| X2 | 모듈이 로드될 때 무조건 실행되지 않는 `nw.namespace`(함수·블록·조건·`&&`/`\|\|`/`??`/`?:` 안), 문자열 리터럴이 아닌 이름, 호출하지 않고 값으로 쓴 `nw.namespace` | 오류 |
| X3 | 같은 이름의 namespace 가 둘(다른 파일이든 같은 파일이든). 양쪽 모두에, 상대 위치를 적어 | 오류 |
| N1a | 같은 위치 종류(공용·서버 전용·클라이언트 전용)에 configure 모듈이 둘. 경로순으로 둘째부터 | 오류 |
| N1b | 스크립트 최상위의 `nw.configure` | 오류 |
| N1c | configure 모듈이 (간접으로라도) 선언 모듈을 import 함, 또는 같은 파일에서 `nw.namespace` 뒤에 configure | 오류 |
| N2 | `unreliable: true` 인 `intent`·`signal`·`state`·`event` 의 최대 패킷이 보내는 쪽의 한도를 넘음 | 오류 |
| N3a | 채널을 아무도 쓰지 않음 | `unused` |
| N3b | 보내기만 함(`send`/`publish`/`broadcast`/`invoke` 는 있고 `listen`/`handle` 이 없음). `replicate` 는 `listen` 이 없으면 | `unused` |
| N3c | `listen`/`handle` 이 모두 그 뷰가 돌 수 없는 쪽의 코드에만 있음(서버 전용 위치에서 `x.client.pong.listen`) | `unused` |
| N3d | 듣기만 하고 보내는 호출이 없음. store 가 보내는 `replicate` 는 해당 없음 | `unused` |
| P | `incremental`(또는 `composite`)이 켜져 있고 주입할 것이 있음 | 오류 |
| P | 같은 프로세스의 뒤 빌드에서, 등록이 바뀌었는데 다시 컴파일되지 않을 스크립트 | 경고 |

설정 키는 하나 늘었다: `"unused": "off" | "warn" | "error"`(기본 `"warn"`). `"rojo"` 는 Phase 1 에서 잡아 둔 자리를 이제 읽는다.

**정한 것과 이유:**

| 항목 | 정한 것 | 이유 |
|---|---|---|
| rojo-resolver 에 의존하는 방법 | package.json 에 적지 않는다. `@roblox-ts/rojo-resolver` 와 `@roblox-ts/path-translator` 를 **factory 를 부른 roblox-ts 의 위치에서** `require.resolve(…, { paths })` 로 불러온다(D-8 이 버전을 확인한 바로 그 파일) | roblox-ts 3.0.0 이 둘을 `=1.1.0` 으로 고정하므로 roblox-ts 를 고정한 것이 이것도 고정한다. 자기 사본을 가지면 빌드가 쓰는 것과 어긋날 수 있고 새 의존성이 된다. 출력 경로도 roblox-ts 와 같은 식(`findAncestorDir([commonSourceDirectory, …rootDirs])`, `PathTranslator`)으로 구한다 |
| Rojo 프로젝트 찾기 | plugin 항목의 `"rojo"`(tsconfig 폴더 기준), 없으면 tsconfig 폴더의 `default.project.json`(roblox-ts 의 `findRojoConfigFilePath`). 선언·configure 가 하나도 없는 프로그램은 찾지 않는다 | transformer 는 `rbxtsc --rojo` 를 전달받지 못한다. 못 찾거나 없는 파일이면 오류: X1 을 조용히 건너뛰는 것보다 낫다 |
| 주입의 꼴 | netweave 를 불러오는 스크립트의 **첫 문장들**로 `import "<상대 경로>"` 를 `[공용 configure, 그 쪽 configure, 선언 모듈(경로순)…]` 로. 스크립트의 쪽은 파일 이름(`.server.`/`.client.`) | 어느 스크립트가 먼저 돌든, 그 스크립트가 처음 양보하기 전에 설정과 모든 선언이 끝난다. 이미 import 한 모듈을 한 번 더 넣어도 require 는 캐시된다 |
| "netweave 를 불러온다" | 스크립트에서 값 import(재수출 포함)를 따라간 닫힘 안에 `@rbxts/netweave`(하위 경로 포함)를 값으로 import 하는 파일이 있음. `import type` 과 `type` 이름뿐인 import 는 따라가지 않는다 | 타입 전용 import 는 Luau 에 남지 않는다. 값 import 인데 타입으로만 쓰여 roblox-ts 가 지우는 경우는 "불러온다"로 친다: 그 스크립트가 선언을 한 번 더 불러올 뿐 위험은 없다 |
| X2 의 "최상위" | 호출에서 파일까지 올라가며 함수·클래스·블록·`if`·반복·`switch`·`try`·`?:`·단락 연산자를 만나지 않음 | "모듈 로드 때 무조건 실행"을 문법으로 말한 것. `export const x = wrap(nw.namespace(…))` 는 통과한다 |
| X2 의 값 참조 | `nw.namespace` 를 호출하지 않고 쓰면 오류 | 넘겨받은 쪽이 어디서 선언할지 빌드가 볼 수 없다. D-4 의 보장에 구멍이 된다 |
| X2 의 탈출구 | `nw["namespace"](…)`(키로 접근)는 따라가지 않는다 | 런타임의 거부를 시험하려면 빌드가 못 보는 선언이 필요하다(소비자의 `declareAnother`, `hidden`). 실수로 쓰이지 않는 꼴이다. 문서화하지 않는다 |
| N1 의 위치 종류 | 공용 하나 + 쪽마다 전용 하나. 공용 → 전용 순 | `nw.configure` 는 준 것만 바꾸므로 "공통 설정에 서버만의 한도를 덧씀"이 그대로 된다(`pendingPerBatch` 는 서버 전용 한도다). 같은 종류에 둘이면 순서를 정할 근거가 없다 |
| N1 의 최상위 아닌 호출 | 보지 않는다 | 실행 중 조정은 원본이 허용하는 사용이다(§9). `declared` 픽스처의 `quieter()` 가 진단 없음을 확인한다 |
| N2 의 "정적" | `schema<T>()`, `t.*` 식(인자는 숫자 리터럴·상수 산술(`2 / 254`)·리터럴 타입인 이름), 그런 것의 `const`(import 를 건너서도). `unreliable` 은 `true`/`false` 키워드나 그 `const`. 채널 표와 채널 명세에 spread·계산 키가 있으면 모름 | 소비자의 `t.quantized(-1, 1, 2 / 254)` 를 읽으려면 상수 산술이 필요했다(JS 와 Luau 의 double 연산이 같다). 모르면 건너뛴다: 런타임이 보낼 때마다 여전히 본다 |
| N2 의 id | 프로그램의 모든 최상위 선언 채널을 바이트순(= 코드포인트순)으로 정렬한 순위. 읽지 못한 선언이 있으면 하한이라고 표시 | 원본이 `table.sort` 로 번호를 매긴다. 128번째 채널부터 id 가 2바이트다. 하한을 쓰면 거짓 경보가 없다 |
| N2 의 map | 판단에는 항목 수를 `min(65535, 키의 값 수)` 로(boolean 2, enum n, 정수 범위 max-min+1, quantized 단계 수+1) | 원본 상한은 map 을 늘 65535 항목으로 본다. 그대로면 `Map<"a" \| "b", u8>` 도 unreliable 에 못 쓴다 |
| N2 의 인스턴스 수 varint | union 이 없으면 최대 인스턴스 수의 varint, 있으면 1바이트 | 바이트가 최대인 가지와 인스턴스가 최대인 가지가 다를 수 있다. 하한을 쓰면 1바이트 덜 잡을 뿐 거짓 경보가 없다 |
| N2 의 한도 | 보내는 쪽(`intent`·`signal` 은 클라이언트, `state`·`event` 는 서버)의 configure 호출을 순서대로 읽어 마지막 `limits.unreliableBytes`. 읽을 수 없는 꼴(리터럴 아님, spread)이 나오면 908 로 되돌린다 | 한도는 쪽마다 따로다. 모르면 908: 원본이 908 위로는 못 올리게 하므로 거짓 경보가 없다. 함수 안의 configure 가 나중에 한도를 올리면 거짓 경보가 될 수 있다(남은 불확실성) |
| N3 의 추적 | `const x = nw.namespace("이름", { 리터럴 표 })` 만. `x`(import 별칭, `import * as m` 의 `m.x` 포함)의 모든 참조가 `x.server.<키>.<메서드>(…)`/`x.client.…` 꼴인지 본다. 그 밖(값으로 넘김·저장, 구조 분해, 계산 키, 재수출, `x.name`·`x.channels`)은 그 채널 또는 namespace 전체를 "쓰임"으로 | 거짓 경보가 없는 쪽으로. 이름 없이 선언했거나 표에 spread 가 있으면 통째로 건너뛴다 |
| N3 의 쪽 | 서버 전용·클라이언트 전용 위치의 파일은 그 쪽. 공용 위치면 그 파일을 불러오는 스크립트들의 쪽. 어느 스크립트도 불러오지 않으면 양쪽 | 불러오는 스크립트가 없는 모듈은 빌드가 못 보는 방법으로 불릴 수 있다 |
| N3 의 범주와 D-7 | 경고는 빌드가 멈추지 않을 때도 낸다(roblox-ts 는 모르는 진단이다). 멈출 때는 원래 진단과 함께 | D-7 의 "멈추지 않으면 보고하지 않는다"는 원래 프로그램의 진단 이야기다 |
| P 의 범위 | `incremental` 오류는 주입할 것이 있을 때만. 추적은 프로젝트(tsconfig 폴더)별 메모리: 스크립트가 변환을 지날 때마다 받은 등록을 적고, 다음 호출에서 등록이 달라졌는데 그 스크립트와 그것이 import 하는 파일(타입 포함)의 글자가 하나도 안 바뀌었으면 경고 | netweave 를 아직 안 쓰는 프로젝트를 막을 이유가 없다. 글자가 바뀐 파일과 그 import 자는 roblox-ts 가 다시 컴파일한다. 글자를 안 바꾸고 다시 저장하면 한 번 더 경고가 나오고 그 뒤 사라진다 |
| T6 의 재현 | `--race`: 클라이언트가 게임에 들어온 상태(Player, 서버가 만든 remote)에서 서버만 3프레임 돌려 패킷을 remote 에 쌓고, 클라이언트 스크립트를 이름순으로 시작하며, 쌓인 것은 `Connect` 안이 아니라 **스크립트가 양보하거나 끝난 뒤**에 전달한다 | `Connect` 안에서 바로 전달하면 `require(netweave)` 도중에 봉인돼 스크립트가 하나뿐인 게임도 진다. 원본의 설명("require 와 선언 사이에 양보가 있으면 진다")과 엔진의 deferred 신호에 맞춘 것이 "스크립트 사이"다. 옵션이 없으면 실행기 동작은 전과 같다 |
| T6 의 변형 빌드 | `tests/studio/src` 를 그대로 transformer 와 함께 `tests/transformer/out/race` 로 | `tests/studio/studio.rbxl`(사용자가 Studio 에서 열 것)과 그 빌드는 건드리지 않는다. transformer 없는 쪽은 그 `studio.rbxl` 을 그대로 쓴다 |
| 소비자 | `tests/consumer-macro/src/shared/net.ts`: `declareAnother` 는 `nw["namespace"]`, `world.heavy` 는 `unreliable: unread(true)`. `tests/consumer/src/server/main.server.ts`(두 소비자가 함께 씀): `hidden` 선언을 `nw["namespace"]` 로 | 게임이 일부러 X2·N2 를 어겨 런타임의 거부를 본다. 런타임 동작·서명·단언 260개는 그대로다. N3 은 소비자에서 경고가 없다(`combat` 은 `combat.channels` 등으로 값으로 쓰여 통째로 "쓰임") |
| 크기 대조 | transformer 가 `channelSizes(ts, program)` 을 내보내고, `sizes` 단계가 세 게임(소비자, 매크로 소비자, `wire`)의 프로그램에 불러 얻은 값을 재생이 남긴 `signature.txt` 의 `framing/fixedSize/maxSize/instances` 와 채널마다 맞춘다. id 도 | 런타임 값은 공개 API(`nw.signature()`)가 찍은 것이다. 소비자 두 개는 이미 도는 재생의 산출물을 다시 쓴다(새 빌드 없음) |
| 패킷 길이 대조 | 실행기가 쪽마다 unreliable remote 에 올린 가장 긴 패킷을 찍고(`sent unreliable packets up to N bytes`), `wire-play` 가 빌드의 계산값과 맞춘다 | `1 + varint(id) + 틀` 은 `signature` 에 없다. 한도와 정확히 같은 200바이트 채널 둘이 실제로 200바이트로 건너간다 |

**시험 목록**(기준 4·7). [빌드] = rbxtsc 를 돌려 진단을 줄 단위로 대조, [재생] = lune 루프백, [직접] = factory 를 직접 부름.

| 무엇 | 어디 | 수 |
|---|---|---|
| X1(서버 전용 모듈, 클라이언트 전용 모듈, 스크립트), X2(함수, 조건, 이름, 값 참조), X3(두 파일 각각), N1a, N1b, N1c(선언을 import, namespace 뒤) | [빌드] `declared` | 13 |
| 진단 없음: 함수 안의 `nw.configure`, 올바른 선언·configure 모듈 | [빌드] `declared`(표시 없는 줄에 진단이 있으면 실패) | — |
| N2: 908 을 1 넘음(909), 서버 한도 50 을 1 넘음(51, 매크로 스키마), 고정 크기 62, 경계 없는 배열, 경계 없는 string(매크로), 값 수가 많은 키의 map | [빌드] `limits` | 6 |
| N2 진단 없음: 정확히 908, 정확히 50, 고정 27, `t.map(t.boolean, …)`, `Map<"a"\|"b"\|"c", …>`, unreliable 아님, `unreliable` 을 못 읽음, 스키마를 못 읽음 | [빌드] `limits` | 8 |
| N3a, N3b(event·query·replicate), N3c(서버 코드의 client 뷰, 클라이언트 코드의 server 뷰), N3d | [빌드] `unused`(경고 범주, exit 0, Luau 를 씀) | 7 |
| N3 진단 없음: 양쪽에서 쓰임 4(하나는 `import * as net` 으로), store 가 보내는 `replicate` 에 `listen` 만, 스크립트가 불러오지 않는 모듈의 사용, 채널을 값으로 넘김·다른 이름에 둠, namespace 를 값으로·뷰를 값으로·구조 분해·계산 키·재수출, spread 표, 이름 없는 선언 | [빌드] `unused` | 16 채널 |
| `"unused": "error"` 는 같은 7개를 오류로, `"off"` 는 0개. 틀린 값은 설정 오류 | [직접] `unused`, `versions` | 3 |
| 기준 7: netweave 를 불러오지 않는 스크립트와 모든 모듈은 transformer 없는 빌드와 바이트 동일, 불러오는 스크립트 둘은 `local TS` 다음에 선언 모듈 require 한 줄이 더 있을 뿐 | [빌드] `load` | 4 파일 |
| D-4·N1: 어느 파일도 import 하지 않는 설정 모듈과 선언 모듈이, 모든 스크립트에서 먼저 로드됨(로드 순서, 선언 시점의 `queueCapacity`, 양쪽 프로토콜에 그 namespace) | [재생] `wire-play` | 단언 25 |
| N2: 한도(200)와 같은 길이의 unreliable 패킷이 양방향으로 건너가고, 실제 길이가 빌드의 계산과 같음 | [재생] `wire-play` | 2 채널 |
| N2: 계산값 = 런타임 값 | `sizes` | 114 채널, 145 layout |
| T6: 지는 순서에서 transformer 있으면 통과(단언 24), 없으면 두 클라이언트가 "declared after the protocol was sealed" | [재생] `race-play`, `race-bare` | 쌍 |
| P: 전체 빌드 → 선언 모듈 추가(일부만 컴파일) → 빈 빌드 → 남은 스크립트 저장 → 빈 빌드 → incremental | [직접] `partial` | 6 |
| 설정: `rojo` 없는 파일, 찾을 프로젝트 없음, `unused` 값 | [직접] `versions` | 15(전 12) |

`sizes` 가 맞춘 layout 은 소비자 56(42 채널), 매크로 소비자 56(42), `wire` 33(30): `wire` 의 `shapes` namespace 는 layout 이 갈리는 모양마다
채널 하나다(요소마다 flag 를 갖는 가변 배열, 고정 길이 배열의 flag 펼침, optional 배열, enum 키 map, set, 크기가 다른 union 과 같은 union,
optional struct, 성분 있는 cframe, 양자화 방향, u53/i53 의 좁힘, 고정 길이 string, 인스턴스 배열, 중첩 배열, 기본값, query 의 args·returns,
replicate 의 subject·data, 그리고 같은 것들의 매크로 표기 7개).

Phase 1·2 시험의 변경: 모든 빌드가 plugin 항목에 `rojo` 를 준다(빌드마다 프로젝트 파일을 쓰므로). `load` 는 "바이트 동일"에서 기준 7 로,
`versions` 는 `rojo` 자리 확인 1건을 3건으로. `tsconfig.consumer-macro.json` 에 `"rojo"`. 표시 주석에 `// warn: netweave <문구>` 가 생겼다.

**검사 묶음:** 51 → 63단계. 같은 기계에서 변경 전 71.1초 → 변경 후 산출물(transformer out, 설치본 둘, 시험·소비자 out/include,
place, tarball)을 지운 상태에서 107.4초, 이어서 105.4초, 105.1초, 모두 exit 0. 새 단계 12개의 합이 21.5초다(rbxtsc 5번: `declared`·
`limits` 각 2.2초, `unused` 3.5초, `wire`·`race` 컴파일 각 2.7초. `partial` 3.1초, `sizes` 2.3초, rojo·lune 은 각 0.4~1.1초). 기존 51단계는
71.5 → 83.8초로 재졌는데, transformer 와 무관한 단계도 같이 느려져(`types-mutate` 23.2 → 26.7초, `types` 1.4 → 1.8초) 일부는 기계 상태다.
transformer 를 거치는 기존 단계가 늘어난 것은 합쳐 4~5초다(`build` +0.5, `load` +0.7, `originals` +1.5, `versions` +0.7, `macros` +0.4,
`consumer-macro-compile` +0.8: 빌드마다 프로그램 전체를 한 번 더 읽고 rojo 를 해석한다).
다시 쓴 산출물: `sizes` 는 두 소비자의 재생이 남긴 `signature.txt`, `race-bare` 는 `studio-place` 의 `studio.rbxl`(새 빌드 없음).

**음성 대조**(`scratchpad/m1p3/neg.mjs`. 각각 한 곳을 바꿔 해당 단계의 exit ≠ 0 을 확인하고 되돌림. 끝난 뒤 `git status -s` 동일,
`vendor --verify` 통과):

| 바꾼 것 | 결과 |
|---|---|
| 주입을 끔(스크립트에 import 를 넣지 않음) | `load` 실패(선언 require 줄이 없음), `race-play` 실패(T6: 봉인 뒤의 선언), `wire-play` 실패 |
| configure 모듈을 선언 모듈 뒤에 넣음 | `wire-play` 실패(n1 단언) |
| string 의 길이 prefix 를 1바이트 더 셈 | `wire-compile` 실패(한도와 같던 `wire.edge` 가 201 로 N2 오류) → `wire-place`·`wire-play`·`sizes` 실패, `limits` 실패 |
| 가변 배열 요소의 flag 바이트를 세지 않음 | `sizes` 실패(`shapes.flagged`: 런타임 11, 빌드 1. `shapes.nested`: 16 대 4). 그 채널을 보내지 않는 `wire-play` 는 통과 |
| 패킷에서 버전 바이트를 뺌 | `wire-play` 실패(`sent wire.brim as 200 bytes, and the build works out 199`), `limits` 실패 |
| 한도 비교를 끔 | `limits` 실패(빌드가 exit 0) |
| configure 모듈의 한도를 읽지 않음(늘 908) | `limits` 실패(51·62바이트 채널에 진단 없음) |
| map 을 늘 65535 항목으로 | `limits` 실패(`limits.flags` 가 131077바이트로 거짓 오류) |
| 매크로 소비자의 `heavy` 를 `unreliable: true` 로 | `consumer-macro-compile` 실패: `world.heavy … can be 205 bytes on the wire, over the 64 …, which tests/consumer/src/shared/settings.ts sets` |
| 매크로 소비자의 `declareAnother` 를 `nw.namespace(…)` 로 | `consumer-macro-compile` 실패(X2) |
| N3: 값으로 넘긴 namespace 를 "안 씀"으로 셈 | `unused` 실패(`handed.a`, `opened.a` 등에 거짓 경고) |
| N3: 값으로 넘긴 채널을 "안 씀"으로 셈 | `unused` 실패(`use.passed`, `use.bound`) |
| N3d: `replicate` 에도 보내는 호출을 요구 | `unused` 실패(`use.kept is listened to and nothing sends it`) |
| N3c: 코드가 도는 쪽을 보지 않음 | `unused` 실패(`lost`, `stray` 0번) |
| N3 의 기본을 오류로 | `unused` 실패(rbxtsc exit 1), `wire-compile` 실패 |
| X1: 위치 검사 끔 / 스크립트 검사 끔 | `declared` 실패(`secret.ts`·`late.ts` 0번 / `mine` 이 다른 문구) |
| X2: 끔 / 이름 검사 끔 | `declared` 실패(해당 줄 0번) |
| X3: 끔 | `declared` 실패(두 줄 0번) |
| N1a / N1b / N1c: 각각 끔 | `declared` 실패(해당 줄 0번) |
| netweave 를 불러오지 않는 스크립트에도 주입 | `load` 실패(`loading.client.luau … is not the same`) |
| P: 추적 끔 / incremental 을 허용 | `partial` 실패(경고 없음 / 오류 없음) |
| `--race` 에서 기다리던 패킷을 `Connect` 안에서 전달 | `race-play` 실패(transformer 가 있어도 `require` 도중에 봉인) |
| `--race` 에서 스크립트를 정렬하지 않음 | `race-bare` 실패(transformer 없는 place 가 통과해 버림) |
| transformer 소스에 타입 오류 | `build` 실패 → `wire-play`·`race-play`·`sizes`·`declared` 가 각각 "… is missing; run … first" 로 실패, `check.ps1 -Only transformer-sizes` 는 9단계 실패(뒤 단계는 "not run, because … failed") |
| `wire` 픽스처에 타입 오류 | `wire-compile` 실패 → `wire-place`·`wire-play`·`sizes` 실패 |
| 설치본 런타임의 `Ir.ceiling` 이 string 을 1바이트 더 셈 | 빌드와 재생은 통과, `sizes` 실패(`combat.act data: the runtime says counted/nil/720906/0, and the build counted/nil/655370/0`) |

**발견한 원본 결함·문서 모순**(고치지 않음):

| # | 무엇 | 근거 |
|---|---|---|
| R6 | `limits.unreliableBytes` 를 원본 문서(`Config.luau` 의 Limits 표와 `@interface Limits`)는 "the largest unreliable **payload**"라고 하는데, 실제로 비교하는 것은 버전 바이트·채널 id·길이 varint 를 포함한 **패킷 전체**다(`Outbound.luau` `pushUnreliable` 의 `buffer.len(packed)`). `index.d.ts` 의 JSDoc 도 원본 문구를 따라 payload 라고 한다 | `wire` 게임에서 196바이트 payload 의 패킷이 실행기가 잰 길이로 200바이트이고(`wire-play`), 원본이 한도와 비교하는 것은 그 길이다(코드). payload 가 한도 이하여도 패킷이 넘으면 보내지 않는다는 뜻이다. R4 와 같은 종류(문서는 payload, 실제는 그 앞까지) |
| R7 | `t.map`/`t.set` 은 길이를 선언할 수 없어 상한이 늘 65535 항목이다. `maxBytes` 를 선언하지 않은 채널의 수신 상한과 `nw.signature()` 의 `maxSize` 가 키가 boolean 인 map 에도 131072 다 | 코드(`types/init.luau` `t.map`, `Ir.luau` `ceiling`)와 `sizes` 의 `shapes.byKind`. 결함이라기보다 빠진 표현이다 |
| R8 | counted 채널의 길이는 varint 2바이트(16383)까지라, 선언은 되는 `t.string`(65535)·`t.array(t.u8)` 의 큰 값은 보낼 때 `a packet field of N does not fit two varint bytes` 로 raise 한다(reliable 도) | 코드만 읽음(`Batch.luau` `patchVarint`). 실측하지 않았다 |

**남은 불확실성:**

- node_modules 의 패키지가 Luau 안에서 하는 선언·configure 는 보이지 않는다(`.d.ts` 만 있다).
- N2: 함수 안의 `nw.configure` 가 실행 중 `unreliableBytes` 를 다시 올리면, 모듈이 정적으로 낮춘 값으로 낸 오류가 거짓 경보가 된다.
  pattern 이 길이를 더 줄이는 string(`{ pattern: "%d%d" }`)도 선언한 max 로 계산한다. 둘 다 "경계를 좁혀라"로 풀린다.
- N3 은 `export const` 로 잡힌 namespace 의 직접 사용만 본다. 래퍼 함수(`on(net.server.ping, …)`)를 쓰는 코드베이스에서는 대부분
  "쓰임"으로 쳐져 말이 없다. 거짓 경보는 없지만 찾는 것도 적다.
- P: watch 의 경고는 "글자가 바뀐 파일과 그 import 자를 roblox-ts 가 다시 컴파일한다"는 예측에 기댄다. roblox-ts 의 실제 집합은
  `referencedMap`(import 외의 참조 포함)이라 예측보다 넓을 수 있고, 그때는 불필요한 경고가 한 번 나온다. `rbxtsc -w` 자체로는
  돌려 보지 않았다(factory 를 직접 불러 같은 순서를 만들었다).
- X2 의 "최상위"는 문법이다. `export const x = lazy(() => nw.namespace(…))` 는 함수 안이라 오류, `export const x = wrap(nw.namespace(…))`
  는 통과한다. `wrap` 이 결과를 버리면 N3 이 볼 수 없다.
- `--race` 는 엔진의 한 가지 순서를 흉내 낸 것이다. 실제 엔진의 순서는 S3(Studio)가 본다.

**Phase 4 에 넘길 것:** 빌드 시간(500·2000 채널, transformer 유무. 이제 전체 프로그램을 한 번 더 걷는다), Studio 확인 M1-S1 과
`tests/transformer/out/race/race.rbxl`(transformer 로 지은 studio place)을 Studio 에서 열어 S3 을 실제 엔진으로 볼지, `rbxtsc -w` 로
P 를 실제로 돌려 보기, incremental 지원((c): tsbuildinfo 옆 상태 파일, §9), `index.d.ts` 의 `unreliableBytes` JSDoc 을 R6 에 맞출지.

### Phase 4 — 마무리
- [x] 검사 묶음 병렬화, 빌드 시간 기록(500·2000채널, transformer 유무), 자동 등록의 시작 비용
- [x] `rbxtsc -w` 로 P 를 실제로 돌려 보기
- [x] Studio 확인용 place `tests/studio-macro/`(빌드는 `tools/consumer.mjs studio-macro-*`, 산출물 `tests/studio-macro/studio-macro.rbxl`)
- [x] Studio 확인 M1-S1(사용자): 매크로로 쓴 place 가 왕복한다(2026-11-27 통과, §10)
- [x] Result(§10)

결과(2026-11-27). 만든 것: `scripts/check.ps1` 의 스케줄러, `tools/check-transformer.mjs` 의 `watch`·`studio-macro-bare` 단계와 빌드별
tsconfig, `tools/mutate-types.mjs` 의 worker thread, `tools/consumer.mjs` 의 `studio-macro-*` 단계, `tools/place.luau` 의 `--log`·`--times`,
`tools/build-time.mjs`, `tests/studio-macro/`, `tsconfig.studio-macro.json`.

**검사 묶음 병렬화.** 단계는 필요한 단계(`Add-Step` 의 셋째 인자)가 모두 끝나면 시작하고, 동시에 도는 수는 `-Jobs`(기본: 논리
프로세서 수)까지다. 의미는 직렬 때와 같다: 같은 단계, 필요한 단계가 실패하면 실행하지 않고 실패(문구도 같다), 종료 코드는 실패한
단계 수, 출력은 선언 순서(앞 단계가 모두 끝나는 대로 찍는다). `-Serial` 은 같은 단계를 job 없이 한 번에 하나씩 돌린다.

단계들이 나눠 쓰던 상태와 한 일:

| 상태 | 쓰던 단계 | 한 일 |
|---|---|---|
| 루트의 `tsconfig.transformer.json`(빌드마다 썼다 지움) | rbxtsc 를 부르는 transformer 단계 11개의 빌드 17개 | 빌드마다 `tsconfig.transformer.<빌드>.json`. 빌드 이름은 그 단계만 만드는 폴더 이름이다 |
| `tests/transformer/out/versions/roblox-ts-<버전>`(roblox-ts 인 척하는 호출자) | `versions` 가 만들고 지우는 폴더를 `unused`·`partial` 도 씀 | 부르는 단계의 폴더 아래에 만든다 |
| 그대로 둔 것(확인만) | `node_modules/@rbxts/netweave`(`pack`), `node_modules/rbxts-transformer-netweave`(`consumer-macro-pack`), transformer `out`(`transformer-build`) | 쓰는 단계가 하나이고 읽는 단계는 모두 그 단계를 필요로 한다. `npm pack` 의 임시 폴더와 `vendor` 의 임시 폴더는 `mkdtemp`, `types-mutate` 는 파일을 쓰지 않는다. `studio.rbxl` 은 두 단계가 읽기만 한다 |

정한 것과 이유:

| 항목 | 정한 것 | 이유 |
|---|---|---|
| 실행 방법 | `Start-ThreadJob` 에 직렬과 같은 scriptblock(`& $exe @rest 2>&1`), 순서와 동시 수는 스크립트가 센다 | 명령을 찾는 방법, 출력을 합치는 방법, 없는 실행 파일의 처리가 직렬과 같다. `-Serial` 은 그 scriptblock 을 그 자리에서 부른다 |
| "not run" 의 시점 | 필요한 단계가 **모두** 끝난 뒤에 판단 | 실패한 단계를 전부 이름하는 직렬의 문구와 같게. 하나가 실패한 즉시 정하면 병렬에서만 이름이 빠진다 |
| `Add-Step` 검사 | 없는 단계나 뒤에 선언한 단계를 필요로 하면, 같은 이름이 둘이면 시작 전에 오류 | 병렬에서는 끝나지 않는 대기가 된다. 직렬에서는 오타가 조용히 무시되었다 |
| 쓰는 곳의 가드 | `check-transformer.mjs` 의 `buildFolder`·`callerIn` 은 실행 중인 단계의 `makes` 아래가 아니면 실패 | 나눠 쓰는 상태가 다시 생기면 경쟁이 아니라 문장으로 실패한다 |
| 기본 동시 수 | 논리 프로세서 수(이 기계 16) | 8·12·16·24 가 1초 안쪽으로 같다(아래). 전체 시간은 가장 긴 갈래가 정한다 |
| `types-mutate` | 변이 82개를 worker thread 4개가 나눠 검사. 출력은 전과 줄 단위로 같다 | 병렬로 바꾸자 전체 시간이 이 한 단계(혼자 25초, 다른 단계와 함께 37초)에 묶였다. 변이마다 프로그램이 따로라 나눠 쓰는 것이 없다. thread 2·4·6·8 개에서 15.9·11.4·10.6·11.2초 |
| 마지막 줄 | `all 69 steps green in 27.7s, up to 16 at a time`(직렬은 `one at a time`), 실패 때도 시간 | 어느 방식으로 돈 결과인지 로그에 남는다 |

시간(같은 기계, 산출물은 transformer out·설치본 둘·시험과 소비자의 out/include·place·tarball):

| 무엇 | 시간 |
|---|---|
| 변경 전, 63단계 직렬(이 세션에서 다시 잼. Phase 3 의 기록은 105~107초) | 116.3초 |
| 병렬만(63단계, `types-mutate` 는 그대로): `-Jobs` 8·12·16·24 | 37.0·37.7·38.1·38.6초 |
| 병렬 + `types-mutate` thread(63단계): `-Jobs` 8·12·16, 직렬 | 29.1·27.5·28.8초, 직렬 89.2초 |
| **지금, 69단계 병렬**: 산출물을 지운 상태, 이어서 두 번. 마지막 확인 두 번 | 28.6초, 27.7초, 27.1초. 31.2초, 31.5초 |
| **지금, 69단계 직렬**(`-Serial`): 산출물을 지운 상태, 이어서. 마지막 확인 | 105.6초, 110.4초. 109.8초 |

병렬에서 단계마다 찍히는 시간은 경합 때문에 혼자 돌 때의 2~3배다(`consumer-compile` 3.3 → 8.8초). 줄어드는 것은 전체 시간이다.
직렬과 병렬의 `-Show` 출력은 시간을 빼면 955줄이 모두 같다(`scratchpad/m1p4/same.mjs`).

음성 대조(`scratchpad/m1p4/neg.mjs`. 각각 바꾸고 묶음 전체를 돌린 뒤 되돌림. 끝난 뒤 `git status -s` 동일, `vendor --verify` 통과):

| 바꾼 것 | 결과 |
|---|---|
| transformer 소스에 타입 오류(앞선 통과의 산출물이 모두 디스크에 있는 상태) | 병렬·직렬 모두 exit 29: `transformer-build` 와 그것을 읽는 28단계. 28단계는 "not run, because … failed" 로, 낡은 산출물로 통과한 단계 없음 |
| 서로 다른 갈래 둘을 동시에: `wire` 픽스처에 타입 오류, `tests/studio/expected.json` 의 단언 수 하나 틀림 | 병렬·직렬 모두 exit 6, 같은 단계: `transformer-wire-compile`·`-place`·`-play`·`transformer-sizes` 와 `studio-play`·`transformer-race-play` |
| 빌드들이 다시 하나의 `tsconfig.transformer.json` 을 쓰게 | 병렬 exit 20(`transformer-load` 가 다른 픽스처 `macros` 의 파일로 오류를 내는 등 서로의 설정으로 빌드), 직렬 exit 0. 나눠 쓰던 상태가 실제였고 병렬이 그것을 통과시키지 않는다 |
| `unused` 가 가짜 roblox-ts 를 다시 `versions` 폴더에 | exit 1: `transformer-unused` 가 "writes to …/versions/roblox-ts-3.0.0, which it does not make" |
| tsconfig 를 나눠 쓰던 두 단계를 각각 깨뜨림(`refused`·`declared` 의 표시 하나씩 지움) | exit 2, 그 두 단계만. 함께 돈 나머지 빌드는 통과 |
| `Add-Step` 이 없는 단계 `pak` 을 필요로 함 | 시작 전에 exit 1: "the step consumer-compile needs pak, which is declared after it or not at all" |
| 주입을 끔 | exit 7: `load`, `watch`, `wire-play`, `race-play`, `studio-macro-play`, `studio-macro-race`, `sizes` |
| configure 모듈을 선언 모듈 뒤에 넣음 | exit 4: `wire-play`, `studio-macro-play`, `studio-macro-race`, `sizes` |
| P 의 추적을 끔 | exit 2: `partial`, `watch` |
| stub 이 오류를 내지 않음 | exit 4: `absent-play`, `studio-macro-bare`, luau-lsp 둘 |
| `tests/studio-macro` 의 서버 스크립트가 설정 모듈을 직접 import | exit 4: `studio-macro-compile`("imports shared/settings, which this game has to leave to the build")과 뒤 3단계 |
| `tests/studio-macro` 의 `slot: nw.u8<0, 9>` 를 `<0, 10>` 으로 | exit 2: `studio-macro-play`, `studio-macro-race`(범위 밖 값이 전송됨) |
| `mutate-types`(thread 로 나눈 뒤): 조용해지지 않는 사례를 적음 / 낡은 변이 / thread 하나가 죽음 | 각각 exit 1: `leaves A1 refused, so A1 does not test this guard` / `finds its text 0 times` / `died on purpose` |

**빌드 시간**(`node tools/build-time.mjs`). 방법: 채널 10개마다 선언 모듈 하나(payload 는 9필드 struct), 그 채널을 듣는 서버 모듈과
보내는 클라이언트 모듈, 서버 스크립트, 클라이언트 스크립트, netweave 만 import 하는 클라이언트 스크립트로 된 게임을 만든다. 같은 게임을
`t.*` 판과 매크로 판으로 쓰고 네 가지로 빌드한다. 시간은 `rbxtsc build` 프로세스 전체의 벽시계 시간이다. 크기마다 네 빌드를 번갈아
5번 돌려 중앙값(가장 빠른 것~가장 느린 것)을 적는다. 기계: Ryzen 7 5800X3D(16 thread), Node 24.19, 다른 작업 없음.

| 채널 | 선언 모듈 | 소스 | transformer 없음 | 아무것도 안 하는 transformer | transformer | 매크로 + transformer |
|---|---|---|---|---|---|---|
| 500 | 51 | 156 | 3.00초 (2.86~3.03) | 3.46초 (3.44~3.50), +15% | 4.67초 (4.33~4.71), +56% | 4.74초 (4.36~4.77), +58% |
| 2000 | 201 | 612 | 6.92초 (6.08~6.96) | 7.83초 (7.79~8.01), +13% | 11.86초 (10.37~11.87), +71% | 11.99초 (10.44~12.03), +73% |

읽는 법: transformer 가 하나라도 있으면 roblox-ts 가 모든 파일을 다시 찍어 새 프로그램으로 검사하는 비용이 +13~15% 다(우리 것이
아니어도 든다). 그 위에 우리 transformer 가 500채널에서 약 1.2초, 2000채널에서 약 4.0초를 쓴다. 매크로 자체(스키마 600개·2010개를
타입에서 생성)는 0.1초 안쪽이다. 2000채널 빌드를 한 번 프로파일하면(`node --cpu-prof`) transformer 아래 3.93초 중 2.53초가 D-7 을 위해
원래 프로그램을 검사하는 `programDiagnostics`, 0.84초가 Rojo 위치 해석(`placesOf`), 0.33초가 심볼 조회이고 N2·N3 은 0.1초 안쪽이다.
즉 빌드는 타입 검사를 두 번 한다(원래 프로그램을 우리가, 다시 찍은 프로그램을 roblox-ts 가). 줄이는 것은 미룬 일이다(§10).

**자동 등록의 시작 비용**(§8). 같은 게임을 루프백으로 재생하고 스크립트마다 처음 양보하기 전까지의 실제 시간을 잰다
(`tools/place.luau --times`, 3번의 중앙값, ms). 그 시간이 스크립트의 import 가 드는 시간이다. 루프백은 이 기계의 lune 이지 엔진이
아니므로 절대값이 아니라 크기와 누가 내는지를 본다.

| 채널(선언 모듈) | 스크립트 | transformer 없음 | transformer | transformer, netweave 만 import 하는 스크립트가 먼저 |
|---|---|---|---|---|
| 500 (51) | 서버 main | 79.5 | 77.0 | 76.6 |
| 500 (51) | 클라이언트 main | 264.6 | 261.8 | 220.4 |
| 500 (51) | 클라이언트 a(netweave 만) | 0.1 | 0.8 | 43.0 |
| 2000 (201) | 서버 main | 259.2 | 257.1 | 257.4 |
| 2000 (201) | 클라이언트 main | 1061.8 | 1055.8 | 915.0 |
| 2000 (201) | 클라이언트 a(netweave 만) | 0.1 | 3.4 | 151.9 |

읽는 법: 선언 모듈 51개(채널 501개)를 불러오는 데 약 43ms, 201개(2001개)에 약 150ms 다. 자동 등록은 이 비용을 **더하지 않고 옮긴다**:
쪽마다 합은 같고(클라이언트 265 대 263ms, 1062 대 1067ms), 먼저 도는 스크립트가 낸다. 이미 불러온 모듈을 다시 import 하는 스크립트는
51개에 0.8ms, 201개에 3.4ms 를 낸다(require 캐시). 선언 모듈을 전혀 쓰지 않는 쪽이 있는 게임이라면 그쪽은 위의 43·150ms 를 새로
내게 된다(선언은 어차피 양쪽 모두에 있어야 하므로 그런 게임은 없다). 클라이언트 main 의 나머지 시간은 자기 모듈과 첫 전송이다.

**`rbxtsc -w` 실제 확인**(`transformer-watch`). `plain` 픽스처의 사본을 실제 `rbxtsc -w` 로 띄우고 파일을 하나씩 저장한다:
(1) 어느 파일도 import 하지 않는 선언 모듈을 더함 → roblox-ts 는 그 파일만 컴파일하고, 두 스크립트 각각에 경고
(`… (now also ../shared/extra), and this build does not compile it again …`), 두 스크립트의 Luau 는 그대로. (2) 서버 스크립트를 다시
저장 → 그 스크립트는 새 import 와 함께 컴파일되고 경고는 클라이언트 스크립트 하나. (3) 클라이언트 스크립트 저장 → 경고 없음.
Phase 3 이 factory 를 직접 불러 만든 순서와 **같은 결과**다: 예측("글자가 바뀐 파일과 그 import 자만 다시 컴파일")이 이 경우에 맞았고
불필요한 경고도 없었다. 기다리는 것은 시간이 아니라 rbxtsc 의 `Found N errors. Watching for file changes.` 줄이고, 한 번의 저장이
컴파일 두 번이 되는 경우를 위해 300ms 조용해진 뒤의 마지막 컴파일을 본다. 혼자 약 5초, 병렬 묶음 안에서 약 15초, 단독 8번과 묶음
안 18번 모두 통과해 검사 묶음에 넣었다(주입·추적을 끈 음성 대조에서는 의도대로 실패).

**M1-S1 place**(`tests/studio-macro`). M0 의 Studio 게임(command → event, query, replicate, 스크립트 셋)을 스키마는 전부 `schema<T>()` 로,
설정 모듈(`settings.ts`)과 선언 모듈 하나(`extra.ts`)는 **어느 파일도 import 하지 않게** 쓴 것이다. `rbxts-transformer-netweave` 를
설치한 이름으로 부르는 `tsconfig.studio-macro.json` 으로 빌드한다. 단언 45개(서버 9, 클라이언트 18·18):

| 무엇 | 단언 |
|---|---|
| N1: 설정 모듈이 선언 모듈보다 먼저 로드됨, 첫 선언 시점에 `queueCapacity` 가 설정값 512(기본 256) | 양쪽 각 2 |
| D-4: 아무도 import 하지 않는 namespace `extra` 가 양쪽 프로토콜에 있음. netweave 만 import 하는 스크립트(`a.client.ts`)가 모든 namespace 를 가짐 | 서버 1, 클라이언트 2 |
| 매크로 스키마 왕복: 범위·경계 있는 문자열·이름 union, optional(빠진 것과 서버가 채운 것), `Vector3`·목록·`Player`, 태그 union, `Map`, query, replicate(첫 값·변경) | 서버 1(두 command 가 타입대로 도착), 클라이언트 10 |
| 타입이 준 범위 밖 값(`slot: 10`)은 보내지지 않음(`send` 가 raise) | 클라이언트 1 |
| S3: 모든 스크립트가 돎, 서버와 같은 프로토콜 hash, 거부 없음 | 서버 1, 클라이언트 3 |
| 플레이어 2명 접속, 두 클라이언트의 보고 도착, 클라이언트마다 "모든 검사 통과" | 서버 4 |

루프백: 보통 순서(`studio-macro-play`)와 지는 순서(`studio-macro-race`, `--race`) 모두 통과하고, 서버가
`[M1-S1] RESULT PASS: server 9 passed, 0 failed; client 1 18 passed, 0 failed; client 2 18 passed, 0 failed` 한 줄을 찍는다(단계가 그
줄이 정확히 하나인지 본다). 같은 소스를 transformer 없이 빌드하면(`studio-macro-bare`) 서버·Alice·Bob 이 각각
`ReplicatedStorage.TS.net:4`(macros import 줄)에서 stub 오류로 멈추고, netweave 만 import 하는 스크립트는 namespace 를 찾지 못하며,
판정 줄은 나오지 않는다. Studio 에서 할 일은 `docs/development.md` 의 Studio 확인 절에 있다.

정한 것과 이유(M1-S1, 측정):

| 항목 | 정한 것 | 이유 |
|---|---|---|
| place 의 소스 | `tests/studio` 와 따로(`check.ts`·`seen.ts` 는 사본) | 단언이 다르다(N1·D-4·매크로). `rootDirs` 로 겹치면 Rojo 배치와 exclude 를 맞추는 일이 생긴다 |
| 설정값 | `queueCapacity: 512`(올림) | 실제 서버의 동작을 바꾸지 않고 읽어 낼 수 있는 값. 낮추면(`wire` 의 7) 엔진의 타이밍에 따라 패킷이 버려질 수 있다 |
| `extra` namespace | 이름 없이 선언(`nw.namespace("extra", …)` 를 변수에 두지 않음) | 아무도 쓸 수 없는 채널이라 N3 이 경고한다. 추적하지 않는 꼴로 써서 빌드 출력이 비어 있게 하고, 단계가 "rbxtsc 가 아무것도 찍지 않음"을 본다 |
| 범위 밖 값 | `pcall` 로 `send` 의 오류를 확인 | 실측: 범위 밖 값의 `send` 는 거부 기록이 아니라 raise 다(`[netweave] 10 is outside the declared range 0..9`) |
| transformer 없는 빌드 | `check-transformer.mjs` 의 한 단계가 빌드·place·재생을 모두 | `tests/studio-macro/studio-macro.rbxl`(사용자가 열 것)은 건드리지 않는다 |
| `tools/place.luau` | `--log`(통과해도 게임이 찍은 줄을 보임), `--times`(스크립트마다 첫 양보까지의 실제 시간). 옵션은 순서 없이 여럿 | 판정 줄을 루프백에서 확인하려면 통과한 재생의 출력이 필요했다. 게임이 읽는 시계는 실행기의 것이라 시작 비용은 실행기가 재야 한다 |
| 측정 도구의 자리 | `tools/build-time.mjs`(검사 묶음 밖) | 원본을 올리거나 transformer 를 고친 뒤 다시 잴 수 있게. 시간으로 통과·실패를 정하지 않는다 |
| 아무것도 안 하는 transformer | 측정에 넣음 | roblox-ts 가 transformer 가 있을 때 하는 일(다시 찍고 다시 검사)과 우리 몫을 가른다 |

발견한 원본 결함·문서 모순: 없음(R6~R8 은 Phase 3, 이슈 번호는 §10).

남은 불확실성:

- 병렬 실행은 기계가 바쁠 때 시간에 기대는 시험을 흔들 수 있다. 원본의 `serdes_runtime` 에 실제 시계를 쓰는 단언이 하나 있다(거부 비용이
  정상 패킷의 20배 + 0.05초 미만). 이 세션의 병렬 실행 34번에서는 실패하지 않았다. 흔들리면 `-Serial` 로 가린다.
- `Start-ThreadJob` 은 PowerShell 7 에 들어 있는 모듈이다(7.7.0 에서 확인). 중단(Ctrl+C)하면 돌던 단계의 프로세스를 멈추지만, 그
  프로세스가 띄운 손자 프로세스는 잠시 남을 수 있다.
- `transformer-watch` 는 실제 파일 감시(chokidar)에 기댄다. 기다림이 출력 줄 기준이라 느린 기계에서는 느려질 뿐이지만, 감시가 변경을
  놓치는 환경(네트워크 드라이브 등)에서는 90초 뒤 실패한다.
- 빌드 시간과 시작 비용은 이 기계의 값이다. 시작 비용은 lune 의 값이고 엔진에서는 재지 않았다.
- M1-S1 은 루프백까지만 확인했다. 실제 엔진의 스크립트 시작 순서와 deferred 신호는 Studio 가 본다.

## 7. Acceptance criteria

| # | 기준 |
|---|---|
| 1 | `pwsh scripts/check.ps1` exit 0 |
| 2 | 매크로 소비자의 서명이 `hand.luau` 와 바이트 단위로 같고, 루프백 단언 수가 M0 소비자와 같다 |
| 3 | D-5 표의 행마다 허용 시험 1건 이상, 표현 못 하는 타입마다 거부 시험 1건 이상(타입 수준인지 빌드 진단인지 표시) |
| 4 | X1~X4, N1~N3 마다 거부(N3 은 경고) 시험, 표시한 줄에 진단이 정확히 하나이고 표시 없는 줄에는 없음 |
| 5 | 매크로 인자 안의 타입 오류가 transformer 를 켠 빌드에서도 보고된다(D-7) |
| 6 | transformer 없이 빌드한 소비자가 실행 첫 줄에서 D-3 의 오류로 실패한다 |
| 7 | S3 경쟁 재현 옵션에서 자동 등록이 없으면 실패, 있으면 통과. netweave 를 불러오지 않는 진입 스크립트의 출력은 transformer 유무와 같다 |
| 8 | 버전이 다르면 빌드가 진단으로 멈추고 필요한 버전을 말한다 |
| 9 | (2026-11-27) 빌드가 계산한 크기가, 재생한 게임에서 `nw.signature()` 가 찍은 값과 채널마다 같다 |

## 8. Risks

| 위험 | 대응 |
|---|---|
| TS·roblox-ts 를 올리면 transformer 가 깨진다 | D-8 고정과 로드 시 검사. 올리는 것은 별도 작업 |
| 매크로가 손으로 쓴 것과 다른 코드를 낸다 | 서명 비교(기준 2). 출력은 공개 API 뿐(D-2) |
| 편집기와 빌드의 진단이 다르다 | 타입 먼저(D-6). 빌드 진단은 X1~X4 로 좁힌다 |
| 자동 등록이 시작 시간을 늘린다 | require 는 캐시된다. 선언 모듈 수와 시간을 Result 에 기록 |
| 생성 코드를 디버깅하기 어렵다 | 출력이 손으로 쓴 API 라 읽을 수 있다. 원래 위치를 진단에 쓴다 |
| 부분 컴파일(incremental, watch)에서 주입이 낡는다 | incremental 은 빌드 오류, watch 는 낡은 스크립트 이름을 경고(Phase 3 의 P). incremental 지원은 뒤로 |
| 빌드의 크기 계산이 런타임과 갈라진다 | 기준 9: 세 게임의 모든 채널을 런타임 값과 대조. 원본을 올리면 이 단계가 먼저 빨개진다 |
| 빌드 진단이 정당한 코드를 막는다 | 정적으로 읽을 수 없으면 건너뛴다(N2), 따라갈 수 없으면 쓰임으로 친다(N3). 표시 없는 줄의 진단은 시험 실패 |

## 9. 확정한 결정

| 결정 | 답 | 날짜 |
|---|---|---|
| D-1 transformer 패키지 | 별도 | 2026-11-26 |
| D-4 선언 등록 | 자동. 수동 모드는 두지 않고, 필요가 생기면 설정으로 더한다 | 2026-11-26 |
| D-3 transformer 없이 빌드했을 때 | 실행 첫 줄에서 멈춘다 | 2026-11-26 |
| D-9 구현 언어 | TypeScript | 2026-11-26 |
| 패키지 이름 | `rbxts-transformer-netweave`(범위 밖, Phase 1 실측) | 2026-11-27 |
| D-5 대응표 | §5 D-5 의 표와 정한 것 그대로. 범위는 `nw.u8<0, 9>`(`nw.Range` 없음), 이름 `nw.Str`·`nw.Buf` | 2026-11-27 |
| D-5 값이 필요한 옵션 | `descendantOf` 는 struct 수준에서 섞는다(그 필드만 `t.instance(...)`, 나머지는 `schema<...>()`). `nw.Of` 는 두지 않음 | 2026-11-27 |
| N1 configure 먼저 | 모듈 최상위의 `nw.configure` 를 선언보다 먼저 주입. 위치 종류별 하나(공용, 서버 전용, 클라이언트 전용), 공용 → 전용 순. 오류 N1a·N1b·N1c. 함수·조건 안의 호출은 건드리지도 진단하지도 않음. 설정 키·설정 파일 없음 | 2026-11-27 |
| N2 unreliable 한도 | 정적으로 읽히는 채널만. 패킷 전체 길이를, 보내는 쪽 configure 모듈의 리터럴 한도(없으면 908)와 비교해 넘으면 오류. 경계 없는 string·배열·buffer 는 늘 오류, map·set 은 키의 값 수로 줄여서 판단 | 2026-11-27 |
| N3 안 쓰는 채널 | 경고. `"unused": "off" \| "warn" \| "error"`(기본 warn). N3a~N3c 에 더해 **N3d(듣기만 하고 보내는 곳 없음)도 넣는다**. 보내는 호출이 코드에 없는 경우(store 가 보내는 `replicate`)는 보낸 것으로 치고 그 경우를 시험한다. 따라갈 수 없는 사용은 쓰임으로 | 2026-11-27 |
| 부분 컴파일 | (a) `incremental` 은 빌드 오류, watch 는 다시 컴파일되지 않을 스크립트를 경고. (c) tsbuildinfo 옆 상태 파일로 incremental 을 지원하는 것은 **뒤로 미룬 일** | 2026-11-27 |
| 소비자의 일부러 어긴 규칙 | `tests/consumer-macro` 의 `net.ts` 에서만 transformer 가 읽지 못하는 꼴로 쓴다. 이의 없음 | 2026-11-27 |
| 고치지 않은 원본 결함 | netweave 저장소 이슈로 올린다: R6 → Hawakiki/netweave#2, R7 → #3, R8 → #4 (M0 의 R2~R5 는 #5~#8) | 2026-11-27 |
| 검사 묶음 병렬화 | 한다. 범위와 의미는 그대로, 직렬 옵션은 남긴다 | 2026-11-27 |

## 10. Result

2026-11-27 기준. M1-S1 은 같은 날 Studio 에서 확인했다.

| 항목 | 결과 |
|---|---|
| 검사 | `pwsh scripts/check.ps1` 69단계. 병렬(기본) 27~32초(산출물을 지운 상태에서 28.6초, 이어서 27.7초·27.1초), 직렬(`-Serial`) 105.6초·110.4초. 두 방식의 출력은 시간을 빼면 같다. M1 시작 때 34단계 30.7초(직렬), 병렬화 전 63단계 116초 |
| transformer | `rbxts-transformer-netweave`(TypeScript 5.5.3, roblox-ts 3.0.0 고정), 의존성 없음. 설정 키 `rojo`, `unused` |
| 타입 테스트 | 거부 192건(M0 의 153 + 매크로 39), 허용 파일 진단 0. 가드 변이 82종 모두 알아챔(M0 50종) |
| 매크로 | D-5 대응표 25행. 생성 Luau 97줄이 손으로 쓴 것과 같음. 매크로 소비자: 단언 260개(M0 소비자와 같음), 서명 29,426바이트·채널 42개·hash 1159572635 가 `hand.luau` 와 바이트 단위로 같음 |
| 빌드 진단 시험 | X4 14건, X1~X3·N1 13건, N2 6건(진단 없음 8건), N3 경고 7건(진단 없음 16채널), 설정·버전 15가지, 부분 컴파일 6단계, 원래 진단 6건(매크로 인자 안 2건) |
| 재생 | `wire` 단언 25개(설정·선언이 먼저 로드, 한도와 같은 200바이트 패킷), 경쟁 재현 24개(transformer 있으면 통과, 없으면 두 클라이언트가 봉인 뒤 선언으로 실패), transformer 없는 빌드는 세 쪽 모두 첫 import 줄에서 stub 오류 |
| 크기 대조 | 빌드의 계산 = 런타임 `nw.signature()`: 세 게임 114채널, layout 145개, id 포함 |
| `rbxtsc -w` | 실제 watch 세션에서 P 의 경고가 예측대로(둘 → 하나 → 없음). 검사 묶음의 `transformer-watch` |
| 음성 대조 | Phase 1 13건, Phase 2 10건, Phase 3 26행(31가지), Phase 4 13행(15가지). 모두 해당 단계가 실패하고 되돌린 뒤 `git status` 동일 |
| 빌드 시간 | 500채널: transformer 없이 3.00초 → 4.67초(+56%), 매크로까지 4.74초. 2000채널: 6.92초 → 11.86초(+71%), 매크로까지 11.99초. 아무것도 안 하는 transformer 만으로 +13~15%(roblox-ts 의 몫). 5회 중앙값, 가장 빠른 것과 느린 것의 차는 0.1~1.6초 |
| 자동 등록의 시작 비용 | 선언 모듈 51개(채널 501개) 약 43ms, 201개(2001개) 약 150ms(lune 루프백). 더하지 않고 먼저 도는 스크립트로 옮긴다. 이미 불러온 모듈의 재 import 는 스크립트당 0.8ms·3.4ms |
| Studio place 루프백 | M1-S1 `tests/studio-macro`: 단언 45개(서버 9, 클라이언트 18·18), 보통 순서와 지는 순서 모두 `[M1-S1] RESULT PASS`. transformer 없이 빌드하면 실패 |
| Studio | M1-S1 통과(2026-11-27, Test → Clients and Servers, 플레이어 2명): `[M1-S1] RESULT PASS`, 서버 9·클라이언트 18·18 통과, 서명 `2907845032` 가 루프백과 같다. M0 의 S2·S3 도 2026-11-27 통과 [M0 §10] |

기준(§7)별 증거:

| # | 증거 |
|---|---|
| 1 | 69단계 exit 0. 병렬과 직렬, 산출물을 지운 상태와 이어서 두 번째 실행 모두 |
| 2 | `consumer-macro-signature`: 29,426바이트가 `hand.luau` 와 같음. `consumer-macro-play`: server 157·Alice 65·Bob 38 = M0 소비자의 260 |
| 3 | 허용: D-5 25행 각각 [타입] `macros_ok.ts` 와 [빌드] `transformer-generated`. 거부: [타입] `macros_reject.ts` 39건, [빌드] `transformer-refused` 13건(+ [타입] 1건) |
| 4 | `transformer-refused`(X4), `-declared`(X1~X3, N1), `-limits`(N2), `-unused`(N3 경고): 표시한 줄마다 정확히 한 번, 표시 없는 줄의 진단은 실패 |
| 5 | `transformer-originals` 의 `argerror`: `schema<{ a: NoSuchType }>()` TS2304, `schema<nw.u8<0, "nine">>()` TS2344 가 transformer 를 켠 빌드에서 원래 줄에 한 번씩 |
| 6 | `transformer-absent-play`: server·Alice·Bob 이 `ReplicatedStorage.TS.schemas:3` 에서 D-3 의 문구로 멈춤. `studio-macro-bare` 도 같다 |
| 7 | `transformer-race-play` 통과(24 단언), `transformer-race-bare` 실패("declared after the protocol was sealed"). `transformer-load`: netweave 를 불러오지 않는 스크립트와 모든 모듈이 바이트 동일. `studio-macro-race` 통과 |
| 8 | `transformer-versions`: TypeScript 5.5.4·roblox-ts 3.0.1 등에서 필요한 버전을 말하는 진단. 실제 rbxtsc 가 멈추는 것은 Phase 1 음성 대조 |
| 9 | `transformer-sizes`: 소비자 42채널·매크로 소비자 42채널·`wire` 30채널의 `framing/fixedSize/maxSize/instances` 와 id 가 모두 같음 |

원본 쪽 결함(고치지 않음, 런타임 변경 없음): R6 `limits.unreliableBytes` 의 문서는 payload, 실제는 패킷 전체 → Hawakiki/netweave#2.
R7 `t.map`/`t.set` 에 길이를 선언할 수 없어 상한이 늘 65535 항목 → #3. R8 counted 채널의 길이 varint 가 2바이트라 선언되는 큰 값이
보낼 때 raise → #4. `index.d.ts` 의 `unreliableBytes` JSDoc 은 원본 문구(payload)를 따르고 있고, #2 의 결론에 맞춰 고친다.

미룬 일:

- **incremental 지원 (c)**: tsbuildinfo 옆 상태 파일로 부분 컴파일에서도 주입을 맞추기(§9). 지금은 `incremental` 이 빌드 오류, watch 는 경고다.
- **빌드 시간 줄이기**: transformer 가 D-7 을 위해 원래 프로그램을 한 번 더 검사한다(2000채널에서 3.9초 중 2.5초). 줄일 방법은 찾지
  않았다. 예: roblox-ts 가 다시 찍은 프로그램에서 낸 진단의 위치를 원래 줄로 옮길 수 있으면, 원래 프로그램은 우리 오류가 있을 때만
  검사하면 된다. Rojo 위치 해석 0.8초도 있다.
  - 2026-11-28 분석과 두 갈래. 2000채널 기준으로 우리 몫 약 5초를 나누면 D-7 원래 프로그램 검사가 2.7~3.5초, Rojo 훑기가 0.86초, 나머지가 0.5초 안쪽이다.
    D-7 만 건너뛰거나 roblox-ts 의 proxy 검사를 없애는 방법은 효과가 없다. 같은 검사가 매크로 처리나 Luau 변환으로 옮겨 갈 뿐이다.
    - 후보 R(`places.ts`): rojo-resolver 1.1.0 의 `searchDirectory` 를 `readdir(withFileTypes)` 로 바꿔 끼운다. 다른 version 이거나 무엇이 던지면 `fromPath` 로 돌아간다.
    - 후보 S(`proxy.ts`): roblox-ts 의 proxy 를 `oldProgram` 으로 만들어, 바꾸지 않은 파일은 원래 SourceFile 을 쓰게 한다. 이 transformer 가 하나뿐일 때만 켜진다.
    - 합친 뒤(`50c5d96`) 고치기 전(`d0c7e6a`)과 번갈아 5회 중앙값을 쟀다. 우리 몫은 아무것도 안 하는 transformer 대비다.

      | 채널 | 모양 | 고치기 전 → 지금 | 우리 몫 |
      |---|---|---|---|
      | 500 | `t.*` | 4.97 → 4.35초(−12%) | 1.24 → 0.62초 |
      | 500 | 매크로 | 4.97 → 4.48초(−10%) | 1.24 → 0.75초 |
      | 2000 | `t.*` | 12.52 → 11.01초(−12%) | 4.24 → 2.73초 |
      | 2000 | 매크로 | 12.48 → 11.26초(−10%) | 4.20 → 2.98초 |

      벤치 Luau 는 고치기 전과 같다.
    - 남은 후보 P+D: 이름으로 미리 걸러내고, 멈추지 않는 빌드에서는 D-7 을 바뀐 파일만 검사한다. S 를 전제로 하며 D-7 보장에 닿으므로 따로 정한다.
- 편집기 안의 transformer 진단(language service plugin), flamework 등 다른 transformer 와 함께 쓰기(§4).
- TypeScript·roblox-ts 버전 올리기(D-8). ~~npm publish 와 런타임 패키지 이름.~~ 2026-11-29 `@rbxts/netweave`·`rbxts-transformer-netweave` 0.1.0 배포(PLAN-M0 D-13).
- N2·N3 의 남은 불확실성(§6 Phase 3): 함수 안의 `nw.configure` 가 올린 한도, 래퍼 함수를 거친 사용, node_modules 패키지 안의 선언.
- Studio 에서 `tests/transformer/out/race/race.rbxl`(M0 게임을 transformer 로 지은 것)을 따로 여는 일은 하지 않는다: M1-S1 place 가 같은
  스크립트 구성(netweave 만 import 하는 스크립트)을 transformer 로 지어 실제 엔진에서 본다.
- ~~**did-you-mean(0.2 후보)**: 틀린 키에 맞는 키를 제안한다. 타입 층(에디터와 빌드 모두)은 `OnlyKeys` 에서 `Lowercase` 로 비교해
  대소문자만 다른 키를 제안하고(코디네이터 시험: `timeOut` → `timeout`, `maxbytes` → `maxBytes` 는 잡고 `rates` 는 못 잡음), 원본처럼
  받는 키 목록("It takes ...")을 붙인다. transformer 층(빌드만, 에디터에는 안 보임)은 빌드가 실패할 때 `programDiagnostics`
  (`packages/netweave-transformer/src/index.ts`) 자리에서 편집 거리로 키를 제안하고, `@listen` 의 Trusted/Untrusted 불일치 같은
  netweave 의미를 한 줄 덧붙인다. 실패한 빌드에서만 계산한다.~~
  - 2026-11-29 한 일(did-you-mean 워크트리, `bf1bb3f`. 0.1.0 은 이미 나갔으므로 다음 버전에 들어간다):
    - 타입 층(`index.d.ts`): 거부 문구를 원본 `Channel.luau`·`Config.luau` 꼴로 바꿨다. 전 `rates is not a key of nw.command`,
      후 ``nw.command has no `rates`. It takes data, rate, burst, maxBytes, authorize — check the spelling, …``. 대소문자만 다르면
      ``Did you mean `maxBytes`?`` 가 붙는다. configure 는 ``nw.configure: no such rule `handlers`. Known rules: …``(정렬된 목록).
      받는 키 목록은 손으로 적은 튜플이고, `tests/types/extra_ok.ts` 가 그 튜플을 스펙의 키와 `Equal` 로 맞춘다.
      `tools/mutate-types.mjs` 변이 93개 모두 잡힌다. `types` 단계 시간은 중앙값 1.538 → 1.546초(8회씩 번갈아)로 잡음 안이다.
    - 타입 층에서 오류 사슬은 줄지 않았다(`extra_reject.ts:356` 1199 → 1432자, 8단 그대로). 그래서 transformer 층을 둔다.
    - transformer 층(`hints.ts`): 빌드가 멈출 때만, TypeScript 오류 바로 뒤에 같은 자리로 `message TS netweave: …` 한 줄을 끼운다.
      category 는 Message 라 rbxtsc 가 오류 수로 세지 않는다. 키는 편집 거리로 고른다(`rates` → `rate`, `handlers` → `handler`,
      `queueCapacitiy` → `queueCapacity`). 데코레이터는 TS1241·TS1240·TS1238 에서 알려진 실수 8가지(signal 에 Trusted, async,
      매개변수 초과, 화살표 함수 속성, replicate 의 `undefined`, 클라이언트 뷰의 ctx, 클래스 위)에 한 줄을 붙이고, 모르는 경우는
      아무것도 붙이지 않는다. 표는 `docs/reference/build-diagnostics.md`.
    - 검사: `check-transformer.mjs hints`(fixture `misspelt`, `mishandled`). TypeScript 문구가 transformer 없는 빌드와 같고, 안내 줄이
      제 오류 바로 뒤에 한 번씩 있는지 본다. `hintsOf` 를 빈 Map 으로 바꾼 transformer, `handlerHint` 만 끈 transformer 에서 이 단계가
      실패하는 것을 확인했다.
    - 남은 것: 인라인 `nw.query` 선언에서 키 하나가 틀리면 `returns: t.u8` 에도 TS2741("A query cannot return a top-level optional")이
      난다. `9a1e9bb` 에서도 같아서 이번 변경과 무관하며, 고치지 않았다.
- **진단마다 문서 링크(0.1.1)**: rustc 의 `--explain` 처럼, 터미널에서 진단을 보고 `docs/reference/build-diagnostics.md` 의 그 절로 바로 간다.
  - 2026-11-29 한 일(doc-links 워크트리, `c909dcf` 에서):
    - `diagnostics.ts`: `textDiagnostic`·`nodeDiagnostic`·`noteDiagnostic` 이 절(`Section`, GitHub anchor 의 문자열 union)을 필수 인자로
      받는다. messageText 를 사슬로 만들어 다음 줄에 `see https://github.com/Hawakiki/netweave-ts/blob/main/docs/reference/build-diagnostics.md#<anchor>`
      를 단다. TypeScript 가 사슬의 다음을 두 칸 들여 찍으므로 첫 줄(문구)은 그대로이고, `diagnosticsOf` 와 문서 대조는 바뀌지 않는다.
      호출처 43곳에 절을 줬다. `macros.ts` 의 매크로 거부는 `ofType` 으로 `#macros` 와 `#schemat-a-type-with-no-schema` 를 가르고,
      `hints.ts` 는 키 안내와 데코레이터 안내를 다른 절로 보낸다. TypeScript 자신의 진단은 그대로이고 그 뒤 안내 줄이 링크를 든다.
    - 링크는 main 을 가리킨다(태그가 없어 고정하면 404). 대가는 main 의 문서가 사용자의 버전보다 앞설 수 있다는 것(`docs/development.md`).
    - 검사: `check-docs.mjs reference` 의 `referenceLinks`. 세 함수의 모든 호출에 문자열(또는 문자열 사이 조건식) 절이 있고, 그 anchor 가
      `build-diagnostics.md` 제목에서 GitHub 규칙으로 만든 것 가운데 있으며, 문구를 그 자리에서 쓰는 진단은 그 문구가 적힌 절로 링크한다.
      `category`·`code`·`messageText` 를 직접 쓴 객체는 `linked()` 를 거쳐야 한다. 결과는 진단 43개, 링크 44개.
      `check-transformer.mjs versions` 는 첫 줄로 대조하고, 각 진단 아래에 링크 줄이 있는지도 본다.
    - 음성 대조(저장소 사본에서 `reference` 만): 없는 anchor(`an-incremental-builds`), 절을 뺀 `textDiagnostic`, 제목 바꿈
      (`### The constructors`), 다른 절로 링크(`#the-constructor` 에 handler 중복 문구), `linked()` 를 거치지 않은 `noteDiagnostic`.
      다섯 사본 모두 실패했다.
    - 튜토리얼의 `docs:prints` 블록(2·3·8단계, 실수 모음)에 링크 줄을 더했다. 1단계의 `docs:shape` 블록(`step1-install.md`)은
      같은 때 다른 워크트리가 고치는 파일이라 건드리지 않았고, 링크 줄이 빠져 있다(검사하지 않는 블록이다).
- **`npx rbxts-transformer-netweave init`(0.1.1, 2026-11-29)**: 프로젝트 폴더에서 `tsconfig.json` 의 `compilerOptions` 를 맞추고
  설치된 버전을 대조한다. `packages/netweave-transformer/src/cli.ts`(`bin`, `out/cli.js`). `index.ts` 는 이것을 불러오지 않는다.
  - 고치는 것: `plugins` 에 `{ "transform": "rbxts-transformer-netweave" }`(있으면 그대로, 다른 transformer 의 목록에는 끝에 더함),
    `experimentalDecorators: true`, `incremental` 이 켜져 있으면 지우지 않고 `false` 로(상속한 설정이 다시 켜지 못하게).
    `tsBuildInfoFile` 은 함께 뺀다. `incremental` 이 꺼진 채 남으면 TypeScript 가 TS5069 로 거부한다(실측). `composite` 는 고치지 않고 손으로 하라고 찍는다.
  - 읽는 법: 의존성을 더하지 않았다. roblox-ts 가 읽는 typescript 로 `parseJsonText` 의 위치를 얻어 그 글자만 바꾼다(주석·들여쓰기·
    뒤쪽 쉼표·CRLF 유지). 그것이 없으면 프로젝트의 typescript. `npm create roblox-ts`(create-roblox-ts 2.0.5, 2026-11-29 실측)의
    최상위 typescript 는 7.0.2 라 옛 JS API 가 없고, roblox-ts 밑에 5.5.3 이 따로 깔린다. 바꾼 뒤 TypeScript 로 다시 읽어 결과가
    맞지 않으면 쓰지 않는다.
  - 버전: roblox-ts·TypeScript 는 D-8 상수, `@rbxts/compiler-types` 는 `index.ts` 에 새로 둔 `COMPILER_TYPES`(빌드는 검사하지 않음,
    `check-docs` 가 루트 `package.json` 과 같은지 봄), `@rbxts/netweave` 는 자기 `package.json` 의 peer 범위. TypeScript 는 roblox-ts 가
    읽는 것을 본다. 어긋나면 고칠 npm 명령을 찍고, npm 은 돌리지 않는다. 남은 일이 있으면 exit 1.
  - 검사: `transformer-init`(`tests/init` 의 템플릿·주석·다른 plugin fixture 를 기대 파일과 바이트 대조, CRLF 사본, 튜토리얼
    tsconfig 는 변화 없음, 두 번째 실행은 모두 kept, 다른 버전의 가짜 패키지에서 명령과 exit 1, tsconfig 없음·깨진 tsconfig),
    `transformer-init-build`(템플릿 tsconfig·Rojo 프로젝트·package.json 에 설치된 init 을 돌리고 매크로를 쓰는 게임을 `rbxtsc` 로
    빌드). `docs-tutorial` 은 Step 1 에서 init 을 실제로 돌리고 결과 파일을 새 표시 `docs:written` 으로 대조한다.
  - 음성 대조(cli.ts 를 고친 사본, 그 자리의 결과 확인도 함께 끔): plugins 를 안 더함 → `init-build` 가 `net.luau` 의 stub import 로
    실패, `init` 은 기대 파일과 달라 실패. incremental 을 그대로 둠 → `init-build` 에서 rbxtsc 가 transformer 의 incremental 오류.
    `tsBuildInfoFile` 을 남김 → rbxtsc 가 TS5069. 결과 확인은 두고 plugins 만 끔 → init 자신이 "came out wrong" 으로 exit 1 하고 파일을 두었다.
  - 문서: Step 1 은 roblox-ts 몫 tsconfig 를 쓰고 init 이 netweave 몫을 더하는 흐름, `npm create roblox-ts` 절은 fixture 를 가리킴, 손으로
    맞추는 법은 `## Details`. 사용자 결정(B+, 2026-11-29): 예제 파일은 그대로, 루트 README Quick start 에 기존 프로젝트용 세 줄.
