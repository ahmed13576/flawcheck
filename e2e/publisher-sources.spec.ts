import { test, expect, button, sample } from "./fixtures";

const asme = "https://www.asme.org/codes-standards/find-codes-standards/b31-3-process-piping";
const social = { title: "ASME B31.3 unofficial answer", url: "https://www.reddit.com/r/engineering/" };

for (const mixed of [false, true]) {
  const scenario = mixed ? "mixed" : "social-only";
  test(`publisher references in the report · ${scenario}`, async ({ page }, testInfo) => {
    const results = mixed ? [
      social,
      { title: "Verified edition 2099", url: asme },
      { title: "ASME B31.3 errata", url: "https://www.asme.org/news" },
      { title: "Duplicate", url: asme + "#details" },
    ] : [social];
    let lookups = 0;
    await page.route("**/api/tavily?*", route => {
      lookups++;
      return route.fulfill({ json: { results, cached: false } });
    });
    await sample(page);
    await button(page, /^04\s*Report$/).click();
    const status = page.getByRole("status").filter({ hasText: "Code edition sources" });
    await expect(status).toContainText(mixed ? "Confirm the applicable edition" : "Official publisher links unavailable");
    expect(lookups).toBeGreaterThan(0);
    await expect(status.getByRole("link")).toHaveCount(mixed ? 1 : 0);
    if (mixed) await expect(status.getByRole("link")).toHaveAttribute("href", asme);
    await expect(status).not.toContainText(/2099|unofficial|Duplicate/);
    const appendix = page.locator("section").filter({ has: page.getByRole("heading", { name: "Audit appendix" }) }).last();
    await testInfo.attach("publisher-" + scenario, { body: await appendix.screenshot(), contentType: "image/png" });
  });
}
