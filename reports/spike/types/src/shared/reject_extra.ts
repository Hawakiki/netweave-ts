// luau/tests/probe.luau 의 P1-P28 을 TS 로. 원본 분석기가 침묵한 것이 TS 에서 잡히는지.
import nw, { types as t } from "@rbxts/netweave";
const X = t.struct({ x: t.u8 });
const allow = nw.policy(() => () => nw.allow());
const other = nw.policy(() => (_ctx: nw.Ctx, r: { y: string }) => (r.y === "a" ? nw.allow() : nw.deny("x")));
const any = nw.store.of(new Map<number, { x: number }>());

// @ts-expect-error P1 다른 페이로드의 정책
export const p1 = nw.command({ data: X, rate: 1, authorize: other });
// @ts-expect-error P2
export const p2 = nw.command({ data: X, rate: 1, authorize: 5 });
// @ts-expect-error P3
export const p3 = nw.replicate({ subject: t.u16, data: X, audience: nw.audience.everyone, store: {} });
// @ts-expect-error P4
export const p4 = nw.replicate({ subject: t.u16, data: X, audience: nw.audience.everyone, store: nw.store.of(new Map<number, { y: string }>()) });
// @ts-expect-error P5
export const p5 = nw.query({ args: t.u8, returns: t.optional(t.u8), rate: 1, timeout: 1, authorize: allow });
// @ts-expect-error P6
export const p6 = t.map(X, t.u8);
// @ts-expect-error P6b
export const p6b = t.map(t.vector3, t.u8);
// @ts-expect-error P7
export const p7: nw.Type<number | undefined> = t.optional(t.optional(t.u8));
// @ts-expect-error P8
export const p8: nw.Type<(number | undefined)[]> = t.array(t.optional(t.u8));
// @ts-expect-error P8b struct 안에서도
export const p8b = t.struct({ a: t.array(t.optional(t.u8)) });
// @ts-expect-error P9
nw.configure({ rules: { parse: "loud" } });
// @ts-expect-error P10
export const p10 = t.string(0, 5, { charset: "a", pattern: "b" });
// @ts-expect-error P11
export const p11 = t.string(0, 5, { utf: true });
// @ts-expect-error P12
export const p12 = t.enum(["a", "b"]);
const ns = nw.namespace("p", {
	num: nw.signal({ data: t.u8, rate: 1 }),
	cmd: nw.command({ data: X, rate: 1, authorize: allow }),
	st: nw.state({ data: X, audience: nw.audience.owner }),
	rep: nw.replicate({ subject: t.u16, data: X, audience: nw.audience.everyone, store: any }),
	get: nw.query({ args: t.u8, returns: t.struct({ a: t.u8 }), rate: 1, timeout: 1, authorize: allow }),
});
function needs(_n: nw.Trusted<number>) {}
ns.server.num.listen((_ctx, n) => {
	// @ts-expect-error P13 스칼라 Untrusted
	needs(n);
});
function give(_r: nw.Trusted<{ x: number }>) {}
// @ts-expect-error P14 문자열 키 위조
give({ x: 1, __nwTrusted: true });
export function launder(u: nw.Untrusted<{ x: number }>) {
	// @ts-expect-error P15
	nw.validate(X, u);
}
// @ts-expect-error P16
ns.client.cmd.send({ x: 1, extra: 2 });
// @ts-expect-error P17
ns.client.cmd.send({ x: "1" });
ns.client.rep.listen((_id, v) => {
	// @ts-expect-error P18 제거 시 undefined
	print(v.x);
	if (v !== undefined) {
		// @ts-expect-error P19 얼린 값에 쓰기
		v.x = 3;
	}
});
ns.server.cmd.listen((ctx) => {
	// @ts-expect-error P20
	ctx.channel = "x";
});
// @ts-expect-error P21
export const p21 = nw.policy(() => () => true);
// P22 rate 음수/inf: 막지 못한다 (런타임)
export const p22 = nw.signal({ data: t.u8, rate: math.huge });
// P23 미리 만든 변수로 오타 키: 막지 못한다 (런타임도 무시한다)
const spec = { data: t.u8, rate: 1, authorise: 1 };
export const p23 = nw.signal(spec);
// P23b 미리 만든 변수라도 '다른 클래스의 키'는 막는다
const spec2 = { data: t.u8, rate: 1, authorize: allow };
// @ts-expect-error P23b
export const p23b = nw.signal(spec2);
// P24 publish subject 는 unknown 그대로
ns.server.st.publish("nobody", { x: 1 });
// @ts-expect-error P25
export const p25 = nw.deny();
// @ts-expect-error P26a
export const p26a = t.enum({});
// @ts-expect-error P26b
export const p26b = t.struct({});
// @ts-expect-error P26c
export const p26c = t.union({});
// @ts-expect-error P27
ns.server.get.handle(() => ({ b: 1 }));
const [ans] = ns.client.get.invoke(1);
// @ts-expect-error P28
print(ans.a);
// @ts-expect-error P30 async 핸들러
ns.server.cmd.listen(async (_ctx, v) => print(v.x));
// @ts-expect-error P31 async 정책
export const p31 = nw.policy(() => async () => nw.allow());
// @ts-expect-error P32 async query 핸들러
ns.server.get.handle(async () => ({ a: 1 }));
// @ts-expect-error P33 인라인 정책의 payload 가 any 가 아님
export const p33 = nw.command({ data: X, rate: 1, authorize: nw.policy(() => (_ctx, shot) => (shot.nope ? nw.allow() : nw.deny(""))) });
// @ts-expect-error P34 서로 안 맞는 정책 합성은 교집합을 요구한다
export const p34 = nw.command({ data: X, rate: 1, authorize: nw.all(nw.policy(() => (_c: nw.Ctx, r: { x: number }) => nw.allow(r)), other) });
// @ts-expect-error P35 서버가 unionpayload 태그 오타
export const p35: nw.PayloadOf<typeof u> = { tag: "mov", value: 1 };
const u = t.union({ move: t.u8, wait: t.boolean });
// @ts-expect-error P36 없는 클래스 이름
export const p36 = t.instance("Sond");
// @ts-expect-error P37 nw.all() 빈 호출
export const p37 = nw.all();
// P38 초과 요소 있는 Ctx 구조분해는 자유
ns.server.cmd.listen(({ player }) => print(player.Name));
// P39 표현식 본문 핸들러(비동기 아님)는 그대로 된다
const seen = new Array<number>();
ns.server.cmd.listen((_ctx, v) => seen.push(v.x));
// P40 broadcast 를 유니언 scope 로 속이기
const scope: nw.Audience = nw.audience.owner;
const loose = nw.namespace("loose", { e: nw.event({ data: X, audience: scope }) });
// @ts-expect-error P40
loose.server.e.broadcast({ x: 1 });
// P41 any 로 우회하면 뚫린다 (원본과 동일: 런타임 검사 몫)
export const p41 = nw.signal({ data: t.u8, rate: 1, authorize: allow } as never);
