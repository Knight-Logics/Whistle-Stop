// Writes the menu and upcoming events into the page HTML so search engines and AI tools
// can read them without running JavaScript. The page scripts replace this markup on load.

export const NON_ORDERABLE_CAT_IDS = new Set([
  "martini-monday",
  "drinks",
  "happy-hour-draft-beer",
  "happy-hour-wells",
  "happy-hour-wine",
  "happy-hour-cocktails",
]);

export function isCategoryOrderable(menu, cat) {
  return (
    menu?.id !== "bar" &&
    menu?.orderable !== false &&
    cat?.orderable !== false &&
    !NON_ORDERABLE_CAT_IDS.has(cat?.id)
  );
}

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderPriceAction(item, { orderable = false } = {}) {
  const canOrder = orderable && item.orderable !== false;
  if (!item.price && !item.priceNote && !canOrder) return "";
  const price = item.price ? `<span class="price">${esc(item.price)}</span>` : "";
  const note = item.priceNote ? `<span class="price-note">${esc(item.priceNote)}</span>` : "";
  const priceWrap = price || note ? `<div class="menu-item-price-wrap">${price}${note}</div>` : "";
  const orderBtn = canOrder
    ? `<button type="button" class="btn btn-outline menu-item-order-btn" data-pickup-add data-item-name="${esc(item.name)}" data-item-price="${esc(item.price || "")}">Add to order</button>`
    : "";
  return `<div class="menu-item-actions">${priceWrap}${orderBtn}</div>`;
}

function renderThumb(item) {
  if (!item.image) return "";
  const full = item.fullImage || item.image;
  return `<button type="button" class="menu-item-thumb" data-lightbox-src="${esc(full)}" data-lightbox-title="${esc(item.name)}" data-lightbox-price="${esc(item.price || "")}" data-lightbox-desc="${esc(item.desc || "")}" aria-label="View photo of ${esc(item.name)}"><img src="${esc(item.image)}" alt="${esc(item.name)}" width="240" height="240" loading="lazy" decoding="async" /></button>`;
}

export function menuHtml(data) {
  const menus = Array.isArray(data?.menus) ? data.menus : [];
  if (!menus.length) return "";
  const panels = menus
    .map((menu, mi) => {
      const cats = (menu.categories || [])
        .map(
          (cat) => `
        <section class="menu-category-block" id="${esc(menu.id)}-${esc(cat.id)}">
          <h2 class="menu-category-title">${esc(cat.name)}</h2>
          ${cat.note ? `<p class="menu-cat-note">${esc(cat.note)}</p>` : ""}
          <div class="menu-items">${(cat.items || [])
            .map(
              (item) => `
            <article class="menu-item visible${item.image ? " menu-item--has-thumb" : ""}">
              ${renderThumb(item)}
              <div class="menu-item-body"><h3>${esc(item.name)}</h3>${item.desc ? `<p>${esc(item.desc)}</p>` : ""}</div>
              ${renderPriceAction(item)}
            </article>`
            )
            .join("")}</div>
        </section>`
        )
        .join("");
      return `
      <div class="menu-panel${mi === 0 ? " is-active" : ""}" data-menu="${esc(menu.id)}">
        <div class="menu-panel-grid"><div class="menu-panel-content">
          <h2 class="menu-category-title">${esc(menu.label)}</h2>
          ${menu.intro ? `<p class="menu-panel-intro">${esc(menu.intro)}</p>` : ""}
          ${cats}
        </div></div>
      </div>`;
    })
    .join("");
  return `<div class="container menu-layout menu-layout--prerendered"><div class="menu-panels">${panels}</div></div>`;
}

export function categoryItemsHtml(data, catId) {
  const menus = Array.isArray(data?.menus) ? data.menus : [];
  for (const menu of menus) {
    for (const cat of menu.categories || []) {
      if (cat.id === catId && Array.isArray(cat.items) && cat.items.length) {
        const orderable = isCategoryOrderable(menu, cat);
        return cat.items
          .map(
            (item) =>
              `<article class="menu-item visible${item.image ? " menu-item--has-thumb" : ""}">${renderThumb(item)}<div class="menu-item-body"><h3>${esc(item.name)}</h3>${item.desc ? `<p>${esc(item.desc)}</p>` : ""}</div>${renderPriceAction(item, { orderable })}</article>`
          )
          .join("");
      }
    }
  }
  return "";
}

function formatTime(t) {
  const [h, m] = String(t || "").split(":").map(Number);
  if (Number.isNaN(h)) return "";
  const suffix = h >= 12 ? "PM" : "AM";
  const hour = ((h + 11) % 12) + 1;
  return `${hour}${m ? `:${String(m).padStart(2, "0")}` : ""} ${suffix}`;
}

export function upcomingEventsHtml(data, now = new Date()) {
  const today = new Date(now.toLocaleString("en-US", { timeZone: "America/New_York" }));
  today.setHours(0, 0, 0, 0);
  const horizon = new Date(today.getTime() + 60 * 86400000);
  const shows = (Array.isArray(data?.performances) ? data.performances : [])
    .map((p) => ({ ...p, when: new Date(`${p.date}T12:00:00`) }))
    .filter((p) => p.when >= today && p.when <= horizon)
    .sort((a, b) => a.when - b.when)
    .slice(0, 12);
  if (!shows.length) return "";
  const items = shows
    .map((p) => {
      const day = p.when.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
      const time = p.startTime ? ` · ${formatTime(p.startTime)}${p.endTime ? `–${formatTime(p.endTime)}` : ""}` : "";
      return `<li><strong>${esc(p.title)}</strong> <span>${esc(day)}${esc(time)}</span></li>`;
    })
    .join("");
  return `<ul class="events-prerendered">${items}</ul>`;
}

export function reviewScoreHtml(data) {
  const g = data && data.google;
  const rating = Number(g && g.rating);
  const count = Number(g && g.count);
  if (!Number.isFinite(rating) || rating <= 0 || !Number.isFinite(count) || count <= 0) return "";
  const filled = Math.max(0, Math.min(5, Math.round(rating)));
  const stars = "★".repeat(filled) + "☆".repeat(5 - filled);
  return `<span class="review-stars" aria-label="${esc(rating)} out of 5 stars">${stars}</span><span>${esc(rating)} &middot; ${esc(count.toLocaleString("en-US"))} reviews</span>`;
}

export function googleStatHtml(data) {
  const g = data && data.google;
  const rating = Number(g && g.rating);
  const count = Number(g && g.count);
  if (!Number.isFinite(rating) || rating <= 0 || !Number.isFinite(count) || count <= 0) return "";
  return `<strong>${esc(rating)}</strong><span>${esc(count.toLocaleString("en-US"))} Google reviews</span>`;
}

export function trustCueText(data) {
  const g = data && data.google;
  const rating = Number(g && g.rating);
  const count = Number(g && g.count);
  if (!Number.isFinite(rating) || rating <= 0 || !Number.isFinite(count) || count <= 0) return "";
  return `★ ${rating} · ${count.toLocaleString("en-US")} Google reviews · Safety Harbor landmark since 1995`;
}

export function parseSchemaPrice(price) {
  const raw = String(price ?? "").trim();
  if (!raw || /^mp$/i.test(raw)) return null;
  const match = raw.match(/^\$?\s*(\d+(?:\.\d{1,2})?)$/);
  if (!match) return null;
  const num = Number(match[1]);
  if (!Number.isFinite(num) || num <= 0) return null;
  return match[1];
}

function buildMenuItemSchema(item, baseUrl) {
  const name = String(item?.name || "").trim();
  if (!name) return null;
  const node = { "@type": "MenuItem", name };
  const desc = String(item?.desc || "").trim();
  if (desc) node.description = desc;
  const img = String(item?.fullImage || item?.image || "").trim();
  if (img) {
    node.image = /^https?:\/\//i.test(img) ? img : `${baseUrl}/${img.replace(/^\/+/, "")}`;
  }
  const amount = parseSchemaPrice(item?.price);
  if (amount) {
    node.offers = { "@type": "Offer", price: amount, priceCurrency: "USD" };
  }
  return node;
}

export function buildMenuSchemaNode(
  menusData,
  { baseUrl = "https://www.whistlestopgrill.com", pageType = "menu", categoryId = null } = {}
) {
  const menus = Array.isArray(menusData?.menus) ? menusData.menus : [];
  if (!menus.length) return null;

  if (pageType === "category" && categoryId) {
    for (const menu of menus) {
      for (const cat of menu.categories || []) {
        if (cat.id !== categoryId) continue;
        const items = (cat.items || []).map((it) => buildMenuItemSchema(it, baseUrl)).filter(Boolean);
        if (!items.length) return null;
        const url = `${baseUrl}/menu-${categoryId}.html`;
        return {
          "@type": "Menu",
          "@id": `${url}#menu`,
          name: `${menu.label} — ${cat.name}`,
          url,
          provider: { "@id": `${baseUrl}/#restaurant` },
          hasMenuSection: {
            "@type": "MenuSection",
            name: cat.name,
            hasMenuItem: items,
          },
        };
      }
    }
    return null;
  }

  const sections = [];
  for (const menu of menus) {
    for (const cat of menu.categories || []) {
      const items = (cat.items || []).map((it) => buildMenuItemSchema(it, baseUrl)).filter(Boolean);
      if (!items.length) continue;
      sections.push({
        "@type": "MenuSection",
        name: cat.name,
        url: `${baseUrl}/menu-${cat.id}.html`,
        hasMenuItem: items,
      });
    }
  }
  if (!sections.length) return null;

  return {
    "@type": "Menu",
    "@id": `${baseUrl}/menu.html#menu`,
    name: "Whistle Stop Grill & Bar Menu",
    url: `${baseUrl}/menu.html`,
    provider: { "@id": `${baseUrl}/#restaurant` },
    hasMenuSection: sections,
  };
}

export function buildAggregateRatingNode(reviewsData) {
  const g = reviewsData && reviewsData.google;
  const rating = Number(g && g.rating);
  const count = Number(g && g.count);
  if (!Number.isFinite(rating) || rating <= 0 || !Number.isFinite(count) || count <= 0) return null;
  return {
    "@type": "AggregateRating",
    ratingValue: String(rating),
    reviewCount: String(Math.round(count)),
    bestRating: "5",
    worstRating: "1",
  };
}

export function patchPageJsonLd(
  rawJson,
  { menusData = null, reviewsData = null, pageType = "menu", categoryId = null, baseUrl = "https://www.whistlestopgrill.com" } = {}
) {
  let parsed;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return rawJson;
  }
  if (!parsed || !Array.isArray(parsed["@graph"])) return rawJson;

  const graph = parsed["@graph"];
  const menuNode = buildMenuSchemaNode(menusData, { baseUrl, pageType, categoryId });

  // Omit self-serving aggregateRating on Restaurant/LocalBusiness per Google Search Central guidelines;
  // live 4.4 / 2,191+ GBP reviews remain displayed visibly via #review-google-score, #google-stat, and [data-gbp-trust].
  for (const node of graph) {
    const t = node && node["@type"];
    const isRest = t === "Restaurant" || (Array.isArray(t) && t.includes("Restaurant"));
    if (isRest && "aggregateRating" in node) {
      delete node.aggregateRating;
    }
  }

  if (menuNode) {
    const idx = graph.findIndex((n) => n && n["@type"] === "Menu");
    if (idx !== -1) {
      graph[idx] = menuNode;
    } else if (pageType === "home" || pageType === "menu") {
      graph.push(menuNode);
    }
  }

  return JSON.stringify(parsed).replace(/<\//g, "<\\/");
}
