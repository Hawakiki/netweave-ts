# PLAN-M5 — 켜서 쓰는 lint 그룹 (0.3)

**Status:** 초안. 출력 꼴(§5)은 2026-12-04 사용자 승인. 0.2 는 원본 1.0.0-beta.1 반입(PLAN-M6)이 되어 이 계획은 0.3 으로 밀렸다.
2026-12-05 PLAN-M6 로 근거가 바뀐 것: `long-value` 는 원본이 16,383 상한을 없애(원본 D-9) 뺀다. `hidden-instance` 는 원본 #5(D-8)
뒤로 같은 배치의 뒤 패킷을 잃지 않는다(Studio 확인 R2). `loose-limit` 의 비교 대상은 원본 #7(D-6)이 packet 으로 정했다.
**Depends on:** M4(진단 사슬의 `notes`, 고정 앵커, 설정 줄 규칙 D-4).
**Blocks:** 없음.

근거 표기: **[조사]** = 2026-12-03 컴파일러 진단 조사(PLAN-M4 §2), **[코드]** = 이 저장소의 소스, **[이슈]** = 원본 netweave 의 열린
이슈(`docs/reference/limitations.md` 의 표). 숫자 예는 `sizes.ts` 로 계산한 것이다(2026-12-04).

---

## 1. Goal

기본 빌드는 그대로 두고, 원하는 사람이 켜는 검사 묶음을 더한다. 묶음은 이유별로 나눈다. Rust 의 Clippy 가 lint 를 correctness,
suspicious, pedantic 같은 그룹으로 나누고 그룹마다 기본값을 따로 두는 방식이다 [조사]. GCC 의 `-Wall` < `-Wextra` < `-pedantic` 처럼
한 줄로 세우면, 위험만 CI 에서 잡고 꼬투리는 보지 않으려는 사람이 고를 수 없다.

| 그룹 | 뜻 | 진단 종류 | 기본 |
|---|---|---|---|
| (지금) | 실행하면 확실히 깨진다 | error. 안 쓰는 채널은 warning(`"unused"`) | 켜짐 |
| `risk` | 알려진 한계 때문에 실행 중에 일어날 수 있다 | warning | 꺼짐 |
| `coverage` | 빌드가 검사하지 못한 곳과 그 이유 | message(오류 수에 안 셈) | 꺼짐 |
| `pedantic` | 작동은 하지만 고칠 만한 것 | warning | 꺼짐 |

## 2. 처음 넣을 lint

| 이름 | 그룹 | 잡는 것 | 근거 |
|---|---|---|---|
| ~~`long-value`~~ | risk | ~~길이 앞머리가 있는 값이 16383 바이트를 넘을 수 있는 채널.~~ 원본 D-9 로 상한이 없어져 뺀다 | [이슈] netweave#4 (닫힘) |
| `hidden-instance` | risk | 서버→클라이언트 채널이 Instance 를 싣는다. 클라이언트가 못 보는 것이면 그 패킷을 잃는다(#5 뒤로는 그 패킷만) | [이슈] netweave#5 (닫힘) |
| `bandwidth` | risk | 클라이언트가 보내는 채널에서 플레이어 한 명이 1초에 보낼 수 있는 최대 바이트(rate × 한 번의 최대 크기)가 기준을 넘는다 | 크기 계산 [코드: `sizes.ts`] |
| `near-limit` | risk | unreliable 채널의 최대 크기가 한도의 80% 를 넘는다. 필드 하나만 늘어도 M1 의 크기 오류가 된다 | 크기 계산 |
| `allow-all` | risk | `authorize: nw.allow()` 를 클라이언트가 보내는 채널에 쓴다 | 0.2 후보(PLAN-M1 미룬 일) |
| `trusted-cast` | risk | `as nw.Trusted<T>` 로 검증을 건너뛴다 | 0.2 후보 |
| `early-protocol` | risk | 클라이언트 코드가 첫 패킷 전에 `nw.protocol()`·`nw.signature()` 를 부를 수 있다 | [이슈] netweave#10 |
| `size` | coverage | 크기를 재지 못한 채널과 이유(함수가 만든 schema, 읽을 수 없는 `unreliable`) | `limitations.md` "What the build cannot follow" |
| `use` | coverage | 안 쓰는 채널 검사가 따라가지 못해 "쓰임"으로 친 채널과 그 자리(넘겨짐, 저장됨, 계산된 키) | [코드: `unused.ts` 머리 주석] |
| `default-written` | pedantic | 기본값을 적은 설정(`unreliable: false` 등) | |
| `loose-limit` | pedantic | 스키마가 넘을 수 없는 `maxBytes` | |
| `deep-schema` | pedantic | 8단 중첩 한도에 가까운 schema(7단) | `limitations.md` "A schema nests eight levels deep" |

## 3. Non-goals

| 미룸 | 이유 |
|---|---|
| 지금 있는 오류를 끄거나 낮추기 | 실행 중에 깨지는 것들이다. GCC 도 오류는 조절하지 않는다 |
| 줄 단위로 끄는 주석(`// netweave-ignore`) | 그룹과 이름 단위 설정으로 시작하고, 요구가 생기면 더한다 |
| 에디터에 lint 보이기 | language service plugin 과 같이 정한다 |

## 4. 설정

plugins 항목의 키 하나다. 그룹 이름과 lint 이름을 같은 자리에 쓰고, 뒤에 적은 것이 이긴다(Swift 의 `-Wwarning <group>` 규칙 [조사]).

```json
"plugins": [{
	"transform": "rbxts-transformer-netweave",
	"lints": { "risk": "warn", "coverage": "on", "long-value": "error", "bandwidth": { "level": "warn", "bytesPerSecond": 32768 } }
}]
```

- 값: 그룹과 lint 는 `"off" | "warn" | "error"`, coverage 는 `"off" | "on"`. 기준이 있는 lint 는 `{ "level", <기준> }` 꼴.
- 지금의 `"unused"` 는 그대로 받는다(같은 뜻의 lint `unused`).

## 5. 출력 꼴

**F-1. 첫 줄 끝에 `[그룹: 이름]` 태그.** GCC 의 `[-Wmisleading-indentation]`, Swift 의 `[#DeprecatedDeclaration]` 과 같은 자리다 [조사].
태그가 곧 설정에 쓸 이름이라, 끄려는 사람이 문서를 찾지 않아도 된다. 지금 있는 안 쓰는 채널 경고도 `[unused]` 를 단다.

**F-2. 계산한 값은 첫 줄 아래 사슬 줄로.** PLAN-M4 D-1 과 같다. 무엇이 얼마인지, 얼마로 고치면 되는지를 숫자로 말한다.

**F-3. 켠 설정과 끄는 법은 그 lint 의 첫 진단에만.** PLAN-M4 D-4 와 같다.

**F-4. 링크는 새 문서 `docs/reference/lints.md` 의 lint 이름 앵커.** 이름이 앵커라 바뀌지 않는다.

예. 숫자는 `sizes.ts` 로 계산했다.

`long-value` (risk, 뺀 lint 이고 출력 꼴의 예로만 남긴다). 채널 `chat.say` 는 `{ text: string }`:

```text
src/shared/chat.ts:6:2 - warning TS netweave: a value of chat.say can be 65537 bytes, and netweave raises when it sends a value over 16383 [risk: long-value]
  text      string, no upper bound   up to 65537
  text fits up to nw.Str<0, 16381>, or send a longer text in parts
  "risk" is "warn" in the tsconfig plugins entry; "long-value": "off" turns this one off
  see https://github.com/Hawakiki/netweave-ts/blob/main/docs/reference/lints.md#long-value
```

`bandwidth` (risk). `trade.offer` 는 `{ items: nw.List<Item, 0, 64> }`, `Item` 은 `{ id: nw.u32; count: nw.u16; note: nw.Str<0, 32> }`,
`rate: 10`:

```text
src/shared/trade.ts:11:2 - warning TS netweave: one player can send trade.offer 10 times a second, each up to 2501 bytes: 25010 bytes a second, over the 16384 of this lint [risk: bandwidth]
  items     nw.List<Item, 0, 64>     up to 2497
  frame                              4
  a burst of 20 sends 50020 bytes at once
  see https://github.com/Hawakiki/netweave-ts/blob/main/docs/reference/lints.md#bandwidth
```

`hidden-instance` (risk):

```text
src/shared/loot.ts:8:2 - warning TS netweave: loot.dropped sends an Instance to clients; one a client cannot see, such as a Part in ServerStorage, is lost with every packet after it in the same batch [risk: hidden-instance]
  see https://github.com/Hawakiki/netweave-ts/blob/main/docs/reference/lints.md#hidden-instance
```

`size` (coverage). 오류가 아니라 안내라 `message` 로 찍히고 오류 수에 들지 않는다:

```text
src/shared/trade.ts:20:2 - message TS netweave: the size of trade.receipt is not checked: its data is made by makeReceipt() in src/shared/schemas.ts, which the build does not run [coverage: size]
  see https://github.com/Hawakiki/netweave-ts/blob/main/docs/reference/lints.md#size
```

`default-written` (pedantic):

```text
src/shared/net.ts:14:61 - warning TS netweave: unreliable: false is what a channel is without it; leave it out [pedantic: default-written]
  see https://github.com/Hawakiki/netweave-ts/blob/main/docs/reference/lints.md#default-written
```

## 6. 열린 것

- `bandwidth` 의 기본 기준(위 예의 16384 바이트/초)과, reliable 채널의 한 번 크기를 무엇으로 셀지(배치 머리를 넣을지).
- ~~`loose-limit` 의 `maxBytes` 가 무엇과 비교되는지.~~ 원본 #7(D-6): packet 전체와 비교한다.
- coverage 의 `use` 가 큰 게임에서 너무 많이 나올 때 묶는 법.
