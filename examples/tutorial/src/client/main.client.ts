import { combat } from "shared/net";

// What the server answers an `equip` with arrives here.
combat.client.loadout.listen(loadout => {
	print(`equipped primary ${loadout.primary}`);
});

// Slot 1 is inside the schema's range and the policy allows it, so the server answers.
combat.client.equip.send({ slot: 1 });

// Slot 7 is inside the schema's range, and the policy denies it on the server. Nothing comes back.
combat.client.equip.send({ slot: 7 });

// Slot 12 is outside the schema's range, so `send` raises here, before anything is sent.
const [sent, problem] = pcall(() => combat.client.equip.send({ slot: 12 }));
print(`slot 12 was ${sent ? "sent" : `not sent: ${problem}`}`);
