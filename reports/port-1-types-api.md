# netweave → roblox-ts 포팅 분석 ① 공개 API와 타입 시스템

## 결론 요약
1. **타입 계층은 TS 로 전부 옮겨진다.** 원본 reject 69건(24+37+8)이 TS 에서 **69/69** 컴파일 타임에 막혔다. `type function` 은 필요 없다. [실측]
2. **원본 분석기가 침묵한 21건 중 19건이 TS 에서는 막힌다**(안 맞는 정책, `store={}`, map 키, 스칼라 브랜드, 위조, `validate` 세탁, 제거 시 `nil` 등). 원본의 Views canary 2건도 잡힌다. [실측]
3. **호출 규약은 그대로다.** `nw.x()` 는 `.`, 뷰 메서드는 `:`, `(T?, string?)` 는 다중 반환, 호출 가능한 `t.u8` 도 런타임 변경 없이 맞는다. [실측]
4. **rbxtsc 3.0.0 은 `@ts-expect-error` 를 거부한다.** 음성 테스트는 같은 tsconfig 로 `tsc --noEmit` 에서 따로 돌려야 한다. [실측]
5. **새 위험 3가지**: ① import 생략이 선언 모듈을 지워 프로토콜 해시가 갈린다 ② `async` 핸들러가 ctx 재사용 검출을 우회한다 ③ 메서드 bivariance·readonly 별칭이 원본보다 느슨하다. ①은 런타임·규약으로, ②③은 타입으로 막는다(③ 일부 제외).
6. 타입 체크 비용은 문제가 아니다. 500채널 1.0 s, 2000채널 6.3 s(선형). 원본은 한 파일 100채널에서 "Code is too complex to typecheck". [실측]
7. **이 영역만 보면 A/B/C 모두 가능**하고 공개 `.d.ts` 는 셋이 같다. 그래서 `.d.ts`+ok/reject 스위트를 먼저 굳히는 것을 추천한다. 런타임을 어디까지 TS 로 쓸지는 ②③이 정한다.

**표기**: file:line 은 `netweave/` 기준(HEAD `d9f6185`+작업 트리). `w1/` 은 스파이크 폴더
`<scratchpad>\w1\`. **[실측]** = 실행해서 봄, **[추론]** = 소스·문서에서 이끌어냄.
환경: node 24.19, roblox-ts 3.0.0(TypeScript **5.5.3** 고정), @rbxts/types 1.0.963, @rbxts/compiler-types 3.0.0-types.0, luau-lsp 1.70.1(`--flag:LuauSolverV2=true`).

---

## 1. 공개 표면 전수 목록

### 1.1 `nw` 값 24개 (`src/netweave.luau`)
| 값 | 선언 | 정의 | 한 줄 |
|---|---|---|---|
| `milestone` | 105 | 같은 곳 | 빌드가 속한 마일스톤 문자열 `"M5"` |
| `types` | 114 | types/init | 타입 어휘 모듈(1.3) |
| `audience` | 122 | api/Audience:67, 79, 102, 139 | `everyone` `owner` `nearby(studs)` `select(fn)` |
| `command` `intent` `signal` | 126-128 | api/Channel:908, 948, 988 | C→S. 승인 필수 / 관측 입력(합침) / 권한 없음 |
| `query` | 129 | Channel:1023 | C→S→C 요청·응답 |
| `state` `event` | 130-131 | Channel:1107, 1267 | S→C 값 / 사건 |
| `replicate` | 147 | Channel:1186 | S→C 델타. `store` 로만 공급 |
| `store` | 159 | replication/Store:112, 164, 208 | `of` `charm` `replica` |
| `policy` `all` | 163-164 | api/Policy:317, 354 | 2단계 정책 선언, 좁힘 합성 |
| `allow` `deny` | 165-166 | Policy:174, 199 | 공유 Verdict 레코드를 채워 돌려줌 |
| `validate` | 170 | api/Trust:338 | 스키마로 검사·복사해 `(Trusted<T>?, string?)` |
| `observe` | 174 | api/Observer:306 | 모든 거부 관측, 해제 함수 반환 |
| `diagnostics` | 195 | Observer:433 | 채널·단계별 거부 집계(frozen) |
| `configure` | 236 | api/Config:701 | 심각도·한도 설정, 스냅샷 반환 |
| `config` | 266 | Config | `snapshot`(823) `describe`(847). **내부 함수까지 통째로 노출됨** |
| `namespace` | 290 | api/Namespace:125 | 채널 묶음 선언 → `.server` `.client` `.channels` `.name` |
| `protocol` | 317 | Namespace:356 | 합의 해시·이름(부르면 seal) |
| `signature` | 337 | Protocol:302 | 해시의 원문 텍스트 |
| `internal` | 473 | 같은 곳 | 비공개 이음매. 포트에서는 제외 대상 |

뷰 메서드(`api/View.luau`): 서버 `listen`(404) `handle`(414) `publish`(429) `broadcast`(435, everyone 만), 클라 `send`(450) `invoke`(460) `listen`(469). `replicate` 서버 뷰는 빈 테이블(422).

### 1.2 `nw` 타입 22개 (`src/netweave.luau`)
`Trusted`354 `Untrusted`362 `Ctx`364 `Verdict`365 `Rejection`366 `Stage`367 `Diagnostics`368 `Tally`369 `Protocol`370 `Views`371 `Severity`372 `Settings`373 `Policy`389 `Check`397 `Factory`405 `Audience`414 `Store`422 `Observer`430 `Snapshot`438 `Described`446 `Rules`454 `Limits`462.
채널 레코드 타입은 일부러 이름이 없다(`tools/exports.luau:104-127`). `Views<typeof ns.channels>` 로 부른다.

### 1.3 `t` (`src/types/init.luau`)
| 갈래 | 이름:줄 |
|---|---|
| 숫자(맨값·호출 겸용) | `u8`1104 `u16`1111 `u32`1118 `u53`1141 `i8`1148 `i16`1155 `i32`1162 `i53`1173 `f32`1192 `f64`1204 · `quantized`1241(함수) |
| 스칼라 | `boolean`1297 `string`1333(호출: 길이+옵션) `buffer`1344 |
| 데이터타입 | `vector2`1436 `vector3`1453 `unitVector3`1476 `cframe`1500(호출: 성분) `color3`1507 `instance`1521(호출: 클래스) `player`1596 |
| 복합 | `enum`1705 `literal`1739 `optional`1777 `array`1816 `map`1898 `set`1939 `struct`1978 `union`2047 · 비공개 `isType`1611 |
| 타입 17 | `Encoding`46 `Kind`54 `Descriptor`99 `Type`142 `PayloadOf`207 `OptionalPayload`274 `ArrayPayload`359 `MapPayload`393 `StructPayload`439 `UnionPayload`494 `EnumPayload`526 `Ranged`554 `TextOptions`570 `Text`595 `Componented`609 `InstanceOptions`618 `Classed`634 |

Roblox `EnumItem`, `Vector3int16`, `UDim2`, `NumberRange` 등은 **원본 어휘에 없다**(Kind 목록 54-70). `t.enum` 은 문자열 집합이다.

### 1.4 문서와 소스가 어긋난 곳(포팅 기준은 소스)
- `docs/tutorial/step9-naming-the-types.md:50` "핸들러의 `ctx.player` 는 `unknown`" → 지금은 `Context.Ctx` (`View.luau:357-361`).
- 같은 문서 :62-65 "정책 파라미터에는 `PayloadOf` 를 쓰지 말라" → `tests/tutorial_ok.luau` 가 별칭을 그대로 쓴다.
- `replicate` 리스너: 런타임은 제거 시 `nil` 을 넘기는데(`transport/Inbound.luau:478-489`, step6) 타입은 non-nil(`View.luau:227-237`). **원본의 타입 구멍**(아래 P18).

---

## 2. 타입 수준 보장 전수 목록

기준선 [실측]: 원본을 `w1/luau` 로 복사해 분석. ok 5파일 0건, `types_reject` **24**, `api_reject` **37**, `config_reject` **8**(모두 선언 개수와 일치). 옛 솔버에서는 reject 파일의 자기 줄 진단이 14/7/1 로 무너진다.

TS [실측]: `w1/src/shared/reject.ts` 71건(69+canary 2) → `node codes.js` `cases=71 missed=0`, `npx tsc --noEmit --skipLibCheck` 종료 0(미사용 지시문 0).

분류: **그대로** = TS 기본 기능 / **모양** = 타입 기교나 표기 변경 필요 / **런타임** / **불가**.

| # | 막는 것 (원본 위치) | TS | 방법 |
|---|---|---|---|
| 1 | 페이로드 추론: struct·array·optional·map·enum·union·literal·set (`types_reject` T1 T3-T7 T11 T14) | 그대로 | mapped type, 리터럴 추론 |
| 2 | 필드 누락한 `Type<T>` 대입 (T2) | 모양 | 팬텀 `(v:T)=>T` 로 불변화. 공변이면 통과해 버린다 |
| 3 | 세트/맵 엔트리 (T15) | 모양 | `Set<E>` vs `Map<K,V>` (§3) |
| 4 | 스키마 아닌 필드, `PayloadOf<number>` (T8-T10) | 그대로 | 제약 `extends Type<any>` |
| 5 | 생성자 인자 타입 (T12 T13 T18-T24) | 그대로 | 호출 시그니처. `instance(5)` 는 `keyof Instances` 로 더 좁음 |
| 6 | `optional` 기본값 종류·테이블 기본값 (T16 T17) | 모양 | 오버로드+조건부 파라미터 |
| 7 | G2 `rate` 필수 (A1 A2) · G1 `authorize` 필수 (A3 A4) · G3 `audience` 필수 (A7) · replicate `store`/`subject` (A20 A21) | 그대로 | 필수 프로퍼티. **설명 문구는 잃는다**(아래) |
| 8 | 다른 클래스의 키 금지 (A5 A6 A8 A14 A15 A22 A29) | 모양 | `authorize?: Forbidden<"이유">`. 문구가 진단에 그대로 나온다 |
| 9 | 오타 키 (A28 A33) | 그대로 | 초과 속성 검사. "Did you mean 'maxBytes'?" 까지 나온다 |
| 10 | 키 값 타입 (A30-A32) | 그대로 | — |
| 11 | G6 방향 (A9-A11 A23) | 모양 | 채널에 팬텀 서버/클라 뷰를 달고 `Views<D>` 가 꺼냄 |
| 12 | G3 `broadcast` 부재 (A12) | 모양 | `Audience<"everyone">` 조건부 |
| 13 | 신뢰 브랜드 (A13 A16-A18), 옵셔널·유니언 (A24) | 모양 | `T & TrustedMark`(unique symbol), 분배 조건부 |
| 14 | `validate(policy)` (A19), 공개 타입 음성 대조 (A25-A27) | 그대로 | — |
| 15 | 채널 필드 `read` (A34-A36), 스냅샷 쓰기 (G8) | 그대로 | `readonly`. 별칭 우회는 남음(§2.2 W2) |
| 16 | 네임스페이스에 스키마 (A37) | 그대로 | 제약 |
| 17 | `configure` 오타·값·비테이블 (G1-G7) | 그대로 | 인터페이스. 심각도 리터럴까지 잡음(원본 불가) |

**진단 문구** [실측]: 7번은 `Property 'rate' is missing in type … but required in type 'CommandSpec<…>'` 가 된다. 원본처럼 "왜/무엇으로 고칠지"는 안 나온다 → TSDoc 과 런타임 메시지로 보완. 8번은 `Type 'Policy<unknown>' is not assignable to type 'Forbidden<"A channel that authorizes is a command or a query. …">'`.

### 2.1 원본이 침묵하는 것 — 대조 (`w1/luau/tests/probe.luau` ↔ `w1/src/shared/reject_extra.ts`, `cases=39 missed=0`) [실측]
| 사례 | 원본 | TS |
|---|---|---|
| P1 다른 페이로드의 정책, P2 `authorize=5` | 침묵(런타임) | **막음** |
| P3 `store={}`, P4 store 값 모양 불일치 | 침묵 | **막음** |
| P5 query `returns=optional`, P6 map 키 struct/Vector3, P7 optional², P8 길이 없는 `array(optional)` | 침묵(런타임) | **막음** |
| P9 `"loud"` 심각도, P10 charset+pattern, P11 옵션 오타 | 침묵(런타임) | **막음** |
| P13 스칼라 `Untrusted`→`Trusted<number>` | 침묵(원리상 불가, Trust.luau:71-80) | **막음**. 산술도 됨 |
| P14 `{x=1,__nwTrusted=true}` 위조 | 침묵(의도) | **막음**(unique symbol). 남는 탈출구는 `as` |
| P15 `validate(S, untrusted)` 세탁 | 침묵("too complex", DESIGN-API:639-656) | **막음** |
| P16 send 초과 키 | 침묵 | **막음**(리터럴만) |
| P18 replicate 제거 `nil` 미검사, P19 얼린 값에 쓰기, P20 ctx 쓰기 | 침묵 | **막음** |
| P22 `rate=inf`, P24 `publish` subject 종류 | 침묵 | 침묵 → **런타임** |
| P23 변수로 넘긴 오타 키 | 막음 | 기본형은 **침묵**. `Exact<S>` 변형이면 막고 인라인 정책 추론도 유지(`misc/exact.ts` E1 E2) |
| P12 P17 P21 P25-P28 | 막음 | 막음 (P26b 빈 struct 는 TS 만) |
| P30-P32 async 핸들러/정책/query 핸들러 | 해당 없음 | **막음**(§3-9) |
| canary C1 C2 `local v: Views<D> = ns` | **진단이 사라짐**(View.luau:318-346) | 정상적으로 잡힘 |
| 나쁜 채널 하나가 형제 타입 파괴 | 13건(DESIGN-API:798-806) | 그 채널 1건만(E8) |
| `any` 정책을 `all` 로 합성 | 네임스페이스 파괴(tutorial/mistakes.md:85) | 새지 않음(E7) |

### 2.2 TS 가 원본보다 **약한** 것 [실측] `w1/misc4/weak.ts` ↔ `luau/tests/weak.luau`
| 사례 | 원본 | TS | 대책 |
|---|---|---|---|
| W1 `Sender<{x,y}>` 를 `Sender<{x}>` 로 | 막음 | **통과**(`:` 방출용 메서드 문법은 bivariant) | 뷰 8종에 `in`/`out` 변성 표시 → 막힘, ok·reject 전부 그대로 통과 확인 |
| W2 `const c: {rate?: number} = ns.channels.fire; c.rate = 1e9` | 막음 | **통과**(readonly 는 대입성에 무관) | 채널을 불투명 타입으로(필드 비공개) |
| W3 얼린 값을 가변 파라미터로 `mutate(v)` | 침묵 | struct 는 통과, 배열·맵은 막힘 | 런타임 freeze 유지 |
| W4 `Inbound<Untrusted>` → `Inbound<Trusted>` | 막음 | 막음 | 변성 표시 병행 |

### 2.3 양쪽 모두 런타임인 것(포트에서 빠뜨리면 안 됨)
범위·정수성(types:1045-1063)·`quantized` 나눗셈(1241-1280), 패턴 비용(770, 1011-1014), `unitVector3` 성분(types:1400-1419), `burst<rate`(Channel:661), 정적 프레이밍 `maxBytes`(Channel:867-882), 핸들러 이중 등록(View:381), 채널 재사용·seal 뒤 선언·서버 전용 위치(Namespace:148, 164, 202), 스키마 위조 `isType`(types:1611). `any`/`as never` 우회가 남으므로 Channel 의 런타임 검사층(579-785)도 **유지 필수**(P41 실측).

---

## 3. TS/rbxts 로 옮길 때 걸리는 API 모양

| # | 항목 | 실측/추론과 결론 |
|---|---|---|
| 1 | `.`/`:` | [실측] 네임스페이스 함수·함수형 프로퍼티 → `nw.command(...)`, 인터페이스 메서드 문법 → `combat.server.fireWeapon:listen(...)` (`out/server/main.server.luau`). mapped/조건부 타입을 거쳐도 유지. `const f = s.send` 는 rbxtsc 가 거부 |
| 2 | 맨값+호출 겸용 `t.u8` / `t.u8(0,10)` | [실측] `interface Ranged<T> extends Type<T> { (min,max): Type<T> }` → `t.u8(0, 10)`. A 에서 `setmetatable(…, {__call})` 도 그대로 방출(`out/shared/lib.luau`). 식별자 `self` 는 rbxtsc 예약어 |
| 3 | 다중 반환 `(T?, string?)` | [실측] `LuaTuple<[T, undefined] \| [undefined, string]>` → `local price, why = …:invoke(1)`, 구조분해 뒤 **판별 좁히기 동작**(원본에 없는 이점) |
| 4 | 정책 팩토리의 선택적 2번째 반환(서버 스테이지) | [실측] `Check<T> \| LuaTuple<[Check<T>, Stage]>` + 사용자 `return $tuple(check, stage)` → `return f, g` |
| 5 | nil / undefined | [실측] 옵셔널 필드는 `?:` 로 매핑해야 생략 가능(`StructPayload` 가 키를 나눔). 최상위 옵셔널은 `T \| undefined` |
| 6 | 배열·맵·세트 | [실측] `T[]`/`Map`/`Set` 이 각각 Luau 배열 / `{[k]=v}` / `{[k]=true}` 로 방출 → **와이어 표현과 동일, 변환 불필요**. 송신 쪽은 `DeepReadonly` 로 받아 `ReadonlyArray` 도 허용. 고정 길이 구멍 배열 `(T\|undefined)[]` 가능(`.size()` 는 `#` 라 믿을 수 없음) |
| 7 | 튜플 | 원본에 없음. 필요하면 고정 `array` |
| 8 | 유니언 | [실측] `{tag, value}` 판별 유니언. 원본의 "별칭을 파라미터로 먼저 써야 리터럴이 검사됨" 순서 문제(`tests/types_ok.luau:334`)가 없다 |
| 9 | **async 핸들러** | [실측] `=> void` 파라미터는 `async` 를 받아들인다(`misc/exact.ts`). TS.async 는 즉시 Promise 를 돌려주므로(RuntimeLib) 원본의 yield 검출(호출 전후 generation 비교, Inbound:371-377, 527-542)이 **못 보고**, 핸들러 오류도 `handler` 단계에 안 잡힌다 [추론]. `listen<R>(h: (…) => R & Sync<R>)` 로 막고 표현식 본문은 허용(P30 P39). `() => undefined` 는 표현식 본문을 깨뜨려 부적합(E4) |
| 10 | Instance / Player | [실측] `t.instance("Sound")` → `Type<Sound>`(원본은 `Instance` 뿐, types:1517). `t.player: Type<Player>` |
| 11 | Vector3/CFrame/Color3/buffer | [실측] 전역 타입 그대로. 브랜드된 Vector3 의 `.add/.mul` 도 `+`/`*` 로 방출 |
| 12 | 브랜드된 값의 rbxtsc 매크로 | [실측] `number & Mark` 산술·비교·템플릿, `string & Mark` `.size()`, `T[] & Mark` for-of/`.map`/`[i]`, Map/Set 순회 모두 정상(`src/shared/shapes.ts`). 오류 0 |
| 13 | Luau 예약어 필드명 | [실측] `end` `nil` `local` `"with-dash"` 스키마 키 가능(`reservedValue["end"]`) |
| 14 | import 형태 | [실측] `export = nw` 에 `import nw`, `import * as`, 이름 import, `import =` 모두 타입 통과. `const types`+`namespace types` 병합으로 `t.PayloadOf<…>` 가능(`misc3`) → 원본 실수 #10(값 테이블은 타입을 못 나름)이 사라짐 |
| 15 | `declaration: true` | [실측] 비공개 unique symbol 을 인라인으로 쓰면 **TS4023**(`combat` 등 24건, v1 은 `misc/index.v1.d.ts.txt`). 브랜드를 공개 이름의 인터페이스(`TrustedMark`)로 감싸면 0건, 출력도 읽힌다 |
| 16 | **모듈 순서·import 생략** | [실측] 타입으로만 쓴 `import { admin } from "shared/admin"` 은 **require 자체가 사라진다**(`out/client/b.client.luau` 빈 파일). 선언이 부작용이므로 클라 해시에서 `admin` 이 빠져 **모든 클라가 `protocol` 에서 거부**된다 [추론: Namespace/Protocol]. `import "shared/admin"` 은 유지됨. `verbatimModuleSyntax` 는 CommonJS 라 불가(TS1286) |
| 17 | seal 경합 | 원본: netweave require 뒤 선언 전에 yield 하면 첫 수신이 seal(Namespace:114-123). [실측] `TS.getModule` 은 `game.Loaded:Wait()`(RuntimeLib:26), `TS.import` 는 `WaitForChild`(53). 로드 뒤에는 즉시 반환하므로 위험은 작다 [추론]. 미확인 — Studio 필요 |
| 18 | 서버 전용 선언 | `debug.info(2,"s")`(netweave.luau:293) → A 에서도 `local source = debug.info(2, "s")` 로 방출 [실측]. rbxts 서버 코드는 ServerScriptService 로 나가 검사가 그대로 유효 [추론]. 추가로 rbxtsc 가 server→shared import 를 컴파일 오류로 막음 [실측]. 단 서버 파일에서 `nw.namespace` 를 부르는 것 자체는 **타입으로 못 막는다** |
| 19 | truthiness | [실측] TS `if (n)` → `n ~= 0 and n == n and n`. A 로 런타임을 옮길 때 `!== undefined` 로 써야 의미가 같다 → ② |
| 20 | 추론 한계 | [실측] 인라인 `authorize: nw.policy(() => (ctx, shot) => …)` 는 `data` 에서 추론됨(키 순서 무관, P33). `nw.all(…, 인라인 정책)` 안에서는 `unknown`(E6) → 주석 필요. 원본은 주석 없는 정책이 이 문제를 안 겪지만 애초에 검사도 안 함(P1) |
| 21 | Luau 소비자 | [추론] rbxtsc 출력에는 Luau 타입이 없다. A 로 가면 **순수 Luau 사용자는 타입 계층 전체를 잃는다** |

---

## 4. 스파이크 결과 (모두 `w1/`)

| 스파이크 | 명령 | 결과 |
|---|---|---|
| (a) 스키마 14갈래 추론 `src/shared/types_ok.ts` | `npx rbxtsc` | 종료 0. `Equal<>` 정확 일치 단언 포함 |
| (b) 채널 7종 전부 선언·송신·수신, trade/config ok `src/shared/api_ok.ts` `combat.ts` `server/` `client/` | 〃 | 종료 0 |
| 브랜드+매크로 `src/shared/shapes.ts` | 〃 | 종료 0 |
| (c) reject 69+2, 추가 39 | `npx tsc --noEmit --skipLibCheck -p .` | 종료 0, 놓친 것 0 (`node codes.js …`) |
| (c′) 같은 파일을 rbxtsc 로 | `npx rbxtsc` | **종료 1**, 110/110 이 `Usage of @ts-ignore, @ts-expect-error … are not supported!` |
| skipLibCheck 없이 | `npx tsc --noEmit -p .` | 종료 2. 오류는 전부 @rbxts/types 1.0.963 내부(14건, 그중 `selector.d.ts` 12건), 우리 `.d.ts` 는 0건 → ③ |
| A 축소판 `impl/` | `npx rbxtsc` | 종료 0(`self` 이름만 거부됨) |
| B 실배치: 원본 `src/*.luau`+`.d.ts` 를 `@rbxts/netweave` 로 | `npx rbxtsc` | 종료 0, `TS.import(…, "@rbxts", "netweave", "src", "netweave")`. 런타임 require 는 미확인 — Studio 필요/③ |

**타입 체크 비용**(`node perf.js`, `tsc --extendedDiagnostics` 3회 중앙값, 선언+수신+송신 포함)
| 사례 | check s | instantiations | 비고 |
|---|---|---|---|
| 빈 파일 | 0.02 | 84 | total 0.32 s |
| struct 폭 100 / 1000 / 5000 | 0.07 / 0.18 / 0.41 | 3,478 / 25,647 / 124,147 | 선형 |
| 유니언 100 / 500 / 5000 분기 | 0.13 / 0.30 / 1.47 | 19,159 / 92,759 / 920,759 | 선형 |
| 인라인 중첩 100 | 0.12 | 14,685 | OK |
| 인라인 중첩 **120 이상** | — | — | **tsc 크래시**(`Debug Failure`, 300 은 스택 오버플로) |
| 변수로 끊은 중첩 100 + `send` | 0.12 | — | **TS2321** Excessive stack depth |
| 채널 50 / 200 / 500 / 1000 / 2000 (9필드) | 0.20 / 0.46 / 0.97 / 2.21 / 6.34 | 30k / 118k / 293k / 585k / 1.17M | 인스턴스화 한도(5M)에 여유 |
| rbxtsc 전체 벽시계: 빈 / 50 / 500 채널 | 1.4 / 1.6 / 3.5 s | | 방출 포함 |
| 원본 luau-lsp 벽시계: 1 / 50 / **100** / 200 채널 | 1.9 / 2.7 / 3.6 / 5.8 s | | 100 에서 "Code is too complex", 200 에서 진단 1,003건 |

TS 쪽 실질 한계는 중첩 깊이 약 100 이며 실제 스키마에서는 닿지 않는다 [추론].

---

## 5. API 변경 제안

### 5.1 필수 (안 하면 컴파일이 안 되거나 보장이 샌다)
| 변경 | 이유 | 원본과 달라지는 점 |
|---|---|---|
| `t.map`→`Map<K,V>`, `t.set`→`Set<E>`, 옵셔널 필드→`?:` | rbxts 표현(§3-5,6) | 타입만. 런타임 테이블은 동일 |
| `Type<T>` 불변 팬텀, 스키마·브랜드·정책 키는 unique symbol | T2, P14 | `__payload`/`__nwTrusted` 이름이 사라짐 |
| 브랜드를 공개 인터페이스 `TrustedMark`/`UntrustedMark` 로 | TS4023 | 이름 2개 추가 |
| 다른 클래스의 키는 `?: Forbidden<"이유">` | 문구 보존 | 진단 형태만 |
| `listen`/`handle` 이 Promise 반환 거부 | §3-9 | 새 제약(Luau 에는 없던 실수) |
| 뷰에 `in`/`out` 변성 표시 | W1 W4 | 없음 |
| `replicate` 리스너 값 `DeepReadonly<T> \| undefined` | 런타임 사실(P18) | 원본 타입 구멍 수정. 사용자는 `undefined` 검사가 필수가 됨 |
| reject 스위트는 `tsc --noEmit` 별도 타깃 | rbxtsc 거부 | 도구(③) |
| 선언 모듈을 한 index 에서 **부작용 import** 하는 규약 + 런타임 보조 검사 | §3-16 | 새 규약. 원본의 네임스페이스별 digest 가 어긋난 이름을 알려 줌 |

### 5.2 선택
| 변경 | 이점 | 비용 |
|---|---|---|
| `authorize: Policy<PayloadOf<D>>` 검사 | P1 | 주석 없는 정책은 `unknown` 이라 호환. 거의 공짜 → **추천** |
| 스칼라도 브랜드 | P13 | `Trusted<number>` ≠ `number` 로 의미 변화(원본은 동일) → **추천** |
| `validate` 가 `Untrusted` 거부 | P15 | 없음 → **추천** |
| 채널 레코드 불투명화 | W2 | `ns.channels.x.rate` 를 읽던 코드가 깨짐 → **추천** |
| `t.instance(name)` 구체 클래스, `t.literal(7)` 숫자 리터럴 유지 | 좁음 | 없음 → **추천** |
| `store` 를 `Store<subject, data>` 로 | P3 P4 | `store.of(new Map())` 형태 강제. 레코드 객체 입력은 오버로드 필요 |
| 정책 config 타입 `policy<T, C>` → `owns({ slots: 3 })` | 오타 방지(`misc3`) | 팩토리는 `Partial<C>` 를 받아야 함(맨값은 `{}`) |
| `Exact<S>` 로 변수 스펙의 오타 키 차단 | P23 | 진단이 길어짐 |
| `t.enum("a","b")` 가변 인자 표기 | TS 관용 | 원본 런타임은 집합 테이블만 받음 → B 에서는 불가 |
| 깊은 오염(`Deep<T>`, 필드까지 브랜드) | 원본이 "불가"라 한 한계를 넘음(`misc3`) | 산술 뒤 소실, 진단 장황. 기본값으로는 비추천 |
| `invoke` 의 Promise 판 / query `handle` 의 async 허용 | TS 관용 | 런타임 변경(②). 원본은 query 핸들러의 yield 를 허용함(tutorial/mistakes.md:109-132) |
| 서버 스테이지를 `$tuple` 대신 `{ check, server }` 객체로 | 가독성 | B 에서는 런타임 변경 필요 |
| `nw.internal`, `config.reset` 등 비공개는 타입에서 제외 | 표면 축소 | 없음 → **추천** |

---

## 6. 전략별 평가 (이 영역에 한정)

| | A 런타임까지 TS | B Luau 런타임 + `.d.ts` | C 층별 혼합 |
|---|---|---|---|
| 공개 타입 | 동일한 `.d.ts` 를 소스에서 생성. 구현부에 `as` 다수 | 손으로 쓴 `.d.ts`(스파이크 `pkg/netweave/index.d.ts` 198줄로 전 표면) | 동일 |
| API 모양 자유 | 5.1·5.2 전부 가능 | 원본 런타임이 받는 모양만(`enum` 집합, `$tuple` 스테이지) | 바깥(api/) 층만 TS 면 거의 전부 |
| 타입↔런타임 드리프트 | 컴파일러가 잡음 | **안 잡힘**. ok 파일의 런타임 실행과 공개 값 목록 대조(`tools/exports` 에 해당)가 필요 | api 층은 잡히고 codec 경계만 수동 |
| 선언 런타임 검사(§2.3) | 다시 써야 함. truthiness·오류 level(`error(…, 3)`) 주의 | 그대로 | api 층은 다시 씀 |
| Luau 사용자 | 타입 계층 상실(§3-21) | 그대로 유지 | api 를 TS 로 하면 상실 |
| 원본 추적(develop 진행 중) | 수동 재포팅 | 동기화 쉬움, `.d.ts` 만 갱신 | 중간 |
| 이 영역 위험 | 중: 재작성량, 의미 차이 | 저: 이미 컴파일·배치까지 확인 | 중: 경계 2개 |

이 영역만의 추천: **공개 `.d.ts` 와 ok/reject 스위트를 먼저 확정**(세 안 공통)하고, 첫 동작 버전은 B 형태가 가장 싸다. 다만 ②(성능·방출 품질)와 ③(테스트·배포)의 근거가 A/C 를 뒷받침하면 같은 `.d.ts` 를 계약으로 층을 하나씩 바꿀 수 있다.

---

## 사용자가 정해야 할 것
1. **순수 Luau 사용자도 계속 지원하나?** 지원이면 A 는 탈락에 가깝다. 추천: TS 패키지는 TS 사용자 전용으로 정의하고 Luau 원본은 별도 유지.
2. **원본과 의미가 달라지는 강화(스칼라 브랜드, `validate` 세탁 차단, 채널 불투명화, 제거 시 `undefined`)를 기본으로 넣나?** 추천: 전부 넣는다.
3. **async 핸들러**: 전면 금지인가, query `handle` 만 허용인가? 추천: 1차는 전면 금지, query 는 ② 확인 뒤.
4. **표기**: 원본 이름 유지인가 TS 관용화(`t.enum("a","b")`, 객체 스테이지)인가? 추천: 1차는 원본 이름 유지, 관용 표기는 덧붙이는 오버로드로.
5. **네임스페이스 등록 방식**: 관례(index 에서 부작용 import)인가 명시 API(예: 선언 목록을 넘기는 함수)인가? 추천: 관례+문서+digest 메시지로 시작.

## 확신도 낮은 주장
- §3-9: async 핸들러가 원본 yield 검출을 우회한다는 것은 소스 추론이며 실행해 보지 않았다(Studio 필요).
- §3-17: rbxts 의 `WaitForChild`/`game.Loaded` 가 seal 경합을 실제로 일으키는지 미확인 — Studio 필요.
- §3-16: 해시 불일치로 이어진다는 결론은 추론. 생략 자체만 실측.
- B 실배치의 런타임(문자열 require `"./api/Audience"` 가 `node_modules` 폴더 안에서 동작하는지) 미확인 — Studio 필요 / ③.
- 성능 수치는 이 PC 단일 환경·합성 스키마. 거대 단일 프로젝트(여러 네임스페이스 파일+UI 코드)에서는 재지 않았다.
- 원본 벽시계는 luau-lsp CLI 프로세스 전체 시간이라 TS check time 과 직접 비교하면 안 된다(한도 도달 지점만 비교 가능).
- `DeepReadonly` 가 사용자 정의 클래스 인스턴스·제네릭 래퍼에서 어떻게 보이는지 시험하지 않았다.
