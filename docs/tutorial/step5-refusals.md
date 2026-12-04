# Step 5: Read the refusals

**What you have at the end:** every refused packet accounted for: on the console, in an observer of
your own, and in a counter.

In Step 4 the server refused slot 7 and printed nothing. A policy's refusal is the one kind the
console does not print unless it is asked to.

## Ask the console

<!-- docs:file src/shared/settings.ts -->
```ts
import nw from "@rbxts/netweave";

// What the console prints for each kind of refusal. A policy's refusal is "off" unless it is set here.
// No file imports this module. The build makes every script load it before the modules that declare.
nw.configure({
	rules: { authorize: "warn" },
});
```

## Observe and count

<!-- docs:file src/server/refusals.server.ts -->
```ts
import nw from "@rbxts/netweave";

// An observer receives every refusal, whatever the console is set to print.
nw.observe(rejection => {
	print(`refused: ${rejection.channel} at ${rejection.stage}: ${rejection.reason}`);
});

// The counters keep counting after the console has gone quiet. Wait until there is something to count.
while (nw.diagnostics().total === 0) task.wait(1);
const refused = nw.diagnostics().channels.get("combat.equip")?.get("authorize");
print(`a policy has refused combat.equip ${refused?.count} time(s)`);
```

## Build it, and play

<!-- docs:run -->
```sh
npx rbxtsc
rojo build --output tutorial.rbxl
```

Open `tutorial.rbxl` again and press Play. Beside what it printed in Step 4, the server now prints

<!-- docs:play server -->
```text
refused: combat.equip at authorize: slot 7 is past the 3 this player owns
[netweave] combat.equip refused at authorize from ‹your name›: slot 7 is past the 3 this player owns
a policy has refused combat.equip 1 time(s)
```

The first line is the observer's. The second is netweave's own, which `settings.ts` turned on;
Studio shows it as a warning. The third is the counter. The client prints what it did before: the
reason is the server's, and the client is still told nothing.

## Details

The rest of this page is for looking things up. Step 6 does not depend on it.

### Stages

Every refusal names the stage that refused: `parse`, `budget`, `authorize`, `handler`, `queue`,
`send`, `protocol`, `query`, `direction` or `replicate`. `nw.configure` has a rule for each, and
[Settings and versions](../reference/configuration.md) lists them with what each reports and what
the console does by default. `authorize` is the only one that is off by default.

A rule is `"off"`, `"warn"` or `"error"`. It decides what the console prints and nothing else: a
refusal that is `"off"` is still refused, still reaches every observer and is still counted.
`"error"` adds a stack trace to the line.

### The console goes quiet

The console prints one channel and stage three times, and says on the third that further reports
are suppressed. The limit `repeatsPerDiagnostic` sets how many. Observers and counters are not
limited.

### The observer

`nw.observe` returns a function that detaches the observer. The observer is in addition to the
console: with a rule that prints, both lines appear, as above.

The record it is given is reused, so read what you need inside the observer. `rejection.player` is
absent on a client, and for a refusal that comes before the sender is known. `rejection.bytes`
is the size of the packet, counted from the channel id, so it is larger than the payload: 2 for the
one-byte `equip`.

A client can observe too. What it sees is its own, such as a query that got no answer.

### The counters

`nw.diagnostics()` returns `total`, `since`, and `channels`, which is counts by channel name and
then by stage. It is built each time it is read, so read it on a timer and not per packet.

A query that no handler answers is counted on the server at `queue`, once for each call. The
client that asked gets no value, and the reason `no handler is attached on the server`.

### Where `nw.configure` goes

In a module of its own that calls it at the top level, as `settings.ts` does. The build makes every
script load that module before every module that declares, because limits are read when a channel
is built. A project may have one such module for both sides, one under `src/server` and one under
`src/client`. In a script, or in a module that also declares, the build stops with an error;
[Build errors and warnings](../reference/build-diagnostics.md) has the messages.

What is in force can be read back:

<!-- docs:excerpt tests/docs/types/step5_ok.ts -->
```ts
// What is in force, and every rule with its setting, its default and what it reports.
print(nw.config.snapshot().rules.authorize);
for (const row of nw.config.describe()) print(row.rule, row.severity, row.default, row.summary);
```

An observer written as a function of its own names the type of what it is given:

<!-- docs:excerpt tests/docs/types/step5_ok.ts -->
```ts
// An observer written on its own names the type of what it is given.
function logRefusal(rejection: nw.Rejection) {
	const stage: nw.Stage = rejection.stage;
	print(`${rejection.channel} ${stage} ${rejection.player?.Name} ${rejection.reason} ${rejection.bytes}`);
}

// `observe` returns the function that detaches the observer.
export const stop = nw.observe(logRefusal);
```

### What does not compile

<!-- docs:excerpt tests/docs/types/step5_reject.ts -->
```ts
// A rule or a limit that does not exist.
nw.configure({ rules: { authorise: "warn" } }); // error: nw.configure: no such rule `authorise`.
nw.configure({ limits: { queueSize: 512 } }); // error: nw.configure: no such limit `queueSize`.

// A severity that is not one of the three.
nw.configure({ rules: { authorize: "loud" } }); // error: Type '"loud"' is not assignable to type 'Severity
```

**Next:** [Step 6: Replicate a store](step6-replicate.md)
