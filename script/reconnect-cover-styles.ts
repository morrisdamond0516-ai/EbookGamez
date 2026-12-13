/**
 * Reconnect coverStyleId for drafts that have a cover image but no style
 * (fixes Cover Review "Existing Covers — Regen Later" orphans).
 *
 *   node script/run-tsx.mjs script/reconnect-cover-styles.ts
 *   node script/run-tsx.mjs script/reconnect-cover-styles.ts --dry-run
 *   node script/run-tsx.mjs script/reconnect-cover-styles.ts --ids=646,648,707
 */
import "./load-env.ts";
import { reconnectMissingCoverStyles } from "../server/coverRecovery";

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
const idsArg = args.find((a) => a.startsWith("--ids="));
const draftIds = idsArg
  ? idsArg
      .slice("--ids=".length)
      .split(",")
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => !Number.isNaN(n))
  : undefined;

console.log(`[Reconnect Styles] ${dryRun ? "DRY RUN — " : ""}scanning for covers missing coverStyleId...`);
const result = await reconnectMissingCoverStyles({ dryRun, draftIds });

for (const r of result.updated) {
  console.log(`  ✓ #${r.draftId} → ${r.style} (${r.source}) ${r.title}`);
}
console.log(
  `\n[Reconnect Styles] Done: ${result.updated.length} reconnected, ${result.skipped} skipped`,
);
process.exit(0);
