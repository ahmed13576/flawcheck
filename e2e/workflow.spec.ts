import { readFile } from "node:fs/promises";
import { inflateSync } from "node:zlib";
import { test, expect, button, field, sample, sign, accessibility, header, upload, metadata, evaluate } from "./fixtures";

test("four stages, ten spreads and keyboard focus at desktop, 390 and 320 px", async ({ page }, info) => {
  await page.goto("/");
  for (const name of ["02 Review", "03 Results", "04 Report"]) await expect(button(page, name)).toBeDisabled();
  await accessibility(page, info, "ingest");
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    const title = page.locator(".logotype--hero .logotype-title");
    const box = await title.boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(width);
    expect(await title.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await button(page, "Explore a sample inspection").click();
  await expect(page.getByRole("heading", { name: "Review your inspection setup.", exact: true })).toBeVisible();
  await expect(page.getByText("420 readings parsed", { exact: true })).toBeVisible();
  await accessibility(page, info, "review");
  await button(page, "Run evaluation").click();
  await expect(page.getByRole("img", { name: "Overall verdict composition: 4 Accept, 71 Re-check, 345 Fail", exact: true })).toBeVisible();
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 });
    for (let n = 1; n <= 10; n++) {
      if (width === 1440) await page.getByRole("navigation", { name: "Results spread sections", exact: true }).getByRole("link", { name: String(n).padStart(2, "0"), exact: true }).click();
      else {
        const picker = page.getByRole("combobox", { name: "Results section", exact: true });
        await expect(picker.locator("option")).toHaveCount(10);
        await picker.selectOption({ index: n - 1 });
        await button(page, "Go to selected results section").click();
      }
      await expect(page.locator(`#spread-${String(n).padStart(2, "0")}`)).toBeFocused();
    }
    const masthead = await page.locator(".logotype--hero").boundingBox();
    expect(masthead!.x + masthead!.width).toBeLessThanOrEqual(width);
    await accessibility(page, info, `results-${width}`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole("navigation", { name: "Results spread sections" }).getByRole("link", { name: "09", exact: true }).click();
  await page.keyboard.press("j");
  await expect(page.locator("#spread-10")).toBeFocused();
  await page.keyboard.press("k");
  await expect(page.locator("#spread-09")).toBeFocused();
  const search = field(page, "Search CML or location");
  await search.fill("ABSENT-SYNTHETIC-ID");
  await expect(page.getByText("No readings match the current filters.", { exact: true })).toBeVisible();
  await search.fill("");
  await button(page, "Needs attention").click();
  await expect(button(page, "Needs attention")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("table", { name: /Showing 1–50 of \d+/ })).toBeVisible();
  await button(page, "All findings").click();
  await button(page, "Next").click();
  await expect(page.getByRole("table", { name: /Showing 51–100 of 420/ })).toBeVisible();
});

test("the latest section selection survives slow Results loading", async ({ page }) => {
  await page.goto("/");
  await button(page, "Explore a sample inspection").click();
  await expect(button(page, "Run evaluation")).toBeEnabled();
  let release!: () => void;
  const loaded = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/_next/static/chunks/*.js*", async route => {
    await loaded;
    await route.continue();
  });
  try {
    await button(page, "Run evaluation").click();
    const links = page.getByRole("navigation", { name: "Results spread sections" });
    await links.getByRole("link", { name: "03", exact: true }).click();
    await links.getByRole("link", { name: "04", exact: true }).click();
    await page.keyboard.press("j");
    await expect(page.locator("#spread-05")).toHaveCount(0);
  } finally {
    release();
  }
  await expect(page.locator("#spread-05")).toBeFocused();
  await expect(page.locator("#spread-05")).toBeInViewport();
});

test("the hosted badge leaves Review actions clickable at the top and end of the form", async ({ page }, info) => {
  await page.goto("/");
  await button(page, "Explore a sample inspection").click();
  const run = button(page, "Run evaluation");
  await expect(run).toBeEnabled();
  // Reproduce the fixed iframe footprint measured in production without loading third-party content.
  await page.evaluate(() => {
    const badge = document.createElement("iframe");
    badge.id = "nl-badge-frame";
    badge.title = "Powered by Netlify";
    badge.style.cssText = "position:fixed;bottom:0;right:0;width:197px;height:64px;border:0;background:#333;z-index:9999";
    document.body.append(badge);
  });
  for (const viewport of [{ width: 320, height: 568 }, { width: 568, height: 320 }]) {
    await page.setViewportSize(viewport);
    await page.getByRole("heading", { name: "Review your inspection setup." }).focus();
    for (const key of ["Tab", "Shift+Tab"]) {
      for (let step = 0; step < 20; step++) {
        await page.keyboard.press(key);
        const visible = await page.evaluate(() => {
          const el = document.activeElement!;
          const rect = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
        });
        expect(visible, `${viewport.width}px ${key} step ${step + 1}`).toBe(true);
      }
    }
  }
  for (const width of [390, 320, 430, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    for (const end of [false, true]) {
      if (end) {
        await run.evaluate(el => el.closest("section")!.scrollIntoView({ block: "end" }));
      } else {
        await page.evaluate(() => window.scrollTo(0, 0));
      }
      const badge = await page.locator("#nl-badge-frame").boundingBox();
      for (const action of [run, button(page, "Back to ingest")]) {
        const rect = await action.boundingBox();
        expect(rect!.y).toBeGreaterThanOrEqual(0);
        expect(rect!.y + rect!.height).toBeLessThanOrEqual(badge!.y);
        expect(await action.evaluate(el => {
          const { x, y, width, height } = el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(x + width / 2, y + height / 2));
        })).toBe(true);
      }
    }
    await info.attach(`review-clearance-${width}`, { body: await page.screenshot(), contentType: "image/png" });
  }
  await run.click();
  await expect(page.locator("#spread-01")).toBeVisible();
});

for (const [percentage, rows] of [[0, 1], [99.5, 200], [100, 1]]) {
test(`waffle ${percentage}% stays inside its graphic frame at every viewport`, async ({ page }, info) => {
  await page.goto("/");
  const csv = header + Array.from({ length: rows }, (_, index) =>
    `POINT-${index},Synthetic visual point,${index},${percentage === 0 || (percentage === 99.5 && index === rows - 1) ? 12 : 1},2024-01-01`).join("\n") + "\n";
  await upload(page, csv);
  await metadata(page);
  await evaluate(page);
  const frame = page.locator("#spread-08 .waffle-rot-frame");
  const chart = page.locator("#spread-08");
  await expect(chart.getByText(rows === 1 ? "1 reading scanned" : "200 readings scanned", { exact: true })).toBeVisible();
  if (rows === 1) {
    await expect(page.locator("#spread-01").getByText("1 CML", { exact: true })).toBeVisible();
    await expect(chart).toContainText("1 monitored CML.");
    await expect(page.locator("#spread-04")).toContainText("1 total reading)");
    await chart.getByRole("img", { name: /waffle chart/ }).locator("rect").first().hover();
    await expect(page.getByRole("tooltip")).toContainText("1 CML (100.0%)");
    await chart.getByRole("img", { name: /reading-level/ }).locator("g").first().hover();
    await expect(page.getByRole("tooltip").getByText("1 reading", { exact: true })).toBeVisible();
    await page.mouse.move(0, 0);
  }
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    await frame.scrollIntoViewIfNeeded();
    const outer = await frame.boundingBox();
    const numeral = await frame.getByText(`${percentage}%`, { exact: true }).boundingBox();
    expect(numeral).not.toBeNull();
    expect(numeral!.x).toBeGreaterThanOrEqual(outer!.x - 1);
    expect(numeral!.y).toBeGreaterThanOrEqual(outer!.y - 1);
    expect(numeral!.x + numeral!.width).toBeLessThanOrEqual(outer!.x + outer!.width + 1);
    expect(numeral!.y + numeral!.height).toBeLessThanOrEqual(outer!.y + outer!.height + 1);
    await info.attach(`waffle-${percentage}-${width}`, { body: await page.screenshot(), contentType: "image/png" });
  }
});
}

test("canonical CSV, signed report CSV and PDF retain report content and direct report snapshot", async ({ page }, info) => {
  await sample(page);
  const canonicalDownload = page.waitForEvent("download");
  await button(page, "Download Canonical CSV").click();
  const canonical = await canonicalDownload;
  const canonicalPath = info.outputPath("results.csv");
  await canonical.saveAs(canonicalPath);
  const csv = await readFile(canonicalPath, "utf8");
  expect(csv).toMatch(/^CML_ID,Scan_Count,Baseline_mm/);
  expect(csv).toContain("Governing_Rate_mm_per_yr");
  expect(csv.trim().split("\n").length).toBeGreaterThan(2);
  await button(page, /^04\s*Report$/).click();
  await expect(page.getByRole("heading", { name: "FlawCheck Inspection Report", exact: true })).toBeVisible();
  await expect(button(page, "Download PDF")).toBeDisabled();
  await sign(page);
  await accessibility(page, info, "signed-report");
  for (const [label, file] of [["Download CSV", "report.csv"], ["Download PDF", "report.pdf"]]) {
    const pending = page.waitForEvent("download");
    await button(page, label).click();
    const download = await pending;
    const path = info.outputPath(file);
    await download.saveAs(path);
    await info.attach(file, { path, contentType: file.endsWith("pdf") ? "application/pdf" : "text/csv" });
    const bytes = await readFile(path);
    if (file.endsWith("csv")) {
      const text = bytes.toString("utf8");
      // Both entry points export the same canonical CML register. Sign-off
      // belongs to the companion report; it is intentionally absent in CSV.
      expect(text).toBe(csv);
      expect(text).toContain("19.850");
    } else {
      expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
      const raw = bytes.toString("latin1");
      expect(raw).toContain("FlawCheck NDT Examination Report");
      expect(raw).toMatch(/\/Type\s*\/Page\b/);
      // PDFKit's standard-font text is hex encoded inside Flate streams.
      const streams = [...raw.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)].flatMap(match => {
        try { return [inflateSync(Buffer.from(match[1], "latin1")).toString("latin1")]; } catch { return []; }
      }).join("\n");
      const text = [...streams.matchAll(/<([0-9a-f]+)>/gi)].map(match => Buffer.from(match[1], "hex").toString("latin1")).join("");
      expect(text).toContain("Synthetic Test Reviewer");
      expect(text).toContain("TEST ONLY");
    }
  }
  await button(page, /^03\s*Results$/).click();
  await button(page, /^04\s*Report$/).click();
  await expect(field(page, "Name required")).toHaveValue("Synthetic Test Reviewer");
  await page.goto("/report");
  await expect(page.getByRole("heading", { name: "FlawCheck Inspection Report", exact: true })).toBeVisible();
  await expect(field(page, "Name required")).toHaveValue("Synthetic Test Reviewer");
});

test("direct report without a saved evaluation redirects to ingest", async ({ page }) => {
  await page.goto("/report");
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("heading", { name: "Start with your inspection data.", exact: true })).toBeVisible();
});

test("full sample preserves benchmark warning and all 480 heatmap points", async ({ page }, info) => {
  await page.goto("/");
  await button(page, "Load full register (scale demo)").click();
  const warning = /nine groups with conflicting thicknesses for the same point and date/;
  await expect(page.getByRole("note").filter({ hasText: warning })).toBeVisible();
  await button(page, "Run evaluation").click();
  await expect(page.getByRole("img", { name: /Overall verdict composition: 27 Accept, 812 Re-check, (4,073|4073) Fail/ })).toBeVisible();
  const map = page.getByRole("region", { name: "Interactive plate & piping CML map.", exact: true });
  const points = map.locator("td button[aria-label]");
  await expect(points).toHaveCount(480);
  await points.first().click();
  await info.attach("full-map", { body: await map.screenshot(), contentType: "image/png" });
  await button(page, /^04\s*Report$/).click();
  await expect(page.getByText(warning).first()).toBeVisible();
});

test("tooltip inherits light and dark editions and remains inside the viewport", async ({ page }, info) => {
  await sample(page);
  for (const [label, background] of [["Lavender Press", "rgb(244, 243, 248)"], ["Night Edition", "rgb(28, 30, 37)"]]) {
    await button(page, "Control panel").click();
    await page.getByRole("dialog").getByText(label, { exact: true }).click();
    await page.keyboard.press("Escape");
    await expect(button(page, "Control panel")).toBeFocused();
    await page.getByRole("button", { name: "WBT-S6 / A1: FAIL, min 19.26 mm", exact: true }).hover();
    const tooltip = page.getByRole("tooltip");
    await expect(tooltip).toBeVisible();
    await expect(tooltip).toContainText("WBT-S6 / A1");
    await expect(tooltip).toHaveCSS("background-color", background);
    const rect = await tooltip.boundingBox();
    expect(rect).not.toBeNull();
    expect(rect!.x).toBeGreaterThanOrEqual(0);
    expect(rect!.x + rect!.width).toBeLessThanOrEqual(page.viewportSize()!.width);
    expect(rect!.y).toBeGreaterThanOrEqual(0);
    expect(rect!.y + rect!.height).toBeLessThanOrEqual(page.viewportSize()!.height);
    await page.screenshot({ path: info.outputPath(`tooltip-${label}.png`) });
    await info.attach(label, { path: info.outputPath(`tooltip-${label}.png`), contentType: "image/png" });
  }
});
