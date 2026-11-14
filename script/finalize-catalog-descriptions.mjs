/**
 * Wait for the initial two batches, then normalize cached copy, retry unavailable
 * published-source lookups using the admin read endpoint, and verify the catalog.
 * Explicit maintenance command only; never imported by the application.
 */
import { readFile, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import pg from "pg";

const base = process.argv[2];
if (!base?.startsWith("https://")) throw new Error("Pass the verified production URL");
const dir = "generated-artifacts/catalog-descriptions";
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const deadline = Date.now() + 45 * 60 * 1000;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const publicBooks = async () => {
  const response = await fetch(`${base}/api/books`, { signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw new Error(`Catalog HTTP ${response.status}`);
  const data = await response.json();
  const books = Array.isArray(data) ? data : data.books;
  if (!Array.isArray(books)) throw new Error("Invalid catalog response");
  return books;
};
const readReport = async target => JSON.parse(await readFile(`${dir}/${target}-report.json`, "utf8"));
const run = target => new Promise((resolve, reject) => {
  const args = ["tsx", "script/rewrite-catalog-descriptions.ts", `--target=${target}`, "--cache-only", "--apply"];
  if (target === "production") args.push(`--url=${base}`);
  const child = spawn("npx", args, { stdio: "inherit" });
  child.on("error", reject);
  child.on("exit", code => code === 0 || code === 2 ? resolve() : reject(new Error(`${target} batch failed with exit code ${code}`)));
});

try {
  const expectedDev = Number((await pool.query("SELECT count(*) AS count FROM books")).rows[0].count);
  const expectedProd = (await publicBooks()).length;
  console.log(`Waiting for the initial ${expectedDev} preview and ${expectedProd} live listings to finish.`);
  for (;;) {
    let ready = false;
    try {
      const [dev, prod] = await Promise.all([readReport("development"), readReport("production")]);
      ready = dev.results.length >= expectedDev && prod.results.length >= expectedProd;
    } catch (error) {
      if (!["ENOENT", undefined].includes(error.code) && !(error instanceof SyntaxError)) throw error;
    }
    if (ready) break;
    if (Date.now() > deadline) throw new Error("Initial batches did not finish within the maintenance window");
    await sleep(10000);
  }
  console.log("Initial rewrite finished. Normalizing cached text and retrying unavailable source lookups.");
  await run("development");
  await run("production");
  const checks = [];
  const reports = await Promise.all([readReport("development"), readReport("production")]);
  const devBooks = (await pool.query("SELECT id,title,description FROM books")).rows;
  const prodBooks = await publicBooks();
  for (const [index, target] of ["development", "production"].entries()) {
    const report = reports[index];
    const books = index === 0 ? devBooks : prodBooks;
    const byId = new Map(books.map(book => [book.id, book]));
    const updated = report.results.filter(row => row.status === "updated");
    const blocked = report.results.filter(row => row.status === "blocked");
    const mismatches = updated.filter(row => {
      const current = byId.get(row.id);
      return !current || current.title !== row.title || current.description !== row.description;
    });
    const internalNotes = books.filter(book => /---[A-Z_]+---|WRITING_BRIEF|COVER_DEFERRED/.test(book.description || ""));
    checks.push({ target, total: books.length, updated: updated.length, blocked, mismatches: mismatches.map(row => row.id), internalNotes: internalNotes.map(book => book.id) });
  }
  await writeFile(`${dir}/final-verification.json`, JSON.stringify({ finishedAt: new Date().toISOString(), checks }, null, 2));
  console.log(JSON.stringify({ finalVerification: checks.map(({ blocked, ...check }) => ({ ...check, blocked: blocked.length })), report: `${dir}/final-verification.json` }));
  if (checks.some(check => check.mismatches.length || check.internalNotes.length)) process.exitCode = 1;
  else if (checks.some(check => check.blocked.length)) process.exitCode = 2;
} catch (error) {
  console.error(`Final verification stopped: ${error.message}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
