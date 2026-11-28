// 브랜드된 배열/맵/세트/문자열/데이터타입을 rbxtsc 가 제대로 방출하는가
import nw, { types as t } from "@rbxts/netweave";
const allow = nw.policy(() => () => nw.allow());
export const ns = nw.namespace("shapes", {
	list: nw.command({ data: t.array(t.u8), rate: 1, authorize: allow }),
	dict: nw.command({ data: t.map(t.string, t.u8), rate: 1, authorize: allow }),
	bag: nw.command({ data: t.set(t.u16), rate: 1, authorize: allow }),
	text: nw.command({ data: t.string, rate: 1, authorize: allow }),
	vec: nw.command({ data: t.vector3, rate: 1, authorize: allow }),
	num: nw.command({ data: t.u8, rate: 1, authorize: allow }),
	flag: nw.command({ data: t.boolean, rate: 1, authorize: allow }),
	part: nw.command({ data: t.instance("BasePart"), rate: 1, authorize: allow }),
	bytes: nw.command({ data: t.buffer, rate: 1, authorize: allow }),
	act: nw.command({ data: t.union({ move: t.struct({ x: t.u8 }), wait: t.u8 }), rate: 1, authorize: allow }),
});
ns.server.list.listen((_c, v) => {
	for (const x of v) print(x + 1);
	print(v.size(), v[0], v.map((x) => x * 2), [...v]);
	const [first] = v;
	print(first);
});
ns.server.dict.listen((_c, v) => {
	for (const [k, x] of v) print(k, x);
	print(v.get("a"), v.size(), v.has("b"));
});
ns.server.bag.listen((_c, v) => {
	for (const x of v) print(x);
	print(v.has(3), v.size());
});
ns.server.text.listen((_c, v) => print(v.size(), v + "!", `${v}`, v.upper(), v === "a"));
ns.server.vec.listen((_c, v) => print(v.add(Vector3.one).Magnitude, v.mul(2), v.X));
ns.server.num.listen((_c, v) => {
	print(v + 1, v * 2, -v, v > 3, v === 4, math.floor(v), `${v}`);
	if (v) print("truthy");
	const m = new Map<number, string>();
	m.set(v, "x");
	const arr = [1, 2, 3];
	print(arr[v]);
});
ns.server.flag.listen((_c, v) => {
	if (v) print("on");
	else print("off");
});
ns.server.part.listen((_c, v) => print(v.Position, v.IsA("Part")));
ns.server.bytes.listen((_c, v) => print(buffer.len(v)));
ns.server.act.listen((_c, v) => {
	if (v.tag === "move") print(v.value.x);
	else print(v.value + 1);
	switch (v.tag) {
		case "move":
			return print(v.value.x);
		case "wait":
			return print(v.value);
	}
});
