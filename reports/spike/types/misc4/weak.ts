import nw, { types as t } from "@rbxts/netweave";
const allow = nw.policy(() => () => nw.allow());
const ns = nw.namespace("w", {
	fire: nw.command({ data: t.struct({ x: t.u8, y: t.u8 }), rate: 1, authorize: allow }),
	sig: nw.signal({ data: t.struct({ x: t.u8 }), rate: 1 }),
	rep: nw.replicate({ subject: t.u16, data: t.struct({ hp: t.u8, bag: t.array(t.u8) }), audience: nw.audience.everyone, store: nw.store.of(new Map<number, { hp: number; bag: number[] }>()) }),
});
// W1 메서드 bivariance: 필드가 더 필요한 Sender 를 덜 필요한 Sender 로
const w1: nw.Sender<{ x: number }> = ns.client.fire;
w1.send({ x: 1 });
// W2 readonly 별칭
const w2: { rate?: number } = ns.channels.fire;
w2.rate = 1e9;
// W3 얼린 값을 가변 파라미터로
function mutate(p: { hp: number }) { p.hp = 0; }
function mutateBag(b: number[]) { b.push(1); }
ns.client.rep.listen((_s, v) => {
	if (v === undefined) return;
	mutate(v);
	mutateBag(v.bag);
});
// W4 signal 의 Inbound 를 Trusted 로 보기 (메서드 bivariance 로 세탁)
const w4: nw.Inbound<nw.Trusted<{ x: number }>> = ns.server.sig;
w4.listen((_c, v) => { const tr: nw.Trusted<{ x: number }> = v; print(tr.x); });
// 대조: 변성 표시를 단 뷰
interface Sender2<in T> { send(value: T): void }
interface Inbound2<out V> { listen(handler: (v: V) => void): void }
declare const s2: Sender2<{ x: number; y: number }>;
const w5: Sender2<{ x: number }> = s2;
declare const i2: Inbound2<nw.Untrusted<{ x: number }>>;
const w6: Inbound2<nw.Trusted<{ x: number }>> = i2;
print(w5, w6);
