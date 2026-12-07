/* Physical Gift Card Mail-Out / Pickup Request Form */
(function () {
  function setStatus(el, message, type) {
    if (!el) return;
    el.hidden = !message;
    el.textContent = message || "";
    el.classList.remove("is-success", "is-error");
    if (type) el.classList.add(type === "success" ? "is-success" : "is-error");
  }

  function trackEvent(name, params) {
    if (typeof window.gtag !== "function") return;
    try {
      window.gtag("event", name, params || {});
    } catch (_) {}
  }

  function buildMailto(form, businessEmail) {
    const fd = new FormData(form);
    const fulfillment = String(fd.get("fulfillment") || "mail") === "pickup" ? "Host Stand Pickup" : "USPS Mail";
    const amount = String(fd.get("amount") || "50").trim();
    const qty = String(fd.get("quantity") || "1").trim();
    const lines = [
      `Physical Gift Card Request`,
      `Amount: $${amount} x ${qty}`,
      `Fulfillment: ${fulfillment}`,
      `Buyer: ${fd.get("name") || ""}`,
      `Phone: ${fd.get("phone") || ""}`,
      fd.get("email") ? `Email: ${fd.get("email")}` : null,
      fd.get("recipientName") ? `Recipient: ${fd.get("recipientName")}` : null,
      fulfillment === "USPS Mail"
        ? `Address: ${fd.get("street") || ""}, ${fd.get("city") || ""}, ${fd.get("state") || ""} ${fd.get("zip") || ""}`
        : null,
      fd.get("giftNote") ? `Gift Note: ${fd.get("giftNote")}` : null,
    ].filter(Boolean);
    const subject = encodeURIComponent(`Whistle Stop Physical Gift Card Request — $${amount} (${fulfillment})`);
    return `mailto:${businessEmail}?subject=${subject}&body=${encodeURIComponent(lines.join("\n"))}`;
  }

  function init() {
    const form = document.getElementById("gift-card-form");
    if (!form) return;

    const amountInput = form.querySelector('input[name="amount"]');
    const qtyInput = form.querySelector('select[name="quantity"]');
    const pills = Array.from(form.querySelectorAll("[data-gc-amount]"));
    const mailFields = form.querySelector("[data-gc-mail-fields]");
    const mailRequired = mailFields ? Array.from(mailFields.querySelectorAll("[data-mail-req]")) : [];
    const radios = Array.from(form.querySelectorAll('input[name="fulfillment"]'));
    const summaryEl = form.querySelector("[data-gc-summary]");

    function updateSummary() {
      if (!summaryEl) return;
      const amt = Number(amountInput?.value || 0);
      const qty = Math.max(1, parseInt(qtyInput?.value || "1", 10) || 1);
      const mode = form.querySelector('input[name="fulfillment"]:checked')?.value === "pickup"
        ? "Host stand pickup"
        : "Mailed via USPS";
      const total = Number.isFinite(amt) && amt > 0 ? amt * qty : 0;
      const amtText = total > 0 ? `$${Number.isInteger(total) ? total : total.toFixed(2)}` : "$—";
      summaryEl.textContent = `${qty} physical card${qty > 1 ? "s" : ""} · ${amtText} total · ${mode}`;
    }

    function syncPills(val) {
      const strVal = String(val || "").trim();
      pills.forEach((btn) => {
        const preset = btn.getAttribute("data-gc-amount");
        const active = preset === strVal;
        btn.setAttribute("aria-pressed", active ? "true" : "false");
        btn.classList.toggle("is-active", active);
      });
    }

    function syncFulfillment() {
      const isMail = form.querySelector('input[name="fulfillment"]:checked')?.value !== "pickup";
      if (mailFields) mailFields.hidden = !isMail;
      mailRequired.forEach((el) => {
        el.required = isMail;
        el.disabled = !isMail;
      });
      updateSummary();
    }

    pills.forEach((btn) => {
      btn.addEventListener("click", () => {
        const val = btn.getAttribute("data-gc-amount");
        if (val === "custom") {
          syncPills("custom");
          if (amountInput) {
            amountInput.focus();
            amountInput.select();
          }
        } else if (amountInput) {
          amountInput.value = val;
          syncPills(val);
        }
        updateSummary();
      });
    });

    if (amountInput) {
      amountInput.addEventListener("input", () => {
        const v = String(amountInput.value || "").trim();
        const hasPreset = pills.some((b) => b.getAttribute("data-gc-amount") === v);
        syncPills(hasPreset ? v : "custom");
        updateSummary();
      });
    }
    if (qtyInput) qtyInput.addEventListener("change", updateSummary);
    radios.forEach((r) => r.addEventListener("change", syncFulfillment));

    syncPills(amountInput?.value || "50");
    syncFulfillment();

    const isCloudflare = Boolean(document.querySelector('meta[name="ws-host"][content="cloudflare"]'));
    const endpoint = form.getAttribute("data-endpoint") || (isCloudflare ? "/api/forms/gift-card" : "");

    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const status = form.querySelector("[data-form-status]");
      const submitBtn = form.querySelector('[type="submit"]');

      if (form.querySelector('[name="_gotcha"]')?.value) return;
      if (!form.reportValidity()) return;

      const amt = Number(amountInput?.value || 0);
      const qty = Math.max(1, parseInt(qtyInput?.value || "1", 10) || 1);
      const mode = form.querySelector('input[name="fulfillment"]:checked')?.value || "mail";

      if (!endpoint) {
        window.location.href = buildMailto(form, "admin@whistlestopgrill.com");
        setStatus(status, "Opening your email app with your gift card request…", "success");
        trackEvent("form_submit", { event_category: "conversion", form_id: "gift-card-form", fulfillment: mode, value: amt * qty });
        trackEvent("generate_lead", { event_category: "conversion", form_id: "gift-card-form", fulfillment: mode, value: amt * qty, currency: "USD" });
        return;
      }

      submitBtn.disabled = true;
      setStatus(status, "Sending your physical gift card request…", null);

      try {
        const res = await fetch(endpoint, {
          method: "POST",
          body: new FormData(form),
          headers: { Accept: "application/json" },
        });
        const payload = await res.json().catch(() => ({}));
        if (res.ok) {
          form.reset();
          if (amountInput) amountInput.value = "50";
          syncPills("50");
          syncFulfillment();
          setStatus(
            status,
            "Request received! Whistle Stop staff will call you during open hours to process payment on our Toast register and mail your card.",
            "success"
          );
          trackEvent("form_submit", {
            event_category: "conversion",
            form_id: "gift-card-form",
            fulfillment: mode,
            value: amt * qty,
            page_path: location.pathname || "/gift-cards.html",
          });
          trackEvent("generate_lead", {
            event_category: "conversion",
            form_id: "gift-card-form",
            fulfillment: mode,
            value: amt * qty,
            currency: "USD",
            page_path: location.pathname || "/gift-cards.html",
          });
          trackEvent("gift_card_order_request", {
            event_category: "conversion",
            fulfillment: mode,
            value: amt * qty,
            currency: "USD",
            page_path: location.pathname || "/gift-cards.html",
          });
        } else {
          throw new Error(payload.error || "Could not send request. Please call (727) 726-1956.");
        }
      } catch (err) {
        setStatus(status, err.message || "Something went wrong. Please call (727) 726-1956.", "error");
      } finally {
        submitBtn.disabled = false;
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
