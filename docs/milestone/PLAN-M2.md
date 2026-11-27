# PLAN-M2 — 핸들러 결합 데코레이터

**Status:** 계획 확정. Phase 0(사전 확인)이 끝났고 API 는 2026-11-27 에 사용자가 정했다(§9). 구현(Phase 1~5)은 시작하지 않았다.
**Depends on:** M1(transformer, `@rbxts/netweave/macros` 와 stub, N3). M1-S1 은 Studio 확인 대기 [M1 §10].
**Blocks:** 없음. M3(직렬화 코드 생성)는 다른 갈래에서 따로 진행하고 나중에 합친다(D-9).

근거 표기: **[Phase 0]** = §6 Phase 0 의 실측(임시 프로젝트 `scratchpad/m2/p0`, roblox-ts 3.0.0), **[코드]** = 원본 사본이나
roblox-ts 의 소스를 읽은 것(실행하지 않음), **[M0]** **[M1]** = `PLAN-M0.md`, `PLAN-M1.md`. 표기가 없으면 설계 판단이다.

---

## 1. Goal

roblox-ts 게임이 받는 쪽 코드를 클래스의 메서드로 쓰고, 그 메서드가 어느 채널의 핸들러인지를 메서드 위에 적는다:

```ts
import nw from "@rbxts/netweave";
import { handle, listen } from "@rbxts/netweave/macros";
import { combat, Shot } from "shared/net";

export class Combat {
	constructor(private readonly inventory: Inventory) {}

	@listen(combat.server.fire)
	private fire(ctx: nw.Ctx, shot: nw.Trusted<Shot>) {
		this.inventory.spend(ctx.player, shot.slot);
	}

	@handle(combat.server.stock)
	private stock(ctx: nw.Ctx, slot: nw.Trusted<number>): Stock {
		return this.inventory.read(ctx.player, slot);
	}
}
```

1. 빌드가 데코레이터를 그것이 뜻하는 `listen`·`handle` 호출로 바꾼다. 결과는 손으로 쓴 클래스와 **같은 Luau** 다(D-1).
2. 메서드의 타입이 채널과 맞지 않으면(다른 payload, signal 에 `Trusted`, async, 보내는 뷰) 편집기에서 타입 오류다(D-6).
3. 타입으로 막지 못하는 것(같은 채널에 핸들러 둘, 붙지 않는 생성자, 아무도 만들지 않는 클래스)을 빌드가 말한다(D-8).
4. M1 의 안 쓰는 채널 검사(N3)가 데코레이터를 직접 쓴 `listen` 과 똑같이 센다(D-8).

데코레이터가 하는 일은 결합뿐이다. 인증·한도·스키마는 지금처럼 채널 선언에 있고, 클래스를 누가 언제 만드는지는 게임이 정한다.

## 2. Why now

- **받는 코드의 자리가 생긴다.** M0·M1 까지의 핸들러는 스크립트 최상위의 `x.server.y.listen((ctx, v) => …)` 다. 상태와 의존성을 가진
  핸들러 묶음은 클래스가 자연스럽고, roblox-ts 사용자는 이 모양에 익숙하다.
- **런타임이 실행해야 말하던 것을 빌드가 말한다** [M1 §1-4 와 같은 방향]. 원본은 채널에 핸들러를 두 번 붙이면 두 번째가 실행될 때
  raise 한다 [코드: `api/View.luau` `attach`]. 프로그램 전체를 보는 빌드는 두 곳을 다 가리킬 수 있다.
- **M1 이 이미 길을 깔았다.** macros 모듈과 stub, 원래 진단 보고(D-7), 프로그램 전체 읽기(`program.ts`), N3 이 그대로 쓰인다.

## 3. Scope

| # | 산출물 | 경로 |
|---|---|---|
| H1 | 데코레이터 선언과 타입 검사 | `packages/netweave/macros.d.ts` (stub `macros.luau` 는 그대로: 이름을 가리지 않는다) |
| H2 | 변환과 빌드 진단 | `packages/netweave-transformer/src/handlers.ts`(새 파일), `macros.ts`·`unused.ts`·`index.ts` 는 작은 연결(D-9) |
| H3 | 타입 시험: 허용, 거부 | `tests/types/handlers_ok.ts`, `tests/types/handlers_reject.ts` |
| H4 | transformer 시험: 생성 코드, 거부, N3 | `tests/transformer/src/{bound,unbound,heard}/`, `tools/check-transformer.mjs` 의 단계 |
| H5 | 재생하는 게임 | `tests/transformer/src/handlers/`(compile → place → play, transformer 없는 빌드) |
| H6 | (Phase 4) Studio 확인 M2-S1 의 place | `tests/studio-handlers/` |
| H7 | 검사 묶음 단계 | `scripts/check.ps1` |

## 4. Non-goals

| 미룸 | 어디로 |
|---|---|
| 클래스를 대신 만들어 주기, 의존성 주입, 수명 주기(`onStart` 등) | 하지 않음. 게임이 `new` 한다(D-4). flamework 가 하는 일이다 |
| 보내는 쪽 데코레이터(`@send`, `@publish`) | 하지 않음. 보내는 것은 호출이고, 결합할 것이 없다 |
| 인증·한도를 메서드 위에(`@authorize`, `@rate`) | 하지 않음. 원본의 뜻은 "그 결정은 선언 한 곳에"다 [코드: `View.luau` 의 오류 문구] |
| 핸들러 떼기, 인스턴스 여럿 | 런타임에 없다(D-4). 원본 이슈가 될 일이지 이 포트의 일이 아니다 |
| 핸들러 모듈을 스크립트에 자동으로 import | 하지 않음(§9). 선언과 달리 게임 코드를 대신 실행하는 일이다 |
| 채널에서 핸들러 타입을 꺼내는 도우미 타입(`nw.Heard<…>`) | 뒤로(§9). payload 에 이름이 없는 선언에서 필요해지면 더한다. `index.d.ts` 에 이름이 는다 |
| 표준(TC39) 데코레이터 | roblox-ts 3.0.0 에서 쓸 수 없다 [Phase 0] |
| flamework 등 다른 transformer·데코레이터와 함께 쓰기 | 기록만 [M1 §4 와 같다] |
| 런타임 변경, 새 Luau 파일 | 하지 않음(D-1) |
| 직렬화 코드 생성 | M3 |

## 5. Design decisions

**D-1. 출력은 손으로 쓸 수 있는 공개 API 호출뿐이다** [M1 D-2 를 잇는다]. `@listen(v)` 는 `v.listen((ctx, shot) => this.fire(ctx, shot))`
한 문장이 되고, 숨은 런타임 함수·등록부·메타데이터가 없다. 그래서 "데코레이터로 쓴 클래스 = 손으로 쓴 클래스"를 Luau 비교로 검사할 수
있고 [Phase 0: 같음], 생성 코드를 읽을 수 있고, 패키지에 Luau 가 늘지 않는다.
런타임 데코레이터(변환 없이 Luau 함수로 구현)를 택하지 않은 이유: roblox-ts 는 데코레이터를 **클래스가 정의될 때** `deco(Class, "fire", { value = Class.fire })`
로 부른다 [Phase 0]. 그 시점에는 인스턴스가 없어서, 인스턴스 메서드를 붙이려면 생성자를 감싸거나 등록부를 두는 숨은 런타임이 필요하다.
빌드도 그 결합을 볼 수 없다(N3, H2).

**D-2. `@rbxts/netweave/macros` 에 두고, 이름은 원본의 메서드 이름이다.** `@listen(view)` 는 `view.listen(…)`, `@handle(view)` 는
`view.handle(…)` 이 된다. 이름이 곧 출력이고 [M0 D-5: 이름은 원본과 같다], 원본 문서의 `listen`·`handle` 설명이 그대로 맞는다.
macros 모듈에 두면 M1 D-3 이 따라온다: transformer 없이 빌드한 게임은 그 import 줄에서 stub 의 오류로 멈춘다(stub 은 `__index` 라
이름을 더할 필요가 없다 [코드: `macros.luau`]). `nw.listen` 처럼 `nw` 에 두지 않는 이유: `nw` 의 이름은 런타임 export 와 양방향으로
대조되고(`tools/exports.mjs`), 런타임에 그런 함수는 없다.

**D-3. 붙는 자리는 이름 있는 클래스 선언의, 본문이 있는 메서드다.** `static` 과 인스턴스 메서드 모두, `private`·`protected` 도 된다
[Phase 0]. 프로퍼티(화살표 함수 필드 포함), 접근자, 클래스, 매개변수, 클래스 식, 추상·오버로드 서명, 계산된 이름에는 붙지 않는다.
앞의 넷은 타입 오류가 먼저 난다 [Phase 0: TS1240, TS1238].

**D-4. 결합 시점은 문법이 정하고, 수명은 런타임이 정한다.**

- 런타임의 사실: 채널에는 핸들러가 **하나**이고, 붙이면 끝이며, 떼는 API 가 없다. 두 번째는
  `combat.fire already has a handler …` 로 raise 한다. 붙는 순간 그 채널에서 기다리던 패킷이 **그 자리에서** 전달된다
  [코드: `View.luau` `attach`, `Driver.luau` `dispatch` → `inbound.drain`. Phase 0 재생으로 확인].
- `static` 메서드: 클래스의 마지막 멤버로 `static { … }` 을 더한다. 모듈이 로드될 때 붙는다(최상위 `listen` 과 같은 시점).
- 인스턴스 메서드: 생성자 **본문 끝**에 더한다. 필드 초기화와 생성자 본문이 끝난 뒤라, 기다리던 패킷이 `new` 안에서 전달되어도
  `this` 는 다 만들어져 있다 [Phase 0 재생]. 생성자가 없으면 만든다(파생 클래스는
  `constructor(...args: ConstructorParameters<typeof Base>) { super(...args); … }` [Phase 0: 컴파일됨]).
- 그래서 인스턴스 핸들러가 있는 클래스의 인스턴스는 프로그램에 **하나**다. 둘째 `new` 는 위의 런타임 오류다(빌드는 `new` 가 몇 번
  실행될지 알 수 없다). 해제는 없다.
- 클래스 **밖**(클래스 선언 뒤의 문장)에 두지 않는 이유: `private static` 메서드를 밖에서 부르면 roblox-ts 의 재검사가 TS2341 을 내고,
  그 위치는 다시 찍힌 텍스트의 줄이다 [Phase 0]. 생성 코드는 원래 프로그램에 없던 타입 오류를 낼 수 없는 자리에만 둔다.

**D-5. 서버·클라이언트는 인자로 준 뷰가 정한다.** `@listen(combat.server.fire)` 는 서버가 받는 것, `@listen(combat.client.boom)` 은
클라이언트가 받는 것이다. 데코레이터는 하나이고, `@server`·`@client` 같은 이름을 따로 두지 않는다: 뷰가 이미 방향을 타입으로 갖고 있다
[M0 G6]. 보내는 뷰(`combat.client.fire`)나 query 가 아닌 것에 `@handle` 을 쓰면 문구가 실린 타입 오류다 [Phase 0]. 그 코드가 실제로
그 쪽에서 도는지는 타입이 모르고, N3c 가 본다(D-8).

**D-6. 매개변수 타입은 손으로 쓰고, 데코레이터가 채널과 맞는지 검사한다.** TypeScript 는 데코레이터에서 메서드 매개변수의 타입을
추론하지 않는다: 타입 없이 쓰면 TS7006(implicit any)이다 [Phase 0]. M1 의 매크로를 쓰면 payload 에 이미 이름이 있어서
(`interface Shot`) 쓰는 것은 `nw.Ctx` 와 `nw.Trusted<Shot>` 이다.

| 채널(뷰) | 메서드 |
|---|---|
| command (`server`) | `(ctx: nw.Ctx, value: nw.Trusted<T>) => void` |
| intent (`server`) | `(ctx: nw.Ctx, value: T) => void` |
| signal (`server`) | `(ctx: nw.Ctx, value: nw.Untrusted<T>) => void` |
| query (`server`, `@handle`) | `(ctx: nw.Ctx, args: nw.Trusted<A>) => R` |
| state, event (`client`) | `(value: T) => void` |
| replicate (`client`) | `(subject: U, value: DeepReadonly<T> \| undefined) => void` |

검사는 `listen`·`handle` 에 화살표 함수를 넘길 때와 같다: 매개변수를 덜 받거나 더 넓게 받는 것(`Trusted<Shot>` 자리에 `Shot`)은 되고,
다른 타입·signal 의 `Trusted`·`undefined` 를 뺀 replicate 값·매개변수 초과·async 는 오류다. 검사 타입은 **뷰의 `listen`·`handle` 서명에서
꺼내므로** `index.d.ts` 를 고치지 않고 `macros.d.ts` 안에서 끝난다 [Phase 0]. 서술자 자리는 전역 `TypedPropertyDescriptor` 가 아니라
자체 모양(`{ value: (self: any, ...args: A) => R & NotAsync<R> }`)으로 받는다: `@rbxts/compiler-types` 의 `TypedPropertyDescriptor` 로
받으면 async, 매개변수 초과, `undefined` 누락 세 가지가 통과한다 [Phase 0].

**D-7. `experimentalDecorators: true` 가 필요하다.** roblox-ts 3.0.0 은 옵션과 상관없이 옛(legacy) 방식의 호출을 내고, 옵션이 없으면
TypeScript 가 표준 데코레이터로 검사하는데 `@rbxts/compiler-types` 에 그 전역 타입이 없어 `TS2318 Cannot find global type
'ClassMethodDecoratorContext'` 로 빌드가 실패한다 [Phase 0]. 문구가 원인을 말하지 않으므로 transformer 가 한 줄을 더한다(H0).

**D-8. 진단은 타입이 먼저이고, 프로그램 전체나 위치를 봐야 하는 것만 빌드 진단이다** [M1 D-6]. 한 자리에 진단은 하나: 타입 오류가 이미
있는 데코레이터에는 빌드 진단을 더하지 않는다 [M1 X4 와 같은 규칙].

| # | 무엇 | 범주 |
|---|---|---|
| H0 | 데코레이터를 쓰는데 `experimentalDecorators` 가 꺼져 있음 | 오류 |
| H1 | 붙을 수 없는 자리(D-3), 인자가 하나가 아님, 인자가 이름에서 시작하는 속성 경로(`combat.server.fire`)가 아님, 나머지 매개변수(`...rest`)를 가진 메서드. 호출하지 않고 값으로 쓰는 것·re-export 는 M1 의 매크로 규칙이 이미 막는다 | 오류 |
| H2 | 같은 채널에 핸들러가 둘: 데코레이터 둘, 또는 데코레이터와 추적되는 직접 `listen`·`handle`. 양쪽에, 상대 위치를 적어 | 오류 |
| H3 | 인스턴스 핸들러가 있는 클래스의 생성자 본문에 `return`(끝의 결합을 건너뛴다 [Phase 0: `return nil` 로 컴파일]). 그런 클래스를 `extends` 한 클래스(기반 생성자 끝에서 붙어, 파생 클래스의 필드가 생기기 전에 핸들러가 불릴 수 있다) | 오류 |
| H4 | 뷰 경로의 첫 이름이 생성자 안에서 다른 것을 가리킴(매개변수나 지역 변수가 가림) | 오류 |
| H5 | 인스턴스 핸들러가 있는 클래스를 프로그램 어디에서도 `new` 하지 않음. 클래스를 값으로 넘기면 따라갈 수 없으므로 쓰임으로 친다 | `unused` 경고 |
| N3 | 데코레이터는 그 파일이 도는 쪽에서 그 뷰의 `listen`·`handle` 을 부른 것으로 센다. N3b·N3c·N3d 가 그대로 적용된다 | (M1 그대로) |

H2 와 N3 은 M1 이 추적하는 namespace(`const x = nw.namespace("이름", { 리터럴 표 })`)의 채널에만 적용된다. 그 밖의 뷰는 M1 과 같이
따라가지 않는다(거짓 경보 없음). 지금은 데코레이터 인자가 "채널을 값으로 넘김"으로 읽혀 그 채널이 통째로 쓰임이 된다 [Phase 0]:
거짓 경보는 없지만 N3 이 데코레이터 쪽에서는 아무것도 찾지 못한다.

**D-9. 다른 갈래(M3)와 합칠 수 있게, 공유 파일은 작게 건드린다.**

| 파일 | 건드릴 곳 |
|---|---|
| `packages/netweave-transformer/src/index.ts` | `handlers.ts` 의 import, factory 안의 호출 한 곳과 진단 합치기, `Outcome` 필드 하나, `applying` 의 방문자에 한 줄(클래스 다시 쓰기는 `handlers.ts` 의 함수), 머리 주석 두 줄. 약 12줄 |
| `tools/check-transformer.mjs` | 단계 함수는 파일 끝의 한 덩어리로, `STAGES` 표에는 끝에 줄을 더한다. 기존 함수는 고치지 않는다(픽스처별 `experimentalDecorators` 는 새 단계가 자기 빌드의 옵션에만 넣는다) |
| `scripts/check.ps1` | `Add-Step "transformer-handlers-…"` 줄들을 한 덩어리로(`transformer-sizes` 앞) |
| `packages/netweave/index.d.ts` | **없음**(D-6) |
| 공유 목록 밖이지만 겹칠 수 있는 곳 | `macros.ts` 의 `MACROS`(이름 둘 추가, 데코레이터 호출을 schema 호출과 가르기 약 25줄), `macros.d.ts`(끝에 덧붙임), `unused.ts`(데코레이터를 사용으로 세는 약 20줄), `tests/types/tsconfig.json`(`experimentalDecorators`) |

**D-10. 전달 함수의 꼴.** `(ctx, shot) => this.fire(ctx, shot)`(static 은 `Combat.look(ctx, yaw)`). roblox-ts 는 호출하지 않은 메서드 참조를
막으므로 [M1 Phase 3 실측] 메서드를 값으로 넘길 수 없고, 닫힘 하나가 든다(결합마다 한 번 만들고, 패킷마다 호출이 한 겹 는다). 매개변수는
메서드가 선언한 수만큼, 이름은 메서드의 것을 쓰고 식별자가 아니거나 클래스 이름과 겹치면 `a0`, `a1` 로 쓴다. 한 메서드에 우리
데코레이터가 여럿이면 결합도 여럿이다. 다른 데코레이터는 건드리지 않는다.

## 6. Tasks

### Phase 0 — 사전 확인
- [x] roblox-ts 3.0.0 이 데코레이터를 어떻게 컴파일하는지, 어느 방식이 되는지
- [x] transformer 가 데코레이터를 보고 바꿀 수 있는지, 바꾼 결과가 손으로 쓴 것과 같은지
- [x] 데코레이터의 타입으로 채널과 메서드를 어디까지 맞출 수 있는지(뷰별 payload·ctx, 거부 문구)
- [x] M1 과의 관계: 매크로 관문, N3, 자동 등록
- [x] 런타임의 결합 규칙(하나, 해제 없음, 붙을 때의 전달)과 실제 재생

결과(2026-11-27. 임시 프로젝트 `scratchpad/m2/p0`: 저장소의 `node_modules` 사본, 설치본 `macros.d.ts` 사본에 탐침 선언을 덧붙임,
탐침 transformer `probe/transformer.js`. 저장소 파일은 바꾸지 않았다. 시작 전 `pwsh scripts/check.ps1 -Jobs 8` 은 69단계 green, 37.9초):

| 확인 | 결과 | 계획에 주는 영향 |
|---|---|---|
| 데코레이터 컴파일 | `experimentalDecorators: true` 에서 메서드 데코레이터는 클래스의 `do` 블록 안, 메서드 정의 뒤에 `local d = log("x")(Combat, "fire", { value = Combat.fire }); if d then Combat.fire = d.value end` 가 된다. 인스턴스와 static 모두 대상이 **클래스 표** 이고(prototype 구분 없음), static 메서드도 `function Combat:look` 으로 `self` 를 받는다. 클래스 데코레이터는 `Combat = klass(Combat) or Combat` | 런타임 데코레이터는 정의 시점에 인스턴스를 볼 수 없다 → 변환(D-1) |
| 옵션 없이 | `experimentalDecorators` 가 없으면 exit 1: `TS2318 Cannot find global type 'ClassMethodDecoratorContext'`(위치 없음, 두 번), 데코레이터마다 `TS1241 … The runtime will invoke the decorator with 2 arguments, but the decorator expects 3`. roblox-ts 자체에는 이 옵션의 검사가 없다 [코드: `validateCompilerOptions.js` 에 없고 `VirtualProject.js` 만 켠다] | D-7, H0. 표준 데코레이터는 Non-goal |
| 옵션 없이, 데코레이터를 지우는 transformer 와 | 탐침 transformer 만이면 exit 0 이고 Luau 가 옵션이 있을 때와 같다(roblox-ts 는 바뀐 프로그램만 검사한다). netweave transformer 가 함께면 원래 프로그램의 TS2318·TS1241 을 D-7 로 보고하고 멈춘다 | 옵션 없이 통과시키는 길은 없다(편집기도 같은 오류를 보인다). D-7 그대로 |
| 변환 | `ts.getDecorators(method)` 로 보이고, 지운 뒤 생성자 끝·`static {}` 에 문장을 더하면 rbxtsc exit 0. `--writeTransformedFiles` 의 결과가 손으로 쓴 클래스와 같은 TS 이고, **Luau 는 `local Combat` 부터 끝까지 바이트 동일**(인스턴스 `listen`·`handle`, static `listen`, 생성자 없는 클래스) | D-1, D-4. 기준 2 |
| 재검사와 `private` | static 결합을 클래스 **뒤** 문장으로 내면 `private static` 메서드에서 `TS2341 Property 'look' is private`, 위치는 다시 찍힌 텍스트(`combat.ts:23:46`, 원본의 그 줄은 다른 코드)다. `static { … }` 안이면 통과하고 Luau 는 클래스 블록 안의 `do … end` | D-4: 생성 코드는 클래스 안에만 |
| 생성자의 가장자리 | 파생 클래스에 `constructor(...args: ConstructorParameters<typeof Base>) { super(...args); … }` 를 더하면 `local args = { ... }; super.constructor(self, unpack(args))` 로 컴파일된다. 생성자의 `return` 은 `return nil` 이 되어 뒤 문장을 건너뛴다. 필드 초기화는 생성자 맨 앞에 놓인다 | D-4 의 "본문 끝", H3 |
| 매개변수 추론 | 타입 없는 `fire(ctx, shot)` 은 데코레이터가 있어도 `TS7006 Parameter 'ctx' implicitly has an 'any' type` | D-6: 손으로 쓴다 |
| 검사 타입 세 가지 | (a) 전역 `TypedPropertyDescriptor<(…) => R & NotAsync<R>>`: 거부 13건 중 async·매개변수 초과·replicate 의 `undefined` 누락 3건이 **통과**. (b) 키로 받기(`target: { [P in K]: … }`): async 통과, `private`·`protected` 메서드를 거부. (c) 자체 서술자 모양 `{ value: (self: any, ...args: A) => R & NotAsync<R> }`: 거부 14건이 각각 한 줄에 진단 하나(타입 없는 매개변수만 매개변수마다 TS7006), 허용 파일(뷰 6종, static, `private`·`protected`, 덜 받기, 넓게 받기)은 0건 | D-6: (c). 기준 3 |
| 뷰에서 타입 꺼내기 | `W extends { listen(handler: (...args: infer A) => unknown): void }` 로 `[ctx: Ctx, value: Shot & TrustedMark]` 등이 나온다(서버 3종, 클라이언트 state·event·replicate). `handle` 은 인자와 반환을 함께. 잘못된 뷰는 `view: W & Listens<W>` 로 `… & Refused<"@listen goes on a view that listens: …">` 한 진단 | `index.d.ts` 를 건드리지 않는다(D-9). async 문구는 `macros.d.ts` 가 자기 `NotAsync` 로 싣는다(`index.d.ts` 의 `Sync` 는 밖에서 이름할 수 없다) |
| M1 의 매크로 관문 | 지금 transformer 는 `@listen(…)` 을 `listen from @rbxts/netweave/macros is not a macro this version of rbxts-transformer-netweave compiles` 오류로 멈춘다 | `MACROS` 에 이름을 더해야 하고, `transformer-contract` 가 `macros.d.ts` 와 양방향으로 맞춘다 [M1 Phase 2]. 선언만 있고 컴파일되지 않는 상태는 생길 수 없다 |
| M1 의 N3 | 같은 빌드에서 직접 쓴 `listen` 만 있는 `health`·`boom` 은 N3d 경고가 나오고, 데코레이터로 듣는 `fire`·`look`·`ping`·`stock` 은 진단이 없다: 인자의 `combat.server.fire` 가 호출되지 않은 채널 참조라 `untold`(쓰임)다 [코드: `unused.ts` 88행] | 거짓 경보는 없다. N3 통합은 `unused.ts` 에 데코레이터를 사용으로 더하는 작은 변경(D-8) |
| M1 의 자동 등록 | 핸들러 클래스의 모듈은 선언 모듈을 값으로 import 하고, 그 모듈을 불러오는 스크립트는 netweave 를 불러오는 스크립트라 맨 위에 선언 import 를 받는다 [M1 D-4]. `listen` 은 봉인하지 않는다: 봉인은 첫 송수신의 `ensure` 다 [코드: `Driver.luau`] | 바꿀 것 없음. 결합이 선언보다 먼저 도는 순서는 생기지 않는다 |
| 런타임의 결합 | 탐침 transformer 로 지은 게임을 `tools/place.luau` 로 재생: 단언 8개 통과(server 4, 클라이언트 2·2). static 핸들러는 클래스가 정의될 때 붙어 있다. 서버가 1초 뒤에 `new Combat(10)` 을 하면 그동안 기다리던 두 클라이언트의 command 가 **`new` 가 돌아오기 전에**, 생성자 본문 뒤에 전달된다. 둘째 `new` 는 `combat.fire already has a handler` 로 raise. query 는 인스턴스 메서드가 답한다 | D-4 전부. 기준 5 의 게임은 이 탐침을 옮긴 것 |

남은 불확실성(Phase 0 에서 재지 않은 것):

- 탐침 transformer 는 M1 의 transformer 와 **같은 빌드에서 함께** 클래스를 바꿔 보지 않았다(M1 의 매크로 관문이 멈춘다). 주입한 선언 import,
  `schema<T>()` 치환, 클래스 다시 쓰기가 한 파일에서 만나는 경우는 Phase 2 의 픽스처가 처음 본다.
- 둘째 `new` 의 런타임 오류가 **어느 줄**을 가리키는지는 보지 않았다(문구만 확인). 원본은 `error(…, 3)` 이라 `listen` 을 부른 줄, 곧 생성자
  안의 생성된 줄일 것이다 [코드].
- H2·H5 와 N3 통합은 설계만 있다. 클래스를 값으로 넘기는 코드(DI 컨테이너 등)가 많으면 H5 는 대부분 말이 없다.
- 검사 타입 (c) 는 TS 5.5.3 의 옛 데코레이터 호출 해석에 기댄다(서술자 인자의 모양). M1 D-8 의 버전 고정이 지킨다.
- 재생은 lune 루프백이다. 엔진에서 `new` 안의 전달이 같은지는 M2-S1(Studio)이 본다.
- flamework 등 다른 데코레이터·transformer 와 함께 쓰는 것은 돌려 보지 않았다.

### Phase 1 — 선언과 타입
- [ ] `macros.d.ts` 에 `listen`, `handle` 과 검사 타입(D-6 의 (c)), JSDoc(붙는 시점, 인스턴스 하나, `experimentalDecorators`)
- [ ] `tests/types/handlers_ok.ts`(뷰 6종, static·인스턴스, `private`, 덜 받기, 넓게 받기), `handlers_reject.ts`(Phase 0 의 14건에서 시작)
- [ ] `tests/types/tsconfig.json` 에 `experimentalDecorators`. 가드 변이(`tools/mutate-types.mjs`)가 `macros.d.ts` 의 가드를 다루는지 보고, 다루면 `NotAsync`·`Listens`·`Handles` 를 더한다

### Phase 2 — 변환
- [ ] `handlers.ts`: 데코레이터 찾기, 클래스 다시 쓰기(D-4, D-10), macros import 정리. `macros.ts` 는 데코레이터 호출을 schema 호출과 갈라 넘긴다
- [ ] `index.ts` 연결(D-9)
- [ ] 생성 코드 시험: 데코레이터 클래스와 손으로 쓴 클래스의 Luau 비교(`bound` 픽스처), 데코레이터를 쓰지 않는 기존 픽스처의 출력이 그대로인지

### Phase 3 — 빌드 진단
- [ ] H0~H5, 타입 오류가 이미 있는 자리에는 내지 않기
- [ ] N3 통합(`unused.ts`), `heard` 픽스처: 데코레이터만으로 듣는 채널, 보내는 곳 없는 채널(N3d), 다른 쪽 코드의 데코레이터(N3c)
- [ ] `unbound` 픽스처: 표시한 줄마다 진단 하나, 표시 없는 줄에는 없음 [M1 기준 4 의 방식]

### Phase 4 — 재생과 Studio place
- [ ] `handlers` 게임: compile → place → play(Phase 0 의 재생을 옮기고 클라이언트 쪽 `@listen` 과 replicate 를 더함), transformer 없는 빌드가 import 줄에서 멈춤
- [ ] `tests/studio-handlers/`: M1-S1 의 게임에서 핸들러를 클래스로 옮긴 것, 루프백 통과
- [ ] Studio 확인 M2-S1(사용자)

### Phase 5 — 마무리
- [ ] 음성 대조(결합을 생성자 앞에, static 을 클래스 밖에, H 규칙을 하나씩 끔, N3 통합을 끔, 검사 타입을 `TypedPropertyDescriptor` 로)
- [ ] README 의 개발 워크플로우에 단계 이름, Result(§10)

예상 규모(구현 전 추정): transformer 약 +450줄(`handlers.ts` 400, 나머지 연결), 선언 +50줄, 시험 소스 약 +700줄(타입 2파일, 픽스처 4개,
Studio place), 도구 약 +250줄. 검사 묶음 69 → 약 78단계(rbxtsc 빌드 5~6번이 늘어 직렬로 약 +15초, 병렬에서는 가장 긴 갈래가 그대로면 같다).

## 7. Acceptance criteria

| # | 기준 |
|---|---|
| 1 | `pwsh scripts/check.ps1` exit 0. M1 의 단계는 그대로 통과한다 |
| 2 | 데코레이터로 쓴 클래스의 Luau 가 손으로 쓴 클래스의 것과 주석을 빼고 같다: 받는 뷰 6종(command·intent·signal `listen`, query `handle`, state·event `listen`, replicate `listen`), static 과 인스턴스, 생성자가 있는·없는·파생 클래스 |
| 3 | D-6 의 표 행마다 허용 시험 1건 이상, 거부 시험은 표시한 줄에 진단이 정확히 하나이고 허용 파일은 0건 |
| 4 | H0~H5 마다 거부(H5 는 경고) 시험, 표시 없는 줄에는 진단이 없다. 타입 오류가 있는 데코레이터에 빌드 진단이 겹치지 않는다 |
| 5 | 데코레이터 게임이 루프백에서 왕복한다: static 은 로드 때 붙고, 기다리던 패킷은 `new` 안에서 생성자 본문 뒤에 전달되며, 둘째 `new` 는 런타임 오류다 |
| 6 | transformer 없이 빌드한 데코레이터 게임이 macros import 줄에서 stub 의 오류로 멈춘다 |
| 7 | N3 이 데코레이터를 센다: 데코레이터로만 듣는 채널에 N3b 가 없고, 듣기만 하면 N3d, 다른 쪽 코드의 데코레이터는 N3c |
| 8 | 데코레이터를 쓰지 않는 프로그램의 출력은 M2 전과 바이트 단위로 같다 |

Studio(사용자): **M2-S1** 데코레이터로 쓴 place 가 클라이언트 2명으로 왕복한다.

## 8. Risks

| 위험 | 대응 |
|---|---|
| 생성 코드가 원래 없던 타입 오류를 내고, 그 위치가 다시 찍힌 줄이다 [Phase 0 에서 실제로 봄] | 생성 코드는 클래스 안에만(D-4), 뷰 경로는 그대로 옮기고 가림은 H4 로 막는다. 기준 2 의 픽스처가 `private`·`protected`·static·파생을 모두 지나간다 |
| 타입 검사가 `listen` 보다 느슨해 빌드만 실패한다 | 검사 타입을 뷰의 서명에서 꺼낸다(D-6). 거부 시험과 가드 변이. `TypedPropertyDescriptor` 로 되돌리는 음성 대조 |
| `new` 안에서 핸들러가 불린다(기다리던 패킷) | 생성자 본문 끝에 붙인다. JSDoc 에 적는다. 파생 클래스는 H3 으로 막고 시작한다 |
| 인스턴스를 둘 만들어 실행 중에 raise | 런타임의 문구가 채널을 말한다. 빌드는 H2(데코레이터 둘)까지만 본다. JSDoc 에 "하나" |
| 클래스를 만들지 않아 핸들러가 없다 | H5 경고. 패킷은 `queueCapacity` 까지 기다리고 넘치면 원본이 말한다 [코드: `Inbound.luau`] |
| `experimentalDecorators` 를 켜지 않은 프로젝트 | H0 이 옵션 이름을 말한다 |
| M3 갈래와 같은 파일을 고친다 | D-9: 새 파일 위주, 공유 파일은 끝에 덧붙이는 한 덩어리 |
| TS·roblox-ts 를 올리면 데코레이터 처리와 `static {}` 출력이 바뀐다 | M1 D-8 의 버전 고정이 그대로 지킨다 |
| flamework 와 함께 쓰면 두 transformer 가 같은 클래스를 고친다 | 시험하지 않는다(Non-goal). 우리 데코레이터만 지우고 다른 것은 두므로 순서 문제는 생성자 수정에서만 날 수 있다 |

## 9. 확정한 결정

| 결정 | 답 | 날짜 |
|---|---|---|
| D-2, D-3 이름과 자리 | `@listen(view)`·`@handle(view)`, `@rbxts/netweave/macros` 에서, 메서드에(static·인스턴스, `private` 가능). `@on` 하나로 합치기와 채널을 문자열로 주기는 택하지 않음 | 2026-11-27 |
| D-4 결합 시점과 수명 | static 메서드는 클래스가 정의될 때, 인스턴스 메서드는 생성자 본문 끝에서. 클래스는 게임이 `new` 한다. 인스턴스는 하나(둘째는 런타임 오류), 해제 없음. static 만·명시적 `bind(…)`·빌드가 대신 만들기는 택하지 않음 | 2026-11-27 |
| D-5 서버·클라이언트 구분 | 인자로 준 뷰가 정한다. 이름으로 따로 가르지 않음 | 2026-11-27 |
| D-6 payload·ctx 타입 | 매개변수는 손으로 쓰고 데코레이터가 채널과 맞는지 검사한다. 채널에서 타입을 꺼내는 도우미(`nw.Heard<typeof combat.server.fire>`)는 **두지 않는다**: 필요해지면 나중에 더할 수 있는 미룬 일(§4) | 2026-11-27 |
| D-8 진단 | H0~H5 와 N3 통합 그대로. H2(같은 채널에 핸들러 둘)·H3(생성자의 `return`, 핸들러 클래스의 `extends`)은 **오류**로 시작한다 | 2026-11-27 |
| 핸들러 모듈 자동 import | 하지 않는다. 만들지 않은 클래스는 H5 경고가 말한다 | 2026-11-27 |
| D-1, D-7 원칙 | 출력은 손으로 쓸 수 있는 공개 API 호출뿐, 런타임·`index.d.ts` 변경 없음, `experimentalDecorators: true` 필요. 질문에 함께 적어 보냈고 이의 없음 | 2026-11-27 |

## 10. Result

구현 뒤에 쓴다.
