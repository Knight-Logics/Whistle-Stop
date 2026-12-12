// Whistle Stop Grill & Bar — Live Google Business Profile (GBP) Food Menus Sync Module
// Pushes Toast-synced menus (Main Menu, Seasonal & Specials, The Bar) to:
//   PATCH https://mybusiness.googleapis.com/v4/{account}/{location}/foodMenus?updateMask=menus
// Shares the KV-cached Google OAuth access token from worker/gbp-reviews.js.
//
// Reliability & Safety:
//   1. Computes deterministic FNV-1a hash of the GBP FoodMenus payload; skips unchanged ticks
//      (0 GBP API calls when Toast menu hasn't changed).
//   2. Fail-closed: refuses to PATCH if menus < 1 or total items < 20 (never wipes GBP menu).
//   3. Enforces Google MenuLabel length caps (displayName <= 140, description <= 1000) and
//      deduplicates item names within each section.
//   4. Formats USD prices as Protobuf Money ({ currencyCode: "USD", units: "12", nanos })
//      and omits price cleanly for Market Price ("MP") items.

import { json, errorJson } from "./http.js";
import {
  DEFAULT_GBP_ACCOUNT_NAME,
  DEFAULT_GBP_LOCATION_NAME,
  gbpReviewsConfigured,
  getGbpAccessToken,
} from "./gbp-reviews.js";

const GBP_V4_ROOT = "https://mybusiness.googleapis.com/v4";
const LIVE_MENUS_KV_KEY = "data:data/menus.json";
const MENU_LAST_SYNC_KV_KEY = "gbp:menu_last_sync";
const MENU_LAST_ERROR_KV_KEY = "gbp:menu_last_error";

function normalizeResource(val, prefix, fallback) {
  const s = String(val || "").trim();
  if (!s) return fallback;
  return s.startsWith(`${prefix}/`) ? s : `${prefix}/${s}`;
}

function fnv1aHex(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

function clampText(text, maxLen) {
  const cleaned = String(text ?? "").replace(/\s+/g, " ").trim();
  if (!cleaned) return "";
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, Math.max(1, maxLen - 1)).trimEnd()}…`;
}

export function parseUsdMoney(priceStr) {
  const raw = String(priceStr ?? "").trim();
  if (!raw || /^mp$/i.test(raw)) return null;
  const match = raw.match(/^\$?\s*(\d+)(?:\.(\d{1,2}))?$/);
  if (!match) return null;
  const whole = Number(match[1]);
  const centsStr = (match[2] || "0").padEnd(2, "0");
  const cents = Number(centsStr);
  if (!Number.isFinite(whole) || !Number.isFinite(cents)) return null;
  if (whole === 0 && cents === 0) return null;
  const money = { currencyCode: "USD", units: String(whole) };
  if (cents > 0) money.nanos = cents * 10_000_000;
  return money;
}

export function buildGbpFoodMenusPayload(
  menusData,
  {
    accountName = DEFAULT_GBP_ACCOUNT_NAME,
    locationName = DEFAULT_GBP_LOCATION_NAME,
    siteBaseUrl = "https://www.whistlestopgrill.com",
  } = {}
) {
  const rawMenus = Array.isArray(menusData?.menus) ? menusData.menus : [];
  const base = String(siteBaseUrl || "https://www.whistlestopgrill.com").replace(/\/+$/, "");

  const gbpMenus = [];
  let sectionCount = 0;
  let itemCount = 0;
  let pricedItemCount = 0;
  let mpItemCount = 0;

  for (const menu of rawMenus) {
    const menuName = clampText(menu?.label || menu?.id, 140);
    if (!menuName) continue;
    const menuDesc = clampText(menu?.intro, 1000);
    const sections = [];

    for (const cat of menu?.categories || []) {
      const catName = clampText(cat?.name || cat?.id, 140);
      if (!catName) continue;
      const catDesc = clampText(cat?.note, 1000);
      const seenNames = new Set();
      const items = [];

      for (const it of cat?.items || []) {
        const itemName = clampText(it?.name, 140);
        if (!itemName) continue;
        const dedupKey = itemName.toLowerCase();
        if (seenNames.has(dedupKey)) continue;
        seenNames.add(dedupKey);

        const isMp = /^mp$/i.test(String(it?.price || "").trim());
        const money = parseUsdMoney(it?.price);
        let desc = clampText(it?.desc, 1000);
        if (isMp && !/market\s*price/i.test(desc)) {
          desc = clampText(desc ? `${desc} (Market Price)` : "Market Price", 1000);
        }

        const label = { displayName: itemName, languageCode: "en" };
        if (desc) label.description = desc;

        const gbpItem = { labels: [label] };
        if (money) {
          gbpItem.attributes = { price: money };
          pricedItemCount += 1;
        } else if (isMp) {
          mpItemCount += 1;
        }

        items.push(gbpItem);
        itemCount += 1;
      }

      if (!items.length) continue;
      const secLabel = { displayName: catName, languageCode: "en" };
      if (catDesc) secLabel.description = catDesc;
      sections.push({ labels: [secLabel], items });
      sectionCount += 1;
    }

    if (!sections.length) continue;
    const menuLabel = { displayName: menuName, languageCode: "en" };
    if (menuDesc) menuLabel.description = menuDesc;
    gbpMenus.push({
      cuisines: ["AMERICAN"],
      sourceUrl: `${base}/menu.html#${encodeURIComponent(String(menu?.id || "main-menu"))}`,
      labels: [menuLabel],
      sections,
    });
  }

  if (gbpMenus.length < 1 || itemCount < 20) {
    throw new Error(
      `Refusing to build GBP foodMenus payload: insufficient menu data (menus=${gbpMenus.length}, items=${itemCount}).`
    );
  }

  const payload = {
    name: `${accountName}/${locationName}/foodMenus`,
    menus: gbpMenus,
  };
  const payloadHash = fnv1aHex(JSON.stringify(payload));

  return {
    payload,
    stats: {
      menuCount: gbpMenus.length,
      sectionCount,
      itemCount,
      pricedItemCount,
      mpItemCount,
      payloadHash,
    },
  };
}

async function patchGbpFoodMenus(env, accountName, locationName, payload) {
  const url = `${GBP_V4_ROOT}/${accountName}/${locationName}/foodMenus?updateMask=menus`;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const token = await getGbpAccessToken(env, { forceRefresh: attempt > 0 });
    const res = await fetch(url, {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify(payload),
    });
    if (res.status === 401 && attempt === 0) {
      continue;
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = (data && data.error && data.error.message) || `HTTP ${res.status}`;
      throw new Error(`GBP foodMenus PATCH failed (${res.status}): ${String(msg).slice(0, 300)}`);
    }
    return data;
  }
  throw new Error("GBP foodMenus PATCH failed after token retry.");
}

async function recordGbpMenuError(env, actor, err) {
  if (!env.CONTENT) return;
  try {
    await env.CONTENT.put(
      MENU_LAST_ERROR_KV_KEY,
      JSON.stringify({
        at: new Date().toISOString(),
        actor,
        message: String((err && err.message) || err || "GBP menu sync failed").slice(0, 300),
      })
    );
  } catch {
    /* best effort */
  }
}

export async function runGbpMenuSync(
  env,
  { menusData = null, apply = false, actor = "cron", force = false } = {}
) {
  if (!gbpReviewsConfigured(env)) {
    return {
      ok: false,
      status: 400,
      error: "GBP OAuth secrets not configured (need GBP_OAUTH_CLIENT_ID, GBP_OAUTH_CLIENT_SECRET, GBP_REFRESH_TOKEN).",
    };
  }

  const accountName = normalizeResource(env.GBP_ACCOUNT_NAME, "accounts", DEFAULT_GBP_ACCOUNT_NAME);
  const locationName = normalizeResource(env.GBP_LOCATION_NAME, "locations", DEFAULT_GBP_LOCATION_NAME);

  try {
    const [kvMenusRaw, lastSyncRaw] = env.CONTENT
      ? await Promise.all([
          menusData ? Promise.resolve(null) : env.CONTENT.get(LIVE_MENUS_KV_KEY),
          env.CONTENT.get(MENU_LAST_SYNC_KV_KEY),
        ])
      : [null, null];

    const resolvedMenus = menusData || (kvMenusRaw ? JSON.parse(kvMenusRaw) : null);
    if (!resolvedMenus) {
      return { ok: false, status: 400, error: "No live Toast menus found in KV to sync to GBP." };
    }
    const lastSync = lastSyncRaw ? JSON.parse(lastSyncRaw) : null;

    const { payload, stats } = buildGbpFoodMenusPayload(resolvedMenus, { accountName, locationName });

    if (!force && apply && lastSync && lastSync.payloadHash === stats.payloadHash) {
      return { ok: true, skipped: true, reason: "unchanged", summary: lastSync };
    }

    if (apply) {
      await patchGbpFoodMenus(env, accountName, locationName, payload);
    }

    const summary = {
      syncedAt: new Date().toISOString(),
      ...stats,
      applied: Boolean(apply),
      actor,
    };

    if (apply && env.CONTENT) {
      await env.CONTENT.put(MENU_LAST_SYNC_KV_KEY, JSON.stringify(summary));
      await env.CONTENT.delete(MENU_LAST_ERROR_KV_KEY);
    }

    return { ok: true, summary };
  } catch (err) {
    await recordGbpMenuError(env, actor, err);
    throw err;
  }
}

export async function handleGbpMenuStatus(env) {
  const [metaRaw, errRaw] = env.CONTENT
    ? await Promise.all([env.CONTENT.get(MENU_LAST_SYNC_KV_KEY), env.CONTENT.get(MENU_LAST_ERROR_KV_KEY)])
    : [null, null];
  return json({
    ok: true,
    configured: gbpReviewsConfigured(env),
    accountName: normalizeResource(env && env.GBP_ACCOUNT_NAME, "accounts", DEFAULT_GBP_ACCOUNT_NAME),
    locationName: normalizeResource(env && env.GBP_LOCATION_NAME, "locations", DEFAULT_GBP_LOCATION_NAME),
    lastSync: metaRaw ? JSON.parse(metaRaw) : null,
    lastError: errRaw ? JSON.parse(errRaw) : null,
  });
}

export async function handleGbpMenuSync(request, env, user) {
  let body = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  try {
    const result = await runGbpMenuSync(env, {
      apply: body && body.apply === false ? false : true,
      force: body && body.force === false ? false : true,
      actor: (user && user.username) || "admin",
    });
    if (!result.ok) return errorJson(result.error, result.status || 400);
    return json(result);
  } catch (err) {
    return errorJson(err && err.message ? err.message : "GBP menu sync failed.", 502);
  }
}
