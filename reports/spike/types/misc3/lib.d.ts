import nw from "@rbxts/netweave";
export interface Types { readonly u8: nw.Ranged<number>; readonly struct: nw.Types["struct"] }
export const types: Types;
export namespace types { export type PayloadOf<D extends nw.Type<any>> = nw.PayloadOf<D>; export type Trusted<T> = nw.Trusted<T>; }
interface Policy2<T, C extends object> extends nw.Configured<T> { (config: C): nw.Configured<T> }
export function policy<T = unknown, C extends object = {}>(factory: (config: Partial<C>) => nw.Check<T> | LuaTuple<[nw.Check<T>, () => void]>): Policy2<T, C>;
// 파일 기반 선언(타입 인자)과 대안 enum 표기
export function enumOf<const V extends string>(...variants: V[]): nw.Type<V>;
// 깊은 오염 브랜드
export type Deep<T> = T extends string | number | boolean ? T & nw.UntrustedMark : T extends Instance | Vector3 | CFrame ? T & nw.UntrustedMark : T extends ReadonlyArray<infer E> ? Deep<E>[] & nw.UntrustedMark : { [K in keyof T]: Deep<T[K]> } & nw.UntrustedMark;
