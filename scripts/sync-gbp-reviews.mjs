#!/usr/bin/env node
/**
 * Sync Whistle Stop Grill & Bar Google Business Profile (GBP) reviews into site/data/reviews.json.
 * Usage:
 *   node scripts/sync-gbp-reviews.mjs           # fetch live GBP reviews & write site/data/reviews.json
 *   node scripts/sync-gbp-reviews.mjs --dry-run # fetch & print summary without writing
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadAuditEnv } from "file:///C:/KnightApps/Website%20Audit/tools/lib/load-audit-env.mjs";
import {
  buildSiteReviewsFromGbp,
  DEFAULT_GBP_ACCOUNT_NAME,
  DEFAULT_GBP_LOCATION_NAME,
} from "../worker/gbp-reviews.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const REVIEWS_JSON_PATH = path.join(REPO_ROOT, "site", "data", "reviews.json");
const OAUTH_TOKEN_URL = "https://oauth2.googleapis.com/token";
const BIZ_INFO_ROOT = "https://mybusinessbusinessinformation.googleapis.com/v1";
const REVIEWS_API_ROOT = "https://mybusiness.googleapis.com/v4";

const DRY_RUN = process.argv.includes("--dry-run");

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

async function fetchJson(url, token) {
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = (data && data.error && data.error.message) || `HTTP ${res.status}`;
    throw new Error(`GBP API request failed (${res.status}): ${String(msg).slice(0, 200)}`);
  }
  return data;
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

  const accessToken = await exchangeRefreshToken({ clientId, clientSecret, refreshToken });

  // Hard guard: verify location belongs to Whistle Stop before writing anything
  const locInfo = await fetchJson(
    `${BIZ_INFO_ROOT}/${locationName}?readMask=name,title`,
    accessToken
  );
  const locationTitle = String((locInfo && locInfo.title) || "").trim();
  if (!/whistle\s*stop/i.test(locationTitle)) {
    throw new Error(`Location safety guard failed: unexpected GBP title "${locationTitle}".`);
  }

  const reviewsPayload = await fetchJson(
    `${REVIEWS_API_ROOT}/${accountName}/${locationName}/reviews?pageSize=50`,
    accessToken
  );

  let existingReviews = null;
  if (fs.existsSync(REVIEWS_JSON_PATH)) {
    existingReviews = JSON.parse(fs.readFileSync(REVIEWS_JSON_PATH, "utf8"));
  }

  const nextReviews = buildSiteReviewsFromGbp(reviewsPayload, existingReviews, {
    accountName,
    locationName,
    locationTitle,
    fetchedAt: new Date().toISOString(),
  });

  const newest = nextReviews.featured[0];
  console.log(
    `[sync-gbp-reviews] ${locationTitle}: ${nextReviews.google.rating}★ across ${nextReviews.google.count.toLocaleString()} reviews; ` +
      `${nextReviews.featured.length} featured (newest: ${newest?.author || "?"} on ${newest?.date || "?"}); ` +
      `platforms: ${nextReviews.platforms.map((p) => p.name).join(", ") || "none"}`
  );

  if (DRY_RUN) {
    console.log("[sync-gbp-reviews] --dry-run set; no files written.");
    return;
  }

  const tmpPath = `${REVIEWS_JSON_PATH}.tmp`;
  fs.writeFileSync(tmpPath, `${JSON.stringify(nextReviews, null, 2)}\n`, "utf8");
  fs.renameSync(tmpPath, REVIEWS_JSON_PATH);
  console.log(`[sync-gbp-reviews] Updated ${REVIEWS_JSON_PATH}`);
}

main().catch((err) => {
  console.error(`[sync-gbp-reviews] ERROR: ${err.message || err}`);
  process.exit(1);
});
