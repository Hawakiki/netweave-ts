import nw from "@rbxts/netweave";
import { types as t, policy, enumOf, Deep } from "./lib";
const S = t.struct({ a: t.u8 });
export type P = t.PayloadOf<typeof S>;
export const v: P = { a: 1 };
const owns = policy((config: { slots?: number }) => (_c: nw.Ctx, r: { x: number }) => (r.x < (config.slots ?? 3) ? nw.allow() : nw.deny("")));
owns({ slots: 3 });
// @ts-expect-error 설정 오타
owns({ slot: 3 });
const w = enumOf("primary", "secondary");
export const wv: nw.PayloadOf<typeof w> = "primary";
// @ts-expect-error
export const wx: nw.PayloadOf<typeof w> = "x";
declare const tainted: Deep<{ amount: number; name: string }>;
function give(_n: nw.Trusted<number>) {}
function plain(_n: number) {}
plain(tainted.amount); // 무주석 함수는 통과(원본과 같은 한계)
// @ts-expect-error 필드까지 오염 전파
give(tainted.amount);
export const sum = tainted.amount + 1; // 산술하면 오염은 사라진다
// 원본 stage 다중 반환의 대안(객체 반환)
