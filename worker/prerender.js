// Writes the menu and upcoming events into the page HTML so search engines and AI tools
// can read them without running JavaScript. The page scripts replace this markup on load.

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderPriceAction(item) {
  if (!item.price && !item.priceNote) return "";
  const price = item.price ? `<span class="price">${esc(item.price)}</span>` : "";
  const note = item.priceNote ? `<span class="price-note">${esc(item.priceNote)}</span>` : "";
  return `<div class="menu-item-actions"><div class="menu-item-price-wrap">${price}${note}</div></div>`;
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
        return cat.items
          .map(
            (item) =>
              `<article class="menu-item visible${item.image ? " menu-item--has-thumb" : ""}">${renderThumb(item)}<div class="menu-item-body"><h3>${esc(item.name)}</h3>${item.desc ? `<p>${esc(item.desc)}</p>` : ""}</div>${renderPriceAction(item)}</article>`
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
