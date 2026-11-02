---
name: Preview error attribution
description: Distinguishing embedded-preview browser errors from app-source failures.
---

Do not treat an anonymous error from an existing embedded preview as proof that the app source cannot parse. Require a script location or reproduction in a fresh browser before changing source based on that error.

**Why:** An existing preview repeatedly reported an anonymous syntax error while fresh Chromium sessions through both localhost and the development proxy rendered successfully without that error.

**How to apply:** For preview-only errors, compare fresh-browser behavior with the existing preview and keep browser error reporting separate from server process health.
