// Customer checks, including rejected checkout attempts. Never completes payment,
// authenticates as a customer, or generates books.
// Chromium must already be installed; supply CHROME_PATH if it is not on PATH.
import puppeteer from "puppeteer";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

const base = process.env.AUDIT_BASE_URL || "http://127.0.0.1:5000";
const report = { base, checkedAt: new Date().toISOString(), checks: [], pageErrors: [] };
const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || "chromium",
  headless: true,
  args: ["--no-sandbox", "--disable-setuid-sandbox"],
});
const page = await browser.newPage();
page.on("pageerror", error => report.pageErrors.push(error.message));
const check = async (name, fn) => {
  try {
    const detail = await fn();
    report.checks.push({ name, passed: true, detail });
    console.log(`PASS ${name}`);
  } catch (error) {
    report.checks.push({ name, passed: false, error: error.message });
    console.log(`FAIL ${name}: ${error.message}`);
  }
};
const visit = async path => {
  const response = await page.goto(`${base}${path}`, { waitUntil: "networkidle2", timeout: 45000 });
  assert.equal(response?.status(), 200);
};

try {
  await page.setViewport({ width: 1440, height: 1000 });
  await check("Book page and full saved description", async () => {
    await visit("/book/725");
    await page.waitForSelector('[data-testid="text-book-description"]');
    const description = await page.$eval('[data-testid="text-book-description"]', e => ({
      text: e.textContent, clamp: getComputedStyle(e).webkitLineClamp,
    }));
    const book = await (await fetch(`${base}/api/books/725`)).json();
    assert.equal(description.text, book.description);
    assert.equal(description.clamp, "none");
    return { title: book.title, words: description.text.trim().split(/\s+/).length };
  });
  await check("Desktop branded Z and loaded italic font", async () => {
    const z = await page.evaluate(async () => {
      await document.fonts.load('italic 400 30px "Playfair Display"', "Z");
      const element = [...document.querySelectorAll("nav span")].find(e => e.textContent === "Z");
      const style = element && getComputedStyle(element);
      return {
        found: !!element, italic: style?.fontStyle, glow: style?.textShadow,
        loaded: document.fonts.check('italic 400 30px "Playfair Display"', "Z"),
      };
    });
    assert.ok(z.found && z.loaded);
    assert.equal(z.italic, "italic");
    assert.notEqual(z.glow, "none");
    return z;
  });
  await check("Free preview opens with real content", async () => {
    const banner = await page.$('[data-testid="button-cookie-decline"]');
    if (banner) await banner.click();
    await page.click('[data-testid="button-preview-book"]');
    await page.waitForSelector('[data-testid="button-close-flipbook-preview"]', { visible: true });
    await page.waitForFunction(() => document.body.textContent?.includes("Science Tools"), { timeout: 20000 });
    await page.click('[data-testid="button-close-flipbook-preview"]');
    return "Science chapter rendered in preview";
  });
  await check("Cart accepts the selected ebook", async () => {
    await visit("/book/725");
    await page.waitForSelector('[data-testid="button-cart-download"]');
    await page.click('[data-testid="button-cart-download"]');
    await visit("/cart");
    await page.waitForFunction(() => document.body.innerText.includes("Grade 3 Science"));
    return "Download edition appeared in cart; no checkout submitted";
  });
  await check("Catalog search finds the requested ebook", async () => {
    await visit("/catalog");
    await page.waitForSelector('[data-testid="input-navbar-search"]');
    await page.type('[data-testid="input-navbar-search"]', "Grade 3 Science");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => window.location.search.includes("Grade"));
    await page.waitForFunction(() => document.body.innerText.includes("Grade 3 Science"));
    return page.url();
  });
  for (const path of ["/", "/login", "/subscription", "/games", "/downloads", "/guides", "/about", "/privacy", "/terms"]) {
    await check(`Customer route ${path}`, async () => {
      await visit(path);
      const content = await page.$eval("body", e => e.innerText);
      assert.ok(content.length > 100);
      assert.ok(!/404 Page Not Found|Did you forget to add the page/i.test(content));
    });
  }
  await page.setViewport({ width: 402, height: 874 });
  await check("Phone menu preserves the styled Z", async () => {
    await visit("/book/725");
    await page.click('[aria-label="Open navigation menu"]');
    await page.waitForSelector('[role="dialog"]', { visible: true });
    const result = await page.evaluate(() => {
      const dialog = document.querySelector('[role="dialog"]');
      const z = [...(dialog?.querySelectorAll("span") || [])].find(e => e.textContent.trim() === "Z");
      return { italic: z && getComputedStyle(z).fontStyle, glow: z && getComputedStyle(z).textShadow };
    });
    assert.equal(result.italic, "italic");
    assert.notEqual(result.glow, "none");
    return result;
  });
  await check("Phone book page has no horizontal overflow", async () => {
    await visit("/book/725");
    const dimensions = await page.evaluate(() => ({
      viewport: innerWidth, content: document.documentElement.scrollWidth,
    }));
    assert.ok(dimensions.content <= dimensions.viewport);
    return dimensions;
  });
  await check("Paid download rejects anonymous access", async () => {
    const response = await fetch(`${base}/api/books/725/download?format=epub`);
    assert.equal(response.status, 401);
  });
  for (const id of [2, 3]) {
    await check(`Hidden book ${id} rejects public detail and preview requests`, async () => {
      for (const path of [`/api/books/${id}`, `/api/books/${id}/preview`]) {
        const response = await fetch(`${base}${path}`);
        assert.equal(response.status, 404);
      }
    });
    await check(`Hidden book ${id} cannot be purchased through a saved cart`, async () => {
      for (const purchaseType of ["download", "read_online", "bundle"]) {
        const response = await fetch(`${base}/api/checkout`, {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ items: [{ id, purchaseType }] }),
        });
        assert.equal(response.status, 409);
        assert.equal((await response.json()).code, "books_unavailable");
      }
    });
  }
  await check("Mixed cart rejects unavailable books without partial checkout", async () => {
    const response = await fetch(`${base}/api/checkout`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: [{ id: 725 }, { id: 2 }] }),
    });
    assert.equal(response.status, 409);
  });
  await check("Old hidden-book page links show no purchase buttons", async () => {
    await visit("/book/2");
    await page.waitForFunction(() => document.body.innerText.includes("Book Not Found"));
    assert.equal(await page.$('[data-testid="button-buy-download"]'), null);
    assert.equal(await page.$('[data-testid="button-buy-bundle"]'), null);
  });
  await check("No browser runtime exceptions", async () => assert.deepEqual(report.pageErrors, []));
} finally {
  await browser.close();
  await fs.mkdir("generated-artifacts/readiness", { recursive: true });
  await fs.writeFile("generated-artifacts/readiness/customer-smoke.json", JSON.stringify(report, null, 2));
}
const failed = report.checks.filter(check => !check.passed).length;
console.log(`${report.checks.length - failed}/${report.checks.length} checks passed`);
if (failed) process.exitCode = 1;
