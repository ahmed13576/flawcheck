/** Shared by the server before caching and the report before creating anchors. */
export interface TavilyResult {
  title: string;
  url: string;
}

export const MAX_RESULTS = 3;

export function publisherFor(designCode: unknown) {
  if (typeof designCode !== "string") return null;
  const match = /^(ASME B31\.3|API 570|API 574)(?:(?: ?[-–—] ?| )(\d{4})(?: edition)?)?$/i
    .exec(designCode.trim().replace(/\s+/g, " "));
  if (!match) return null;
  const code = match[1].toUpperCase();
  return { code, year: match[2], domain: code === "ASME B31.3" ? "asme.org" : "api.org" };
}

function matchesPublication(code: string, path: string) {
  if (code === "ASME B31.3") {
    return /^\/codes-standards\/find-codes-standards\/(?:b31-3-)?process-piping\/?$/i.test(path)
      || /^\/codes-standards\/(?:errata\/)?(?:asme[-_])?b31[.-]3[-_](?:\d{4}[-_])?errata(?:[-_]\d+)?\.pdf$/i.test(path);
  }
  const publication = /^\/(?:-\/media\/files\/|products-and-services\/)?(?:standards|publications)\/(?:errata\/)?([^/]+)\/?$/i.exec(path);
  if (!publication) return false;
  const api = /^(?:api[-_]?)?(?:(rp)[-_]?)?(570|574)(?:[-_](?:errata|addendum|\d{4})){0,2}(?:\.pdf)?$/i.exec(publication[1]);
  return api !== null && code === "API " + api[2] && (!api[1] || code === "API 574");
}

export function publisherSources(designCode: string, records: unknown): TavilyResult[] {
  const publisher = publisherFor(designCode);
  if (!publisher || !Array.isArray(records)) return [];
  const results: TavilyResult[] = [];
  const seen = new Set<string>();
  for (const item of records) {
    if (!item || typeof item.title !== "string" || item.title.length > 512 || !item.title.trim()
      || typeof item.url !== "string" || item.url.length > 2048) continue;
    const raw = item.url.trim();
    if (!/^https:\/\/[a-z.]+(?::443)?\//i.test(raw) || /[\\\s]/.test(raw)) continue;
    let url: URL;
    try { url = new URL(raw); } catch { continue; }
    if ((url.hostname !== publisher.domain && url.hostname !== "www." + publisher.domain)
      || !matchesPublication(publisher.code, url.pathname)) continue;
    // Generic publisher pages may list several editions. A dated file must
    // never send a reviewer to a different edition than the one selected.
    if (publisher.year && url.pathname.match(/\d{4}/g)?.some(year => year !== publisher.year)) continue;
    // Only the publication path identifies the reference. Drop tracking, redirects
    // and fragments, and never repeat an upstream title's edition claims.
    url.search = "";
    url.hash = "";
    const key = url.pathname.toLowerCase().replace(/\/$/, "").replace("/b31-3-process-piping", "/process-piping");
    if (seen.has(key)) continue;
    seen.add(key);
    const label = /\.pdf$/i.test(url.pathname) ? url.pathname.split("/").pop() : url.hostname;
    results.push({ title: publisher.code + " · " + label, url: url.href });
    if (results.length === MAX_RESULTS) break;
  }
  return results;
}
