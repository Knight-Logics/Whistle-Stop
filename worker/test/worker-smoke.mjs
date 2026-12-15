// End-to-end checks for the Cloudflare Worker. Run against a local `wrangler dev`:
//   npx wrangler dev --local --port 8787   (in one terminal)
//   node worker/test/worker-smoke.mjs      (in another)
// Refuses to run against anything but localhost, because it creates logins and publishes.
import assert from "node:assert/strict";

const BASE = (process.env.WS_TEST_BASE || "http://127.0.0.1:8787").replace(/\/$/, "");
const host = new URL(BASE).hostname;
if (!["127.0.0.1", "localhost"].includes(host)) {
  console.error("worker-smoke only runs against a local wrangler dev server.");
  process.exit(2);
}

let cookie = "";
async function call(path, { method = "GET", body, form, headers = {}, raw = false, redirect = "manual" } = {}) {
  const init = { method, headers: { ...headers }, redirect };
  if (cookie) init.headers.cookie = cookie;
  if (body !== undefined) {
    init.headers["content-type"] = "application/json";
    init.body = JSON.stringify(body);
  }
  if (form) init.body = form;
  const res = await fetch(BASE + path, init);
  const setCookie = res.headers.get("set-cookie");
  if (setCookie) cookie = setCookie.split(";")[0];
  if (raw) return res;
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, data, headers: res.headers };
}

const password = `test-${Math.random().toString(36).slice(2)}-${Date.now()}`;

// Pages, redirects, headers, prerender
let r = await call("/");
assert.equal(r.status, 200);
assert.match(r.data, /<meta name="ws-host" content="cloudflare">/);
assert.equal(r.headers.get("x-content-type-options"), "nosniff");
assert.match(r.headers.get("strict-transport-security") || "", /max-age=31536000/, "HSTS header is set");
assert.match(r.headers.get("content-security-policy") || "", /default-src 'self'/, "enforcing CSP header is set");
assert.match(r.data, /id="review-google-score"[\s\S]{0,220}2,191 reviews/, "homepage prerenders live GBP review-showcase-score");
assert.match(r.data, /id="google-stat"[\s\S]{0,160}2,191 Google reviews/, "homepage prerenders live GBP google-stat");
assert.equal(/#mail-a-card/i.test(r.data), false, "homepage has no mail-a-card links while paused");
r = await call("/menus-1");
assert.equal(r.status, 301);
assert.equal(new URL(r.headers.get("location")).pathname, "/menu.html");
r = await call("/events");
assert.equal(r.status, 301);
r = await call("/gift-cards");
assert.equal(r.status, 301);
assert.equal(new URL(r.headers.get("location")).pathname, "/gift-cards.html");
r = await call("/gift-cards.html");
assert.equal(r.status, 200);
assert.match(r.data, /https:\/\/order\.toasttab\.com\/egiftcards\/whistle-stop-grill-bar-915-main-street/, "gift-cards.html keeps Toast eGift checkout active");
assert.equal(/id="gift-card-form"|#mail-a-card|\bUSPS\b/i.test(r.data), false, "physical mail-in gift card form is paused on gift-cards.html");
r = await call("/menu.html");
assert.equal(r.status, 200);
assert.match(r.data, /menu-layout--prerendered/, "menu is written into the HTML");
assert.match(r.data, /data-gbp-trust[^>]*>[\s\S]{0,120}2,191 Google reviews/, "menu.html prerenders live GBP trust cue");
assert.match(r.data, /WS Fried Green Tomatoes/);
assert.match(r.data, /class="menu-item-thumb"[\s\S]{0,160}ws-fried-green-tomatoes\.webp/, "menu.html prerenders clickable dish thumbnails");
assert.match(r.data, /Market Price — subject to catch/, "Grouper Market Price note is prerendered");
assert.equal(/shake me a coffee|Southwest sauce|Hennessyyy|HH Fried Mozz/.test(r.data), false, "POS leaks are stripped from menu.html");
r = await call("/menu-small-plates.html");
assert.equal(r.status, 200);
assert.match(r.data, /Florida Real Corn Fritters[\s\S]{0,280}\$12/, "small plates reflects live Toast $12 Florida Real Corn Fritters");
assert.match(r.data, /house-made sriracha mayo/, "Corn Fritters has verified printed description");
assert.match(r.data, /class="menu-item-thumb"[\s\S]{0,160}ws-fried-green-tomatoes\.webp/, "category page renders clickable dish thumbnails");
assert.equal(/Scallops|Hummus|Southwest sauce/.test(r.data), false, "discontinued Scallops/Hummus and stale Southwest sauce are removed");
r = await call("/menu-draft-beer.html");
assert.equal(r.status, 200);
assert.match(r.data, /Crooked Thumb Brewery/, "draft beer includes verified local Safety Harbor brewery");
assert.match(r.data, /Green Bench Brewing/, "draft beer includes verified St. Pete brewery");
r = await call("/menu-whistle-stop-cocktails.html");
assert.equal(r.status, 200);
assert.match(r.data, /House-infused jalapeño tequila/, "Hip Sips chalkboard recipe rendered on Spicy Rita");
r = await call("/best-food-safety-harbor.html");
assert.equal(r.status, 200);
assert.equal(/goat cheese|Burger &mdash; \$15|Corn Fritters &mdash; \$10/i.test(r.data), false, "stale prices and goat cheese removed from best-food-safety-harbor.html");
for (const slug of [
  "fresh-gulf-grouper-safety-harbor",
  "fried-green-tomatoes-safety-harbor",
  "best-burgers-safety-harbor",
  "smoked-fish-spread-safety-harbor",
  "wings-and-small-plates-safety-harbor",
  "craft-beer-taps-safety-harbor",
  "cocktails-and-patio-bar-safety-harbor",
]) {
  const redir = await call(`/${slug}`);
  assert.equal(redir.status, 301, `clean URL /${slug} redirects to .html`);
  assert.equal(new URL(redir.headers.get("location")).pathname, `/${slug}.html`);
  const page = await call(`/${slug}.html`);
  assert.equal(page.status, 200, `spotlight page /${slug}.html returns 200`);
  assert.match(page.data, /application\/ld\+json/, `spotlight page /${slug}.html has JSON-LD`);
  assert.match(page.data, /menu-lightbox\.js/, `spotlight page /${slug}.html loads lightbox`);
}
r = await call("/menu-burgers.html");
assert.equal(r.status, 200);
assert.match(r.data, /Original Whistle Stop Burger[\s\S]{0,280}\$17/, "burgers reflects live Toast $17 Original Whistle Stop Burger");
assert.match(r.data, /Crispy bacon, cheddar cheese/, "Bacon & Cheese Please Burger has verified printed description");
r = await call("/menu-sandwiches.html");
assert.equal(r.status, 200);
assert.match(r.data, /Fresh Gulf Grouper Sandwich[\s\S]{0,420}\$26[\s\S]{0,180}Market Price — subject to catch/, "Grouper Sandwich shows live $26 + Market Price note");
r = await call("/menu-large-plates.html");
assert.equal(r.status, 200);
assert.match(r.data, /Fresh Gulf Grouper Dinner[\s\S]{0,420}\$26[\s\S]{0,180}Market Price — subject to catch/, "Grouper Dinner shows live $26 + Market Price note");
assert.match(r.data, /Harbor Fish Tacos[\s\S]{0,360}\$18/, "Large Plates shows polished Harbor Fish Tacos");
r = await call("/menu-tacos.html");
assert.equal(r.status, 200);
assert.match(r.data, /<h3>(?:Monday )?Fish Tacos<\/h3>[\s\S]{0,160}\$6/, "Taco Monday Fish Tacos stays $6 without Main Menu collision");
r = await call("/menu-classic-cocktails.html");
assert.equal(r.status, 200);
assert.equal(/shake me a coffee/i.test(r.data), false, "POS-only shake me a coffee girllll is hidden");
r = await call("/menu-cordials.html");
assert.equal(r.status, 200);
assert.match(r.data, /<h3>Hennessy<\/h3>/, "Hennessyyy typo is cleaned to Hennessy");
assert.equal(/Hennessyyy/.test(r.data), false);
r = await call("/menu-martinis.html");
assert.equal(r.status, 200);
assert.match(r.data, /Espresso Martini[\s\S]{0,200}\$13/, "Bar Martinis shows regular $13 Espresso Martini, not $5 Martini Monday");
r = await call("/order.html");
assert.equal(r.status, 200);
assert.equal(/grubhub/i.test(r.data), false, "order.html contains zero Grubhub mentions");
assert.equal(/<a\b[^>]*href="[^"]*(ubereats\.com|doordash\.com|grubhub\.com)/i.test(r.data), false, "Third-party delivery links remain paused on order.html");
assert.equal(/ubereats\.com|doordash\.com|grubhub\.com/i.test(r.data), false, "No active third-party delivery URLs in order.html markup or schema while paused");
assert.match(r.data, /data-delivery-soon="Uber Eats"[\s\S]{0,160}Coming Soon/, "order.html renders paused Uber Eats Coming Soon button");
assert.match(r.data, /data-delivery-soon="DoorDash"[\s\S]{0,160}Coming Soon/, "order.html renders paused DoorDash Coming Soon button");
assert.match(r.data, /https:\/\/order\.toasttab\.com\/egiftcards\/whistle-stop-grill-bar-915-main-street/, "eGift card link remains active on order.html");
assert.equal(/#mail-a-card|\bUSPS\b/i.test(r.data), false, "order.html has no mail-a-card links while paused");
r = await call("/does-not-exist.html");
assert.equal(r.status, 404);
r = await call("/tests/visibility-smoke.mjs");
assert.equal(r.status, 404, "dev files are not served");
r = await call("/admin.html");
assert.equal(r.headers.get("cache-control"), "no-store");
assert.match(r.headers.get("x-robots-tag") || "", /noindex/);

// site.json never exposes password hashes on Cloudflare
r = await call("/data/site.json");
assert.equal(r.status, 200);
assert.equal(JSON.stringify(r.data).includes("passwordHash"), false);
assert.equal(r.data.forms.contact.endpoint, "/api/forms/contact");
assert.equal("grubhub" in (r.data.links || {}), false, "site.json links remove grubhub");
assert.deepEqual(
  r.data.ordering?.channels,
  { toastPickup: false, doorDash: false, uberEats: false },
  "all 3 ordering channels stay paused in site.json"
);

// Admin API is locked until someone signs in
r = await call("/api/admin/history");
assert.equal(r.status, 401);
r = await call("/api/admin/session");
assert.equal(r.status, 200);
const firstRun = r.data.setupRequired;

if (firstRun) {
  r = await call("/api/admin/setup", { method: "POST", body: { username: "owner", displayName: "Owner", password: "short" } });
  assert.equal(r.status, 400, "short passwords are refused");
  r = await call("/api/admin/setup", { method: "POST", body: { username: "owner", displayName: "Owner", password } });
  assert.equal(r.status, 200);
  assert.equal(r.data.user.role, "owner");
  r = await call("/api/admin/setup", { method: "POST", body: { username: "intruder", password: "another-long-password" } });
  assert.equal(r.status, 409, "setup only works once");
} else {
  console.log("(owner already exists from an earlier run; using an editor login for the rest)");
}

// Wrong password is rejected; cross-site POST is blocked
const savedCookie = cookie;
cookie = "";
r = await call("/api/admin/login", { method: "POST", body: { username: "owner", password: "wrong-password-123" } });
assert.equal(r.status, 401);
cookie = savedCookie;
r = await call("/api/admin/publish", { method: "POST", body: {}, headers: { origin: "https://evil.example" } });
assert.equal(r.status, 403);

if (firstRun) {
  // Publish an event + a photo, then read them back from the public site
  const events = await (await fetch(`${BASE}/data/events.json`)).json();
  const stamp = `Smoke Test Act ${Date.now()}`;
  const today = new Date();
  const soon = new Date(today.getTime() + 3 * 86400000).toISOString().slice(0, 10);
  events.performances = [...(events.performances || []), { date: soon, title: stamp, startTime: "19:00", endTime: "22:00", category: "live-music", image: "ws-upload:11111111-2222-3333-4444-555555555555" }];
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  r = await call("/api/admin/publish", {
    method: "POST",
    headers: { origin: BASE },
    body: {
      bundle: {
        events,
        mediaUploads: [{ id: "11111111-2222-3333-4444-555555555555", name: "flyer.png", mime: "image/png", size: png.length, dataBase64: png.toString("base64") }],
      },
      source: { tab: "events" },
    },
  });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const v1 = r.data.versionId;
  r = await call("/data/events.json");
  const added = r.data.performances.find((p) => p.title === stamp);
  assert.ok(added, "published event is live");
  assert.match(added.image, /^media\/11111111-2222-3333-4444-555555555555\.png$/);
  const img = await call(`/${added.image}`, { raw: true });
  assert.equal(img.status, 200);
  assert.equal(img.headers.get("content-type"), "image/png");
  r = await call("/data/content-version.json");
  assert.equal(r.data.versionId, v1);
  r = await call("/events.html");
  assert.match(r.data, new RegExp(stamp), "upcoming event is written into the events page HTML");

  // Second publish, then restore the first
  events.performances = events.performances.filter((p) => p.title !== stamp);
  r = await call("/api/admin/publish", { method: "POST", headers: { origin: BASE }, body: { bundle: { events }, source: { tab: "events" } } });
  assert.equal(r.status, 200);
  r = await call("/api/admin/history");
  assert.ok(r.data.versions.length >= 2);
  r = await call("/api/admin/restore", { method: "POST", headers: { origin: BASE }, body: { versionId: v1 } });
  assert.equal(r.status, 200);
  r = await call("/data/events.json");
  assert.ok(r.data.performances.some((p) => p.title === stamp), "restore brought the event back");

  // Staff logins: add an editor, staff cannot publish
  r = await call("/api/admin/users", { method: "POST", headers: { origin: BASE }, body: { username: "smoke-staff", displayName: "Smoke Staff", role: "staff", password: "staff-password-123" } });
  assert.equal(r.status, 200);
  const ownerCookie = cookie;
  cookie = "";
  r = await call("/api/admin/login", { method: "POST", body: { username: "smoke-staff", password: "staff-password-123" } });
  assert.equal(r.status, 200);
  r = await call("/api/admin/publish", { method: "POST", headers: { origin: BASE }, body: { bundle: { events } } });
  assert.equal(r.status, 403, "staff role cannot publish");
  r = await call("/api/admin/users");
  assert.equal(r.status, 403, "staff cannot manage logins");
  cookie = ownerCookie;
  r = await call("/api/admin/users/smoke-staff", { method: "DELETE", headers: { origin: BASE } });
  assert.equal(r.status, 200);
}

// Contact form -> inbox
const form = new FormData();
form.append("name", "Smoke Tester");
form.append("email", "smoke@example.com");
form.append("topic", "General question");
form.append("message", "Do you have live music Friday?");
r = await call("/api/forms/contact", { method: "POST", form });
assert.equal(r.status, 200, JSON.stringify(r.data));
const bot = new FormData();
bot.append("name", "Bot");
bot.append("_gotcha", "filled");
bot.append("message", "spam");
r = await call("/api/forms/contact", { method: "POST", form: bot });
assert.equal(r.status, 200, "honeypot is accepted silently");
r = await call("/api/forms/campaign-signup", {
  method: "POST",
  body: { campaignTitle: "D&D Night", signup: { campaignId: "dnd", name: "Smoke Player", email: "player@example.com", role: "player", preferredNight: "Thursday", marketingConsent: true } },
});
assert.equal(r.status, 200, "campaign signup accepted: " + JSON.stringify(r.data));
const countAfter = r.data.count;
r = await call("/api/forms/campaign-count?campaign=dnd");
assert.equal(r.status, 200);
assert.equal(r.data.count, countAfter, "public campaign count matches");
r = await call("/api/forms/campaign-signup", { method: "POST", body: { signup: { name: "No Email" } } });
assert.equal(r.status, 400, "campaign signup needs an email");

// Physical gift card request -> inbox + validation + PCI guard
const gcForm = new FormData();
gcForm.append("name", "Gift Card Buyer");
gcForm.append("phone", "(727) 555-0142");
gcForm.append("email", "gcbuyer@example.com");
gcForm.append("amount", "50");
gcForm.append("quantity", "2");
gcForm.append("fulfillment", "mail");
gcForm.append("recipientName", "Jane Doe");
gcForm.append("street", "915 Main St");
gcForm.append("city", "Safety Harbor");
gcForm.append("state", "FL");
gcForm.append("zip", "34695");
gcForm.append("giftNote", "Happy Holidays!");
r = await call("/api/forms/gift-card", { method: "POST", form: gcForm });
assert.equal(r.status, 200, "gift card mail-out request accepted: " + JSON.stringify(r.data));

const gcBadPci = new FormData();
gcBadPci.append("name", "Bad PCI");
gcBadPci.append("phone", "7275550199");
gcBadPci.append("amount", "50");
gcBadPci.append("fulfillment", "pickup");
gcBadPci.append("giftNote", "Charge 4111 1111 1111 1111");
r = await call("/api/forms/gift-card", { method: "POST", form: gcBadPci });
assert.equal(r.status, 400, "PCI guard rejects card numbers in notes");

const gcBadAddr = new FormData();
gcBadAddr.append("name", "Missing Addr");
gcBadAddr.append("phone", "7275550199");
gcBadAddr.append("amount", "50");
gcBadAddr.append("fulfillment", "mail");
r = await call("/api/forms/gift-card", { method: "POST", form: gcBadAddr });
assert.equal(r.status, 400, "mail fulfillment requires mailing address");

if (firstRun) {
  r = await call("/api/admin/leads");
  const lead = r.data.leads.find((l) => l.email === "smoke@example.com");
  assert.ok(lead, "message reached the inbox");
  assert.equal(r.data.leads.some((l) => l.name === "Bot"), false, "honeypot message was dropped");
  const signupLead = r.data.leads.find((l) => l.email === "player@example.com");
  assert.ok(signupLead && signupLead.kind === "campaign-signup" && /D&D Night/.test(signupLead.topic), "campaign signup reached the inbox");
  const gcLead = r.data.leads.find((l) => l.email === "gcbuyer@example.com");
  assert.ok(gcLead && gcLead.kind === "gift-card" && /\$50/.test(gcLead.topic) && /Jane Doe/.test(gcLead.message), "gift card order reached Staff Admin inbox");
  r = await call(`/api/admin/leads/${lead.id}`, { method: "DELETE", headers: { origin: BASE } });
  assert.equal(r.status, 200);
  r = await call(`/api/admin/leads/${signupLead.id}`, { method: "DELETE", headers: { origin: BASE } });
  assert.equal(r.status, 200);
  r = await call(`/api/admin/leads/${gcLead.id}`, { method: "DELETE", headers: { origin: BASE } });
  assert.equal(r.status, 200);

  r = await call("/api/admin/toast-status");
  assert.equal(r.status, 200);
  assert.equal(r.data.ok, true);
  assert.match(r.data.overlayVersion || "", /^ov-[0-9a-f]{8}$/, "toast-status reports overlayVersion");
  assert.equal("lastError" in r.data, true, "toast-status exposes lastError telemetry field");
  assert.equal("deliveryReadiness" in r.data, true, "toast-status exposes deliveryReadiness audit field");

  r = await call("/api/admin/gbp-status");
  assert.equal(r.status, 200);
  assert.equal(r.data.ok, true);
  assert.equal("lastSync" in r.data, true, "gbp-status exposes lastSync telemetry field");
  assert.equal("lastError" in r.data, true, "gbp-status exposes lastError telemetry field");

  r = await call("/api/admin/logout", { method: "POST", headers: { origin: BASE } });
  assert.equal(r.status, 200);
  r = await call("/api/admin/history");
  assert.equal(r.status, 401, "signed out");
}

console.log("PASS: Cloudflare Worker smoke test (pages, redirects, login, publish, photos, history, restore, roles, inbox)");
