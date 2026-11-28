# netweave → roblox-ts 포팅 분석 ② 런타임 · 와이어 · 보안 · 성능

## 결론 요약

1. **[실측] 런타임은 rbxtsc 로 옮겨진다.** Buffer·Delta·Batch·Inbound 전체와 Serdes 핫패스를 TS 로 옮겨 원본 트리에 끼웠고, 원본 런타임 테스트 18종이 모두 exit 0 이었다(§3).
2. **[실측] 규율 있게 쓰면 속도 차이는 거의 없다.** lune 9프로세스 중앙값 0.96~1.04x, `readVarint` 만 0.75x(더 빠름). 순진한 루프는 Delta 에서 1.08~1.09x. Studio native codegen 은 미확인.
3. **[실측] 와이어 호환은 유지된다.** 같은 선언에서 해시가 같고, 400배치(2,000패킷)의 바이트가 동일하며 양방향 디코드 거부 0. Roblox 데이터타입과 Instance 는 Studio 필요.
4. **[실측] 위험은 emit 이 아니라 "컴파일되는 오역"이다.** `!string.find()`, `utf8.len() === undefined` 는 오류 없이 검증을 꺼 버린다. 포팅 실수 23종 중 **13종만** 기존 테스트가 잡았다(§5).
5. **[소스 실측, 실행은 안 함] C(혼합)는 방향 제약이 있다.** package 출력에서 import 가 있는 TS 모듈은 `_G[script]` 를 요구해 Luau 쪽 `require` 로 부를 수 없다. 의존은 TS → Luau 로만.
6. **[실측] `--!native`/`--!optimize`/`--!strict` 는 남길 수 있다.** 파일 첫머리의 `//!` 만 유효하고, 함수 단위 `@native` 는 불가.
7. 이 영역의 추천: **첫 릴리스는 B**, TS 런타임이 필요하면 **leaf 부터 A** 로 가되 §5 의 테스트 구멍을 먼저 메운다.

표기: [실측] = 소스 확인 또는 스파이크 실행. [추론] = 근거에서 이끌어낸 판단. file:line 은 `netweave/` 기준. 스파이크 루트 `w2` = `<scratchpad>\w2`.
환경: roblox-ts 3.0.0(TypeScript 5.5.3), @rbxts/types 1.0.963, @rbxts/compiler-types 3.0.0-types.0, lune 0.10.5, Windows 11.

---

## 1. 모듈 의존 그래프와 포팅 순서

[실측] `python w2/deps.py` → `no cycle; edges 80`. 29개 파일, 총 20,308줄, 주석·빈 줄 제외 **9,094줄**(`w2/count.py`). 절반 이상이 주석이다.

| 층 | 모듈 (코드줄) | 외부 API | 난이도 | 이유 |
|---|---|---|---|---|
| 0 | `codec/Buffer` (457) | `buffer`, `bit32` | 하 | 완료(스파이크). emit 이 원본과 거의 같음 |
| 0 | `types/init` (886) | `typeof`, `string`, 약참조, `__call` | **상** | ① 의존. 콜러블 테이블 + 타입 추론 |
| 0 | `api/Config` (402) `Audience` (49) `Transport` (47) `Store` (54) | 없음 | 하 | Config 의 타입만 ① 의존 |
| 0 | `api/Context` (142) | RunService, `Character`, `FindFirstChildOfClass`, `os.clock` | 중 | 메타테이블 2개 + `rawset/rawget` |
| 0 | `transport/Budget` (98) `Link` (87) | Link: RemoteEvent, UnreliableRemoteEvent, ReplicatedStorage | 하 | Link 는 Studio 에서만 검증 |
| 1 | `codec/Ir` (703) | `bit32` | 중 | `Node` 가 선택 필드 30개 남짓인 한 타입. `any` 대신 설계 필요 |
| 1 | `api/Observer` (172) `Policy` (149) | `debug.traceback` / `select("#")`, `__call` | 중 | Policy 타입은 ① |
| 1 | `transport/Batch` (362) | `buffer` | 하 | 완료(스파이크) |
| 2 | `codec/Serdes` (1,662) | `buffer`, `utf8`, Vector/CFrame/Color3/Instance | **상** | 절반 이상이 8단 unroll. 핫패스는 스파이크 완료 |
| 2 | `api/Protocol` (260) | `bit32`, `string` | 하 | 해시 입력 문자열이 바이트 단위로 같아야 함 |
| 2 | `Baseline` (141) `Pacer` (58) `Recipients` (211) | Recipients: Players | 하~중 | nil 키 대체값, 약참조 |
| 2 | `transport/Query` (220) | `coroutine`, `task.spawn`(주입) | 중 | yield/resume, 순회 중 변경 회피 |
| 3 | `replication/Delta` (332) | – | 하 | 완료(스파이크) |
| 3 | `transport/Inbound` (666) | – | 중 | 완료(스파이크). 진리값·nil 함정이 가장 많음 |
| 3 | `transport/Outbound` (242) `api/Trust` (106) | `buffer` | 중 | Outbound 는 varargs `guarded` |
| 4 | `api/Channel` (571) `replication/Tick` (300) | – | 중 | Channel 은 type function 중심, ① 의존 |
| 5~6 | `api/View` (248) → `api/Namespace` (242) | `coroutine` | 중 | ① 의존 |
| 7~8 | `transport/Driver` (136) → `netweave` (91) | RunService.PostSimulation, Players.PlayerRemoving, `debug.info(2,"s")` | 중 | Studio 에서만 검증 |

추천 순서: Buffer → Ir → Batch → Serdes → Delta → Protocol → Budget/Baseline/Pacer/Query → Recipients/Outbound/Inbound/Tick → Config/Observer/Context/Policy → types → Channel/View/Namespace → Link/Driver/netweave. [추론] codec 을 먼저 하면 바이트 비교로 즉시 검증된다. `types` 는 ① 결론 뒤로 미룰 수 있다(Ir 은 descriptor 모양에만 의존).

## 2. 옮기기 어려운 Luau 구성요소 인벤토리

[실측] `python w2/count.py`(주석 제외, 정규식이라 수 % 오차 가능). 괄호 안은 `src/types` 제외 수.

| 구성요소 | 수 | 대표 위치 | rbxts 대응 | 런타임 비용 |
|---|---|---|---|---|
| `buffer.read*/write*` | 162 | `codec/Buffer.luau:238,1044` | `buffer` 네임스페이스 그대로 | 0. 이름이 그대로 남아 fastcall 조건 유지 |
| `bit32.*` | 23 | `codec/Buffer.luau:350` | `& | ^ <<` 또는 `bit32.*`. **`>>` → `arshift`, `>>>` → `rshift`** | 0 |
| `setmetatable` | 9 (5) | `api/Context.luau:105,164` `api/Policy.luau:238` | `setmetatable` 그대로 | 0. `__call` 타입은 ① |
| 약참조 `__mode="k"` | 3 (2) | `api/Trust.luau:278` `transport/Recipients.luau:79` | `new WeakMap()` → 같은 emit | 0 |
| `coroutine.*` / `task.*` | 6 / 2 | `transport/Query.luau:316-361` `api/Namespace.luau:482` `transport/Driver.luau:80` | 그대로. `yield` 는 `LuaTuple<unknown[]>` 캐스트 | 0. `async/await` 는 Promise 런타임이라 금지 |
| 다중 반환 타입 | 26 | `codec/Buffer.luau` `claim`/`span`/`mark` | `LuaTuple` + `$tuple` → `return a, b` | 0. 단 비교·부정에 직접 쓰면 테이블이 됨(§5 T1, T2) |
| varargs 값 전달 | 실제 사용처는 `Outbound.guarded` 와 생성자류 | `transport/Outbound.luau:195` | `...args` → `{ ... }` + `unpack(args)` | 66 → 135 ns/호출(`w2/varg.luau`) + 테이블 1개. nil 구멍 유실 |
| `select("#")` | 8 (2) | `api/Policy.luau:355` | `args.size()` 는 nil 구멍에서 다름. `select` 는 타입 있음 | 0 |
| `table.pack`, `string.pack` | 0 | – | – | – |
| `#` 길이 | 60 (52) | `codec/Serdes.luau` 18곳 | `.size()` → `#` | 0. `Map/Set.size()` 는 O(n) 루프 |
| 1-기반 인덱스 | 숫자 for 53 | Serdes 17, Delta 7 | `arr[i]` → `arr[i + 1]`. **`$range(1, n)` + `arr[i - 1]` 은 `arr[i]` 로 접힘** | `$range` 는 0 |
| `table.create` / `sized()` | 12 / 33 | `codec/Ir.luau:449` | `table.create<T>(n)` 은 배열 반환이라 캐스트 불필요 | 0 |
| `table.freeze/clone/clear/isfrozen` | 49/18/16/1 | `transport/Inbound.luau:164` | 그대로 | 0 |
| `table.move` | 1 | `codec/Buffer.luau:803` | `.move()` → 중간 변수가 낌 | 무시 가능 |
| `pcall` / `xpcall` | 14 / 6 | `transport/Inbound.luau:372,1293` | 그대로(인자 전달 포함) | 0. `try/catch` 는 클로저 2~3개 + RuntimeLib |
| `error(msg[, level])` | 135 (117) | Channel 33, Serdes 25 | `error()` 그대로. **`throw` 는 level 을 못 준다**(위치 접두어가 붙음) | 0 |
| 일반화 반복 `for k, v in t` | 125 (114) | Ir 18 | `Map/Set/Array` for-of → `in t` / `pairs()` | 0. 루프 안 삭제는 기존과 동일 |
| `: any` / `::` 캐스트 | 587 / 298 | Serdes, Outbound | rbxtsc 가 **`any` 값 사용을 거부**. `unknown` + 구조 타입 | 0. 작업량의 대부분 |
| 상대 문자열 require | 80 | 모든 모듈 | `import` → `TS.import(script, ...)` | 로드 시 1회. RuntimeLib 필수 |
| `--!strict` / `--!optimize 2` | 29 / 29 | 모든 파일 | `//!` 지시 | §3.4 |
| `--!native`, `@native` | **0** | – | 파일 단위만 가능 | 원본도 안 씀 |
| `type function` | 33 (25) | Channel 15 | TS 조건부 타입 | ① |
| 보간 문자열 | 754 (526) | types, Channel, Namespace | 템플릿 리터럴 → 보간 | 0 |

## 3. 핫패스와 emit 비교

### 3.1 핫패스 근거

| 경로 | 근거 |
|---|---|
| Serdes fused writer/reader | `bench/RESULTS.md`: 원본 encode 는 상한의 4.33x, decode 2.81x (Studio, `fbcc766`). 이름으로 부른 `buffer.*` 만 fastcall |
| 배열 원소 루프와 `table.clone(template)` | `codec/Serdes.luau:2047` 부근, RESULTS "The reader, priced" |
| Delta differ/merger | 구독자×수신자마다 매 틱 (`replication/Delta.luau`) |
| `Batch.read` + Inbound dispatch | 패킷마다 (`transport/Batch.luau:631`) |

[실측] 원본 재현: `lune run bench/decode` 3회 netweave 21,305~21,401 ns, `bench/profile` 14,552~14,957 ns. RESULTS 의 lune 값(20,936~21,413 / 14,443)과 맞는다.

### 3.2 옮긴 것과 동치

| 대상 | TS 줄 | emit 과 원본의 차이 |
|---|---|---|
| Buffer 전체 | 494 | 실질 동일. `Codec.x` 테이블 접근이 지역 함수로 바뀜, 빈 `return` 에 `nil` |
| Serdes: fused writer/reader, exact array writer, dynamic array reader | 576 | 조건 분기 사슬이 같은 모양으로 유지됨 |
| Delta 전체 | 338 | 실질 동일(`old == nil` 식, `LuaTuple`) |
| Batch 전체 | 447 | 실질 동일. `TS.try` 사용 없음 |
| Inbound 전체 | 766 | `??` 가 임시 변수로 풀림, `table.remove` → `pop` 인라인 |

동치 [실측]: `python hybrid.py hybC Buffer,Fused,Delta,Batch,Inbound` 후 `lune run tests/<m>_runtime` (buffer ir serdes delta baseline store replication budget protocol transport query fuzz hostile api config observer types example) → **18/18 exit 0**. 원본 트리도 18/18. 순진한 판 hybN 도 18/18 (순진함은 속도만 바꿨다).
한계: import 줄만 `require("./X")` 로 바꿔 돌렸다. `roblox_runtime` 은 Studio 전용이라 돌리지 않았다.

원본과 emit 나란히(대표, `codec/Serdes.luau:713` 상당):

```lua
-- 원본                                              -- rbxtsc 3.0.0 emit
local out, at = claim(size)                          local out, at = claim(size)
local v1 = value[n1]                                 local v1 = value[n1]
if v1 == nil or not (v1 >= lo1 and v1 <= hi1)        if v1 == nil or not (v1 >= lo1 and v1 <= hi1)
   or (i1 and v1 % 1 ~= 0) then                         or (i1 and v1 % 1 ~= 0) then
  refuseField(r1, v1)                                  refuseField(r1, v1)
if s1 == 1 then buffer.writeu8(out, to1, raw1)       if s1 == 1 then buffer.writeu8(out, to1, raw1)
```

### 3.3 마이크로 벤치 [실측]

`python runmb.py 9 luau hybC hybN hybO` (순서 교차, 프로세스 중앙값 9개의 중앙값 [최소..최대], ns/op). **lune 수치이며 Studio VM·native codegen 과 다를 수 있다.** hybC = 규율형 TS, hybN = `for (let i…)`·`switch`, hybO = hybC 에서 `--!optimize 2` 제거.

| 항목 | 원본 | hybC | hybN | hybO |
|---|---|---|---|---|
| Buffer.writeU16 | 26.0 [25.9..32.7] | 26.1 [25.8..29.9] 1.00x | 25.9 1.00x | 25.9 1.00x |
| Buffer.readU16 | 23.8 [23.2..25.7] | 23.8 [23.7..24.7] 1.00x | 24.0 1.01x | 23.8 1.00x |
| writeVarint(300) | 45.3 [44.3..51.0] | 46.1 [44.4..47.0] 1.02x | 45.7 1.01x | **61.6 1.36x** |
| readVarint(300) | 85.4 [83.9..87.5] | **63.7 [62.4..65.1] 0.75x** | 63.9 0.75x | 79.4 0.93x |
| Serdes ArrayHeavy encode (패킷) | 13,328 [13,234..13,596] | 13,515 [13,280..13,847] 1.01x | 13,715 1.03x | 13,497 1.01x |
| Serdes ArrayHeavy decode (패킷) | 22,601 [21,821..23,571] | 23,433 [22,805..31,841] 1.04x | 23,676 1.05x | 23,477 1.04x |
| Delta.write 무변화 | 675.7 [660..710] | 669.8 [653..720] 0.99x | 727.7 [716..765] **1.08x** | 663.5 0.98x |
| Delta.write 1필드 | 743.0 [734..776] | 737.0 [715..979] 0.99x | 808.9 [801..838] **1.09x** | 757.3 1.02x |
| Delta.apply 1필드 | 717.1 [712..741] | 691.4 [685..729] 0.96x | 711.8 0.99x | 709.4 0.99x |
| Inbound.receive (패킷) | 1,292 [1,271..1,366] | 1,306 [1,283..1,399] 1.01x | 1,301 1.01x | 1,349 1.04x |
| Batch.writePacket 소형 | 652.7 [641..678] | 623.6 [603..679] 0.96x | 627.0 0.96x | 661.8 1.01x |

읽는 법:
- `readVarint` 이득은 TS 덕이 아니라 `Codec.readU8` 테이블 접근이 지역 함수로 바뀐 덕이다 [추론]. 원본도 같은 변경으로 얻을 수 있다.
- decode 4% 는 세 TS 트리에서 일관되지만 범위가 겹친다. 원인 미확정(Fused 를 별도 모듈로 나눈 탓일 수 있음).
- `--!native` 를 모든 파일에 붙여도 lune 에서는 차이 없음(`runmb.py 5 luau luauNat hybCNat`, 0.96~1.03x; readVarint 만 0.64x). native 이득은 **미확인 — Studio 필요**.

루프 emit [실측, `w2/loops_run.luau`, ns/원소, 3회]: `i < a.size()` 2.95(숫자 for) / **`i < n` 3.70(while 로 강등)** / `$range` 3.1 / for-of 2.9 / `for (i=1; i<=n)` + 매개변수 `Map.get` **17~18**. 마지막은 매개변수를 임시 지역 변수로 복사하는 emit 때문이고 lune 에서만 본 값이다(`w2/anomaly.luau`). 컴파일러 조건: 상한이 리터럴이나 `.size()` 직접 호출일 때만 최적화(`TSTransformer/nodes/statements/transformForStatement.js` `isProbablyInteger`).
→ 규칙: 핫패스 루프는 `$range(1, n)`, 매크로 인자는 매개변수가 아니라 `const` 로.

### 3.4 지시 주석 [실측, `w2/rbx/src/probe/directives.ts`, `strings.ts`]

| 쓴 것 | 결과 |
|---|---|
| 파일 맨 앞 `//!native`, `//!optimize 2`, `//!strict` | `--!…` 로 `-- Compiled with` 보다 **앞에** 남음 → 유효 |
| JSDoc 이나 import 뒤의 `//!…` | 첫 문장 뒤 그 자리에 남음 → 파일 지시로 **무효**(오류도 없음) |
| 함수 안 `//!native`, `// @native` | 주석일 뿐. 함수 단위 `@native` 를 내는 방법을 찾지 못함(컴파일러의 지시 처리는 `transformSourceFile.js` 의 첫머리 `!` 주석 하나뿐) |
| `--!strict` 의 실효 | emit 은 무타입이라 엄격 모드에 줄 정보가 없음. Delta emit 을 luau-lsp(새 솔버, `--platform standard`)로 보면 타입 오류가 나왔다(예: `Delta.luau(28,30)` `buffer.len`). `script` 미정의 진단은 플랫폼 설정 탓이며 전체 개수는 세지 않음 |

## 4. 와이어 호환

[실측] `w2/luau/wire.luau` 를 원본과 hybC 양쪽에서 실행: 해시 `0x7f22cc10` 동일, 400배치 덤프 `cmp` → IDENTICAL(804,819바이트, md5 동일), 서로의 배치 디코드 2,000패킷 refused 0. 대상: f32/f64(-0 포함), 문자열(한글·`\0`·`\xff`), buffer, offset-binary 정수, 33비트 플래그, enum, optional, quantized, u53, union, 동적 배열, literal. 미포함: Vector/CFrame/Color3/Instance, query, replicate 의 바이트(후자는 delta/replication 테스트로만 확인).
→ 같은 버전·같은 선언이면 Luau 판과 TS 판은 **서로 통신할 수 있다**. 그러려면 아래가 지켜져야 한다.

| 깨질 수 있는 지점 | 근거 | 상태 |
|---|---|---|
| 이름 정렬이 바이트 순서 | `api/Namespace.luau:314` `types/init.luau:740` | `table.sort` / `.sort()` 그대로면 동일. 선언 순서(튜플 API)를 쓰면 깨짐 |
| 해시 입력 문자열 | `api/Protocol.luau:88,132,287` (`tostring` 값, `typeof`) | 숫자 표기·`kind` 이름이 하나라도 다르면 해시 불일치. 덤프로 일치 확인 |
| FNV 곱이 2^53 초과 | `api/Protocol.luau:287` | rbxts 는 같은 식이 나와 동일. Node/JS 로 돌리는 도구는 다를 것 |
| `>>` | `codec/Buffer.luau:349-353` | `arshift` 라 비트 31 이 켜진 값에서 다름. `>>>` 만 사용 |
| 문자열 길이 | Serdes `#value` | `.size()` = 바이트. `.length` 는 없음 |
| **문자열 이스케이프** | `w2/rbx/src/probe/strings2.ts` | TS `"\u00e9"` 은 emit 이 **Luau 문법 오류**. `"\xe9"` 은 1바이트(TS 의미는 2바이트). `"\u{e9}"` 와 리터럴 문자는 정상 |
| NaN / -0 | `codec/Serdes.luau:713,1660` | `!(v >= lo && v <= hi)` 모양을 유지해야 NaN 거부. -0 왕복 확인 |
| map 순회 순서 | `mapWriter` | 원래도 비정규. 바이트 비교 테스트 금지 |
| 선택 필드의 nil | `Delta`, optional | TS `null` 도 `undefined` 와 함께 nil 로. 구분하는 설계는 불가 |

## 5. 보안 불변식과 포팅이 깨뜨리기 쉬운 것

지켜야 할 것(SECURITY-REPORT 3종, `hostile`/`fuzz` 테스트 기준): 디코드는 raise 하지 않음(G4), 한 패킷 실패가 배치를 막지 않음(G5), 읽기 완료 후 디스패치, 상한 확인은 할당 전(`Serdes.luau:2047`), 선언 길이 정확 소비(`Batch.luau:939`), sidecar 는 `isInstance`(`Serdes.luau:173`)와 개수(`Batch.luau:640,860`)로 확인, `type(packed) == "buffer"`(`Link.luau:141`), 방향·프로토콜 거부가 디코드 앞, resync 합치기, 거부 사유 문자열은 상수, baseline freeze(`Inbound.luau:164`), 큐·베이스라인 상한.

**컴파일되는 오역** [실측 `w2/rbx/src/probe/traps.ts` → `w2/traps_run.luau`]:

| # | TS | emit 결과 | 원본 |
|---|---|---|---|
| T1 | `utf8.len(v) === undefined` | `{ utf8.len(v) } == nil` → 항상 false. **UTF-8 검사 꺼짐** | 거부 |
| T1' | `utf8.len(v)[0] === false` (@rbxts/types 시그니처대로) | 실제는 nil 이라 **꺼짐** | 거부 |
| T2 | `!string.find(v, p)` | `not { … }` → 항상 false. **패턴 검사 꺼짐** | 거부 |
| T3 | `if (honoured && …)` | 0 을 거짓으로: 틱 0 resync 가 합쳐지지 않음 | 합쳐짐 |
| T4 | `if (id && …)` | 호출 id 0 무응답 | 거절 응답 |
| T5 | `v < min || v > max` | NaN 통과 | 거부 |
| T6 | `x >> 7` | 부호 확장 | `rshift` |
| T7 | `...args` 전달 | `{1,nil,3,nil}` → 인자 3개 | 4개 |
| T8 | `throw "x"` | 사유에 `파일:줄:` 접두어 | `error(x, 0)` |
| T9 | `for (const _ of instances)` 로 개수 세기 | `{1,nil,3}` 은 2, 해시 부분 섞이면 3 | `#` 3 / 1 |

**기존 테스트의 감지력** [실측 `python mutate.py`, hybC 에 하나씩 심고 18종 실행, 무변경 대조군은 18/18 통과]: 23종 중 13종 감지, 10종 미감지. 미감지 중 일부는 동작이 같은 변형일 수 있다(예: `!a` 비교는 스칼라에서 결과가 같다).

| 잡음 | 못 잡음 |
|---|---|
| `>>`(buffer), resync 진리값(hostile), utf8 2종·패턴(serdes), NaN 범위 writer/일반 reader(serdes), boolean 진리값(serdes), harden 순회 2종(replication), 읽기 단계 pcall 제거(hostile), sidecar 진리값(fuzz, hostile), reject 최신 사유(buffer) | query id 0 (`decline`, `refuse`) · **fused reader 첫 필드 NaN** · **fused writer 정수 검사 제거** · ceiling 0 진리값 · sidecar 를 반복으로 세기 · **merger `!base`** · `!a` 비교 · optional default 진리값 · rearm 진리값 |

못 잡은 것 중 세 개는 실제 행동 변화까지 확인 [`w2/luau/gap.luau`]: NaN 이 핸들러로 통과 / `t.u8` 구조체에 1.5 허용 / **baseline 값이 0 인 정상 패치 거부**(→ 매번 resync). 나머지는 동작이 달라질 수 있으나 실해 여부는 재현하지 않았다.
→ 포팅 전에 이 10종 중 동작이 바뀌는 것을 잡는 테스트를 원본에 먼저 추가할 것. ESLint 로는 T1~T6 을 부분적으로만 막는다(③ 의존).

rbxtsc emit 이 새로 만드는 공격면:

| 특성 | 내용 | 대응 |
|---|---|---|
| `try/catch` | `TS.try` + 클로저, 반환 테이블 | 수신 경로 금지, `pcall/xpcall` 만 |
| `??` / `?.` | 문자열에 `?.tag` 는 raise 없이 문자열 라이브러리로 빠짐(`("abc").len` 은 함수) | `typeIs` 로 먼저 확인 |
| 객체 스프레드 | `table.clone` + `setmetatable(x, nil)` | wire 값에 쓰지 않기 |
| `Map.size()` / `.sort()` | O(n) / 제자리 변경 | 카운터 유지 |
| 빈 `return` | `return nil` | 반환 개수에 의존 금지 |
| 배열 `push` | nil 은 타입 오류로 막힘(이점) | sparse 목록은 `Array<T | undefined>` + 명시 개수 |
| RuntimeLib | Promise 라이브러리 동반 로드, `_G[script]` | C 의 방향 제약(§7) |

## 6. 원본의 미완·알려진 문제 중 포팅 전에 정리할 것

| 항목 | 근거 | 처리 |
|---|---|---|
| **`Protocol.difference` 가 이름 정렬을 가정하는데 입력은 채널 정렬** | `api/Protocol.luau:323,376`. [실측] 네임스페이스 `a`, `a-b` 의 `protocol().namespaces` 순서가 `a-b, a` 이고, 같은 `a` 를 두고 "peer declares a namespace a that this peer does not" 라고 잘못 말함(`w2/nsorder.luau`, `nsdiff.luau`). 거부 판정은 정상, **사유만 틀림** | 원본에서 먼저 고치기(또는 이름 문자 제한) |
| WIRE-FORMAT §6 "clamped, rejected" | `docs/WIRE-FORMAT.md:473` vs `transport/Batch.luau:838-843`(배치 중단) | 문서 수정. 이 문장대로 새로 구현하면 다르게 동작 |
| `t.string/buffer/array` 65,535 vs 프레임 16,383 | `types/init.luau:676`, `Batch.luau:63` | 선언 시 거부할지 결정. 바꾸면 원본도 같이 |
| `check()` 가 열린 블록을 오염 | [실측 `w2/luau/blockcheck.luau`] `short by -1 bytes`. SECURITY-REPORT-M4 §"Potential Bugs" 에 [미미] 로 기록 | 그대로 옮기되 회귀 테스트 추가 |
| ArrayHeavy Down 이상치 | `docs/milestone/PLAN-M5.md` §9 "The one task left open" | TS 판 Studio 측정 때 함께 |
| `channel: any` 587건 중 다수 | PLAN-M5 §9 "What was measured and deliberately not done" | TS 판에서 `Channel` 타입을 정의해야 함(스파이크는 15필드로 축약) |
| nw.validate 의 브랜드 세탁, Views 소거 등 타입 쪽 미해결 | PLAN-M5 §9 | ① 의존 |
| 커밋 안 된 변경 | `git status -s`: `.styluaignore`, `RESEARCH-AND-PLAN.md`, `reports/`, `research_notes/`, `spike/analyzer/`. `src/` 변경 없음 | 포팅 기준을 커밋 `d9f6185` 로 고정 가능 |

## 7. 전략별 평가 (이 영역)

| | A. 전부 TS | B. Luau 유지 + `.d.ts` | C. 혼합 |
|---|---|---|---|
| 속도 | 실측상 동급(±4%, lune) | 원본 그대로 | 동급 |
| 와이어/보안 | 오역 위험(§5), 같은 바이트 확인 가능 | 변화 없음(가장 안전) | 옮긴 모듈만 위험 |
| 테스트 | Luau 테스트를 emit 에 그대로 돌릴 수 있음(import 줄 치환, 실측) | 그대로 | 그대로 |
| Luau 사용자 | package 출력은 RuntimeLib 이 필요(`TS.import` 가 `_G[script]` 요구, RuntimeLib.lua `TS.import`) → Luau 게임에 직접 못 줌 | 유지 | package 는 같은 문제 |
| 주의 | `any` 금지가 작업량의 대부분, 핫패스 규율 필요 | `.d.ts` 와 실제 동작의 어긋남(① 의존), 메서드/함수 속성의 `:`·`.` 구분 | **Luau 가 import 있는 TS 를 require 할 수 없음.** TS → Luau 방향만 |
| 작업량 | 29모듈. §1 표 기준 하 12 / 중 15 / 상 2(Serdes, types) [추론]. 이 스파이크는 4모듈 전체 + Serdes 일부 | `.d.ts` 공개 API 범위(①) + 새 런타임 0 | 경계에 따라. leaf 쪽(Buffer, Ir, Serdes, Delta)은 쉬움 |
| 이 영역 결론 | 가능. 이유는 "이득"이 아니라 "유지 언어 통일"일 때 | **기본 추천** | B 로 시작해 TS leaf 를 조금씩 바꾸는 길로만 |

[추론] 두 구현을 같이 유지하면 해시·바이트가 갈라질 수 있으므로, A 를 고르면 `w2/luau/wire.luau` 같은 덤프 비교를 CI 로 고정해야 한다(③ 의존).

## 8. 사용자가 정해야 할 것

1. **전략**: 추천 **B 로 먼저 출시**, 런타임을 TS 로 바꿀 이유가 있으면 A 를 leaf 부터.
2. **Luau 판과의 통신**: 추천 **보장한다**(해시·바이트 덤프 비교를 CI 에). 보장하지 않으면 A 의 자유도가 커짐.
3. **원본 먼저 고칠 것**: 추천 **§5 의 테스트 구멍(미감지 10종 중 동치 변형 제외)과 `Protocol.difference`, WIRE-FORMAT §6** 을 원본에서 먼저.
4. **Studio 측정 시점**: 추천 **전략 확정 직후** hybC 로 ArrayHeavy 와 native 유무를 한 번 재기(약 1세션). native 이득이 있으면 A 쪽 비중이 바뀔 수 있음.
5. **`--!native` 를 쓸지**: 원본은 0곳. 추천 **쓰지 않음으로 시작**, 위 4번 결과로 결정.

## 9. 확신도 낮은 주장

- decode 4% 의 원인, `Map.get` 매개변수 복사의 5배 느림: lune 관찰일 뿐 Studio 미확인.
- native codegen 에서 rbxtsc emit(타입 표기 없음)이 손해인지: 미확인. native 는 타입 힌트를 쓰므로 가능성 있음.
- Vector/CFrame/Color3/Instance, RemoteEvent, Driver/Link/Context: **미확인 — Studio 필요**. `TS.import` 의 실제 동작도 lune 에서는 치환해 돌려 미확인.
- 난이도·모듈 수 기준 작업량은 줄 수에서 나온 추정이며 ① 의 타입 설계에 좌우됨.
- §2 의 개수는 정규식 집계라 오차 가능. 실제 포팅 때 컴파일러 진단을 기준으로 볼 것.
- mutation 23종은 내가 고른 실수 목록이고, 미감지 10종의 동치 여부는 3종(NaN, 정수 검사, `!base`)만 확인했다. 목록 밖의 오역은 다루지 않는다.
- SECURITY-REPORT 류의 "닫힘" 항목은 대부분 문서 기록을 따랐고, 하나씩 재현하지 않았다(재현한 것은 §5·§6 에 명시).
