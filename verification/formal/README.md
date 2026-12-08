# Formal verification investigation

These experiments support specific design questions. The normal application gates and production browser suite remain the acceptance checks for the running site.

| Experiment | Result | Adoption |
| --- | --- | --- |
| TLA+ | Finite ownership/queue models, injected faults and a finer cleanup interleaving | Retain the bounded model and confirm model-derived hypotheses with runtime regressions |
| Lean | Six canonical integer-band theorems checked; strict upper-boundary mutant rejected | Retain a manual proof check and the sampled TypeScript correspondence test |
| Bombadil | Official0.8.0 wrapper rejects native Windows before browser execution | Defer pending an already supported runner |

See each subdirectory for reproducible commands, observed evidence and assumptions. Portable Java, TLC and Lean binaries and the Bombadil installation stay in ignored scratch storage. They are absent from application dependencies and normal builds. No global tools or virtualization were installed.

The ownership model's proposed off policy is a design experiment for Phase24. The queue model's split callback/finalizer counterexample concerns its accounting abstraction. It does not establish duplicate live network requests in JavaScript. Runtime cancellation and request-identity tests must check the corresponding implementation behavior.
