/* Homepage gallery, signature cards, FAQ from site.json */
(function () {
  const params = new URLSearchParams(window.location.search);
  const isHomepagePreview = params.has("homepagePreview");

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  async function loadSite() {
    if (isHomepagePreview && window.WSConfig?.getForPreview) {
      return WSConfig.getForPreview("site");
    }
    return WSConfig.get("site");
  }

  async function render() {
    try {
      const site = await loadSite();
      const hp = site.homepage || {};

      async function resolveImg(src) {
        if (!src) return "";
        return window.WSConfig?.resolveMediaSrc ? await WSConfig.resolveMediaSrc(src) : src;
      }

      const gallery = document.getElementById("home-gallery");
      if (gallery && hp.gallery?.length) {
        const items = await Promise.all(
          hp.gallery.map(async (g) => ({
            ...g,
            resolvedImage: await resolveImg(g.image),
          }))
        );
        gallery.innerHTML = items
          .map(
            (g) => `
          <figure class="reveal-photo visible">
            <img src="${escapeHtml(g.resolvedImage)}" alt="${escapeHtml(g.alt || g.caption)}" loading="lazy" decoding="async" width="400" height="400" />
            <figcaption>${escapeHtml(g.caption)}</figcaption>
          </figure>`
          )
          .join("");
        gallery.classList.add("visible");
      }

      const sig = document.getElementById("signature-cards");
      if (sig && hp.signatureCards?.length) {
        const sigItems = await Promise.all(
          hp.signatureCards.map(async (c) => ({
            ...c,
            resolvedImage: await resolveImg(c.image),
          }))
        );
        sig.innerHTML = sigItems
          .map((c, i) => {
            const cls = i % 2 === 0 ? "reveal-left" : "reveal-right";
            const imgSrc = String(c.resolvedImage || "");
            const imgClass = imgSrc.includes("ws-fried-green-tomatoes")
              ? " card-img--fgt"
              : imgSrc.includes("bbq-burger")
                ? " card-img--burger"
                : imgSrc.includes("WSFood2")
                  ? " card-img--food-plate"
                  : "";
            return `
          <article class="card ${cls} visible">
            <div class="card-img${imgClass}"><img src="${escapeHtml(c.resolvedImage)}" alt="${escapeHtml(c.alt || c.title)}" loading="lazy" decoding="async" /></div>
            <div class="card-body">
              <h3>${escapeHtml(c.title)}</h3>
              <p>${escapeHtml(c.summary)}</p>
              <a href="${escapeHtml(c.ctaHref || "menu.html")}" class="btn btn-primary">${escapeHtml(c.ctaLabel || "View menu")}</a>
            </div>
          </article>`;
          })
          .join("");
      }

      const faq = document.getElementById("home-faq");
      if (faq && hp.faq?.length) {
        faq.innerHTML = hp.faq
          .map((item, i) => {
            const cls = i % 2 === 0 ? "reveal-left" : "reveal-right";
            return `
          <article class="card ${cls} visible">
            <div class="card-body">
              <h3>${escapeHtml(item.q)}</h3>
              <p>${escapeHtml(item.a)}</p>
            </div>
          </article>`;
          })
          .join("");
      }
      window.WSUI?.refreshScrollReveal?.();
    } catch (e) {
      console.warn("home-content:", e);
    }
  }

  document.addEventListener("DOMContentLoaded", render);
  document.addEventListener("ws-config-updated", (e) => {
    const section = e.detail?.section;
    if (section && section !== "site" && section !== "all") return;
    render();
  });
})();
