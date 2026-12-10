# Phase 23 bounded TLA+ experiment

Decision: retain this as a small, optional design experiment and a Phase 24
review aid. Do not make its green runner a production correctness gate yet.
The models are handwritten abstractions, not a refinement proof of the React
or JavaScript implementation. The split queue experiment exposes a limitation
of the original atomic model and a candidate cleanup risk needing independent
source review and a deterministic runtime reproduction.

## Run

From the repository root:

```powershell
node verification/formal/tla/check.mjs
```

Node 24.14.1, Temurin Java 21.0.13.1, and TLC 2.19 (08 August 2024,
revision `5a47802`) were used on Windows. The runner does not download tools,
call application endpoints, or make paid model calls. Its defaults use the
local tools already installed for the experiment:

```text
scratch/phase23-tools/jdk-21.0.13.1+2-jre/bin/java.exe
scratch/phase23-tools/tla2tools.jar
```

The local JAR's SHA-256 was
`936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88`.

Set `TLA_JAVA` and `TLA2TOOLS_JAR` to existing installations elsewhere. Each
TLC process has one worker, `-Xmx512m`, and a 60-second process timeout. Checks
run sequentially. TLC metadata, full counterexamples, logs, and `results.json`
are written under `scratch/phase23-tla/`; these are local evidence, not source
artifacts. The restricted desktop sandbox returned `spawnSync ... EPERM` for
Node launching Java; the successful recorded run used approved local-process
escalation. A launcher error, timeout, parser failure, or wrong invariant does
not count as a successful negative control.

Exit zero from the runner means every expected result matched, including
expected counterexamples. It does **not** mean every model invariant passed.
For individual checks, TLC is launched from this directory with the equivalent
arguments (use absolute paths for the JAR and metadata directory):

```text
java -Xmx512m -XX:+UseSerialGC -cp <tla2tools.jar> tlc2.TLC -workers 1 -metadir <scratch/config> -config <config>.cfg <module>.tla
```

## Actual results

The complete runner on 2026-12-08 at 15:33:09 UTC exited **0**, all 9
expectations matched. No process approached its timeout (1.36–2.40 seconds
per check). Counts below are generated/distinct states; successful exhaustive
checks had zero states left on the queue. Counterexample runs stop at the first
violation and therefore do not exhaust the graph.

| Configuration | Scope | Result | TLC exit | Generated / distinct |
| --- | --- | --- | ---: | ---: |
| `OwnershipCurrent` | Retained-session current subset | All listed invariants pass | 0 | 123 / 37 |
| `OwnershipProposedOff` | Proposed Phase 24 off transition | All listed invariants pass | 0 | 276 / 74 |
| `OwnershipStaleMutation` | Wrong-epoch publication enabled | `NoStalePublication` counterexample | 12 | 28 / 16 |
| `OwnershipDuplicateMutation` | Running-session duplicate start allowed | `NoDuplicateExtraction` counterexample | 12 | 13 / 8 |
| `QueueAtomicBaseline` | Callback and cleanup assumed atomic | All listed invariants pass | 0 | 2,161 / 393 |
| `QueueCurrentCapacity` | Separate terminal callback / cleanup | `TypeOK`, `WithinCap` pass | 0 | 122,041 / 20,709 |
| `QueueCurrent` | Separate callback / cleanup, stronger uniqueness assertion | `NoDuplicateRequests` counterexample | 12 | 44 / 44 |
| `QueueCapMutation` | Atomic subset, capacity guard removed | `WithinCap` counterexample | 12 | 130 / 74 |
| `QueueDuplicateMutation` | Atomic subset, loading guard removed | `NoDuplicateRequests` counterexample | 12 | 6 / 6 |

The two ownership mutants separately remove owner matching and running-session
deduplication. Queue mutants separately remove the concurrency cap and loading
guard. They establish that those assertions detect these model-level defects;
they are not source-code mutation testing.

## Ownership model and source correspondence

Both correspondence tables describe the Phase 23 application at commit
`546367f`. Source line numbers refer to that revision.

`EvaluationOwnership.tla` has two evaluation identities, one optional mounted
owner, extraction states `idle/running/ready`, and an epoch-valued payload in
place of the full context pack. Starts are bounded to 0–2 per identity. It has
no fairness or liveness specification.

| Model element | Phase 23 implementation correspondence | Assumption / limit |
| --- | --- | --- |
| `Mount(e)`, `Unmount` | `components/wizard/screen-results.tsx:309` keys `ReasoningProvider` by `evaluatedAt`; provider state initializer in `reasoning-context.tsx:179` captures its session | Correct React keyed-fiber ownership is assumed, not proved; arbitrary simultaneous providers are omitted |
| `Begin(e)` | `reasoning-context.tsx:227–249`: `firedForRef`, terminal cache reuse, and `extractionRun` reattachment | Represents retained, non-failing sessions only; synchronous guard/update is abstracted as one action |
| `Finish(e)` updates `payload[e]` | `setExtraction` updates the cache by captured `evaluatedAt` (`reasoning-context.tsx:194`); request callback then updates its captured fiber | Old work may update its own cache after unmount; no cancellation is assumed |
| `NoStalePublication` | A different keyed provider observes its own state/cache | Visible payload identity is checked, not JSON schema or server correctness |
| `NoDuplicateExtraction` | Retained running/terminal cache avoids another extraction | Only this restricted model checks at most one start. Source permits retry after `failed` (`reasoning-context.tsx:187`) and evicts settled sessions (`:106–120`); neither transition exists here |
| `CacheOwnsPayload`, `TypeOK` | Epoch-keyed cache abstraction | No real payload contents, usage accounting, memory cap, or input digest proof |

With only two retained epochs there is no cache eviction. `ready` folds
successful and server-disabled terminal outcomes, not failed extraction.
Remount after failure and reusing an evicted identity can legitimately start
another source request, so the result is **not** a global once-per-evaluation
claim. Empty `evaluatedAt`, malformed responses, DOM effect ordering, network
failure, navigation behavior, and SSR fallback semantics remain outside scope.

`OwnershipCurrent` keeps `LiveOffPolicy = FALSE`; `enabled` stays true and
`NoPublicationWhenOff` is vacuous there. `OwnershipProposedOff` adds a one-way
`Disable` action: it hides visible output, blocks new starts and publication,
but allows old work to complete into its own retained cache. That policy is a
**proposed Phase 24 contract**, absent from the Phase 23 provider. It models
neither physical fetch cancellation, re-enable, narrative store shutdown,
queue draining, nor server-side feature-flag enforcement.

## Queue model and source correspondence

`NarrativeQueue.tla` uses four keys, capacity three, FIFO waiting keys, and an
active sequence of request-accounting slots. `loading` folds loading and
streaming; terminal states fold complete/fallback and error. The state
constraint `WorkBound` explores at most five total active-plus-waiting slots.
This bounds the state space; no claim extends beyond that constraint or to
larger key sets. The safety checks do not assert termination, fairness, FIFO
eventual service, abort behavior, or absence of starvation.

| Model element | Phase 23 implementation correspondence | Assumption / limit |
| --- | --- | --- |
| `Request(k)` | `use-narrative-stream.ts:177–208`: synchronous loading/streaming guards and `setEntry(...loading)` before enqueue | Models allowed `open`/`retry` calls; `retry` API can accept terminal complete as well as error. UI reachability is not proved |
| Capacity / waiting | `enqueue` (`:88–95`), `FIFO_CAP = 3` (`:41`), `pump` (`:162–169`) | `active` counts held `inFlight` slots, including terminal work awaiting cleanup, not live sockets |
| `Terminal(i, outcome)` | Stream callbacks `onUsage` / `onError` (`:118–139`) publish entries; `setEntry` synchronously notifies listeners (`:83–85`) | Callback to finally is split, allowing overapproximated interleavings; JavaScript microtasks / React scheduling are not modeled |
| `Release(i)` | `.finally(finish)` (`:159`); finish decrements `inFlight`, deletes controller by key, then pumps (`:100–104`) | Models slot release/pump only; controller identity, abort signal, and callbacks from old generations are omitted |
| `AtomicFinish` | Earlier experiment abstraction | Stronger assumption than current source: callback publication and finally happen together |

The split capacity result says only that at most three accounting slots are
active in this bounded abstraction. The atomic baseline additionally checks
slot uniqueness and equivalence between loading entries and queued/running
work under its atomicity assumption. It must not be cited as proof of the
full current queue.

The `QueueCurrent` four-state trace is:

1. Empty store.
2. Request `k1`: one running slot; entry loading.
3. Publish terminal `k1`: old slot still held; entry complete.
4. Retry `k1`: old terminal slot plus new running slot; entry loading.

`NoDuplicateRequests` is the model's stronger **accounting-slot uniqueness**
assertion. Its violation is not proof of duplicate live fetches: source retry
aborts the prior controller at `:205` before starting replacement work.
An error terminal outcome is also allowed by the same model action. Whether
the UI permits such an interleaving, or synchronous subscribers can trigger
it, needs runtime confirmation. The related source review candidate is that
an old `finish` deletes `controllers[key]` unconditionally (`:102`) after a
retry can have installed a replacement (`:99`, `:205–208`). This model does
not represent controller identities and therefore does not establish that
candidate as a confirmed application defect.

## Adoption and follow-up

Keep both atomic and split experiments to make the modeling assumption
visible. Before adopting a required gate, independently review correspondence,
add a deterministic source-level regression for any confirmed cleanup issue,
and model request identity / abort ownership if that property is selected.
Phase 24 implemented cancellation and replacement ownership. A regression
now exercises a synchronous retry during terminal publication and checks that
the old finalizer preserves the replacement controller. Provider tests also
exercise Off, re-enable, and late extraction responses across remounts.
[Narrative cancellation tests](../../../tests/reasoning/narrative-cancellation.test.ts) ·
[Provider lifecycle tests](../../../tests/wizard/reasoning-provider-cache.test.tsx)
No production code, dependency manifest, CI, or required test command was
changed for this experiment.
