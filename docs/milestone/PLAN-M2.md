# PLAN-M2 — 핸들러 결합 데코레이터

**Status:** 끝났다. M2-S1 은 2026-11-27 Studio 에서 통과(§10). API 는 2026-11-27 에 사용자가 정했다(§9).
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
| H3 | 타입 시험: 허용, 거부, 가드 변이 | `tests/types/handlers_ok.ts`, `tests/types/handlers_reject.ts`, `tools/check-types.mjs`·`tools/mutate-types.mjs` 의 `macros.d.ts` 변이(구현에서 더함) |
| H4 | transformer 시험: 생성 코드, 거부, N3 | `tests/transformer/src/{bound,unbound,heard}/`, `tools/check-transformer.mjs` 의 단계 |
| H5 | 재생하는 게임 | `tests/transformer/src/handlers/`(compile → place → play, transformer 없는 빌드) |
| H6 | (Phase 4) Studio 확인 M2-S1 의 place | `tests/studio-handlers/`, `tsconfig.studio-handlers.json`, `tools/consumer.mjs` 의 `studio-handlers-*` |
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
  `constructor(...args: ConstructorParameters<typeof Base>) { super(...args); … }` [Phase 0: 컴파일됨]). 구현에서 좁혔다: 파생 클래스에는
  기반이 이름 하나이고 타입 인자가 없을 때만 써 주고, 그 밖에는 생성자를 직접 쓰라는 오류를 낸다(이유는 §6 Phase 2).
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
| H1 | 붙을 수 없는 자리(D-3), 인자가 하나가 아님, 인자가 이름에서 시작하는 속성 경로(`combat.server.fire`)가 아님, 나머지 매개변수(`...rest`)를 가진 메서드, generator 메서드(구현에서 더함). 호출하지 않고 값으로 쓰는 것·re-export 는 M1 의 매크로 규칙이 이미 막는다 | 오류 |
| H2 | 같은 채널에 핸들러가 둘: 데코레이터 둘, 또는 데코레이터와 추적되는 직접 `listen`·`handle`. 양쪽에, 상대 위치를 적어 | 오류 |
| H3 | 인스턴스 핸들러가 있는 클래스의 생성자 본문에 `return`(끝의 결합을 건너뛴다 [Phase 0: `return nil` 로 컴파일]). 그런 클래스를 `extends` 한 클래스(기반 생성자 끝에서 붙어, 파생 클래스의 필드가 생기기 전에 핸들러가 불릴 수 있다). 생성자가 없는데 빌드가 써 줄 수 없는 기반을 가진 클래스(D-4) | 오류 |
| H4 | 뷰 경로의 첫 이름이 생성자 안에서 다른 것을 가리킴(매개변수나 지역 변수가 가림) | 오류 |
| H5 | 인스턴스 핸들러가 있는 클래스를 프로그램 어디에서도 `new` 하지 않음. 클래스를 값으로 넘기면 따라갈 수 없으므로 쓰임으로 친다 | `unused` 경고 |
| N3 | 데코레이터는 그 파일이 도는 쪽에서 그 뷰의 `listen`·`handle` 을 부른 것으로 센다. N3b·N3c·N3d 가 그대로 적용된다 | (M1 그대로) |

H2 와 N3 은 M1 이 추적하는 namespace(`const x = nw.namespace("이름", { 리터럴 표 })`)의 채널에만 적용된다. 그 밖의 뷰는 M1 과 같이
따라가지 않는다(거짓 경보 없음). 지금은 데코레이터 인자가 "채널을 값으로 넘김"으로 읽혀 그 채널이 통째로 쓰임이 된다 [Phase 0]:
거짓 경보는 없지만 N3 이 데코레이터 쪽에서는 아무것도 찾지 못한다. (구현 뒤: `unused.ts` 가 데코레이터를 `listen` 으로 센다, §6 Phase 3.)

**D-9. 다른 갈래(M3)와 합칠 수 있게, 공유 파일은 작게 건드린다.** 아래는 계획이고, 실제로 건드린 줄 수는 §10 에 있다.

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
- [x] `macros.d.ts` 에 `listen`, `handle` 과 검사 타입(D-6 의 (c)), JSDoc(붙는 시점, 인스턴스 하나, `experimentalDecorators`)
- [x] `tests/types/handlers_ok.ts`(뷰 6종, static·인스턴스, `private`, 덜 받기, 넓게 받기), `handlers_reject.ts`(Phase 0 의 14건에서 시작)
- [x] `tests/types/tsconfig.json` 에 `experimentalDecorators`. 가드 변이는 `macros.d.ts` 를 다루지 않았으므로 도구를 넓혔다(아래)

결과(2026-11-27). 만든 것: `macros.d.ts` 의 `listen`·`handle` 과 비공개 타입 8개(+68줄), `tests/types/handlers_ok.ts`(133줄),
`handlers_reject.ts`(104줄), `tools/check-types.mjs`·`tools/mutate-types.mjs` 의 `macros.d.ts` 변이.

| 항목 | 정한 것 | 이유 |
|---|---|---|
| `export {}` | `macros.d.ts` 끝에 둔다 | 선언 파일은 export 선언(`export {}`, `export =`)이 하나도 없으면 최상위 이름을 **전부** 내보낸다. 없으면 `declare const refused` 가 모듈의 값 export 가 되어 `transformer-contract` 가 "declares refused, which the transformer does not compile" 로 실패하고(음성 대조), 게임이 `Refused` 를 import 해 거부 타입을 만들 수 있다 |
| 잘못된 뷰 | `listen<W>(view: W & Listens<W>)`. `Listens<W>` 는 `listen` 이 있으면 `unknown`, 없으면 문구를 실은 `Refused<"@listen goes on a view that listens: …">` | 인자 자리의 진단 하나로 끝난다. 제약(`W extends { listen… }`)으로 쓰면 인자 오류와 TS1241 두 개가 같은 줄에 난다 [Phase 0] |
| async `@handle` | 문구를 따로 싣지 않는다: `Promise<…>` 가 답의 타입이 아니라는 TypeScript 의 문구 | `handle` 에 화살표 함수를 넘길 때와 같다(`index.d.ts` 의 `handle` 에도 `Sync` 가 없다). `@listen` 은 `NotAsync` 문구가 나온다 |
| 거부 사례 | 16건 D1~D16: signal 에 `Trusted`, 다른 payload, async, 보내는 뷰, query 에 `@listen`, 틀린 답, 타입 없는 매개변수, 매개변수 초과, 프로퍼티, replicate 의 `undefined` 누락, async query, namespace 를 뷰로, command 에 `@handle`, state 의 서버 뷰, 클라이언트 메서드의 `ctx`, 클래스 | Phase 0 의 14건에 D14·D15 를 더했다. 줄마다 진단 하나라, 타입 없는 매개변수(D7)는 매개변수 하나로 쓴다 |
| 가드 변이 | `checkTypes` 에 `macrosText`, 변이에 `macros: true`. 6종: `NotAsync` 제거(D3), `Listens` 제거(D4·D5·D12·D14), `Handles` 제거(D13), `Listened` 를 `any[]` 로(D1·D2·D8·D10·D15), 답을 `any` 로(D6·D11), 서술자를 `TypedPropertyDescriptor` 로(D3·D8·D10) | 계획은 "다루면 더한다"였고 도구는 `index.d.ts` 만 바꿔 넣었다. 가드가 `macros.d.ts` 에 있으니 넓히지 않으면 거부 16건이 가드를 시험하는지 알 수 없다. 마지막 변이는 Phase 0 의 발견을 고정한다 |

`check-types`: 13 → 15파일, 거부 192 → 208건. `mutate-types`: 82 → 88종, 약 14초(전과 같다).

### Phase 2 — 변환
- [x] `handlers.ts`: 데코레이터 찾기, 클래스 다시 쓰기(D-4, D-10), macros import 정리. `macros.ts` 는 데코레이터 호출을 schema 호출과 갈라 넘긴다
- [x] `index.ts` 연결(D-9)
- [x] 생성 코드 시험: 데코레이터 클래스와 손으로 쓴 클래스의 Luau 비교(`bound` 픽스처), 데코레이터를 쓰지 않는 기존 픽스처의 출력이 그대로인지

결과(2026-11-27). 만든 것: transformer `src/handlers.ts`(427줄, Phase 3 의 진단 포함), `macros.ts`(`DECORATORS`, `MacroUse`, 데코레이터
호출 가르기), `index.ts` 연결, `tests/transformer/src/bound/`(7파일), `tools/check-transformer.mjs` 의 `rbxtscDecorated`·`handlers-bound`.

| 항목 | 정한 것 | 이유 |
|---|---|---|
| 적용 순서 | 매크로 치환이 끝난 파일을 `handlers.ts` 의 `bind` 가 한 번 더 방문한다. 계획의 노드와는 `ts.getOriginalNode` 로 맞춘다 | `index.ts` 의 기존 방문자를 고치지 않고 한 줄로 잇는다(D-9). 클래스 안에 `schema<T>()` 가 있으면 첫 방문이 클래스를 새 노드로 만들기 때문에 원래 노드로 찾아야 한다(`bound` 의 `Typed` 클래스가 이 경우) |
| macros import | 데코레이터만 쓰는 파일도 `FilePlan` 을 만들어 import 를 지운다. `types` import 는 schema 호출이 있을 때만 더한다 | 남기면 Luau 가 stub 을 require 한다. 전에는 호출이 있으면 곧 `types` 가 필요했다 |
| 생성자가 없는 파생 클래스 | 기반이 **이름 하나이고 타입 인자가 없을 때만** `constructor(...args: ConstructorParameters<typeof Base>) { super(...args); … }` 를 쓴다. 그 밖(`extends Generic<number>`, `extends ns.Base`, 식)은 오류로 "생성자를 직접 쓰라"고 한다. **계획(D-4)에서 벗어난 곳**: 계획은 파생 클래스 전부였다 | `typeof` 는 이름에만 쓸 수 있고, 제네릭 기반은 `ConstructorParameters` 가 타입 인자를 잃어 `super(...args)` 가 재검사에서 틀릴 수 있다. 그 오류는 다시 찍힌 줄에 난다(D-4 의 원칙). 매개변수 이름은 `args`, 뷰의 첫 이름과 겹치면 `args1` |
| 전달 함수의 이름 | 메서드 매개변수가 모두 식별자이고 서로 다르며 클래스 이름과 겹치지 않으면 그 이름, 아니면 `a0`, `a1`(D-10 그대로). `this` 매개변수는 뺀다 | `bound` 의 `Bare`(구조 분해)와 `Odd`(클래스 이름과 같은 매개변수)가 `a0` 쪽을 지난다 |
| 비교 방법 | 한 빌드에 표가 같은 namespace 둘(`bound`, `twin`). `decorated.ts` 는 앞의 것에, `hand.ts` 는 뒤의 것에 붙는다. Luau 는 namespace 를 가져오는 줄의 모듈 이름 하나만 바꿔 줄 단위로 비교하고, 결합 수(서버 10, 클라이언트 3)도 센다 | 같은 채널에 붙이면 H2 다. 결합 수를 세지 않으면 둘 다 아무것도 붙이지 않아도 통과한다 |

`bound` 가 지나가는 꼴(기준 2): 생성자가 있는 클래스(`private` `@listen`, `protected` `@handle`, `private static` `@listen` 과 그 뒤의 static
필드), 생성자가 없는 클래스, 기반에 인자를 넘기는 생성자 없는 파생 클래스, `super` 를 부르는 자기 생성자, 한 메서드에 데코레이터 둘과
게임의 데코레이터(`@tag`, 남는다), 클래스 이름과 같은 매개변수, 매크로를 함께 가진 클래스, 클라이언트의 state·event·replicate
(`import * as macros` 의 `@macros.listen` 포함). 데코레이터 13개, **Luau 260줄이 손으로 쓴 것과 같다.**

Phase 0 이 남긴 물음(세 가지 변환이 한 파일에서 만나는 경우)은 이렇게 지나갔다: `schema<T>()` 치환과 클래스 다시 쓰기는 `bound` 의 `Typed`
에서, 주입한 선언 import 와 클래스 다시 쓰기는 M2-S1 place 의 `b.client.ts`(스크립트 안의 클래스)에서 함께 돈다.

기준 8: M2 전에 pack 해 둔 transformer(M1, `scratchpad/m2/p0/node_modules`)로 지은 `tests/studio-macro` 10파일, `wire` 8파일,
`generated` 6파일의 Luau 가 지금 transformer 로 지은 것과 바이트 단위로 같다(한 번 직접 비교). 검사 묶음에서는 M1 의 단계
(`transformer-load` 의 transformer 없는 빌드와의 비교, `-generated`, `consumer-macro-signature`)가 그대로 통과하는 것이 증거다.

### Phase 3 — 빌드 진단
- [x] H0~H5, 타입 오류가 이미 있는 자리에는 내지 않기
- [x] N3 통합(`unused.ts`), `heard` 픽스처: 데코레이터만으로 듣는 채널, 보내는 곳 없는 채널(N3d), 다른 쪽 코드의 데코레이터(N3c)
- [x] `unbound` 픽스처: 표시한 줄마다 진단 하나, 표시 없는 줄에는 없음 [M1 기준 4 의 방식]

결과(2026-11-27). 만든 것: `handlers.ts` 의 `compileHandlers`(H0, H1, H3, H4)와 `checkBindings`(H2, H5), `unused.ts` 의 데코레이터 세기,
`tests/transformer/src/{unbound,heard}/`, 단계 `handlers-unbound`·`handlers-heard`.

| 항목 | 정한 것 | 이유 |
|---|---|---|
| H0 | 위치 없는 진단 하나. 그때는 다른 핸들러 진단을 내지 않는다 | 데코레이터마다 TypeScript 의 TS1241 이 이미 있다. 옵션 이름은 한 번이면 된다 |
| H1 에 더한 것 | generator 메서드(`*m()`): 불러도 본문이 돌지 않는다 | 타입은 통과한다(Promise 가 아니다) |
| TypeScript 가 먼저 거부하는 자리 | 프로퍼티 TS1240, 클래스 TS1238, 매개변수 TS1239, 인자 둘 TS2554, 본문 없는 메서드 TS1249, 클래스 식 TS1206. 빌드 진단을 더하지 않는다 | D-8: 한 자리에 하나. `unbound` 가 이 6건을 TypeScript 의 코드로 표시한다 |
| H2 의 단위 | 채널. 받는 쪽 뷰는 채널마다 하나이고 런타임의 핸들러 자리도 채널에 있다 [코드: `channel.handler`]. 참여한 자리 모두에, 다른 자리의 `파일:줄` 을 적어 | 데코레이터 없이 직접 쓴 `listen` 둘은 말하지 않는다: M2 가 더한 것이 아니고 런타임이 전처럼 말한다(`unbound` 의 `n` 이 진단 없음을 확인) |
| H3 의 `extends` | 프로그램의 모든 클래스(식 포함)에서, 기반의 심볼이 인스턴스 핸들러를 가진 클래스면 오류. static 핸들러만 가진 클래스는 기반이 될 수 있다 | static 은 생성자와 무관하다 |
| H4 | 생성자 본문에서 보이는 같은 이름의 심볼(`getSymbolsInScope`)이 데코레이터 자리의 심볼과 다르면 오류. static 메서드는 해당 없음 | 클래스 범위에서는 가릴 것이 없다 |
| H5 | 클래스 **밖**에 그 클래스를 값으로 쓰는 식별자가 하나도 없으면 경고. `new` 가 있거나 어딘가에 넘기면(재수출 포함) 말하지 않는다 | 따라갈 수 없으면 쓰임으로(M1 N3 의 원칙). 아무 모듈도 import 하지 않는 클래스도 여기에 걸린다 |
| N3 | `unused.ts` 가 데코레이터 인자인 채널 참조를 그 파일이 도는 쪽의 `listen` 으로 센다 | 고친 것은 한 식이다. 나머지 규칙(N3b~N3d)은 그대로 적용된다 |
| 선언이 없는 프로그램 | H2·H5 를 건너뛴다 | M1 의 `wholeOf` 가 선언·configure 가 하나도 없으면 Rojo 를 읽지 않고 돌아간다. 뷰 없이 데코레이터를 쓸 수는 없다 |

**시험 목록**(기준 3·4·7). [타입] = `tests/types`, [빌드] = rbxtsc 의 진단을 줄 단위로 대조, [직접] = factory 를 직접 부름, [재생] = lune 루프백.

| 무엇 | 어디 | 수 |
|---|---|---|
| D-6 의 표 6행 허용, static·`private`·`protected`, 덜 받기·넓게 받기, 한 메서드에 둘 | [타입] `handlers_ok.ts` | 진단 0 |
| D1~D16 거부 | [타입] `handlers_reject.ts` | 16 |
| 가드 변이 | `mutate-types` | 6 |
| 데코레이터 = 손으로 쓴 것 | [빌드] `handlers-bound` | 13개, 260줄 |
| H1: 호출만 함, 호출 안 함, 문자열 이름, 나머지 매개변수, 호출인 뷰, 계산 키, 이름 없는 클래스, generator | [빌드] `unbound/server/placed.ts` | 8 |
| TypeScript 가 거부: 프로퍼티, 인자 둘, 매개변수, 클래스, 본문 없는 메서드, 클래스 식 | [빌드] 같은 파일(netweave 진단이 겹치면 실패) | 6 |
| H2: 두 파일의 데코레이터 둘(양쪽), 데코레이터와 직접 호출(양쪽) | [빌드] `twice.ts`, `again.ts` | 4 |
| H3: 생성자의 `return` 둘(안쪽 함수의 `return` 은 아님), `extends`, 제네릭 기반에 생성자 없음 | [빌드] `made.ts` | 4 |
| H4: 매개변수가 가림, 지역 변수가 가림 | [빌드] `made.ts` | 2 |
| 진단 없음: 올바른 static 메서드, 직접 호출 둘, 데코레이터 하나, 가리는 매개변수가 있어도 static, static 핸들러 클래스를 `extends`, 안쪽 함수의 `return` | [빌드] `unbound`(표시 없는 줄의 진단은 실패) | — |
| H0: `bound` 를 옵션 없이 | [빌드] `handlers-unbound` | netweave 1, TS1241 13 이상 |
| N3d(데코레이터만 듣고 보내는 곳 없음), N3c(클라이언트 전용 코드의 서버 뷰), N3b(전과 같이) | [빌드] `heard`(경고, exit 0, Luau 를 씀) | 3 |
| H5: 아무도 만들지 않는 클래스 | [빌드] `heard` | 1 |
| 경고 없음: 데코레이터로 듣고 누가 보내는 채널 7개(command, query, event, replicate, signal 셋), static 뿐인 클래스, `new` 한 클래스, 값으로 넘긴 클래스 | [빌드] `heard` | — |
| `"unused": "error"` 는 같은 4개를 오류로, `"off"` 는 0개 | [직접] `handlers-heard` | 2 |
| 결합 시점(아래 Phase 4) | [재생] `handlers-play`, `studio-handlers-play`·`-race` | 단언 10, 49 |
| transformer 없이 | [재생] `handlers-bare` | 세 쪽 |

### Phase 4 — 재생과 Studio place
- [x] `handlers` 게임: compile → place → play(Phase 0 의 재생을 옮기고 클라이언트 쪽 `@listen` 과 replicate 를 더함), transformer 없는 빌드가 import 줄에서 멈춤
- [x] `tests/studio-handlers/`: M1-S1 의 게임에서 핸들러를 클래스로 옮긴 것, 루프백 통과(보통 순서와 경쟁 순서)
- [x] Studio 확인 M2-S1(사용자, 2026-11-27 통과, §10)

결과(2026-11-27). 만든 것: `tests/transformer/src/handlers/`(6파일)와 단계 `handlers-compile`·`-place`·`-play`·`-bare`,
`tests/studio-handlers/`(12파일)와 `tsconfig.studio-handlers.json`, `tools/consumer.mjs` 의 `studio-handlers-*` 4단계.

**`handlers` 게임**(기준 5). 단언 10개(server 4, 클라이언트 3·3):

| 무엇 | 단언 |
|---|---|
| static `@listen`(intent)은 클래스가 정의될 때 붙어 있다: 서버가 아무것도 만들기 전에 두 클라이언트의 intent 를 들었다 | 서버 1 |
| 두 클라이언트의 command 가 기다리는 동안 서버가 `new Combat(10)` 을 한다. `new` 가 돌아왔을 때(양보 없이) 두 command 가 이미 처리되어 있고, 순서는 "생성자 본문, command, command" 다 | 서버 1 |
| 둘째 `new Combat(1)` 은 `arena.fire already has a handler` 로 raise | 서버 1 |
| 거부 없음 | 서버 1 |
| 클라이언트의 static `@listen`(event)은 인스턴스 없이 듣는다 | 클라이언트 1 |
| 클라이언트가 나중에 `new Hud()` 를 하면, 그 전에 복제된 점수가 `new` 안에서 메서드에 전달된다(replicate 의 baseline) | 클라이언트 1 |
| query 를 인스턴스 메서드가 답한다(`this` 의 상태로 계산한 값) | 클라이언트 1 |

**transformer 없이**(기준 6, `handlers-bare`). 같은 게임을 transformer 없이 빌드하면 빌드는 통과하고(TypeScript 에게 데코레이터는 함수다)
재생은 멈춘다: 서버는 `ServerScriptService.TS.combat:4`, 두 클라이언트는 `…TS.hud:3` 에서, 각각 그 줄이 읽는 이름으로
`handle from @rbxts/netweave/macros needs rbxts-transformer-netweave, …`(클라이언트는 `listen from …`). 핸들러 검사는 하나도 통과하지 않는다.
이 게임의 스키마를 `types.*` 로 쓴 것은 이 때문이다: `schema<T>()` 가 있으면 선언 모듈이 먼저 멈춰 데코레이터의 import 까지 가지 않는다.

**M2-S1 place**(`tests/studio-handlers`). M1-S1 의 게임(command → event, query 둘, replicate, 스크립트 셋, 빌드가 불러오는 설정·선언 모듈)에서
받는 코드를 전부 메서드로 옮겼다: 서버 `Loadouts`(인스턴스 `@listen` 둘과 `@handle`, static `@listen` 과 `@handle`), 클라이언트 `Hud`(인스턴스
`@listen`), `b.client.ts` 안의 `Scores`(static `@listen`, replicate). `listen`·`handle` 을 직접 부르는 파일이 없다(단계가 확인). 단언 49개
(서버 13, 클라이언트 18·18):

| 무엇 | 단언 |
|---|---|
| M1 의 것 그대로: 설정이 선언보다 먼저, 아무도 import 하지 않는 namespace, 매크로 스키마 왕복, 범위 밖 값, 모든 스크립트, 같은 프로토콜, 거부 없음 | 서버 7, 클라이언트 각 15 |
| static 메서드가, 아무것도 만들기 전에 두 클라이언트의 `ready` 를 들었다 | 서버 1 |
| 그 뒤 `new Loadouts(25)`: 기다리던 두 command 가 `new` 안에서, 생성자 본문 뒤에 처리됐다 | 서버 1 |
| 둘째 `new` 는 `m2.equip already has a handler` 로 raise | 서버 1 |
| static `@handle` 이 두 클라이언트의 query 에 답했다 | 서버 1, 클라이언트 각 1 |
| command 가 서버의 인스턴스 메서드에서 처리되고 event 가 클라이언트의 메서드에 왔다, query 를 인스턴스 메서드가 답했다 | 클라이언트 각 2 |
| 두 클라이언트의 보고 | 서버 2 |

정한 것과 이유:

| 항목 | 정한 것 | 이유 |
|---|---|---|
| "command 가 기다린다"를 아는 법 | 클라이언트가 command 바로 뒤에 `ready` signal 을 보내고, 서버의 static 메서드가 그것을 센다. 둘 다 들으면 `new` | 시간(`task.wait`)에 기대면 엔진에서 흔들린다. 한 클라이언트의 command 는 같은 연결에서 자기 `ready` 보다 앞에 있으므로, `ready` 를 들었으면 command 는 이미 기다리고 있다. `handlers` 게임은 루프백 전용이라 1초를 기다린다 |
| 클라이언트의 기다림 | command 의 답을 120초까지 기다린다(M1 은 30초) | 서버가 두 번째 플레이어까지 기다린 뒤에 처리한다 |
| 빌드 | `tsconfig.studio-handlers.json`: 설치한 이름의 transformer 와 `experimentalDecorators` 를 게임 자신의 tsconfig 에 | 게임이 쓰는 꼴 그대로 |
| 경쟁 순서 | `studio-handlers-race`(`--race`)도 통과 | 코디네이터 지시. 선언 자동 등록(M1)과 핸들러 결합이 지는 순서에서도 같이 선다 |

루프백 결과: 두 순서 모두 `[M2-S1] RESULT PASS: server 13 passed, 0 failed; client 1 18 passed, 0 failed; client 2 18 passed, 0 failed`
한 줄(단계가 그 줄이 정확히 하나인지 본다). Studio 에서 할 일은 `docs/development.md` 의 Studio 확인 절에 있다: `tests/studio-handlers/studio-handlers.rbxl` 을
열고, Test → Clients and Servers 를 플레이어 2명으로 시작해, Server Output 의 그 줄을 본다.

### Phase 5 — 마무리
- [x] 음성 대조(결합을 생성자 앞에, static 블록을 맨 앞에, H 규칙을 하나씩 끔, N3 통합을 끔, 검사 타입을 `TypedPropertyDescriptor` 로, transformer 없이)
- [x] 개발 워크플로우(지금은 `docs/development.md`)와 그 Studio 확인 절, Result(§10)

**음성 대조**(`scratchpad/m2/neg.mjs`. 각각 한 곳을 바꿔 적은 단계의 exit ≠ 0 을 확인하고 되돌린 뒤, 다음 사례 전에 transformer 와 두
설치본을 다시 만든다. 25건 모두 기대대로였고, 끝난 뒤 `git status -s`·diff·추적 안 하는 파일의 해시가 같고 `vendor --verify` 통과):

| 바꾼 것 | 결과 |
|---|---|
| H0 을 내지 않음 | `handlers-unbound` 실패("has to say once that the decorators need it, and it said nothing") |
| H1: 나머지 매개변수를 통과시킴 / generator 를 통과시킴 | `handlers-unbound` 실패(`placed.ts:30` / `:77` 0번) |
| H2 끔 | `handlers-unbound` 실패(`again.ts:7`, `twice.ts:12` 등 0번) |
| H3: 생성자의 `return` 을 통과시킴 / `extends` 를 통과시킴 | `handlers-unbound` 실패(`made.ts:13`·`:18` / `:31` 0번) |
| H4 끔 | `handlers-unbound` 실패(`made.ts:51`·`:62` 0번) |
| H5 끔 | `handlers-heard` 실패(`service.ts:26` 0번) |
| H5: `new` 만 "만든다"로 셈 | `handlers-heard` 실패(값으로 넘긴 `Given` 에 거짓 경고) |
| 타입 오류가 있는 자리에도 빌드 진단 | `handlers-unbound` 실패(`placed.ts:22` 에 TS1240 과 netweave 가 함께) |
| N3 통합 끔(데코레이터를 듣기로 세지 않음) | `handlers-heard` 실패(`heard.deaf`, `heard.stray` 0번) |
| 결합을 생성자 본문 **앞**에 | `handlers-bound` 실패(Luau 가 다름), `handlers-play` 실패(`saw fire from Alice \| fire from Bob \| constructor body`), `studio-handlers-play` 실패(같은 단언, `RESULT FAIL`) |
| static 블록을 클래스의 첫 멤버로 | `handlers-bound` 실패(static 필드보다 앞에 붙는다) |
| 전달 함수가 첫 매개변수만 넘김 | `handlers-bound`·`handlers-compile` 실패: roblox-ts 의 재검사가 `TS2554 Expected 2 arguments, but got 1` |
| 데코레이터를 지우지 않음 | `handlers-bound`·`handlers-compile` 실패(`TS2304 Cannot find name 'listen'`: import 는 지워졌다) |
| `hand.ts` 의 결합 두 줄의 순서를 바꿈 | `handlers-bound` 실패(비교가 살아 있다) |
| 서술자를 `TypedPropertyDescriptor` 로(`macros.d.ts`) | `types` 실패(`handlers_reject.ts` 13 of 16: D3, D8, D10 이 조용함) |
| `macros.d.ts` 의 `export {}` 제거 | `transformer-contract` 실패("declares refused") |
| `MACROS` 에서 데코레이터를 뺌 | `transformer-contract` 실패("declares handle … listen"), `handlers-bound` 실패("is not a macro this version … compiles") |
| `handlers` 게임을 transformer 없이 빌드 | `handlers-compile` 실패("hud.luau imports the stub of the macros") |
| Studio place 의 tsconfig 에서 plugin 제거 | `studio-handlers-compile` 실패("b.client.luau imports the stub …") |
| Studio place 의 tsconfig 에서 `experimentalDecorators` 제거 | `studio-handlers-compile` 실패(rbxtsc 가 H0 한 줄, TS2318, TS1241 7개를 냄) |
| stub 이 오류 대신 빈 함수를 돌려줌(`macros.luau`) | `handlers-bare` 실패(stub 의 문구 대신 `combat:52: attempt to call a nil value`) |
| Studio place 의 서버가 `ready` 를 기다리지 않고 `new` | `studio-handlers-play` 실패("handled inside new" 단언: `constructor body` 뿐) |
| 설치본 런타임이 둘째 핸들러를 받아 줌(`node_modules` 의 `View.luau`) | `handlers-play` 실패("a second instance is refused by the runtime") |

계획의 "static 을 클래스 밖에"는 "static 블록을 맨 앞에"로 바꿨다: 밖에 두는 코드 경로가 없어 한 줄로 바꿀 수 없고, 밖에 두면 어떻게 되는지는
Phase 0 이 이미 쟀다.

**검사 묶음:** 69 → 80단계(`transformer-handlers-{bound,unbound,heard,compile,place,play,bare}`, `studio-handlers-{compile,place,play,race}`).
`-Jobs 8` 로 산출물(transformer out, 설치본 둘, 시험·소비자·Studio place 의 out/include, place, tarball)을 지운 상태에서 29.1초, 이어서 28.4초,
`-Serial` 은 114.1초. 모두 exit 0. 구현 전 같은 기계에서 69단계 37.9초(`-Jobs 8`)였는데 그때는 다른 워커가 기계를 함께 쓰고 있었다. 새 단계의
합은 병렬 안에서 약 30초(rbxtsc 7번: `bound` 4.5, `unbound` 두 번 6.6, `heard` 5.1, `handlers` 3.8, `handlers-bare` 3.3, `studio-handlers` 4.1초)이고,
전체 시간을 정하는 가장 긴 갈래는 그대로다.

**발견한 원본 결함·문서 모순:** 없음.

**계획과 달라진 곳**(모두 위에 적었다): 생성자가 없는 파생 클래스는 기반이 이름 하나일 때만 생성자를 써 준다(Phase 2). 가드 변이 도구를
`macros.d.ts` 까지 넓혔다(Phase 1). `tools/consumer.mjs` 를 건드렸다(D-9 의 표에 없던 파일, Studio place 의 단계 4개). H1 에 generator 를
더했다. 단계는 78이 아니라 80이다(Studio place 의 경쟁 순서, `handlers-bare`).

**남은 불확실성:**

- M2-S1 은 루프백까지만 확인했다. 엔진에서 `new` 안의 전달 시점과 `ready` → command 의 순서는 Studio 가 본다.
- 둘째 `new` 의 런타임 오류가 가리키는 **줄**은 여전히 보지 않았다(문구만 단언한다).
- H5 는 "클래스 밖의 값 참조가 없음"이다. 클래스를 컨테이너에 넘기기만 하고 아무도 만들지 않는 프로그램에는 말이 없다. 반대로 타입으로만
  쓰이는 클래스(`let c: Combat`)는 경고한다.
- H2 는 M1 이 추적하는 namespace 의 채널만 본다. 표에 spread 가 있거나 이름 없이 선언한 namespace 의 채널에 핸들러가 둘이면 런타임이 말한다.
  같은 클래스를 두 번 `new` 하는 것도 빌드는 모른다.
- 생성자가 없는 파생 클래스에 써 주는 `ConstructorParameters<typeof Base>` 는 기반 생성자가 오버로드거나 `protected` 면 재검사에서 틀릴 수
  있다. 그때는 다시 찍힌 줄의 TypeScript 오류가 나오고, 생성자를 직접 쓰면 풀린다. 그런 기반은 시험하지 않았다.
- 전달 함수의 매개변수 이름이 메서드의 것이라, 메서드 매개변수 이름이 예약어와 겹칠 일은 없지만(이미 TypeScript 가 받은 이름이다) 전역을
  가리는 이름(`print` 등)이면 생성 코드에서도 가린다. 전달 함수 본문은 그 이름들만 쓰므로 동작은 같다.
- flamework 등 다른 데코레이터·transformer 와 함께 쓰는 것은 돌려 보지 않았다. 게임 자신의 데코레이터 하나(`@tag`)가 남는 것만 확인했다.
- `rbxtsc -w`: 결합은 파일 하나 안의 변환이라 부분 컴파일과 무관하다고 보지만, watch 로는 돌려 보지 않았다.

구현 뒤 규모: transformer +427줄(`handlers.ts`)과 연결 +57/−28줄, 선언 +68줄, 시험 소스 약 1,440줄(타입 2파일 237, 픽스처 4개와 Studio
place 1,206), 도구 +278/−17줄.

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

2026-11-27 기준. M2-S1 은 같은 날 Studio 에서 확인했다.

| 항목 | 결과 |
|---|---|
| 검사 | `pwsh scripts/check.ps1` 80단계(M2 전 69). `-Jobs 8` 로 산출물을 지운 상태에서 29.1초, 이어서 28.4초. `-Serial` 114.1초. 모두 exit 0 |
| 데코레이터 | `@listen(view)`, `@handle(view)`(`@rbxts/netweave/macros`). 런타임·Luau 파일·`index.d.ts` 변경 없음. `experimentalDecorators: true` 필요 |
| 타입 테스트 | 거부 208건(M1 의 192 + 데코레이터 16), 허용 파일 진단 0. 가드 변이 88종 모두 알아챔(M1 82 + `macros.d.ts` 의 6) |
| 생성 코드 | 데코레이터 13개(받는 뷰 6종, static·인스턴스, 생성자 있는·없는·파생 클래스)의 Luau 260줄이 손으로 쓴 클래스와 같음 |
| 빌드 진단 시험 | H1 8건, H2 4건, H3 4건, H4 2건, TypeScript 가 먼저 거부하는 자리 6건(겹치는 빌드 진단 없음), H0 1건, 경고 4건(N3 3, H5 1)과 `unused` 설정 둘 |
| 재생 | `handlers` 단언 10개(static 은 로드 때, 기다리던 command 는 `new` 안에서 생성자 본문 뒤, 둘째 `new` 는 런타임 오류, 클라이언트의 늦은 `new` 에 replicate). transformer 없는 빌드는 세 쪽 모두 데코레이터 import 줄에서 stub 오류 |
| Studio place 루프백 | M2-S1 `tests/studio-handlers`: 단언 49개(서버 13, 클라이언트 18·18), 보통 순서와 지는 순서 모두 `[M2-S1] RESULT PASS` |
| 음성 대조 | 25건 모두 해당 단계가 실패하고, 되돌린 뒤 `git status -s`·diff 동일, `vendor --verify` 통과 |
| M2 전과 같은 출력 | M1 의 transformer 로 지은 `studio-macro`·`wire`·`generated` 의 Luau 24파일이 지금 것과 바이트 동일 |
| Studio | M2-S1 통과(2026-11-27, Test → Clients and Servers, 플레이어 2명): `[M2-S1] RESULT PASS`, 서버 13·클라이언트 18·18 통과, 서명 `1788217912` 가 루프백과 같다. 엔진에서도 static 메서드가 생성 전에 두 클라이언트를 듣고, 기다리던 command 가 `new` 안에서 생성자 본문 뒤에 처리되고, 둘째 인스턴스는 런타임이 거부했다 |

기준(§7)별 증거:

| # | 증거 |
|---|---|
| 1 | 80단계 exit 0. 병렬(산출물을 지운 상태와 이어서 두 번째)과 직렬. M1 의 69단계는 그대로 들어 있다 |
| 2 | `transformer-handlers-bound`: `server/decorated.luau`·`client/decorated.luau` 가 `hand.luau` 와 주석을 빼고 260줄 모두 같고, 결합은 서버 10·클라이언트 3 |
| 3 | 허용: `handlers_ok.ts` 가 D-6 의 6행을 모두 쓴다(진단 0). 거부: `handlers_reject.ts` 16건, 표시한 줄마다 진단 하나 |
| 4 | `transformer-handlers-unbound`: H1~H4 18건과 TypeScript 의 6건이 각각 한 번, 표시 없는 줄에는 없음. H0 은 같은 단계의 둘째 빌드. H5 는 `-heard` 의 경고 |
| 5 | `transformer-handlers-play`: 단언 10개. `studio-handlers-play`·`-race`: 같은 사실을 M2-S1 의 게임으로 |
| 6 | `transformer-handlers-bare`: server 는 `ServerScriptService.TS.combat:4`(`handle`), Alice·Bob 은 `TS.hud:3`(`listen`)에서 stub 의 문구로 멈춤 |
| 7 | `transformer-handlers-heard`: `heard.deaf`(N3d), `heard.stray`(N3c), `heard.shout`(N3b)만 경고. 데코레이터로 듣고 보내는 곳이 있는 7채널은 조용함 |
| 8 | M1 transformer 와의 직접 비교(24파일 동일, 한 번). 묶음에서는 `transformer-load`·`-generated`·`consumer-macro-signature` 가 그대로 통과 |

공유 파일을 실제로 건드린 곳(D-9):

| 파일 | 줄 | 무엇 |
|---|---|---|
| `packages/netweave-transformer/src/index.ts` | +16 −6 | 머리 주석 3줄, import 1줄, `Outcome.handlers` 2줄과 `NOTHING`, `applying` 의 2줄(`bind`), `wholeOf` 의 매개변수 1줄·`checkBindings` 1줄·`checkUnused` 인자, factory 의 `compileHandlers` 1줄과 진단·결과 합치기 |
| `tools/check-transformer.mjs` | +185 −0 | `STAGES` 앞의 한 덩어리(함수 9개)와 `STAGES` 끝의 7줄. 기존 함수는 고치지 않았다 |
| `scripts/check.ps1` | +15 −1 | `transformer-sizes` 앞의 `Add-Step` 11줄과 주석 3줄, 끝의 "not run" 줄에 place 이름 |
| `packages/netweave/index.d.ts` | 0 | 건드리지 않았다 |
| 목록 밖의 기존 파일 | — | `macros.ts` +36 −19(−19 는 대부분 schema 처리 블록을 `if` 안으로 들인 들여쓰기), `unused.ts` +5 −3, `macros.d.ts` +68(끝에 덧붙임), `tools/consumer.mjs` +45(상수 한 덩어리, 함수 한 덩어리, `STAGES` 끝의 4줄), `tools/check-types.mjs` +11 −6, `tools/mutate-types.mjs` +37 −11, `tests/types/tsconfig.json` +1, `.gitignore` +2, `README.md` +14 −1 |

미룬 일:

- 채널에서 핸들러 타입을 꺼내는 도우미 타입(`nw.Heard<…>`), 핸들러 모듈 자동 import(§9).
- 생성자가 없는 파생 클래스 가운데 기반이 제네릭·한정 이름인 경우에 생성자 써 주기(지금은 오류로 직접 쓰게 한다).
- H2 를 데코레이터 없는 직접 `listen` 둘에도, H5 를 "넘기기만 하고 만들지 않음"에도 넓히는 것. 지금은 따라갈 수 있는 것만 말한다.
- flamework 등 다른 transformer·데코레이터와 함께 쓰기, 표준 데코레이터(§4).
