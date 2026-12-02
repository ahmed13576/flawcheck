import { test, expect } from "./fixtures";

test("missing trusted address shares one quota despite rotated forwarded headers", async ({ playwright, baseURL }) => {
  const client = await playwright.request.newContext({ baseURL });
  try {
    for (let index = 1; index <= 20; index++) {
      const response = await client.post("/api/report/csv", {
        data: {},
        headers: { "x-forwarded-for": `203.0.113.${index}` },
      });
      expect(response.status()).toBe(400);
    }
    const blocked = await client.post("/api/report/csv", {
      data: {}, headers: { "x-forwarded-for": "203.0.113.99" },
    });
    expect(blocked.status()).toBe(429);
    expect(Number(blocked.headers()["retry-after"])).toBeGreaterThan(0);
    const independent = await client.post("/api/report/csv", {
      data: {}, headers: { "x-test-client": "198.51.100.9" },
    });
    expect(independent.status()).toBe(400);
  } finally { await client.dispose(); }
});
