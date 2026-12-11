/**
 * Startup auto-resume killswitch.
 *
 * When disabled (the DEFAULT, everywhere — local, Replit, production): no auto bulk write, illustration queue,
 * bulk publish, dialogue recheck, or illustration marker reset -> regen on server boot.
 *
 * WHY default-off in production too: every deploy/publish/restart on Replit boots the server, and the old
 * default (enabled outside NODE_ENV=development) scanned all ~135 books with unresolved [ILLUSTRATION:] markers and
 * every incomplete draft and started paid image + dialogue generation unattended — costing ~$300 before anyone noticed.
 *
 * To opt in deliberately, set ENABLE_STARTUP_AUTO_RESUME=true (and remove it again afterwards).
 * DISABLE_STARTUP_AUTO_RESUME=true always wins.
 */
export function isStartupAutoResumeDisabled(): boolean {
  if (process.env.DISABLE_STARTUP_AUTO_RESUME === "true") return true;
  return process.env.ENABLE_STARTUP_AUTO_RESUME !== "true";
}
