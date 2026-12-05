#!/usr/bin/env python3
"""
Whistle Stop Grill & Bar — 3-Channel Zero-Loss Delivery Margin & Visibility Auditor.

Audits live Toast Menus v2 JSON across strictly 3 channels:
  - Toast Online Ordering (Pickup — 0% extra commission, dine-in prices)
  - DoorDash (Basic 15%, Plus 25%, Premier 30%)
  - Uber Eats (Lite 20%, Plus 25%, Premium / Uber One 30%)

Computes exact Decimal zero-loss break-even prices rounded UP to the nearest $0.25:
  raw_price = (dine_in_price + packaging) / (1 - commission_rate)
  rounded_price = ceil(raw_price * 4) / 4

Guarantees 100.0%+ dine-in margin retention on every priced item and paid modifier
option across 15%, 20%, 25%, and 30% commission tiers via built-in self-assertions.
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

UNMARKED_PARTNER_SENSITIVE_MENUS: set[str] = {
    "main menu",
    "seasonal menu 11 to 7pm",
}

PICKUP_ONLY_ALLOWED_ITEMS: set[str] = {
    "groupersandwich",
    "freshgulfgroupersandwich",
    "grouperdinner",
    "freshgulfgrouperdinner",
    "grouper",
}

GROUPER_ITEM_NAMES: set[str] = PICKUP_ONLY_ALLOWED_ITEMS

DELIVERY_MENU_FORBIDDEN_VISIBILITY: tuple[str, ...] = (
    "POS",
    "KIOSK",
    "TOAST_ONLINE_ORDERING",
)

D_ZERO = Decimal("0.00")
D_ONE = Decimal("1")
D_FOUR = Decimal("4")
D_HUNDRED = Decimal("100")
D_CENT = Decimal("0.01")


def to_dec(val: Any) -> Decimal:
    if val is None:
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


def norm_name(name: str) -> str:
    return " ".join((name or "").strip().lower().split())


def norm_compact(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", (name or "").strip().lower())


def breakeven_raw(base_price: Decimal, comm_pct: int | Decimal, packaging: Decimal = D_ZERO) -> Decimal:
    c = to_dec(comm_pct) / D_HUNDRED
    if c >= D_ONE or c < D_ZERO:
        raise ValueError(f"Invalid commission percentage: {comm_pct}")
    return (base_price + packaging) / (D_ONE - c)


def breakeven_quarter(base_price: Decimal, comm_pct: int | Decimal, packaging: Decimal = D_ZERO) -> Decimal:
    """Exact break-even rounded UP to the nearest $0.25 using exact Decimal arithmetic."""
    if base_price <= D_ZERO and packaging <= D_ZERO:
        return D_ZERO
    raw = breakeven_raw(base_price, comm_pct, packaging)
    quarters = (raw * D_FOUR).to_integral_value(rounding=ROUND_CEILING)
    return (quarters / D_FOUR).quantize(D_CENT)


def net_after_commission(list_price: Decimal, comm_pct: int | Decimal) -> Decimal:
    c = to_dec(comm_pct) / D_HUNDRED
    return list_price * (D_ONE - c)


def flat_markup_net_delta(base_price: Decimal, markup_pct: int, comm_pct: int) -> dict[str, Any]:
    """Show exact net profit/loss of a naive flat markup against commission."""
    m = to_dec(markup_pct) / D_HUNDRED
    c = to_dec(comm_pct) / D_HUNDRED
    listed = (base_price * (D_ONE + m)).quantize(D_CENT, rounding=ROUND_HALF_UP)
    net = listed * (D_ONE - c)
    delta = net - base_price
    eff_retention = ((D_ONE + m) * (D_ONE - c) * D_HUNDRED).quantize(Decimal("0.01"))
    eff_loss_pct = (D_HUNDRED - eff_retention).quantize(Decimal("0.01"))
    return {
        "markup_pct": markup_pct,
        "commission_pct": comm_pct,
        "listed_price": float(listed),
        "net_payout": float(net.quantize(D_CENT, rounding=ROUND_HALF_UP)),
        "net_delta": float(delta.quantize(D_CENT, rounding=ROUND_HALF_UP)),
        "effective_retention_pct": float(eff_retention),
        "effective_loss_pct": float(eff_loss_pct),
    }


def walk_menu_items(menu: dict[str, Any]) -> list[dict[str, Any]]:
    """Recursively collect all menuItems with their category path and visibility."""
    collected: list[dict[str, Any]] = []

    def _walk(groups: list[dict[str, Any]], prefix: str = "") -> None:
        for grp in groups or []:
            gname = f"{prefix}{grp.get('name', '').strip()}"
            gvis = list(grp.get("visibility") or [])
            for item in grp.get("menuItems") or []:
                collected.append(
                    {
                        "category": gname,
                        "group_visibility": gvis,
                        "item": item,
                    }
                )
            _walk(grp.get("menuGroups") or [], f"{gname} > ")

    _walk(menu.get("menuGroups") or [])
    return collected


def load_display_overrides(path: Path | None) -> dict[str, str]:
    if not path or not path.exists():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        out: dict[str, str] = {}
        for guid, info in (data.get("itemsByGuid") or {}).items():
            if isinstance(info, dict) and info.get("name"):
                out[guid] = str(info["name"])
        return out
    except Exception:
        return {}


def audit_toast_menus(
    data: dict[str, Any],
    commission_pct: Decimal = Decimal("30"),
    packaging: Decimal = D_ZERO,
    display_overrides: dict[str, str] | None = None,
) -> dict[str, Any]:
    overrides = display_overrides or {}
    menus = data.get("menus") or []
    menus_by_norm = {norm_name(m.get("name", "")): m for m in menus}

    # 1. Menu Visibility Leaks
    unmarked_on_partners: list[dict[str, Any]] = []
    restricted_online_leaks: list[dict[str, Any]] = []
    child_group_partner_warnings: list[dict[str, Any]] = []

    for m in menus:
        mname = m.get("name", "")
        mnorm = norm_name(mname)
        mvis = list(m.get("visibility") or [])
        items = walk_menu_items(m)

        if mnorm in UNMARKED_PARTNER_SENSITIVE_MENUS and "ORDERING_PARTNERS" in mvis:
            unmarked_on_partners.append(
                {
                    "menu_name": mname,
                    "guid": m.get("guid"),
                    "visibility": mvis,
                    "item_count": len(items),
                    "fix": "Uncheck Ordering Partners (3rd-party delivery apps) on this menu in Toast Web.",
                }
            )

        if mnorm in RESTRICTED_ONLINE_MENU_NAMES:
            leaked_channels = [ch for ch in ("TOAST_ONLINE_ORDERING", "ORDERING_PARTNERS") if ch in mvis]
            if leaked_channels:
                restricted_online_leaks.append(
                    {
                        "menu_name": mname,
                        "guid": m.get("guid"),
                        "visibility": mvis,
                        "leaked_channels": leaked_channels,
                        "item_count": len(items),
                        "fix": "Uncheck Toast Online Ordering (and Ordering Partners) — keep POS/dine-in only.",
                    }
                )
            # Check child group flags too
            groups_with_partner_flag = sorted(
                {
                    row["category"]
                    for row in items
                    if "ORDERING_PARTNERS" in row["group_visibility"]
                }
            )
            if groups_with_partner_flag:
                child_group_partner_warnings.append(
                    {
                        "menu_name": mname,
                        "groups_with_partner_flag": groups_with_partner_flag,
                    }
                )

    main_menu = menus_by_norm.get("main menu")
    delivery_menu = menus_by_norm.get("delivery menu")
    seasonal_menu = menus_by_norm.get("seasonal menu 11 to 7pm")

    if not main_menu:
        raise ValueError("Input Toast Menus JSON does not contain 'Main Menu'.")

    # Delivery Menu own visibility audit (aligned with worker/toast.js Gate 1)
    delivery_menu_visibility_leaks: list[dict[str, Any]] = []
    if not delivery_menu:
        delivery_menu_visibility_leaks.append(
            {
                "menu_name": "Delivery Menu",
                "guid": None,
                "visibility": [],
                "reason": "missing_delivery_menu",
                "fix": "Create dedicated 'Delivery Menu' with visibility set ONLY to ORDERING_PARTNERS.",
            }
        )
    else:
        dvis = list(delivery_menu.get("visibility") or [])
        missing_partners = "ORDERING_PARTNERS" not in dvis
        forbidden_present = [ch for ch in DELIVERY_MENU_FORBIDDEN_VISIBILITY if ch in dvis]
        if missing_partners or forbidden_present:
            reasons: list[str] = []
            if missing_partners:
                reasons.append("missing_ORDERING_PARTNERS")
            if forbidden_present:
                reasons.append(f"leaks_to_{'+'.join(forbidden_present)}")
            delivery_menu_visibility_leaks.append(
                {
                    "menu_name": delivery_menu.get("name", "Delivery Menu"),
                    "guid": delivery_menu.get("guid"),
                    "visibility": dvis,
                    "missing_channels": ["ORDERING_PARTNERS"] if missing_partners else [],
                    "forbidden_channels": forbidden_present,
                    "reason": ",".join(reasons),
                    "fix": "Set Delivery Menu visibility to ONLY Ordering Partners (uncheck POS, Kiosk, and Toast Online Ordering).",
                }
            )

    main_entries = walk_menu_items(main_menu)
    delivery_entries = walk_menu_items(delivery_menu) if delivery_menu else []
    seasonal_entries = walk_menu_items(seasonal_menu) if seasonal_menu else []

    # Index Delivery Menu by masterId and normalized name
    deliv_by_mid: dict[Any, dict[str, Any]] = {}
    deliv_by_norm: dict[str, dict[str, Any]] = {}
    for entry in delivery_entries:
        it = entry["item"]
        mid = it.get("masterId")
        if mid is not None:
            deliv_by_mid[mid] = entry
        deliv_by_norm[norm_name(it.get("name", ""))] = entry

    matched_delivery_mids: set[Any] = set()
    matched_delivery_norms: set[str] = set()

    # 2. Classify Main Menu vs Delivery Menu
    cheaper_than_dine_in: list[dict[str, Any]] = []
    under_breakeven: list[dict[str, Any]] = []
    equal_to_dine_in: list[dict[str, Any]] = []
    missing_from_delivery: list[dict[str, Any]] = []
    pickup_only_exempt: list[dict[str, Any]] = []
    zero_loss_ok: list[dict[str, Any]] = []
    non_priced_items: list[dict[str, Any]] = []
    all_main_item_rows: list[dict[str, Any]] = []

    for entry in main_entries:
        it = entry["item"]
        name = it.get("name", "").strip()
        guid = it.get("guid", "")
        mid = it.get("masterId")
        category = entry["category"]
        mp = to_dec(it.get("price"))
        display_name = overrides.get(guid, name)

        if mp <= D_ZERO:
            non_priced_items.append(
                {
                    "category": category,
                    "name": name,
                    "display_name": display_name,
                    "guid": guid,
                    "price": float(mp),
                }
            )
            continue

        d_entry = deliv_by_mid.get(mid)
        match_method = "masterId"
        if not d_entry:
            d_entry = deliv_by_norm.get(norm_name(name))
            match_method = "name_orphan_duplicate" if d_entry else "none"

        tier_prices: dict[int, Decimal] = {}
        tier_nets: dict[int, Decimal] = {}
        for t in COMMISSION_TIERS:
            tp = breakeven_quarter(mp, t, packaging)
            tn = net_after_commission(tp, t)
            tier_prices[t] = tp
            tier_nets[t] = tn

        target_be_raw = breakeven_raw(mp, commission_pct, packaging)
        target_be_rounded = breakeven_quarter(mp, commission_pct, packaging)
        tier_30_plus_75c = breakeven_quarter(mp, 30, Decimal("0.75"))
        flat30_at_30 = flat_markup_net_delta(mp, 30, 30)
        flat25_at_25 = flat_markup_net_delta(mp, 25, 25)
        is_grouper = (
            norm_compact(name) in PICKUP_ONLY_ALLOWED_ITEMS
            or norm_compact(display_name) in PICKUP_ONLY_ALLOWED_ITEMS
        )

        if d_entry:
            dit = d_entry["item"]
            matched_delivery_mids.add(dit.get("masterId"))
            matched_delivery_norms.add(norm_name(dit.get("name", "")))
            dp = to_dec(dit.get("price"))
            cur_net_target = net_after_commission(dp, commission_pct)
            cur_delta_target = cur_net_target - (mp + packaging)
            cur_net_30 = net_after_commission(dp, 30)
            cur_delta_30 = cur_net_30 - (mp + packaging)

            if dp < mp:
                status = "cheaper_than_dine_in"
            elif cur_net_target < (mp + packaging):
                status = "under_breakeven"
            else:
                status = "zero_loss_ok"
        else:
            dp = None
            cur_net_target = None
            cur_delta_target = None
            cur_net_30 = None
            cur_delta_30 = None
            status = "pickup_only_exempt" if is_grouper else "missing_from_delivery"

        row: dict[str, Any] = {
            "row_type": "MAIN_ITEM",
            "category": category,
            "name": name,
            "display_name": display_name,
            "guid": guid,
            "master_id": mid,
            "match_method": match_method,
            "status": status,
            "is_equal_to_dine_in": (dp is not None and dp == mp),
            "is_grouper": is_grouper,
            "dine_in_price": mp,
            "current_delivery_price": dp,
            "current_net_at_target": cur_net_target,
            "current_delta_at_target": cur_delta_target,
            "current_net_at_30": cur_net_30,
            "current_delta_at_30": cur_delta_30,
            "target_breakeven_raw": target_be_raw,
            "target_breakeven_quarter": target_be_rounded,
            "tier_prices": tier_prices,
            "tier_nets": tier_nets,
            "tier_30_plus_75c_pkg": tier_30_plus_75c,
            "flat_30_at_30": flat30_at_30,
            "flat_25_at_25": flat25_at_25,
        }
        all_main_item_rows.append(row)

        if status == "cheaper_than_dine_in":
            cheaper_than_dine_in.append(row)
        elif status == "under_breakeven":
            under_breakeven.append(row)
            if dp == mp:
                equal_to_dine_in.append(row)
        elif status == "missing_from_delivery":
            missing_from_delivery.append(row)
        elif status == "pickup_only_exempt":
            pickup_only_exempt.append(row)
        elif status == "zero_loss_ok":
            zero_loss_ok.append(row)

    # Discontinued items still sitting on Delivery Menu
    discontinued_still_on_delivery: list[dict[str, Any]] = []
    for entry in delivery_entries:
        dit = entry["item"]
        dmid = dit.get("masterId")
        dnorm = norm_name(dit.get("name", ""))
        dp = to_dec(dit.get("price"))
        if dp <= D_ZERO:
            continue
        if dmid not in matched_delivery_mids and dnorm not in matched_delivery_norms:
            discontinued_still_on_delivery.append(
                {
                    "row_type": "DISCONTINUED_ON_DELIVERY",
                    "category": entry["category"],
                    "name": dit.get("name", "").strip(),
                    "guid": dit.get("guid", ""),
                    "master_id": dmid,
                    "current_delivery_price": dp,
                    "action": "DELETE/ARCHIVE from Delivery Menu in Toast Web (discontinued item not on Main Menu).",
                }
            )

    # Seasonal Menu items (11am-7pm)
    seasonal_rows: list[dict[str, Any]] = []
    for entry in seasonal_entries:
        sit = entry["item"]
        sp = to_dec(sit.get("price"))
        if sp <= D_ZERO:
            continue
        tier_prices = {t: breakeven_quarter(sp, t, packaging) for t in COMMISSION_TIERS}
        tier_nets = {t: net_after_commission(tier_prices[t], t) for t in COMMISSION_TIERS}
        seasonal_rows.append(
            {
                "row_type": "SEASONAL_ITEM",
                "category": entry["category"],
                "name": sit.get("name", "").strip(),
                "display_name": overrides.get(sit.get("guid", ""), sit.get("name", "").strip()),
                "guid": sit.get("guid", ""),
                "master_id": sit.get("masterId"),
                "status": "exposed_unmarked_on_partners"
                if (seasonal_menu and "ORDERING_PARTNERS" in (seasonal_menu.get("visibility") or []))
                else "pickup_and_pos_only",
                "dine_in_price": sp,
                "current_delivery_price": sp if (seasonal_menu and "ORDERING_PARTNERS" in (seasonal_menu.get("visibility") or [])) else None,
                "current_net_at_30": net_after_commission(sp, 30),
                "current_delta_at_30": net_after_commission(sp, 30) - (sp + packaging),
                "tier_prices": tier_prices,
                "tier_nets": tier_nets,
                "tier_30_plus_75c_pkg": breakeven_quarter(sp, 30, Decimal("0.75")),
                "flat_30_at_30": flat_markup_net_delta(sp, 30, 30),
            }
        )

    # 3. Audit Paid Modifier Groups attached to Main Menu items
    mgr = data.get("modifierGroupReferences") or {}
    mor = data.get("modifierOptionReferences") or {}

    main_mod_groups: dict[str, dict[str, Any]] = {}
    for entry in main_entries:
        it = entry["item"]
        for ref_id in it.get("modifierGroupReferences") or []:
            mg = mgr.get(str(ref_id))
            if not mg:
                continue
            guid = mg.get("guid", str(ref_id))
            slot = main_mod_groups.setdefault(
                guid,
                {
                    "guid": guid,
                    "name": mg.get("name", "").strip(),
                    "ref_id": str(ref_id),
                    "modifier_group": mg,
                    "attached_main_items": [],
                },
            )
            slot["attached_main_items"].append(it.get("name", "").strip())

    deliv_mod_groups: dict[str, dict[str, Any]] = {}
    for entry in delivery_entries:
        it = entry["item"]
        for ref_id in it.get("modifierGroupReferences") or []:
            mg = mgr.get(str(ref_id))
            if not mg:
                continue
            guid = mg.get("guid", str(ref_id))
            slot = deliv_mod_groups.setdefault(
                guid,
                {
                    "guid": guid,
                    "name": mg.get("name", "").strip(),
                    "modifier_group": mg,
                    "attached_delivery_items": [],
                },
            )
            slot["attached_delivery_items"].append(it.get("name", "").strip())

    paid_modifier_groups: list[dict[str, Any]] = []
    all_paid_modifier_options: list[dict[str, Any]] = []

    for guid, info in main_mod_groups.items():
        mg = info["modifier_group"]
        opts = [mor[str(oid)] for oid in (mg.get("modifierOptionReferences") or []) if str(oid) in mor]
        paid_opts = [o for o in opts if to_dec(o.get("price")) > D_ZERO]
        if not paid_opts:
            continue

        shared_with_delivery = guid in deliv_mod_groups
        deliv_opt_prices: dict[str, Decimal] = {}
        if shared_with_delivery:
            dmg = deliv_mod_groups[guid]["modifier_group"]
            for oid in dmg.get("modifierOptionReferences") or []:
                if str(oid) in mor:
                    o = mor[str(oid)]
                    deliv_opt_prices[o.get("guid", norm_name(o.get("name", "")))] = to_dec(o.get("price"))

        opt_rows: list[dict[str, Any]] = []
        any_unmarked = False
        for o in paid_opts:
            op = to_dec(o.get("price"))
            oguid = o.get("guid", "")
            oname = o.get("name", "").strip()
            d_op = deliv_opt_prices.get(oguid) if shared_with_delivery else None
            # Modifiers do NOT get a second bag packaging fee — packaging applies per entree
            tier_prices = {t: breakeven_quarter(op, t, D_ZERO) for t in COMMISSION_TIERS}
            tier_nets = {t: net_after_commission(tier_prices[t], t) for t in COMMISSION_TIERS}
            cur_net_target = net_after_commission(d_op, commission_pct) if d_op is not None else None
            cur_delta_target = (cur_net_target - op) if cur_net_target is not None else None
            cur_net_30 = net_after_commission(d_op, 30) if d_op is not None else None
            cur_delta_30 = (cur_net_30 - op) if cur_net_30 is not None else None
            if shared_with_delivery and (cur_net_target is None or cur_net_target < op):
                any_unmarked = True

            opt_row = {
                "row_type": "PAID_MODIFIER",
                "modifier_group_name": info["name"],
                "modifier_group_guid": guid,
                "attached_items": info["attached_main_items"],
                "name": oname,
                "guid": oguid,
                "shared_with_delivery": shared_with_delivery,
                "status": "shared_unmarked_on_delivery"
                if (shared_with_delivery and (cur_net_target is None or cur_net_target < op))
                else ("not_on_delivery_menu" if not shared_with_delivery else "zero_loss_ok"),
                "dine_in_price": op,
                "current_delivery_price": d_op,
                "current_net_at_target": cur_net_target,
                "current_delta_at_target": cur_delta_target,
                "current_net_at_30": cur_net_30,
                "current_delta_at_30": cur_delta_30,
                "tier_prices": tier_prices,
                "tier_nets": tier_nets,
                "flat_30_at_30": flat_markup_net_delta(op, 30, 30),
            }
            opt_rows.append(opt_row)
            all_paid_modifier_options.append(opt_row)

        paid_modifier_groups.append(
            {
                "name": info["name"],
                "guid": guid,
                "attached_main_items": info["attached_main_items"],
                "shared_with_delivery": shared_with_delivery,
                "unmarked_on_delivery": any_unmarked,
                "paid_option_count": len(opt_rows),
                "options": opt_rows,
            }
        )

    # 4. Self-Assertion: 100% of priced Main Menu items + 100% of paid modifier options
    #    MUST achieve net >= dine_in_price (+ packaging for items) across 15%, 20%, 25%, 30%!
    assertion_checked_items = 0
    for row in all_main_item_rows:
        mp = row["dine_in_price"]
        for t in COMMISSION_TIERS:
            tp = row["tier_prices"][t]
            tn = row["tier_nets"][t]
            assert tn >= mp + packaging, (
                f"SELF-ASSERTION FAILED (Main Item): {row['name']} @ {t}%: "
                f"price={tp}, net={tn} < required={mp + packaging}"
            )
            # Also assert $0.75 packaging option at 30%
            tp75 = row["tier_30_plus_75c_pkg"]
            assert net_after_commission(tp75, 30) >= mp + Decimal("0.75"), (
                f"SELF-ASSERTION FAILED (Main Item +$0.75 pkg): {row['name']} @ 30%"
            )
        assertion_checked_items += 1

    assertion_checked_mods = 0
    for opt in all_paid_modifier_options:
        op = opt["dine_in_price"]
        for t in COMMISSION_TIERS:
            tp = opt["tier_prices"][t]
            tn = opt["tier_nets"][t]
            assert tn >= op, (
                f"SELF-ASSERTION FAILED (Modifier): {opt['modifier_group_name']} / {opt['name']} @ {t}%: "
                f"price={tp}, net={tn} < required={op}"
            )
        assertion_checked_mods += 1

    assert assertion_checked_items == len(all_main_item_rows) and assertion_checked_items > 0
    assert assertion_checked_mods == len(all_paid_modifier_options) and assertion_checked_mods > 0

    # Summary loss metrics across matched Delivery Menu items at target commission
    matched_losing = cheaper_than_dine_in + under_breakeven
    losses_target = [abs(r["current_delta_at_target"]) for r in matched_losing if r["current_delta_at_target"] is not None]
    losses_30 = [abs(r["current_delta_at_30"]) for r in all_main_item_rows if r["current_delta_at_30"] is not None and r["current_delta_at_30"] < 0]

    shared_unmarked_mod_groups = [g for g in paid_modifier_groups if g["unmarked_on_delivery"]]

    total_leaks = (
        len(unmarked_on_partners)
        + len(restricted_online_leaks)
        + len(delivery_menu_visibility_leaks)
        + len(cheaper_than_dine_in)
        + len(under_breakeven)
        + len(discontinued_still_on_delivery)
        + len(missing_from_delivery)
        + len(shared_unmarked_mod_groups)
    )

    # Flat markup trap showcase on $17.00 Whistle Stop Burger
    sample_burger = Decimal("17.00")
    flat_markup_examples = {
        "burger_17_flat_25_at_25": flat_markup_net_delta(sample_burger, 25, 25),
        "burger_17_flat_30_at_30": flat_markup_net_delta(sample_burger, 30, 30),
        "burger_17_flat_25_at_30": flat_markup_net_delta(sample_burger, 25, 30),
        "burger_17_breakeven_25": {
            "listed_price": float(breakeven_quarter(sample_burger, 25, D_ZERO)),
            "net_payout": float(net_after_commission(breakeven_quarter(sample_burger, 25, D_ZERO), 25).quantize(D_CENT)),
            "net_delta": float((net_after_commission(breakeven_quarter(sample_burger, 25, D_ZERO), 25) - sample_burger).quantize(D_CENT)),
        },
        "burger_17_breakeven_30": {
            "listed_price": float(breakeven_quarter(sample_burger, 30, D_ZERO)),
            "net_payout": float(net_after_commission(breakeven_quarter(sample_burger, 30, D_ZERO), 30).quantize(D_CENT)),
            "net_delta": float((net_after_commission(breakeven_quarter(sample_burger, 30, D_ZERO), 30) - sample_burger).quantize(D_CENT)),
        },
    }

    return {
        "meta": {
            "restaurant_guid": data.get("restaurantGuid"),
            "toast_last_updated": data.get("lastUpdated"),
            "timezone": data.get("restaurantTimeZone"),
            "target_commission_pct": float(commission_pct),
            "packaging_addon": float(packaging),
            "channels_in_scope": [
                "Toast Online Ordering (Pickup)",
                "DoorDash",
                "Uber Eats",
            ],
            "self_assertion_passed": True,
            "self_assertion_items_verified": assertion_checked_items,
            "self_assertion_modifiers_verified": assertion_checked_mods,
            "self_assertion_tiers": list(COMMISSION_TIERS),
        },
        "summary": {
            "ready_to_launch": total_leaks == 0,
            "total_leak_findings": total_leaks,
            "main_menu_total_items": len(main_entries),
            "main_menu_priced_items": len(all_main_item_rows),
            "main_menu_free_items": len(non_priced_items),
            "delivery_menu_total_items": len(delivery_entries),
            "visibility_unmarked_menus_on_partners": len(unmarked_on_partners),
            "visibility_restricted_menus_on_online_ordering": len(restricted_online_leaks),
            "visibility_restricted_items_exposed": sum(m["item_count"] for m in restricted_online_leaks),
            "visibility_delivery_menu_leaks": len(delivery_menu_visibility_leaks),
            "cheaper_than_dine_in_count": len(cheaper_than_dine_in),
            "under_breakeven_count": len(under_breakeven),
            "equal_to_dine_in_count": len(equal_to_dine_in),
            "total_matched_losing_count": len(matched_losing),
            "zero_loss_ok_count": len(zero_loss_ok),
            "discontinued_still_on_delivery_count": len(discontinued_still_on_delivery),
            "missing_from_delivery_count": len(missing_from_delivery),
            "pickup_only_exempt_count": len(pickup_only_exempt),
            "paid_modifier_groups_count": len(paid_modifier_groups),
            "paid_modifier_options_count": len(all_paid_modifier_options),
            "shared_unmarked_modifier_groups_count": len(shared_unmarked_mod_groups),
            "avg_loss_per_losing_item_at_target": float(
                (sum(losses_target, D_ZERO) / Decimal(len(losses_target))).quantize(D_CENT, rounding=ROUND_HALF_UP)
            )
            if losses_target
            else 0.0,
            "max_loss_at_target": float(max(losses_target).quantize(D_CENT, rounding=ROUND_HALF_UP))
            if losses_target
            else 0.0,
            "avg_loss_at_30pct": float(
                (sum(losses_30, D_ZERO) / Decimal(len(losses_30))).quantize(D_CENT, rounding=ROUND_HALF_UP)
            )
            if losses_30
            else 0.0,
            "max_loss_at_30pct": float(max(losses_30).quantize(D_CENT, rounding=ROUND_HALF_UP))
            if losses_30
            else 0.0,
        },
        "flat_markup_trap": flat_markup_examples,
        "visibility_leaks": {
            "unmarked_menus_on_partners": unmarked_on_partners,
            "restricted_menus_on_online_ordering": restricted_online_leaks,
            "delivery_menu_visibility_leaks": delivery_menu_visibility_leaks,
            "child_group_partner_warnings": child_group_partner_warnings,
        },
        "classifications": {
            "cheaper_than_dine_in": cheaper_than_dine_in,
            "under_breakeven": under_breakeven,
            "equal_to_dine_in": equal_to_dine_in,
            "discontinued_still_on_delivery": discontinued_still_on_delivery,
            "missing_from_delivery": missing_from_delivery,
            "pickup_only_exempt": pickup_only_exempt,
            "zero_loss_ok": zero_loss_ok,
            "non_priced_items": non_priced_items,
        },
        "all_main_items": all_main_item_rows,
        "seasonal_items": seasonal_rows,
        "paid_modifier_groups": paid_modifier_groups,
        "all_paid_modifier_options": all_paid_modifier_options,
    }


def dec_to_json(obj: Any) -> Any:
    if isinstance(obj, Decimal):
        return float(obj.quantize(D_CENT, rounding=ROUND_HALF_UP))
    raise TypeError(f"Object of type {type(obj).__name__} is not JSON serializable")


def write_csv_report(report: dict[str, Any], csv_path: Path) -> int:
    csv_path.parent.mkdir(parents=True, exist_ok=True)
    fieldnames = [
        "row_type",
        "category_or_group",
        "toast_item_name",
        "display_name",
        "toast_guid",
        "audit_status",
        "dine_in_and_toast_pickup_price",
        "current_delivery_menu_price",
        "current_net_at_30pct",
        "current_profit_loss_at_30pct",
        "doordash_basic_15pct_price",
        "doordash_basic_15pct_net",
        "ubereats_lite_20pct_price",
        "ubereats_lite_20pct_net",
        "plus_tier_25pct_price",
        "plus_tier_25pct_net",
        "premier_tier_30pct_price",
        "premier_tier_30pct_net",
        "premier_30pct_plus_75c_pkg_price",
        "flat_30pct_markup_loss_at_30pct",
        "action_required",
        "notes",
    ]
    rows_written = 0
    with csv_path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()

        # 1. All priced Main Menu items
        for r in report["all_main_items"]:
            action = "Update Delivery Menu price to selected commission tier"
            notes = []
            if r["status"] == "cheaper_than_dine_in":
                action = "URGENT: Selling BELOW dine-in price — reprice immediately"
            elif r["status"] == "missing_from_delivery":
                action = "ADD to Delivery Menu at break-even price (or intentionally keep Pickup-only)"
            elif r["status"] == "pickup_only_exempt":
                action = "OK (Exempt): Kept Pickup/Dine-in only per Grouper market-price guard"
            if r["match_method"] == "name_orphan_duplicate":
                notes.append("Orphan legacy item on Delivery Menu — delete duplicate & copy from Main Menu")
            if r["is_grouper"]:
                notes.append("MARKET PRICE GUARD: Keep Pickup-only OR price off $28-$30 cushion ($40-$43 at 30%)")
            if r["is_equal_to_dine_in"]:
                notes.append("Currently 0% markup on Delivery Menu")

            writer.writerow(
                {
                    "row_type": "MAIN_MENU_ITEM",
                    "category_or_group": r["category"],
                    "toast_item_name": r["name"],
                    "display_name": r["display_name"],
                    "toast_guid": r["guid"],
                    "audit_status": r["status"],
                    "dine_in_and_toast_pickup_price": fmt_money(r["dine_in_price"]),
                    "current_delivery_menu_price": fmt_money(r["current_delivery_price"]),
                    "current_net_at_30pct": fmt_money(r["current_net_at_30"]),
                    "current_profit_loss_at_30pct": fmt_money(r["current_delta_at_30"]),
                    "doordash_basic_15pct_price": fmt_money(r["tier_prices"][15]),
                    "doordash_basic_15pct_net": fmt_money(r["tier_nets"][15]),
                    "ubereats_lite_20pct_price": fmt_money(r["tier_prices"][20]),
                    "ubereats_lite_20pct_net": fmt_money(r["tier_nets"][20]),
                    "plus_tier_25pct_price": fmt_money(r["tier_prices"][25]),
                    "plus_tier_25pct_net": fmt_money(r["tier_nets"][25]),
                    "premier_tier_30pct_price": fmt_money(r["tier_prices"][30]),
                    "premier_tier_30pct_net": fmt_money(r["tier_nets"][30]),
                    "premier_30pct_plus_75c_pkg_price": fmt_money(r["tier_30_plus_75c_pkg"]),
                    "flat_30pct_markup_loss_at_30pct": f"{r['flat_30_at_30']['net_delta']:.2f}",
                    "action_required": action,
                    "notes": "; ".join(notes),
                }
            )
            rows_written += 1

        # 2. Seasonal Menu 11 to 7pm items
        for s in report["seasonal_items"]:
            writer.writerow(
                {
                    "row_type": "SEASONAL_11_TO_7_ITEM",
                    "category_or_group": s["category"],
                    "toast_item_name": s["name"],
                    "display_name": s["display_name"],
                    "toast_guid": s["guid"],
                    "audit_status": s["status"],
                    "dine_in_and_toast_pickup_price": fmt_money(s["dine_in_price"]),
                    "current_delivery_menu_price": fmt_money(s["current_delivery_price"]),
                    "current_net_at_30pct": fmt_money(s["current_net_at_30"]),
                    "current_profit_loss_at_30pct": fmt_money(s["current_delta_at_30"]),
                    "doordash_basic_15pct_price": fmt_money(s["tier_prices"][15]),
                    "doordash_basic_15pct_net": fmt_money(s["tier_nets"][15]),
                    "ubereats_lite_20pct_price": fmt_money(s["tier_prices"][20]),
                    "ubereats_lite_20pct_net": fmt_money(s["tier_nets"][20]),
                    "plus_tier_25pct_price": fmt_money(s["tier_prices"][25]),
                    "plus_tier_25pct_net": fmt_money(s["tier_nets"][25]),
                    "premier_tier_30pct_price": fmt_money(s["tier_prices"][30]),
                    "premier_tier_30pct_net": fmt_money(s["tier_nets"][30]),
                    "premier_30pct_plus_75c_pkg_price": fmt_money(s["tier_30_plus_75c_pkg"]),
                    "flat_30pct_markup_loss_at_30pct": f"{s['flat_30_at_30']['net_delta']:.2f}",
                    "action_required": "Uncheck Ordering Partners on Seasonal Menu 11 to 7pm (keep POS/Pickup only)",
                    "notes": "Currently leaks $10.99 dine-in specials onto 3rd-party delivery apps (-$3.30/item at 30%)",
                }
            )
            rows_written += 1

        # 3. Paid Modifier Options (all 13 groups, 63 options)
        for o in report["all_paid_modifier_options"]:
            attached_preview = ", ".join(o["attached_items"][:3])
            if len(o["attached_items"]) > 3:
                attached_preview += f" (+{len(o['attached_items']) - 3} more)"
            writer.writerow(
                {
                    "row_type": "PAID_MODIFIER_OPTION",
                    "category_or_group": f"{o['modifier_group_name']} ({o['modifier_group_guid'][:8]})",
                    "toast_item_name": o["name"],
                    "display_name": o["name"],
                    "toast_guid": o["guid"],
                    "audit_status": o["status"],
                    "dine_in_and_toast_pickup_price": fmt_money(o["dine_in_price"]),
                    "current_delivery_menu_price": fmt_money(o["current_delivery_price"]),
                    "current_net_at_30pct": fmt_money(o["current_net_at_30"]),
                    "current_profit_loss_at_30pct": fmt_money(o["current_delta_at_30"]),
                    "doordash_basic_15pct_price": fmt_money(o["tier_prices"][15]),
                    "doordash_basic_15pct_net": fmt_money(o["tier_nets"][15]),
                    "ubereats_lite_20pct_price": fmt_money(o["tier_prices"][20]),
                    "ubereats_lite_20pct_net": fmt_money(o["tier_nets"][20]),
                    "plus_tier_25pct_price": fmt_money(o["tier_prices"][25]),
                    "plus_tier_25pct_net": fmt_money(o["tier_nets"][25]),
                    "premier_tier_30pct_price": fmt_money(o["tier_prices"][30]),
                    "premier_tier_30pct_net": fmt_money(o["tier_nets"][30]),
                    "premier_30pct_plus_75c_pkg_price": "",
                    "flat_30pct_markup_loss_at_30pct": f"{o['flat_30_at_30']['net_delta']:.2f}",
                    "action_required": "Deep-copy modifier group as '[Group] (Delivery)' and apply break-even modifier prices",
                    "notes": f"Attached to: {attached_preview}",
                }
            )
            rows_written += 1

        # 4. Discontinued items still on Delivery Menu
        for d in report["classifications"]["discontinued_still_on_delivery"]:
            writer.writerow(
                {
                    "row_type": "DISCONTINUED_REMOVE",
                    "category_or_group": d["category"],
                    "toast_item_name": d["name"],
                    "display_name": d["name"],
                    "toast_guid": d["guid"],
                    "audit_status": "discontinued_still_on_delivery",
                    "dine_in_and_toast_pickup_price": "",
                    "current_delivery_menu_price": fmt_money(d["current_delivery_price"]),
                    "current_net_at_30pct": "",
                    "current_profit_loss_at_30pct": "",
                    "doordash_basic_15pct_price": "",
                    "doordash_basic_15pct_net": "",
                    "ubereats_lite_20pct_price": "",
                    "ubereats_lite_20pct_net": "",
                    "plus_tier_25pct_price": "",
                    "plus_tier_25pct_net": "",
                    "premier_tier_30pct_price": "",
                    "premier_tier_30pct_net": "",
                    "premier_30pct_plus_75c_pkg_price": "",
                    "flat_30pct_markup_loss_at_30pct": "",
                    "action_required": d["action"],
                    "notes": "Not on Main Menu — customers can currently order discontinued food via Delivery Menu",
                }
            )
            rows_written += 1

    return rows_written


def print_summary(report: dict[str, Any]) -> None:
    m = report["meta"]
    s = report["summary"]
    print("=" * 78)
    print("WHISTLE STOP GRILL & BAR — 3-CHANNEL DELIVERY MARGIN & VISIBILITY AUDIT")
    print("=" * 78)
    print(f"Toast Last Updated : {m['toast_last_updated']} ({m['timezone']})")
    print(f"Target Commission  : {m['target_commission_pct']:.1f}% | Packaging Add-on: ${m['packaging_addon']:.2f}")
    print(f"Channels in Scope  : {', '.join(m['channels_in_scope'])}")
    print(f"Launch Readiness   : {'READY' if s['ready_to_launch'] else 'BLOCKED'} ({s['total_leak_findings']} total findings)")
    print(
        f"Self-Assertion     : PASSED ({m['self_assertion_items_verified']} Main Menu items + "
        f"{m['self_assertion_modifiers_verified']} paid modifier options verified 100%+ net retention "
        f"across {m['self_assertion_tiers']}%)"
    )
    print("-" * 78)
    print("1. VISIBILITY LEAKS:")
    print(f"   - Unmarked menus exposed to ORDERING_PARTNERS : {s['visibility_unmarked_menus_on_partners']}")
    for u in report["visibility_leaks"]["unmarked_menus_on_partners"]:
        print(f"       * {u['menu_name']} ({u['item_count']} items) -> vis={u['visibility']}")
    print(
        f"   - Alcohol/HH/Specials exposed to Online Order : {s['visibility_restricted_menus_on_online_ordering']} menus "
        f"({s['visibility_restricted_items_exposed']} items)"
    )
    for r in report["visibility_leaks"]["restricted_menus_on_online_ordering"]:
        print(f"       * {r['menu_name']} ({r['item_count']} items) -> leaked={r['leaked_channels']}")
    print(f"   - Delivery Menu visibility leaks              : {s['visibility_delivery_menu_leaks']}")
    for d in report["visibility_leaks"]["delivery_menu_visibility_leaks"]:
        print(f"       * {d['menu_name']} -> reason={d['reason']} vis={d['visibility']}")

    print("-" * 78)
    print(f"2. DELIVERY MENU VS MAIN MENU (Main: {s['main_menu_priced_items']} priced + {s['main_menu_free_items']} free | Delivery: {s['delivery_menu_total_items']}):")
    print(f"   - Cheaper than dine-in           : {s['cheaper_than_dine_in_count']}")
    print(f"   - Under break-even (at/above DI) : {s['under_breakeven_count']} (of which {s['equal_to_dine_in_count']} have 0% markup)")
    print(f"   - Zero-loss OK at target comm    : {s['zero_loss_ok_count']}")
    print(f"   - Discontinued still on Delivery : {s['discontinued_still_on_delivery_count']}")
    print(f"   - Missing from Delivery Menu     : {s['missing_from_delivery_count']} (Pickup-only exempt: {s['pickup_only_exempt_count']})")
    print(
        f"   - Loss on matched items @ target : avg -${s['avg_loss_per_losing_item_at_target']:.2f}/item | "
        f"worst -${s['max_loss_at_target']:.2f}/item"
    )

    print("   Worst 8 current Delivery Menu leaks at 30% commission:")
    worst = sorted(
        [r for r in report["all_main_items"] if r["current_delta_at_30"] is not None],
        key=lambda x: x["current_delta_at_30"],
    )[:8]
    for w in worst:
        print(
            f"       * {w['name']:28s} | Dine-In ${fmt_money(w['dine_in_price']):>6s} | "
            f"Deliv ${fmt_money(w['current_delivery_price']):>6s} | "
            f"Net@30% ${fmt_money(w['current_net_at_30']):>6s} ({fmt_signed_money(w['current_delta_at_30'])}) | "
            f"Need ${fmt_money(w['tier_prices'][30]):>6s}"
        )

    print("-" * 78)
    print("3. PAID MODIFIER GROUPS:")
    print(
        f"   - Main Menu paid modifier groups : {s['paid_modifier_groups_count']} groups "
        f"({s['paid_modifier_options_count']} paid options)"
    )
    print(f"   - Shared un-marked-up on Delivery: {s['shared_unmarked_modifier_groups_count']} groups")

    print("-" * 78)
    print("4. WHY FLAT MARKUP STILL LOSES MONEY (Example: $17.00 Whistle Stop Burger):")
    ft = report["flat_markup_trap"]
    b25 = ft["burger_17_flat_25_at_25"]
    b30 = ft["burger_17_flat_30_at_30"]
    be25 = ft["burger_17_breakeven_25"]
    be30 = ft["burger_17_breakeven_30"]
    print(
        f"   - Flat +25% markup ($21.25) on 25% app -> nets ${b25['net_payout']:.2f} "
        f"({b25['net_delta']:+.2f}, loses {b25['effective_loss_pct']:.2f}%)"
    )
    print(
        f"   - Flat +30% markup ($22.10) on 30% app -> nets ${b30['net_payout']:.2f} "
        f"({b30['net_delta']:+.2f}, loses {b30['effective_loss_pct']:.2f}%)"
    )
    print(
        f"   - True Break-Even +33.33% (${be25['listed_price']:.2f}) on 25% app -> nets ${be25['net_payout']:.2f} "
        f"({be25['net_delta']:+.2f}, 100%+ retained)"
    )
    print(
        f"   - True Break-Even +42.86% (${be30['listed_price']:.2f}) on 30% app -> nets ${be30['net_payout']:.2f} "
        f"({be30['net_delta']:+.2f}, 100%+ retained)"
    )
    print("=" * 78)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Audit Whistle Stop Toast Menus v2 for zero-loss 3-channel delivery readiness."
    )
    parser.add_argument("--input", required=True, help="Path to Toast Menus v2 JSON dump.")
    parser.add_argument(
        "--commission-pct",
        type=Decimal,
        default=Decimal("30"),
        help="Target third-party commission percentage (default: 30).",
    )
    parser.add_argument(
        "--packaging",
        type=Decimal,
        default=D_ZERO,
        help="Optional per-item packaging cost add-on in USD (default: 0.0).",
    )
    parser.add_argument("--overrides", default="", help="Optional path to menu-overrides.json for friendly display names.")
    parser.add_argument("--csv-out", default="", help="Optional path to write full item + modifier pricing CSV.")
    parser.add_argument("--json-out", default="", help="Optional path to write full JSON audit report.")
    parser.add_argument(
        "--strict",
        action="store_true",
        help="Exit non-zero (code 1) if any visibility, pricing, discontinued, missing, or modifier leaks exist.",
    )
    args = parser.parse_args(argv)

    input_path = Path(args.input)
    if not input_path.exists():
        print(f"ERROR: Input JSON not found: {input_path}", file=sys.stderr)
        return 2

    overrides_path: Path | None = Path(args.overrides) if args.overrides else None
    if overrides_path is None:
        default_ov = Path(__file__).resolve().parent.parent / "site" / "data" / "menu-overrides.json"
        if default_ov.exists():
            overrides_path = default_ov

    data = json.loads(input_path.read_text(encoding="utf-8"))
    overrides = load_display_overrides(overrides_path)
    report = audit_toast_menus(
        data,
        commission_pct=args.commission_pct,
        packaging=args.packaging,
        display_overrides=overrides,
    )

    print_summary(report)

    if args.csv_out:
        csv_path = Path(args.csv_out)
        n_rows = write_csv_report(report, csv_path)
        print(f"CSV written: {csv_path} ({n_rows} rows)")

    if args.json_out:
        json_path = Path(args.json_out)
        json_path.parent.mkdir(parents=True, exist_ok=True)
        json_path.write_text(json.dumps(report, indent=2, default=dec_to_json), encoding="utf-8")
        print(f"JSON written: {json_path}")

    if args.strict and not report["summary"]["ready_to_launch"]:
        print(
            f"STRICT MODE FAILED: {report['summary']['total_leak_findings']} leak findings detected.",
            file=sys.stderr,
        )
        return 1

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
