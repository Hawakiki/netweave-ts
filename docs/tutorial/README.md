# Tutorial

netweave for roblox-ts, from an empty folder to a game that sends a command and hears the answer.
The steps follow the Luau tutorial of netweave, title for title, so that the two can be read side
by side. The code is written for roblox-ts.

1. [Install, and set up the build](step1-install.md)
2. [Declare a namespace](step2-declare.md)
3. [Write a policy](step3-policies.md)
4. [Send, listen, publish](step4-send-and-listen.md)

In preparation:

5. Read the refusals
6. Replicate a store
7. The other classes: intent, signal, query, state
8. Types, bytes, and what the decoder refuses
9. Naming the types in your own code

and, after the steps, a worked example (trading) and a list of mistakes.

## How these pages are kept right

The project the four steps arrive at is [`examples/tutorial`](../../examples/tutorial). The
repository's checks follow the steps as they are written here, in an empty folder: they run the
commands, write the files, build after each step, and play the finished game with one server and
two clients. A step whose code is not the example's, a command that no longer works, and a line of
output the game does not print each fail a check. Where a page says that something does not
compile, the line and the message are compiled too.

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

The four classes a client sends on may also declare `burst`, how deep the rate's token bucket is.

Two rules hold through every step. Every namespace is declared on both sides before the first
packet moves, because each channel's wire id depends on every other channel in the program; the
build takes care of the order, and Step 2 says what it asks in return. Half of what netweave
promises is a type error, so build with `strict` and fix every type error before running the game.
