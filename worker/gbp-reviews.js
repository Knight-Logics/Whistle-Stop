// Whistle Stop Grill & Bar — Live Google Business Profile (GBP) Reviews Sync Module
// Authenticates via Google OAuth refresh token using Cloudflare Worker secrets:
//   GBP_OAUTH_CLIENT_ID
//   GBP_OAUTH_CLIENT_SECRET
//   GBP_REFRESH_TOKEN
//   GBP_ACCOUNT_NAME  (default: accounts/114830235101160247472)
//   GBP_LOCATION_NAME (default: locations/8946546805638446445 — Whistle Stop Grill and Bar)
//
// Reliability Architecture:
//   1. Caches Google OAuth access token in KV (gbp:auth_token, TTL 50m).
//   2. Runs at most once every 6 hours on the shared Worker cron (skips 11/12 ticks).
//   3. Single lightweight GET /v4/{account}/{location}/reviews?pageSize=50 fetches live
//      averageRating, exact totalReviewCount, and the 8 most recent 4★-5★ written reviews.
//   4. Fail-closed: never overwrites live data:data/reviews.json if count <= 0 or featured is empty.

import { json, errorJson } from "./http.js";

const OAUTH_TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVIEWS_API_ROOT = "https://mybusiness.googleapis.com/v4";
export const DEFAULT_GBP_ACCOUNT_NAME = "accounts/114830235101160247472";
export const DEFAULT_GBP_LOCATION_NAME = "locations/8946546805638446445";
export const DEFAULT_GBP_LOCATION_TITLE = "Whistle Stop Grill and Bar";

const TOKEN_KV_KEY = "gbp:auth_token";
const LAST_SYNC_KV_KEY = "gbp:last_sync";
const LAST_ERROR_KV_KEY = "gbp:last_error";
const LIVE_REVIEWS_KV_KEY = "data:data/reviews.json";

export const GBP_SYNC_INTERVAL_MS = 6 * 60 * 60 * 1000;
const STAR_MAP = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };

function normalizeResource(val, prefix, fallback) {
  const s = String(val || "").trim();
  if (!s) return fallback;
  return s.startsWith(`${prefix}/`) ? s : `${prefix}/${s}`;
}

export function gbpReviewsConfigured(env) {
  return Boolean(env && env.GBP_OAUTH_CLIENT_ID && env.GBP_OAUTH_CLIENT_SECRET && env.GBP_REFRESH_TOKEN);
}

function cleanComment(raw) {
  let text = String(raw || "").trim();
  if (!text) return "";
  if (text.includes("(Original)") && text.includes("(Translated by Google)")) {
    text = text.split("(Original)")[0].replace("(Translated by Google)", "").trim();
  }
  return text.replace(/\s+/g, " ").trim();
}

function toIsoDate(iso) {
  const s = String(iso || "").trim();
  if (!s) return "";
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

function mapStars(starValue) {
  if (typeof starValue === "number") return Math.max(1, Math.min(5, Math.round(starValue)));
  return STAR_MAP[String(starValue || "").toUpperCase().trim()] || 0;
}

export function buildSiteReviewsFromGbp(payload, existingReviews = null, meta = {}) {
  const rawRating = Number(payload && payload.averageRating);
  const totalCount = Number(payload && payload.totalReviewCount);
  const rating = Number.isFinite(rawRating) && rawRating > 0 ? Math.round(rawRating * 10) / 10 : 0;

  if (!Number.isFinite(totalCount) || totalCount <= 0 || rating <= 0) {
    throw new Error(`Invalid GBP rating/count payload (rating=${rawRating}, count=${totalCount}).`);
  }

  const featured = (Array.isArray(payload && payload.reviews) ? payload.reviews : [])
    .map((rev) => {
      const stars = mapStars(rev && rev.starRating);
      const text = cleanComment(rev && rev.comment);
      const date = toIsoDate((rev && rev.createTime) || (rev && rev.updateTime));
      const author = String((rev && rev.reviewer && rev.reviewer.displayName) || "Google Guest").trim() || "Google Guest";
      const replyText = cleanComment(rev && rev.reviewReply && rev.reviewReply.comment);
      const item = { author, rating: stars, date, text };
      if (replyText) {
        item.ownerReply = {
          date: toIsoDate(rev.reviewReply.updateTime),
          text: replyText,
        };
      }
      return item;
    })
    .filter((r) => r.rating >= 4 && r.text.length >= 20)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)))
    .slice(0, 8);

  if (!featured.length) {
    throw new Error("No qualified 4-5 star written GBP reviews found in response.");
  }

  const rawPlatforms = Array.isArray(existingReviews && existingReviews.platforms)
    ? existingReviews.platforms
    : [];
  const platforms = rawPlatforms.filter((p) => !/grubhub/i.test(String((p && p.name) || "")));

  return {
    google: {
      rating,
      count: totalCount,
      label: "Google",
      fetchedAt: meta.fetchedAt || new Date().toISOString(),
      source: {
        account: meta.accountName || DEFAULT_GBP_ACCOUNT_NAME,
        location: meta.locationName || DEFAULT_GBP_LOCATION_NAME,
        locationTitle: meta.locationTitle || DEFAULT_GBP_LOCATION_TITLE,
      },
    },
    platforms,
    featured,
  };
}

export async function getGbpAccessToken(env, { forceRefresh = false } = {}) {
  if (!forceRefresh && env.CONTENT) {
    try {
      const cachedRaw = await env.CONTENT.get(TOKEN_KV_KEY);
      if (cachedRaw) {
        const cached = JSON.parse(cachedRaw);
        if (cached && cached.token && cached.expiresAt && cached.expiresAt > Date.now() + 5 * 60 * 1000) {
          return cached.token;
        }
      }
    } catch {
      /* ignore corrupt cache */
    }
  }

  const body = new URLSearchParams({
    client_id: env.GBP_OAUTH_CLIENT_ID,
    client_secret: env.GBP_OAUTH_CLIENT_SECRET,
    refresh_token: env.GBP_REFRESH_TOKEN,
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

  const ttlSec = Math.max(600, Math.min(3300, Number(data.expires_in || 3600) - 300));
  if (env.CONTENT) {
    try {
      await env.CONTENT.put(
        TOKEN_KV_KEY,
        JSON.stringify({ token: data.access_token, expiresAt: Date.now() + ttlSec * 1000 }),
        { expirationTtl: ttlSec }
      );
    } catch {
      /* best effort cache */
    }
  }
  return data.access_token;
}

async function fetchGbpReviewsPage(env, accountName, locationName) {
  const url = `${REVIEWS_API_ROOT}/${accountName}/${locationName}/reviews?pageSize=50`;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const token = await getGbpAccessToken(env, { forceRefresh: attempt > 0 });
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    });
    if (res.status === 401 && attempt === 0) {
      if (env.CONTENT) {
        try {
          await env.CONTENT.delete(TOKEN_KV_KEY);
        } catch {}
      }
      continue;
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = (data && data.error && data.error.message) || `HTTP ${res.status}`;
      throw new Error(`GBP reviews fetch failed (${res.status}): ${String(msg).slice(0, 200)}`);
    }
    return data;
  }
  throw new Error("GBP reviews fetch failed after token retry.");
}

async function recordGbpError(env, actor, err) {
  if (!env.CONTENT) return;
  try {
    await env.CONTENT.put(
      LAST_ERROR_KV_KEY,
      JSON.stringify({
        at: new Date().toISOString(),
        actor,
        message: String((err && err.message) || err || "GBP review sync failed").slice(0, 300),
      })
    );
  } catch {
    /* best effort */
  }
}

export async function runGbpReviewSync(env, { apply = false, actor = "cron", force = false } = {}) {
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
    const [existingRaw, lastSyncRaw] = env.CONTENT
      ? await Promise.all([env.CONTENT.get(LIVE_REVIEWS_KV_KEY), env.CONTENT.get(LAST_SYNC_KV_KEY)])
      : [null, null];
    const existing = existingRaw ? JSON.parse(existingRaw) : null;
    const lastSync = lastSyncRaw ? JSON.parse(lastSyncRaw) : null;

    if (
      !force &&
      apply &&
      existing &&
      lastSync &&
      lastSync.syncedAt &&
      Date.now() - Date.parse(lastSync.syncedAt) < GBP_SYNC_INTERVAL_MS
    ) {
      return { ok: true, skipped: true, reason: "recent", summary: lastSync };
    }

    const payload = await fetchGbpReviewsPage(env, accountName, locationName);
    const siteReviews = buildSiteReviewsFromGbp(payload, existing, { accountName, locationName });

    const summary = {
      syncedAt: siteReviews.google.fetchedAt,
      rating: siteReviews.google.rating,
      count: siteReviews.google.count,
      featuredCount: siteReviews.featured.length,
      newestReviewDate: siteReviews.featured[0]?.date || null,
      applied: Boolean(apply),
      actor,
    };

    if (apply && env.CONTENT) {
      await env.CONTENT.put(LIVE_REVIEWS_KV_KEY, JSON.stringify(siteReviews, null, 2));
      await env.CONTENT.put(LAST_SYNC_KV_KEY, JSON.stringify(summary));
      await env.CONTENT.delete(LAST_ERROR_KV_KEY);
    }

    return { ok: true, summary };
  } catch (err) {
    await recordGbpError(env, actor, err);
    throw err;
  }
}

export async function handleGbpStatus(env) {
  const [metaRaw, errRaw] = env.CONTENT
    ? await Promise.all([env.CONTENT.get(LAST_SYNC_KV_KEY), env.CONTENT.get(LAST_ERROR_KV_KEY)])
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

export async function handleGbpSync(request, env, user) {
  let body = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  try {
    const result = await runGbpReviewSync(env, {
      apply: body && body.apply === false ? false : true,
      force: body && body.force === false ? false : true,
      actor: (user && user.username) || "admin",
    });
    if (!result.ok) return errorJson(result.error, result.status || 400);
    return json(result);
  } catch (err) {
    return errorJson(err && err.message ? err.message : "GBP review sync failed.", 502);
  }
}
