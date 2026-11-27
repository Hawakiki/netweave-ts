import nw from "@rbxts/netweave";

// An observer receives every refusal, whatever the console is set to print.
nw.observe(rejection => {
	print(`refused: ${rejection.channel} at ${rejection.stage}: ${rejection.reason}`);
});

// The counters keep counting after the console has gone quiet. Wait until there is something to count.
while (nw.diagnostics().total === 0) task.wait(1);
const refused = nw.diagnostics().channels.get("combat.equip")?.get("authorize");
print(`a policy has refused combat.equip ${refused?.count} time(s)`);
