#!/usr/bin/env python3
"""
Whistle Stop Grill & Bar — Zero-Loss Delivery Margin, Partner Markup & Pre-Modifier Auditor (v2).

Aligned with Whistle Stop's verified live Toast Web architecture (audited 2026-12-05):
  - DoorDash (Basic 15%, Plus 25%, Premier 30%) and Uber Eats (Lite 20%, Plus 25%/30% Uber One,
    Premium 30%) pull live from Toast's `Main Menu` (+ optional `Seasonal Menu 11 to 7pm`) using
    Toast's Third-Party Ordering `Increase menu price (%)` + `Apply price increase to modifiers? = Yes`.
  - Toast's legacy `Delivery Menu` is Grubhub-only (untouched; reported as a non-blocking advisory).
  - Toast Online Ordering (Pickup) and Toast Delivery Services (0% commission flat dispatch fee)
    require a paid Toast subscription (`Upgrade now` in Toast Web); alcohol/HH/promo menus must
    have `TOAST_ONLINE_ORDERING` unchecked before activation.

Audits live Toast Menus v2 JSON for:
  1. `Main Menu` `ORDERING_PARTNERS` coverage
  2. Exact Decimal partner markup break-even across 15%, 20%, 25%, and 30% commission tiers
     (plus built-in self-assertions across all priced Main Menu items & paid modifier options)
  3. Exact `Pre Modifiers` incompatibilities (`preModifierGroupReference` on `ORDERING_PARTNERS`
     modifier groups — matches Toast Web's 7 flagged groups affecting 40 Main Menu items)
  4. Alcohol / Happy Hour / Promo menus exposed to `TOAST_ONLINE_ORDERING` or `ORDERING_PARTNERS`
  5. Non-blocking advisories (`Seasonal Menu 11 to 7pm`, Market-Price Grouper, Grubhub-only `Delivery Menu`)
"""

from __future__ import annotations

import argparse
import csv
import json
import re
import sys
from decimal import Decimal, ROUND_CEILING, ROUND_HALF_UP
from pathlib import Path
from typing import Any

COMMISSION_TIERS: tuple[int, ...] = (15, 20, 25, 30)
RECOMMENDED_WHOLE_MARKUP_PCT: dict[int, int] = {15: 18, 20: 25, 25: 34, 30: 43}

RESTRICTED_ONLINE_MENU_NAMES: set[str] = {
    "liquor",
    "beer",
    "cocktails",
    "wine",
    "happy hour",
    "happy hour wednesday",
    "martini monday",
    "taco monday",
    "specials",
}

SKIP_ITEMS: set[str] = {"water", "special #1", "special item #2", "open food", "open liquor"}

D_ZERO = Decimal("0.00")
D_ONE = Decimal("1")
D_FOUR = Decimal("4")
D_HUNDRED = Decimal("100")
D_CENT = Decimal("0.01")


def to_dec(val: Any) -> Decimal:
    if val is None or val == "":
        return D_ZERO
    return Decimal(str(val))


def fmt_money(val: Decimal | None) -> str:
    if val is None:
        return ""
    return f"{val.quantize(D_CENT, rounding=ROUND_HALF_UP):.2f}"


def fmt_signed_money(val: Decimal | None) -> str:
    if val is None:
        return ""
    q = val.quantize(D_CENT, rounding=ROUND_HALF_UP)
    return f"+${q:.2f}" if q >= 0 else f"-${abs(q):.2f}"


def clean_text(s: Any) -> str:
    return " ".join(str(s or "").strip().split())


def norm_name(s: Any) -> str:
    return clean_text(s).lower()


def norm_visibility(vis: Any) -> list[str]:
    if isinstance(vis, list):
        return [str(v).strip().upper() for v in vis if v]
    if isinstance(vis, str) and vis.strip():
        return [vis.strip().upper()]
    return []


def breakeven_raw(base_price: Decimal, comm_pct: int | Decimal, packaging: Decimal = D_ZERO) -> Decimal:
    c = to_dec(comm_pct) / D_HUNDRED
    if c >= D_ONE or c < D_ZERO:
        raise ValueError(f"Invalid commission percentage: {comm_pct}")
    return (base_price + packaging) / (D_ONE - c)


def breakeven_quarter(base_price: Decimal, comm_pct: int | Decimal, packaging: Decimal = D_ZERO) -> Decimal:
    if base_price <= D_ZERO and packaging <= D_ZERO:
        return D_ZERO
    raw = breakeven_raw(base_price, comm_pct, packaging)
    quarters = (raw * D_FOUR).to_integral_value(rounding=ROUND_CEILING)
    return (quarters / D_FOUR).quantize(D_CENT)


def partner_marked_price(base_price: Decimal, markup_pct: Decimal) -> Decimal:
    return (base_price * (D_ONE + markup_pct / D_HUNDRED)).quantize(D_CENT, rounding=ROUND_HALF_UP)


def net_after_commission(list_price: Decimal, comm_pct: int | Decimal) -> Decimal:
    c = to_dec(comm_pct) / D_HUNDRED
    return (list_price * (D_ONE - c)).quantize(D_CENT, rounding=ROUND_HALF_UP)


def collect_menu_items(menu: dict[str, Any] | None) -> list[dict[str, Any]]:
    out: list[dict[str, Any]] = []
    if not menu:
        return out

    def walk(groups: list[dict[str, Any]], inherited_mods: list[str]) -> None:
        for grp in groups or []:
            gname = clean_text(grp.get("name"))
            gmods = inherited_mods + [str(x) for x in (grp.get("modifierGroupReferences") or [])]
            for it in grp.get("menuItems") or []:
                iname = clean_text(it.get("name"))
                if not iname or iname.lower() in SKIP_ITEMS:
                    continue
                vis = norm_visibility(it.get("visibility"))
                if it.get("visibility") == "NONE" or (isinstance(it.get("visibility"), list) and len(vis) == 0):
                    continue
                raw_price = it.get("price")
                price = to_dec(raw_price) if raw_price not in (None, "") else None
                item_mods = list(dict.fromkeys(gmods + [str(x) for x in (it.get("modifierGroupReferences") or [])]))
                out.append(
                    {
                        "name": iname,
                        "group": gname,
                        "guid": it.get("guid") or "",
                        "price": price,
                        "visibility": vis,
                        "modifierGroupReferences": item_mods,
                    }
                )
            if grp.get("menuGroups"):
                walk(grp["menuGroups"], gmods)

    walk(menu.get("menuGroups") or [], [])
    return out


def collect_paid_modifiers(main_menu: dict[str, Any] | None, raw: dict[str, Any]) -> list[dict[str, Any]]:
    mg_refs = raw.get("modifierGroupReferences") or {}
    mo_refs = raw.get("modifierOptionReferences") or {}
    if not main_menu:
        return []
    seen_mg: set[str] = set()
    rows: list[dict[str, Any]] = []
    for item in collect_menu_items(main_menu):
        for ref_id in item["modifierGroupReferences"]:
            mg = mg_refs.get(str(ref_id))
            if not mg:
                continue
            dedupe = mg.get("guid") or str(ref_id)
            if dedupe in seen_mg:
                continue
            seen_mg.add(dedupe)
            for oid in mg.get("modifierOptionReferences") or []:
                opt = mo_refs.get(str(oid))
                if not opt:
                    continue
                price = to_dec(opt.get("price"))
                if price > D_ZERO:
                    rows.append(
                        {
                            "groupName": clean_text(mg.get("name")),
                            "groupGuid": mg.get("guid") or "",
                            "optionName": clean_text(opt.get("name")),
                            "price": price,
                        }
                    )
    return rows


def audit_pre_modifier_incompatibilities(
    main_menu: dict[str, Any] | None, raw: dict[str, Any]
) -> tuple[list[dict[str, Any]], int]:
    mg_refs = raw.get("modifierGroupReferences") or {}
    pre_refs = raw.get("preModifierGroupReferences") or {}
    if not main_menu:
        return [], 0

    by_key: dict[str, dict[str, Any]] = {}
    affected_items_all: set[str] = set()

    def walk(groups: list[dict[str, Any]], inherited_mods: list[str]) -> None:
        for grp in groups or []:
            gname = clean_text(grp.get("name"))
            gmods = inherited_mods + [str(x) for x in (grp.get("modifierGroupReferences") or [])]
            for it in grp.get("menuItems") or []:
                ikey = it.get("guid") or f"{gname}::{clean_text(it.get('name'))}"
                mods = set(gmods + [str(x) for x in (it.get("modifierGroupReferences") or [])])
                for rid in mods:
                    mg = mg_refs.get(rid)
                    if not mg:
                        continue
                    pre_ref = mg.get("preModifierGroupReference")
                    if pre_ref is None:
                        continue
                    if "ORDERING_PARTNERS" not in norm_visibility(mg.get("visibility")):
                        continue
                    dkey = f"g:{mg['guid']}" if mg.get("guid") else f"r:{rid}"
                    pre_obj = pre_refs.get(str(pre_ref)) or {}
                    pre_name = clean_text(pre_obj.get("name")) or f"PreMod#{pre_ref}"
                    rec = by_key.get(dkey)
                    if rec is None:
                        rec = {
                            "groupName": clean_text(mg.get("name")),
                            "guid": mg.get("guid") or "",
                            "preModifierGroupName": pre_name,
                            "items": set(),
                        }
                        by_key[dkey] = rec
                    rec["items"].add(ikey)
                    affected_items_all.add(ikey)
            if grp.get("menuGroups"):
                walk(grp["menuGroups"], gmods)

    walk(main_menu.get("menuGroups") or [], [])
    results = sorted(
        [
            {
                "groupName": r["groupName"],
                "guid": r["guid"],
                "preModifierGroupName": r["preModifierGroupName"],
                "affectedMainItemsCount": len(r["items"]),
            }
            for r in by_key.values()
        ],
        key=lambda x: x["groupName"].lower(),
    )
    return results, len(affected_items_all)


def run_self_assertions(priced_items: list[dict[str, Any]], paid_modifiers: list[dict[str, Any]]) -> dict[str, int]:
    """Mathematically verify break-even formulas and recommended whole-percent markups across all items & modifiers."""
    item_checks = 0
    mod_checks = 0
    for tier in COMMISSION_TIERS:
        rec_pct = to_dec(RECOMMENDED_WHOLE_MARKUP_PCT[tier])
        for it in priced_items:
            base = it["price"]
            q_price = breakeven_quarter(base, tier)
            q_net = q_price * (D_ONE - to_dec(tier) / D_HUNDRED)
            assert q_net >= base, f"Quarter-dollar math failed for {it['name']} @ {tier}%: {q_net} < {base}"
            p_price = base * (D_ONE + rec_pct / D_HUNDRED)
            p_net = p_price * (D_ONE - to_dec(tier) / D_HUNDRED)
            assert p_net >= base, f"Whole-% {rec_pct}% failed for {it['name']} @ {tier}%: {p_net} < {base}"
            item_checks += 1
        for mod in paid_modifiers:
            base = mod["price"]
            q_price = breakeven_quarter(base, tier)
            q_net = q_price * (D_ONE - to_dec(tier) / D_HUNDRED)
            assert q_net >= base, f"Modifier quarter math failed for {mod['optionName']} @ {tier}%"
            p_price = base * (D_ONE + rec_pct / D_HUNDRED)
            p_net = p_price * (D_ONE - to_dec(tier) / D_HUNDRED)
            assert p_net >= base, f"Modifier whole-% {rec_pct}% failed for {mod['optionName']} @ {tier}%"
            mod_checks += 1
    return {"itemChecks": item_checks, "modifierChecks": mod_checks}


def audit_toast_payload(
    raw: dict[str, Any],
    *,
    commission_pct: int = 30,
    partner_markup_pct: Decimal = Decimal("32.5"),
    partner_modifiers_marked_up: bool = True,
) -> dict[str, Any]:
    menus = raw.get("menus") or []
    main_menu = next((m for m in menus if norm_name(m.get("name")) == "main menu"), None)
    delivery_menu = next((m for m in menus if norm_name(m.get("name")) == "delivery menu"), None)

    main_vis = norm_visibility(main_menu.get("visibility")) if main_menu else []
    main_menu_on_partners = bool(main_menu and "ORDERING_PARTNERS" in main_vis)

    c = to_dec(commission_pct) / D_HUNDRED
    req_ratio = c / (D_ONE - c)
    req_pct = (req_ratio * D_HUNDRED).quantize(D_CENT, rounding=ROUND_HALF_UP)
    net_retention_ratio = (D_ONE + partner_markup_pct / D_HUNDRED) * (D_ONE - c)
    net_retention_pct = (net_retention_ratio * D_HUNDRED).quantize(D_CENT, rounding=ROUND_HALF_UP)
    partner_markup_breaks_even = net_retention_ratio >= Decimal("0.9999")

    # Retention matrix across all 4 tiers for current partner_markup_pct
    tier_matrix = []
    for tier in COMMISSION_TIERS:
        tc = to_dec(tier) / D_HUNDRED
        ret_ratio = (D_ONE + partner_markup_pct / D_HUNDRED) * (D_ONE - tc)
        ret_pct = (ret_ratio * D_HUNDRED).quantize(D_CENT, rounding=ROUND_HALF_UP)
        delta_pct = ((ret_ratio - D_ONE) * D_HUNDRED).quantize(D_CENT, rounding=ROUND_HALF_UP)
        burger_net = (Decimal("17.00") * ret_ratio).quantize(D_CENT, rounding=ROUND_HALF_UP)
        tier_matrix.append(
            {
                "commissionPct": tier,
                "requiredMarkupPct": float((tc / (D_ONE - tc) * D_HUNDRED).quantize(D_CENT, rounding=ROUND_HALF_UP)),
                "recommendedWholePct": RECOMMENDED_WHOLE_MARKUP_PCT[tier],
                "currentRetentionPct": float(ret_pct),
                "currentDeltaPct": float(delta_pct),
                "burger17Net": float(burger_net),
                "burger17Delta": float(burger_net - Decimal("17.00")),
                "safe": ret_ratio >= Decimal("0.9999"),
            }
        )

    pre_mod_groups, pre_mod_affected_items = audit_pre_modifier_incompatibilities(main_menu, raw)

    alcohol_or_promo_online = []
    alcohol_items_total = 0
    for m in menus:
        mname = clean_text(m.get("name"))
        if mname.lower() not in RESTRICTED_ONLINE_MENU_NAMES:
            continue
        vis = norm_visibility(m.get("visibility"))
        if "TOAST_ONLINE_ORDERING" in vis or "ORDERING_PARTNERS" in vis:
            icount = sum(len(g.get("menuItems") or []) for g in (m.get("menuGroups") or []))
            alcohol_items_total += icount
            alcohol_or_promo_online.append({"menu": mname, "itemCount": icount, "visibility": vis})

    seasonal_on_partners = []
    for m in menus:
        mname = clean_text(m.get("name"))
        if not re.match(r"^seasonal\s+menu", mname, re.I):
            continue
        vis = norm_visibility(m.get("visibility"))
        if "ORDERING_PARTNERS" in vis:
            icount = sum(len(g.get("menuItems") or []) for g in (m.get("menuGroups") or []))
            seasonal_on_partners.append({"menu": mname, "itemCount": icount, "visibility": vis})

    main_items = collect_menu_items(main_menu)
    priced_items = [it for it in main_items if it["price"] is not None and it["price"] > D_ZERO]
    paid_modifiers = collect_paid_modifiers(main_menu, raw)
    self_assertions = run_self_assertions(priced_items, paid_modifiers)

    blockers: list[str] = []
    if not main_menu_on_partners:
        blockers.append("main_menu_missing_partners")
    if not partner_markup_breaks_even:
        blockers.append("partner_markup_under_breakeven")
    if not partner_modifiers_marked_up:
        blockers.append("partner_modifiers_unmarked")
    if pre_mod_groups:
        blockers.append("pre_modifier_incompatibilities")
    if alcohol_or_promo_online:
        blockers.append("alcohol_or_promo_online")

    return {
        "schemaVersion": "v2-partner-markup",
        "architecture": "main_menu_partner_markup",
        "toastLastUpdated": raw.get("lastUpdated"),
        "targetCommissionPct": commission_pct,
        "partnerMarkupPct": float(partner_markup_pct),
        "partnerModifiersMarkedUp": partner_modifiers_marked_up,
        "requiredMarkupPct": float(req_pct),
        "recommendedWholeMarkupPct": RECOMMENDED_WHOLE_MARKUP_PCT.get(commission_pct, int(req_pct) + 1),
        "netRetentionPct": float(net_retention_pct),
        "mainMenuOnPartners": main_menu_on_partners,
        "ready": len(blockers) == 0,
        "blockerCount": len(blockers),
        "blockers": blockers,
        "tierMatrix": tier_matrix,
        "counts": {
            "pricedMainItems": len(priced_items),
            "paidModifierOptions": len(paid_modifiers),
            "preModifierGroups": len(pre_mod_groups),
            "preModifierAffectedItems": pre_mod_affected_items,
            "alcoholOrPromoOnline": len(alcohol_or_promo_online),
            "alcoholOrPromoItems": alcohol_items_total,
            "seasonalMenusOnPartners": len(seasonal_on_partners),
        },
        "leaks": {
            "preModifierIncompatibilities": pre_mod_groups,
            "alcoholOrPromoOnline": alcohol_or_promo_online,
        },
        "advisories": {
            "seasonalMenusOnPartners": seasonal_on_partners,
            "legacyGrubhubDeliveryMenuPresent": bool(delivery_menu),
            "legacyGrubhubNote": "Delivery Menu is Grubhub-only (non-blocking for DoorDash/Uber Eats).",
        },
        "selfAssertions": self_assertions,
        "pricedMainItems": priced_items,
        "paidModifiers": paid_modifiers,
    }


def write_pricing_csv(report: dict[str, Any], csv_path: Path) -> None:
    csv_path.parent.mkdir(parents=True, exist_ok=True)
    cur_pct = to_dec(report["partnerMarkupPct"])
    with csv_path.open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(
            [
                "Type",
                "Category_or_Group",
                "Name",
                "Dine_In_Price",
                f"Current_Partner_{cur_pct}pct",
                "Net_At_30pct_Now",
                "Delta_At_30pct_Now",
                "Price_At_34pct_25Tier",
                "Price_At_43pct_30Tier",
                "Net_At_30pct_With_43pct",
            ]
        )
        for it in report["pricedMainItems"]:
            base = it["price"]
            cur_list = partner_marked_price(base, cur_pct)
            cur_net = net_after_commission(cur_list, 30)
            p34 = partner_marked_price(base, Decimal("34"))
            p43 = partner_marked_price(base, Decimal("43"))
            net43 = net_after_commission(p43, 30)
            w.writerow(
                [
                    "MenuItem",
                    it["group"],
                    it["name"],
                    fmt_money(base),
                    fmt_money(cur_list),
                    fmt_money(cur_net),
                    fmt_signed_money(cur_net - base),
                    fmt_money(p34),
                    fmt_money(p43),
                    fmt_money(net43),
                ]
            )
        for mod in report["paidModifiers"]:
            base = mod["price"]
            cur_list = partner_marked_price(base, cur_pct)
            cur_net = net_after_commission(cur_list, 30)
            p34 = partner_marked_price(base, Decimal("34"))
            p43 = partner_marked_price(base, Decimal("43"))
            net43 = net_after_commission(p43, 30)
            w.writerow(
                [
                    "PaidModifier",
                    mod["groupName"],
                    mod["optionName"],
                    fmt_money(base),
                    fmt_money(cur_list),
                    fmt_money(cur_net),
                    fmt_signed_money(cur_net - base),
                    fmt_money(p34),
                    fmt_money(p43),
                    fmt_money(net43),
                ]
            )


def main() -> int:
    ap = argparse.ArgumentParser(description="Whistle Stop Zero-Loss Delivery Margin & Pre-Modifier Auditor (v2)")
    ap.add_argument("--input", required=True, help="Path to Toast Menus v2 JSON file")
    ap.add_argument("--commission-pct", type=int, default=30, help="Target commission percentage (default: 30)")
    ap.add_argument(
        "--partner-markup-pct",
        type=str,
        default="32.5",
        help="Verified Toast Third-Party Ordering %% markup (default: 32.5)",
    )
    ap.add_argument(
        "--partner-modifiers-unmarked",
        action="store_true",
        help="Flag if Toast 'Apply price increase to modifiers?' is OFF",
    )
    ap.add_argument("--strict", action="store_true", help="Exit non-zero if any go-live blocker exists")
    ap.add_argument("--json-out", help="Optional path to write JSON audit report")
    ap.add_argument("--csv-out", help="Optional path to write partner pricing preview CSV")
    args = ap.parse_args()

    raw = json.loads(Path(args.input).read_text(encoding="utf-8"))
    report = audit_toast_payload(
        raw,
        commission_pct=args.commission_pct,
        partner_markup_pct=to_dec(args.partner_markup_pct),
        partner_modifiers_marked_up=not args.partner_modifiers_unmarked,
    )

    if args.csv_out:
        write_pricing_csv(report, Path(args.csv_out))

    if args.json_out:
        out_obj = {k: v for k, v in report.items() if k not in ("pricedMainItems", "paidModifiers")}
        Path(args.json_out).write_text(json.dumps(out_obj, indent=2), encoding="utf-8")

    status = "READY" if report["ready"] else "BLOCKED"
    print(f"=== Whistle Stop Delivery Audit (v2 — Main Menu + Partner % Architecture) ===")
    print(f"Status: {status} | Blockers: {report['blockerCount']} ({', '.join(report['blockers']) or 'none'})")
    print(
        f"Partner Markup: {report['partnerMarkupPct']}% | Modifiers Marked Up: {report['partnerModifiersMarkedUp']} | "
        f"Target Commission: {report['targetCommissionPct']}% (Req: {report['requiredMarkupPct']}%, Rec: {report['recommendedWholeMarkupPct']}%)"
    )
    print(f"Net Retention @ {report['targetCommissionPct']}%: {report['netRetentionPct']}%")
    print(
        f"Main Menu on ORDERING_PARTNERS: {report['mainMenuOnPartners']} | "
        f"Pre-Modifier Groups: {report['counts']['preModifierGroups']} ({report['counts']['preModifierAffectedItems']} Main Menu items) | "
        f"Alcohol/Promo Online: {report['counts']['alcoholOrPromoOnline']} ({report['counts']['alcoholOrPromoItems']} items)"
    )
    print(
        f"Self-Assertions PASSED: {report['selfAssertions']['itemChecks']} item checks + "
        f"{report['selfAssertions']['modifierChecks']} modifier checks"
    )
    print("\nTier Retention Matrix (at current partner markup):")
    for row in report["tierMatrix"]:
        flag = "SAFE" if row["safe"] else "LEAK"
        print(
            f"  {row['commissionPct']:2d}% tier -> Retention: {row['currentRetentionPct']:6.2f}% "
            f"({row['currentDeltaPct']:+6.2f}%) | $17 Burger Net: ${row['burger17Net']:.2f} "
            f"({row['burger17Delta']:+.2f}) | Rec: {row['recommendedWholePct']}% [{flag}]"
        )
    if report["leaks"]["preModifierIncompatibilities"]:
        print("\nPre-Modifier Incompatibilities (POS-safe Deep Copy required):")
        for pm in report["leaks"]["preModifierIncompatibilities"]:
            print(
                f"  - {pm['groupName']} ({pm['guid']}): {pm['affectedMainItemsCount']} items "
                f"[PreMod: {pm['preModifierGroupName']}]"
            )
    if report["leaks"]["alcoholOrPromoOnline"]:
        print("\nAlcohol / Happy Hour / Promo Menus Exposed to Online Channels:")
        for al in report["leaks"]["alcoholOrPromoOnline"]:
            print(f"  - {al['menu']} ({al['itemCount']} items): {', '.join(al['visibility'])}")
    if report["advisories"]["seasonalMenusOnPartners"]:
        print(
            f"\nAdvisory: Seasonal menu(s) on ORDERING_PARTNERS: "
            f"{', '.join(x['menu'] for x in report['advisories']['seasonalMenusOnPartners'])}"
        )
    if report["advisories"]["legacyGrubhubDeliveryMenuPresent"]:
        print(f"Advisory: {report['advisories']['legacyGrubhubNote']}")

    if args.strict and not report["ready"]:
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
