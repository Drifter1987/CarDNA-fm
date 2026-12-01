# app-grading.md — CarDNA graded before and after this pass

Two grades, one scale, one stage. **Before** is the state this chat inherited (Turn 41, as
`CarDNA-fm-tracker.md` recorded it). **After** is Turn 61. The scale is 0–10, where **10 is "finished for
the frontend-complete stage"** — the stage `instructions.md` §3 defines, not "ready to launch". Payments,
the European vendor and the catalogue licence are deliberately not built, so a 0 there is correct, not a fault.

Grades come from two kinds of evidence, and each row says which: **observed** in this chat's browser, or
**read** from the code. Nothing here is a measured load time; there is no devtools panel on this device.

| # | Area | Before | After | What changed | Evidence |
|---|---|---|---|---|---|
| 1 | VIN decoding (F-01, F-02) | 7 | 9 | vPIC's 104-field record, structural fallback, honest error banners — already live at Turn 41 | observed |
| 2 | Catalogue (F-03) | 7 | 9 | 319 brands, models, engines; nothing fetched to browse | observed |
| 3 | Accounts, roles, plans (F-07, F-08, F-30) | 5 | 9 | guest allowance under `guest`, carried into the account at sign-in; public front door | observed |
| 4 | Garage (F-04) | 4 | 9 | server sync, retry queue, undo, a refused export no longer dumps all cars (Turn 61) | observed + read |
| 5 | Export (F-06) | 5 | 9 | Markdown, CSV, real .xlsx, PDF; cache-first since Turn 60 | read |
| 6 | Private vault (F-05) | 7 | 9 | AES-256-GCM on the device, cipher text mirrored per account | observed |
| 7 | Staff console (F-10, F-24) | 3 | 9 | four tabs, filters, charts, count-only read-only "log in as" | observed |
| 8 | Waitlist (F-22) | 0 | 9 | a real Supabase row per address | observed |
| 9 | Recalls (F-16) | 0 | 8 | every campaign, folded; the query is make/model/year, not VIN-specific | observed |
| 10 | Shareable report (F-23) | 0 | 9 | `report.html?vin=`, no account, served from the cache | observed |
| 11 | Bulk VIN upload (F-17) | 3 | 8 | parses, validates, decodes and saves up to the plan's limit; **never driven with a real CSV here** | read + unverified |
| 12 | Per-account cloud (F-28) | 0 | 9 | recent lookups and vault blob in `cardna_cloud` | observed |
| 13 | Security posture | 3 | 8 | cache write moved server-side (D-17), RLS, publishable key only, addresses scrubbed. **Open:** addresses stay in git history; sign-ups open; repository public | observed (Supabase) + read |
| 14 | Publishing and privacy | 2 | 9 | the site carries the app only; the exclude list is defended twice | observed (404s) |
| 15 | Performance | 4 | 6 | cache-first decoding (no vPIC call for a filed car), every asset versioned since Turn 61, no third-party fonts or libraries. **Unchanged:** browsing still downloads `data/vehicles.csv` (1.1 MB) plus the engine file on first brand open | read — **not measured** |
| 16 | Accessibility and mobile | 4 | 7 | focus rings, reduced motion, labelled controls, Escape closes panels, 390 px and 320 px on most pages. **Unverified:** the keyboard pass and 320 px on the garage | observed |
| 17 | Copy and honesty | 6 | 9 | no fake price, no dead control, no silent failure; every unwired feature says so | observed |
| 18 | Document discipline | 4 | 9 | four documents, one tracker entry per turn, "verified" means verified | read |

**Before: about 3.4 / 10. After: about 8.6 / 10** (mean of the rows, for the frontend-complete stage).

## What is still not a 10, and who closes it

- **Payments (D-12) — 0, deliberately.** A card processor decision; until then checkout says "Coming soon".
- **European data (D-13) — 0, deliberately**, and with it the Pro promise and the overage figure.
- **Parts catalogue (D-14) — 0, deliberately.**
- **Transactional email (D-4) — 5**: the default Supabase mailer sends verification and recovery; a
  product-domain sender is the Boss's decision.
- **Performance — 6.** The one real gain left is not loading the 1.1 MB model file and the engine file until
  a brand is actually opened or searched. That is a real change, and it needs a decision on how much of the
  catalogue must be present at first paint.
- **Accessibility — 7.** Unverified, not unfinished: the keyboard pass and 320 px on the garage need a real
  device.

## How this was graded, and its limits

- Every 9 above rests on a check recorded in the tracker, in this chat's browser or against Supabase.
- **`tools/vin-compare.html` is an orphan page**: no page in the app links to it, so it is a second decoder
  reachable only by typing its URL. It is published on purpose, but it is the one duplicated surface found in
  the audit (Turn 61).
- **Index's tabs against the standalone pages** (Decode VIN / Brands / Pricing) is duplication by design: the
  tabs are the app shell, the pages are the deep links.
- **"Download DNA" and "Download everything"** are not duplicates: the first exports saved vehicles, the
  second the account's own JSON.
