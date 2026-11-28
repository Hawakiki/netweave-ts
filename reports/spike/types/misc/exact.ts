// 변수로 넘긴 스펙의 오타 키까지 막는 '정확한 키' 변형과, async 막기 변형 비교
import nw, { types as t } from "@rbxts/netweave";
const allow = nw.policy(() => () => nw.allow());

type AnyType = nw.Type<any>;
type Exact<S, A> = S & { readonly [K in Exclude<keyof S, keyof A>]: never };
declare function signalExact<S extends nw.LooseSpec<AnyType>>(spec: Exact<S, nw.LooseSpec<AnyType>>): nw.PayloadOf<S["data"]>;
const typo = { data: t.struct({ x: t.u8 }), rate: 1, authorise: 1 };
// @ts-expect-error E1 변수로 넘겨도 오타 키가 막힌다
signalExact(typo);
// @ts-expect-error E2 인라인도
signalExact({ data: t.struct({ x: t.u8 }), rate: 1, authorise: 1 });
const payload: { x: number } = signalExact({ data: t.struct({ x: t.u8 }), rate: 1 });
print(payload.x);

// 인라인 정책 추론이 exact 형태에서도 살아남는가 (command 는 authorize 가 data 에 의존)
declare function commandExact<D extends AnyType, S extends nw.CommandSpec<D>>(spec: S & { readonly data: D }): nw.PayloadOf<D>;
commandExact({ data: t.struct({ x: t.u8 }), rate: 1, authorize: allow });
// @ts-expect-error E3 이 형태에서는 인라인 정책의 shot 이 unknown/any 로 무너진다
commandExact({ data: t.struct({ x: t.u8 }), rate: 1, authorize: nw.policy(() => (_c, shot) => (shot.x > 1 ? nw.allow() : nw.deny(""))) });

// async 막기: () => undefined 변형은 표현식 본문을 깨뜨린다
declare function listenU(handler: (v: number) => undefined): void;
listenU((v) => {
	print(v);
});
const seen = new Array<number>();
// @ts-expect-error E4
listenU((v) => seen.push(v));
// @ts-expect-error E5
listenU(async (v) => {
	print(v);
});
// 그냥 void 는 async 를 받아 버린다
declare function listenV(handler: (v: number) => void): void;
listenV(async (v) => {
	print(v);
});

// 순서: authorize 를 data 앞에 써도 추론되는가
export const reordered = nw.command({ authorize: nw.policy(() => (_c, shot) => (shot.x > 1 ? nw.allow() : nw.deny(""))), rate: 1, data: t.struct({ x: t.u8 }) });
// nw.all 안의 인라인 정책은?
export const inAll = nw.command({
	data: t.struct({ x: t.u8 }),
	rate: 1,
	// @ts-expect-error E6 nw.all 안의 주석 없는 인라인 정책은 payload 를 추론하지 못한다
	authorize: nw.all(allow, nw.policy(() => (_c, shot) => (shot.x > 1 ? nw.allow() : nw.deny("")))),
});
// Luau 의 any 정책: nw.all 에서 원본은 네임스페이스 전체를 무너뜨린다
const anyPolicy = nw.policy(() => (_c: nw.Ctx, _r: any) => nw.allow());
export const withAny = nw.namespace("withAny", {
	a: nw.command({ data: t.struct({ x: t.u8 }), rate: 1, authorize: nw.all(allow, anyPolicy) }),
	b: nw.command({ data: t.struct({ y: t.u8 }), rate: 1, authorize: allow }),
});
withAny.server.a.listen((_c, v) => {
	// @ts-expect-error E7 any 가 새지 않는다
	print(v.nope);
});
// 나쁜 채널 하나가 형제 채널의 타입을 무너뜨리는가
export const broken = nw.namespace("broken", {
	// @ts-expect-error E8 rate 없음
	bad: nw.command({ data: t.struct({ x: t.u8 }), authorize: allow }),
	good: nw.command({ data: t.struct({ y: t.u8 }), rate: 1, authorize: allow }),
});
broken.server.good.listen((_c, v) => print(v.y));
