#!/usr/bin/env node
/**
 * Sync Whistle Stop Grill & Bar live Toast-synced menus to Google Business Profile (GBP) foodMenus.
 * Usage:
 *   node scripts/sync-gbp-menu.mjs --dry-run          # preview mapped GBP FoodMenus payload (default)
 *   node scripts/sync-gbp-menu.mjs --apply            # back up existing GBP foodMenus, PATCH live, & verify readback
 *   node scripts/sync-gbp-menu.mjs --local --dry-run  # read local site/data/menus.json instead of live KV
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadAuditEnv } from "file:///C:/KnightApps/Website%20Audit/tools/lib/load-audit-env.mjs";
import { DEFAULT_GBP_ACCOUNT_NAME, DEFAULT_GBP_LOCATION_NAME } from "../worker/gbp-reviews.js";
import { buildGbpFoodMenusPayload } from "../worker/gbp-menu.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const LOCAL_MENUS_PATH = path.join(REPO_ROOT, "site", "data", "menus.json");
const BACKUP_DIR = "C:\\KnightApps\\All Client Websites\\Whistle-Stop\\.backups\\20261212-menu-schema-order-gbp";
const OAUTH_TOKEN_URL = "https://oauth2.googleapis.com/token";
const BIZ_INFO_ROOT = "https://mybusinessbusinessinformation.googleapis.com/v1";
const GBP_V4_ROOT = "https://mybusiness.googleapis.com/v4";
const LIVE_MENUS_URL = "https://www.whistlestopgrill.com/data/menus.json";

const APPLY = process.argv.includes("--apply");
const USE_LOCAL = process.argv.includes("--local");

async function exchangeRefreshToken({ clientId, clientSecret, refreshToken }) {
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: "refresh_token",
  });
  const res = await fetch(OAUTH_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.access_token) {
    throw new Error(`GBP OAuth refresh failed (${res.status}): ${data.error || "unknown"}`);
  }
  return data.access_token;
}

async function fetchJson(url, token, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
      ...(options.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (data && data.error && data.error.message) || `HTTP ${res.status}`;
    throw new Error(`GBP API failed (${res.status}): ${String(msg).slice(0, 300)}`);
  }
  return data;
}

function summarizeGbpFoodMenus(resp) {
  const menus = Array.isArray(resp?.menus) ? resp.menus : [];
  let sections = 0;
  let items = 0;
  const breakdown = menus.map((m) => {
    const secs = Array.isArray(m?.sections) ? m.sections : [];
    const cnt = secs.reduce((a, s) => a + (Array.isArray(s?.items) ? s.items.length : 0), 0);
    sections += secs.length;
    items += cnt;
    return `${m?.labels?.[0]?.displayName || "?"} (${secs.length} sections, ${cnt} items)`;
  });
  return { menuCount: menus.length, sectionCount: sections, itemCount: items, breakdown };
}

async function main() {
  loadAuditEnv();

  const clientId = String(process.env.GBP_OAUTH_CLIENT_ID || "").trim();
  const clientSecret = String(process.env.GBP_OAUTH_CLIENT_SECRET || "").trim();
  const refreshToken = String(process.env.GBP_REFRESH_TOKEN || "").trim();
  if (!clientId || !clientSecret || !refreshToken) {
    throw new Error("Missing required GBP OAuth credentials in environment.");
  }

  const accountName = DEFAULT_GBP_ACCOUNT_NAME;
  const locationName = DEFAULT_GBP_LOCATION_NAME;

  const menusData = USE_LOCAL
    ? JSON.parse(fs.readFileSync(LOCAL_MENUS_PATH, "utf8"))
    : await fetch(LIVE_MENUS_URL).then((r) => {
        if (!r.ok) throw new Error(`Failed to fetch ${LIVE_MENUS_URL} (${r.status})`);
        return r.json();
      });

  const { payload, stats } = buildGbpFoodMenusPayload(menusData, { accountName, locationName });
  console.log(
    `[sync-gbp-menu] Built payload: ${stats.menuCount} menus, ${stats.sectionCount} sections, ` +
      `${stats.itemCount} items (${stats.pricedItemCount} priced USD, ${stats.mpItemCount} Market Price), hash=${stats.payloadHash}`
  );
  for (const m of payload.menus) {
    const cnt = m.sections.reduce((a, s) => a + s.items.length, 0);
    console.log(`  - ${m.labels[0].displayName}: ${m.sections.length} sections, ${cnt} items (${m.sourceUrl})`);
  }

  if (!APPLY) {
    console.log("[sync-gbp-menu] Sample item:", JSON.stringify(payload.menus[0].sections[0].items[0]));
    console.log("[sync-gbp-menu] Dry-run complete (pass --apply to PATCH live GBP foodMenus).");
    return;
  }

  const accessToken = await exchangeRefreshToken({ clientId, clientSecret, refreshToken });

  // Hard guard: verify location belongs to Whistle Stop before writing anything
  const locInfo = await fetchJson(`${BIZ_INFO_ROOT}/${locationName}?readMask=name,title`, accessToken);
  const locationTitle = String((locInfo && locInfo.title) || "").trim();
  if (!/whistle\s*stop/i.test(locationTitle)) {
    throw new Error(`Location safety guard failed: unexpected GBP title "${locationTitle}".`);
  }

  const foodMenusUrl = `${GBP_V4_ROOT}/${accountName}/${locationName}/foodMenus`;
  const before = await fetchJson(foodMenusUrl, accessToken);
  fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const backupPath = path.join(BACKUP_DIR, "gbp-foodmenus-before.json");
  fs.writeFileSync(backupPath, `${JSON.stringify(before, null, 2)}\n`, "utf8");
  console.log(`[sync-gbp-menu] Backed up existing GBP foodMenus to ${backupPath}`);

  await fetchJson(`${foodMenusUrl}?updateMask=menus`, accessToken, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  console.log(`[sync-gbp-menu] PATCH succeeded for ${locationTitle}`);

  const after = await fetchJson(foodMenusUrl, accessToken);
  const summary = summarizeGbpFoodMenus(after);
  console.log(
    `[sync-gbp-menu] LIVE VERIFIED GET foodMenus: ${summary.menuCount} menus, ` +
      `${summary.sectionCount} sections, ${summary.itemCount} items`
  );
  for (const line of summary.breakdown) console.log(`  * ${line}`);
}

main().catch((err) => {
  console.error(`[sync-gbp-menu] ERROR: ${err.message || err}`);
  process.exit(1);
});
