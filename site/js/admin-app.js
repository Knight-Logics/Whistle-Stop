/* Whistle Stop — streamlined Events & Pictures admin */
(function () {
  if (/\/admin$/i.test(window.location.pathname) && !/\.html$/i.test(window.location.pathname)) {
    const next = `${window.location.pathname}.html${window.location.search}${window.location.hash}`;
    window.history.replaceState(null, "", next);
  }

  if (window.parent !== window) {
    document.body.className = "admin-body";
    document.body.innerHTML = `
      <div class="admin-login">
        <div class="admin-login-card">
          <h1>Events &amp; Pictures Admin</h1>
          <p>The admin portal cannot run inside a page preview. Open it in the main browser window instead.</p>
          <button type="button" class="btn btn-primary" id="admin-open-top">Open admin portal</button>
        </div>
      </div>`;
    document.getElementById("admin-open-top")?.addEventListener("click", () => {
      window.top.location.href = new URL("admin.html", window.location.href).href;
    });
    return;
  }

  const GUI = () => window.WSAdminGUI;
  const PUBLISH_SECTIONS = ["events", "promos", "site"];

  const state = {
    tab: "events",
    site: null,
    events: null,
    promos: null,
    images: null,
  };

  const CLOUD = Boolean(window.WSConfig?.isCloud?.());
  const CLOUD_TABS = new Set(["messages", "publish-history", "staff-logins"]);

  function getNavSections(role) {
    const sections = [
      {
        title: "Website Updates",
        tabs: [
          { id: "events", label: "Events & Calendar", hint: "Shows, weekly nights & dates" },
          { id: "pictures", label: "Pictures & Galleries", hint: "Homepage & events photos" },
        ],
      },
    ];
    if (CLOUD) {
      const adminTabs = [];
      if (role === "owner") {
        adminTabs.push({
          id: "messages",
          label: "Messages & Gift Cards",
          hint: "Physical card orders & guest notes",
        });
      }
      adminTabs.push(
        { id: "publish-history", label: "Publish History", hint: "See past updates & undo" },
        { id: "staff-logins", label: "Account & Logins", hint: "Password & editor logins" }
      );
      sections.push({ title: "Site Admin", tabs: adminTabs });
    }
    return sections;
  }

  let visibleTabs = getNavSections("staff").flatMap((s) => s.tabs);
  const DRAFT_MANAGER_TABS = new Set(["events", "pictures"]);
  const PREVIEW_SECTIONS = { events: "events", pictures: "site" };

  function escHtml(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function $(sel, root = document) {
    return root.querySelector(sel);
  }

  function wireUnsavedBanner(panel) {
    const note = panel.querySelector(".admin-note");
    if (!note) return;

    let banner = panel.querySelector("#admin-unsaved-banner");
    if (!banner) {
      banner = document.createElement("div");
      banner.id = "admin-unsaved-banner";
      banner.className = "admin-unsaved-banner";
      banner.hidden = true;
      banner.setAttribute("role", "status");
      banner.innerHTML =
        "<strong>Changes ready to publish.</strong> Click <em>Push to Live</em> in the top right when you want visitors to see them.";
      note.insertAdjacentElement("afterend", banner);
    } else {
      banner.hidden = true;
    }

    const markUnsaved = () => {
      banner.hidden = false;
    };

    panel._markUnsaved = markUnsaved;
    panel._clearUnsaved = () => {
      banner.hidden = true;
    };

    if (panel.dataset.unsavedBound) return;
    panel.dataset.unsavedBound = "1";

    panel.addEventListener("input", (e) => {
      if (e.target.matches("[data-field]")) markUnsaved();
    });
    panel.addEventListener("change", (e) => {
      if (e.target.matches("[data-field], select")) markUnsaved();
    });
    panel.addEventListener("click", (e) => {
      if (
        e.target.closest(
          "[data-remove-perf], [data-pic-remove], [data-pic-move], #add-perf, #events-add-weekly, #pic-add-home, #pic-add-events"
        ) ||
        e.target.closest(".admin-img-option") ||
        e.target.closest(".admin-photo-upload-label")
      ) {
        markUnsaved();
      }
    });
  }

  window.WSAdminToast = (msg) => toast(msg);

  function toast(msg) {
    let el = $("#admin-toast");
    if (!el) {
      el = document.createElement("div");
      el.id = "admin-toast";
      el.className = "admin-toast";
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add("is-visible");
    setTimeout(() => el.classList.remove("is-visible"), 3400);
  }

  async function loadAll() {
    WSConfig.invalidateCache();
    const [site, events, promos, images] = await Promise.all([
      WSConfig.get("site"),
      WSConfig.get("events"),
      WSConfig.get("promos"),
      WSConfig.get("images"),
    ]);
    state.site = site;
    state.events = events;
    state.promos = promos;
    state.images = images;
  }

  function renderLogin() {
    document.body.className = "admin-body";
    document.body.innerHTML = `
      <div class="admin-login">
        <div class="admin-login-card">
          <h1>Events &amp; Pictures Admin</h1>
          <p>Sign in to update the Whistle Stop events calendar and website pictures from any phone or computer. Changes go live as soon as you click <strong>Push to Live</strong>.</p>
          <form id="admin-login-form">
            <div class="admin-field">
              <label for="login-username">Username</label>
              <input id="login-username" type="text" name="username" required autocomplete="username" placeholder="Your username" />
            </div>
            <div class="admin-field">
              <label for="login-password">Password</label>
              <input id="login-password" type="password" name="password" required autocomplete="current-password" />
            </div>
            <p id="login-error" style="color:var(--rust);font-size:0.9rem;display:none;margin:0.5rem 0 0"></p>
            <button type="submit" class="btn btn-primary" style="width:100%;margin-top:1rem">Sign in</button>
          </form>
          <div class="admin-install-tip">
            <strong>Use like an app on your phone:</strong> Open in <strong>Safari</strong> (iPhone) or <strong>Chrome</strong> (Android).<br />
            <strong>iPhone:</strong> Share &#x2197; → Add to Home Screen &nbsp;·&nbsp;
            <strong>Android:</strong> Menu &#x22EE; → Install app
          </div>
          <p style="font-size:0.8rem;color:var(--text-muted);margin-top:1.25rem;text-align:center">
            <a href="index.html">← Back to website</a>
          </p>
        </div>
      </div>`;

    $("#admin-login-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const username = e.target.username.value;
      const password = e.target.password.value;
      const submitBtn = e.target.querySelector('[type="submit"]');
      if (submitBtn) submitBtn.disabled = true;
      const ok = await WSConfig.login(username, password);
      if (submitBtn) submitBtn.disabled = false;
      if (!ok) {
        const err = $("#login-error");
        err.textContent = WSConfig.getLastLoginError?.() || "Incorrect username or password.";
        err.style.display = "block";
        return;
      }
      initApp();
    });
  }

  function renderSetup() {
    document.body.className = "admin-body";
    document.body.innerHTML = `
      <div class="admin-login">
        <div class="admin-login-card">
          <h1>Create the owner login</h1>
          <p>This site has no logins yet. Choose the owner's username and password. You can add editor logins afterwards under <strong>Account &amp; Logins</strong>.</p>
          <form id="admin-setup-form">
            <div class="admin-field"><label for="setup-username">Username</label><input id="setup-username" name="username" required autocomplete="username" value="owner" /></div>
            <div class="admin-field"><label for="setup-display">Your name</label><input id="setup-display" name="displayName" autocomplete="name" placeholder="Owner" /></div>
            <div class="admin-field"><label for="setup-password">Password (10+ characters)</label><input id="setup-password" name="password" type="password" required minlength="10" autocomplete="new-password" /></div>
            <div class="admin-field"><label for="setup-confirm">Type it again</label><input id="setup-confirm" name="confirm" type="password" required minlength="10" autocomplete="new-password" /></div>
            <p id="setup-error" style="color:var(--rust);font-size:0.9rem;display:none;margin:0.5rem 0 0"></p>
            <button type="submit" class="btn btn-primary" style="width:100%;margin-top:1rem">Create login and open admin</button>
          </form>
        </div>
      </div>`;
    $("#admin-setup-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = e.target;
      const err = $("#setup-error");
      if (f.password.value !== f.confirm.value) {
        err.textContent = "The two passwords don't match.";
        err.style.display = "block";
        return;
      }
      try {
        await WSConfig.cloudSetupOwner({
          username: f.username.value,
          displayName: f.displayName.value || "Owner",
          password: f.password.value,
        });
        initApp();
      } catch (ex) {
        err.textContent = ex.message || "Could not create the login.";
        err.style.display = "block";
      }
    });
  }

  async function initApp() {
    await loadAll();
    const user = WSConfig.getSessionUser?.() || { username: "staff", role: "staff", displayName: "Staff" };
    document.body.className = "admin-body";
    document.body.innerHTML = `
      <div class="admin-shell is-active">
        <aside class="admin-sidebar">
          <div class="admin-sidebar-brand">
            <div class="admin-sidebar-identity">
              <strong>Whistle Stop</strong>
              <span>Events &amp; Pictures · ${escHtml(user.displayName || user.username)} (${escHtml(user.role)})</span>
            </div>
            <button type="button" class="admin-mobile-nav-toggle" id="admin-mobile-nav-toggle" aria-expanded="false" aria-controls="admin-nav">
              <span>Menu</span><span aria-hidden="true">▾</span>
            </button>
          </div>
          <nav class="admin-nav" id="admin-nav"></nav>
          <div class="admin-sidebar-actions">
            <a href="events.html" class="btn btn-outline" style="width:100%;font-size:0.85rem" target="_blank" rel="noopener">View live events ↗</a>
            <a href="index.html" class="btn btn-outline" style="width:100%;margin-top:0.45rem;font-size:0.85rem" target="_blank" rel="noopener">View homepage ↗</a>
            <button type="button" class="btn btn-outline" id="admin-logout" style="width:100%;margin-top:0.45rem;font-size:0.85rem">Sign out</button>
          </div>
        </aside>
        <main class="admin-main" id="admin-main"></main>
      </div>`;

    const nav = $("#admin-nav");
    const sidebar = document.querySelector(".admin-sidebar");
    const mobileNavToggle = $("#admin-mobile-nav-toggle");
    const setMobileNavOpen = (open) => {
      sidebar?.classList.toggle("is-mobile-open", open);
      mobileNavToggle?.setAttribute("aria-expanded", String(open));
    };
    mobileNavToggle?.addEventListener("click", () => {
      setMobileNavOpen(!sidebar?.classList.contains("is-mobile-open"));
    });

    const navSections = getNavSections(user.role);
    visibleTabs = navSections.flatMap((s) => s.tabs);
    if (!visibleTabs.some((t) => t.id === state.tab)) state.tab = "events";

    navSections.forEach((section) => {
      const head = document.createElement("div");
      head.className = "admin-nav-section-title";
      head.textContent = section.title;
      nav.appendChild(head);
      section.tabs.forEach((t) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.dataset.tab = t.id;
        if (t.hint) btn.title = t.hint;
        btn.innerHTML = t.hint
          ? `<span class="admin-nav-label">${t.label}</span><span class="admin-nav-hint">${t.hint}</span>`
          : `<span class="admin-nav-label">${t.label}</span>`;
        if (t.id === state.tab) btn.classList.add("is-active");
        btn.addEventListener("click", () => switchTab(t.id));
        nav.appendChild(btn);
      });
    });

    $("#admin-logout").addEventListener("click", () => {
      state.tab = "events";
      WSConfig.logout();
      renderLogin();
    });

    try {
      const tabParam = new URLSearchParams(window.location.search).get("tab");
      if (tabParam && visibleTabs.some((t) => t.id === tabParam)) {
        state.tab = tabParam;
        nav.querySelectorAll("button[data-tab]").forEach((b) => {
          b.classList.toggle("is-active", b.dataset.tab === tabParam);
        });
      }
    } catch (_) {}

    await renderTab();
  }

  window.addEventListener("ws-admin-switch-tab", (e) => {
    if (!e.detail?.tab || !visibleTabs.some((t) => t.id === e.detail.tab)) return;
    if (e.detail.toast) toast(e.detail.toast);
    switchTab(e.detail.tab);
  });

  async function switchTab(id) {
    document.querySelector(".admin-sidebar")?.classList.remove("is-mobile-open");
    document.querySelector("#admin-mobile-nav-toggle")?.setAttribute("aria-expanded", "false");
    if (state.tab && state.tab !== id) {
      if (DRAFT_MANAGER_TABS.has(state.tab)) {
        await saveTab(state.tab, { quiet: true });
      }
      const section = PREVIEW_SECTIONS[state.tab];
      if (section) WSConfig.clearPreview(section);
    }
    state.tab = id;
    $("#admin-nav").querySelectorAll("button").forEach((b) => {
      b.classList.toggle("is-active", b.dataset.tab === id);
    });
    await renderTab();
  }

  async function renderTab() {
    const tab = visibleTabs.find((t) => t.id === state.tab) || visibleTabs[0];
    state.tab = tab.id;
    const main = $("#admin-main");
    const isCloudTab = CLOUD_TABS.has(state.tab);
    const isWideTab = DRAFT_MANAGER_TABS.has(state.tab);
    main.classList.toggle("admin-main--wide", isWideTab);
    main.classList.toggle("admin-main--draft-manager", DRAFT_MANAGER_TABS.has(state.tab));
    main.innerHTML = `
      <div class="admin-topbar">
        <h2>${tab.label}</h2>
        <div class="admin-actions">
          ${
            isCloudTab
              ? `<span class="admin-social-top-hint">Changes here apply immediately.</span>`
              : `<span class="admin-draft-state">Edit freely · push when ready</span>
                 <button type="button" class="btn btn-outline" id="admin-save-tab">Save draft</button>
                 ${
                   WSConfig.canPublish?.()
                     ? `<button type="button" class="btn btn-primary btn-push-live" id="admin-publish-live">Push to Live</button>`
                     : `<span class="admin-social-top-hint">Push to Live requires an editor or owner login</span>`
                 }`
          }
        </div>
      </div>
      <div id="admin-panel"></div>`;

    const panel = $("#admin-panel");
    const g = GUI();

    try {
      switch (state.tab) {
        case "events":
          WSConfig.invalidateCache("events");
          WSConfig.invalidateCache("promos");
          WSConfig.invalidateCache("site");
          [state.events, state.promos, state.site] = await Promise.all([
            WSConfig.get("events"),
            WSConfig.get("promos"),
            WSConfig.get("site"),
          ]);
          g.renderEvents(panel, state.events, state.images, state.promos, state.site);
          break;
        case "pictures":
          WSConfig.invalidateCache("site");
          state.site = await WSConfig.get("site");
          g.renderPictures(panel, state.site, state.images);
          break;
        case "messages":
          await window.WSAdminCloud?.renderMessages(panel);
          break;
        case "publish-history":
          await window.WSAdminCloud?.renderHistory(panel);
          break;
        case "staff-logins":
          await window.WSAdminCloud?.renderStaffLogins(panel);
          break;
        default:
          break;
      }
    } catch (err) {
      panel.innerHTML = `<p class="admin-note" style="border-color:var(--rust)">Could not load this section: ${escHtml(err.message)}. Try a hard refresh (Ctrl+Shift+R).</p>`;
      console.error(err);
    }

    if (!isCloudTab) {
      wireUnsavedBanner(panel);
      $("#admin-save-tab")?.addEventListener("click", () => saveTab(state.tab));
      $("#admin-publish-live")?.addEventListener("click", () => openPublishLiveModal(state.tab));
    }
  }

  function openPublishLiveModal(tab) {
    if (!WSConfig.canPublish?.()) {
      toast("Your role cannot publish live. Sign in as an editor or owner.");
      return;
    }
    const g = GUI();
    if (!g?.openAdminModal) {
      toast("Publish UI failed to load. Hard refresh and try again.");
      return;
    }

    g.openAdminModal({
      title: "Push changes to live website",
      subtitle: CLOUD
        ? "Updates whistlestopgrill.com for every visitor within seconds."
        : "Updates the public website for all visitors.",
      bodyHtml: `
        <p class="admin-note" style="margin-top:0">
          This pushes your updated <strong>Events calendar</strong> and <strong>Website pictures</strong> live right now.
          Your live Toast POS menu is never affected, and you can undo anytime from <strong>Publish History</strong>.
        </p>
        ${
          CLOUD
            ? ""
            : `<div class="admin-field">
          <label for="admin-publish-password">Admin password</label>
          <input type="password" id="admin-publish-password" autocomplete="current-password" placeholder="Same password used to sign in" />
        </div>`
        }
        <p id="admin-publish-status" class="admin-publish-status" hidden></p>`,
      footerHtml: `
        <button type="button" class="btn btn-outline admin-btn-sm" data-admin-modal-close>Cancel</button>
        <button type="button" class="btn btn-primary btn-push-live admin-btn-sm" id="admin-publish-confirm">Push to Live now</button>`,
      onMount: (root) => {
        const passwordInput = root.querySelector("#admin-publish-password");
        const statusEl = root.querySelector("#admin-publish-status");
        const confirmBtn = root.querySelector("#admin-publish-confirm");
        const saved = WSConfig.getSessionPassword?.();
        if (saved && passwordInput) passwordInput.value = saved;

        confirmBtn?.addEventListener("click", async () => {
          const password = (passwordInput?.value || "").trim();
          if (!password && !CLOUD) {
            toast("Enter your password to push live.");
            passwordInput?.focus();
            return;
          }

          confirmBtn.disabled = true;
          confirmBtn.textContent = "Pushing live…";
          if (statusEl) {
            statusEl.hidden = false;
            statusEl.textContent = "Saving changes and uploading photos…";
          }

          try {
            await saveTab(tab, { quiet: true });
            const result = await WSConfig.publishContent({
              adminPassword: password,
              sourceTab: tab,
              sections: PUBLISH_SECTIONS,
            });
            if (statusEl) {
              statusEl.textContent = "Published! Confirming live site…";
            }
            const live = await WSConfig.waitForPublishLive(result.versionId, {
              attempts: CLOUD ? 10 : 24,
              intervalMs: CLOUD ? 1200 : 5000,
            });
            await WSConfig.finalizeLocalAfterPublish();
            await loadAll();
            g.closeAdminModal();
            await renderTab();
            if (live.live) {
              toast("Live site updated! Your events & pictures are live now.");
            } else {
              toast("Push completed! Refresh the live site in a few seconds to see your changes.");
            }
          } catch (err) {
            if (statusEl) statusEl.textContent = err.message || "Push to live failed.";
            toast(err.message || "Push to live failed.");
            confirmBtn.disabled = false;
            confirmBtn.textContent = "Push to Live now";
          }
        });
      },
    });
  }

  async function saveTab(tab, opts = {}) {
    const panel = $("#admin-panel");
    if (!panel) return false;
    const g = GUI();

    try {
      switch (tab) {
        case "events":
          state.events = g.collectEvents(panel, state.events);
          WSConfig.save("events", state.events);
          if (panel._getPromos) {
            state.promos = panel._getPromos(state.promos);
            WSConfig.save("promos", state.promos);
          }
          if (panel._collectEventsSite) {
            state.site = panel._collectEventsSite(state.site);
            WSConfig.save("site", state.site);
          }
          break;
        case "pictures":
          if (panel._collectPicturesSite) {
            state.site = panel._collectPicturesSite(state.site);
            WSConfig.save("site", state.site);
          }
          break;
        default:
          return false;
      }
      panel._refreshPagePreview?.();
      panel._clearUnsaved?.();
      if (!opts.quiet) {
        toast("Draft saved on this device. Click Push to Live when ready for visitors to see it.");
      }
      return true;
    } catch (e) {
      if (!opts.quiet) toast("Save failed: " + e.message);
      return false;
    }
  }

  async function start() {
    if (CLOUD) {
      try {
        const session = await WSConfig.cloudSession();
        if (session.user) return initApp();
        if (session.setupRequired) return renderSetup();
      } catch (_) {
        /* fall through to the sign-in screen */
      }
      renderLogin();
      return;
    }
    if (WSConfig.isAuthed()) {
      await initApp();
    } else {
      renderLogin();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
