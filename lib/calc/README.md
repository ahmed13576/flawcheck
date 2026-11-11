# lib/calc — deterministic calculation engine

This is the engine that produces every engineering number and verdict in the
app. It is plain TypeScript with no network, no model calls and no environment
reads. The wizard calls `evaluate()`; the analytics and report layers consume
its output.

## Modules

| File | Responsibility |
|---|---|
| `formulas.ts` | ASME B31.3 eq. (3a) and API 574 Barlow pressure thickness, plus the governing `t_required = max(t_pressure, t_structural)` |
| `corrosion.ts` | Long- and short-term rates, the quarantine rules and the negative-growth floor |
| `remaining-life.ts` | RL from the thickness margin and governing rate, clamped at 0 and null when no rate is available |
| `verdicts.ts` | ACCEPT / RE-CHECK / FAIL bands, with the inclusive upper guardband |
| `interval.ts` | Next inspection interval by piping class, including the immediate-inspection state |
| `outliers.ts` | Modified z-score population check (median/MAD) |
| `ptmt.ts` | PT/MT indication classification and verdict |
| `cml-summary.ts` | Per-CML rollup, natural CML ordering and Top-10 selection |
| `criteria.ts` | Loads `lib/criteria/*.json`; citation allowlist and policy thresholds |
| `units.ts`, `round.ts`, `dates.ts` | Unit conversion, deterministic rounding and UTC date math |
| `evaluate.ts` | Orchestrates one reading, then the population summary and citations |
| `index.ts` | Public barrel; the app imports only from here |

## Invariants

- Files here never import from `lib/llm`, `react`, `react-dom`, `next` or Node
  built-ins. `tests/calc/import-boundary.test.ts` and an ESLint rule guard the
  boundary.
- Policy values such as thresholds, interval caps, gauge uncertainty and
  citation ids come from `lib/criteria/*.json`. The formulas are shapes; they
  do not carry policy constants.
- `nextInspection` anchors to the reading's measurement date, never `Date.now`.
- Remaining life is null when the governing rate is unavailable or zero, and
  clamped to 0 when the wall has reached the required thickness. Infinity and
  NaN never reach the UI or the report.
- Rounding goes through `roundTo`; display formatting does not re-round.

## Tests

Hand-derived golden cases live in `tests/fixtures/golden` (with the source
hashes in its manifest). The import boundary, verdict edges and the demo
population are pinned under `tests/calc/`.
