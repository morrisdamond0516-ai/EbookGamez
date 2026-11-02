---
name: Preview error attribution
description: Distinguishing embedded-preview browser errors from app-source failures.
---

Do not treat an anonymous error from an existing embedded preview as proof that the app source cannot parse. Require a script location or reproduction in a fresh browser before changing source based on that error.

**Why:** An existing preview repeatedly reported an anonymous syntax error while fresh Chromium sessions through both localhost and the development proxy rendered successfully without that error.

**How to apply:** For preview-only errors, compare fresh-browser behavior with the existing preview and keep browser error reporting separate from server process health.

Keep the optional Cartographer inspector disabled until its compatibility with the affected preview browser has been verified. Keep the runtime-error overlay enabled.

**Why:** Capturing the original browser ErrorEvent located the anonymous syntax error inside Cartographer's injected inline script. The affected browser reloaded without the error after that helper was removed.

**How to apply:** If structured runtime logs contain an empty stack, temporarily capture ErrorEvent filename, line, and column before changing application code. The overlay can omit that source information.
