# PLAN-M6 — 원본 1.0.0-beta.1 반입

**Status:** 진행. Phase 0·1 끝(Phase 1 은 워커 F, 96단계 녹색). 2026-12-05 Studio 세 place 통과(`studio` 6·9·9, `studio-macro`
9·18·18, `studio-handlers` 13·18·18, 2명). 원본 #5 의 "잃은 Instance 는 제 패킷만" 이 Roblox 에서 맞다(R2: 뒤 패킷 도착). 0.2.0 은
Phase 1 로 내고 Phase 2(공개 면)는 0.2.x 로 미룬다: 남은 것은 덧붙이는 문법과, 런타임이 이미 거부하는 것을 빌드에서 앞당기는 것이다.
**Depends on:** 원본 `v1.0.0-beta.1`(`d478226`, 2026-12-04 태그, `develop`). 원본의 계획과 기록은 그쪽 `docs/milestone/PLAN-M6.md`,
보안 보고는 `docs/SECURITY-REPORT-M6.md`(54건).
**Blocks:** PLAN-M5(lint 그룹)의 숫자 일부(§4).

근거 표기: **[원본]** = 원본 `PLAN-M6.md` 의 결정(D-n)과 작업 목록, **[측정]** = 2026-12-04 Phase 0, 표기가 없으면 설계 판단.

## 1. Goal

`packages/netweave` 의 사본을 원본 `d9f6185` 에서 `v1.0.0-beta.1` 로 옮기고, 원본이 바꾼 공개 면과 규칙을 TypeScript 쪽
(`index.d.ts`, transformer, 문서, 검사)에 같은 뜻으로 옮긴다. 다 되면 두 패키지를 함께 낸다.

## 2. Why now

원본 M6 은 열린 이슈 #2~#15 와 보안 감사 54건을 고쳤다. 0.1.x 사용자는 그 수정을 못 받는다. 특히 감사의 심각·중대 항목(읽기
경로의 observer yield, 두 번째 사본, subject 종류)은 런타임 사본만 바꿔도 대부분 들어오지만, 타입과 빌드 진단이 옛 규칙을 말하면
사용자가 거짓 안내를 받는다.

## 3. Scope

원본 쪽 변경 가운데 이쪽에 닿는 것 **[원본]**:

| 원본 | 내용 | 이쪽에서 |
|---|---|---|
| #3 #4 D-9 | `t.map(k, v, min, max)`, `t.set(e, min, max)`. 키의 값 개수가 항목 수 상한이 된다. 16,383 바이트 상한이 없어진다 | `index.d.ts`(손으로 쓰는 `t.*` 와 `schema<T>` 의 맵·집합 범위), `schema.ts`, `static.ts`, `sizes.ts`, N1 의 크기 문구 |
| `632a1e2` | `t.array(X, 0)` 은 아무것도 아니다. 비어 있을 수밖에 없는 컨테이너는 선언 때 거부(정확한 개수의 맵 포함). `carriesNothing` 이 `ceiling`·`mostInstances` 로 바뀜 | `sizes.ts` 의 규칙과 0.1.3 의 `costless-element`, `map-key` |
| #8, `3d20d15` | `nw.all` 은 `nw.Configured<T>`, 여덟 개까지 요청 타입을 합친다(`Policy.Composed`) | `index.d.ts` |
| `daf9acb` | `nw.config` 는 `{ snapshot, describe }`, `nw.internal` 은 `unknown`, 255 바이트 넘는 namespace 이름과 1,025번째 namespace 거부 | `index.d.ts`, `tools/exports.mjs`, 문서 |
| D-17 | 테이블·버퍼·optional·벡터 등으로 디코딩되는 subject 는 선언 때 거부 | `index.d.ts`, 가능하면 빌드 오류 |
| D-19 | 한쪽에 사본이 둘이면 require 때 거부 | 문서(roblox-ts 에서 사본이 둘 되는 경우) |
| `3d20d15` | `nw.state`·`nw.event`·`nw.replicate` 은 `nw.audience` 가 만들지 않은 audience 거부, 자기 필드가 거부하는 `t.optional` 기본값 거부 | `index.d.ts` 또는 문서 |
| #12, `397f200` | replicated 클라이언트 리스너의 값은 optional, 파괴된 subject 의 리스너는 nil 을 받는다 | `index.d.ts`(이미 맞는지 확인) |
| #6 D-4 | 핸들러 없는 query 는 서버에서 `queue` 로 보고 | `hints.ts` 의 표, 문서, 시험 기대값 |
| #2 #7 D-6 | 한도와 집계는 packet 기준(문서만) | 문서 |
| #10 #15 | hello, Edit 모드 | 이쪽 패치 0001·0002 를 지운다 |

## 4. Non-goals

- 원본 `PLAN-M5`(lint 그룹)의 구현. 다만 16,383 상한이 없어져 `long-value` lint 는 근거가 사라지므로 PLAN-M5 의 해당 행을 고친다.
- 원본의 Studio 절반(원본이 rc.1 에서 한다). 이쪽 Studio 확인(`tests/studio*`)은 사용자가 배포 전에 한 번 한다.

## 5. Design decisions

- **D-1 반입 커밋은 태그 `d478226`.** `develop` 의 그 뒤 커밋(`b0be45b`)은 문서만 바꾼다.
- **D-2 원본 규칙의 사본은 계속 `sizes.ts` 한 곳.** 0.1.3 에서 정한 대로, 빌드가 거부하는 것과 런타임이 거부하는 것은 lune 단계
  (`costless-play`, `limits-play`)가 대조한다. 원본 규칙이 바뀌면 그 단계가 먼저 실패한다 **[측정]**.
- **D-3 원본이 의도해서 바꾼 행동은 기대값을 고친다.** 이쪽 시험이 옛 행동을 기대해서 실패하면, 원본 기록(커밋, D-n)으로 의도한
  변경인지 확인하고 기대값을 고친다. 의도가 불분명하면 원본 이슈로 올린다(영어, `gh issue create -R Hawakiki/netweave`).

## 6. Tasks

### Phase 0 — 측정 (코디네이터, 끝)

임시 워크트리에서 `tools/vendor.mjs --commit d478226`. 패치 0001 이 맞지 않아 멈췄고, 0001·0002 를 지우니(원본이 #10·#15 를
고침) 반입됐다: 56 파일, +24,137 −1,202. 그 상태의 `scripts/check.ps1`: 96단계 중 11 실패 **[측정]**.

| 실패 단계 | 이유 (앞부분) |
|---|---|
| `editmode_runtime` | Edit 모드 시험(원본 #15 와 이쪽 패치 0002 의 차이) |
| `consumer-play`, `consumer-macro-play`(뒤따라 `-signature` 둘, `transformer-sizes`) | 거부 집계 기대값: `combat.nobody` 가 `queue` 로 보고됨(D-4) 등 |
| `transformer-limits-play`, `transformer-costless-play` | 16,383 상한 제거, 컨테이너 규칙 변경 |
| `names` | `nw.config` 모양이 바뀌어 `EXCLUDED` 의 다섯 이름이 사라짐 |
| `docs-reference` | `configuration.md` 의 rule 설명이 런타임과 다름(`handler`, `queue`, `query`, `rateUnbounded`) |
| `docs-tutorial` | 위가 문서 빌드 출력에 번진 것 |

`types` 는 통과했다. 새 공개 면(`t.map` 범위, `nw.Configured` 등)이 `index.d.ts` 에 없어도 기존 시험은 깨지지 않는다는 뜻이라,
Phase 2 는 실패 단계가 아니라 §3 의 표를 따라 한다.

### Phase 1 — 반입과 녹색 (워커 F, Fable 5.2 high)

반입하고 패치 0001·0002 를 지우고, 위 11 단계를 D-3 대로 녹색으로 만든다. `sizes.ts` 를 원본 `Ir.luau` 에 다시 맞춘다(맵 범위와
키 개수, 16,383, `t.array(X, 0)`, 비어 있을 수밖에 없는 컨테이너). 0.1.3 의 두 오류가 원본의 새 규칙에서도 맞는지 lune 으로 본다.
README 의 고정 커밋 줄, `docs/reference/limitations.md` 의 #2~#15 행.

Phase 1 결과(워커 F 보고 `reports/m6-phase1-resume.md`): 11 단계 모두 원본의 의도한 변경이었고 원본 결함은 없었다.
`sizes.ts` 에 맵·집합 개수 범위와 `keySpace`, 빈 컨테이너, 16,383 제거를 옮겼고, 런타임과의 대조는 거부 33·허용 16·맵 개수 3건이
일치. 지시 밖으로 더한 것: 빌드 오류 `map-count`(키의 값 개수보다 큰 최소 개수), 크기 오류의 `t.map(k, v, 0, N)` 안내 줄,
정확한 개수 맵의 costless 문구. Phase 3 로 넘기는 것: README 의 버전 줄과 `map-count` 링크는 0.2.0 에서 맞는다, PLAN-M5 의
16,383, `check.ps1` 이 런타임 시험을 마지막 줄 `OK` 로 판정하는 원본 규칙(`851148b`).

### Phase 2 — 공개 면 (워커 F 이어서, 또는 G)

§3 표의 `index.d.ts`·`schema.ts`·문서 행. `schema<T>` 에서 맵·집합의 항목 수 범위를 쓰는 방법(`nw.List` 처럼 타입 인자)을 정하고
워커 보고로 사용자에게 보인다.

### Phase 3 — 배포 (코디네이터)

버전(D-1 결정), PLAN-M5 의 `long-value` 행, Studio 확인 요청, 배포 기록.

## 7. Acceptance criteria

1. `node tools/vendor.mjs --verify` 가 `d478226` 과 남은 패치로 통과한다.
2. `scripts/check.ps1` 전부 녹색.
3. §3 표의 각 행이 `index.d.ts`, transformer, 문서 가운데 맞는 곳에 있거나, 하지 않은 이유가 이 문서에 있다.
4. 빌드가 거부하는 스키마와 런타임이 거부하는 스키마가 lune 에서 같다(`costless-play`, `limits-play`).

## 8. Risks

- 원본이 rc.1 전에 또 바뀔 수 있다. 반입은 `vendor.mjs` 한 번이고 대조 단계가 차이를 잡으므로 다시 하는 비용은 작다.
- `t.map` 범위가 서명(protocol hash)을 바꾼다 **[원본 D-9]**. 0.1.x 로 만든 클라이언트와 새 서버는 hello 에서 서로 거부한다.
  배포 기록과 README 에 적는다.

## 9. 사용자 결정

- **D-1 버전 이름 — 0.2.0 으로 정함(2026-12-04).** (a) `0.2.0` — 이쪽 번호를 따로 이어 간다. peer 규칙(`^0.<minor>.0`)이 그대로이고, `npm i` 가 기본으로
  새 버전을 받는다. (b) `1.0.0-beta.1` — 원본과 같은 번호. npm 에서 prerelease 는 `--tag beta` 로 내야 `latest` 가 되지 않고,
  그러면 기본 설치가 0.1.3 에 머물러 보안 수정을 못 받는다. 1.x 의 peer 규칙도 새로 정해야 한다. 추천은 (a).
