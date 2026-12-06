# Whistle Stop Grill & Bar — Online Ordering & Zero-Loss Delivery Fix Guide (v2)

**Date:** December 5, 2026 (Updated after live read-only Toast Web audit)  
**Location:** Whistle Stop Grill & Bar — 915 Main Street, Safety Harbor, FL 34695  
**Toast Restaurant:** ID `160002` | GUID `18749390-3a68-4fe2-9630-055866067721`  
**Channels in Scope (Strictly 3):**
1. **DoorDash** — Basic (`15%`), Plus (`25%`), Premier (`30%`)
2. **Uber Eats** — Lite (`20%`), Plus (`25%` / `30%` on Uber One), Premium (`30%`)
3. **Toast Online Ordering (Direct Website Pickup + optional Toast Delivery Services)** — `0%` food commission

*(All ordering buttons on `whistlestopgrill.com/order.html` remain **PAUSED** until Whistle Stop's Toast settings and storefront URLs pass all go-live gates with zero margin leaks. Toast's legacy `Delivery Menu` belongs solely to untouched Grubhub and is ignored by DoorDash and Uber Eats.)*

---

## 1. Plain-English Overview: The 3 Ways a Customer Can Order Online

| Ordering Channel | Where the Customer Orders | What Whistle Stop Pays | Status in Toast Web TODAY |
| :--- | :--- | :--- | :--- |
| **1. DoorDash & Uber Eats Apps** *(Marketplace)* | Inside the DoorDash / Uber Eats apps *(great for new discovery traffic)* | **15%–30% merchant commission** taken directly out of the food price *(ON TOP of the delivery/service fees & tip the customer pays)* | **ALREADY ON** (`Main Menu` + `Seasonal Menu 11 to 7pm` with **`+32.5%`** auto-markup & **modifiers marked up = Yes**) |
| **2. Direct Website Pickup** *(Toast Online Ordering)* | Directly on `whistlestopgrill.com` | **0% food commission** *(dine-in prices; normal card processing + Toast's monthly Online Ordering subscription)* | **NOT subscribed yet** (`Upgrade now` in Toast Web; free call-ahead phone pickup works today) |
| **3. Direct Website Delivery** *(Toast Delivery Services)* | Directly on `whistlestopgrill.com` → Toast calls a DoorDash Drive / Uber Direct driver | **0% food commission** — flat ~`$6.99+` dispatch fee + ~`$1.49` Toast fee, passable **100% to the customer** at checkout | **NOT activated yet** *(requires Toast Online Ordering first)* |

### Why Marketplace Apps Still Require a Markup (Even Though Customers Pay Delivery Fees)
DoorDash and Uber Eats charge **both sides** of every order:
- **Customer pays:** Delivery fee (`$0`–`$6`, or `$0` with DashPass/Uber One) + Service fee + Driver tip. Whistle Stop receives **`$0`** of those fees.
- **Whistle Stop pays:** **15%–30% commission** subtracted directly from the food subtotal before payout.
- **Why `+30%` is NOT enough on a `30%` plan:** Commission is taken off the **marked-up price**. A `$17.00` burger marked up `+30%` (`$22.10`) nets only `$22.10 × 0.70 = $15.47` (`-$1.53` lost!). True break-even is `c / (1 - c)`: **`+42.86%` (`43%`)** on a `30%` plan, or **`+33.33%` (`34%`)** on a `25%` plan.

---

## 2. Live Toast Web Audit Scorecard (Verified Dec 5, 2026)

Inspecting Nick's live Toast Web session (`/restaurants/admin/partner-digital-ordering-configs`) revealed that **DoorDash and Uber Eats are NOT using the broken legacy `Delivery Menu`**. Both already pull live from **`Main Menu`** with Toast's built-in automatic `%` markup AND **`Apply price increase to modifiers? = Yes`**.

**Why that is huge news:** You do **NOT** need to manually reprice 92 items or manually deep-copy 13 paid modifier groups! Changing **ONE number (`32.5%`)** updates every Main Menu item and every paid modifier automatically and stays synced with dine-in prices forever.

### A. Current `32.5%` Partner Markup Performance Across All Commission Tiers

| Channel & Plan Tier | Commission (`c`) | Exact Break-Even `c/(1-c)` | Set Toast `%` Box To | Net Retention at Current **`32.5%`** | `$17.00` Burger Net Now (`32.5%`) | Status Today |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **DoorDash Basic** | `15%` | `+17.65%` | `18%` *(or keep `32.5%`)* | **`112.63%`** (`+12.63%`) | `$19.15` (`+$2.15`) | **SAFE** |
| **Uber Eats Lite** | `20%` | `+25.00%` | `25%` *(or keep `32.5%`)* | **`106.00%`** (`+6.00%`) | `$18.02` (`+$1.02`) | **SAFE** |
| **DoorDash Plus / Uber Eats Plus (base)** | `25%` | `+33.33%` | **`34%`** | **`99.38%`** (`-0.63%`) | `$16.89` (`-$0.11`) | **SMALL LEAK** |
| **DoorDash Premier / Uber Eats Premium / Uber One** | `30%` | `+42.86%` | **`43%`** | **`92.75%`** (`-7.25%`) | `$15.77` (`-$1.23`) | **LEAKING `-7.25%`** |

> **Important Uber Eats Plus Warning:** Uber Eats Plus charges `25%` base, **but adds `+5%` (`30%` total) on Uber One member orders**. Setting Toast's `%` box to **`43%`** guarantees **`>= 100.1%`** retention across **every** tier and **every** Uber One order with zero guesswork!

### B. Exact 7 `Pre Modifiers` Incompatibilities (Identical on DoorDash & Uber Eats)
Both DoorDash and Uber Eats display a live compatibility warning in Toast Web because **7 Modifier Groups** on `Main Menu` attach **`Pre-Modifier Group: No/Extra/On Side/Sub/Add`** (`NO`, `EXTRA`, `ON SIDE`, `SUB`, `ADD` — all `$0` server/kitchen labels), which third-party delivery APIs do not support (causing sync errors or missing modifiers/items on the apps):

| # | Modifier Group Name | Toast GUID | Main Menu Items Affected | Pre-Modifier Group Attached |
| :---: | :--- | :--- | :---: | :--- |
| 1 | **Burger Mods** | `85d86ff5-d3ed-4af2-8f67-ab588c0a7fc8` | 5 | `No/Extra/On Side/Sub/Add` |
| 2 | **Dinner Mods** | `92476a4e-d492-4b07-bfcb-f9d954c278af` | 14 | `No/Extra/On Side/Sub/Add` |
| 3 | **Flatbread Mods** | `41f493c4-8085-4fce-9f35-313a81c9083d` | 4 | `No/Extra/On Side/Sub/Add` |
| 4 | **Salad Dressing** | `898ffb14-e401-4924-a806-22bcbb052e0e` | 6 | `No/Extra/On Side/Sub/Add` |
| 5 | **Salad Mods** | `144ee8dc-838b-4175-8960-7165f8a34179` | 6 | `No/Extra/On Side/Sub/Add` |
| 6 | **Sandwich Mods** | `9a4d313a-1f59-420d-a533-608314542468` | 8 | `No/Extra/On Side/Sub/Add` |
| 7 | **Wrap Mods** | `fa1c43ef-8ee0-41d3-9546-3c4f51c20ef6` | 3 | `No/Extra/On Side/Sub/Add` |

*(40 unique `Main Menu` items affected across Burgers, Large Plates, Flatbreads, Salads, Sandwiches, and Wraps.)*

> **CRITICAL POS SAFETY WARNING — Do NOT strip `No/Extra/On Side/Sub/Add` off the original 7 groups!** Those 7 groups are shared with the dine-in POS tablets. Removing pre-modifiers directly would erase servers' `NO / EXTRA / ON SIDE / SUB / ADD` buttons during live dinner service. Use the **POS-safe Deep Copy fix** in Section 4 below!

### C. 9 Alcohol / Happy Hour / Promo Menus Exposed to `TOAST_ONLINE_ORDERING` (`408` Items)
`Liquor` (`166`), `Beer` (`42`), `Cocktails` (`52`), `Wine` (`34`), `Happy Hour` (`39`), `Happy Hour Wednesday` (`36`), `Specials` (`19`), `Martini Monday` (`12`), and `Taco Monday` (`8`) all currently have `Toast` (`TOAST_ONLINE_ORDERING`) checked in **Advanced properties**. Uncheck `Toast` (and keep `Partners` unchecked) before ever activating Toast Online Ordering.

### D. Other Live Toast Web Observations
- **Toast Online Ordering (`Digital Storefront Suite`):** Not subscribed yet (`Upgrade now`), though `/restaurants/admin/onlineordering` has `Menu Page Visibility = Yes` (`https://order.toasttab.com/online/whistle-stop-grill-bar-915-main-street`) and Auto-fire Device (`Bar Terminal`) shows a Toast warning (`"not the recommended one"`).
- **Quote Time Strategy (Order Throttling):** Currently flat Manual `20 min` (no Fri/Sat dinner cap).
- **Seasonal Menu 11 to 7pm (`5` `$10.99` specials):** Currently mapped to DoorDash & Uber Eats (zero-loss once partner markup is `>= 43%` → `$15.72`, or remove in 1 click if dine-in only).

---

## 3. Nick's Verified Toast Web Permissions Matrix

| Area / Screen | Nick's Access | Actionable Notes |
| :--- | :---: | :--- |
| **Takeout & delivery → Third-party ordering** | **FULL EDIT** | Can change `32.5%` → `34%`/`43%`, toggle modifier markup, map menus, edit hours |
| **Menus → Advanced properties / Price editor / Menu manager / Modifiers** | **FULL EDIT** | Can toggle `Visible To`, Deep Copy the 7 Pre-Modifier groups, edit menus & prices |
| **Takeout & delivery → Quote time strategy & Ordering setup** | **FULL EDIT** | Can configure Fri/Sat dinner throttling & Online Ordering settings |
| **Global Publish Config (`checkCurrentChanges`)** | **403 LOCKED** | Per-page Save/Publish buttons render — test Publish on 1 tiny edit first; if 403, Dawn clicks Publish or grants `Publish Config` |
| **Reports / Payments / Taxes (`4.1 Sales`)** | **403 LOCKED** | Dawn / bookkeeper must pull Sales/Tax Summary for FL Form DR-15 |
| **Integrations → My Integrations** | **VIEW-ONLY** | Connected DoorDash/Uber Eats Store IDs are hidden; check partner portals directly |
| **DoorDash Merchant Portal & Uber Eats Manager** | **OUTSIDE TOAST** | Required to confirm exact contract `%`, canonical Store URLs, `0%` portal markup, & test payouts |

---

## 4. Phase 1 — Fix & Launch DoorDash + Uber Eats First (`$0` Extra Software Cost)

Execute these steps in order — both apps are already live in Toast today, so fixing this plugs any active margin bleed immediately:

1. **Check 3 facts inside DoorDash Merchant Portal & Uber Eats Manager** *(ask Dawn if you don't have those 2 logins)*:
   - Confirm exact active **commission `%`** on DoorDash (`15%`, `25%`, or `30%`) and Uber Eats (`20%`, `25%`, or `30%`).
   - Confirm **canonical public Storefront URLs**:
     - **DoorDash:** Verify Store ID `1145155` (`.../whistle-stop-grill-and-bar-safety-harbor-1145155/`) and replace the unindexed UUID in `site/data/site.json`.
     - **Uber Eats:** Google currently indexes **two duplicate Safety Harbor stores** (`.../zy-ne-DhQW-IryRjRNjCIg` and `.../iK5xW4l0Wpaj0Z8Xx23HRA`), both showing *"no longer available"*. Confirm which URL is Dawn's real Toast-integrated store and open a Support ticket to permanently close the ghost duplicate.
   - Confirm **portal-side markup is `0%`** on both DoorDash and Uber Eats so neither portal stacks a second markup on top of Toast.
2. **Update ONE number in Toast Web (`Takeout & delivery → Third-party ordering`):**
   - For both **DoorDash** and **Uber Eats**:
     - Set **`Increase menu price`** to **`43%`** *(bulletproof zero-loss for 30% plans & Uber One — or **`34%`** if confirmed 25% with zero 30% surcharge; keep `32.5%` if confirmed 15%–20%)*.
     - Verify **`Apply price increase to modifiers?`** stays **`Yes`**.
     - Optional: Remove **`Seasonal Menu 11 to 7pm`** if `$10.99` specials should stay dine-in only (or keep it at `+43%` = `$15.72`).
3. **Clear the 7 `Pre Modifiers` Warnings (POS-Safe Method):**
   - For each of the 7 groups (`Burger Mods`, `Dinner Mods`, `Flatbread Mods`, `Salad Dressing`, `Salad Mods`, `Sandwich Mods`, `Wrap Mods`):
     1. In **Menus → Modifier groups**, click **Make Deep Copy** → rename `[Group Name] (Delivery)`.
     2. Set **`Pre-Modifier Group`** to **`Use global default`** *(none)*.
     3. Set **`Visible To`** to **`Online ordering partners` ONLY** *(and add explicit options like `"Dressing on the Side"` where helpful)*.
     4. Attach the new `(Delivery)` group to the matching `Main Menu` items, and **UNCHECK `Online ordering partners`** on the original POS group (keeping `POS` checked so servers keep their `NO / EXTRA / ON SIDE / SUB / ADD` buttons!).
4. **Protect the Kitchen on Fri/Sat Dinner Rush:**
   - In **Takeout & delivery → Quote time strategy**, enable **`Kitchen capacity`** throttling (e.g., max 4–6 orders per 15 min) or raise Fri/Sat `6:00–8:30 PM` prep time from `20 min` to **`35–45 min`**.
5. **Save & Publish** *(if per-page Publish returns `403`, Dawn clicks Publish or enables `Publish Config` on Nick's profile)*.
6. **Verify 1 Live Small Test Order Each** on DoorDash & Uber Eats:
   - Confirm KDS ticket printing, paid modifier markup, 86'd item sync, and **Merchant Portal Payout Breakdown >= `100.0%` of dine-in price**.
7. **Unpause DoorDash & Uber Eats on `whistlestopgrill.com/order.html`** using the verified Storefront URLs.

---

## 5. Phase 2 — Direct Website Pickup & Delivery Decision (Ask Dawn)

Ask Dawn one simple business question: **Does she want to pay Toast's monthly add-on for `Toast Online Ordering` (and optionally `Toast Delivery Services`)?**

- **Option 2A (`$0`/month — Zero Extra Software Cost):** Keep **Call-Ahead Pickup (`(727) 726-1956`)** on `whistlestopgrill.com`, paired with your verified zero-loss **DoorDash & Uber Eats** delivery buttons. *(Still uncheck `Toast` on the 9 alcohol/HH/promo menus in `Advanced properties` for cleanliness.)*
- **Option 2B (Best Long-Term Profit for Repeat Locals):** Dawn activates **Toast Online Ordering** (direct website pickup at dine-in prices, `0%` commission) and optionally **Toast Delivery Services** (`0%` food commission; flat ~`$6.99+` dispatch fee + ~`$1.49` Toast fee passed 100% to the customer at checkout). Before turning it live on `whistlestopgrill.com`:
  1. Uncheck `Toast` (`TOAST_ONLINE_ORDERING`) on all **9 Alcohol / Happy Hour / Promo menus** in **Menus → Bulk management → Advanced properties**.
  2. Fix the **Auto-fire Device** warning (`Bar Terminal`) under **Ordering setup → Online Ordering**.
  3. Run 1 live pickup test order, confirm 7% Pinellas tax & KDS ticket, then unpause Toast Pickup on `whistlestopgrill.com/order.html`.

---

## 6. Florida Marketplace Facilitator Sales Tax Check (FL Stat. § 212.0596) & Go-Live Gates

- **DoorDash & Uber Eats:** Both are **Florida Marketplace Facilitators** — they automatically collect and remit Florida's **6% state sales tax + 1% Pinellas County surtax (`7.0%` total)** directly to FL DOR.
- **Bookkeeper Action (Avoid Double-Paying 7% Tax!):** Because `4.1 Sales` and `/taxes` are locked on Nick's Toast login, Dawn/bookkeeper must confirm in **Toast Reports → Tax Summary** and monthly **FL Form DR-15** that DoorDash & Uber Eats Marketplace Facilitator sales are **excluded/deducted** from Whistle Stop's direct tax remittance.
- **4 Automated Go-Live Gates:**
  1. **Cloudflare Watchdog (`/api/admin/toast-status`):** `deliveryReadiness.ready === true` (`0` blockers: `Main Menu` on partners, markup >= break-even, modifiers marked up, `0` Pre-Modifier incompatibilities, `0` alcohol/promo menus online).
  2. **Local Strict CLI Gate:** `python scripts/audit-delivery-margins.py --input <fresh_menus_v2.json> --partner-markup-pct 43 --commission-pct 30 --strict` exits `0`.
  3. **Confirmed Portal URLs** (DoorDash `1145155`, single clean Uber Eats URL).
  4. **1 Penny-Accurate Live Test Order** per active channel confirming net deposit >= `100.0%` of dine-in price.

---

## 7. Quick Signature Dish & Paid Modifier Price Preview (What Customers See)

*(Shows exact automatic DoorDash / Uber Eats prices when Toast's `Increase menu price` box is set to `32.5%` [today], `34%` [25% tier break-even], or `43%` [30% tier / Uber One break-even].)*

| Item / Paid Modifier | Dine-In (`0%`) | Current `+32.5%` | Net @ `30%` Now | `+34%` (25% Tier) | **`+43%` (30% Tier)** | Net @ `30%` w/ `+43%` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **WS Fried Green Tomatoes** | `$12.00` | `$15.90` | `$11.13` (`-$0.87`) | `$16.08` | **`$17.16`** | `$12.01` (`+$0.01`) |
| **Smoked Fish Spread** | `$15.00` | `$19.88` | `$13.92` (`-$1.08`) | `$20.10` | **`$21.45`** | `$15.02` (`+$0.02`) |
| **Whistle Stop Wings** | `$16.00` | `$21.20` | `$14.84` (`-$1.16`) | `$21.44` | **`$22.88`** | `$16.02` (`+$0.02`) |
| **Original Whistle Stop Burger** | `$17.00` | `$22.53` | `$15.77` (`-$1.23`) | `$22.78` | **`$24.31`** | `$17.02` (`+$0.02`) |
| **Harbor Fish Tacos** | `$18.00` | `$23.85` | `$16.70` (`-$1.30`) | `$24.12` | **`$25.74`** | `$18.02` (`+$0.02`) |
| **NY Strip Steak Sandwich** | `$19.90` | `$26.37` | `$18.46` (`-$1.44`) | `$26.67` | **`$28.46`** | `$19.92` (`+$0.02`) |
| **Fresh Gulf Grouper Sandwich / Dinner** *(Market Price)* | `$26.00` | `$34.45` | `$24.12` (`-$1.88`) | `$34.84` | **`$37.18`** | `$26.03` (`+$0.03`) |
| **Modifier: Add Bacon / Avocado / Side Upgrade** | `$2.00` | `$2.65` | `$1.86` (`-$0.14`) | `$2.68` | **`$2.86`** | `$2.00` (`$0.00`) |
| **Modifier: Add Grilled Chicken / Shrimp** | `$6.00` | `$7.95` | `$5.57` (`-$0.43`) | `$8.04` | **`$8.58`** | `$6.01` (`+$0.01`) |
| **Modifier: Protein Add-On (Cod / Grouper)** | `$18.00` | `$23.85` | `$16.70` (`-$1.30`) | `$24.12` | **`$25.74`** | `$18.02` (`+$0.02`) |

> **Market-Price Grouper Tip:** Because DoorDash & Uber Eats pull straight from `Main Menu`, whenever seasonal Gulf Grouper catch prices rise above `$26.00`, simply update `Main Menu` in Toast and DoorDash/Uber Eats automatically scale by `+43%` too — or uncheck `Online ordering partners` on Grouper items to keep Grouper dine-in & pickup only.
