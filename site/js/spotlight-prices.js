/* Whistle Stop Grill & Bar — Live Toast POS price refresher for Signature Spotlight pages */
(function () {
  var nodes = document.querySelectorAll("[data-ws-price-item]");
  if (!nodes.length) return;

  function norm(s) {
    return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
  }

  fetch("data/menus.json")
    .then(function (r) {
      if (!r.ok) throw new Error("menu fetch failed");
      return r.json();
    })
    .then(function (data) {
      var menus = Array.isArray(data && data.menus) ? data.menus : [];
      var byMenuAndName = new Map();
      var byName = new Map();
      menus.forEach(function (m) {
        (m.categories || []).forEach(function (c) {
          (c.items || []).forEach(function (it) {
            if (!it || !it.name || !it.price) return;
            var key = norm(it.name);
            var payload = { price: it.price, priceNote: it.priceNote || "" };
            byMenuAndName.set(m.id + ":" + key, payload);
            if (!byName.has(key)) byName.set(key, payload);
          });
        });
      });

      nodes.forEach(function (el) {
        var target = norm(el.getAttribute("data-ws-price-item"));
        var menuId = el.getAttribute("data-ws-price-menu") || "";
        var match = (menuId && byMenuAndName.get(menuId + ":" + target)) || byName.get(target);
        if (!match) return;
        var includeNote = el.getAttribute("data-ws-price-note") === "1" && match.priceNote;
        el.textContent = includeNote ? match.price + " (" + match.priceNote + ")" : match.price;
      });
    })
    .catch(function () {
      /* Static snapshot price already rendered in HTML stays intact */
    });
})();
