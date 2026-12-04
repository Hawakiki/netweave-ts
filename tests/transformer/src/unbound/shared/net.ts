import nw, { types as t } from "@rbxts/netweave";

/*
	A channel for every decorator of this fixture, so that the only channels with two handlers are the
	ones twice.ts gives two (PLAN-M2 H2).
*/
const one = () => nw.signal({ data: t.u8, rate: 1 });

export const net = nw.namespace("unbound", {
	a: one(),
	b: one(),
	c: one(),
	d: one(),
	e: one(),
	f: one(),
	g: one(),
	h: one(),
	i: one(),
	j: one(),
	k: one(),
	l: one(),
	m: one(),
	n: one(),
	o: one(),
	p: one(),
	q: one(),
	r: one(),
	s: one(),
	u: one(),
	v: one(),
	w: one(),
	x: one(),
	y: one(),
	z: one(),
	three: one(),
});
