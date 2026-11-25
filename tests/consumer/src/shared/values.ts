import type { Everything, Profile } from "shared/schemas";

/* Built from the same arguments on both sides, so what arrives can be compared with what was sent. */
export function everything(): Everything {
	return {
		u8: 255,
		u8In: 10,
		u16: 65535,
		u32: 4294967295,
		u53: 9007199254740992,
		i8: -128,
		i16: -300,
		i32: -2147483648,
		i53: -9007199254740992,
		f32: -12.5,
		f64: 0.1,
		steps: 0.75,
		flag: false,
		text: "",
		bounded: "sixteen bytes ok",
		utf8: "한글",
		charset: "a_1",
		pattern: "b7",
		blob: buffer.fromstring("\0\xff\x01"),
		blobIn: buffer.fromstring(""),
		flat: new Vector2(1.5, -2),
		flatIn: new Vector2(-1024, 7),
		point: new Vector3(1, 2.5, -3),
		pointIn: new Vector3(100, -200, 300),
		facing: new Vector3(0, -1, 0),
		facingIn: new Vector3(1, 0, 0),
		frame: new CFrame(1, 2, 3).mul(CFrame.fromAxisAngle(new Vector3(0, 1, 0), 1)),
		frameIn: new CFrame(-4, 5, 6).mul(CFrame.fromAxisAngle(new Vector3(1, 0, 0), -2)),
		color: Color3.fromRGB(255, 0, 51),
		mode: "secondary",
		version: "v1",
		answer: 42,
		yes: true,
		present: 9,
		fallback: 5,
		fallbackSent: "sent",
		fixed: [1, 2, 3],
		sparse: [4, undefined, 6],
		list: ["a", "", "c"],
		loose: [],
		scores: new Map([
			["red", 3],
			["blue", 0],
		]),
		byMode: new Map([["primary", { ammo: 30 }]]),
		tags: new Set(["x", "y"]),
		ids: new Set([1, 65535]),
		nested: { inner: { depth: 1 } },
		act: { tag: "say", value: { words: "hello", loud: true } },
		onlyAct: { tag: "only", value: 5 },
		onlyMode: "only",
	};
}

export function profile(): Profile {
	return {
		hp: 100,
		gold: 500,
		bag: new Map([
			["potion", 2],
			["arrow", 40],
		]),
		perks: new Set(["swift"]),
		slots: [1, 2],
	};
}
