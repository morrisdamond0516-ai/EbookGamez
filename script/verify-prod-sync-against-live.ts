/**
 * Compare every published local draft with the LIVE site (GET only) and make the local
 * ---PROD_SYNC--- stamps tell the truth.
 *
 *   node script/run-tsx.mjs script/verify-prod-sync-against-live.ts            # report only (default)
 *   node script/run-tsx.mjs script/verify-prod-sync-against-live.ts --apply    # also fix LOCAL stamps
 *   ... --only=630,724                                                          # limit to draft ids
 *
 * What --apply does (LOCAL database only — never writes to live):
 *   identical to live  -> stamp = current fingerprint + per-field hashes, productionUrl "verified-vs-live"
 *   differs from live  -> stamp fingerprint = DIFFERS-FROM-LIVE + list of what differs
 *                         (book then shows "Push update: cover+text" and is included in "Pending only" pushes)
 *   not on live        -> stamp = DIFFERS-FROM-LIVE, differs = ["not on live"]
 * Previous descriptions are saved to tmp/prod-sync-backup-<timestamp>.json before any write.
 *
 * Compared: title, text (CRLF + /uploads|/objstore illustration path form ignored), cover image
 * (byte size via HEAD, falling back to full byte hash).
 */
import "./load-env.ts";
import fs from "fs";
import path from "path";
import crypto from "crypto";
import pg from "pg";
import {
  computeDraftFieldHashes,
  computeDraftProdFingerprint,
  parseProdSyncFromDescription,
  withProdSyncInDescription,
  PROD_SYNC_DIFFERS_FINGERPRINT,
} from "../shared/prodSyncMetadata";
import { parseTitleRepairFromDescription } from "../shared/titleRepairMetadata";

const LIVE = process.env.LIVE_BASE_URL || "https://EbookGamez.replit.app";
const apply = process.argv.includes("--apply");
const onlyArg = process.argv.find((a) => a.startsWith("--only="));
const only = onlyArg ? new Set(onlyArg.slice(7).split(",").map(Number)) : null;

if (!process.env.ADMIN_PASSWORD) throw new Error("ADMIN_PASSWORD not set");
const loginRes = await fetch(`${LIVE}/api/admin/login`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ password: process.env.ADMIN_PASSWORD }),
  signal: AbortSignal.timeout(20000),
});
if (!loginRes.ok) throw new Error(`live login failed: ${loginRes.status}`);
const { token } = (await loginRes.json()) as { token: string };
const H = { "x-admin-token": token };

// READ-ONLY on live from here.
const listRes = await fetch(`${LIVE}/api/content-studio/drafts?status=all&limit=2000`, { headers: H, signal: AbortSignal.timeout(120000) });
const body: any = await listRes.json();
const liveList: any[] = Array.isArray(body) ? body : body.drafts ?? [];
const liveByTitle = new Map<string, any>();
for (const d of liveList) liveByTitle.set(String(d.title || "").toLowerCase().trim(), d);
console.log(`live drafts: ${liveList.length}`);

const norm = (c: string | null | undefined) =>
  (c || "").replace(/\r\n/g, "\n").split("/uploads/illustrations/").join("/objstore/illustrations/").trim();
const md5 = (b: Buffer | string) => crypto.createHash("md5").update(b).digest("hex");
const abs = (u: string) => (/^https?:/.test(u) ? u : `${LIVE}${u}`);

function localCover(url: string | null): { size: number; file: string } | null {
  if (!url) return null;
  const p = path.join(process.cwd(), url.replace(/^\//, ""));
  return fs.existsSync(p) ? { size: fs.statSync(p).size, file: p } : null;
}

async function coverVerdict(localUrl: string | null, liveUrl: string | null): Promise<"same" | "DIFFERENT" | "unknown"> {
  const lc = localCover(localUrl);
  if (!lc || !liveUrl) return "unknown";
  try {
    const head = await fetch(abs(liveUrl), { method: "HEAD", signal: AbortSignal.timeout(30000) });
    const len = Number(head.headers.get("content-length") || 0);
    if (head.ok && len > 0) return len === lc.size ? "same" : "DIFFERENT";
    const r = await fetch(abs(liveUrl), { signal: AbortSignal.timeout(60000) });
    if (!r.ok) return "unknown";
    const buf = Buffer.from(await r.arrayBuffer());
    return md5(buf) === md5(fs.readFileSync(lc.file)) ? "same" : "DIFFERENT";
  } catch {
    return "unknown";
  }
}

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const { rows } = await pool.query(
  `select id, title, content, cover_url, background_url, description, status from draft_ebooks where status='published' order by id`,
);
const targets = rows.filter((r) => !only || only.has(r.id));
console.log(`local published drafts to check: ${targets.length}`);

type Verdict = { id: number; title: string; verdict: "identical" | "differs" | "not_on_live" | "error"; differs: string[]; note: string };
const results: Verdict[] = [];
let idx = 0;
async function worker() {
  while (idx < targets.length) {
    const r = targets[idx++];
    let l = liveByTitle.get(String(r.title).toLowerCase().trim());
    let viaPrev = false;
    if (!l) {
      for (const p of parseTitleRepairFromDescription(r.description)?.previousTitles || []) {
        l = liveByTitle.get(p.toLowerCase().trim());
        if (l) { viaPrev = true; break; }
      }
    }
    if (!l) { results.push({ id: r.id, title: r.title, verdict: "not_on_live", differs: ["not on live"], note: "" }); continue; }
    try {
      const resp = await fetch(`${LIVE}/api/content-studio/drafts/${l.id}`, { headers: H, signal: AbortSignal.timeout(60000) });
      if (!resp.ok) { results.push({ id: r.id, title: r.title, verdict: "error", differs: [], note: `live GET ${resp.status}` }); continue; }
      const live: any = await resp.json();
      const differs: string[] = [];
      if (viaPrev || String(live.title || "").trim() !== String(r.title || "").trim()) differs.push("title");
      if (norm(r.content) !== norm(live.content)) differs.push("text");
      const cv = await coverVerdict(r.cover_url || r.background_url, live.coverUrl || live.backgroundUrl);
      if (cv === "DIFFERENT") differs.push("cover");
      results.push({
        id: r.id, title: r.title, verdict: differs.length ? "differs" : "identical", differs,
        note: cv === "unknown" ? "cover not comparable (file missing locally or live)" : "",
      });
    } catch (e: any) {
      results.push({ id: r.id, title: r.title, verdict: "error", differs: [], note: e.message });
    }
    if (results.length % 100 === 0) console.log(`  ...${results.length}/${targets.length}`);
  }
}
await Promise.all(Array.from({ length: 4 }, worker));
results.sort((a, b) => a.id - b.id);

const count = (v: Verdict["verdict"]) => results.filter((x) => x.verdict === v).length;
console.log(`\nidentical to live: ${count("identical")}`);
console.log(`differs from live: ${count("differs")}`);
console.log(`not on live:       ${count("not_on_live")}`);
console.log(`errors:            ${count("error")}`);
const byKind: Record<string, number> = {};
for (const x of results.filter((y) => y.verdict === "differs")) { const k = x.differs.join("+"); byKind[k] = (byKind[k] || 0) + 1; }
console.log("differs breakdown:", byKind);
for (const x of results.filter((y) => y.verdict !== "identical")) console.log(`  #${x.id} ${x.title.slice(0, 44)} :: ${x.verdict} ${x.differs.join("+")} ${x.note}`);
fs.writeFileSync("tmp/verify-prod-sync-report.json", JSON.stringify(results, null, 1));
console.log("report: tmp/verify-prod-sync-report.json");

if (!apply) {
  console.log("\n(report only — re-run with --apply to correct the LOCAL stamps)");
  await pool.end();
  process.exit(0);
}

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const backupFile = `tmp/prod-sync-backup-${stamp}.json`;
const byId = new Map(rows.map((r) => [r.id, r]));
fs.writeFileSync(backupFile, JSON.stringify(results.filter((x) => x.verdict !== "error").map((x) => ({ id: x.id, description: byId.get(x.id).description })), null, 0));
console.log(`\nbackup of descriptions: ${backupFile}`);

const now = new Date().toISOString();
let wrote = 0;
for (const x of results) {
  if (x.verdict === "error") continue;
  const r = byId.get(x.id);
  const draft = { title: r.title, content: r.content, coverUrl: r.cover_url, backgroundUrl: r.background_url };
  const prev = parseProdSyncFromDescription(r.description);
  const meta =
    x.verdict === "identical"
      ? { fingerprint: computeDraftProdFingerprint(draft), syncedAt: now, productionUrl: "verified-vs-live", fields: computeDraftFieldHashes(draft), verifiedAgainstLiveAt: now }
      : { fingerprint: PROD_SYNC_DIFFERS_FINGERPRINT, syncedAt: prev?.syncedAt || now, productionUrl: prev?.productionUrl, fields: computeDraftFieldHashes(draft), verifiedAgainstLiveAt: now, differs: x.differs };
  await pool.query(`update draft_ebooks set description = $1 where id = $2`, [withProdSyncInDescription(r.description, meta), x.id]);
  wrote++;
}
console.log(`local stamps rewritten: ${wrote}`);
await pool.end();
