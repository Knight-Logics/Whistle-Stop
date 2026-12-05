// Whistle Stop Grill & Bar — Toast Menus v2 Auto-Sync Module
// Authenticates via TOAST_MACHINE_CLIENT using Cloudflare Worker secrets:
//   TOAST_API_HOST (default https://ws-api.toasttab.com)
//   TOAST_CLIENT_ID
//   TOAST_CLIENT_SECRET
//   TOAST_RESTAURANT_GUID
//
// Reliability & Parity Architecture:
//   1. Caches the Toast JWT access token in KV (toast:auth_token) for its TTL minus 5 min
//      so /authentication/v1/authentication/login is called ~1-3x/day instead of 48x/day
//      (prevents OpenResty 429 Too Many Requests on shared Cloudflare egress IPs).
//   2. Checks lightweight /menus/v2/metadata (106 B) + /stock/v1/inventory (~2.5 KB) before
//      downloading the ~2.1 MB /menus/v2/menus payload; skips unchanged cron ticks.
//   3. Applies display-only site/data/menu-overrides.json (polished names, printed descriptions,
//      Grouper Market Price note, hidden POS-only buttons) while keeping prices and 86'd stock
//      100% live-synced from Toast POS.
//   4. Persists toast:last_error in KV on any failure and clears it on next clean sync.

import { json, errorJson } from "./http.js";
import defaultMenuOverrides from "../site/data/menu-overrides.json" with { type: "json" };

const DEFAULT_TOAST_HOST = "https://ws-api.toasttab.com";
const TOKEN_KV_KEY = "toast:auth_token";
const LAST_SYNC_KV_KEY = "toast:last_sync";
const LAST_ERROR_KV_KEY = "toast:last_error";
const DELIVERY_AUDIT_KV_KEY = "toast:delivery_audit";
const STAGING_KV_KEY = "toast:staging_menus";
const LIVE_MENUS_KV_KEY = "data:data/menus.json";

const SKIP_ITEMS = new Set(["water", "special #1", "special item #2", "open food", "open liquor"]);
const SKIP_GROUPS = new Set(["add ons protein", "doubles", "happy hour doubles", "red bottle", "white bottle"]);
const ALCOHOL_OR_PROMO_MENUS = new Set([
  "liquor",
  "beer",
  "cocktails",
  "wine",
  "happy hour",
  "happy hour wednesday",
  "martini monday",
  "taco monday",
  "specials",
]);
const PICKUP_ONLY_ALLOWED_ITEMS = new Set([
  "groupersandwich",
  "freshgulfgroupersandwich",
  "grouperdinner",
  "freshgulfgrouperdinner",
  "grouper",
]);
const MAIN_ORDER = [
  "small-plates",
  "salads",
  "burgers",
  "sandwiches",
  "wraps",
  "flatbreads",
  "large-plates",
  "sides",
  "kid-s-meals",
  "desserts",
  "beverages",
];

function fnv1aHex(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

export const OVERLAY_VERSION = `ov-${fnv1aHex(JSON.stringify(defaultMenuOverrides))}`;

export function toastConfigured(env) {
  return Boolean(env.TOAST_CLIENT_ID && env.TOAST_CLIENT_SECRET && env.TOAST_RESTAURANT_GUID);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function retryDelayMs(res, attempt) {
  const ra = res && res.headers ? Number(res.headers.get("retry-after")) : NaN;
  if (Number.isFinite(ra) && ra > 0) return Math.min(8000, Math.max(500, ra * 1000));
  return Math.min(8000, 1200 * 2 ** attempt);
}

async function getToastToken(env, { forceRefresh = false } = {}) {
  const host = (env.TOAST_API_HOST || DEFAULT_TOAST_HOST).replace(/\/+$/, "");

  if (!forceRefresh && env.CONTENT) {
    try {
      const cachedRaw = await env.CONTENT.get(TOKEN_KV_KEY);
      if (cachedRaw) {
        const cached = JSON.parse(cachedRaw);
        if (cached && cached.token && Number(cached.expiresAt) > Date.now() + 60_000) {
          return { host, token: cached.token, cached: true };
        }
      }
    } catch {
      // Ignore malformed cache and authenticate fresh
    }
  }

  const body = JSON.stringify({
    clientId: env.TOAST_CLIENT_ID,
    clientSecret: env.TOAST_CLIENT_SECRET,
    userAccessType: "TOAST_MACHINE_CLIENT",
  });

  let lastStatus = 0;
  let lastDetail = "";
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const res = await fetch(`${host}/authentication/v1/authentication/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
    });
    if (res.ok) {
      const data = await res.json();
      const tokObj = data && data.token;
      const token = tokObj && tokObj.accessToken;
      if (!token) throw new Error("Toast auth response missing accessToken");
      const expiresInSec = Number(tokObj.expiresIn) || 28800;
      const usableSec = Math.max(300, Math.min(82800, expiresInSec - 300));
      if (env.CONTENT) {
        try {
          await env.CONTENT.put(
            TOKEN_KV_KEY,
            JSON.stringify({ token, expiresAt: Date.now() + usableSec * 1000 }),
            { expirationTtl: usableSec }
          );
        } catch {
          // Non-fatal: continue with token even if KV cache write fails
        }
      }
      return { host, token, cached: false };
    }
    lastStatus = res.status;
    lastDetail = (await res.text()).slice(0, 240);
    if ((res.status === 429 || res.status >= 500) && attempt < 2) {
      await sleep(retryDelayMs(res, attempt));
      continue;
    }
    break;
  }
  throw new Error(`Toast auth failed (${lastStatus}): ${lastDetail}`);
}

async function toastApiGet(path, env, { allowAuthRetry = true, optional = false } = {}) {
  let { host, token, cached } = await getToastToken(env);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const res = await fetch(`${host}${path}`, {
      headers: {
        authorization: `Bearer ${token}`,
        "Toast-Restaurant-External-ID": env.TOAST_RESTAURANT_GUID,
      },
    });
    if (res.ok) {
      return await res.json();
    }
    if (res.status === 401 && allowAuthRetry && cached) {
      ({ host, token, cached } = await getToastToken(env, { forceRefresh: true }));
      allowAuthRetry = false;
      continue;
    }
    if ((res.status === 429 || res.status >= 500) && attempt < 2) {
      await sleep(retryDelayMs(res, attempt));
      continue;
    }
    if (optional) return null;
    const detail = (await res.text()).slice(0, 240);
    throw new Error(`Toast ${path} failed (${res.status}): ${detail}`);
  }
  if (optional) return null;
  throw new Error(`Toast ${path} failed after retries.`);
}

async function fetchToastStock(env) {
  const outOfStockGuids = new Set();
  const inv = await toastApiGet("/stock/v1/inventory", env, { optional: true });
  if (Array.isArray(inv)) {
    for (const row of inv) {
      if (row && row.guid && (row.status === "OUT_OF_STOCK" || row.quantity === 0)) {
        outOfStockGuids.add(row.guid);
      }
    }
  }
  return outOfStockGuids;
}

export async function fetchToastMenus(env) {
  await getToastToken(env);
  const [raw, outOfStockGuids] = await Promise.all([
    toastApiGet("/menus/v2/menus", env),
    fetchToastStock(env),
  ]);
  return { raw, outOfStockGuids };
}

function slugify(text) {
  return String(text || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "section";
}

function normKey(text) {
  return String(text || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
}

function formatPrice(val) {
  if (val === null || val === undefined || val === "") return "MP";
  const num = Number(val);
  if (!Number.isFinite(num)) return String(val);
  if (num <= 0) return "";
  return Number.isInteger(num) ? `$${num}` : `$${num.toFixed(2)}`;
}

function cleanText(name) {
  return String(name || "")
    .trim()
    .replace(/Martinins/g, "Martinis")
    .replace(/Mantattan/g, "Manhattan")
    .replace(/Ceaser/g, "Caesar")
    .replace(/Quesedilla/g, "Quesadilla")
    .replace(/Fried Green Tomatos/g, "Fried Green Tomatoes");
}

function resolveItemOverride(it, cleanedName, menuId, itemOverrides) {
  if (!itemOverrides) return null;
  const byGuid = it.guid && itemOverrides.itemsByGuid ? itemOverrides.itemsByGuid[it.guid] : null;
  if (byGuid) return byGuid;
  const key = normKey(cleanedName);
  if (menuId === "main-menu" && itemOverrides.mainMenuByName && itemOverrides.mainMenuByName[key]) {
    return itemOverrides.mainMenuByName[key];
  }
  if (itemOverrides.globalByName && itemOverrides.globalByName[key]) {
    return itemOverrides.globalByName[key];
  }
  return null;
}

function convertGroups(
  toastMenu,
  descMap,
  outOfStockGuids = new Set(),
  groupOverrides = {},
  itemOverrides = defaultMenuOverrides,
  menuId = ""
) {
  if (!toastMenu) return [];
  const hideGuids = new Set((itemOverrides && itemOverrides.hideGuids) || []);
  const hideNames = new Set((itemOverrides && itemOverrides.hideNames) || []);
  const categoryNotes = (itemOverrides && itemOverrides.categoryNotes) || {};

  const cats = [];
  function walk(groups) {
    for (const grp of groups || []) {
      const gname = cleanText(grp.name);
      if (!gname || SKIP_GROUPS.has(gname.toLowerCase())) continue;
      const items = [];
      for (const it of grp.menuItems || []) {
        const iname = cleanText(it.name);
        if (!iname || SKIP_ITEMS.has(iname.toLowerCase())) continue;
        if (it.guid && hideGuids.has(it.guid)) continue;
        if (hideNames.has(normKey(iname))) continue;
        if (it.outOfStock || (it.guid && outOfStockGuids.has(it.guid))) continue;
        if (it.visibility === "NONE" || (Array.isArray(it.visibility) && it.visibility.length === 0)) continue;

        // Prices ALWAYS come straight from live Toast POS — never overridden by menu-overrides.json.
        const price = formatPrice(it.price);
        if (!price) continue;

        const ov = resolveItemOverride(it, iname, menuId, itemOverrides);
        if (ov && ov.hidden) continue;

        const displayName = (ov && ov.name) || iname;
        const desc =
          (ov && ov.desc) ||
          String(it.description || "").trim() ||
          descMap.get(normKey(displayName)) ||
          descMap.get(normKey(iname)) ||
          "";

        const row = { name: displayName, price };
        if (desc) row.desc = desc;
        if (ov && ov.priceNote) row.priceNote = ov.priceNote;
        if (ov && ov.image) row.image = ov.image;
        if (ov && ov.fullImage) row.fullImage = ov.fullImage;
        items.push(row);
      }
      if (items.length) {
        const id = groupOverrides.id || slugify(gname);
        const name = groupOverrides.name || gname;
        const cat = { id, name, items };
        const note =
          (grp.description && String(grp.description).trim()) ||
          groupOverrides.note ||
          categoryNotes[id] ||
          "";
        if (note) cat.note = note;
        cats.push(cat);
      }
      if (Array.isArray(grp.menuGroups) && grp.menuGroups.length) {
        walk(grp.menuGroups);
      }
    }
  }
  walk(toastMenu.menuGroups);
  return cats;
}

export function buildSiteMenusFromToast(
  raw,
  existingMenusJson,
  outOfStockGuids = new Set(),
  itemOverrides = defaultMenuOverrides
) {
  const descMap = new Map();
  for (const m of (existingMenusJson && existingMenusJson.menus) || []) {
    for (const c of m.categories || []) {
      for (const it of c.items || []) {
        if (it.name && it.desc) descMap.set(normKey(it.name), it.desc);
      }
    }
  }
  const menus = Array.isArray(raw && raw.menus) ? raw.menus : [];
  const byName = (n) => menus.find((m) => m.name === n);

  const mainCats = convertGroups(byName("Main Menu"), descMap, outOfStockGuids, {}, itemOverrides, "main-menu");
  mainCats.sort((a, b) => {
    const ia = MAIN_ORDER.indexOf(a.id);
    const ib = MAIN_ORDER.indexOf(b.id);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });

  const seasonalCats = [
    ...convertGroups(byName("Seasonal Menu 11 to 7pm"), descMap, outOfStockGuids, {}, itemOverrides, "seasonal"),
    ...convertGroups(byName("Happy Hour Wednesday"), descMap, outOfStockGuids, {}, itemOverrides, "seasonal").filter(
      (c) => c.name.toLowerCase().includes("food")
    ),
    ...convertGroups(byName("Taco Monday"), descMap, outOfStockGuids, {}, itemOverrides, "seasonal"),
    ...convertGroups(
      byName("Martini Monday"),
      descMap,
      outOfStockGuids,
      {
        id: "martini-monday",
        name: "Martini Monday ($5 Mondays)",
        note: "$5 house martinis every Monday starting at 4 PM.",
      },
      itemOverrides,
      "seasonal"
    ),
    ...convertGroups(byName("Happy Hour"), descMap, outOfStockGuids, {}, itemOverrides, "seasonal"),
  ];

  const barCats = [
    ...convertGroups(byName("Cocktails"), descMap, outOfStockGuids, {}, itemOverrides, "bar"),
    ...convertGroups(byName("Beer"), descMap, outOfStockGuids, {}, itemOverrides, "bar"),
    ...convertGroups(byName("Wine"), descMap, outOfStockGuids, {}, itemOverrides, "bar"),
    ...convertGroups(byName("Liquor"), descMap, outOfStockGuids, {}, itemOverrides, "bar"),
  ];

  return {
    syncedFromToast: (raw && raw.lastUpdated) || new Date().toISOString(),
    overlayVersion: OVERLAY_VERSION,
    menus: [
      {
        id: "main-menu",
        label: "Main Menu",
        intro: "Live prices synced from our Whistle Stop kitchen POS. Burgers, sandwiches, and wraps include your choice of one side.",
        categories: mainCats,
      },
      {
        id: "seasonal",
        label: "Seasonal & Specials",
        intro: "Seasonal favorites (11 AM–7 PM), Happy Hour deals (4–7 PM daily, 4 PM–close Tue & Wed), and Taco Monday.",
        categories: seasonalCats,
      },
      {
        id: "bar",
        label: "The Bar",
        intro: "Handcrafted Whistle Stop cocktails, 18 taps & rotating craft drafts, bottle beers, wines, $5 Martini Mondays, and full liquor bar.",
        categories: barCats,
      },
    ],
  };
}

function round2(n) {
  return Math.round(Number(n) * 100) / 100;
}

function normalizeVisibility(vis) {
  if (Array.isArray(vis)) {
    return vis
      .map((v) => String(v || "").trim().toUpperCase())
      .filter((v) => v && v !== "NONE");
  }
  if (typeof vis === "string") {
    const up = vis.trim().toUpperCase();
    return up && up !== "NONE" ? [up] : [];
  }
  return [];
}

function normModGroupBaseName(name) {
  const cleaned = String(name || "")
    .trim()
    .replace(/\s*(?:\(\s*delivery\s*\)|-\s*delivery|\bdelivery\b)\s*$/i, "")
    .trim();
  return normKey(cleaned);
}

function collectRawMenuItems(toastMenu) {
  const out = [];
  if (!toastMenu) return out;
  function walk(groups) {
    for (const grp of groups || []) {
      const gname = cleanText(grp.name);
      for (const it of grp.menuItems || []) {
        const iname = cleanText(it.name);
        if (!iname || SKIP_ITEMS.has(iname.toLowerCase())) continue;
        if (it.visibility === "NONE" || (Array.isArray(it.visibility) && it.visibility.length === 0)) continue;
        out.push({
          name: iname,
          norm: normKey(iname),
          group: gname,
          price: it.price === null || it.price === undefined || it.price === "" ? null : Number(it.price),
          guid: it.guid || null,
          visibility: normalizeVisibility(it.visibility),
          modifierGroupReferences: Array.isArray(it.modifierGroupReferences) ? it.modifierGroupReferences : [],
        });
      }
      if (Array.isArray(grp.menuGroups) && grp.menuGroups.length) {
        walk(grp.menuGroups);
      }
    }
  }
  walk(toastMenu.menuGroups);
  return out;
}

function collectMenuModifierGroupIds(toastMenu) {
  const ids = new Set();
  if (!toastMenu) return [];
  function walk(groups) {
    for (const grp of groups || []) {
      for (const id of grp.modifierGroupReferences || []) ids.add(String(id));
      for (const it of grp.menuItems || []) {
        for (const id of it.modifierGroupReferences || []) ids.add(String(id));
      }
      if (Array.isArray(grp.menuGroups) && grp.menuGroups.length) {
        walk(grp.menuGroups);
      }
    }
  }
  walk(toastMenu.menuGroups);
  return [...ids];
}

export function auditToastDeliveryReadiness(raw, { targetCommissionPct = 30 } = {}) {
  const pct = Number.isFinite(Number(targetCommissionPct)) ? Number(targetCommissionPct) : 30;
  const c = Math.max(0, Math.min(0.95, pct / 100));
  const requiredMarkupRatio = c / (1 - c);

  const menus = Array.isArray(raw && raw.menus) ? raw.menus : [];
  const mainMenu = menus.find((m) => String(m && m.name || "").trim().toLowerCase() === "main menu") || null;
  const deliveryMenu = menus.find((m) => String(m && m.name || "").trim().toLowerCase() === "delivery menu") || null;
  const deliveryMenuPresent = Boolean(deliveryMenu);

  // 1. Alcohol or promo menus still exposed to TOAST_ONLINE_ORDERING or ORDERING_PARTNERS
  const alcoholOrPromoOnline = [];
  for (const m of menus) {
    const mName = String((m && m.name) || "").trim();
    const mLower = mName.toLowerCase();
    if (!ALCOHOL_OR_PROMO_MENUS.has(mLower)) continue;
    const vis = normalizeVisibility(m.visibility);
    if (vis.includes("TOAST_ONLINE_ORDERING") || vis.includes("ORDERING_PARTNERS")) {
      alcoholOrPromoOnline.push({ menu: mName, visibility: vis });
    }
  }

  // 2. Main Menu / Seasonal Menu exposed on ORDERING_PARTNERS without delivery markups
  const unmarkedMenusOnPartners = [];
  if (mainMenu && deliveryMenuPresent) {
    const mainVis = normalizeVisibility(mainMenu.visibility);
    if (mainVis.includes("ORDERING_PARTNERS")) {
      unmarkedMenusOnPartners.push({
        menu: mainMenu.name,
        visibility: mainVis,
        reason: "main_menu_on_ordering_partners",
      });
    }
  }
  for (const m of menus) {
    const mName = String((m && m.name) || "").trim();
    if (!/^seasonal\s+menu/i.test(mName)) continue;
    const vis = normalizeVisibility(m.visibility);
    if (vis.includes("ORDERING_PARTNERS")) {
      unmarkedMenusOnPartners.push({
        menu: mName,
        visibility: vis,
        reason: "seasonal_menu_on_ordering_partners",
      });
    }
  }

  // 2b. Delivery Menu own visibility audit (must be ORDERING_PARTNERS only — never POS/KIOSK/TOAST_ONLINE_ORDERING)
  const deliveryMenuVisibilityLeaks = [];
  if (deliveryMenuPresent) {
    const delivVis = normalizeVisibility(deliveryMenu.visibility);
    if (!delivVis.includes("ORDERING_PARTNERS")) {
      deliveryMenuVisibilityLeaks.push({
        menu: deliveryMenu.name,
        visibility: delivVis,
        reason: "delivery_menu_missing_ordering_partners",
      });
    }
    const forbiddenChannels = delivVis.filter(
      (v) => v === "POS" || v === "KIOSK" || v === "TOAST_ONLINE_ORDERING"
    );
    if (forbiddenChannels.length > 0) {
      deliveryMenuVisibilityLeaks.push({
        menu: deliveryMenu.name,
        visibility: delivVis,
        forbiddenChannels,
        reason: "delivery_menu_exposed_to_non_partner_channel",
      });
    }
  }

  const mainItems = collectRawMenuItems(mainMenu);
  const deliveryItems = collectRawMenuItems(deliveryMenu);

  const mainByNorm = new Map();
  for (const it of mainItems) {
    if (!mainByNorm.has(it.norm)) mainByNorm.set(it.norm, it);
  }
  const deliveryByNorm = new Map();
  for (const it of deliveryItems) {
    if (!deliveryByNorm.has(it.norm)) deliveryByNorm.set(it.norm, it);
  }

  // 3. Delivery Menu items priced below dine-in or below commission break-even
  let cheaperThanDineInCount = 0;
  let underBreakevenCount = 0;
  let checkedCount = 0;
  const underBreakevenAll = [];

  if (deliveryMenuPresent) {
    for (const dit of deliveryItems) {
      if (!Number.isFinite(dit.price) || dit.price <= 0) continue;
      const mit = mainByNorm.get(dit.norm);
      if (!mit || !Number.isFinite(mit.price) || mit.price <= 0) continue;
      checkedCount += 1;
      const mainPrice = mit.price;
      const deliveryPrice = dit.price;
      const netAfterCommission = deliveryPrice * (1 - c);
      const cheaperThanDineIn = deliveryPrice < mainPrice - 0.005;
      const underBreakeven = netAfterCommission < mainPrice - 0.005;
      if (cheaperThanDineIn) cheaperThanDineInCount += 1;
      if (underBreakeven) {
        underBreakevenCount += 1;
        underBreakevenAll.push({
          name: dit.name,
          group: dit.group,
          mainPrice: round2(mainPrice),
          deliveryPrice: round2(deliveryPrice),
          netAfterCommission: round2(netAfterCommission),
          requiredPrice: round2(mainPrice / (1 - c)),
          lossPerOrder: round2(mainPrice - netAfterCommission),
          cheaperThanDineIn,
        });
      }
    }
  }

  underBreakevenAll.sort((a, b) => b.lossPerOrder - a.lossPerOrder || a.name.localeCompare(b.name));
  const underMarginItems = {
    checkedCount,
    cheaperThanDineInCount,
    underBreakevenCount,
    worstLossDollars: underBreakevenAll.length ? underBreakevenAll[0].lossPerOrder : 0,
    samples: underBreakevenAll.slice(0, 10),
  };

  // 4. Discontinued items still present on Delivery Menu (not on Main Menu)
  const discontinuedOnDelivery = [];
  if (deliveryMenuPresent) {
    for (const [key, dit] of deliveryByNorm.entries()) {
      if (!mainByNorm.has(key)) {
        discontinuedOnDelivery.push({
          name: dit.name,
          group: dit.group,
          price: Number.isFinite(dit.price) ? round2(dit.price) : null,
        });
      }
    }
  }

  // 5. Priced Main Menu items missing from Delivery Menu (excluding pickup-only Grouper allowlist)
  const missingFromDelivery = [];
  if (deliveryMenuPresent) {
    for (const [key, mit] of mainByNorm.entries()) {
      if (!Number.isFinite(mit.price) || mit.price <= 0) continue;
      if (PICKUP_ONLY_ALLOWED_ITEMS.has(key)) continue;
      if (!deliveryByNorm.has(key)) {
        missingFromDelivery.push({
          name: mit.name,
          group: mit.group,
          price: round2(mit.price),
        });
      }
    }
  }

  // 6. Paid modifier groups shared with Main Menu or under-marked-up on Delivery Menu
  const unmarkedPaidModifiers = [];
  const mgRefs = (raw && raw.modifierGroupReferences) || {};
  const moRefs = (raw && raw.modifierOptionReferences) || {};

  if (deliveryMenuPresent && mainMenu) {
    const resolvePaidOptions = (mg) => {
      const opts = [];
      for (const oid of (mg && mg.modifierOptionReferences) || []) {
        const opt = moRefs[String(oid)];
        if (!opt) continue;
        const p = Number(opt.price);
        if (Number.isFinite(p) && p > 0) {
          opts.push({ name: cleanText(opt.name), norm: normKey(opt.name), guid: opt.guid || null, price: p });
        }
      }
      return opts;
    };

    const resolveAllOptions = (mg) => {
      const byGuid = new Map();
      const byNorm = new Map();
      for (const oid of (mg && mg.modifierOptionReferences) || []) {
        const opt = moRefs[String(oid)];
        if (!opt) continue;
        const entry = {
          name: cleanText(opt.name),
          norm: normKey(opt.name),
          guid: opt.guid || null,
          price: Number(opt.price),
        };
        if (entry.guid) byGuid.set(entry.guid, entry);
        if (entry.norm && !byNorm.has(entry.norm)) byNorm.set(entry.norm, entry);
      }
      return { byGuid, byNorm };
    };

    const mainPaidByGuid = new Map();
    const mainPaidByRefId = new Map();
    const mainPaidByBaseName = new Map();

    for (const refId of collectMenuModifierGroupIds(mainMenu)) {
      const mg = mgRefs[refId];
      if (!mg) continue;
      const paidOptions = resolvePaidOptions(mg);
      if (!paidOptions.length) continue;
      const rec = { refId, guid: mg.guid || null, name: cleanText(mg.name), paidOptions };
      mainPaidByRefId.set(refId, rec);
      if (rec.guid) mainPaidByGuid.set(rec.guid, rec);
      const baseName = normModGroupBaseName(rec.name);
      if (baseName && !mainPaidByBaseName.has(baseName)) {
        mainPaidByBaseName.set(baseName, rec);
      }
    }

    const seenDelivKeys = new Set();
    for (const refId of collectMenuModifierGroupIds(deliveryMenu)) {
      const dmg = mgRefs[refId];
      if (!dmg) continue;
      const dedupeKey = dmg.guid ? `g:${dmg.guid}` : `r:${refId}`;
      if (seenDelivKeys.has(dedupeKey)) continue;
      seenDelivKeys.add(dedupeKey);

      let matchedMain = null;
      let sharedGuid = false;
      if (dmg.guid && mainPaidByGuid.has(dmg.guid)) {
        matchedMain = mainPaidByGuid.get(dmg.guid);
        sharedGuid = true;
      } else if (mainPaidByRefId.has(refId)) {
        matchedMain = mainPaidByRefId.get(refId);
        sharedGuid = true;
      } else {
        const baseName = normModGroupBaseName(dmg.name);
        if (baseName && mainPaidByBaseName.has(baseName)) {
          matchedMain = mainPaidByBaseName.get(baseName);
        }
      }
      if (!matchedMain) continue;

      const delivOpts = resolveAllOptions(dmg);
      const badOpts = [];
      for (const mOpt of matchedMain.paidOptions) {
        const dOpt = (mOpt.guid && delivOpts.byGuid.get(mOpt.guid)) || delivOpts.byNorm.get(mOpt.norm);
        const dPrice = dOpt && Number.isFinite(dOpt.price) ? dOpt.price : null;
        if (dPrice === null) continue;
        if (dPrice * (1 - c) < mOpt.price - 0.005) {
          badOpts.push({
            option: dOpt.name || mOpt.name,
            mainPrice: round2(mOpt.price),
            deliveryPrice: round2(dPrice),
            requiredPrice: round2(mOpt.price / (1 - c)),
          });
        }
      }

      if (badOpts.length > 0) {
        unmarkedPaidModifiers.push({
          groupName: cleanText(dmg.name),
          guid: dmg.guid || null,
          sharedGuid,
          underBreakevenOptionsCount: badOpts.length,
          sampleOptions: badOpts.slice(0, 5),
        });
      }
    }
  }

  const blockers = [];
  if (!deliveryMenuPresent) blockers.push("missing_delivery_menu");
  if (alcoholOrPromoOnline.length > 0) blockers.push("alcohol_or_promo_online");
  if (unmarkedMenusOnPartners.length > 0) blockers.push("unmarked_menus_on_partners");
  if (deliveryMenuVisibilityLeaks.length > 0) blockers.push("delivery_menu_visibility_leaks");
  if (underMarginItems.underBreakevenCount > 0) blockers.push("under_margin_items");
  if (discontinuedOnDelivery.length > 0) blockers.push("discontinued_on_delivery");
  if (missingFromDelivery.length > 0) blockers.push("missing_from_delivery");
  if (unmarkedPaidModifiers.length > 0) blockers.push("unmarked_paid_modifiers");

  return {
    auditedAt: new Date().toISOString(),
    toastLastUpdated: (raw && raw.lastUpdated) || null,
    targetCommissionPct: pct,
    requiredMarkupRatio: Number(requiredMarkupRatio.toFixed(6)),
    requiredMarkupPct: round2(requiredMarkupRatio * 100),
    deliveryMenuPresent,
    ready: deliveryMenuPresent && blockers.length === 0,
    blockerCount: blockers.length,
    blockers,
    counts: {
      alcoholOrPromoOnline: alcoholOrPromoOnline.length,
      unmarkedMenusOnPartners: unmarkedMenusOnPartners.length,
      deliveryMenuVisibilityLeaks: deliveryMenuVisibilityLeaks.length,
      cheaperThanDineIn: underMarginItems.cheaperThanDineInCount,
      underBreakeven: underMarginItems.underBreakevenCount,
      discontinuedOnDelivery: discontinuedOnDelivery.length,
      missingFromDelivery: missingFromDelivery.length,
      unmarkedPaidModifiers: unmarkedPaidModifiers.length,
    },
    leaks: {
      alcoholOrPromoOnline,
      unmarkedMenusOnPartners,
      deliveryMenuVisibilityLeaks,
      underMarginItems,
      discontinuedOnDelivery,
      missingFromDelivery,
      unmarkedPaidModifiers,
    },
  };
}

function compactDeliveryAuditForKv(audit) {
  const encoder = new TextEncoder();
  const build = (limit) => ({
    auditedAt: audit.auditedAt,
    toastLastUpdated: audit.toastLastUpdated,
    targetCommissionPct: audit.targetCommissionPct,
    requiredMarkupRatio: audit.requiredMarkupRatio,
    requiredMarkupPct: audit.requiredMarkupPct,
    deliveryMenuPresent: audit.deliveryMenuPresent,
    ready: audit.ready,
    blockerCount: audit.blockerCount,
    blockers: audit.blockers,
    counts: audit.counts,
    samples: {
      alcoholOrPromoOnline: audit.leaks.alcoholOrPromoOnline.slice(0, limit).map((x) => x.menu),
      unmarkedMenusOnPartners: audit.leaks.unmarkedMenusOnPartners.slice(0, limit).map((x) => x.menu),
      deliveryMenuVisibilityLeaks: audit.leaks.deliveryMenuVisibilityLeaks.slice(0, limit).map((x) => x.reason),
      underMarginItems: audit.leaks.underMarginItems.samples.slice(0, limit).map((x) => ({
        name: x.name,
        mainPrice: x.mainPrice,
        deliveryPrice: x.deliveryPrice,
        requiredPrice: x.requiredPrice,
        lossPerOrder: x.lossPerOrder,
      })),
      discontinuedOnDelivery: audit.leaks.discontinuedOnDelivery.slice(0, limit).map((x) => x.name),
      missingFromDelivery: audit.leaks.missingFromDelivery.slice(0, limit).map((x) => x.name),
      unmarkedPaidModifiers: audit.leaks.unmarkedPaidModifiers.slice(0, limit).map((x) => ({
        groupName: x.groupName,
        sharedGuid: x.sharedGuid,
        underBreakevenOptionsCount: x.underBreakevenOptionsCount,
      })),
    },
  });

  for (const limit of [10, 6, 3, 1]) {
    const candidate = build(limit);
    if (encoder.encode(JSON.stringify(candidate)).length < 3900) return candidate;
  }
  return build(0);
}

async function recordToastError(env, actor, err) {
  if (!env.CONTENT) return;
  try {
    await env.CONTENT.put(
      LAST_ERROR_KV_KEY,
      JSON.stringify({
        at: new Date().toISOString(),
        actor,
        message: String((err && err.message) || err || "Toast sync failed").slice(0, 400),
      })
    );
  } catch {
    // Best effort only
  }
}

export async function handleToastStatus(env) {
  const [metaRaw, errRaw, auditRaw] = env.CONTENT
    ? await Promise.all([
        env.CONTENT.get(LAST_SYNC_KV_KEY),
        env.CONTENT.get(LAST_ERROR_KV_KEY),
        env.CONTENT.get(DELIVERY_AUDIT_KV_KEY),
      ])
    : [null, null, null];
  const meta = metaRaw ? JSON.parse(metaRaw) : null;
  const lastError = errRaw ? JSON.parse(errRaw) : null;
  const deliveryReadiness = auditRaw ? JSON.parse(auditRaw) : null;
  return json({
    ok: true,
    configured: toastConfigured(env),
    hasClientId: Boolean(env.TOAST_CLIENT_ID),
    hasClientSecret: Boolean(env.TOAST_CLIENT_SECRET),
    hasRestaurantGuid: Boolean(env.TOAST_RESTAURANT_GUID),
    overlayVersion: OVERLAY_VERSION,
    lastSync: meta,
    lastError,
    deliveryReadiness,
  });
}

export async function runToastSync(env, { apply = false, actor = "cron", force = false } = {}) {
  if (!toastConfigured(env)) {
    return {
      ok: false,
      status: 400,
      error: "Toast secrets not configured (need TOAST_CLIENT_ID, TOAST_CLIENT_SECRET, TOAST_RESTAURANT_GUID).",
    };
  }

  try {
    const [existingRaw, lastSyncRaw, existingAuditRaw] = env.CONTENT
      ? await Promise.all([
          env.CONTENT.get(LIVE_MENUS_KV_KEY),
          env.CONTENT.get(LAST_SYNC_KV_KEY),
          env.CONTENT.get(DELIVERY_AUDIT_KV_KEY),
        ])
      : [null, null, null];
    const existing = existingRaw ? JSON.parse(existingRaw) : null;
    const lastSync = lastSyncRaw ? JSON.parse(lastSyncRaw) : null;

    // Warm/reuse cached Toast JWT ONCE before parallel API calls so cold cache never fires 2 logins.
    await getToastToken(env);

    // Lightweight preflight: 106-byte metadata + ~2.5 KB stock check before pulling 2.1 MB menus JSON.
    const [meta, outOfStockGuids] = await Promise.all([
      toastApiGet("/menus/v2/metadata", env, { optional: true }),
      fetchToastStock(env),
    ]);
    const stockHash = fnv1aHex([...outOfStockGuids].sort().join(","));
    const metaLastUpdated = meta && meta.lastUpdated ? String(meta.lastUpdated) : null;

    if (
      !force &&
      apply &&
      existing &&
      existingAuditRaw &&
      lastSync &&
      lastSync.applied &&
      metaLastUpdated &&
      lastSync.toastLastUpdated === metaLastUpdated &&
      lastSync.stockHash === stockHash &&
      lastSync.overlayVersion === OVERLAY_VERSION
    ) {
      if (env.CONTENT) {
        const prevErr = await env.CONTENT.get(LAST_ERROR_KV_KEY);
        if (prevErr) await env.CONTENT.delete(LAST_ERROR_KV_KEY);
      }
      return { ok: true, skipped: true, reason: "unchanged", summary: lastSync };
    }

    const raw = await toastApiGet("/menus/v2/menus", env);
    const siteMenus = buildSiteMenusFromToast(raw, existing, outOfStockGuids, defaultMenuOverrides);
    const itemCount = siteMenus.menus.reduce(
      (sum, m) => sum + m.categories.reduce((s2, c) => s2 + c.items.length, 0),
      0
    );

    if (env.CONTENT) {
      await env.CONTENT.put(STAGING_KV_KEY, JSON.stringify(siteMenus));
      const summary = {
        syncedAt: new Date().toISOString(),
        toastLastUpdated: siteMenus.syncedFromToast,
        overlayVersion: OVERLAY_VERSION,
        stockHash,
        outOfStockCount: outOfStockGuids.size,
        menuTabs: siteMenus.menus.length,
        itemCount,
        applied: Boolean(apply),
        actor,
      };
      await env.CONTENT.put(LAST_SYNC_KV_KEY, JSON.stringify(summary));
      if (apply) {
        await env.CONTENT.put(LIVE_MENUS_KV_KEY, JSON.stringify(siteMenus));
        try {
          const deliveryAudit = compactDeliveryAuditForKv(auditToastDeliveryReadiness(raw));
          await env.CONTENT.put(DELIVERY_AUDIT_KV_KEY, JSON.stringify(deliveryAudit));
        } catch {
          // Never block live menu sync if delivery readiness audit fails
        }
      }
      await env.CONTENT.delete(LAST_ERROR_KV_KEY);
      return { ok: true, summary };
    }
    return { ok: true, summary: { menuTabs: siteMenus.menus.length, itemCount, applied: false } };
  } catch (err) {
    await recordToastError(env, actor, err);
    throw err;
  }
}

export async function handleToastSync(request, env, user) {
  let body = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  try {
    const result = await runToastSync(env, {
      apply: Boolean(body && body.apply),
      force: body && body.force === false ? false : true,
      actor: (user && user.username) || "admin",
    });
    if (!result.ok) return errorJson(result.error, result.status || 400);
    return json(result);
  } catch (err) {
    return errorJson(err && err.message ? err.message : "Toast sync failed.", 502);
  }
}
