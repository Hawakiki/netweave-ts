# PLAN-M0 — 기반: Luau 런타임 사본과 공개 타입

**Status:** 끝났다. S2, S3 는 2026-11-27 Studio 에서 통과(§10). 결정은 §9.
**Depends on:** netweave `develop` `d9f6185` (M5)
**Blocks:** M1 (transformer), M2 (데코레이터), M3 (직렬화 코드 생성, 선택)

근거 표기: **[①]** **[②]** **[③]** = `reports/port-{1,2,3}-*.md`, **[실측]** = 이 계획을 쓰면서 돌려 본 것
(`reports/spike/layout/`). 표기가 없으면 설계 판단이다.

---

## 1. Goal

roblox-ts 게임이 `@rbxts/netweave` 를 설치해 7개 채널 클래스를 선언하고 주고받을 수 있다. 런타임은 원본 Luau 에
이 저장소의 패치(`packages/netweave/patches/`)만 더한 것이고(처음 목표는 "한 바이트도 다르지 않다"였다, D-1),
원본이 타입으로 막던 것은 모두 TypeScript 컴파일 에러이며, 같은 선언은 Luau 판과 같은 프로토콜 서명을 낸다.
이 세 가지를 명령 하나로 검사할 수 있다.

## 2. Why now

- **M1 의 출력이 이 API 다.** transformer 는 "손으로도 쓸 수 있는 코드"만 만들기로 했다. 손으로 쓰는 쪽이 먼저
  있어야 결과가 같은지 비교할 수 있다.
- **버리는 일이 아니다.** 공개 타입과 타입 테스트는 나중에 런타임을 TS 로 바꾸더라도 그대로 쓴다 [① §6].
- **지금은 저장소 혼자 빌드할 수 없다.** 원본 사본 `netweave/` 는 gitignore 라 새로 clone 하면 없다 [③ §5].

## 3. Scope

| # | 산출물 | 경로 |
|---|---|---|
| D1 | 원본 사본과 고정 정보, 패치 | `packages/netweave/{src,tests,LICENSE}`, `packages/netweave/PIN.json`, `packages/netweave/patches/` |
| D2 | 사본 반입·검증 | `tools/vendor.mjs` |
| D3 | 공개 타입 | `packages/netweave/index.d.ts` |
| D4 | 패키지 정의 | `packages/netweave/package.json` |
| D5 | 타입 테스트 | `tests/types/*_ok.ts`, `tests/types/*_reject.ts` |
| D6 | 타입 테스트 실행기 | `tools/check-types.mjs` |
| D7 | 소비자 통합 시험 | `tests/consumer/`, `tsconfig.consumer.json`, `tools/consumer.mjs`, `tools/place.luau` |
| D8 | 이름 대조 | `tools/exports.mjs`, `tools/keys.luau` |
| D9 | 검사 묶음, hook | `scripts/check.ps1`, `scripts/hooks/pre-commit`, `tools/analyze.mjs` |
| D10 | 툴체인 | `package.json`, `package-lock.json`, `rokit.toml`, `.luaurc`, `stylua.toml`, `.gitignore` |
| D11 | 개발 워크플로우 | `docs/development.md`(2026-11-28 에 루트 `README.md` 에서 옮김) |

```
packages/netweave/     src/ tests/ LICENSE PIN.json   ← 원본 + patches/
                       index.d.ts package.json        ← 우리 것
tests/types/           *_ok.ts  *_reject.ts
tests/consumer/        src/{shared,server,client}  hand.luau  default.project.json
tools/  scripts/  docs/milestone/
```

## 4. Non-goals

| 미룸 | 어디로 |
|---|---|
| 타입 → 스키마 매크로, 선언 모듈 자동 등록, 맞춤 진단 | M1 |
| 핸들러 데코레이터 | M2 |
| 직렬화 코드 생성 | M3 (Studio 측정 뒤 결정) |
| `t.enum("a", "b")` 같은 TS 관용 표기 | M1. 원본 런타임은 키 테이블만 받는다 [① §5.2] |
| 런타임을 TS 로 재작성 | 하지 않음 |
| Luau·Wally·rbxm 배포 | 원본 몫 |
| npm publish, 원격 저장소, 사용자용 문서 | 사용자 |
| 원본(`~/netweave`) 수정 | 하지 않는다. 이 포트에 필요한 수정만 `patches/` 로 둔다(D-1) |

## 5. Design decisions

**D-1. core 는 원본 + 이 저장소의 패치다.** 사본을 직접 고치지 않는다. 고칠 일은
`packages/netweave/patches/NNNN-이름.patch`(위에 이유 한 단락)로 쓰고 다시 반입하며, 원본 `~/netweave` 는 건드리지
않는다(2026-11-26 결정, 처음에는 "원본에서 고치고 다시 반입"이었다). 반입은 원본 커밋의 blob 에 패치를 이름 순으로
적용하고, 하나라도 안 맞으면 사본을 건드리지 않고 멈춘다. PIN 은 원본의 git tree 해시(`src` `4eb31f70`, `tests`
`6de3eba5`)와 패치 뒤의 해시(`patched`)를 둘 다 둔다. `--verify` 는 디스크가 `patched` 와 같은지 보고, 임시 사본에서
패치를 되돌려 원본 해시가 나오는지, 다시 적용해 디스크와 같은지 본다. 그래서 원본 clone 없이도 "차이는 패치뿐"이
증명된다. `git add` 로 재면 줄바꿈을 LF 로 바꾼 뒤의 값이라 CRLF 로 망가진 사본이 통과하므로, 작업 트리의
**바이트 그대로** Node 에서 계산한다.

**D-2. 사본을 패키지 폴더 안에 둔다.** `package.json` 의 `files` 는 상위 폴더를 가리킬 수 없어서, 밖에 두면 배포
준비 폴더가 필요하다. `src` 옆에 `tests` 를 두면 원본 테스트의 `../src` 도 그대로 풀린다. 이 배치에서 원본 런타임
테스트 18/18 통과, tarball 은 `src` 29파일 + `index.d.ts` + `LICENSE` + `package.json` 뿐이다 [실측].

**D-3. 커밋된 상태만 반입한다.** 커밋의 blob 을 그대로 꺼내 쓴다. 작업 중인 파일이 섞이지 않고 줄바꿈 변환도 거치지
않는다. 지금 사본이 PIN 과 다르면(누가 고쳤으면) 덮어쓰지 않고 멈춘다.

**D-4. 공개 타입은 `index.d.ts` 한 파일, `export = nw`.** 하위 경로로 d.ts 를 공개하면 rbxtsc 가 존재하지 않는 Luau
경로를 오류 없이 내보낸다 [③ §4]. `types` 는 값과 타입 이름공간을 합쳐 `t.PayloadOf<typeof X>` 가 되게 한다. 합치지
않으면 `Cannot find namespace 't'` 가 난다 [실측].

**D-5. 이름은 원본과 같다.** `nw.command`, `t.struct`, `listen`, `publish`. 원본 문서가 그대로 참고 자료가 된다.

**D-6. 원본보다 강한 타입을 기본으로 넣는다** [① §5].

| 강화 | 원본 | 여기 |
|---|---|---|
| 스칼라도 브랜드 | `Trusted<number>` = `number` | 구별됨 |
| `validate` 세탁 차단 | 침묵 | 에러 |
| `authorize` 의 페이로드 검사 | 침묵 | 에러 |
| `store` 의 키·값 모양 | 침묵 | 에러 |
| `replicate` 리스너 값 | non-nil (실제로는 nil 이 옴) | `DeepReadonly<T> \| undefined` |
| 채널 레코드 필드 | 읽을 수 있음 | 불투명 |
| `t.instance("Sound")` | `Instance` | `Sound` |
| `nw.all` 의 반환 | `Policy` 라 호출 가능(런타임은 항상 오류) | `Configured`, 호출하면 에러 |

TS 가 원본보다 약한 곳도 막는다: 뷰에 변성 표시(W1. 실제로 막는 것은 `in` 이고 `out` 은 떼어도 같다), 불투명 채널(W2), 변수로 넘긴 오타 키는 `OnlyKeys`(P23,
7개 클래스와 `configure`). 스펙 타입을 교차(`S & …`)하면 `maxBytes: "4"` 가 "never 에 대입 불가"로 바뀌어, 키만 역추론하는
동형 매핑 타입을 썼다. 대가로 인라인 오타의 "Did you mean" 제안은 `maxbytes is not a key of nw.command` 로 바뀐다.
남는 약점은 W3 하나다: 얼린 struct 를 가변 파라미터에 넘기는 것은 TS 가 막지 못하고 런타임 freeze 가 막는다.

타입만 편하게 한 것 두 가지: `audience.select` 의 subject 는 `any` 대신 주석으로 정하는 제네릭(기본 `unknown`),
`store.of` 는 `Map` 외에 문자열 키 레코드도 받는다(배열은 0부터 세므로 받지 않는다).

**D-7. 금지 문구는 타입에 싣는다.** `authorize?: Forbidden<"A channel that authorizes is …">`. 문구가 진단에 그대로
나온다 [①]. 필수 키 누락은 일반 TS 문구가 되므로 JSDoc 과 원본의 런타임 메시지가 보완한다. 타입 정의, JSDoc, 문구는
원본 정책(`netweave/CLAUDE.md` §1)대로 **영어**로 쓴다. 스크립트와 도구의 주석도 같다. 이 계획서는 한국어다.

**D-8. async 는 전부 막는다.** `listen`, 정책 검사, query `handle` 모두. `TS.async` 는 즉시 Promise 를 돌려주므로 원본의
yield 검출이 보지 못한다 [① §3-9, 추론]. query 는 원본이 yield 를 허용하므로 나중에 풀 수 있다.

**D-9. 선언 모듈은 부작용 import 로 불러온다.** 타입으로만 쓴 import 는 rbxtsc 가 require 를 지운다 [①]. M0 에서는
`import "shared/net"` 규약을 JSDoc 에 적고, 자동화는 M1 이 한다.

**D-10. 거부 테스트는 원본의 `netweave:reject <문구>` 규약을 쓴다.** 줄, 개수, 문구를 모두 본다. `@ts-expect-error` 는
문구를 못 보고 rbxtsc 가 거부한다 [①③]. 작업 트리의 `index.d.ts` 를 `paths` 로 직접 읽으므로 패키지를 만들지 않고 돈다
[실측].

**D-11. 통합 시험은 tarball 을 대상으로 한다.** `npm pack` 한 것을 루트 `node_modules/@rbxts/netweave` 에 풀고 소비자
게임을 컴파일한다. 배포되는 것과 같은 파일을 시험하고 링크 문제를 피한다. roblox-ts 는 tsconfig 가 있는 폴더의
`node_modules` 를 요구하므로 `tsconfig.consumer.json` 은 루트에 둔다 [실측: 하위 폴더에 두면 거부됨]. 만든 place 를
lune 에서 서버 하나와 클라이언트 둘을 **이어 붙여** 실행한다. 처음 계획은 역할마다 따로 실행하는 것이었지만, DataModel 을
따로 로드하고 remote 만 잇는 루프백이 실제로 돌아서 바꿨다 [실측]. 역할별 실행으로는 받은 값의 모양을 볼 수 없다.

**D-12. 두 솔버 규칙의 범위.** `tools/place.luau` 는 두 솔버 모두 0건. 원본 사본은 이 저장소에서 분석하지 않는다.
원본이 이미 검사했고 해시가 같음을 보장하며, 옛 솔버로는 574건이다 [③]. 원본을 require 하는 `hand.luau`,
`keys.luau` 는 같은 이유로 새 솔버만 본다. 시험용 rbxtsc 출력은 분석하지 않는다.

**D-13. 실수로 배포되지 않게 한다.** 패키지에 `"private": true` 를 둔다. `npm pack` 은 되고 `npm publish` 는 거부된다.
배포할 때 사용자가 뺀다.

2026-11-28 결정으로 바꿨다. 두 패키지 모두 `0.1.0` 으로 배포하므로 `private` 를 뺐다. 공개 저장소는
`https://github.com/Hawakiki/netweave-ts`, 라이선스는 MIT 다. 저장소 생성·push, `@rbxts` 조직 가입, `npm publish` 는
사용자가 한다. 언제 배포할지는 사용자가 `docs/development.md` 의 Release 절차로 정한다.

2026-11-29 배포: `@rbxts/netweave@0.1.0`(shasum `faa6d62d`), `rbxts-transformer-netweave@0.1.0`(shasum `c29c28e0`), 둘 다 `9a1e9bb`
에서 만든 tarball 과 같다. 빈 폴더에 `examples/tutorial` 을 꺼내 registry 에서 설치하고 `rbxtsc` 로 빌드하면 exit 0 이고,
`schema<T>()` 는 `netweaveTypes.struct(...)` 가 된다. 두 이름 모두 npm 의 staged publishing 자리표시 `0.0.0-stage` 가 함께 있다.

2026-11-29 0.1.1 배포(`fa78e92`, did-you-mean·진단 문서 링크·`init`): `@rbxts/netweave@0.1.1`(shasum `ebb8ba49`),
`rbxts-transformer-netweave@0.1.1`(shasum `5c50988c`), 둘 다 로컬 tarball 과 같다. registry 에서 설치한 `examples/tutorial` 에서 `npx rbxts-transformer-netweave init` 은
모두 kept 로 exit 0, `rbxtsc` exit 0. `tests/init/template`(create-roblox-ts 2.0.5 템플릿, 최상위 typescript 7.0.2)에서는 init 이 plugins 를
더하고 incremental 을 끄고 tsBuildInfoFile 을 빼서 `after.jsonc` 와 같아지고, `rbxtsc` exit 0. transformer 는 같은 명령을 두 번 실행해
409("Cannot publish over previously staged version")가 났지만 첫 실행이 승인되어 올라갔다. `npm view` 는 캐시로 늦게 보여 registry 를 직접 물었다.

2026-12-04 0.1.2 배포(`26a3220`, PLAN-M4 진단 친절함: 크기 내역과 상한, 타입 오류 안내, 다른 위치, 고정 앵커, 버전 고정 링크):
`@rbxts/netweave@0.1.2`(shasum `6046c3bb`), `rbxts-transformer-netweave@0.1.2`(shasum `fff5b4de`), 둘 다 로컬 tarball 과 같고 registry 에
올라오기까지 약 1분 45초. 태그 `v0.1.2`(`2a8ccfd`)를 push 했고, 그 태그의 `build-diagnostics.md` 는 200 이며 고정 앵커와 0.1.1 의 제목
앵커가 모두 `user-content-` id 로 있다. registry 에서 설치한 `examples/tutorial`(roblox-ts 3.0.0, typescript 5.5.3)에서 init 은 모두 ok 로
exit 0, `rbxtsc` exit 0. 첫 `npm install` 은 npm 이 캐시한 버전 목록 때문에 `notarget` 이었고 `--prefer-online` 으로 받았다. 첫
`npm publish` 는 로그인이 만료되어 `E404`(PUT)였고, `npm login` 뒤에 올라갔다.

2026-12-04 0.1.3 배포(`a17782a`, 다른 프로젝트의 보고로 런타임이 선언 때 거부하는 목록·집합·맵을 빌드 오류로, `39762d4`):
`@rbxts/netweave@0.1.3`(shasum `2046066c`), `rbxts-transformer-netweave@0.1.3`(shasum `ba414035`), 둘 다 로컬 tarball 과 같고 registry 에
보이기까지 약 3분 45초. `index.d.ts` 의 `FitKey` 가 바뀌어 두 패키지를 함께 냈고 peer 는 `^0.1.0` 그대로. 태그 `v0.1.3` 을 push 했고, 그
태그의 `build-diagnostics.md` 는 200 이며 새 앵커 `costless-element`·`map-key` 가 있다. registry 에서 설치한 `examples/tutorial` 에서 init 은
exit 0, `rbxtsc` exit 0. 같은 프로젝트에 보고된 선언(`tests/docs/build/costless`)을 넣으면 `rbxtsc` 가 `#costless-element` 오류로 exit 1.

2026-12-05 0.2.0 배포(`1a7ccc0`, 원본 netweave 1.0.0-beta.1 `d478226`, PLAN-M6 Phase 1): `@rbxts/netweave@0.2.0`(shasum `e557a966`),
`rbxts-transformer-netweave@0.2.0`(shasum `fb6d3e70`, peer `^0.2.0`), 둘 다 로컬 tarball 과 같다. 배포 전 Studio 세 place 를 2명으로
통과(PLAN-M6). 태그 `v0.2.0` 을 push 했고, 그 태그의 `build-diagnostics.md` 는 200 이며 새 앵커 `map-count` 가 있다. registry 에서 설치한
`examples/tutorial` 에서 init 은 exit 0, `rbxtsc` exit 0. `npm login` 세션은 2시간이라 배포마다 다시 로그인한다.

`pack` 과 `consumer-macro-pack` 이 `private` 대신 보는 것:

- 두 `package.json` 에 `private` 가 없고, 버전이 `major.minor.patch` 이고, 두 버전이 같다.
- `license` 는 MIT, `author` 는 Hawakiki, `description`·`keywords` 가 있다.
- `repository` 는 `git+https://github.com/Hawakiki/netweave-ts.git` 에 패키지 폴더를 `directory` 로, `homepage` 는 그 폴더
  README 의 GitHub 주소, `bugs` 는 그 저장소의 issues 다.
- 스코프 패키지(`@rbxts/netweave`)는 `publishConfig.access` 가 `public` 이다. 없으면 npm 이 restricted 로 배포하려 하고
  무료 계정에서 `402 Payment Required` 로 거부한다.
- transformer 의 peer 는 `@rbxts/netweave` 하나뿐이고, 그 `^` 범위가 런타임의 버전을 받는다.
- 2026-11-28 결정: 빌드도 이 peer 범위를 본다(PLAN-M1 D-8). npm 은 라이브러리만 올린 어긋난 짝을 경고만 내고 설치하므로, 배포하는 0.1.0 부터 transformer 가 빌드에서 그 짝을 멈춘다.
- tarball 은 정해진 파일만 담는다. 런타임은 `src`, `index.d.ts`, `macros.luau`, `macros.d.ts`, LICENSE, README, package.json,
  transformer 는 `out`, LICENSE, README, package.json.

`docs-snippets` 는 두 패키지 README 의 상대 링크를 막는다. README 는 npm 페이지이기도 해서 상대 링크가 깨진다. 저장소 안을
가리키는 링크는 `https://github.com/Hawakiki/netweave-ts/blob/main/<경로>`(폴더는 `tree/main/`)로 쓰고, 검사가 그 경로가
이 체크아웃에 있는지 본다.

버전 규칙. transformer 는 `peerDependencies: { "@rbxts/netweave": "^0.1.0" }` 이고, 0.x 의 `^` 이므로 `>=0.1.0 <0.2.0` 이다.
transformer 가 기대는 런타임 약속(어휘 타입, `nw.signature`, 선언 모듈 관례)을 바꾸면 minor 를 올리고 peer 범위도 새 minor 로
바꾼다. 그 밖의 고침은 patch 다. 두 패키지는 늘 같은 버전으로 낸다. roblox-ts·TypeScript 는 peer 로 넣지 않는다. 맞지 않는
버전은 M1 D-8 진단이 빌드 때 알려 주는데, peer 로 넣으면 npm 이 설치 단계에서 ERESOLVE 로 막아 그 진단이 나올 기회가 없다.

**D-14. 버전을 고정한다.** roblox-ts 3.0.0(TypeScript 5.5.3), `@rbxts/types` 1.0.963, `@rbxts/compiler-types`
3.0.0-types.0 을 정확한 버전과 lockfile 로. Luau 도구는 원본 `rokit.toml` 과 같은 버전.

## 6. Tasks

### Phase 0 — 뼈대
- [x] `rokit.toml`, `package.json`(private, 정확한 버전), lockfile, `.luaurc`, `stylua.toml`
- [x] `.gitignore` 에 `node_modules/`, `tests/consumer/{out,include}/`, `*.rbxl`, `*.tgz` 추가
- [x] `scripts/check.ps1`: 원본과 같은 동작(전부 돌고 실패 수를 반환, `-Only`, `-Show`, 실행 못 함을 통과로 읽지 않음)
- [x] `scripts/hooks/pre-commit`

### Phase 1 — 사본
- [x] `node tools/vendor.mjs --from <경로> --commit <해시>`: 반입하고 `PIN.json`(commit, `src`·`tests`·`LICENSE`) 갱신.
      이전 PIN 이 있으면 `src/api`, `src/types`, `src/netweave.luau` 의 차이를 출력한다(타입을 따라 고칠 곳)
- [x] `node tools/vendor.mjs --verify`: 작업 트리의 바이트 해시와 PIN 비교
- [x] `d9f6185` 반입
- [x] check 에 추가: 해시 검증, 원본 런타임 테스트(목록은 폴더에서 읽음, `roblox_runtime` 제외)
- [x] **S1 을 먼저 확인한다** (사용자가 Studio 에서 실행). 실패하면 D-1·D-2 가 바뀌므로 Phase 2 로 넘어가지 않는다.
      통과(2026-11-25, 1인 Play, `reports/spike/s1/make.mjs`): 양쪽 해시 `1680415792` 동일, `command`·`event`·`query`·
      `replicate` 왕복, 거부 0건. 클라이언트 스크립트 하나가 netweave 만 import 해도 다른 스크립트의 선언이 막히지 않았다.
      **정정:** 그 클라이언트는 시작하자마자 `nw.protocol()` 을 불렀으므로(R1) hello 가 나가지 않았다. "거부 0건"은
      프로토콜 확인의 증거가 아니다. 문자열 require 와 왕복이 된다는 결론은 그대로다

### Phase 2 — 공개 타입
- [x] `reports/spike/types/index.d.ts`(199줄)에서 출발해 영어 JSDoc 과 함께 정리
- [x] `nw` 값 23개(`internal` 제외), `t` 값 29개(`isType` 제외), `config` 는 `snapshot`·`describe` 만
- [x] 원본 공개 타입 이름(`nw` 22, `t` 17) 중 옮길 것과 뺄 것을 정하고, 뺀 것은 사유를 주석에
- [x] D-6 의 강화와 약점 대책(변성, 불투명 채널, `Exact`)

뺀 공개 타입: `Descriptor`, `Encoding`(스키마는 불투명), `*Payload` 6종(TS 가 추론). `nw` 22개는 전부 있다.
검증: 스파이크의 허용 파일과 거부 110건을 새 `index.d.ts` 로 다시 돌려 통과, tarball 소비자 컴파일과 두 역할 실행 통과,
서명 동일. 타입 검사는 500채널 0.77초, 2000채널 2.34초(스파이크 판 0.72초, 2.17초).

### Phase 3 — 타입 테스트
- [x] `tools/check-types.mjs`(`reports/spike/layout/`, 27줄)를 옮기고, `index.d.ts` 자체의 진단도 0인지 보게 한다
- [x] 거부: `types_reject`(24), `api_reject`(37), `config_reject`(8)
- [x] 거부: `extra_reject` — 원본이 놓치던 것, async, canary, 약점(W1 W2 P23). 스파이크의 39건 중 진단이 2개인 사례는
      나눈다(실행기는 줄당 하나만 허용)
- [x] 허용: `types_ok`, `api_ok`, `config_ok`, `trade_ok`, `tutorial_ok` (원본 5파일 1,756줄이 기준)
- [x] 타입으로 지키는 보장(G1 `authorize`, G2 `rate`, G3 `audience`·`broadcast`, G6 방향)과 신뢰 브랜드마다 가드를 하나 풀어
      해당 거부 테스트가 빨개지는지 확인하고 Result 에 표로 남긴다. G4·G5 는 런타임 보장이라 원본 테스트가 맡는다

결과(Phase 3 시점): 거부 24/37/8 + `extra_reject` 83 = 152건, 허용 7파일(원본 5개 + `extra_ok` + 단언 도구 `equal_ok`). `index.d.ts` 는
고치지 않았다. 허용 파일은 `declaration: true` 로 `rbxtsc` exit 0 이고, 출력 7개가 Luau 로 컴파일된다. 공개 타입 이름이
허용 파일에 한 번도 쓰이지 않으면 `check-types.mjs` 가 실패한다.

시간: `types` 1.3초, `types-mutate` 7.8초(10초 미만이라 check 에 넣었다), 전체 21단계 12.9초. `check.ps1` 은 인자가
하나뿐인 명령을 글자 단위로 쪼개 넘기고 있어서 그 한 줄을 고쳤다.

가드 변이 49건(Phase 4 에서 `nw.all` 한 건을 더해 50건)이 전부 빨강(`node tools/mutate-types.mjs`). 괄호 안은 빨개진 건수, "허용"은 `_ok` 파일의 진단 수.

| 무엇을 풀었나 | 빨개진 거부 사례 |
|---|---|
| G1 `authorize` 선택(command / query) | A3 (1) / A4 (1) |
| G1 정책 페이로드 검사 없음(command / query) | P1 P33 P34 (3) / P1b (1) |
| G1 `nw.all()` 빈 합성 | P37 (1) |
| G2 `rate` 선택 | A1 A2 E8 R1 R2 (5) |
| G3 `audience` 선택(state·event / replicate) | A7 R4 (2) / R5 (1) |
| G3 `broadcast` 를 모든 audience 에 | A12 P40 W5 (3) |
| G6 서버 뷰 / 클라이언트 뷰 / replicate 서버 뷰 | A9 A23 C1 W5 W6 W8 (6) / A10 A11 W1 W7 (4) / A23 (1) |
| `Trusted` = 원래 타입 / 표시를 선택으로 | A13 A16 A17 A24 E7 E7b P13 P14 W4 (9) / 7 |
| `Untrusted` = 원래 타입 / signal 이 `Trusted` 를 줌 | A13 A18 P13 P15 P15b P15c (6) / 6 |
| `validate` 의 `NotUntrusted` | P15 P15b P15c (3) |
| 금지 키 7종(Authorize, Budget, Audience, Reply, Store, Arrive, Data) | 4, 4, 1, 1, 2, 2, 1 |
| `OnlyKeys` | A28 A33 G1 G3 G5 G7 V1–V10 (16) |
| `Sync` / 정책 검사 반환 / `handle` 반환 | P30 P30b P30c (3) / P21 P31 (2) / P27 P32 (2) |
| `in` 제거: Sender, Publisher, Broadcaster, Invoker, Handling | W1, W5, W6, W7, W8 (각 1) |
| 채널 필드를 읽게 함 | A34 A35 A36 W2 (4) |
| replicate 값의 `undefined` / 얼림 / store 모양 | P18 (1) / P19 (1) / P3 P4 P4b (3) |
| `store.of` 배열, `Type` 불변성, `Snapshot` 쓰기 | S1 (1), T2 (1), A26 G8 (2) |
| `MapKey`, `NonEmpty`, 이중 optional, optional 배열, query optional | 3, 3, 1, 2, 1 |
| any 로 무너짐: `PayloadOf`, struct, command 값, `ctx` | 허용 파일이 빨강(api_ok 만 34, 32, 5, 6) |

`Inbound<out V>` 의 `out` 은 떼어도 초록이다. 콜백 인자는 TS 가 이미 공변으로 비교하므로 W4 는 `out` 이 아니라 브랜드가
막는다. 나머지 `out`(Listener, Mirror, Handling, Invoker)도 떼면 초록이라 변이 대상에서 뺐다. 남는 구멍(P22, P24, P41, W3)은 `extra_reject.ts` 끝 주석에 있다.

### Phase 4 — 통합
- [x] `tests/consumer`: 7개 클래스, 양쪽 뷰의 모든 메서드, 공개 값 전부를 한 번 이상 사용
- [x] 돌려받는 테이블의 모양 확인(`diagnostics`, `config.snapshot`, `config.describe`, `protocol`, `validate`, `invoke`)
- [x] `tools/place.luau`: 서버 하나와 클라이언트 둘의 루프백, 두 솔버 0건
- [x] `tests/consumer/hand.luau`: 같은 선언을 Luau 로 쓰고 서명을 비교
- [x] `tools/exports.mjs`: 런타임 키 ↔ 선언 ↔ 소비자 사용을 양방향으로 대조. 제외 목록은 사유와 함께, 쓸모없어지면 실패
- [x] check 에 추가: pack 목록, 소비자 컴파일(`declaration: true`), 루프백 실행, 서명 비교, 이름 대조, stylua, luau-lsp

결과: 단언 260개(server 157, Alice 65, Bob 38), 471 프레임(게임 시간 7.9초)을 0.5초에 돌린다. 시계는 실행기의 것이라 시간
초과를 기다리는 데 시간이 들지 않는다. 서명 29,426바이트(채널 42개)가 Luau 판과 바이트 단위로 같다. 이름은 `nw` 23, `t` 29,
`audience` 4, `store` 3, `config` 2, `Views` 4, 뷰 메서드 19가 런타임·선언·사용에서 모두 일치하고 제외는 26개다.

단언의 종류: schema 45, replicate 32, reject 29, query 20, config 18, diagnostics 18, audience 12, ctx 12, session 10, store 10,
validate 10, policy 9, protocol 9, vocabulary 8, outbound 6, send 6, intent 4, namespace 1, signal 1.

시간: 새 단계 열 개가 12.5초(luau-lsp 둘이 5.3초, 컴파일 2.2초, 나머지는 각 1.5초 이하). 전체 31단계 25.8초. 산출물을 모두
지운 상태에서도 26.0초로 통과했고, 루프백만 60번 되풀이해 실패 0번이다.

**발견한 어긋남.** `index.d.ts` 는 한 곳을 고쳤다: `nw.all` 의 반환을 `Policy` 에서 `Configured` 로. 합성 정책을 호출하면 런타임이
항상 오류를 내는데 타입은 허용하고 있었다. `extra_reject` P45 와 변이 하나를 더했다(거부 153건, 변이 50건). 또 스키마 33종 × 자리 25곳(825가지)을 타입 검사와 런타임 선언에 각각 넣어
대조했다(임시 스크립트). 타입이 막는데 런타임이 받는 것은 0건, 타입이 받는데 런타임이 선언할 때 거부하는 것은 세 부류였다:
기본값 있는 optional(P42), 키로 쓴 literal(P43), 방향 벡터의 정수 성분(P44). 셋 다 `Type<T>` 가 kind 를 들고 다니지 않아서
생기고 선언 때 바로 오류가 나므로, `extra_reject.ts` 끝 목록에 적고 소비자에서 런타임이 거부하는지 확인한다.

런타임·원본 문서 쪽(R1 과 R9 를 패치로 고쳤다. 나머지는 그대로):

| # | 무엇 | 근거 |
|---|---|---|
| R1 | 클라이언트가 첫 전송 전에 `nw.protocol()` 이나 `nw.signature()` 를 부르면 hello 를 보내지 않는다(`Driver.ensure` 가 이미 sealed 면 hello 앞에서 돌아감). 오래된 클라이언트가 `protocol` 에서 거부되지 않고 다른 스키마로 디코드된 값이 핸들러에 닿는다 | 실측: `flood` 를 클라이언트만 `u16` 으로 → 그대로면 `protocol` 거부 114줄, 먼저 부르면 0줄이고 핸들러가 [1, 2] 대신 [1, 5]를 받음. **패치 0001 로 고침**(아래) |
| R2 | 상대편에 없는 인스턴스는 사이드카 배열에 nil 로 도착하고, 그래서 `#instances` 가 줄면 "instance count runs past the sidecar" 로 **같은 배치의 나머지가 모두 버려진다**. 정직한 클라이언트에서도 난다 | 실측(lune). 엔진이 배열 속 nil 을 어떻게 넘기는지는 Studio 확인이 필요 |
| R3 | 핸들러가 없는 query 는 서버에서 어느 단계로도 보고되지 않는다. `Observer` 문서는 "서버가 이미 보고했다"고 한다 | 실측: `observe` 와 `diagnostics` 모두 0건 |
| R4 | `Rejection.bytes`·`Tally.bytes` 는 문서로는 payload 크기인데 실제로는 채널 id 부터다 | 실측: `t.u8` 거부 3건이 6바이트 |
| R5 | 원본의 타입과 허용 테스트(`api_ok.luau`)는 `nw.all` 이 설정할 수 있는 `Policy` 를 돌려준다고 하는데, 부르면 항상 오류다 | 소비자 단언. 여기서는 타입을 좁혔다(D-6) |
| R9 | Studio Edit 에서 netweave 를 require 하면 통신 계층을 설치한다. Edit 는 클라이언트로 판정되어 `Link.roblox()` 가 `ReplicatedStorage:WaitForChild("NETWEAVE", 30)` 에서 멈추고, 30초 뒤 `netweave remotes never replicated to the client` 로 raise 한다. netweave 를 불러오는 모듈은 Edit 에서 단위 테스트를 할 수 없다 | 다른 게임 프로젝트(roblox-ts + jest)의 보고. 실측(2026-11-28, Edit DataModel): `IsEdit=true IsRunning=false IsServer=false IsClient=true IsStudio=true`. 그 값으로 흉내 낸 `tools/edit.luau` 에서 yield 를 확인. **패치 0002 로 고침**(아래). 2026-12-01 사용자가 보고한 게임에서 0.1.x 로 Edit 단위 테스트가 도는 것을 확인 |

R2~R5 는 netweave 이슈로 올렸다(2026-11-27, §9): R2 Hawakiki/netweave#5, R3 #6, R4 #7, R5 #8. R2 는 Studio 에서도 같다(§10).
R1 은 패치 0001 의 고친 방법과 함께 #10 으로 알렸다(2026-11-28). 분석(`reports/port-*.md`) 때 찾은 나머지도 같은 날 올렸다:
`Protocol.difference` 의 사유 #11, replicate 클라이언트 리스너 타입의 `nil` #12, 문서 어긋남(튜토리얼 5·9단계, WIRE-FORMAT §6) #13,
원본 시험이 못 잡는 변이 10종 #14. R9 는 패치 0002 의 고친 방법과 함께 #15 으로 알렸다(2026-11-28).

**음성 대조.** 바꾼 것마다 exit 1 을 확인하고 되돌렸다.

| 무엇을 바꿨나 | 빨개진 단계 |
|---|---|
| `index.d.ts` 값 하나 제거 | names, consumer-compile |
| 없는 값·없는 스키마 추가, 제외한 이름 선언, 뷰 메서드(`send`) 이름 변경 | names |
| `files` 에 `tests` 추가, `src` 제거, `private` 제거 | pack |
| `hand.luau` 의 범위 하나, 채널 하나 | consumer-signature |
| 공개 값 사용 제거(`milestone`), 이름만 쓰고 부르지 않음(`validate`) | names |
| 단언 실패, 개수 불일치, 단언 제거, 같은 이름 두 번, `main` 이 아무것도 안 함 | consumer-play |
| 서버를 안 띄움, 클라이언트를 안 띄움, `PostSimulation` 없음, 한 클라이언트에 전달 안 함 | consumer-play |
| 전송 바이트 하나 변조(`parse` 로 거부되고 단언 실패) | consumer-play |
| 출력의 메서드 호출 `:` → `.` 109곳 | consumer-play 104곳. 나머지 5곳은 값이 `nil` 이거나 받을 사람이 없는 주제라 바꿔도 같은 호출 |
| 설치본 런타임 변이 20종(얼림, 필드 이름, 반환 순서, 정렬, audience, 합침, 제거 등) | consumer-play 20종 |
| 소비자에 타입 오류, `files` 에 `tests`(통과한 산출물이 있는 상태에서) | 그 단계와 뒤 단계 전부. 뒤 단계는 실행되지 않고 실패하며 산출물도 지워진다 |
| `place.luau` 타입 오류, 서식, `hand.luau` 타입 오류 | luau-lsp-old·new, stylua, luau-lsp-new |

모든 바이트를 하나씩 뒤집은 1,783회(마지막 단언 몇 개를 더하기 전 판) 중, 실행마다 순서가 달라 표적을 놓친 525회를 빼고
1,258회 적중해 1,132회를 알아챘다. 남은 126회는 위치로 보아 결과가 달라질 수 없는 바이트다: 해시가 맞으면 읽지 않는
hello 의 이름공간 요약(68), 오차로 허용한 CFrame 의 하위 비트, 예산에서 거부되거나 더 새 값에 덮인 값, 시간 초과 뒤에 온
응답, 핸들러가 보지 않는 인자.

**루프백으로 확인하지 못한 것**(S2, S3 와 원본의 `roblox_runtime` 몫): 엔진의 실제 직렬화와 배열 속 nil, 프레임 안의 순서와
deferred 신호, 손실·재정렬·throttle, 클라이언트 streaming, 플레이어가 나갈 때의 정리(`PlayerRemoving`), `protocol`·`direction`·
`replicate` 단계의 거부와 resync, `vector` 가 원시값인 Roblox 의 `Vector3`(lune 은 userdata).
`Vector2`, `Vector3`, `CFrame`, `Color3`, `Instance`, `Player`, `buffer` 는 lune 에서 모두 왕복했다.

**R1 패치(2026-11-26).** `patches/0001-hello-after-early-seal.patch`: `Driver.ensure` 가 hello 를 봉인이 아니라 hello 에
실은 protocol 에 묶는다(`Namespace.reset()` 뒤의 새 protocol 은 다시 인사한다). 회귀 시험은 실행기에 있다:
클라이언트가 신뢰 remote 에 처음 보낸 배치가 hello(버전 1, id 0, 종류 1)로 시작하지 않으면 실패하고, 소비자의 Bob 은
첫 전송 전에 `nw.protocol()` 을 부른다. 원본 Driver 로는 consumer-play 가 "Bob: its first batch did not open with a hello"로
실패하고, 위 `flood` 재현은 먼저 불러도 `protocol` 거부 114줄로 바뀌어 잘못 디코드된 값이 닿지 않는다. 반입 도구의 음성
대조(사본 수정, 패치 수정, 패치·사본 함께 수정, 패치 제거, 이름이 틀린 파일, PIN 의 두 해시, 수정된 사본 위 반입, 맞지
않는 패치 반입) 9건 모두 exit 1, 맞지 않는 패치는 사본을 건드리지 않았다.

**R9 패치(2026-11-28).** `patches/0002-no-transport-in-edit-mode.patch`: `netweave.luau` 가 `game` 이 있을 때가 아니라
`RunService:IsRunning()` 일 때만 `Driver.install()` 을 부른다. Edit 에는 통신할 상대가 없고, Play·Run·라이브 서버는
`IsRunning` 이 true 라 전처럼 설치한다. 설치하지 않은 Edit 는 lune 과 같다: 스키마, `nw.validate`, `nw.configure`, 정책과
그 검사, 일곱 클래스 선언, `listen`·`handle`, `nw.observe`, `nw.diagnostics`, `nw.protocol()`·`nw.signature()` 가 동작하고,
`send`·`invoke`·`publish`·`broadcast` 는 원래 문구 `... needs a transport, and none is installed` 로 raise 한다. 회귀 검사는
`tools/edit.luau`(check 단계 `edit-mode`): `src` 를 Rojo 처럼 DataModel 에 깔고 위의 Edit 값으로 RunService 를 흉내 내어,
require 가 yield 없이 끝나는지, `NETWEAVE` 를 만들거나 기다리지 않는지, `WaitForChild`·`Connect`·`task` 를 부르지 않는지,
위 목록이 동작하고 raise 하는지 본다. 패치 전 사본으로는 "requiring netweave yielded" 와 `WaitForChild("NETWEAVE")` 두 건으로
실패한다. `IsRunning` 이 놓치는 곳: 플레이테스트를 일시정지한 동안에도 false 이고, 플러그인이 Edit 에서 `RunService:Run()`
을 부르면 true 가 되어 클라이언트 쪽 기다림이 다시 생긴다. 후자까지 막으려면 `IsServer() or Players.LocalPlayer ~= nil`
이 더 정확하다(이슈에 적음). Studio 에서는 확인하지 않았다.

### Phase 5 — 마무리
- [x] `README.md`(지금은 `docs/development.md`): 설치, 검사, 사본 갱신, Studio 확인 절차만
- [x] Studio 확인용 place `tests/studio/`(빌드는 `tools/consumer.mjs studio-*`, 산출물 `tests/studio/studio.rbxl`)
- [x] Studio 확인(§7 S2, S3)을 사용자가 실행(2026-11-27 통과, §10). S1 은 Phase 1 에서 끝났다
- [x] **Result** 절 작성(§10). S2, S3 결과는 확인한 뒤 더한다

Studio place: 클라이언트 2명이 각각 command → event, query, replicate(첫 값과 변경)를 왕복한다(S2). 클라이언트 스크립트는
셋이고 하나(`a`)는 netweave 만 import 한다. 서버는 플레이어가 들어오자마자 replicate 값을 정해 두므로, 클라이언트
스크립트가 시작할 때 서버 패킷이 이미 기다린다. `a` 가 그것을 먼저 받아 선언 전에 봉인하면 다른 스크립트의 선언이
실패하고 보고가 오지 않는다(S3). 클라이언트는 결과를 command 로 서버에 보내고, 서버 Output 에 `[STUDIO]` 줄과 마지막
`RESULT` 가 남는다. 끝에 R2 측정(서버에만 있는 인스턴스와 같은 배치의 뒤 패킷이 오는지)을 덧붙였다. 측정이라 통과
조건이 아니다.

루프백에서 단언 24개(server 6, 클라이언트 9씩) 통과, `check.ps1` 에 단계 3개로 들어간다. 음성 대조: 서버가 잘못된 event 를
보냄 → 두 클라이언트와 서버의 단언 실패, 먼저 실행되는 스크립트가 선언 전에 `nw.protocol()` → "declared after the protocol
was sealed" 로 exit 1. 루프백은 스크립트를 `main → b → a` 로 돌리고 서버 패킷을 모든 스크립트가 시작한 뒤에 전달하므로
S3 의 경쟁 자체는 재현하지 못한다. 그것이 Studio 몫이다. 루프백의 R2 측정은 "뒤 패킷 안 옴"(R2 재현)이다.

## 7. Acceptance criteria

| # | 기준 |
|---|---|
| 1 | `pwsh scripts/check.ps1` 이 exit 0 |
| 2 | 사본의 tree 해시 = PIN. 한 글자를 바꾸면 빨강. 패치를 되돌리면 원본의 해시 |
| 3 | 원본 런타임 테스트 18/18 |
| 4 | 거부 69/69 + `extra_reject` 전부, 표시한 줄마다 진단이 정확히 하나이고 문구를 포함. `_ok` 와 `index.d.ts` 는 0건 |
| 5 | 가드를 하나씩 풀면 해당 거부 테스트가 빨강 (G1, G2, G3, G6, 신뢰 브랜드 각 1건 이상) |
| 6 | 소비자 게임이 tarball 로 `rbxtsc` exit 0, `declaration: true` 포함 |
| 7 | 서버 하나와 클라이언트 둘의 루프백 실행 exit 0, 단언 수가 `expected.json` 과 같음, 서명이 `hand.luau` 와 바이트 단위로 같음 |
| 8 | 출력의 `:listen` 하나를 `.listen` 으로 바꾸면 7이 빨강 [실측: exit 1, 소비자의 `listen` 전부] |
| 9 | 이름 대조가 양방향으로 일치 |
| 10 | tarball 목록이 D-2 와 정확히 같음 |
| 11 | `tools/place.luau` 가 luau-lsp 두 솔버 모두 0건, stylua 통과 |

Studio (사용자가 실행, 닫기 전 필수):

| # | 확인 |
|---|---|
| S1 | `node_modules` 폴더 안에서 원본의 문자열 require(`"./api/Audience"`)가 풀린다 |
| S2 | 클라이언트 2명으로 `command`, `event`, `replicate`, `query` 가 각각 한 번 왕복 |
| S3 | 클라이언트 스크립트 여러 개가 각각 netweave 를 import 해도 선언 전에 seal 되지 않는다 |

타입 검사 시간(`reports/spike/types/perf.js`, 500채널)은 기준이 아니라 기록으로 Result 에 남긴다.

## 8. Risks

| 위험 | 대응 |
|---|---|
| `.d.ts` 와 런타임이 어긋나도 컴파일러가 모른다 | 이름 대조 + 소비자 실행 + 서명 비교 + 돌려받는 값 확인. 남는 구멍은 의미 변화이며, `vendor.mjs` 가 보여 주는 차이를 사람이 본다 |
| lune 의 place 는 Roblox 가 아니다(remote, 이벤트, 시계는 실행기의 것) | S1~S3 을 닫기 조건으로 둔다 |
| S1 이 실패한다 | `main` 을 감싸는 Luau 한 파일로 우회할 수 있는지 먼저 본다. 안 되면 D-1 을 다시 정한다 |
| 선언 모듈이 빠져 모든 클라이언트가 거부된다 | M0 에는 규약뿐이다. 원본의 네임스페이스별 digest 가 어느 쪽이 빠졌는지 말해 준다. M1 이 막는다 |
| 원본이 바뀌면 타입이 뒤처진다 | PIN 을 올리기 전에는 영향이 없다. 올릴 때 검사 3, 7, 9 가 알려 준다 |
| 패치가 원본과 갈라진다 | 패치가 안 맞으면 반입이 멈춘다. 맞더라도 반입이 패치 목록을 출력하니, 원본이 이미 고쳤는지 본다 |
| roblox-ts·`@rbxts/types` 갱신으로 깨진다 | 정확한 버전 고정. 올리는 것은 별도 작업으로 |
| `@rbxts` 스코프를 못 얻는다 | 배포 전까지는 영향 없음. 다른 스코프면 소비자가 설정 두 곳을 추가해야 한다 [③ §4] |

## 9. 확정한 결정

| 결정 | 답 | 날짜 |
|---|---|---|
| D-6 원본보다 강한 타입을 기본으로 | 넣는다 | 2026-11-23 |
| D-8 async 핸들러 | 전부 막는다 | 2026-11-23 |
| D-12 두 솔버 규칙의 예외 | 둔다 | 2026-11-23 |
| D-1 원본 결함을 어디서 고치나 | netweave-typescript 에서만(`patches/`). 원본은 그대로 | 2026-11-26 |
| 패키지 이름 | 답 없음. `@rbxts/netweave` 로 진행하고 배포 전에 다시 묻는다(이름 사용 가능 여부는 조회하지 않았다) | — |
| D-13 배포 | `@rbxts/netweave`(사용자가 `@rbxts` 조직에 가입)와 `rbxts-transformer-netweave`, 둘 다 `0.1.0`, MIT, 저장소 `Hawakiki/netweave-ts`. `private` 를 빼고 배포용 검사로 바꾼다. 배포는 사용자가 한다 | 2026-11-28 |
| Studio 확인 전에 M1 을 시작하나 | 시작한다. M0 는 S2, S3 대기로 둔다 | 2026-11-26 |
| 고치지 않은 원본 결함 | netweave 저장소 이슈로 올린다(R2~R5 → #5~#8, M1 의 R6~R8 → #2~#4, 2026-11-28 에 R1 과 분석 때 찾은 것 → #10~#14) | 2026-11-27 |

## 10. Result

2026-11-26 기준. S2, S3 는 2026-11-27 에 Studio 에서 확인했다.

| 항목 | 결과 |
|---|---|
| 검사 | `pwsh scripts/check.ps1` 34단계, 산출물을 지운 상태에서 30.7초 |
| 사본 | netweave `d9f6185` + 패치 1건(R1). 되돌리면 원본 해시(`src` `4eb31f70`). 2026-11-28 에 R9 의 패치 0002 를 더해 2건 |
| 원본 런타임 테스트 | 18/18 |
| 타입 테스트 | 거부 153건(원본 24/37/8 + `extra_reject` 84), 허용 7파일 진단 0, 1.2초 |
| 가드 변이 | 50종 모두 알아챔, 7.9초 |
| 소비자 루프백 | 단언 260개(server 157, 클라이언트 65, 38), 서명 29,426바이트가 Luau 판과 같음 |
| 이름 대조 | 공개 값과 뷰 메서드 전부 양방향 일치, 제외 26개 |
| Studio place 루프백 | 단언 24개 |
| 타입 검사 시간 | 500채널 0.77초, 2000채널 2.34초 |
| Studio | S1 통과(정정 있음, Phase 1). S2, S3 통과(2026-11-27, Test → Clients and Servers, 플레이어 2명): `RESULT PASS`, server 6·클라이언트 9·9 통과, 서명 `1768025014` 가 루프백과 같다 |
| R2 의 엔진 동작 | 루프백과 같다: 두 클라이언트 모두 ServerStorage 의 Part 를 담은 `lost` 와 같은 배치의 뒤 패킷 `behind` 가 오지 않고, 클라이언트 Output 에 `studio.lost refused at parse: instance count runs past the sidecar` |

원본과 다른 점: 런타임은 패치 둘(R1, 2026-11-28 에 더한 R9). 타입은 원본보다 강하다(D-6: 오타 키, 변성, 불투명 채널, async, `nw.all` 이
`Configured`). 원본 쪽 결함 R2~R5 는 고치지 않고 netweave 이슈로 올렸다(#5~#8). ~~남은 일: 런타임 패키지 이름(배포 전).~~ `@rbxts/netweave` 로 2026-11-29 배포(D-13).
