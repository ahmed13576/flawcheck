# Canonical thickness-band proof

Lean 4.22.0 checked all six theorems in VerdictBands.lean with exit0. The checker then changed the inclusive upper comparison to a strict comparison in a scratch copy. Lean rejected that copy with exit1. Logs are in scratch/phase23-lean. No admitted propositions or external axioms were added to the specification.

The model takes three canonical integer micro-unit values: actual, required and upper. Codes0,1,2 mean reject,re-check,accept. It proves the below/within/above partition, both inclusive boundaries when required<=upper, and nondecreasing classification as actual thickness increases.

The application connection is lib/calc/verdicts.ts. That function rounds actual and required to six decimal places and separately rounds the required-plus-uncertainty threshold. tests/calc/canonical-verdict-model.test.ts compares the implementation with the integer model at90 sampled canonical boundary inputs. Existing verdict tests remain authoritative regression evidence as well.

This proves the branch policy after canonicalization. It does not prove IEEE754 multiplication/division or Math.round implements exact decimal rounding for every JavaScript input. It does not verify inspection-code applicability, input provenance or quality-anomaly escalation outside verdictBand.

## Reproduce

Use a portable Lean4.22.0 release and run from the repository root:

```powershell
node verification/formal/lean/check.mjs scratch/phase23-tools/lean-4.22.0-windows/bin/lean.exe
npm test -- --pool=threads --maxWorkers=2 tests/calc/canonical-verdict-model.test.ts
```

The Windows archive was downloaded from the official release:
https://github.com/leanprover/lean4/releases/tag/v4.22.0

Its554230888-byte archive matched the release SHA2562aef895431517fc2f19e8633d2905f4d406746ac96d77f7e6bf84fca292f0efb before extraction. Binaries stay in ignored scratch storage. Downloads and extraction changed no system installation or global settings.

## Adoption decision

Retain this small proof as a manually runnable design check. Keep the sampled TypeScript correspondence test in the normal suite. Revisit the assumptions whenever rounding, units or boundary policy changes. No broader engineering verification claim follows. A normal application build does not require Lean.

Official tactic documentation: https://lean-lang.org/doc/api/Lean/Elab/Tactic/Omega.html
