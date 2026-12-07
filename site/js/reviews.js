/* Fusco-style Google review carousel + map */
const AVATAR_COLORS = ["lime", "purple", "rust", "teal", "gold", "blue"];

function initials(name) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Relative dates such as "3 weeks ago" go stale on a static site, so only show real dates. */
function reviewDateLabel(r) {
  const raw = String(r.date || "").trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
    const d = new Date(`${raw.slice(0, 10)}T12:00:00`);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
    }
  }
  if (/^\d{4}-\d{2}$/.test(raw)) {
    const d = new Date(`${raw}-01T12:00:00`);
    if (!Number.isNaN(d.getTime())) {
      return d.toLocaleDateString("en-US", { month: "long", year: "numeric" });
    }
  }
  return "Google review";
}

function buildMeta(r) {
  const parts = [];
  if (r.badge) parts.push(r.badge);
  if (r.meal) parts.push(r.meal);
  if (parts.length) return parts.map(escapeHtml).join(" · ");
  return "Google review";
}

function initReviewCarousels() {
  document.querySelectorAll("[data-review-carousel]").forEach((carousel) => {
    const track = carousel.querySelector("[data-review-track]");
    const dotsContainer = carousel.querySelector("[data-review-dots]");
    const previousButton = carousel.querySelector("[data-review-prev]");
    const nextButton = carousel.querySelector("[data-review-next]");

    if (!track || !dotsContainer) return;

    const cards = Array.from(track.querySelectorAll(".review-card"));
    if (!cards.length) return;

    let currentIndex = 0;

    const singleCardQuery = window.matchMedia("(max-width: 759px)");
    const twoCardQuery = window.matchMedia("(max-width: 999px)");

    function visibleCount() {
      if (singleCardQuery.matches) return 1;
      if (twoCardQuery.matches) return 2;
      return 3;
    }

    function buildDots() {
      dotsContainer.innerHTML = "";
      const pages = Math.max(1, Math.ceil(cards.length / visibleCount()));
      for (let i = 0; i < pages; i++) {
        const dot = document.createElement("button");
        dot.type = "button";
        dot.className = "review-carousel-dot";
        dot.setAttribute("aria-label", `Go to review set ${i + 1}`);
        dot.addEventListener("click", () => {
          currentIndex = i * visibleCount();
          updateCarousel();
        });
        dotsContainer.appendChild(dot);
      }
    }

    function updateCarousel() {
      const visible = visibleCount();
      const maxIndex = Math.max(0, cards.length - visible);
      currentIndex = Math.max(0, Math.min(currentIndex, maxIndex));
      track.style.setProperty("--slides-visible", String(visible));
      track.style.transform = `translateX(calc(-100% * ${currentIndex} / ${visible}))`;

      const activeDot = Math.floor(currentIndex / visible);
      dotsContainer.querySelectorAll(".review-carousel-dot").forEach((dot, i) => {
        dot.classList.toggle("active", i === activeDot);
      });

      if (previousButton) previousButton.disabled = currentIndex === 0;
      if (nextButton) nextButton.disabled = currentIndex >= maxIndex;
    }

    if (previousButton) {
      previousButton.onclick = () => {
        currentIndex -= visibleCount();
        updateCarousel();
      };
    }

    if (nextButton) {
      nextButton.onclick = () => {
        currentIndex += visibleCount();
        updateCarousel();
      };
    }

    buildDots();
    updateCarousel();

    if (carousel._wsResizeHandler) {
      window.removeEventListener("resize", carousel._wsResizeHandler);
    }
    let resizeTimer;
    carousel._wsResizeHandler = () => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        buildDots();
        updateCarousel();
      }, 120);
    };
    window.addEventListener("resize", carousel._wsResizeHandler);
  });
}

(async function () {
  const carouselRoot = document.querySelector("[data-review-carousel]");
  const trackEl = carouselRoot?.querySelector("[data-review-track]");

  if (!trackEl) return;

  let latestData = null;

  function applyReviewScores(data) {
    const g = data && data.google;
    if (!g) return;
    const scoreEl = document.getElementById("review-google-score");
    const googleStatEl = document.getElementById("google-stat");
    const filled = Math.max(0, Math.min(5, Math.round(Number(g.rating) || 0)));
    const stars = "★".repeat(filled) + "☆".repeat(5 - filled);
    const countNum = Number(g.count) || 0;

    if (scoreEl) {
      scoreEl.innerHTML = `<span class="review-stars" aria-label="${escapeHtml(g.rating)} out of 5 stars">${stars}</span><span>${escapeHtml(g.rating)} · ${countNum.toLocaleString()} reviews</span>`;
    }

    if (googleStatEl) {
      googleStatEl.innerHTML = `<strong>${escapeHtml(g.rating)}</strong><span>${countNum.toLocaleString()} Google reviews</span>`;
    }
  }

  async function renderReviews() {
    let data;
    try {
      data = await WSConfig.get("reviews");
    } catch {
      return;
    }

    latestData = data;
    applyReviewScores(data);

    trackEl.innerHTML = (data.featured || [])
      .map((r, i) => {
        const color = AVATAR_COLORS[i % AVATAR_COLORS.length];
        const rating = Math.max(0, Math.min(5, Math.round(Number(r.rating) || 0)));
        const stars = "★".repeat(rating) + "☆".repeat(5 - rating);
        const text = String(r.text || "");
        const quote = text.length > 160 ? `${text.slice(0, 157).trim()}...` : text;
        return `
        <article class="review-card">
          <div class="review-card-top">
            <div class="review-avatar review-avatar--${color}">${escapeHtml(initials(String(r.author || "")))}</div>
            <div class="review-card-person">
              <h3>${escapeHtml(r.author)}</h3>
              <p class="review-card-meta">${buildMeta(r)}</p>
            </div>
          </div>
          <span class="review-card-stars" aria-label="${rating} out of 5 stars">${stars}</span>
          <p class="review-card-quote">"${escapeHtml(quote)}"</p>
          <p class="review-card-date">${escapeHtml(reviewDateLabel(r))}</p>
        </article>`;
      })
      .join("");

    initReviewCarousels();

    trackEl.querySelectorAll(".review-card").forEach((el, i) => {
      setTimeout(() => el.classList.add("visible"), i * 60);
    });
  }

  await renderReviews();

  document.addEventListener("ws-site-applied", () => {
    if (latestData) applyReviewScores(latestData);
    else renderReviews();
  });

  document.addEventListener("ws-config-updated", (e) => {
    const section = e.detail?.section;
    if (section && section !== "reviews" && section !== "all") return;
    renderReviews();
  });
})();
