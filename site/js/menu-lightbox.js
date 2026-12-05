/* Whistle Stop Grill & Bar — Accessible click-to-zoom dish & drink photo lightbox */
(function () {
  let modal = null;
  let lastTrigger = null;

  function ensureModal() {
    if (modal) return modal;
    modal = document.createElement("div");
    modal.id = "ws-dish-lightbox";
    modal.className = "ws-lightbox";
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-modal", "true");
    modal.setAttribute("aria-labelledby", "ws-lightbox-title");
    modal.hidden = true;
    modal.innerHTML = `
      <div class="ws-lightbox-backdrop" data-lb-close></div>
      <div class="ws-lightbox-dialog">
        <button type="button" class="ws-lightbox-close" data-lb-close aria-label="Close photo">&times;</button>
        <div class="ws-lightbox-media">
          <img id="ws-lightbox-img" src="" alt="" decoding="sync" />
        </div>
        <div class="ws-lightbox-caption">
          <div class="ws-lightbox-head">
            <h3 id="ws-lightbox-title"></h3>
            <span id="ws-lightbox-price" class="ws-lightbox-price"></span>
          </div>
          <p id="ws-lightbox-desc"></p>
        </div>
      </div>`;
    document.body.appendChild(modal);

    modal.addEventListener("click", (e) => {
      if (e.target.closest("[data-lb-close]")) close();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && modal && !modal.hidden) close();
    });
    return modal;
  }

  function open(trigger) {
    const src = trigger.getAttribute("data-lightbox-src");
    if (!src) return;
    lastTrigger = trigger;
    const m = ensureModal();
    const img = m.querySelector("#ws-lightbox-img");
    const title = m.querySelector("#ws-lightbox-title");
    const price = m.querySelector("#ws-lightbox-price");
    const desc = m.querySelector("#ws-lightbox-desc");

    const dishTitle = trigger.getAttribute("data-lightbox-title") || "";
    const dishPrice = trigger.getAttribute("data-lightbox-price") || "";
    const dishDesc = trigger.getAttribute("data-lightbox-desc") || "";

    img.src = src;
    img.alt = dishTitle ? `${dishTitle} at Whistle Stop Grill & Bar` : "Whistle Stop dish photo";
    title.textContent = dishTitle;
    price.textContent = dishPrice;
    price.hidden = !dishPrice;
    desc.textContent = dishDesc;
    desc.hidden = !dishDesc;

    m.hidden = false;
    document.body.classList.add("ws-lightbox-open");
    m.querySelector(".ws-lightbox-close")?.focus();
  }

  function close() {
    if (!modal || modal.hidden) return;
    modal.hidden = true;
    document.body.classList.remove("ws-lightbox-open");
    if (lastTrigger && typeof lastTrigger.focus === "function") {
      lastTrigger.focus();
    }
    lastTrigger = null;
  }

  document.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-lightbox-src]");
    if (!btn) return;
    e.preventDefault();
    open(btn);
  });
})();
