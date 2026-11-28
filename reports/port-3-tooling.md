# 포팅 분석 ③ — 검증, 툴체인, 패키징, 원본 동기화

## 결론 요약

1. 원본 검사는 스파이크 복사본에서 **28/28 녹색**(18.5초). Studio 전용 `roblox_runtime` 은 제외. [실측]
2. rbxtsc 산출물 중 import 가 있는 모듈은 순정 lune 에서 **못 돈다**(`_G[script]`/`script` 가 nil). 가상 `script` 로더, `TS.import`→문자열 require 후처리, `@lune/roblox` place 는 모두 동작했다. [실측]
3. 원본 런타임 테스트는 TS 로 옮긴 `Budget`·`Pacer` 를 섞은 트리에서 **무수정 18/18 통과**. 단 TS 모듈은 29개 중 2개이고, 그것을 실제로 로드한 테스트는 10/18 이다. 나머지 모듈은 추론.
4. 타입 테스트(`_ok` 5, `_reject` 3파일 69마크)는 **재사용 0%**. 같은 규약을 TS 컴파일러 API 27줄로 재현했다. [실측]
5. 패키지 모드 산출물은 **Luau 쪽 문자열 require 로 들어오면 죽는다**. C(혼합)는 "TS→Luau" 의존 방향만 안전하다. [실측]
6. 순수 Luau + `.d.ts` 는 `@rbxts/charm`·`jecs`·`lyra`·`remo` 가 쓰는 구조다. 원본 `src/` 를 `main` 으로 컴파일→rojo→lune 실행까지 확인했다. [실측]
7. 동기화는 **vendoring + git tree 해시 고정**을 권한다. 사본의 tree 해시가 원본 커밋과 일치했다. [실측]
8. "두 솔버 모두" 는 원본 `src` 에 **적용 불가**(옛 솔버 574건). [실측]
9. 검증·동기화만 보면 **B 가 가장 싸다**. A 도 도구 면에서는 막히지 않는다. 최종 선택은 ①·② 에 의존한다.

## 0. 환경과 기준점

- 스파이크 루트 `w3/` = `<scratchpad>\w3\`. `orig`(원본 복사), `rb`(rbxtsc), `lunerun`(lune), `pk`(npm 패키지), `pin`(해시). 이하 상대 경로는 이 아래. 일부 일회성 스크립트·출력은 파일로 남기지 않고 값만 적었다.
- 도구 [실측]: node 24.19.0, npm 11.17.0, rokit 1.2.0, luau-lsp 1.70.1, lune 0.10.5, rojo 7.7.0, stylua 2.3.0, selene 0.29.0 (`rokit.toml` 과 일치). `asphalt` 는 원본 manifest 에 없다.
- npm [실측]: roblox-ts 3.0.0(`typescript` =5.5.3 고정), @rbxts/types 1.0.963, @rbxts/compiler-types 3.0.0-types.0. 모두 `--ignore-scripts`.
- 원본 [실측]: HEAD `d9f6185`, `src` tree `4eb31f70`, `tests` tree `6de3eba5`. `src`·`tests` 는 HEAD 와 동일(`git diff --quiet`). `~/netweave` 는 열지 않아 그쪽과의 차이는 미확인.

## 1. 원본 검증 체계

`pwsh -NoProfile -File scripts/check.ps1` → exit 0, `all 28 steps green in 18.5s` (`w3/check.log`). 단계 목록은 `scripts/check.ps1:38-53`. [실측]

| 검사 | 지키는 것 (근거) | 결과 | rbxts 에서 |
|---|---|---|---|
| `analyze` | 무오류 파일, `_reject` 의 개수·줄·문구, `--!strict` 헤더 (`analyze.luau:113,125`) | 녹색 11.6s | **대체**: TS 하네스(§3). B 는 vendored src 에 원본도 유지 |
| `*_runtime` 18개 | 런타임·보안 동작 (`check.ps1:40-43`) | 18/18 | **그대로**: A/C 는 §2 의 방법 필요 |
| `harness` 바닥값 | 실패 경로 비율 (`hostile_runtime:50` 0.9, `budget_runtime:28` 0.95) | 녹색 | **그대로** |
| `tools/messages` | `src/api` 의 `error(` 가 고칠 방법을 말함 (`messages.luau:4`), 예제 동일성 | 녹색 | A 대체(TS 소스 파서), B 그대로 |
| `tools/exports` | 공개 타입이 `_ok` 에 쓰임 (`exports.luau:36`), 값↔타입 | 녹색 | **대체**: TS 선언 대조(§5) |
| `bench/check` | `bench/` 전 파일 파싱 | 녹색 | 그대로 |
| `bench/{envelope,pace,residue,crossover}` | 봉투 크기, 페이서=버킷, 최적화 잔재, 델타 손익 (`check.ps1:47-51`) | 녹색 | 그대로(§7) |
| `stylua --check` / `selene` | 포맷 / 린트 (`check.ps1:52-53`) | 녹색 | TS 는 prettier·eslint 로 **대체**, vendored Luau 는 불필요(원본에서 이미 검사) |
| pre-commit | 커밋 전 전체 검사 (`scripts/hooks/pre-commit:6`) | 미실행(설정 변경 필요) | 같은 방식으로 대체. 원본이 husky 를 피한 이유는 Node 부재(`CLAUDE.md:260-262`)인데 포트는 Node 가 필수 |
| `roblox_runtime` + `run.server` + `puppet.client` | Instance·실제 remote (`check.ps1:42,103`) | 미확인 — Studio 필요 | 그대로(사용자 실행). 일부는 place 방식으로 가능(§2) |
| `live/` | 실제 다중 클라이언트 (`live/Net.luau`) | 미확인 — Studio 필요 | 그대로(수동) |
| `_refsrc` 인용, 마일스톤 규칙 | 연구 기록 | — | 불필요 |

문서와 현재의 차이 [실측]: `step1-install.md:52,56` 은 옛 솔버 `src` 390건, `api_reject` 24건·옛 솔버 76건이라 하나 현재는 574건, 37건, 120건(의존 모듈 오류 포함)이다. `CLAUDE.md:102` 는 `@self` 가 Roblox 에서 안 된다고 하지만 `@rbxts/charm@0.11.1` 이 `require("@self/system")` 을 배포한다. Studio 동작은 미확인 — Studio 필요.

## 2. rbxtsc 출력의 lune 실행

### 모드별 emit [실측: 같은 소스를 `rb/pkg`, `rb/model`, `rb/game` 에서 컴파일]

| | package | model | game |
|---|---|---|---|
| RuntimeLib | `local TS = _G[script]` | `require(script.Parent…include.RuntimeLib)` | `require(game:GetService("ReplicatedStorage"):WaitForChild("include")…)` |
| import | `TS.import(script, script.Parent, "Budget")` | 같음 | `TS.import(script, game:GetService(…), "TS", …)` |
| `include/` 복사 | 없음 | RuntimeLib, Promise | 같음 |
| rojo 프로젝트 | 없이 컴파일됨 | 제공하고 시험 | 제공하고 시험 |
| 순정 lune, 원본 테스트 | **9/18** (`attempt to index nil with 'import'`) | **9/18** (`…with 'Parent'`) | 미시험(`game` 의존) |

- 통과한 9개는 TS `Pacer` 를 로드하지 않는 테스트다. import 가 없는 `Budget` 은 순정 lune 에서 통과한다.
- `.luau` 는 `src`→`out` 으로 복사된다(C 의 전제). 확장자는 기본 `.luau`, `--luau=false` 면 `.lua`.
- `//!strict`·`//!optimize 2`·`//!native` 는 `--!…` 로 나온다. JSDoc `@native` 는 주석으로만 남는다.
- `TS.` 헬퍼가 붙은 문법: `try/catch`, `async`, generator, `instanceof`. 붙지 않은 것: `for-of`, 배열 스프레드, `Map`/`Set`, 비트 연산 (`rb/helpers`).
- `TS.import` 는 모듈마다 `_G[module]` 을 등록하고 이미 있으면 오류를 낸다. 로더에서 RuntimeLib 2개를 겹쳤을 때 `Do you have multiple TS runtimes` 로 실패했다.

### 실행 방법 비교

| 방법 | shim | 결과 | 비용과 한계 |
|---|---|---|---|
| ① 가상 `script` 로더 | `lunerun/run.luau` 161줄. package 는 `TS.import` 를 치환, model 은 진짜 RuntimeLib 사용 | package 18/18, model 18/18 [실측] | lune `fs` 는 yield 하므로 메타메서드 안에서 못 부른다(첫 시도 실패 원인) → 시작 시 스캔 |
| ② 후처리: `TS.import`→`require("./X")` | `lunerun/post.py` 18줄(정규식) | **순정 lune 18/18**, rojo place 에서 `transport_runtime` 통과 [실측] | 런타임 소스에 `TS.` 헬퍼 금지. `index.ts` 는 `@self/…` 가 된다(lune 은 동작, Studio 미확인) |
| ③ `rojo build`→`@lune/roblox` | `lunerun/place.luau` 123줄 | 원본 18/18. rbxts 소비자 게임 + Luau netweave 도 실행(`milestone M5 table`) [실측] | remote·네트워크·클라이언트 없음. 이벤트는 stub |
| ④ jest-lua (`@rbxts/jest` 3.16.0-ts.2) | Studio/Cloud 필요(추론) | 미실행 | `debug.loadmodule` 사용(`jest-runtime/src/init.lua:1877`), `@rbxts-js` 3.3MB·360파일. 테스트 재작성 |
| ⑤ testez (0.4.2-ts.0) | 같음 | 미실행 | 2022-05 이후 갱신 없음(npm). 테스트 재작성 |
| ⑥ Open Cloud Luau Execution | API 키, place 업로드 | 미실행 | 태스크 5분, place 당 동시 10, 키 소유자당 생성 5회/분 ([공식 문서](https://create.roblox.com/docs/cloud/reference/features/luau-execution)). 코드를 외부로 보내므로 별도 승인 필요 |

- ③ 은 roblox-ts 자체 테스트(`package.json` `test-run`)와 `@rbxts/serio` 가 쓰는 방식이다. [실측: 공개 저장소의 스크립트]
- 변이 확인 [실측]: 컴파일된 TS `Budget` 의 거부 조건을 끄면 ①에서 `FAIL … fourth is refused`. 원본 `Budget` 을 같은 식으로 끄면 ③에서 exit 1.
- package 산출물을 place 에 넣고 문자열 require 로 들어가도 실패한다(`lunerun/pl`). 후처리하면 통과(`lunerun/pl2`).
- `roblox_runtime` 을 ③에서 돌리면 일부만 실행되고 2건 FAIL 뒤 `GetPlayerFromCharacter is not a valid member` 로 중단. 실패 원인이 stub 인지는 더 확인하지 않았다.
- 권고: A/C 는 ②를 기본, ③을 통합 시험으로. B 는 ③만.

## 3. 기존 테스트 재사용률

원본 파일을 고치지 않고 실행했다. "내부" = 공개 표면(`netweave`, `types`) 밖의 `../src/` 모듈 수. "호출" = 줄 머리의 `check(`·`equals(`·`fail(` 정적 집계. "TS" = TS `Budget`/`Pacer` 를 로드했는지. [실측]

| 파일(`_runtime`) | 줄 | 호출 | 내부 | TS | 내부 재설계 시(추론) |
|---|---|---|---|---|---|
| api | 1111 | 120 | 3 | O | 부분 |
| baseline | 388 | 65 | 6 | – | 재작성 |
| budget | 470 | 46 | 1 | O | 모듈 유지 시 |
| buffer | 343 | 36 | 1 | – | 모듈 유지 시 |
| config | 522 | 50 | 2 | O | 부분 |
| delta | 751 | 65 | 4 | – | 재작성 |
| example | 364 | 17 | 10 | O | 부분 |
| fuzz | 1110 | 25 | 9 | O | 부분 |
| hostile | 1678 | 189 | 11 | O | 부분 |
| ir | 559 | 111 | 3 | – | 재작성 |
| observer | 337 | 35 | 2 | – | 모듈 유지 시 |
| protocol | 1199 | 96 | 7 | O | 부분 |
| query | 1115 | 121 | 9 | O | 부분 |
| replication | 1289 | 108 | 10 | O | 재작성 |
| serdes | 2109 | 139 | 3 | – | 부분 |
| store | 296 | 38 | 5 | – | 부분 |
| transport | 2579 | 245 | 13 | O | 부분 |
| types | 778 | 92 | 0 | – | 그대로 |
| **소계 18** | **16,998** | **1,598** | | **10/18** | 확실히 무수정 1파일(호출 5.8%) |
| roblox (Studio) | 1246 | 136 | 8 | 미확인 | — |

| 전략 | 런타임 18파일 | 타입 8파일(2,273줄, 69마크) |
|---|---|---|
| A, 모듈 1:1 유지 | 100% (추론, 2개 모듈만 실측) | 0% |
| A, 내부 재설계 | 무수정 보장 5.8%, 나머지 부분/재작성 (추론) | 0% |
| B | 100% (원본 src 에서 실측) | 0% |
| C | 100% (추론). Luau 가 TS 를 require 하는 경계에는 ② 필요 | 0% |

A 가 100% 가 되려면(실측 emit 에서 나온 조건): 경로·이름 유지, `export =` 로 같은 테이블 반환, 원본의 `.` 호출은 **화살표 속성**(객체 메서드 `o(){}` 는 `self` 가 생긴다), `:` 호출(`client.ping:send`)은 메서드, 다중 반환은 `LuaTuple`/`$tuple`.

- 재사용되는 것은 **실행**뿐이다. TS emit 에는 타입이 없어 새 솔버 analyze 에서 `Driver.luau` 4건, `transport_runtime` 4건이 새로 뜬다(`lunerun/c_post`). [실측]
- VM 오류 문구(`attempt to …`)는 grep 5건 전부 주석이라 단언에 쓰이지 않는다. [실측]

**TS 타입 테스트 하네스 [실측: `rb/rej/check.mjs` 27줄]**: `netweave:expect`·`netweave:reject` 규약(줄, 개수, 문구)을 재현. 0.73초, exit 0. `authorize` 를 optional 로 바꾸면 `expected "Property 'authorize' is missing", none` 으로 exit 1.

- `// @ts-expect-error` 는 rbxtsc 가 거부한다(exit 1). `"rbxts":{"allowCommentDirectives":true}` 면 통과하나 문구를 보지 못한다.
- `tsc --noEmit` 은 `skipLibCheck` 없이 @rbxts/types 에서 14건 오류(TS 5.5.3). rbxtsc 는 같은 소스를 통과시킨다.

## 4. rbxts 패키지 구조

### 실제 패키지 [실측: `npm pack` 후 해제, `w3/pk`]

| 패키지 | 형태 | main / types | luau / d.ts | rbxtsc emit |
|---|---|---|---|---|
| @rbxts/charm 0.11.1 | Luau+d.ts | `src/init.luau` / `src/index.d.ts` | 2/1 | 0 (문자열 require) |
| @rbxts/charm-sync 0.4.1 | Luau+d.ts | 같음 | 9/1 | 0 (문자열 + `Charm.luau` 브리지) |
| @rbxts/jecs 0.11.0 | Luau+d.ts | `src/jecs.luau` / `src/jecs.d.ts` | 1/1 | 0 |
| @rbxts/lyra 0.6.1, remo 1.5.3, bytenet 0.4.3-tsprev4 | Luau+d.ts | `src/init.luau` / `src/index.d.ts` | 20/6, 20/1, 35/1 | 0 (`require(script…)`) |
| @rbxts/t 3.2.1 | Luau+d.ts | `lib/ts.lua` / `lib/t.d.ts` | 1/1 | 0 |
| @rbxts/net 3.0.10 | TS 컴파일 | `out/init.lua` / `out/index.d.ts` | 29/31 | 24 |
| @rbxts/serio 1.2.7 | TS 컴파일 | `out/init.luau` / `out/index.d.ts` | 19/19 | 18 |
| @flamework/networking 1.3.2 | TS 컴파일 | `out/init.lua`(실제 파일은 `.luau`) / `out/index.d.ts` | 20/25 | 20 |

- `files`: Luau형은 `src`(charm 은 wally·rojo·test 제외), 컴파일형은 `out` + `!**/*.tsbuildinfo`(serio).
- 의존: 런타임 import 는 `dependencies`(charm-sync→charm), 소비자가 고르는 프레임워크는 `peerDependencies`(flamework core, react-charm 의 `@rbxts/react`). roblox-ts·types·compiler-types 는 조사한 패키지에서 `devDependencies`.
- `types` 와 `main` 은 폴더가 달라도 엔트리 import 가 맞게 매핑된다(`typings/index.d.ts` ↔ `src/netweave.luau`, `rb/consB`). [실측]
- **함정 [실측]**: 엔트리가 아닌 d.ts 를 하위 경로로 import 하면 rbxtsc 는 exit 0 인데 **존재하지 않는 Luau 경로**(`…"typings","types"`)를 emit 한다. d.ts 는 Luau 옆에 두거나 하위 경로를 공개하지 않는다.

### tsconfig 와 배포 조건

- 강제 [실측: roblox-ts `validateCompilerOptions.js`]: `noLib`, `strict`, `module: commonjs`, `moduleDetection: force`, `moduleResolution: Node`, `allowSyntheticDefaultImports`, `typeRoots` ⊇ `node_modules/@rbxts`, `rootDir(s)`, `outDir`. `target: ESNext` 는 적혀 있으나 검사 본문이 비어 있다. 배포용은 `declaration: true`.
- `@rbxts` publish 는 npm 조직 가입이 필요하고 이름은 `@rbxts/` 로 시작([roblox-ts 문서](https://roblox-ts.com/docs/guides/typescript-packages)).
- 다른 스코프는 **소비자가** `typeRoots` 와 rojo 매핑을 둘 다 추가해야 컴파일된다. 하나만 하면 `You can only use npm scopes…` 또는 `Could not find Rojo data…` (`rb/consB`). [실측]
- 원본 `src` 29파일 + package.json: 압축 217.7 kB, 해제 705.1 kB (`npm pack --dry-run`). [실측] 이름 사용 가능 여부는 프로젝트 이름을 외부에 보내게 되어 확인하지 않았다.

### Luau 배포(rbxm/Wally)와의 관계

- charm 은 한 폴더에 `package.json`·`wally.toml`·`default.project.json` 을 두고 서로의 파일을 exclude 한다(`_refsrc/charm/packages/charm/wally.toml`). [실측]
- B 는 같은 `src` 가 npm 과 rbxm 양쪽에 쓰인다. A 의 emit 은 Luau 타입 주석이 없어 rbxm 으로 내도 원본보다 못하다(추론). 포트는 npm 전용, rbxm/Wally 는 원본 몫으로 두길 권한다.
- 원본은 rbxts 타이핑과 npm/Wally 를 계획에서 뺐다(`RESEARCH-AND-PLAN.md:1454`, `PLAN-M1.md:58-59`, `PLAN-M4.md:59`). 따라서 d.ts 를 원본이 유지해 주리라 가정하지 않는다.

## 5. 원본 동기화

변경 속도 [실측]: 2026-09-19 이후 `src` 커밋 26개, +1608/−303, 29파일 중 23개 변경, 커밋당 2.3파일, 19/26 이 `tests` 도 수정. 2026-09-25 이후는 1개. 누적 상위는 Serdes 29, Inbound 26, Channel 22 커밋.

| 방법 | 평가 |
|---|---|
| **vendoring + 해시 고정 (권장)** | `vendor/netweave/{src,tests}` + `PIN`. 스파이크 저장소에서 `git write-tree` 로 잰 tree 가 원본과 **동일**(`4eb31f70`, `6de3eba5`). 검사에서 한 줄로 강제 가능. 새 clone 에서 자급자족 |
| submodule | 커밋 고정은 자연스럽다. 로컬 경로는 git 기본값이 막는다(`transport 'file' not allowed`). 공개 URL 은 로컬 미공개 커밋을 못 담는다 |
| subtree | 이력이 섞이고 되돌리기 번거롭다(추론) |
| 코드젠(Luau→TS) | 원본의 `type function` 선언 36줄 때문에 자동 변환 근거가 없다(추론, ① 의존) |

- **`.gitignore` 문제**: 바깥 저장소가 `/netweave/` 를 제외한다(`../.gitignore:2`). 빌드·테스트가 이 폴더를 직접 읽으면 새 clone 에서 깨진다.
- 줄바꿈은 양쪽 모두 `* text=auto eol=lf` 라 해시에 영향이 없다.
- 드리프트 검사 [실측]: lune 으로 런타임 키(nw 24, t 30)를 뽑아 TS API 선언과 대조하는 스크립트(`rb/consB/drift.mjs` 11줄)가 일부러 비운 stub 에서 누락 22/29 를 잡았다. **이름만** 비교하므로 시그니처는 타입 테스트와 통합 시험이 맡는다.

| 원본 `src` 커밋 하나의 비용 (추론) | A | B | C |
|---|---|---|---|
| 런타임 | 손으로 재이식(평균 2.3파일) | 사본 갱신 | TS 층만 재이식 |
| 타입 | 공개 API 가 바뀌면 수정 | 같음 | 같음 |
| 감지 | 갱신한 원본 **테스트**가 TS 에서 빨개짐(19/26 커밋이 테스트 동반) | 해시 + 이름 대조 | 둘 다 |

## 6. 사용자 규칙과의 정합

| 규칙 | 실측 | 제안 |
|---|---|---|
| `luau-lsp` 두 솔버 | 원본 `src`: 새 0 / 옛 574. TS emit 2파일: strict 새 11 / 옛 0, nonstrict·미지정·`--!nocheck` 는 양쪽 0 | vendored src 는 새 솔버만(예외로 기록). TS emit 은 **nonstrict 로 두 솔버** 실행해 require·구문 오류만 보고, 타입은 TS 하네스 담당 |
| 새 솔버를 켜지 않은 소비자 | 원본 파일은 옛 솔버에서 574건 | B/C 는 편집기에서 열면 빨갛다. rbxts 소비자는 주로 TS 로 작업하므로 영향이 작다(추론) |
| stylua | package emit 3파일은 통과, `include/{RuntimeLib,Promise}.lua` 는 Diff | `out`·`include`·`vendor` 제외, 직접 쓴 Luau 만 검사. TS 는 prettier |
| rokit | 필요한 도구가 모두 로컬에 있음 | Luau 도구는 원본과 같은 버전. Node 도구는 정확한 버전 + lockfile |
| 정적 require, 모델 폴더, README 모듈 | — | npm 배포물에는 해당 없음. rbxm 을 낼 때만 적용 |
| 로컬 git, push 금지 | — | publish 스크립트를 두지 않고 `npm pack --dry-run` 까지만 |
| 문서 최소 | — | README 는 개발 흐름만. 검증 예외는 검사 스크립트 주석에 |

## 7. 제안 구조와 검사 (제안만)

```
package.json  package-lock.json  tsconfig.json  rokit.toml  default.project.json
src/                   # B: d.ts / C: 일부 .ts / A: 전부 .ts
vendor/netweave/       # src, tests, PIN(커밋 + tree 해시)
tests/types/           # *_ok.ts, *_reject.ts
tests/consumer/        # 소비자 TS 게임 → rbxtsc → rojo → lune(③)
tools/                 # check-types.mjs, drift, pin, (A/C) 후처리
scripts/check.ps1      scripts/hooks/pre-commit
```

B 배포 시에는 vendored Luau 옆에 d.ts 를 모으는 준비 폴더를 만들어 pack 한다(§4 함정 회피).

| `check.ps1` 단계 | A | B | C |
|---|---|---|---|
| vendor tree = PIN | tests | src+tests | src+tests |
| 원본 `*_runtime` 18개 | 후처리한 `out` 에 | vendored src 에 | 혼합 `out` 에 |
| vendored `luau-lsp` 새 솔버 | – | O | O |
| `rbxtsc` + emit 두 솔버(nonstrict) | O | 소비자만 | O |
| `TS.` 헬퍼 잔존 검사 | O | – | O |
| `check-types` / 이름 대조 / 소비자 place | O | O | O |
| eslint + prettier / `npm pack --dry-run` 목록 | O | O | O |

원본처럼 전부 돌린 뒤 실패 수를 반환하고 `-Only`/`-Show` 를 유지한다. 시간 참고: rbxtsc 3파일 2.9초, 타입 하네스 0.7초. [실측]

**bench**: `envelope/check/pace/residue/crossover` 는 TS `Budget`·`Pacer` 후처리 트리에서 **5/5 exit 0**(`lunerun/c_post`). Studio 벤치는 `bench/src/shared/Modes/netweave.luau:52-53` 이 `src` 폴더의 `netweave` 를 require 하므로 후처리 산출물을 같은 자리에 두면 재사용할 수 있을 것이다(추론, 미확인 — Studio 필요). 커스텀 environment 는 VM 최적화를 끌 수 있어 ①·③ 로 성능을 재지 않는다(추론).

### 전략별 작업량과 위험

규모 [실측, 주석·빈 줄 제외]: `src` 9,036줄(codec 2,816 / api 2,366 / transport 2,062 / types 884 / replication 819 / 루트 89), `*_runtime` 10,749줄, 타입 테스트 1,196줄. 주석 포함 `src` 는 20,308줄.

| (추론) | A 전부 TS | B d.ts 만 | C 혼합 |
|---|---|---|---|
| 런타임 재작성 | 9,036줄 | 0 | 고른 층만 |
| 타입·타입 테스트 | 신규(① 의존) | 신규(① 의존) | 신규 |
| 추가 도구 | 후처리, 헬퍼 금지 검사 | 이름 대조, pack 준비 | A+B 의 도구 |
| 빌드 | rbxtsc 필수 | 복사뿐 | rbxtsc, 의존 방향 제약 |
| 동기화 | 높음 | 낮음 | 중간 |
| 주 위험 | 보안 코드 이식 오류, 원본 추종 지연, emit 성능(②) | d.ts 와 구현이 어긋나도 컴파일러가 모름 | 두 비용을 모두 지고 경계가 흔들림 |
| 도구 관점 순위 | 3 | **1** | 2 |

②에 넘길 emit 사실 [실측]: TS `if (n)` 은 `n ~= 0 and n == n and n`, `Map` 접근은 임시 지역 변수를 만든다, `--!native` 는 파일 단위만 확인.

## 8. 사용자가 정해야 할 것

1. **원본 사본**: vendoring + 해시 고정 **(추천)** / 공개 URL submodule / `netweave/` 직접 참조.
2. **두 솔버 예외**: vendored src 는 새 솔버만, TS emit 은 nonstrict 두 솔버 **(추천)**.
3. **npm 스코프**: `@rbxts` **(추천, 조직 가입 필요)** / 개인 스코프(소비자 설정 2곳 추가). publish 는 사용자가 직접.
4. **A/C 선택 시 모듈 구조**: 원본과 1:1 유지 **(추천, 테스트 18파일이 안전망)** / 내부 재설계.
5. **Studio 확인 시점**: 스캐폴딩 직후와 배포 전 각 1회 **(추천)**. 대상은 `roblox_runtime`, `live`, `@self`.

## 9. 확신도 낮은 주장

- "1:1 포팅이면 18/18": 실제 TS 로 바꾼 것은 작은 모듈 2개. Serdes·Ir·Inbound 같은 큰 모듈은 미시험.
- §3 의 "내부 재설계 시" 열은 require 목록만 보고 분류했다. 호출 수도 정적 집계라 실행 횟수와 다르다(예: delta 65 대 실행 191).
- 후처리는 같은 패키지 안의 단순 import 만 확인했다. 다른 npm 패키지 import 는 `TS.getModule` 이 남는다(실측).
- 커스텀 environment 의 성능 저하, jest/testez 의 Studio 필요성은 측정하지 않았다.
- Open Cloud 한도는 문서 값이고 [포럼에 더 낮은 실효 한도 보고](https://devforum.roblox.com/t/luau-execution-task-creation-has-an-undocumented-30hour-limit-per-api-key-owner-far-below-the-documented-5min/4890044)가 있다.
- Studio 에서 `@self` 가 된다는 것은 charm 배포본에서의 유추다.
- 진짜 원본(`~/netweave`)과 이 복사본의 차이는 모른다.
