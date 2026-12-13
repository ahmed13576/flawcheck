# Maintained production browser checks

Run `npm run build`, install the Playwright Chromium browser if necessary,
then run `npm run test:e2e`. The config always starts its own production Next
server on loopback port 3337; an existing server is an error. HTML results are
written to `playwright-report`, with failure traces, videos and screenshots in
`test-results`. Browser logs attach to every test. Accessibility cases attach
full axe results and screenshots even when passing. Downloads attach to the
report export case.

| Feature | Maintained check |
| --- | --- |
| Four stage gates and primary sample | `workflow.spec.ts`: ingest, review, results, report; 420-reading verdict composition |
| Ten spread destinations | Desktop 1440 links, 390 and 320 compact picker; focused destination after every navigation; J/K shortcuts |
| Layout containment | Full Ingest subtitle fits at every width; 0%,99.5%,100% rotated waffle numerals stay inside their allocated graphic frame |
| Search/filter/pagination | Empty search state, reset, Needs attention pressed state, page two |
| Computed inspection totals | `reasoning.spec.ts` checks four readings, two inspection points and one component across three widths, including a filtered view. Counts stay out of the extraction request. |
| Publisher references | `publisher-sources.spec.ts` checks mixed and social-only results in the audit appendix, with screenshots and no live lookup. |
| Column mapping and units | Required mapping gates evaluation; CSV unit declaration, round-trip mm/in/mils metadata precision |
| PT/MT review | Empty, fractional count, missing/cleared spacing gate; assessed rounded shape and suspected crack review in results/report |
| Import recovery | Empty/unclosed CSV; bad cells; duplicate headers; conflicting point/date rows in both orders; cancelled replacement preserves register |
| Real fallback route | Server capabilities show generation disabled; a history-complete reading renders computed fallback |
| Controlled AI UI states | Synthetic extraction pack; narrative HTTP error, malformed SSE, explicit successful retry, cached return from report |
| Extraction outage | Failed extraction prevents narrative requests and explains disabled retry |
| Browser AI preference | Fresh automatic default; remembered off issues zero generation requests through hydration/reload; blocked storage and second-tab updates |
| Cancellation and re-enable | Pending extraction/narration abort; obsolete response cannot appear; one replacement, completed extraction reuse and unopened panes remain idle |
| Exports | Both CSV downloads match canonical bytes; signed PDF magic, title, page objects and decoded sign-off content |
| PDF fidelity | Ordinary long labels, unknown history, quality flags and long sign-off; subset/full exports retain every CML, canonical digest, warnings and citations |
| Multilingual PDF | Local font fallback, unchanged Japanese/Cyrillic input and CSV, actual PDF downloads, safe unsupported-character message and corrected retry |
| Print layout | Named A4 landscape report pages, repeated table heads, draft and entered-sign-off output, and explicit selected-measurement-page scope |
| Report persistence | Unsigned export gate; same-evaluation sign-off survives navigation and direct `/report`; fresh session redirects |
| Unmounted AI preference | Leave the workspace before evaluation, change Off in a second tab, then browser Forward; returned workspace honors Off and sends no generation requests |
| Report fidelity | Ordinary/long, subset and full downloads; canonical fingerprints and every CML; draft/signed/direct browser print artifacts, repeated table heads, white root canvas and intact glossary block |
| Lossless export boundaries | Japanese/Cyrillic fixture, unsupported-glyph recovery, and distinct tab-containing identities: preserve input/CSV and return actionable 422 instead of collapsing names |
| Scale demo | Historical benchmark warning in review/report; frozen 4,912-reading verdict composition; 480 interactive map points |
| Accessibility | WCAG A/AA axe checks on ingest, review, signed report and results at all three widths |

## Isolation and provenance

The server launcher overrides inherited keys, both Nebius model IDs and Tavily
key with empty values, and sets `FLAWCHECK_DISABLE_LLM=1`. Empty model IDs
prevent the startup model catalog request. UI state simulations intercept only
browser requests using `page.route`; no production bypass or test route is
added. Every context rejects non-loopback HTTP traffic. Local font assets and
the normal application/export routes remain in use.

One worker, fresh contexts, no retries and a unique documentation-range client
IP header per test keep real per-client quotas isolated. The server's global
limit remains active. Do not increase workers or add request-heavy cases
without reassessing the 200-request global window. Test client header trust is
configured only in the local server launcher.

Inline CSV rows, extracted context, usage and narration are invented test-only
fixtures. The reviewer and certification strings are explicitly synthetic.
The two bundled demos retain the app's real Zenodo sample attribution. These
checks verify application behavior; fixture numbers do not establish an
inspection acceptance basis.

This suite uses Chromium. It does not exercise real providers, verify entered
credentials, perform a manual screen-reader audit, or claim browser-engine
parity. The PDF check decodes this renderer's standard-font Flate text streams;
if font embedding changes, update it to an appropriate PDF text parser rather
than weakening the content assertion.
