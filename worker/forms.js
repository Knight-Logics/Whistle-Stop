// Website forms (contact, private events) land in an admin inbox stored in KV.
// Spam protection: honeypot field, per-IP rate limit, and Cloudflare Turnstile when
// TURNSTILE_SECRET is configured.

import { json, errorJson } from "./http.js";

const LEAD_TTL_SECONDS = 60 * 60 * 24 * 365;
const MAX_PER_HOUR = 6;

function field(form, name, max = 2000) {
  return String(form.get(name) || "").trim().slice(0, max);
}

async function verifyTurnstile(env, token, ip) {
  const body = new FormData();
  body.append("secret", env.TURNSTILE_SECRET);
  body.append("response", token || "");
  if (ip) body.append("remoteip", ip);
  const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body });
  const data = await res.json().catch(() => ({}));
  return Boolean(data.success);
}

async function overLimit(env, ip) {
  const key = `rl:form:${ip}:${Math.floor(Date.now() / 3600000)}`;
  const count = Number((await env.CONTENT.get(key)) || 0);
  if (count >= MAX_PER_HOUR) return true;
  await env.CONTENT.put(key, String(count + 1), { expirationTtl: 3700 });
  return false;
}

function escHtml(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildLeadAlertPayload(lead) {
  const isGiftCard = lead?.kind === "gift-card";
  const prefix = isGiftCard ? "[GIFT CARD ORDER]" : "[WEBSITE MESSAGE]";
  const subject = `${prefix} ${lead?.topic || lead?.name || "New submission"} — Whistle Stop`;
  const adminUrl = "https://www.whistlestopgrill.com/admin.html?tab=messages";
  const textLines = [
    subject,
    "",
    `From: ${lead?.name || "Guest"}`,
    lead?.phone ? `Phone: ${lead.phone}` : null,
    lead?.email ? `Email: ${lead.email}` : null,
    lead?.receivedAt ? `Submitted: ${lead.receivedAt}` : null,
    "",
    lead?.message || "",
    "",
    `View & manage in Owner Admin: ${adminUrl}`,
  ].filter((v) => v !== null);

  const phoneClean = String(lead?.phone || "").replace(/[^0-9+]/g, "");
  const html = `
    <div style="font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;max-width:600px;margin:0 auto;padding:20px;background:#141414;color:#f4efe4;border-radius:12px;">
      <p style="margin:0 0 6px;font-size:12px;letter-spacing:.1em;text-transform:uppercase;color:#b8e04a;font-weight:700;">${escHtml(isGiftCard ? "Physical Gift Card Request" : "Whistle Stop Website Message")}</p>
      <h2 style="margin:0 0 14px;color:#ffffff;font-size:20px;">${escHtml(lead?.topic || lead?.name || "New website submission")}</h2>
      <p style="margin:0 0 12px;line-height:1.5;color:#f4efe4;">
        <strong>Name:</strong> ${escHtml(lead?.name || "Guest")}<br />
        ${lead?.phone ? `<strong>Phone:</strong> <a href="tel:${escHtml(phoneClean)}" style="color:#b8e04a;">${escHtml(lead.phone)}</a><br />` : ""}
        ${lead?.email ? `<strong>Email:</strong> <a href="mailto:${escHtml(lead.email)}" style="color:#b8e04a;">${escHtml(lead.email)}</a>` : ""}
      </p>
      <div style="padding:14px;background:#1f1f1f;border-left:4px solid #b8e04a;border-radius:8px;white-space:pre-wrap;line-height:1.55;color:#f4efe4;">${escHtml(lead?.message || "")}</div>
      <p style="margin:16px 0 0;">
        <a href="${adminUrl}" style="display:inline-block;padding:10px 16px;background:#b8e04a;color:#141414;font-weight:700;text-decoration:none;border-radius:999px;">Open Messages &amp; Gift Cards</a>
      </p>
    </div>`;
  return { subject, text: textLines.join("\n"), html };
}

export async function notifyNewLead(env, lead) {
  if (!env || !lead) return { sent: false };
  const payload = buildLeadAlertPayload(lead);
  const results = { resend: false, webhook: false };

  const resendKey = String(env.RESEND_API_KEY || "").trim();
  const toList = String(env.ALERT_TO_EMAIL || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (resendKey && toList.length) {
    try {
      const from = String(env.ALERT_FROM_EMAIL || "Whistle Stop Website <alerts@knightlogics.com>").trim();
      const body = {
        from,
        to: toList,
        subject: payload.subject,
        text: payload.text,
        html: payload.html,
      };
      if (lead.email) body.reply_to = lead.email;
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
      if (res.ok) results.resend = true;
      else console.error("lead alert resend failed", res.status);
    } catch (err) {
      console.error("lead alert resend error", err && err.message ? err.message : err);
    }
  }

  const webhookUrl = String(env.ALERT_WEBHOOK_URL || "").trim();
  if (webhookUrl) {
    try {
      const headers = { "Content-Type": "application/json" };
      if (env.ALERT_WEBHOOK_SECRET) headers["X-Webhook-Secret"] = String(env.ALERT_WEBHOOK_SECRET);
      const res = await fetch(webhookUrl, {
        method: "POST",
        headers,
        body: JSON.stringify({
          source: "whistle-stop-worker",
          kind: lead.kind,
          subject: payload.subject,
          lead,
        }),
      });
      if (res.ok) results.webhook = true;
      else console.error("lead alert webhook failed", res.status);
    } catch (err) {
      console.error("lead alert webhook error", err && err.message ? err.message : err);
    }
  }

  return { sent: results.resend || results.webhook, ...results };
}

async function saveLead(env, kind, lead, ctx) {
  const id = `${String(Date.now()).padStart(14, "0")}-${crypto.randomUUID().slice(0, 8)}`;
  await env.CONTENT.put(`lead:${id}`, JSON.stringify(lead), {
    expirationTtl: LEAD_TTL_SECONDS,
    metadata: { kind, name: lead.name, receivedAt: lead.receivedAt, topic: lead.topic },
  });
  const notifyTask = notifyNewLead(env, lead).catch((err) => {
    console.error("lead alert failed", err && err.message ? err.message : err);
  });
  if (ctx && typeof ctx.waitUntil === "function") {
    ctx.waitUntil(notifyTask);
  } else {
    await notifyTask;
  }
}

/** POST /api/forms/campaign-signup — JSON { signup } from campaign.html; lands in Messages. */
async function handleCampaignSignup(request, env, ctx) {
  let body;
  try {
    body = await request.json();
  } catch {
    return errorJson("Could not read the signup.");
  }
  const s = body?.signup || {};
  const text = (v, max) => String(v ?? "").trim().slice(0, max);
  if (text(s._gotcha, 200)) return json({ ok: true });
  const ip = request.headers.get("cf-connecting-ip") || "local";
  if (await overLimit(env, ip)) return errorJson("Too many signups from this connection. Please call us instead.", 429);
  if (env.TURNSTILE_SECRET) {
    const turnstileToken = text(
      body?.turnstileToken || body?.["cf-turnstile-response"] || s.turnstileToken || s["cf-turnstile-response"],
      4096
    );
    const ok = await verifyTurnstile(env, turnstileToken, ip);
    if (!ok) return errorJson("Please complete the verification and try again.", 400);
  }

  const name = text(s.name, 120);
  const email = text(s.email, 160).toLowerCase();
  if (!name || !email) return errorJson("Name and email are required.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return errorJson("That email address doesn't look right.");
  const campaign = text(body?.campaignTitle || s.campaignId, 120);
  const lines = [
    `Signed up for: ${campaign || "a campaign"}`,
    s.role ? `Role: ${text(s.role, 60)}` : "",
    s.preferredNight ? `Preferred night: ${text(s.preferredNight, 60)}` : "",
    s.experience ? `Experience: ${text(s.experience, 60)}` : "",
    s.notes ? `Notes: ${text(s.notes, 1500)}` : "",
    `Email updates: ${s.marketingConsent ? "yes" : "no"}`,
  ].filter(Boolean);
  await saveLead(env, "campaign-signup", {
    kind: "campaign-signup",
    name,
    email,
    phone: text(s.phone, 40),
    topic: campaign ? `Signup · ${campaign}` : "Campaign signup",
    campaignId: text(s.campaignId, 80),
    message: lines.join("\n"),
    receivedAt: new Date().toISOString(),
    country: request.cf?.country || "",
    page: (request.headers.get("referer") || "").slice(0, 200),
  }, ctx);
  const count = await bumpCampaignCount(env, text(s.campaignId, 80));
  return json({ ok: true, count, signup: { ...s, name, email } });
}

const countKey = (campaignId) => `count:campaign:${campaignId}`;

async function bumpCampaignCount(env, campaignId) {
  if (!campaignId) return null;
  const next = (Number(await env.CONTENT.get(countKey(campaignId))) || 0) + 1;
  await env.CONTENT.put(countKey(campaignId), String(next), { expirationTtl: LEAD_TTL_SECONDS });
  return next;
}

/** GET /api/forms/campaign-count?campaign=<id> — public aggregate for the progress bar (no names). */
export async function handleCampaignCount(url, env) {
  const id = String(url.searchParams.get("campaign") || "").trim().slice(0, 80);
  if (!/^[a-z0-9-]+$/i.test(id)) return errorJson("Unknown campaign.", 404);
  const count = Number(await env.CONTENT.get(countKey(id))) || 0;
  return json({ ok: true, campaign: id, count });
}

/** POST /api/forms/gift-card — physical gift card mail-out or host-stand pickup request. */
async function handleGiftCardOrder(request, env, ctx) {
  let form;
  try {
    form = await request.formData();
  } catch {
    return errorJson("Could not read the gift card request.");
  }
  if (field(form, "_gotcha")) return json({ ok: true });

  const ip = request.headers.get("cf-connecting-ip") || "local";
  if (await overLimit(env, ip)) return errorJson("Too many requests from this connection. Please call (727) 726-1956.", 429);
  if (env.TURNSTILE_SECRET) {
    const ok = await verifyTurnstile(env, field(form, "cf-turnstile-response", 4096), ip);
    if (!ok) return errorJson("Please complete the verification and try again.", 400);
  }

  const name = field(form, "name", 120);
  const phone = field(form, "phone", 40);
  const email = field(form, "email", 160).toLowerCase();
  const rawAmount = field(form, "amount", 20).replace(/[^0-9.]/g, "");
  const amountNum = Number(rawAmount);
  const quantityNum = Math.max(1, Math.min(20, parseInt(field(form, "quantity", 6) || "1", 10) || 1));
  const fulfillment = field(form, "fulfillment", 20) === "pickup" ? "pickup" : "mail";
  const recipientName = field(form, "recipientName", 120);
  const street = field(form, "street", 160);
  const city = field(form, "city", 80);
  const state = field(form, "state", 40);
  const zip = field(form, "zip", 20);
  const giftNote = field(form, "giftNote", 300);

  if (!name) return errorJson("Please enter your name.");
  if (phone.replace(/\D/g, "").length < 7) return errorJson("Please enter a phone number so Whistle Stop staff can confirm payment.");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return errorJson("That email address doesn't look right.");
  if (!Number.isFinite(amountNum) || amountNum < 10 || amountNum > 1000) {
    return errorJson("Please choose a gift card amount between $10 and $1,000.");
  }
  if (fulfillment === "mail" && (!recipientName || !street || !city || !state || !zip)) {
    return errorJson("Please enter the recipient name and complete mailing address for USPS mail delivery.");
  }

  // PCI safety guard: refuse submissions containing a credit card-like digit run
  const combined = [giftNote, street, recipientName, name].join(" ");
  if (/(?:\d[\s-]?){13,19}/.test(combined)) {
    return errorJson("Please do not enter a payment card number here — staff will call you to complete payment on our Toast register.");
  }

  const unitFmt = Number.isInteger(amountNum) ? `$${amountNum}` : `$${amountNum.toFixed(2)}`;
  const totalNum = amountNum * quantityNum;
  const totalFmt = Number.isInteger(totalNum) ? `$${totalNum}` : `$${totalNum.toFixed(2)}`;
  const methodLabel = fulfillment === "mail" ? "USPS Mail" : "Host Stand Pickup";
  const topic = `Physical Gift Card · ${unitFmt} × ${quantityNum} (${methodLabel})`;

  const lines = [
    `Order: ${quantityNum} × ${unitFmt} physical gift card${quantityNum > 1 ? "s" : ""} (Total: ${totalFmt})`,
    `Fulfillment: ${methodLabel}`,
    `Buyer: ${name} · Phone: ${phone}${email ? ` · Email: ${email}` : ""}`,
  ];
  if (fulfillment === "mail") {
    lines.push(`Mail to: ${recipientName}`);
    lines.push(`Address: ${street}, ${city}, ${state} ${zip}`);
  } else if (recipientName) {
    lines.push(`For / Pickup under: ${recipientName}`);
  }
  if (giftNote) lines.push(`Gift note: ${giftNote}`);
  lines.push("Next step: Call buyer to process payment on Toast POS, activate physical card, and fulfill.");

  await saveLead(env, "gift-card", {
    kind: "gift-card",
    name,
    email,
    phone,
    topic,
    amount: amountNum,
    quantity: quantityNum,
    fulfillment,
    recipientName,
    message: lines.join("\n"),
    receivedAt: new Date().toISOString(),
    country: request.cf?.country || "",
    page: (request.headers.get("referer") || "").slice(0, 200),
  }, ctx);
  return json({ ok: true, topic });
}

/** POST /api/forms/:kind (multipart or urlencoded form) */
export async function handleFormSubmit(request, env, kind, ctx) {
  if (kind === "campaign-signup") return handleCampaignSignup(request, env, ctx);
  if (kind === "gift-card") return handleGiftCardOrder(request, env, ctx);
  if (!["contact", "private-event"].includes(kind)) return errorJson("Unknown form.", 404);
  let form;
  try {
    form = await request.formData();
  } catch {
    return errorJson("Could not read the form.");
  }
  if (field(form, "_gotcha")) return json({ ok: true }); // bot filled the hidden field

  const ip = request.headers.get("cf-connecting-ip") || "local";
  if (await overLimit(env, ip)) return errorJson("Too many messages from this connection. Please call us instead.", 429);
  if (env.TURNSTILE_SECRET) {
    const ok = await verifyTurnstile(env, field(form, "cf-turnstile-response", 4096), ip);
    if (!ok) return errorJson("Please complete the verification and try again.", 400);
  }

  const lead = {
    kind,
    name: field(form, "name", 120),
    email: field(form, "email", 160),
    phone: field(form, "phone", 40),
    topic: field(form, "topic", 120),
    date: field(form, "date", 40),
    guests: field(form, "guests", 20),
    message: field(form, "message", 4000),
    receivedAt: new Date().toISOString(),
    country: request.cf?.country || "",
    page: (request.headers.get("referer") || "").slice(0, 200),
  };
  if (!lead.name || !lead.message || (!lead.email && !lead.phone)) {
    return errorJson("Please add your name, a message, and an email or phone number.");
  }
  if (lead.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.email)) return errorJson("That email address doesn't look right.");

  await saveLead(env, kind, lead, ctx);
  return json({ ok: true });
}

/** GET /api/admin/leads — newest first. */
export async function handleListLeads(env) {
  const listed = await env.CONTENT.list({ prefix: "lead:" });
  const keys = listed.keys.map((k) => k.name).sort().reverse().slice(0, 100);
  const leads = [];
  for (const key of keys) {
    const raw = await env.CONTENT.get(key);
    if (raw) leads.push({ id: key.slice(5), ...JSON.parse(raw) });
  }
  return json({ ok: true, leads });
}

/** DELETE /api/admin/leads/:id */
export async function handleDeleteLead(env, id) {
  if (!/^[0-9]{14}-[a-f0-9]{8}$/.test(String(id))) return errorJson("Unknown message.", 404);
  await env.CONTENT.delete(`lead:${id}`);
  return json({ ok: true });
}
