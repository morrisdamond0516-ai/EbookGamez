---
name: Withdrawn-book purchase rights
description: How temporary catalog hiding should affect new sales versus existing customers
---
Temporarily hiding a book must block new purchases, including saved carts and subscription library checkouts, without revoking access that customers already paid for.

**Why:** These are separate decisions: withdrawing an incomplete listing from new sales should not silently invalidate an earlier customer's purchase. The user approved closing the hidden-book purchase gaps before publishing.

**How to apply:** Enforce availability on the server, before any payment or free-order shortcut. Preserve completed purchase entitlements and admin access; do not apply visibility filtering to payment fulfillment for an already-paid session.
