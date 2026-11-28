import nw, { types as t } from "@rbxts/netweave";

const allow = nw.policy(() => () => nw.allow());
export const ShotSchema = t.struct({ origin: t.vector3, direction: t.unitVector3, seq: t.u16 });
export type Shot = nw.PayloadOf<typeof ShotSchema>;

export const nearCharacter = nw.policy((config: { maxStuds?: number }) => {
	const maxStuds = config.maxStuds ?? 8;
	return (ctx: nw.Ctx, shot: Shot) => {
		const root = ctx.character?.PrimaryPart;
		if (!root) return nw.deny("no character");
		return shot.origin.sub(root.Position).Magnitude > maxStuds ? nw.deny("origin detached") : nw.allow(shot);
	};
});

export const combat = nw.namespace("combat", {
	fireWeapon: nw.command({ data: ShotSchema, rate: 20, authorize: nw.all(allow, nearCharacter({ maxStuds: 12 })) }),
	aim: nw.intent({ data: t.struct({ pitch: t.f32(-90, 90), yaw: t.f32(-180, 180) }), rate: 60 }),
	openedMenu: nw.signal({ data: t.struct({ screen: t.u8(0, 8) }), rate: 2 }),
	getLoadout: nw.query({ args: t.u8(0, 2), returns: t.struct({ primary: t.u16, secondary: t.u16 }), rate: 2, timeout: 5, authorize: allow }),
	playerState: nw.state({ data: t.struct({ entityId: t.u16, grounded: t.boolean }), audience: nw.audience.nearby(120) }),
	roundOver: nw.event({ data: t.struct({ winner: t.u16 }), audience: nw.audience.everyone }),
});
