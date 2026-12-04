[English](README.md) | 한국어

<p align="center"><img src="docs/assets/logo.svg" width="96" alt="netweave"></p>

<h1 align="center">netweave-ts</h1>

[netweave](https://github.com/Hawakiki/netweave)는 Luau 로 쓴 Roblox 네트워킹 라이브러리다. 채널은 한 번 선언하고, 그
선언에 페이로드, 보내는 빈도, 보낼 수 있는 사람을 적는다. 양쪽의 타입은 이 선언에서 나온다. 이 저장소는 netweave 를
roblox-ts 에서 쓰게 하는 패키지 두 개다. 하나는 TypeScript 타입을 붙인 라이브러리이고, 다른 하나는 roblox-ts 빌드 안에서
도는 transformer 다.

먼저 써 보려면: [빠른 시작](#빠른-시작).

## 왜 쓰나

- 서버에서 `command` 의 핸들러는 채널의 스키마에 맞고, 보낸 사람의 빈도 안에 들어왔고, 정책이 허락한 패킷에만 불린다.
  값은 `nw.Trusted<T>` 로 받는다. `rate` 나 `authorize` 없이 선언한 `command` 는 타입 오류다.
- 클라이언트의 `send` 와 서버의 핸들러는 같은 선언에서 타입을 받는다.
- 거부된 패킷은 오류를 내지 않는다. 채널, 플레이어, 단계, 이유를 담은 기록이 되고, `nw.observe` 에 준 함수가 그 기록을
  받으며 `nw.diagnostics()` 가 개수를 센다.
- 한쪽이 불러올 수 없는 곳에 선언한 namespace, 패킷 하나보다 커질 수 있는 unreliable 채널, 한 채널에 붙은 두 핸들러가
  있으면 빌드가 멈춘다.

그 대신 빌드에는 정해진 버전의 roblox-ts 와 TypeScript, transformer, 그리고 꺼 둔 `"incremental"` 이 필요하다.

## 실수하면 이렇게 보인다

`aim` 을 unreliable 로 선언했고, 그 `text` 는 상한이 없는 `string` 이다. 빌드는 멈추고, 무엇이 바이트를 차지하는지와
들어가는 가장 큰 상한을 출력한다:

<!-- docs:build tests/docs/build/oversize -->
```text
src/shared/net.ts:5:2 - error TS netweave: combat.aim is unreliable and a value of it can be 65544 bytes on the wire, over the 908 an unreliable packet may be. netweave does not send a packet over the limit
  text     string, no upper bound   up to 65537
  target   nw.u16                   2
  frame                             5
  text fits up to nw.Str<0, 900>, which makes the packet 908 bytes; or leave unreliable out
  see https://github.com/Hawakiki/netweave-ts/blob/v0.1.2/docs/reference/build-diagnostics.md#unreliable-size

5  aim: nw.intent({ data: schema<{ text: string; target: nw.u16 }>(), rate: 20, unreliable: true }),
   ~~~
```

빌드가 내는 오류와 경고 전부와 각각 고치는 방법은 [빌드 오류와 경고](docs/reference/build-diagnostics.md)에 있다.

## 패키지

| 패키지 | 내용 | 설치 |
|---|---|---|
| [`@rbxts/netweave`](https://www.npmjs.com/package/@rbxts/netweave) | 게임에서 도는 netweave 의 Luau 와 그 타입 | dependency |
| [`rbxts-transformer-netweave`](https://www.npmjs.com/package/rbxts-transformer-netweave) | roblox-ts transformer. 페이로드 타입을 스키마로, 핸들러 메서드를 `listen`·`handle` 호출로 바꾸고, 모든 스크립트에서 선언을 먼저 불러오며, 실수를 빌드 때 알린다 | dev dependency |

두 패키지는 같은 버전으로 나온다. minor 버전이 같은 둘을 설치한다(0.1.x 와 0.1.x).

## 빠른 시작

빈 폴더에서:

<!-- docs:excerpt docs/tutorial/step1-install.md -->
```sh
npm init -y
npm install --save-dev --save-exact roblox-ts@3.0.0 @rbxts/compiler-types@3.0.0-types.0 @rbxts/types@1.0.963
npm install @rbxts/netweave
npm install --save-dev rbxts-transformer-netweave
```

`tsconfig.json` 에 roblox-ts 가 요구하는 옵션을 [튜토리얼 1단계](docs/tutorial/step1-install.md#tsconfigjson)대로
쓴다. 그다음 transformer 가 `plugins` 와 `experimentalDecorators` 를 넣는다. `plugins` 는 transformer 를 돌리고,
`experimentalDecorators` 는 `@listen` 에 필요하다:

<!-- docs:excerpt docs/tutorial/step1-install.md -->
```sh
npx rbxts-transformer-netweave init
```

roblox-ts 프로젝트가 이미 있으면, 예를 들어 `npm create roblox-ts` 로 만들었다면, 그 폴더에서:

<!-- docs:excerpt docs/tutorial/step1-install.md -->
```sh
npm install @rbxts/netweave
npm install --save-dev rbxts-transformer-netweave
npx rbxts-transformer-netweave init
```

`init` 은 `"incremental"` 도 끄고, transformer 가 돌 수 없는 버전의 패키지가 있으면 그것을 설치할 `npm install` 명령을
출력한다.

채널은 서버와 클라이언트가 모두 불러오는 모듈 `src/shared/net.ts` 에 선언한다. `mayEquip` 은 정책이고,
[튜토리얼 3단계](docs/tutorial/step3-policies.md)에서 쓴다.

<!-- docs:excerpt examples/tutorial/src/shared/net.ts -->
```ts
import nw from "@rbxts/netweave";
import { schema } from "@rbxts/netweave/macros";
import { mayEquip } from "shared/policies";

// What each channel carries, written as a type. `nw.u8<0, 9>` is a whole number from 0 to 9, sent as one byte.
export interface Equip {
	slot: nw.u8<0, 9>;
}

export interface Loadout {
	primary: nw.u16;
}

// A namespace holds channels. The server and the clients both load this module, so both declare the same ones.
export const combat = nw.namespace("combat", {
	// A command goes from a client to the server and changes what the server holds, so it needs a rate and a policy.
	equip: nw.command({
		data: schema<Equip>(), // the build turns the type into a schema
		rate: 5, // one player may send it five times a second
		authorize: mayEquip, // who may send it
	}),

	// An event goes from the server to clients. `owner` sends it only to the player it is published for.
	loadout: nw.event({
		data: schema<Loadout>(),
		audience: nw.audience.owner,
	}),
});
```

서버는 `equip` 을 메서드로 받고 답한다. 서버 스크립트에서 `new Loadouts()` 를 하면 받기 시작한다.

<!-- docs:excerpt examples/tutorial/src/server/loadouts.ts -->
```ts
import nw from "@rbxts/netweave";
import { listen } from "@rbxts/netweave/macros";
import { combat, Equip } from "shared/net";

export class Loadouts {
	// The slot each player has equipped. Only the handler below writes to it.
	private readonly slots = new Map<Player, number>();

	// @listen makes this method the handler of `equip`. It starts receiving when the game does `new Loadouts()`.
	@listen(combat.server.equip)
	private equip(ctx: nw.Ctx, chosen: nw.Trusted<Equip>) {
		// `ctx.player` is who sent it. `chosen` is Trusted: it fits the schema, came inside the rate, and the policy allowed it.
		this.slots.set(ctx.player, chosen.slot);
		print(`${ctx.player.Name} equipped slot ${chosen.slot}`);

		// The answer. `loadout` goes to the owner of what it is published for, so this reaches the sender only.
		combat.server.loadout.publish(ctx.player, { primary: 100 + chosen.slot });
	}
}
```

클라이언트는 보내고, 답을 듣는다:

<!-- docs:excerpt examples/tutorial/src/client/main.client.ts -->
```ts
import { combat } from "shared/net";

// What the server answers an `equip` with arrives here.
combat.client.loadout.listen(loadout => {
	print(`equipped primary ${loadout.primary}`);
});

// Slot 1 is inside the schema's range and the policy allows it, so the server answers.
combat.client.equip.send({ slot: 1 });
```

나머지 설정(`tsconfig.json` 전체, Rojo 프로젝트, 폴더 구성)은 [튜토리얼 1단계](docs/tutorial/step1-install.md)에 있다.
[튜토리얼](docs/tutorial/README.md)은 거기서부터 이 게임을 한 단계씩 만들고, 완성된 프로젝트는
[`examples/tutorial`](examples/tutorial)이다. 문서는 영어로만 있다.

## 문서

- [튜토리얼](docs/tutorial/README.md): 빈 폴더에서 시작하는 아홉 단계, 플레이어 두 명이 하는 거래 예제, Luau 튜토리얼의
  실수 모음
- [레퍼런스](docs/reference/README.md): 타입 어휘, 빌드 오류와 경고, 설정과 버전, 알려진 제약
- [Luau 에서 옮겨 오는 사람에게](docs/from-luau.md)

## 상태

버전 0.1.3. `@rbxts/netweave` 에 든 netweave 는 커밋 [`d9f6185`](https://github.com/Hawakiki/netweave/tree/d9f6185)에
패치 둘([netweave#10](https://github.com/Hawakiki/netweave/issues/10),
[netweave#15](https://github.com/Hawakiki/netweave/issues/15) 수정)을 더한 것이다. 아직 안 되는 것은
[알려진 제약](docs/reference/limitations.md)에 있다.

## 라이선스

MIT([`LICENSE`](LICENSE)). `packages/netweave/src` 의 Luau 는 netweave 의 것이고 라이선스가 같다.

이 저장소를 고치려면: [`docs/development.md`](docs/development.md)(한국어).
