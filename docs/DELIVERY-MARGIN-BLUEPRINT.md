# Whistle Stop Grill & Bar — 3-Channel Zero-Loss Online Ordering & Delivery Blueprint

**Date:** December 5, 2026  
**Location:** Whistle Stop Grill & Bar — 915 Main Street, Safety Harbor, FL 34695  
**Toast POS Snapshot Audited:** `menus_v2_fresh_1425.json` (`lastUpdated: 2026-12-04T19:08:50Z`, `restaurantGuid: 18749390-3a68-4fe2-9630-055866067721`)  
**Channels in Scope (Strictly 3):**
1. **Toast Online Ordering (Pickup)** — 0% third-party commission (dine-in menu prices)
2. **DoorDash** — Basic (`15%`), Plus (`25%`), Premier (`30%`)
3. **Uber Eats** — Lite (`20%`), Plus (`25%`), Premium / Uber One (`30%`)

*(All website ordering buttons remain **PAUSED** until Toast POS passes our automated zero-margin-loss audit and Dawn/Raven confirm live storefront URLs inside all 3 merchant portals.)*

---

## 1. Executive Leak Scorecard (Live Toast POS Right Now)

Running `scripts/audit-delivery-margins.py` against Whistle Stop's live Toast Menus v2 export revealed **120 concrete margin and visibility leaks**. If online ordering or delivery apps were unpaused today, **every single matched item on the Delivery Menu would lose money** on a 20%, 25%, or 30% commission plan.

| Audit Category | Live Toast POS Finding | Business Impact |
| :--- | :---: | :--- |
| **Launch Readiness** | **BLOCKED** (`120` findings) | Zero matched items break even at 20%, 25%, or 30% commission |
| **Unmarked Menus on Delivery Apps** | **2 menus** (`Main Menu` + `Seasonal Menu 11 to 7pm`) | 98 dine-in-priced items exposed to `ORDERING_PARTNERS` (30% loss on every plate) |
| **Alcohol / Happy Hour / Specials Online** | **9 menus** (`408` items) | Liquor, Beer, Cocktails, Wine, Happy Hour, $5 Martini Monday & $6 Taco Monday exposed to `TOAST_ONLINE_ORDERING` |
| **Cheaper Than Dine-In on Delivery** | **5 items** | Priced *below* today's dine-in price before commission even hits (`-$3.07` to `-$6.46` loss/item @ 30%) |
| **Under Break-Even on Delivery** | **76 items** (`24` at 0% markup) | Average loss **`-$2.73`/item**, worst **`-$6.68`/item** (`Grouper Sandwich` & `Grouper Dinner`) @ 30% |
| **Zero-Loss OK at 30% Commission** | **0 of 81 matched items** | 100% of current Delivery Menu items bleed profit at 20%, 25%, and 30% |
| **Discontinued Items Still Live** | **5 items** | Customers can order `Scallops`, `Rice`, `Cheesecake`, `Pecan Pie`, `Peanut butter Pie` |
| **Missing Current Main Menu Items** | **11 items** | `Cheeseburger`, `WSG Chips`, `Kale Caesar`, `SHRIMP Tacos`, `Oreo Cheesecake`, etc. absent |
| **Un-Marked-Up Paid Modifier Groups** | **12 of 13 groups** (`63` paid options total) | Delivery Menu shares identical Toast modifier group GUIDs with Main Menu (0% markup on add-ons up to `$18.00`!) |

### The 5 Worst "Cheaper Than Dine-In" Leaks
| Item Name | Category | Dine-In Price | Current Delivery Price | Difference Before Commission | Net Payout @ 30% App | Total Loss Per Order | Break-Even @ 30% |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **NY Strip Steak Sandwich** | Sandwiches | $19.90 | $19.20 | -$0.70 | $13.44 | **-$6.46** | **$28.50** |
| **Steak Tacos** | Large Plates | $19.90 | $19.20 | -$0.70 | $13.44 | **-$6.46** | **$28.50** |
| **Chocolate Cake** | Desserts | $11.00 | $9.90 | -$1.10 | $6.93 | **-$4.07** | **$15.75** |
| **Key Lime Pie** | Desserts | $10.00 | $9.90 | -$0.10 | $6.93 | **-$3.07** | **$14.50** |
| **BBQ Burger** | Burgers | $17.00 | $16.80 | -$0.20 | $11.76 | **-$5.24** | **$24.50** |

### The 5 Discontinued Items Still Live on `Delivery Menu`
| Discontinued Item Still Live on Delivery Menu | Category | Stale Delivery Price | Required Action |
| :--- | :--- | :---: | :--- |
| **Scallops** | Small Plates | $20.40 | Delete / archive from `Delivery Menu` in Toast Web |
| **Rice** | Sides | $3.48 | Delete / archive from `Delivery Menu` in Toast Web |
| **Cheesecake** | Desserts | $9.90 | Delete / archive from `Delivery Menu` in Toast Web |
| **Pecan Pie** | Desserts | $9.90 | Delete / archive from `Delivery Menu` in Toast Web |
| **Peanut butter Pie** | Desserts | $9.90 | Delete / archive from `Delivery Menu` in Toast Web |

### The 11 Current `Main Menu` Items Missing from `Delivery Menu`
| Missing Main Menu Item | Category | Dine-In / Pickup Price | DD Basic (15%) | UE Lite (20%) | Plus (25%) | Premier (30%) |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: |
| **WSG Chips** | Small Plates | $14.00 | $16.50 | $17.50 | $18.75 | **$20.00** |
| **Naked WS Chips** | Small Plates | $8.00 | $9.50 | $10.00 | $10.75 | **$11.50** |
| **Kale Ceaser salad with Chix** | Salads | $16.00 | $19.00 | $20.00 | $21.50 | **$23.00** |
| **Paleo Bowl w Chicken** | Large Plates | $16.00 | $19.00 | $20.00 | $21.50 | **$23.00** |
| **Adult Tenders & Fries** | Large Plates | $14.00 | $16.50 | $17.50 | $18.75 | **$20.00** |
| **SHRIMP Taco Bowl** | Large Plates | $17.00 | $20.00 | $21.25 | $22.75 | **$24.50** |
| **SHRIMP Tacos** | Large Plates | $17.00 | $20.00 | $21.25 | $22.75 | **$24.50** |
| **Side Naked Chips** | Sides | $4.90 | $6.00 | $6.25 | $6.75 | **$7.00** |
| **Regular Cheesecake** | Desserts | $10.00 | $12.00 | $12.50 | $13.50 | **$14.50** |
| **Oreo Cheesecake** | Desserts | $13.00 | $15.50 | $16.25 | $17.50 | **$18.75** |
| **Cheeseburger** | Burgers | $17.00 | $20.00 | $21.25 | $22.75 | **$24.50** |

### The 9 Alcohol / Happy Hour / Promo Menus Leaking Into `TOAST_ONLINE_ORDERING`
| Toast POS Menu Name | Items Exposed | Leaked Visibility Flag | Required Action |
| :--- | :---: | :--- | :--- |
| **Liquor** | 166 | `TOAST_ONLINE_ORDERING` | Uncheck **Toast Online Ordering** (and verify **Ordering Partners** unchecked on menu & groups) |
| **Beer** | 42 | `TOAST_ONLINE_ORDERING` | Uncheck **Toast Online Ordering** (and verify **Ordering Partners** unchecked on menu & groups) |
| **Cocktails** | 52 | `TOAST_ONLINE_ORDERING` | Uncheck **Toast Online Ordering** (and verify **Ordering Partners** unchecked on menu & groups) |
| **Wine** | 34 | `TOAST_ONLINE_ORDERING` | Uncheck **Toast Online Ordering** (and verify **Ordering Partners** unchecked on menu & groups) |
| **Happy Hour Wednesday** | 36 | `TOAST_ONLINE_ORDERING` | Uncheck **Toast Online Ordering** (and verify **Ordering Partners** unchecked on menu & groups) |
| **Specials** | 19 | `TOAST_ONLINE_ORDERING` | Uncheck **Toast Online Ordering** (and verify **Ordering Partners** unchecked on menu & groups) |
| **Happy Hour** | 39 | `TOAST_ONLINE_ORDERING` | Uncheck **Toast Online Ordering** (and verify **Ordering Partners** unchecked on menu & groups) |
| **Martini Monday** | 12 | `TOAST_ONLINE_ORDERING` | Uncheck **Toast Online Ordering** (and verify **Ordering Partners** unchecked on menu & groups) |
| **Taco Monday** | 8 | `TOAST_ONLINE_ORDERING` | Uncheck **Toast Online Ordering** (and verify **Ordering Partners** unchecked on menu & groups) |

> **Also exposed to `ORDERING_PARTNERS` (3rd-party delivery apps):**
> - `Main Menu` (`93` items) — currently has `ORDERING_PARTNERS` checked!
> - `Seasonal Menu 11 to 7pm` (`5` items at `$10.99`) — currently has `ORDERING_PARTNERS` checked (`-$3.30` loss per item at 30%)!

---

## 2. The Zero-Loss Math (Why "30% Markup" Still Loses 9% Every Order)

Delivery apps calculate their commission on the **marked-up customer price**, NOT on the original dine-in price. That is why a flat 30% markup on a 30% commission app still loses **9.0% of gross sales** on every single ticket.

### Exact Formula (Zero-Loss Retention — Excluding Normal Dine-In Card Processing)
Toast's normal dine-in card processing fee is already built into dine-in menu pricing, so the break-even formula targets **100.0%+ of Whistle Stop's full dine-in menu price** (plus optional to-go packaging cushion `pkg`, e.g., `$0.00` or `$0.75`):

```text
raw_delivery_price     = (dine_in_price + packaging) / (1 - commission_rate)
final_delivery_price   = ceil(raw_delivery_price * 4) / 4   (rounded UP to nearest $0.25)
```

Because we round **UP** to clean `$0.25` increments using exact decimal math, every single item and every single paid modifier option is mathematically guaranteed to satisfy:

```text
final_delivery_price × (1 - commission_rate)  >=  dine_in_price + packaging
```

*(Verified automatically across all **92 priced Main Menu items** and all **63 paid modifier options** across 15%, 20%, 25%, and 30% tiers inside `scripts/audit-delivery-margins.py`.)*

### Commission Tier Multiplier Reference

| Channel & Plan Tier | App Commission (`c`) | True Break-Even Markup `c / (1 - c)` | Formula Divisor `(1 - c)` | `$17.00` Burger Price | Net Payout to Whistle Stop | Net vs. Dine-In |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **Toast Online Ordering (Pickup)** | **0%** | **+0.00%** | `÷ 1.00` | **$17.00** | **$17.00** | `$0.00` (100.0%) |
| **DoorDash Basic** | **15%** | **+17.65%** | `÷ 0.85` | **$20.00** | **$17.00** | `$0.00` (100.0%) |
| **Uber Eats Lite** | **20%** | **+25.00%** | `÷ 0.80` | **$21.25** | **$17.00** | `$0.00` (100.0%) |
| **DoorDash Plus / Uber Eats Plus** | **25%** | **+33.33%** | `÷ 0.75` | **$22.75** | **$17.06** | `+$0.06` (100.4%) |
| **DoorDash Premier / Uber Eats Premium (Uber One)** | **30%** | **+42.86%** | `÷ 0.70` | **$24.50** | **$17.15** | `+$0.15` (100.9%) |
| **30% Tier + `$0.75` To-Go Packaging** | **30%** | **+42.86% + pkg** | `(D+$0.75) ÷ 0.70` | **$25.50** | **$17.85** | `+$0.10` over `$17.75` |

### Proof: Flat Markup Trap vs. True Break-Even (Example: `$17.00` Whistle Stop Burger)

| Strategy | Listed App Price | Commission Rate | App Takes | Whistle Stop Net | Profit / Loss vs. `$17.00` Dine-In |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Current Stale Delivery Menu** (`BBQ Burger`) | `$16.80` | `30%` | `$5.04` | **`$11.76`** | **`-$5.24` (`-30.8%` LOST!)** |
| **Naive Flat +25% Markup** on 25% App | `$21.25` | `25%` | `$5.31` | **`$15.94`** | **`-$1.06` (`-6.25%` LOST!)** |
| **Naive Flat +30% Markup** on 30% App | `$22.10` | `30%` | `$6.63` | **`$15.47`** | **`-$1.53` (`-9.00%` LOST!)** |
| **Naive Flat +25% Markup** on 30% App | `$21.25` | `30%` | `$6.38` | **`$14.88`** | **`-$2.13` (`-12.5%` LOST!)** |
| **True Zero-Loss Break-Even (+33.33%)** on 25% App | **`$22.75`** | `25%` | `$5.69` | **`$17.06`** | **`+$0.06` (100.4% RETAINED)** |
| **True Zero-Loss Break-Even (+42.86%)** on 30% App | **`$24.50`** | `30%` | `$7.35` | **`$17.15`** | **`+$0.15` (100.9% RETAINED)** |

> **Operating Tip for Mixed Tiers:** If DoorDash is on a lower tier (e.g., 25% Plus) and Uber Eats is on 30% Premium, pricing the single `Delivery Menu` at the **30% Premier tier** is the fastest, safest zero-maintenance setup (you keep 100%+ on Uber Eats and gain an extra ~5% packaging/profit cushion on DoorDash). Alternatively, Toast allows two partner menus (`Delivery Menu — 25%` and `Delivery Menu — 30%`) if Dawn wants lower customer prices on the 25% app.

---

## 3. Storefront URL Verification Status (3 Channels)

External verification on December 5, 2026 (`storefront-verification.md`) identified critical storefront URL mismatches that Dawn/Raven must confirm in a quick 60-second merchant portal check before unpausing `site/data/site.json`:

1. **Toast Online Ordering (Pickup):**
   - `https://www.toasttab.com/whistle-stop-grill-bar-915-main-street/` redirects to canonical `https://order.toasttab.com/online/whistle-stop-grill-bar-915-main-street`.
   - The slug `whistle-stop-grill-bar-915-main-street` is verified active for eGift Cards, but Online Ordering is **not indexed** in Google Search and live enablement is bot-gated (Cloudflare 403).
   - **Action:** Keep Online Ordering OFF until all 9 alcohol/promo menus have `TOAST_ONLINE_ORDERING` unchecked, then confirm the exact Online Ordering URL in Toast Web.
2. **DoorDash:**
   - Current `site.json` link (`...-11f5ecc1-f640-4fbe-b46a-8d5620f68955/`) has **zero** Google index presence and is a non-standard UUIDv4.
   - Google indexes `https://www.doordash.com/store/whistle-stop-grill-and-bar-safety-harbor-1145155/` as Whistle Stop Grill and Bar — Safety Harbor.
   - **Action:** Confirm Store ID `1145155` inside DoorDash Merchant Portal → **View Store** (and verify no duplicate store exists) before replacing the broken UUID link in `site.json`.
3. **Uber Eats:**
   - **Duplicate / ghost store confirmed in Google Search:** BOTH `.../zy-ne-DhQW-IryRjRNjCIg` (`site.json`) AND `.../iK5xW4l0Wpaj0Z8Xx23HRA` index for 915 Main Street, Safety Harbor, FL 34695 — and **both currently show "no longer available"** in Google snippets.
   - **Action:** Check Uber Eats Manager → **View Store on Uber Eats** to confirm which URL belongs to Dawn's active Toast-integrated store, and open a Support ticket to permanently close/merge the unused duplicate URL.

---

## 4. Click-by-Click Toast Web & Partner Portal Fix Procedure

Execute these steps **in exact order** inside Toast Web (`pos.toasttab.com`), DoorDash Merchant Portal, and Uber Eats Manager. Always click **Save** and **Publish all changes** at the end of Toast Web edits.

### Step 1 — Prevent Double-Markup (Critical First Check!)
1. In **Toast Web**, navigate to **Takeout & delivery → Third-party ordering → Menu pricing** (or **Integrations → DoorDash / Uber Eats settings**).
2. Confirm any automatic **"Increase prices by %"** / integration percentage markup is set to **`0%`**.
   - *Why:* Because we are maintaining a dedicated `Delivery Menu` with exact quarter-dollar break-even prices, leaving Toast's auto-percentage turned ON would **double-markup** every dish (e.g., +43% on top of +30% = +86%!).
3. Also verify inside **DoorDash Merchant Portal** and **Uber Eats Manager** that no portal-side blanket percentage inflation is stacked on top of the Toast-synced `Delivery Menu`.

### Step 2 — Lock Menu Visibility (Plug All 11 Menu Leaks)
In **Toast Web → Menus → Menu Manager** (or **Advanced Properties → Show/Hide → Visible To**):
1. Open **`Main Menu`** → under **Visibility**, **UNCHECK `Ordering Partners`** (3rd-party delivery apps). Keep **POS**, **Kiosk** (if used), and **Toast Online Ordering** (Pickup) CHECKED.
2. Open **`Seasonal Menu 11 to 7pm`** → **UNCHECK `Ordering Partners`**. Keep **POS** and **Toast Online Ordering** (only if you want 11 AM–7 PM pickup specials online; otherwise POS-only).
3. Open **ALL 9** Alcohol / Happy Hour / Weekly Special menus and **UNCHECK `Toast Online Ordering`** AND verify **`Ordering Partners` is UNCHECKED** (both at Menu level and Child Group level):
   - `Liquor` (`166` items)
   - `Beer` (`42` items)
   - `Cocktails` (`52` items)
   - `Wine` (`34` items)
   - `Happy Hour` (`39` items)
   - `Happy Hour Wednesday` (`36` items)
   - `Specials` (`19` items)
   - `Martini Monday` (`12` items)
   - `Taco Monday` (`8` items)
4. Open **`Delivery Menu`** → verify **ONLY `Ordering Partners`** is CHECKED (**UNCHECK** POS, Kiosk, and Toast Online Ordering so dine-in/pickup guests never see marked-up delivery prices!).

### Step 3 — Clean Discontinued Items & Orphan Duplicates on `Delivery Menu`
1. Inside **`Delivery Menu`**, **DELETE / ARCHIVE** all 5 discontinued items:
   - `Scallops` (`$20.40` in Small Plates)
   - `Rice` (`$3.48` in Sides)
   - `Cheesecake` (`$9.90` in Desserts)
   - `Pecan Pie` (`$9.90` in Desserts)
   - `Peanut butter Pie` (`$9.90` in Desserts)
2. Delete the 2 stale orphan copies in `Delivery Menu → Desserts` (`Chocolate Cake` `$9.90` and `Key Lime Pie` `$9.90`), then **Deep Copy** the current `Chocolate Cake` (`$11.00`) and `Key Lime Pie` (`$10.00`) from `Main Menu` so Toast inventory/86'ing stays synchronized.

### Step 4 — Add Missing Current `Main Menu` Items (11 Items)
Use **Deep Copy** (never shared/shallow copy for pricing!) from `Main Menu` into `Delivery Menu` for the 11 missing items — or intentionally omit any item that does not travel well:
- **Small Plates:** `WSG Chips`, `Naked WS Chips`
- **Salads:** `Kale Ceaser salad with Chix`
- **Large Plates:** `Paleo Bowl w Chicken`, `Adult Tenders & Fries`, `SHRIMP Taco Bowl`, `SHRIMP Tacos`
- **Sides:** `Side Naked Chips`
- **Desserts:** `Regular Cheesecake`, `Oreo Cheesecake`
- **Burgers:** `Cheeseburger`

### Step 5 — Apply Exact Zero-Loss Prices to Every `Delivery Menu` Item
1. Confirm your active commission rate inside **DoorDash Merchant Portal** (`15%`, `25%`, or `30%`) and **Uber Eats Manager** (`20%`, `25%`, or `30%`).
2. Using Section 7 (or `whistle-stop-delivery-pricing-table-2026-12-05.csv`), enter the exact quarter-dollar break-even price for **every item** in `Delivery Menu` (set Pricing Strategy to **Menu-Specific Price** or use deep-copied Delivery items so dine-in `Main Menu` prices are NEVER altered!).
3. **Fresh Gulf Grouper Market Price Guard:**
   - **Recommended:** Remove `Grouper Sandwich`, `Grouper Dinner`, and `Add ons Protein → Grouper` from `Delivery Menu` so Market-Price Gulf Grouper stays **Dine-In & Toast Pickup Only** (protects margins during seasonal catch spikes, and our automated Worker watchdog explicitly permits Grouper to be Pickup-only).
   - **Alternative (if keeping Grouper on Delivery):** Do NOT price off `$26.00` — price off a **`$28.00–$30.00`** market cushion:
     - Off `$28.00`: `15%` = **`$33.00`** | `20%` = **`$35.00`** | `25%` = **`$37.50`** | `30%` = **`$40.00`**
     - Off `$30.00`: `15%` = **`$35.50`** | `20%` = **`$37.50`** | `25%` = **`$40.00`** | `30%` = **`$43.00`**

### Step 6 — Deep-Copy & Mark Up All 13 Paid Modifier Groups
**CRITICAL:** Currently, `Delivery Menu` shares **12 of 13** paid modifier groups directly with `Main Menu` (identical Toast GUIDs). If you edit a shared modifier group directly, you will accidentally raise dine-in prices!
1. For each of the **13 paid modifier groups** in Section 8 (`Extra Wing Sauce`, `Salad Mods`, `Sides (One)`, `Sides (Two)`, `Sandwich Mods`, `Wrap Mods`, `Besnik Wrap Mods`, `Dinner Mods`, `Protien`, and the 4 `Choice of Protein` groups):
   - In Toast Web → **Menus → Modifier Groups**, click **Deep Copy** and rename to `[Original Name] (Delivery)` (e.g., `Sides (One) (Delivery)`).
   - Enter the exact break-even modifier prices from Section 8.
   - Replace the old shared modifier group on every `Delivery Menu` item with the new `(Delivery)` modifier group.
2. Pay special attention to **`Protien` (`Codd $18.00`, `Shrimp $17.00`)** — at 30% commission without markup, this single modifier leaks `-$5.40` / `-$5.10` per dish! Marked up to **`$25.75` / `$24.50`** at 30%, it retains 100%+.

### Step 7 — Protect the Kitchen During Peak Hours (Fri/Sat 6:00–8:30 PM)
1. **Toast Online Ordering Throttling:** In Toast Web → **Takeout & delivery → Takeout/delivery → Order Throttling**, set a maximum order cap during Friday & Saturday dinner rush (`6:00 PM–8:30 PM ET`), e.g., **max 4–6 online orders per 15 minutes**, and increase default prep time from `20 min` to **`35–45 min`** during peak patio hours.
2. **DoorDash & Uber Eats:** Set extended peak prep time (`35–45 min`) for Friday/Saturday `6:00–8:30 PM` in Merchant Portal hours/prep settings, and train managers to use **Busy Kitchen (+15 min)** rather than letting tickets pile up and trigger late-order refunds.
3. Click **Save** and **Publish all changes** in Toast Web!

---

## 5. Florida Marketplace Facilitator Sales Tax Accounting Check

Under **Florida Statute § 212.0596** (Marketplace Facilitator Law, effective July 1, 2021):
- **DoorDash & Uber Eats:** Both platforms act as **Marketplace Facilitators** and automatically collect and remit Florida's **6% state sales tax + 1% Pinellas County discretionary sales surtax (`7.0%` total in Safety Harbor)** directly to the **Florida Department of Revenue (FL DOR)** on Whistle Stop's behalf.
- **Toast Online Ordering (Pickup):** Direct-to-restaurant sale — Whistle Stop collects and remits the `7.0%` Pinellas County sales tax normally on its monthly Form DR-15 (identical to dine-in and phone takeout).

> **CRITICAL BOOKKEEPER CHECKLIST (Avoid Double-Paying 7% Tax!):**
> 1. In **Toast Web → Reports → Sales → Sales Summary / Tax Summary**, verify that third-party orders are properly mapped to **Marketplace Facilitator Tax** (excluded from restaurant-collected tax liability).
> 2. Have Whistle Stop's bookkeeper confirm that monthly **Florida Form DR-15** taxable gross sales **deduct / exempt** DoorDash and Uber Eats Marketplace Facilitator sales so Whistle Stop is **NOT** paying 7% out of pocket on orders where DoorDash/Uber Eats already remitted the tax to FL DOR!
> 3. Keep monthly DoorDash & Uber Eats Marketplace Tax Statements in accounting records as audit documentation.

---

## 6. End-to-End Pre-Launch Verification Protocol

Online ordering on `whistlestopgrill.com/order.html` stays **PAUSED** until all 4 gates pass:

### Gate 1 — Automated Cloudflare Worker Watchdog (`BLOCKED` → `READY`)
- After clicking **Publish all changes** in Toast Web, trigger a Toast sync (or wait for the automatic sync cycle) and check `/api/admin/toast-status`.
- The automated watchdog (`auditToastDeliveryReadiness` in `worker/toast.js`, cached in KV `toast:delivery_audit`) checks all 7 leak categories automatically:
  1. `alcoholOrPromoOnline === 0`
  2. `unmarkedMenusOnPartners === 0`
  3. `deliveryMenuVisibilityLeaks === 0` *(verifies `Delivery Menu` has `ORDERING_PARTNERS` and does NOT expose `+43%` prices to `POS`, `KIOSK`, or `TOAST_ONLINE_ORDERING`)*
  4. `underMarginItems.cheaperThanDineInCount === 0` and `underBreakevenCount === 0`
  5. `discontinuedOnDelivery === 0`
  6. `missingFromDelivery === 0` *(Fresh Gulf Grouper Sandwich, Grouper Dinner, and Add-on Grouper are exempt when kept Pickup-only)*
  7. `unmarkedPaidModifiers === 0`
- Confirm `deliveryReadiness.ready === true` and `blockerCount === 0`.

### Gate 2 — Local CLI Strict Margin Gate
Run the local auditor against a fresh Toast Menus v2 export:
```bash
python scripts/audit-delivery-margins.py --input <fresh_menus_v2.json> --commission-pct 30 --strict
```
Must return **exit code `0`** (`READY`, `0` findings, self-assertion PASSED; enforces the same `Delivery Menu` visibility lock and Grouper Pickup-only exemption as Gate 1).

### Gate 3 — Storefront URL Confirmation (60-Second Portal Check)
Dawn/Raven send back the 3 verified live storefront URLs from Toast Web, DoorDash Merchant Portal (`1145155`), and Uber Eats Manager (confirming active UUID + support ticket filed to remove duplicate ghost store).

### Gate 4 — 3 Live Penny-Accurate Test Orders (Before Unpausing `/order.html`)
Place **one real small test order** (e.g., 1 burger + 1 paid modifier such as `Mac & Cheese` side upgrade or `Add Bacon`) on each of the 3 channels:
1. **Toast Online Ordering (Pickup):** Verify dine-in pricing, KDS ticket printing + modifiers, 7% Pinellas tax collected normally, and zero alcohol/HH menus visible.
2. **DoorDash:** Verify marked-up item + marked-up modifier prices, KDS ticket printing, 86'd item sync (86 one test item in Toast POS and confirm it marks Out of Stock on DoorDash within minutes, then restore), and inspect the **DoorDash Merchant Portal Payout Breakdown** to confirm net payout equals **`>= 100.0%` of dine-in price**.
3. **Uber Eats:** Same KDS, modifier, 86'd sync, and **Uber Eats Manager Payout Breakdown** check confirming net payout equals **`>= 100.0%` of dine-in price**.

Only after **all 4 gates pass**, Nick/Antigravity updates `site/data/site.json` (`ordering.channels.toastPickup`, `doorDash`, `uberEats` → `true` with the 3 confirmed portal URLs), wires/restores the live channel ordering buttons in `site/order.html` and `site/js/pickup-order.js`, regenerates schema via `generate-schema.py`, and deploys.

---

## 7. Complete Item-by-Item Zero-Loss Pricing Tables (All 92 Priced Main Menu Items + 5 Seasonal Items)

*Every price below is rounded UP to the nearest `$0.25` using exact decimal math (`ceil((dine_in + pkg) / (1 - c) * 4) / 4`), guaranteeing `>= 100.0%` dine-in net retention at every tier. Also available as a ready-to-import spreadsheet in `whistle-stop-delivery-pricing-table-2026-12-05.csv`.*

*(Note: `Water` at `$0.00` is the 93rd Main Menu item and requires no markup.)*

### Small Plates (12 items)

| Toast POS Item Name | Dine-In / Toast Pickup (0%) | Current Delivery Price | Current Loss @ 30% | DD Basic (15%) | UE Lite (20%) | Plus (25%) | Premier (30%) | 30% + $0.75 Pkg | Status / Action |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| Corn Fritters *(Florida Real Corn Fritters)* | $12.00 | $14.00 | -$2.20 | $14.25 | $15.00 | $16.00 | **$17.25** | $18.25 | Under break-even — Reprice |
| Buffalo Cauliflower *(Buffalo Cauliflower Bites)* | $12.00 | $13.20 | -$2.76 | $14.25 | $15.00 | $16.00 | **$17.25** | $18.25 | Under break-even — Reprice |
| Whistle Stop Wings | $16.00 | $18.80 | -$2.84 | $19.00 | $20.00 | $21.50 | **$23.00** | $24.00 | Under break-even — Reprice |
| Buffalo Shrimp *(Buffalo Style Shrimp)* | $14.00 | $16.80 | -$2.24 | $16.50 | $17.50 | $18.75 | **$20.00** | $21.25 | Under break-even — Reprice |
| Fried Green Tomatos *(WS Fried Green Tomatoes)* | $12.00 | $14.40 | -$1.92 | $14.25 | $15.00 | $16.00 | **$17.25** | $18.25 | Under break-even — Reprice |
| Fried Pickle Chips *(Love Pickles? (Fried Pickle Chips))* | $11.00 | $12.00 | -$2.60 | $13.00 | $13.75 | $14.75 | **$15.75** | $17.00 | Under break-even — Reprice |
| Smoked Fish Spread | $15.00 | $17.00 | -$3.10 | $17.75 | $18.75 | $20.00 | **$21.50** | $22.50 | Under break-even — Reprice |
| Roasted Brussel Sprouts *(WS Brussels Sprouts)* | $11.00 | $13.00 | -$1.90 | $13.00 | $13.75 | $14.75 | **$15.75** | $17.00 | Under break-even — Reprice |
| Ahi Tuna *(Ahi Tuna Plate)* | $18.00 | $20.20 | -$3.86 | $21.25 | $22.50 | $24.00 | **$25.75** | $27.00 | Under break-even — Reprice |
| Frizzled Onions | $10.00 | $11.00 | -$2.30 | $12.00 | $12.50 | $13.50 | **$14.50** | $15.50 | Under break-even — Reprice |
| WSG Chips *(WS Potato Chips)* | $14.00 | — | — | $16.50 | $17.50 | $18.75 | **$20.00** | $21.25 | **MISSING** — Add to Delivery Menu |
| Naked WS Chips *(Naked WS Potato Chips)* | $8.00 | — | — | $9.50 | $10.00 | $10.75 | **$11.50** | $12.50 | **MISSING** — Add to Delivery Menu |

### Salads (5 items)

| Toast POS Item Name | Dine-In / Toast Pickup (0%) | Current Delivery Price | Current Loss @ 30% | DD Basic (15%) | UE Lite (20%) | Plus (25%) | Premier (30%) | 30% + $0.75 Pkg | Status / Action |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| Black & Blue NY Strip Salad *(Black & Blue Steak Salad)* | $18.90 | $19.20 | -$5.46 | $22.25 | $23.75 | $25.25 | **$27.00** | $28.25 | Under break-even — Reprice |
| Main Street Cobb Salad *(915 Main St Cobb Salad)* | $16.00 | $19.20 | -$2.56 | $19.00 | $20.00 | $21.50 | **$23.00** | $24.00 | Under break-even — Reprice |
| Mediterranean Salad *(Chopped Mediterranean Salad)* | $16.00 | $18.00 | -$3.40 | $19.00 | $20.00 | $21.50 | **$23.00** | $24.00 | Under break-even — Reprice |
| Ahi Tuna Salad *(Seared Ahi Tuna Salad)* | $18.00 | $21.60 | -$2.88 | $21.25 | $22.50 | $24.00 | **$25.75** | $27.00 | Under break-even — Reprice |
| Kale Ceaser salad with Chix *(Kale Caesar Salad with Grilled Chicken)* | $16.00 | — | — | $19.00 | $20.00 | $21.50 | **$23.00** | $24.00 | **MISSING** — Add to Delivery Menu |

### Sandwiches (7 items)

| Toast POS Item Name | Dine-In / Toast Pickup (0%) | Current Delivery Price | Current Loss @ 30% | DD Basic (15%) | UE Lite (20%) | Plus (25%) | Premier (30%) | 30% + $0.75 Pkg | Status / Action |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| Grouper Sandwich *(Fresh Gulf Grouper Sandwich)* | $26.00 | $27.60 | -$6.68 | $30.75 | $32.50 | $34.75 | **$37.25** | $38.25 | Under break-even — Reprice (**Grouper Guard**: Pickup-only or $28–$30 cushion) |
| NY Strip Steak Sandwich | $19.90 | $19.20 | -$6.46 | $23.50 | $25.00 | $26.75 | **$28.50** | $29.50 | **CHEAPER THAN DINE-IN** — Urgent reprice |
| Salmon BLT | $20.00 | $22.60 | -$4.18 | $23.75 | $25.00 | $26.75 | **$28.75** | $29.75 | Under break-even — Reprice |
| Harbor-Q Pork *(Pulled Pork Sandwich)* | $16.00 | $18.00 | -$3.40 | $19.00 | $20.00 | $21.50 | **$23.00** | $24.00 | Under break-even — Reprice |
| Shrimp Po Boy | $17.00 | $18.00 | -$4.40 | $20.00 | $21.25 | $22.75 | **$24.50** | $25.50 | Under break-even — Reprice |
| BLFGT | $14.00 | $16.80 | -$2.24 | $16.50 | $17.50 | $18.75 | **$20.00** | $21.25 | Under break-even — Reprice |
| Cilantro Ranch Sandwich *(WS Cilantro Ranch Chicken Sandwich)* | $16.00 | $18.00 | -$3.40 | $19.00 | $20.00 | $21.50 | **$23.00** | $24.00 | Under break-even — Reprice |

### Wraps (3 items)

| Toast POS Item Name | Dine-In / Toast Pickup (0%) | Current Delivery Price | Current Loss @ 30% | DD Basic (15%) | UE Lite (20%) | Plus (25%) | Premier (30%) | 30% + $0.75 Pkg | Status / Action |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| Florida Club Wrap | $17.00 | $19.20 | -$3.56 | $20.00 | $21.25 | $22.75 | **$24.50** | $25.50 | Under break-even — Reprice |
| WS Spicy Chicken Wrap | $16.00 | $19.20 | -$2.56 | $19.00 | $20.00 | $21.50 | **$23.00** | $24.00 | Under break-even — Reprice |
| Buffalo Chicken Wrap *(Buffalo Style Chicken Wrap)* | $16.00 | $18.00 | -$3.40 | $19.00 | $20.00 | $21.50 | **$23.00** | $24.00 | Under break-even — Reprice |

### Flatbreads (4 items)

| Toast POS Item Name | Dine-In / Toast Pickup (0%) | Current Delivery Price | Current Loss @ 30% | DD Basic (15%) | UE Lite (20%) | Plus (25%) | Premier (30%) | 30% + $0.75 Pkg | Status / Action |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| Steak and Arugula Flatbread *(Sliced Steak & Arugula Flatbread)* | $18.90 | $19.20 | -$5.46 | $22.25 | $23.75 | $25.25 | **$27.00** | $28.25 | Under break-even — Reprice |
| Uptown Chicken Flatbread | $16.00 | $16.80 | -$4.24 | $19.00 | $20.00 | $21.50 | **$23.00** | $24.00 | Under break-even — Reprice |
| Garden Veggie Flatbread *(Veggie Garden Flatbread)* | $15.00 | $15.60 | -$4.08 | $17.75 | $18.75 | $20.00 | **$21.50** | $22.50 | Under break-even — Reprice |
| Faroe Island Grilled Salmon Flatbread | $20.00 | $21.60 | -$4.88 | $23.75 | $25.00 | $26.75 | **$28.75** | $29.75 | Under break-even — Reprice |

### Large Plates (15 items)

| Toast POS Item Name | Dine-In / Toast Pickup (0%) | Current Delivery Price | Current Loss @ 30% | DD Basic (15%) | UE Lite (20%) | Plus (25%) | Premier (30%) | 30% + $0.75 Pkg | Status / Action |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| Grouper Dinner *(Fresh Gulf Grouper Dinner)* | $26.00 | $27.60 | -$6.68 | $30.75 | $32.50 | $34.75 | **$37.25** | $38.25 | Under break-even — Reprice (**Grouper Guard**: Pickup-only or $28–$30 cushion) |
| Faroe Island Salmon | $20.00 | $22.80 | -$4.04 | $23.75 | $25.00 | $26.75 | **$28.75** | $29.75 | Under break-even — Reprice |
| Mojo Pork Tacos | $16.00 | $18.00 | -$3.40 | $19.00 | $20.00 | $21.50 | **$23.00** | $24.00 | Under break-even — Reprice |
| Steak Frites | $23.00 | $27.60 | -$3.68 | $27.25 | $28.75 | $30.75 | **$33.00** | $34.00 | Under break-even — Reprice |
| FISH Taco Bowl *(Harbor Fish Taco Bowl)* | $18.00 | $19.20 | -$4.56 | $21.25 | $22.50 | $24.00 | **$25.75** | $27.00 | Under break-even — Reprice |
| Fish & Chips | $18.00 | $19.20 | -$4.56 | $21.25 | $22.50 | $24.00 | **$25.75** | $27.00 | Under break-even — Reprice |
| Smoked Gouda Mac | $16.00 | $19.20 | -$2.56 | $19.00 | $20.00 | $21.50 | **$23.00** | $24.00 | Under break-even — Reprice |
| FISH Tacos *(Harbor Fish Tacos)* | $18.00 | $18.00 | -$5.40 | $21.25 | $22.50 | $24.00 | **$25.75** | $27.00 | 0% markup — Reprice |
| PBR Bowl | $16.00 | $18.00 | -$3.40 | $19.00 | $20.00 | $21.50 | **$23.00** | $24.00 | Under break-even — Reprice |
| Steak Tacos | $19.90 | $19.20 | -$6.46 | $23.50 | $25.00 | $26.75 | **$28.50** | $29.50 | **CHEAPER THAN DINE-IN** — Urgent reprice |
| Bowl of Goodness | $16.00 | $19.20 | -$2.56 | $19.00 | $20.00 | $21.50 | **$23.00** | $24.00 | Under break-even — Reprice |
| Paleo Bowl w Chicken *(Paleo Bowl with Chicken)* | $16.00 | — | — | $19.00 | $20.00 | $21.50 | **$23.00** | $24.00 | **MISSING** — Add to Delivery Menu |
| Adult Tenders & Fries *(Chicken Tenders & Fries)* | $14.00 | — | — | $16.50 | $17.50 | $18.75 | **$20.00** | $21.25 | **MISSING** — Add to Delivery Menu |
| SHRIMP Taco Bowl *(Harbor Shrimp Taco Bowl)* | $17.00 | — | — | $20.00 | $21.25 | $22.75 | **$24.50** | $25.50 | **MISSING** — Add to Delivery Menu |
| SHRIMP Tacos *(Harbor Shrimp Tacos)* | $17.00 | — | — | $20.00 | $21.25 | $22.75 | **$24.50** | $25.50 | **MISSING** — Add to Delivery Menu |

### Kid's Meals (5 items)

| Toast POS Item Name | Dine-In / Toast Pickup (0%) | Current Delivery Price | Current Loss @ 30% | DD Basic (15%) | UE Lite (20%) | Plus (25%) | Premier (30%) | 30% + $0.75 Pkg | Status / Action |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| Kid's Mac & Cheese | $8.00 | $9.48 | -$1.36 | $9.50 | $10.00 | $10.75 | **$11.50** | $12.50 | Under break-even — Reprice |
| Kid's Hot Dog | $8.90 | $10.68 | -$1.42 | $10.50 | $11.25 | $12.00 | **$12.75** | $14.00 | Under break-even — Reprice |
| Kid's Grilled Cheese | $7.90 | $9.48 | -$1.26 | $9.50 | $10.00 | $10.75 | **$11.50** | $12.50 | Under break-even — Reprice |
| Kid's Chicken Tenders | $10.00 | $10.68 | -$2.52 | $12.00 | $12.50 | $13.50 | **$14.50** | $15.50 | Under break-even — Reprice |
| Kid's Chicken Beans and Rice | $9.90 | $11.88 | -$1.58 | $11.75 | $12.50 | $13.25 | **$14.25** | $15.25 | Under break-even — Reprice |

### Sides (8 items)

| Toast POS Item Name | Dine-In / Toast Pickup (0%) | Current Delivery Price | Current Loss @ 30% | DD Basic (15%) | UE Lite (20%) | Plus (25%) | Premier (30%) | 30% + $0.75 Pkg | Status / Action |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| Fries *(Real Good French Fries)* | $4.90 | $5.88 | -$0.78 | $6.00 | $6.25 | $6.75 | **$7.00** | $8.25 | Under break-even — Reprice |
| Black Beans & Rice | $4.90 | $5.88 | -$0.78 | $6.00 | $6.25 | $6.75 | **$7.00** | $8.25 | Under break-even — Reprice |
| Coleslaw | $4.90 | $5.88 | -$0.78 | $6.00 | $6.25 | $6.75 | **$7.00** | $8.25 | Under break-even — Reprice |
| Grilled Veggies *(Grilled Vegetables)* | $4.90 | $5.88 | -$0.78 | $6.00 | $6.25 | $6.75 | **$7.00** | $8.25 | Under break-even — Reprice |
| Sweet Potato Fries | $4.90 | $5.88 | -$0.78 | $6.00 | $6.25 | $6.75 | **$7.00** | $8.25 | Under break-even — Reprice |
| Side Salad | $4.90 | $5.88 | -$0.78 | $6.00 | $6.25 | $6.75 | **$7.00** | $8.25 | Under break-even — Reprice |
| Side Gouda Mac *(Side Smoked Gouda Mac)* | $6.00 | $7.20 | -$0.96 | $7.25 | $7.50 | $8.00 | **$8.75** | $9.75 | Under break-even — Reprice |
| Side Naked Chips *(Side Naked Potato Chips)* | $4.90 | — | — | $6.00 | $6.25 | $6.75 | **$7.00** | $8.25 | **MISSING** — Add to Delivery Menu |

### Beverages (17 items)

| Toast POS Item Name | Dine-In / Toast Pickup (0%) | Current Delivery Price | Current Loss @ 30% | DD Basic (15%) | UE Lite (20%) | Plus (25%) | Premier (30%) | 30% + $0.75 Pkg | Status / Action |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| Sweet Tea | $2.95 | $2.95 | -$0.89 | $3.50 | $3.75 | $4.00 | **$4.25** | $5.50 | 0% markup — Reprice |
| Unsweet Tea | $2.95 | $2.95 | -$0.89 | $3.50 | $3.75 | $4.00 | **$4.25** | $5.50 | 0% markup — Reprice |
| Coke | $2.95 | $2.95 | -$0.89 | $3.50 | $3.75 | $4.00 | **$4.25** | $5.50 | 0% markup — Reprice |
| Coke Zero | $2.95 | $2.95 | -$0.89 | $3.50 | $3.75 | $4.00 | **$4.25** | $5.50 | 0% markup — Reprice |
| Sprite | $2.95 | $2.95 | -$0.89 | $3.50 | $3.75 | $4.00 | **$4.25** | $5.50 | 0% markup — Reprice |
| Fanta | $2.95 | $2.95 | -$0.89 | $3.50 | $3.75 | $4.00 | **$4.25** | $5.50 | 0% markup — Reprice |
| Lemonade | $2.95 | $2.95 | -$0.89 | $3.50 | $3.75 | $4.00 | **$4.25** | $5.50 | 0% markup — Reprice |
| Raspberry Tea | $2.95 | $2.95 | -$0.89 | $3.50 | $3.75 | $4.00 | **$4.25** | $5.50 | 0% markup — Reprice |
| Gingerale *(Ginger Ale)* | $2.95 | $2.95 | -$0.89 | $3.50 | $3.75 | $4.00 | **$4.25** | $5.50 | 0% markup — Reprice |
| Pineapple Juice | $2.95 | $2.95 | -$0.89 | $3.50 | $3.75 | $4.00 | **$4.25** | $5.50 | 0% markup — Reprice |
| Grapefruit Juice | $2.95 | $2.95 | -$0.89 | $3.50 | $3.75 | $4.00 | **$4.25** | $5.50 | 0% markup — Reprice |
| Cranberry Juice | $2.95 | $2.95 | -$0.89 | $3.50 | $3.75 | $4.00 | **$4.25** | $5.50 | 0% markup — Reprice |
| Orange Juice | $2.95 | $2.95 | -$0.89 | $3.50 | $3.75 | $4.00 | **$4.25** | $5.50 | 0% markup — Reprice |
| Tomato Juice | $2.95 | $2.95 | -$0.89 | $3.50 | $3.75 | $4.00 | **$4.25** | $5.50 | 0% markup — Reprice |
| Coffee | $2.95 | $2.95 | -$0.89 | $3.50 | $3.75 | $4.00 | **$4.25** | $5.50 | 0% markup — Reprice |
| Tea | $2.95 | $2.95 | -$0.89 | $3.50 | $3.75 | $4.00 | **$4.25** | $5.50 | 0% markup — Reprice |
| Milk | $2.95 | $2.95 | -$0.89 | $3.50 | $3.75 | $4.00 | **$4.25** | $5.50 | 0% markup — Reprice |

### Desserts (5 items)

| Toast POS Item Name | Dine-In / Toast Pickup (0%) | Current Delivery Price | Current Loss @ 30% | DD Basic (15%) | UE Lite (20%) | Plus (25%) | Premier (30%) | 30% + $0.75 Pkg | Status / Action |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| Whistle Stop Cheesecake | $13.00 | $13.00 | -$3.90 | $15.50 | $16.25 | $17.50 | **$18.75** | $19.75 | 0% markup — Reprice |
| Chocolate Cake | $11.00 | $9.90 | -$4.07 | $13.00 | $13.75 | $14.75 | **$15.75** | $17.00 | **CHEAPER THAN DINE-IN** — Urgent reprice (delete orphan copy first) |
| Key Lime Pie | $10.00 | $9.90 | -$3.07 | $12.00 | $12.50 | $13.50 | **$14.50** | $15.50 | **CHEAPER THAN DINE-IN** — Urgent reprice (delete orphan copy first) |
| Regular Cheesecake | $10.00 | — | — | $12.00 | $12.50 | $13.50 | **$14.50** | $15.50 | **MISSING** — Add to Delivery Menu |
| Oreo Cheesecake | $13.00 | — | — | $15.50 | $16.25 | $17.50 | **$18.75** | $19.75 | **MISSING** — Add to Delivery Menu |

### Add ons Protein (5 items)

| Toast POS Item Name | Dine-In / Toast Pickup (0%) | Current Delivery Price | Current Loss @ 30% | DD Basic (15%) | UE Lite (20%) | Plus (25%) | Premier (30%) | 30% + $0.75 Pkg | Status / Action |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| Chicken | $7.00 | $7.00 | -$2.10 | $8.25 | $8.75 | $9.50 | **$10.00** | $11.25 | 0% markup — Reprice |
| Shrimp | $7.00 | $7.00 | -$2.10 | $8.25 | $8.75 | $9.50 | **$10.00** | $11.25 | 0% markup — Reprice |
| Salmon | $11.00 | $11.00 | -$3.30 | $13.00 | $13.75 | $14.75 | **$15.75** | $17.00 | 0% markup — Reprice |
| Hamburger Patty | $10.00 | $10.00 | -$3.00 | $12.00 | $12.50 | $13.50 | **$14.50** | $15.50 | 0% markup — Reprice |
| Grouper | $18.00 | $18.00 | -$5.40 | $21.25 | $22.50 | $24.00 | **$25.75** | $27.00 | 0% markup — Reprice (**Grouper Guard**: Pickup-only or $28–$30 cushion) |

### Burgers (6 items)

| Toast POS Item Name | Dine-In / Toast Pickup (0%) | Current Delivery Price | Current Loss @ 30% | DD Basic (15%) | UE Lite (20%) | Plus (25%) | Premier (30%) | 30% + $0.75 Pkg | Status / Action |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :--- |
| Whistle Stop Burger *(Original Whistle Stop Burger)* | $17.00 | $18.80 | -$3.84 | $20.00 | $21.25 | $22.75 | **$24.50** | $25.50 | Under break-even — Reprice |
| Bacon Cheeseburger *(Bacon & Cheese Please Burger)* | $17.00 | $19.20 | -$3.56 | $20.00 | $21.25 | $22.75 | **$24.50** | $25.50 | Under break-even — Reprice |
| Black & Blue Burger | $17.00 | $19.80 | -$3.14 | $20.00 | $21.25 | $22.75 | **$24.50** | $25.50 | Under break-even — Reprice |
| BBQ Burger | $17.00 | $16.80 | -$5.24 | $20.00 | $21.25 | $22.75 | **$24.50** | $25.50 | **CHEAPER THAN DINE-IN** — Urgent reprice |
| Hemp Burger *(Black Bean Hemp Burger)* | $16.00 | $18.00 | -$3.40 | $19.00 | $20.00 | $21.50 | **$23.00** | $24.00 | Under break-even — Reprice |
| Cheeseburger *(Classic Cheeseburger)* | $17.00 | — | — | $20.00 | $21.25 | $22.75 | **$24.50** | $25.50 | **MISSING** — Add to Delivery Menu |


### Seasonal Menu 11 AM to 7 PM (5 Items — Recommended: Uncheck `Ordering Partners` / Keep POS & Pickup Only)
*If you ever choose to sell these 5 seasonal items on delivery apps, copy them into `Delivery Menu` at the break-even prices below rather than enabling `Ordering Partners` on the un-marked-up Seasonal Menu:*

| Seasonal 11 AM–7 PM Item | Dine-In / Toast Pickup (0%) | Current Net @ 30% (Leaking!) | Loss @ 30% | DD Basic (15%) | UE Lite (20%) | Plus (25%) | Premier (30%) | 30% + $0.75 Pkg |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Classic Quesadilla | $10.99 | $7.69 | -$3.30 | $13.00 | $13.75 | $14.75 | **$15.75** | $17.00 |
| Smash Burger | $10.99 | $7.69 | -$3.30 | $13.00 | $13.75 | $14.75 | **$15.75** | $17.00 |
| Potato Skins | $10.99 | $7.69 | -$3.30 | $13.00 | $13.75 | $14.75 | **$15.75** | $17.00 |
| Harbor Q Sandwich | $10.99 | $7.69 | -$3.30 | $13.00 | $13.75 | $14.75 | **$15.75** | $17.00 |
| Ice Cream Sandwich | $10.99 | $7.69 | -$3.30 | $13.00 | $13.75 | $14.75 | **$15.75** | $17.00 |

---

## 8. Complete Paid Modifier Zero-Loss Pricing Tables (All 13 Paid Modifier Groups — 63 Paid Options)

*Deep-copy each modifier group below as `[Group Name] (Delivery)` and attach ONLY to `Delivery Menu` items. Packaging add-on applies per entree, not per modifier.*

### 1. `Extra Wing Sauce` (GUID `483a59f5`) — 3 paid options
- **Attached Main Menu items:** Whistle Stop Wings
- **Current Delivery status:** SHARED UNMARKED WITH DELIVERY MENU

| Paid Modifier Option | Dine-In / Toast Pickup (0%) | Current Delivery Price | Current Loss @ 30% | DD Basic (15%) | UE Lite (20%) | Plus (25%) | Premier (30%) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Extra Buffalo | $0.75 | $0.75 | -$0.23 | $1.00 | $1.00 | $1.00 | **$1.25** |
| Extra Hot BBQ | $0.75 | $0.75 | -$0.23 | $1.00 | $1.00 | $1.00 | **$1.25** |
| Extra Honey Sriracha | $0.75 | $0.75 | -$0.23 | $1.00 | $1.00 | $1.00 | **$1.25** |

### 2. `Salad Mods` (GUID `144ee8dc`) — 7 paid options
- **Attached Main Menu items:** Black & Blue NY Strip Salad, Main Street Cobb Salad, Mediterranean Salad, Ahi Tuna Salad (+2 more)
- **Current Delivery status:** SHARED UNMARKED WITH DELIVERY MENU

| Paid Modifier Option | Dine-In / Toast Pickup (0%) | Current Delivery Price | Current Loss @ 30% | DD Basic (15%) | UE Lite (20%) | Plus (25%) | Premier (30%) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Blue Cheese | $1.50 | $1.50 | -$0.45 | $2.00 | $2.00 | $2.00 | **$2.25** |
| Feta Cheese | $1.50 | $1.50 | -$0.45 | $2.00 | $2.00 | $2.00 | **$2.25** |
| Avocado | $2.00 | $2.00 | -$0.60 | $2.50 | $2.50 | $2.75 | **$3.00** |
| Egg | $1.50 | $1.50 | -$0.45 | $2.00 | $2.00 | $2.00 | **$2.25** |
| Bacon | $2.00 | $2.00 | -$0.60 | $2.50 | $2.50 | $2.75 | **$3.00** |
| Pita | $1.00 | $1.00 | -$0.30 | $1.25 | $1.25 | $1.50 | **$1.50** |
| Dressing | $0.75 | $0.75 | -$0.23 | $1.00 | $1.00 | $1.00 | **$1.25** |

### 3. `Choice of Protein` (GUID `4ffe9261`) — 2 paid options
- **Attached Main Menu items:** Mediterranean Salad
- **Current Delivery status:** SHARED UNMARKED WITH DELIVERY MENU

| Paid Modifier Option | Dine-In / Toast Pickup (0%) | Current Delivery Price | Current Loss @ 30% | DD Basic (15%) | UE Lite (20%) | Plus (25%) | Premier (30%) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Salmon | $4.00 | $4.00 | -$1.20 | $4.75 | $5.00 | $5.50 | **$5.75** |
| Shrimp | $1.00 | $1.00 | -$0.30 | $1.25 | $1.25 | $1.50 | **$1.50** |

### 4. `Choice of Protein` (GUID `abae22f5`) — 2 paid options
- **Attached Main Menu items:** Kale Ceaser salad with Chix
- **Current Delivery status:** Not yet on Delivery Menu (parent item missing)

| Paid Modifier Option | Dine-In / Toast Pickup (0%) | Current Delivery Price | Current Loss @ 30% | DD Basic (15%) | UE Lite (20%) | Plus (25%) | Premier (30%) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Salmon | $4.00 | — | — | $4.75 | $5.00 | $5.50 | **$5.75** |
| Shrimp | $1.00 | — | — | $1.25 | $1.25 | $1.50 | **$1.50** |

### 5. `Sides (One)` (GUID `03c42037`) — 2 paid options
- **Attached Main Menu items:** Grouper Sandwich, NY Strip Steak Sandwich, Salmon BLT, Harbor-Q Pork (+21 more)
- **Current Delivery status:** SHARED UNMARKED WITH DELIVERY MENU

| Paid Modifier Option | Dine-In / Toast Pickup (0%) | Current Delivery Price | Current Loss @ 30% | DD Basic (15%) | UE Lite (20%) | Plus (25%) | Premier (30%) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Side Salad | $3.50 | $3.50 | -$1.05 | $4.25 | $4.50 | $4.75 | **$5.00** |
| Mac & Cheese | $4.00 | $4.00 | -$1.20 | $4.75 | $5.00 | $5.50 | **$5.75** |

### 6. `Sandwich Mods` (GUID `9a4d313a`) — 16 paid options
- **Attached Main Menu items:** Grouper Sandwich, NY Strip Steak Sandwich, Salmon BLT, Harbor-Q Pork (+4 more)
- **Current Delivery status:** SHARED UNMARKED WITH DELIVERY MENU

| Paid Modifier Option | Dine-In / Toast Pickup (0%) | Current Delivery Price | Current Loss @ 30% | DD Basic (15%) | UE Lite (20%) | Plus (25%) | Premier (30%) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Cheddar | $1.50 | $1.50 | -$0.45 | $2.00 | $2.00 | $2.00 | **$2.25** |
| Provolone | $1.50 | $1.50 | -$0.45 | $2.00 | $2.00 | $2.00 | **$2.25** |
| Blue Cheese | $1.50 | $1.50 | -$0.45 | $2.00 | $2.00 | $2.00 | **$2.25** |
| Goat Cheese | $1.50 | $1.50 | -$0.45 | $2.00 | $2.00 | $2.00 | **$2.25** |
| Bread | $1.50 | $1.50 | -$0.45 | $2.00 | $2.00 | $2.00 | **$2.25** |
| Bacon | $2.00 | $2.00 | -$0.60 | $2.50 | $2.50 | $2.75 | **$3.00** |
| Avocado | $2.00 | $2.00 | -$0.60 | $2.50 | $2.50 | $2.75 | **$3.00** |
| Lettuce | $0.50 | $0.50 | -$0.15 | $0.75 | $0.75 | $0.75 | **$0.75** |
| Tomato | $0.75 | $0.75 | -$0.23 | $1.00 | $1.00 | $1.00 | **$1.25** |
| Onion | $0.50 | $0.50 | -$0.15 | $0.75 | $0.75 | $0.75 | **$0.75** |
| Pickle | $0.50 | $0.50 | -$0.15 | $0.75 | $0.75 | $0.75 | **$0.75** |
| Jalapeño | $0.50 | $0.50 | -$0.15 | $0.75 | $0.75 | $0.75 | **$0.75** |
| Mushroom | $1.00 | $1.00 | -$0.30 | $1.25 | $1.25 | $1.50 | **$1.50** |
| Egg | $1.50 | $1.50 | -$0.45 | $2.00 | $2.00 | $2.00 | **$2.25** |
| Black & Blue | $1.90 | $1.90 | -$0.57 | $2.25 | $2.50 | $2.75 | **$2.75** |
| Sauce | $0.75 | $0.75 | -$0.23 | $1.00 | $1.00 | $1.00 | **$1.25** |

### 7. `Wrap Mods` (GUID `fa1c43ef`) — 8 paid options
- **Attached Main Menu items:** Florida Club Wrap, WS Spicy Chicken Wrap, Buffalo Chicken Wrap
- **Current Delivery status:** SHARED UNMARKED WITH DELIVERY MENU

| Paid Modifier Option | Dine-In / Toast Pickup (0%) | Current Delivery Price | Current Loss @ 30% | DD Basic (15%) | UE Lite (20%) | Plus (25%) | Premier (30%) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Cheddar | $1.50 | $1.50 | -$0.45 | $2.00 | $2.00 | $2.00 | **$2.25** |
| Provolone | $1.50 | $1.50 | -$0.45 | $2.00 | $2.00 | $2.00 | **$2.25** |
| Blue Cheese | $1.50 | $1.50 | -$0.45 | $2.00 | $2.00 | $2.00 | **$2.25** |
| Goat Cheese | $1.50 | $1.50 | -$0.45 | $2.00 | $2.00 | $2.00 | **$2.25** |
| Feta Cheese | $1.50 | $1.50 | -$0.45 | $2.00 | $2.00 | $2.00 | **$2.25** |
| Bacon | $2.00 | $2.00 | -$0.60 | $2.50 | $2.50 | $2.75 | **$3.00** |
| Avocado | $2.00 | $2.00 | -$0.60 | $2.50 | $2.50 | $2.75 | **$3.00** |
| Sauce | $0.75 | $0.75 | -$0.23 | $1.00 | $1.00 | $1.00 | **$1.25** |

### 8. `Besnik Wrap Mods` (GUID `8f1553a4`) — 1 paid options
- **Attached Main Menu items:** WS Spicy Chicken Wrap
- **Current Delivery status:** SHARED UNMARKED WITH DELIVERY MENU

| Paid Modifier Option | Dine-In / Toast Pickup (0%) | Current Delivery Price | Current Loss @ 30% | DD Basic (15%) | UE Lite (20%) | Plus (25%) | Premier (30%) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Shrimp | $1.00 | $1.00 | -$0.30 | $1.25 | $1.25 | $1.50 | **$1.50** |

### 9. `Dinner Mods` (GUID `92476a4e`) — 14 paid options
- **Attached Main Menu items:** Grouper Dinner, Faroe Island Salmon, Mojo Pork Tacos, FISH Taco Bowl (+10 more)
- **Current Delivery status:** SHARED UNMARKED WITH DELIVERY MENU

| Paid Modifier Option | Dine-In / Toast Pickup (0%) | Current Delivery Price | Current Loss @ 30% | DD Basic (15%) | UE Lite (20%) | Plus (25%) | Premier (30%) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Balsalmic | $0.75 | $0.75 | -$0.23 | $1.00 | $1.00 | $1.00 | **$1.25** |
| Peppers | $0.50 | $0.50 | -$0.15 | $0.75 | $0.75 | $0.75 | **$0.75** |
| Mushrooms | $0.50 | $0.50 | -$0.15 | $0.75 | $0.75 | $0.75 | **$0.75** |
| Corn | $0.50 | $0.50 | -$0.15 | $0.75 | $0.75 | $0.75 | **$0.75** |
| Rice | $1.00 | $1.00 | -$0.30 | $1.25 | $1.25 | $1.50 | **$1.50** |
| Pork | $5.00 | $5.00 | -$1.50 | $6.00 | $6.25 | $6.75 | **$7.25** |
| Greens | $1.50 | $1.50 | -$0.45 | $2.00 | $2.00 | $2.00 | **$2.25** |
| Avocado | $2.00 | $2.00 | -$0.60 | $2.50 | $2.50 | $2.75 | **$3.00** |
| Cheese | $1.50 | $1.50 | -$0.45 | $2.00 | $2.00 | $2.00 | **$2.25** |
| Cabbage | $0.75 | $0.75 | -$0.23 | $1.00 | $1.00 | $1.00 | **$1.25** |
| Beans | $1.50 | $1.50 | -$0.45 | $2.00 | $2.00 | $2.00 | **$2.25** |
| Chips | $0.75 | $0.75 | -$0.23 | $1.00 | $1.00 | $1.00 | **$1.25** |
| Bacon | $2.00 | $2.00 | -$0.60 | $2.50 | $2.50 | $2.75 | **$3.00** |
| Sauce | $0.75 | $0.75 | -$0.23 | $1.00 | $1.00 | $1.00 | **$1.25** |

### 10. `Sides (Two)` (GUID `7f10eb12`) — 2 paid options
- **Attached Main Menu items:** Grouper Dinner, Faroe Island Salmon
- **Current Delivery status:** SHARED UNMARKED WITH DELIVERY MENU

| Paid Modifier Option | Dine-In / Toast Pickup (0%) | Current Delivery Price | Current Loss @ 30% | DD Basic (15%) | UE Lite (20%) | Plus (25%) | Premier (30%) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Side Salad | $3.50 | $3.50 | -$1.05 | $4.25 | $4.50 | $4.75 | **$5.00** |
| Mac & Cheese | $3.00 | $3.00 | -$0.90 | $3.75 | $3.75 | $4.00 | **$4.50** |

### 11. `Protien` (GUID `8729f0f4`) — 2 paid options
- **Attached Main Menu items:** Smoked Gouda Mac, FISH Tacos, Paleo Bowl w Chicken
- **Current Delivery status:** SHARED UNMARKED WITH DELIVERY MENU

| Paid Modifier Option | Dine-In / Toast Pickup (0%) | Current Delivery Price | Current Loss @ 30% | DD Basic (15%) | UE Lite (20%) | Plus (25%) | Premier (30%) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Codd | $18.00 | $18.00 | -$5.40 | $21.25 | $22.50 | $24.00 | **$25.75** |
| Shrimp | $17.00 | $17.00 | -$5.10 | $20.00 | $21.25 | $22.75 | **$24.50** |

### 12. `Choice of Protein` (GUID `97108e3f`) — 2 paid options
- **Attached Main Menu items:** Smoked Gouda Mac
- **Current Delivery status:** SHARED UNMARKED WITH DELIVERY MENU

| Paid Modifier Option | Dine-In / Toast Pickup (0%) | Current Delivery Price | Current Loss @ 30% | DD Basic (15%) | UE Lite (20%) | Plus (25%) | Premier (30%) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Shrimp | $1.00 | $1.00 | -$0.30 | $1.25 | $1.25 | $1.50 | **$1.50** |
| Salmon | $4.00 | $4.00 | -$1.20 | $4.75 | $5.00 | $5.50 | **$5.75** |

### 13. `Choice of Protein` (GUID `28a32186`) — 2 paid options
- **Attached Main Menu items:** Bowl of Goodness
- **Current Delivery status:** SHARED UNMARKED WITH DELIVERY MENU

| Paid Modifier Option | Dine-In / Toast Pickup (0%) | Current Delivery Price | Current Loss @ 30% | DD Basic (15%) | UE Lite (20%) | Plus (25%) | Premier (30%) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Salmon | $4.00 | $4.00 | -$1.20 | $4.75 | $5.00 | $5.50 | **$5.75** |
| Shrimp | $1.00 | $1.00 | -$0.30 | $1.25 | $1.25 | $1.50 | **$1.50** |

