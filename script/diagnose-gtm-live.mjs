/**
 * Diagnose whether GTM/GA tags are present and reachable on live.
 * Does not modify anything.
 */
const LIVE = "https://ebookgamez.com";
const GTM_ID = "GTM-M7X424JG";
const EXPECTED_GA4 = "G-86TGGPV1F3";

async function checkPage(url) {
  const r = await fetch(url, {
    signal: AbortSignal.timeout(20000),
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    },
  });
  const html = await r.text();
  return {
    url,
    status: r.status,
    gtmInHtml: html.includes(GTM_ID),
    gtmScript: html.includes("googletagmanager.com/gtm.js"),
    dataLayer: html.includes("dataLayer"),
    noscript: html.includes(`ns.html?id=${GTM_ID}`),
    hardCodedGA4: html.includes(EXPECTED_GA4),
    hardCodedGtag: /gtag\(/i.test(html),
    csp: r.headers.get("content-security-policy"),
    xFrame: r.headers.get("x-frame-options"),
  };
}

async function checkGtmContainer() {
  const r = await fetch(`https://www.googletagmanager.com/gtm.js?id=${GTM_ID}`, {
    signal: AbortSignal.timeout(20000),
  });
  const js = await r.text();
  const ga4 = [...new Set([...js.matchAll(/\bG-[A-Z0-9]{6,}\b/g)].map((m) => m[0]))];
  const aw = [...new Set([...js.matchAll(/\bAW-\d+\b/g)].map((m) => m[0]))];
  const hasExpected = js.includes(EXPECTED_GA4);
  // Rough: published containers are large; unpublished / empty-ish may be tiny
  return {
    status: r.status,
    bytes: js.length,
    ga4Ids: ga4.slice(0, 20),
    adsIds: aw.slice(0, 20),
    hasExpectedGa4: hasExpected,
    mentionsDataLayer: js.includes("dataLayer"),
    mentionsConfig: /config|send_to|measurementId/i.test(js),
  };
}

const pages = await Promise.all([
  checkPage(`${LIVE}/`),
  checkPage(`${LIVE}/book/714`),
  checkPage("https://EbookGamez.replit.app/"),
]);

console.log("=== Live page tag install ===");
for (const p of pages) console.log(JSON.stringify(p, null, 2));

console.log("\n=== Published GTM container (gtm.js) ===");
const gtm = await checkGtmContainer();
console.log(JSON.stringify(gtm, null, 2));

if (!gtm.hasExpectedGa4) {
  console.log(
    "\nWARNING: Live GTM container does NOT contain",
    EXPECTED_GA4,
    "— GA4 config tag may not be published in GTM-M7X424JG.",
  );
}
if (gtm.adsIds.length === 0) {
  console.log(
    "\nNOTE: No Google Ads AW- IDs found in published GTM container. If Ads says 'tag not connected', Ads conversion tags may be missing or only linked via GA4.",
  );
}
