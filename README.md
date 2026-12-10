# FlawCheck

FlawCheck helps review ultrasonic thickness (UT) readings and record liquid penetrant (PT) and magnetic particle (MT) indications. Upload a CSV, check the inspection setup, and see which readings and condition monitoring locations (CMLs) need attention. The results workspace includes wall-loss trends, a heatmap, and a searchable register. You can take a PDF examination report and a canonical CSV back to the inspection team.

TypeScript calculates required thickness, corrosion rates, remaining life, and the `ACCEPT`, `RE-CHECK`, and `FAIL` verdicts. Optional NVIDIA Nemotron extraction and narration run on Nebius Token Factory. The app supplies the computed facts to the model and renders clause references from a fixed allowlist.

[Run the sample](#run-the-sample-locally) · [Use your own CSV](#review-your-own-register) · [Configure providers](#optional-providers) · [Check the project](#development-and-verification)

![Folio shows all 40 sample locations below the required thickness and lists the quality flags found across 420 readings.](.github/images/folio-sample.png)

## Run the sample locally

Use Node.js 24 or newer. The sample and report workflow work without API keys. Keep `NEBIUS_API_KEY` and `TAVILY_API_KEY` unset for the local walkthrough. The initial install and application compilation require internet access for npm packages and the bundled web fonts.

```sh
git clone https://github.com/ahmed13576/flawcheck.git
cd flawcheck
npm ci
npm run build
npm start
```

1. Open [the local workspace](http://localhost:3000) and select **Explore a sample inspection**. It loads 420 readings from WBT-S6, covering 40 CMLs. **Load full register (scale demo)** loads 4,912 readings across 12 tank locations.
2. In the review screen, check the mapped columns, units, and assumptions, then select **Run evaluation**.
3. In the Folio workspace, open the searchable register to follow a CML back through its measurement history. Use **Open report preview** to inspect the report. The report's inspector sign-off fields unlock its PDF and CSV download buttons. You can also download the canonical CSV directly from the results register.

The WBT-S6 example separates individual readings from CML dispositions. Some readings pass the configured threshold, while all 40 CMLs are marked `FAIL` because each location's historical minimum governs. The sample applies piping criteria to historical tank-plate data to exercise the software. Use it to explore the workflow and compare outputs.

## Review your own register

Start with the [six-row example CSV](public/sample-ut-register.csv) to see the file format. Uploads support `.csv` files up to 25 MB and 50,000 data rows. Confirm the column mapping, thickness units, point identity, dates, and component metadata before evaluating. Record PT/MT indications during review when you have them.

The calculation engine implements selected rules from ASME B31.3, API 570, and API 574. The report labels missing or excluded corrosion history as an unknown rate. If the canonical CSV shows a zero governing rate, read it with the history flags and companion report. The full-register benchmark contains nine groups with conflicting thicknesses for the same point and date. The app preserves its historical benchmark output for comparison and blocks ambiguous point identity or history on ordinary uploads.

The PDF includes the entered sign-off, an audit trail, and the SHA-256 digest of the canonical CSV. Keep the two files together if you need to verify that the register matches the report. The app records the sign-off fields as entered. The responsible inspector must confirm the inspection basis, findings, calculations, and disposition before using the report in service decisions. Treat the verdicts as screening results. Code compliance, fitness-for-service assessment, inspection interval approval, and continued-service authorization require their applicable procedures and responsible roles.

## Optional providers

Copy [.env.example](.env.example) to `.env.local` to configure local development. On a deployment, set the same variables on the server. Use a Next.js host with a Node runtime for the report and streaming routes. Netlify was used for the hackathon deployment.

| Variable | Purpose |
| --- | --- |
| `NEBIUS_API_KEY` | Enables model calls when the model IDs are also configured. |
| `NEBIUS_MODEL_EXTRACTION`, `NEBIUS_MODEL_REASONING` | The template sets both to `nvidia/Nemotron-3.5-Super-VL`. With valid credentials, the server checks the configured IDs against the provider catalog. |
| `NEBIUS_BASE_URL` | Optional override for the Nebius Token Factory API endpoint. |
| `FLAWCHECK_DISABLE_LLM` | Set to `1` to disable server-side extraction and narration. |
| `TAVILY_API_KEY` | Enables optional code-edition and errata link lookup in the report preview. The report works without it. |

**Use AI extraction and narration** controls generation in the current browser. Raw CSV parsing and engineering calculations happen in the browser. With model generation enabled, the app server and Nebius can receive inspection context, including metadata, notes, indication descriptions, and selected computed facts. PDF and CSV downloads send evaluated records and report details to the app server. The optional Tavily lookup sends a design-code query. Exports, reference lookup, and startup model checks have separate controls from the browser's AI setting.

## How the data moves

```mermaid
flowchart LR
    Input["UT CSV and PT/MT inputs"] --> Review["Mapping, units and inspection setup"]
    Review --> Calc["TypeScript evaluation"]
    Calc --> Folio["Folio charts and findings register"]
    Calc --> Report["Report preview and exports"]
    Calc -.-> Narrative["Optional model narration"]
    Narrative -.-> Folio
```

The [calculation engine](lib/calc/README.md) reads policy values from [`lib/criteria/`](lib/criteria/). [`lib/analytics/`](lib/analytics/) supplies geometry shared by several workspace and PDF charts. [`lib/report/`](lib/report/) handles the report snapshot, audit trail, and canonical export.

## Development and verification

```sh
npm test
npm run typecheck
npm run lint
npm run build
npx playwright install chromium
npm run test:e2e
```

GitHub Actions runs the [verification workflow](.github/workflows/verify.yml) with model generation disabled. For a local report artifact, run `npm run generate:wbt-s6-report`. With Python's `pdfplumber` and `pypdf` installed, `python scripts/verify_pdf.py` checks report text, layout bounds, and the CSV digest. See [Contributing](CONTRIBUTING.md) and the [verification notes](verification/formal/README.md) for more detail.

## Dataset and license

The bundled inspection demos come from A. Pudar's Appendix A ultrasonic thickness register, with readings from 11 survey campaigns. The WBT-S6 subset keeps all dates for that tank section. [Zenodo dataset (CC BY 4.0)](https://doi.org/10.5281/zenodo.16780668) · [Fixture attribution and transformations](lib/demo/ATTRIBUTION.md) · [WBT-S6 CSV](public/sample-ut-register-subset.csv)

FlawCheck was built for the Nebius x NVIDIA Global AI Hackathon, Best Apps and Agents track. The application code uses the [MIT license](LICENSE). The bundled [report font](assets/report-fonts/README.md) uses the [SIL Open Font License](assets/report-fonts/OFL.txt).
