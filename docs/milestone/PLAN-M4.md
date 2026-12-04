# PLAN-M4 — 진단 친절함 (0.1.2)

**Status:** 구현 끝, 배포 대기. §9 는 2026-12-04 추천대로 정함. Phase 1 `7441f28`, N5 `2c22c96`, N1 `ac6ec1f`, N7 `719d0ed`,
0.1.2 `26a3220`. 남은 것: 사용자가 npm 배포와 `v0.1.2` 태그 push, 그 뒤 PLAN-M0 배포 기록.
알려진 작은 것: 문장 속 파일 경로는 tsconfig 폴더 기준(`shortOf`)이고 rbxtsc 의 코드 프레임은 작업 폴더 기준이라, `-p` 로 다른
폴더에서 빌드하면 둘이 다르게 보인다.
**Depends on:** M1(transformer 진단, `message TS netweave` 안내 줄), 0.1.1 의 진단 문서 링크와 did-you-mean [M1 §미룬 일].
**Blocks:** 없음. 0.1.2 배포가 이 계획의 끝이다.

근거 표기: **[조사]** = 2026-12-03 컴파일러 진단 조사(워커 보고, 출처 URL 은 §2), **[코드]** = 이 저장소의 소스를 읽은 것,
**[M1]** = `PLAN-M1.md`. 표기가 없으면 설계 판단이다.

---

## 1. Goal

transformer 가 터미널에 찍는 진단을, 친절하다고 알려진 컴파일러(Elm, rustc, GCC, clang, Zig)가 쓰는 방법으로 다듬는다.
사용자가 문서를 열거나 직접 계산하지 않고도 그 자리에서 고칠 수 있게 하는 것이 목표다.

1. 크기 초과 오류가 부분별 바이트 내역과 남는 예산, 들어가는 최대 상한을 계산해서 말한다(N1).
2. 경고가 어느 설정에서 왔는지와 바꿀 값을 말한다(N2).
3. 다른 위치를 말하는 오류가 그 위치를 두 번째 코드 프레임으로 보인다(N3).
4. 문서 링크가 절 제목이 바뀌어도 깨지지 않는 고정 이름을 가리킨다(N4).
5. 긴 TypeScript 타입 오류 뒤에, 사용자가 쓴 이름만으로 무엇이 틀렸는지 한 줄을 붙인다(N5).

N1 의 바뀐 뒤 모습(2026-12-04 실제 빌드 출력). 채널은 `{ text: string; target: nw.u16 }` 이고 숫자는 `sizes.ts` 의 계산으로 맞춘 것이다(frame 은 버전 1,
채널 id 1, 길이 varint 3):

```text
src/shared/net.ts:5:2 - error TS netweave: combat.aim is unreliable and a value of it can be 65544 bytes on the wire, over the 908 an unreliable packet may be. netweave does not send a packet over the limit
  text     string, no upper bound   up to 65537
  target   nw.u16                   2
  frame                             5
  text fits up to nw.Str<0, 900>, which makes the packet 908 bytes; or leave unreliable out
  see https://github.com/Hawakiki/netweave-ts/blob/v0.1.2/docs/reference/build-diagnostics.md#unreliable-size
```

## 2. Why now

- 사용자 목표가 "사용자 경험 극대화"다(2026-12-03). transformer 진단은 0.1.1 에서 링크와 did-you-mean 을 얻었고, 다음 단계는
  문구가 계산과 위치를 직접 주는 것이다.
- 조사에서 우리 진단에 옮길 만한 것을 골랐다 [조사]. 주요 출처:
  - rustc 진단 지침(적용 등급, help/note 구분, lint 의 "on by default" 노트): https://rustc-dev-guide.rust-lang.org/diagnostics.html
  - GCC 분석기의 계산한 바이트 수: https://developers.redhat.com/articles/2024/04/03/improvements-static-analysis-gcc-14-compiler
  - Zig 의 "bit size 32 but … total bit size of 31": https://ziglang.org/download/0.10.0/release-notes.html
  - clang 의 템플릿 차이 생략: https://clang.llvm.org/diagnostics.html
  - Rust 가 Elm 을 출처로 밝힌 글: https://blog.rust-lang.org/2016/08/10/Shape-of-errors-to-come/
- 크기 계산(`sizes.ts`), 안내 줄 장치(`hints.ts`), 진단 사슬과 링크(`diagnostics.ts`)가 이미 있어 새 구조 없이 얹을 수 있다 [코드].

## 3. Scope

| # | 산출물 | 경로 |
|---|---|---|
| N1 | 크기 초과 오류의 내역·예산·최대 상한 | `limits.ts`, `sizes.ts`, `static.ts`(struct 필드 이름 보존) |
| N2 | 경고에 설정과 바꿀 값 한 줄 | `index.ts`(설정을 적었는지 기록), `unused.ts`, `handlers.ts`(아무도 만들지 않는 클래스) |
| N3 | 다른 위치를 relatedInformation 으로 | `diagnostics.ts`, `handlers.ts`(핸들러 둘), `declarations.ts`(같은 이름 namespace, configure 둘) |
| N4 | 고정 앵커 | `diagnostics.ts` 의 `Section`, `docs/reference/build-diagnostics.md` 의 `<a id>`, `tools/check-docs.mjs` `referenceLinks` |
| N5 | 타입 오류 요약 안내 줄 | `hints.ts` |
| N6 | 작은 것: 패키지 README 의 로고, 인라인 `nw.query` 의 TS2741 잡음 | `packages/*/README.md`, `packages/netweave/index.d.ts` 또는 `hints.ts` |
| N7 | (사용자 결정, §9) 루트 README 에 "실수하면 이렇게 보인다" 절 | `README.md`, `README.ko.md` |
| N8 | 시험과 문서 | `tools/check-transformer.mjs`, `tests/transformer/src/*`, `docs/reference/build-diagnostics.md`, 튜토리얼의 `docs:prints` 블록 |

## 4. Non-goals

| 미룸 | 이유 |
|---|---|
| 자동 고치기(`cargo fix`, fix-it 적용) | 상한·선언 위치·남길 핸들러는 설계 결정이라 rustc 의 `HasPlaceholders`/`MaybeIncorrect` 에 해당한다. rustc 도 이 등급은 기계로 적용하지 않는다 [조사]. 기계로 고칠 수 있는 tsconfig 는 이미 `init` 이 고친다 |
| 타입 층 사슬 자체를 짧게(조사 3.6) | 타입 설계를 건드리는 큰일이다. 에디터 진단(language service plugin)과 함께 따로 정한다 |
| 에디터 안의 transformer 진단 | 같음 |
| 색, 박스 레이아웃, 요약 줄, 오류 개수 한도, JSON·SARIF | 출력 형식은 rbxtsc 가 정한다 |
| 번호 오류 코드(`NW0001`) | N4 의 고정 이름이 같은 일을 하면서 읽힌다 |
| 1인칭 말투(Elm) | 지금 문구는 "the build" 를 주어로 쓴다. TypeScript 오류 사이에 1인칭이 끼면 튄다 |
| Flamework 와 함께 쓰기, watch 속도 | 각각 따로 정한 일이다 |
| 켜서 쓰는 lint 그룹(risk, coverage, pedantic)과 경고 이름 태그 | 0.2 의 중심 기능으로 따로 둔다: `PLAN-M5.md` |

## 5. Design decisions

**D-1. 첫 줄은 그대로 두고, 더하는 것은 사슬의 다음 줄로 간다.** 지금 진단은 `messageText` 사슬의 첫 줄이 문구, 다음 줄이
`see …` 링크다 [코드: `diagnostics.ts` `linked`]. 더하는 줄(내역, 설정, 예산)은 첫 줄과 링크 사이에 둔다. 첫 줄은 시험(`diagnosticsOf`)과
문서 대조(`docs:messages`)가 보는 곳이라, 바꾸면 그 문구를 고칠 이유가 있을 때만 바꾼다. N1 은 예외로 첫 줄 끝의 두 문장
("Something in it has no upper bound: …"와 "Bound what it carries, as in nw.Str<0, 64> and nw.List<T, 0, 8>, or leave unreliable
out")을 계산한 줄로 옮긴다. 내역 표가 무엇에 상한이 없는지를, 마지막 줄이 얼마로 묶으면 되는지를 말하기 때문이다.
`linked()` 가 `notes: string[]` 를 받게 하고, 모든 진단이 같은 함수를 거친다.

**D-2. 최대 상한은 공식으로 풀지 않고, 같은 계산으로 찾는다.** 상한 없는 부분이 하나일 때, 그 부분의 상한 `N` 을 바꾼 schema 로
`layoutOf` → `packetOf` 를 다시 돌려 한도 안에 드는 가장 큰 `N` 을 이분 탐색한다. 길이 앞머리(`storage`), counted 프레임의 varint,
문자열과 배열의 단위가 모두 지금 계산에 들어 있으므로 숫자가 런타임과 어긋날 길이 없다 [코드: `sizes.ts`]. `sizes` 단계가 이 계산을
재생한 게임의 `nw.signature()` 와 맞추고 있다 [M1].

- 상한 없는 부분이 둘 이상이면 예산을 나누지 않는다. 남는 바이트와 그 부분의 이름만 말한다. 나누는 것은 설계 결정이다 [조사 5.2].
- 나머지만으로 한도를 넘으면 상한을 말하지 않고 "everything but text takes 950 bytes, over the 908" 처럼 말한다.
- map 은 길이 상한이 없다. 키의 값 수가 길이를 정한다 [코드: `sizes.ts` `valuesOf`]. "a map has as many entries as its key has
  values" 라고만 말한다.
- 제안은 사용자가 쓴 꼴로 쓴다. 타입으로 쓴 schema(`schema<T>()`)면 `nw.Str<0, 900>`·`nw.List<T, 0, 12>`,
  `t.*` 로 쓴 것이면 `t.string(0, 900)`·`t.array(x, 0, 12)`.

**D-3. 내역은 이름 있는 부분으로, 크게 차지하는 것부터 다섯 줄까지.** `static.ts` 가 struct 를 만들 때 필드 이름을 버린다
[코드: `static.ts:124` `table(args[0]).map(inner)`]. `Schema` 의 struct 에 `names` 를 더해 보존한다. 크기 계산은 이름을 쓰지 않으므로
`sizes` 단계 결과는 바뀌지 않는다. 경로는 `inventory.items[]`·`tags{}` 꼴로 쓴다. 다섯 줄을 넘으면 `and 4 more, 12 bytes` 로 묶는다.
프레임(버전 바이트, 채널 id, 길이)은 `frame` 한 줄이다.

**D-4. 설정 줄은 그 설정에서 나온 진단의 첫 번째에만 붙인다.** rustc 의 `#[warn(...)] on by default` 노트와 같다 [조사].
경고 다섯 개에 같은 줄이 다섯 번 나오면 잡음이다.
- 기본값이면 `"unused" is "warn" by default; "off" turns these off, "error" stops the build on them`.
- 사용자가 적었으면 `"unused" is "error" in the tsconfig plugins entry; "warn" lets the build go on`.
- 이를 위해 `index.ts` 의 설정 읽기가 값을 적었는지도 돌려준다 [코드: `index.ts:322-346` 은 값만 돌려준다].

**D-5. 다른 위치는 문장에도 남기고 relatedInformation 으로도 붙인다.** relatedInformation 을 찍지 않는 출력(로그, 다른 도구)에서도
읽혀야 하므로 문장 속 `at src/server/b.ts:8` 은 둔다. relatedInformation 에는 그 위치의 노드와 짧은 설명("the other handler of
combat.fire")을 둔다. rbxtsc 는 이것을 둘째 코드 프레임으로 찍는다(P0-1).

**D-6. 앵커는 절마다 고정 이름 하나, 제목은 바꾸지 않는다.** `build-diagnostics.md` 의 각 절 제목 바로 위에 `<a id="unreliable-size"></a>`
꼴을 두고 진단은 그 이름을 가리킨다. 이름은 rustc lint 규칙처럼 짧은 명사구다(`unused-channel`, `one-handler`, `wrong-netweave`).
0.1.1 이 이미 제목 앵커(`#an-unreliable-channel-that-can-be-too-large`)로 링크하고 있으므로 제목은 그대로 두어 옛 링크도 산다.
`check-docs referenceLinks` 는 링크가 `<a id>` 중 하나인지, 그 `<a id>` 가 진단 문구가 적힌 절 안에 있는지를 본다.

**D-7. 타입 오류 요약은 사슬이 아는 꼴일 때만 낸다.** `hints.ts` 의 지금 원칙("A diagnostic this has nothing to say of gets
nothing")을 그대로 지킨다. 대상은 채널 선언과 `nw.configure` 의 필수 키 없음과 값 종류 불일치 두 꼴이다(P0-3 결과).
오류 위치가 `nw.<class>(…)`·`nw.configure(…)` 의 인자 안이어야 하고, 키와 클래스 이름은 사슬이 아니라 그 자리의 구문에서 읽는다.
안내 줄은 사용자가 쓴 이름만 쓴다: ``nw.command takes `burst` as a number, and this is a string``. `OnlyKeys`, `CommandSpec` 같은
내부 이름은 쓰지 않는다.

**D-8. 0.1.2 는 문구만 바뀌는 패치다.** 런타임과 타입 API 는 그대로이고, 진단의 첫 줄은 N1 하나만 바뀐다. peer 범위는 `^0.1.0`
그대로 둔다.

## 6. Tasks

### Phase 0 — 측정 (코디네이터, 반나절)

| # | 무엇 | 결과가 정하는 것 |
|---|---|---|
| P0-1 | 임시 transformer 로 relatedInformation 을 단 진단 하나를 만들어 rbxtsc 출력을 본다 | N3 을 할지(D-5) |
| P0-2 | 사슬의 `next` 에 형제 줄 여럿을 넣었을 때 들여쓰기 | N1 표의 줄 맞춤 |
| P0-3 | `tests/types/*_reject.ts` 의 거부 사례를 transformer 빌드로 돌려 사슬 길이와 마지막 줄을 모은다 | N5 의 대상 꼴(D-7) |
| P0-4 | GitHub 이 `<a id="x">` 를 `#x` 로 이동시키는지: 지금 문서에 하나를 넣은 커밋을 push 한 뒤 contents API 로 확인(사용자 push 필요) | N4 의 방식(D-6). 안 되면 제목 앵커 유지 |
| P0-5 | 인라인 `nw.query` 의 TS2741 잡음을 재현하고 원인을 적는다 | N6 의 고칠 자리 |

### Phase 0 결과 (2026-12-04)

- **P0-1:** rbxtsc 는 transformer 진단의 relatedInformation 을 둘째 코드 프레임으로 찍는다(파일:줄:열, 그 줄, 물결, 설명 순).
  N3 을 한다.
- **P0-2:** 사슬 `next` 의 형제는 각자 두 칸 들여 한 줄씩, 손자는 네 칸이다. 줄 안의 공백은 그대로라 내역 표의 열이 맞는다.
  category 3(message)도 오류 수에 들지 않고 같은 꼴로 찍힌다.
- **P0-3:** `tests/types/*_reject.ts` 의 TypeScript 진단 210 개를 모았다. 인라인 객체의 값 타입 오류는 사슬이 아니라 그 속성 자리에
  한 줄(`Type 'string' is not assignable to type 'number'.`)로 나고, "Types of property 'x' are incompatible" 사슬은 spec 을 변수로
  넘길 때만 생긴다. 그래서 D-7 의 대상을 아래 둘로 고친다. 이미 안내 줄이 있는 모르는 키(`keyHint`)와 데코레이터는 빼고 센 수다.
  1. 채널 spec 에 필수 키가 없음(14 건): TS2345, 둘째 줄이 `Property 'rate' is missing in type '{ data: nw.Type<Simplify<…>> … }'
     but required in type 'CommandSpec<…>'`. 안내: ``nw.command needs `rate`: how many times a second one player may send it``.
  2. 아는 키의 값 종류가 틀림(채널 3 건, `nw.configure` 3 건): 속성 자리의 TS2322 한 줄. 안내: ``nw.intent takes `burst` as a
     number, and this is a string``, ``nw.configure takes `rules.parse` as "off", "warn" or "error"``. spec 을 변수로 넘긴 사슬
     꼴도 같은 줄을 낸다.
  - 다루지 않음: 정책과 data 의 타입 불일치(5 줄 사슬, `[policyOf]`), store 의 타입 불일치, `schema<T>` 의 constraint(이미 netweave
    문구), 핸들러 쪽(이미 `handlerHint`).
- **P0-4:** GitHub 의 렌더러(`gh api markdown`)는 `<a id="unreliable-size">` 를 `id="user-content-unreliable-size"` 로 남긴다. 제목
  앵커와 같은 접두라 같은 방식으로 이동한다. 실제 이동은 Phase 1 을 push 한 뒤 브라우저로 한 번 본다.
- **P0-5:** 인라인 `nw.query` 에서 키 하나가 틀리면 TypeScript 가 오류를 속성마다 풀어 쓸 때 `R` 을 제약(`nw.Type<any>`)으로
  두고, `undefined extends PayloadOf<R>` 가 참이 되어 `returns` 에 TS2741 이 난다. `QuerySpec.returns` 의 조건 앞에
  `0 extends 1 & nw.PayloadOf<R> ? R :` 를 두면(any 면 검사하지 않음) 잡음이 사라지고, 다른 것이 맞는 spec 의 진짜 optional 은
  그대로 거부된다(임시로 고쳐서 확인, 되돌림). 진짜 optional 과 틀린 키가 함께 있으면 optional 거부는 키를 고친 다음 빌드에 난다.

### Phase 1 — 진단 장치와 작은 셋 (워커 A, Fable 5.2 high)

- `diagnostics.ts`: `linked()` 에 `notes` 와 `related` 를 더한다(D-1, D-5). `Section` 을 고정 이름으로 바꾼다(D-6).
- N2: 설정 줄(D-4). N3: 핸들러 둘, 같은 이름 namespace, configure 둘.
- §9-1: 진단 링크를 `blob/v<transformer 버전>/…` 로 고정한다(`diagnostics.ts` `PAGE`, 머리 주석, `docs/development.md` 의 배포 절차에
  태그 push 추가). 태그는 사용자가 배포 때 push 한다.
- N4: `build-diagnostics.md` 의 `<a id>`, `check-docs referenceLinks` 수정.
- N6: `QuerySpec.returns` 의 any 가드(P0-5). `misspelt` fixture 의 `// expect: TS2741` 와 그 위 주석을 지우고, 진짜 optional 이
  여전히 거부되는 type 시험을 둔다.
- N6: 패키지 README 두 개에 로고(절대 주소 `raw.githubusercontent.com/…/docs/assets/logo.svg`). `check-docs` 가 그 경로의 파일이
  저장소에 있는지 보게 한다.
- 이 단계가 main 에 들어간 뒤에 Phase 2 를 시작한다(같은 파일을 고치므로).

### Phase 2 — 크기와 타입 (워커 B·C, 병렬)

- **워커 B (Fable 5.2 high): N1.** `static.ts` 이름 보존(D-3), `limits.ts` 의 내역·예산·이분 탐색(D-2), 사용자가 쓴 꼴의 제안.
- **워커 C (Fable 5.2 high): N5.** P0-3 결과의 꼴만, `hints.ts` 에.
- 둘 다 `build-diagnostics.md` 의 자기 절과, 그 출력을 보이는 튜토리얼 `docs:prints` 블록(8단계, 실수 모음)을 고친다.

### Phase 3 — 마무리와 배포 (코디네이터 또는 워커 A)

- N7: 루트 README 에 실제 빌드 출력을 `docs:prints` 로 보이는 짧은 절.
- 0.1.2 로 올리기: 두 `package.json`, 예제의 `^0.1.2`, README 버전 줄, PLAN-M0 D-13 배포 기록. 배포는 사용자.

## 7. Acceptance criteria

- N1:
  - 상한 없는 부분이 하나인 fixture 에서, 진단이 말한 `N` 으로 바꾼 채널은 이 오류가 나지 않고 `N + 1` 이면 난다(transformer 시험).
  - 같은 모양의 두 채널(`t.string(0, N)` 과 `t.string(0, N + 1)`, 같은 채널 id 자리)을 Luau 로 직접 선언하고 lune 에서 가장
    긴 값으로 보내면, `N` 은 보내지고 `N + 1` 은 send 단계에서 거부된다. 빌드의 숫자가 런타임의 경계와 같다는 증거다.
  - 상한 없는 부분이 둘, 나머지만으로 넘침, map, `t.*` 꼴, 타입 꼴, 중첩 경로의 fixture 가 각자 기대한 줄을 낸다.
  - `sizes` 단계가 그대로 통과한다(이름 보존이 크기를 바꾸지 않음).
- N2: 경고가 여럿인 fixture 에서 설정 줄이 처음 하나에만 있다. 기본값, `"warn"` 을 적음, `"error"` 의 세 경우.
- N3: rbxtsc 출력에 둘째 코드 프레임이 있다(출력 대조).
- N4: 모든 진단 링크가 `<a id>` 중 하나다. 옛 제목 앵커도 문서에 남아 있다. 앵커를 지운 사본, 다른 절의 앵커로 링크한 사본에서
  `check-docs` 가 실패한다.
- N5: P0-3 에서 고른 꼴마다 fixture 하나가 기대한 줄을 내고, 고르지 않은 꼴은 줄을 내지 않는다.
- 각 기능을 끈 사본에서 해당 검사가 실패한다(음성 대조).
- `pwsh scripts/check.ps1` 전체 통과.

## 8. Risks

| 위험 | 대응 |
|---|---|
| 제안한 상한이 틀려 사용자가 그대로 쓰고 실행 중에 걸린다 | D-2(같은 계산) 와 lune 경계 시험. 경계 시험이 통과하지 않으면 상한 숫자는 내지 않는다 |
| N5 가 사슬의 요점을 잘못 골라 TypeScript 와 다른 말을 한다 | D-7(아는 꼴만). 모르는 꼴은 지금처럼 아무것도 안 붙인다 |
| rbxtsc 가 relatedInformation 을 찍지 않는다 | P0-1 에서 확인, 안 되면 N3 을 뺀다 |
| GitHub 이 `<a id>` 앵커로 이동하지 않는다 | P0-4 에서 확인, 안 되면 제목 앵커를 유지하고 제목을 바꾸지 않는 규칙만 둔다 |
| 메시지가 길어져 오히려 읽기 어렵다 | 내역 다섯 줄 상한, 설정 줄은 첫 번째에만(D-3, D-4) |

## 9. 사용자 결정

2026-12-04: 넷 다 추천대로 한다(형식 승인과 함께, 바꾸려면 Phase 3 전에).

1. **문서 링크를 설치한 버전의 문서로 고정할지.** 0.1.2 부터 배포마다 `v0.1.2` 태그를 push 하면 transformer 가
   `blob/v<자기 버전>/…` 을 가리킬 수 있다. 사용자가 쓰는 버전의 설명이 보이는 대신, 태그 push 를 잊으면 그 버전의 링크가 404 다.
   추천: 태그를 쓴다(배포 절차에 태그 push 를 더함).
2. **N7(README 의 "실수하면 이렇게 보인다" 절)을 넣을지.** Elm 이 오류 메시지를 첫 화면의 강점으로 내세운 방식이다.
   추천: 넣는다(Phase 3, 실제 빌드 출력을 검사가 대조).
3. **설정 줄을 첫 경고에만 붙일지(D-4), 모든 경고에 붙일지.** 추천: 첫 경고에만.
4. **상한 없는 부분이 둘 이상일 때 예산만 말할지(D-2).** 추천: 예산만.
