# Tutorial

netweave for roblox-ts, in nine steps, from an empty folder to a game that uses every class of
channel. The steps follow [the Luau tutorial of netweave](https://github.com/Hawakiki/netweave/tree/d478226/docs/tutorial),
title for title, so that the two can be read side by side.

1. [Install, and set up the build](step1-install.md)
2. [Declare a namespace](step2-declare.md)
3. [Write a policy](step3-policies.md)
4. [Send, listen, publish](step4-send-and-listen.md)
5. [Read the refusals](step5-refusals.md)
6. [Replicate a store](step6-replicate.md)
7. [The other classes: intent, signal, query, state](step7-the-other-classes.md)
8. [Types, bytes, and what the decoder refuses](step8-types-and-bytes.md)
9. [Naming the types in your own code](step9-naming-the-types.md)

After the steps: [a worked example, trading](example-trade.md), for two players, and
[the mistakes](mistakes.md) of the Luau list with where each stands in roblox-ts.

Each step adds files to the same project and leaves the earlier ones as they are, except where it
says to replace one. The top of a page is what to do; `Details` at the end is for looking things up.

## How these pages are kept right

The project the nine steps arrive at is [`examples/tutorial`](../../examples/tutorial), and the
worked example is [`examples/trade`](../../examples/trade). The repository's checks follow the
pages as they are written here, in empty folders: they run the commands, write the files, build
each step, and play each step's game with a server and one client, and the worked example with
two. A step whose code is not the example's, a command that no longer works, and a line of output
the game does not print each fail a check. Where a page says that something does not compile, the
line and the message are compiled too.

The checks do not run Roblox. The game is played outside Studio, by a runner that stands in for the
engine, so what a page says about Studio itself is checked by hand.

## The vocabulary on one card

Seven classes, and which method each side has.

| Class | Goes | Declares | Server view | Client view | The handler receives |
|---|---|---|---|---|---|
| `command` | client → server | `data`, `rate`, `authorize` | `listen((ctx, value) => …)` | `send(value)` | `nw.Trusted<T>` |
| `intent` | client → server | `data`, `rate`, `unreliable?` | `listen((ctx, value) => …)` | `send(value)` | `T` |
| `signal` | client → server | `data`, `rate`, `unreliable?` | `listen((ctx, value) => …)` | `send(value)` | `nw.Untrusted<T>` |
| `query` | client → server → client | `args`, `returns`, `rate`, `timeout`, `authorize` | `handle((ctx, args) => answer)` | `invoke(args)`, which yields and returns `[answer, failure]` | `nw.Trusted<T>` |
| `state` | server → client | `data`, `audience`, `unreliable?` | `publish(subject, value)`, and `broadcast(value)` only when the audience is everyone | `listen(value => …)` | `T` |
| `event` | server → client | `data`, `audience`, `unreliable?` | the same two | `listen(value => …)` | `T` |
| `replicate` | server → client | `subject`, `data`, `audience`, `store` | nothing: the store is the only way in | `listen((subject, value) => …)` | the whole value, read-only, or `undefined` when the subject goes away |

Step 4 says what `nw.Trusted` guarantees, Step 6 what a store is, and Step 7 why a `signal`'s
value is `nw.Untrusted`.

The four classes a client sends on may also declare `burst`: how many packets one player may send
in a row before `rate` holds the rest back. Left out, it is `rate`, one second's worth.

Two rules hold through every step. Every namespace is declared on both sides before the first
packet moves. A packet names its channel by a number, the channel's place in the sorted names of
every channel in the program, so both sides need the whole list to agree on the numbers. The build
takes care of the order, and Step 2 says what it asks in return. Many of netweave's rules are type
errors, such as a payload of the wrong shape or a policy that reads a field the channel's payload
does not have, so build with `strict` and fix every type error before running the game.
