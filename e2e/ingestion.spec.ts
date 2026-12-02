import { test, expect, button, field, upload, metadata, evaluate, header, syntheticCsv } from "./fixtures";

test("required column mapping, CSV units, metadata conversion and PT/MT blockers", async ({ page }, info) => {
  await page.goto("/");
  await upload(page);
  await metadata(page);
  const mapping = page.getByRole("combobox", { name: "Measured Thickness *", exact: true });
  await mapping.selectOption("");
  await expect(page.getByRole("alert").filter({ hasText: "Required column 'Measured Thickness' is unmapped." })).toBeVisible();
  await expect(button(page, "Run evaluation")).toBeDisabled();
  await mapping.selectOption("Measured_Thickness_mm");
  await page.getByRole("combobox", { name: "CSV thickness unit", exact: true }).selectOption("in");
  await expect(page.getByRole("combobox", { name: "CSV thickness unit", exact: true })).toHaveValue("in");
  await page.getByRole("combobox", { name: "CSV thickness unit", exact: true }).selectOption("mm");
  for (const [unit, scale] of [["in", 25.4], ["mils", 0.0254], ["mm", 1]] as const) {
    await button(page, unit).click();
    const uncertainty = Number(await field(page, `Gauge uncertainty (± ${unit})`).inputValue());
    expect(uncertainty * scale).toBeCloseTo(0.2, 10);
  }
  await button(page, "Add indication").click();
  await expect(button(page, "Run evaluation")).toBeDisabled();
  const pt = page.getByRole("region", { name: "PT/MT entry", exact: true });
  await pt.getByRole("radio", { name: "Linear", exact: true }).check();
  await field(page, "Length (mm)").fill("2.0");
  await field(page, "Width (mm)").fill("1.9");
  await pt.getByRole("checkbox", { name: "Suspected crack", exact: true }).check();
  const count = field(page, "Count");
  await count.fill("3.4");
  await count.press("Tab");
  await expect(count).toHaveValue("3.4");
  await expect(count).toHaveAttribute("aria-invalid", "true");
  await expect(button(page, "Run evaluation")).toBeDisabled();
  await count.fill("4");
  const spacing = field(page, "Edge separation (mm)");
  await expect(button(page, "Run evaluation")).toBeDisabled();
  await spacing.fill("3");
  await expect(button(page, "Run evaluation")).toBeEnabled();
  await spacing.fill("");
  await spacing.press("Tab");
  await expect(button(page, "Run evaluation")).toBeDisabled();
  await count.fill("1");
  await evaluate(page);
  await field(page, "Search CML or location").fill("a1");
  await expect(page.getByRole("table", { name: /Showing 1–3 of 3/ })).toBeVisible();
  await field(page, "Search CML or location").fill("");
  const triage = page.getByRole("region", { name: "PT/MT triage", exact: true });
  await expect(triage.getByText(/classifies rounded/)).toBeVisible();
  await expect(triage.getByText("Suspected crack. Have a qualified inspector review this indication.", { exact: true })).toBeVisible();
  await expect(triage.getByText("ACCEPT", { exact: true })).toBeVisible();
  await info.attach("ptmt-reviewed-shape", { body: await triage.screenshot(), contentType: "image/png" });
  await button(page, /^04\s*Report$/).click();
  await expect(page.getByText("Rounded (entered as linear)", { exact: true })).toBeVisible();
  await expect(page.getByText("Suspected crack. Have a qualified inspector review this indication.", { exact: true })).toBeVisible();
});

for (const [name, contents, message] of [
  ["empty.csv", header, /No data rows found/],
  ["unclosed.csv", header + 'A,Tank,A1,"8,2024-01-01\n', /Could not parse/],
] as const) {
  test(`malformed upload: ${name}`, async ({ page }) => {
    await page.goto("/");
    await upload(page, contents, name);
    await expect(page.getByRole("alert").filter({ hasText: message }).first()).toBeVisible();
    await expect(button(page, "02 Review")).toBeDisabled();
  });
}

for (const [name, csv, message] of [
  ["invalid-cells.csv", header + "A,Tank,A1,bad,not-a-date\n", /not a number|not a valid date|row errors/i],
  ["duplicate-header.csv", header.trimEnd() + ",Measured_Thickness_mm\nA,Tank,A1,8,2024-01-01,9\n", /appears more than once|row errors/i],
  ["ambiguous-a.csv", header + "A,Tank,A1,8,2024-01-01\nB,Tank,A1,9,2024-01-01\n", /same point and date|conflicting/i],
  ["ambiguous-b.csv", header + "B,Tank,A1,9,2024-01-01\nA,Tank,A1,8,2024-01-01\n", /same point and date|conflicting/i],
] as const) {
  test(`blocked review: ${name}`, async ({ page }) => {
    await page.goto("/");
    await upload(page, csv, name);
    await expect(page.getByRole("heading", { name: "Review your inspection setup.", exact: true })).toBeVisible();
    await metadata(page);
    await expect(page.getByText(message).first()).toBeVisible();
    await expect(button(page, "Run evaluation")).toBeDisabled();
  });
}

test("replacement cancellation retains the existing register", async ({ page }) => {
  await page.goto("/");
  await upload(page);
  await button(page, /^01\s*Ingest$/).click();
  await upload(page, syntheticCsv, "replacement-test-only.csv");
  await button(page, "Cancel").click();
  await button(page, /^02\s*Review$/).click();
  await expect(page.getByText(/Register: synthetic-test-only.csv/).first()).toBeVisible();
});
