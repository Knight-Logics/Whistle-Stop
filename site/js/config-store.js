/* Whistle Stop — unified config loader with admin localStorage overlay */
(function (global) {
  const STORAGE_KEY = "ws-admin-v1";
  const PREVIEW_STORE_KEY = "ws-admin-preview-store";
  const SESSION_KEY = "ws-admin-session";
  const SESSION_HOURS = 12;
  const MENU_SAVE_ONLY_FLAG = "ws-menu-save-only-v1";
  const MENU_FULL_RESTORE_FLAG = "ws-menu-full-restore-v1";
  const PUBLISHED_RESTORE_FLAG = "ws-published-content-restore-v2";
  const EMPTY_OVERLAY_FIX_FLAG = "ws-overlay-empty-array-fix-v1";
  const CONTENT_SECTIONS = ["site", "events", "menus", "reviews", "promos", "socialManager", "staffSchedule"];

  const FILES = {
    site: "data/site.json",
    events: "data/events.json",
    menus: "data/menus.json",
    reviews: "data/reviews.json",
    promos: "data/promos.json",
    images: "data/images.json",
    socialManager: "data/social-manager.json",
    staffSchedule: "data/staff-schedule.json",
  };

  const UPLOAD_PREFIX = "ws-upload:";
  const MEDIA_DB = "ws-admin-media-v1";
  const MEDIA_STORE = "uploads";
  const MAX_UPLOAD_BYTES = 100 * 1024 * 1024;

  const PUBLISH_API = "https://knightlogics.com/api/whistle-stop-content";
  const LIVE_VERSION_URL = "https://knight-logics.github.io/Whistle-Stop/data/content-version.json";

  // Cloudflare host: the Worker adds <meta name="ws-host" content="cloudflare"> to every page.
  // There, staff sign in against the Worker (server-side), and Publish writes straight to the
  // live site. On GitHub Pages the original browser-only flow below is unchanged.
  const SOCIAL_KEY = "ws-social-key";
  let lastLoginError = "";

  function isCloud() {
    if (typeof document === "undefined") return false;
    return Boolean(document.querySelector('meta[name="ws-host"][content="cloudflare"]'));
  }

  async function cloudApi(path, { method = "GET", body } = {}) {
    const res = await fetch(`api/admin/${path}`, {
      method,
      credentials: "same-origin",
      cache: "no-store",
      headers: body === undefined ? {} : { "Content-Type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    let data = {};
    try {
      data = await res.json();
    } catch {
      data = {};
    }
    if (!res.ok || data.ok === false) {
      const err = new Error(data.error || `Request failed (${res.status}).`);
      err.status = res.status;
      err.code = data.code;
      throw err;
    }
    return data;
  }

  function storeCloudSession(user) {
    sessionPassword = null;
    sessionStorage.setItem(
      SESSION_KEY,
      JSON.stringify({
        at: Date.now(),
        cloud: true,
        username: user.username || user.email || "staff",
        displayName: user.displayName || user.username || "Staff",
        email: user.email || "",
        role: user.role || "staff",
      })
    );
  }

  /** Asks the Worker who is signed in. Returns { user, setupRequired } (cloud only). */
  async function cloudSession() {
    const data = await cloudApi("session");
    if (data.user) storeCloudSession(data.user);
    else sessionStorage.removeItem(SESSION_KEY);
    return { user: data.user || null, setupRequired: Boolean(data.setupRequired) };
  }

  async function cloudSetupOwner({ username, displayName, email, password }) {
    const data = await cloudApi("setup", { method: "POST", body: { username, displayName, email, password } });
    storeCloudSession(data.user);
    return data.user;
  }

  function getSocialKey() {
    try {
      return sessionStorage.getItem(SOCIAL_KEY) || "";
    } catch {
      return "";
    }
  }

  function setSocialKey(value) {
    try {
      if (value) sessionStorage.setItem(SOCIAL_KEY, String(value));
      else sessionStorage.removeItem(SOCIAL_KEY);
    } catch (_) {}
  }

  const cache = {};
  const blobUrlCache = new Map();
  let overlay = null;
  /** In-memory only — never persisted. Used for HTTPS publish/social calls this tab session. */
  let sessionPassword = null;

  function readOverlay() {
    if (overlay) return overlay;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      overlay = raw ? JSON.parse(raw) : {};
    } catch {
      overlay = {};
    }
    if (!overlay.data) overlay.data = {};
    return overlay;
  }

  function writeOverlay() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(overlay));
  }

  async function sha256(text) {
    const buf = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(text)
    );
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }

  async function fetchFile(section) {
    if (cache[section]) return structuredClone(cache[section]);
    const res = await fetch(FILES[section], { cache: "no-store" });
    if (!res.ok) throw new Error(`Failed to load ${FILES[section]}`);
    const data = await res.json();
    cache[section] = data;
    return structuredClone(data);
  }

  async function get(section) {
    const base = await fetchFile(section);
    const o = readOverlay();
    if (o.data[section]) {
      return deepMerge(base, o.data[section]);
    }
    return base;
  }

  function deepMerge(base, patch) {
    if (patch === null || patch === undefined) return base;
    if (Array.isArray(patch)) {
      return patch.slice();
    }
    if (typeof patch !== "object" || typeof base !== "object" || Array.isArray(base)) {
      return patch;
    }
    const out = { ...base };
    Object.keys(patch).forEach((key) => {
      out[key] = deepMerge(base[key], patch[key]);
    });
    return out;
  }

  function save(section, data) {
    readOverlay();
    overlay.data[section] = data;
    writeOverlay();
    clearPreview(section);
    document.dispatchEvent(
      new CustomEvent("ws-config-updated", { detail: { section } })
    );
  }

  function readPreviewStore() {
    try {
      const raw = localStorage.getItem(PREVIEW_STORE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  function writePreviewStore(store) {
    try {
      localStorage.setItem(PREVIEW_STORE_KEY, JSON.stringify(store));
    } catch {
      /* ignore quota errors */
    }
  }

  function savePreview(section, data) {
    const store = readPreviewStore();
    store[section] = JSON.parse(JSON.stringify(data));
    writePreviewStore(store);
    if (typeof document !== "undefined") {
      document.dispatchEvent(
        new CustomEvent("ws-config-updated", { detail: { section } })
      );
    }
  }

  function readPreviewSync(section) {
    const store = readPreviewStore();
    return store[section] ?? null;
  }

  function clearPreview(section) {
    const store = readPreviewStore();
    if (section) {
      delete store[section];
      writePreviewStore(store);
    } else {
      writePreviewStore({});
    }
  }

  async function getForPreview(section) {
    const base = await get(section);
    const draft = readPreviewSync(section);
    if (!draft) return base;
    return deepMerge(base, draft);
  }

  function migrateMenuSaveOnly() {
    if (typeof localStorage === "undefined" || localStorage.getItem(MENU_SAVE_ONLY_FLAG)) return;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const o = JSON.parse(raw);
        if (o.data?.menus) {
          delete o.data.menus;
          localStorage.setItem(STORAGE_KEY, JSON.stringify(o));
        }
      }
    } catch {
      /* ignore */
    }
    localStorage.setItem(MENU_SAVE_ONLY_FLAG, "1");
    overlay = null;
  }

  function restoreFullMenuFromJson() {
    if (typeof localStorage === "undefined" || localStorage.getItem(MENU_FULL_RESTORE_FLAG)) return;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const o = JSON.parse(raw);
        if (o.data?.menus) {
          delete o.data.menus;
          localStorage.setItem(STORAGE_KEY, JSON.stringify(o));
        }
      }
    } catch {
      /* ignore */
    }
    clearPreview("menus");
    delete cache.menus;
    overlay = null;
    localStorage.setItem(MENU_FULL_RESTORE_FLAG, "1");
  }

  function restorePublishedContent() {
    readOverlay();
    const passwordHash = overlay.passwordHash;
    CONTENT_SECTIONS.forEach((section) => {
      delete overlay.data[section];
    });
    if (passwordHash) overlay.passwordHash = passwordHash;
    writeOverlay();
    clearPreview();
    Object.keys(cache).forEach((key) => {
      delete cache[key];
    });
    overlay = null;
    if (typeof document !== "undefined") {
      document.dispatchEvent(
        new CustomEvent("ws-config-updated", { detail: { section: "all" } })
      );
    }
  }

  function runPublishedContentRestoreIfNeeded() {
    if (typeof localStorage === "undefined" || localStorage.getItem(PUBLISHED_RESTORE_FLAG)) return;
    restorePublishedContent();
    localStorage.setItem(PUBLISHED_RESTORE_FLAG, "1");
  }

  function repairOverlayEmptyArrays() {
    if (typeof localStorage === "undefined" || localStorage.getItem(EMPTY_OVERLAY_FIX_FLAG)) return;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        localStorage.setItem(EMPTY_OVERLAY_FIX_FLAG, "1");
        return;
      }
      const o = JSON.parse(raw);
      let dirty = false;

      function stripEmptyArray(parent, key) {
        if (!parent || !Array.isArray(parent[key]) || parent[key].length > 0) return;
        delete parent[key];
        dirty = true;
      }

      stripEmptyArray(o.data?.site?.homepage, "gallery");
      stripEmptyArray(o.data?.site?.homepage, "signatureCards");
      stripEmptyArray(o.data?.site?.homepage, "faq");
      stripEmptyArray(o.data?.promos, "homepageFeatured");
      stripEmptyArray(o.data?.promos, "eventsPageFeatured");

      if (o.data?.site?.homepage && Object.keys(o.data.site.homepage).length === 0) {
        delete o.data.site.homepage;
        dirty = true;
      }
      if (o.data?.site && Object.keys(o.data.site).length === 0) {
        delete o.data.site;
        dirty = true;
      }
      if (o.data?.promos && Object.keys(o.data.promos).length === 0) {
        delete o.data.promos;
        dirty = true;
      }

      if (dirty) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(o));
        overlay = null;
        Object.keys(cache).forEach((k) => delete cache[k]);
      }
      localStorage.setItem(EMPTY_OVERLAY_FIX_FLAG, "1");
    } catch {
      localStorage.setItem(EMPTY_OVERLAY_FIX_FLAG, "1");
    }
  }

  function clearOverlay(section) {
    readOverlay();
    if (section) {
      delete overlay.data[section];
    } else {
      overlay.data = {};
    }
    writeOverlay();
    document.dispatchEvent(
      new CustomEvent("ws-config-updated", { detail: { section: section || "all" } })
    );
  }

  function hasOverlay() {
    const o = readOverlay();
    return Object.keys(o.data || {}).length > 0;
  }

  function inferMediaType(mime, nameOrPath) {
    const name = String(nameOrPath || "");
    const type = String(mime || "").toLowerCase();
    if (type.startsWith("video/") || /\.(mp4|webm|mov|m4v|ogv)$/i.test(name)) return "video";
    if (type === "image/gif" || /\.gif$/i.test(name)) return "gif";
    return "image";
  }

  function isUploadRef(src) {
    return typeof src === "string" && src.startsWith(UPLOAD_PREFIX);
  }

  function openMediaDb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(MEDIA_DB, 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore(MEDIA_STORE, { keyPath: "id" });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function getUploadRecord(id) {
    const db = await openMediaDb();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(MEDIA_STORE, "readonly");
        const req = tx.objectStore(MEDIA_STORE).get(id);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
    } finally {
      db.close();
    }
  }

  async function optimizeImageFile(file) {
    const type = String(file?.type || "").toLowerCase();
    if (!["image/jpeg", "image/jpg", "image/png", "image/webp"].includes(type)) return file;
    if (typeof document === "undefined") return file;
    const MAX_DIM = 1600;
    const SIZE_THRESHOLD = 350 * 1024;
    try {
      const bitmap =
        typeof createImageBitmap === "function"
          ? await createImageBitmap(file)
          : await new Promise((resolve, reject) => {
              const img = new Image();
              const url = URL.createObjectURL(file);
              img.onload = () => {
                URL.revokeObjectURL(url);
                resolve(img);
              };
              img.onerror = (err) => {
                URL.revokeObjectURL(url);
                reject(err);
              };
              img.src = url;
            });
      const w = bitmap.width || 0;
      const h = bitmap.height || 0;
      const needsResize = w > MAX_DIM || h > MAX_DIM;
      if (!needsResize && file.size <= SIZE_THRESHOLD) {
        bitmap.close?.();
        return file;
      }
      const scale = needsResize ? Math.min(MAX_DIM / w, MAX_DIM / h) : 1;
      const targetW = Math.max(1, Math.round(w * scale));
      const targetH = Math.max(1, Math.round(h * scale));
      const canvas = document.createElement("canvas");
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        bitmap.close?.();
        return file;
      }
      ctx.drawImage(bitmap, 0, 0, targetW, targetH);
      bitmap.close?.();
      const encode = (mime, quality) =>
        new Promise((resolve) => {
          canvas.toBlob((blob) => resolve(blob), mime, quality);
        });
      let outBlob = await encode("image/webp", 0.84);
      let outExt = "webp";
      if (!outBlob || outBlob.type !== "image/webp") {
        outBlob = await encode("image/jpeg", 0.85);
        outExt = "jpg";
      }
      if (!outBlob || (!needsResize && outBlob.size >= file.size)) return file;
      const baseName = String(file.name || "photo").replace(/\.[^.]+$/, "");
      return new File([outBlob], `${baseName}.${outExt}`, { type: outBlob.type });
    } catch {
      return file;
    }
  }

  async function saveUpload(file) {
    if (!file) throw new Error("No file selected");
    if (file.size > MAX_UPLOAD_BYTES) {
      throw new Error(`File is too large (max ${Math.round(MAX_UPLOAD_BYTES / (1024 * 1024))} MB)`);
    }
    const prepared = await optimizeImageFile(file);
    const mediaType = inferMediaType(prepared.type, prepared.name);
    const id = crypto.randomUUID();
    const rec = {
      id,
      name: prepared.name,
      mime: prepared.type || "application/octet-stream",
      size: prepared.size,
      mediaType,
      createdAt: Date.now(),
      blob: prepared,
    };
    const db = await openMediaDb();
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(MEDIA_STORE, "readwrite");
        tx.objectStore(MEDIA_STORE).put(rec);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
    return {
      id,
      ref: `${UPLOAD_PREFIX}${id}`,
      mediaType: rec.mediaType,
      name: prepared.name,
      size: prepared.size,
    };
  }

  async function resolveMediaSrc(src) {
    if (!src) return src;
    if (!isUploadRef(src)) return src;
    const id = src.slice(UPLOAD_PREFIX.length);
    if (blobUrlCache.has(id)) return blobUrlCache.get(id);
    const rec = await getUploadRecord(id);
    if (!rec?.blob) return "";
    const url = URL.createObjectURL(rec.blob);
    blobUrlCache.set(id, url);
    return url;
  }

  function collectUploadRefs(value, refs = new Set()) {
    if (typeof value === "string" && isUploadRef(value)) refs.add(value.slice(UPLOAD_PREFIX.length));
    else if (Array.isArray(value)) value.forEach((v) => collectUploadRefs(v, refs));
    else if (value && typeof value === "object") {
      Object.values(value).forEach((v) => collectUploadRefs(v, refs));
    }
    return refs;
  }

  async function exportUploads(bundle) {
    const ids = collectUploadRefs(bundle);
    const uploads = [];
    for (const id of ids) {
      const rec = await getUploadRecord(id);
      if (!rec?.blob) continue;
      const dataBase64 = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || "");
          resolve(result.includes(",") ? result.split(",")[1] : result);
        };
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(rec.blob);
      });
      uploads.push({
        id,
        name: rec.name,
        mime: rec.mime,
        mediaType: rec.mediaType,
        size: rec.size,
        dataBase64,
      });
    }
    return uploads;
  }

  async function importUploads(uploads) {
    if (!uploads?.length) return;
    const db = await openMediaDb();
    try {
      await Promise.all(
        uploads.map(
          (item) =>
            new Promise((resolve, reject) => {
              const binary = atob(item.dataBase64);
              const bytes = new Uint8Array(binary.length);
              for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
              const blob = new Blob([bytes], { type: item.mime || "application/octet-stream" });
              const rec = {
                id: item.id,
                name: item.name,
                mime: item.mime,
                size: item.size,
                mediaType: item.mediaType || inferMediaType(item.mime, item.name),
                createdAt: Date.now(),
                blob,
              };
              const tx = db.transaction(MEDIA_STORE, "readwrite");
              tx.objectStore(MEDIA_STORE).put(rec);
              tx.oncomplete = () => resolve();
              tx.onerror = () => reject(tx.error);
            })
        )
      );
    } finally {
      db.close();
    }
  }

  async function exportBundle(sections = null) {
    const list =
      Array.isArray(sections) && sections.length
        ? sections
        : ["site", "events", "menus", "reviews", "promos", "staffSchedule"];
    const bundle = {};
    for (const s of list) {
      bundle[s] = await get(s);
    }
    bundle.mediaUploads = await exportUploads(bundle);
    bundle.exportedAt = new Date().toISOString();
    bundle.version = 2;
    return bundle;
  }

  function downloadJson(filename, data) {
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: "application/json",
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function exportAll() {
    const bundle = await exportBundle();
    downloadJson(`whistle-stop-config-${Date.now()}.json`, bundle);
  }

  async function exportSection(section) {
    const data = await get(section);
    downloadJson(`${section}.json`, data);
  }

  async function importBundle(bundle) {
    if (!bundle || typeof bundle !== "object") throw new Error("Invalid bundle");
    if (bundle.mediaUploads?.length) await importUploads(bundle.mediaUploads);
    readOverlay();
    ["site", "events", "menus", "reviews", "promos"].forEach((s) => {
      if (bundle[s]) overlay.data[s] = bundle[s];
    });
    writeOverlay();
    document.dispatchEvent(
      new CustomEvent("ws-config-updated", { detail: { section: "all" } })
    );
  }

  async function login(usernameOrPassword, passwordMaybe) {
    lastLoginError = "";
    if (isCloud()) {
      const username = String(passwordMaybe === undefined ? "owner" : usernameOrPassword || "").trim().toLowerCase();
      const password = String(passwordMaybe === undefined ? usernameOrPassword : passwordMaybe || "");
      if (!password) return false;
      try {
        const data = await cloudApi("login", { method: "POST", body: { username, password } });
        storeCloudSession(data.user);
        return true;
      } catch (err) {
        lastLoginError = err.message || "Sign-in failed.";
        return false;
      }
    }
    const site = await fetchFile("site");
    let username = "";
    let password = "";
    if (passwordMaybe === undefined) {
      // Legacy: login(password) only
      password = String(usernameOrPassword || "").trim();
    } else {
      username = String(usernameOrPassword || "").trim().toLowerCase();
      password = String(passwordMaybe || "").trim();
    }
    if (!password) return false;

    const hash = await sha256(password);
    const users = Array.isArray(site.admin?.users) ? site.admin.users : [];
    let matched = null;

    if (username) {
      matched = users.find(
        (u) => String(u.username || "").toLowerCase() === username && u.passwordHash === hash
      );
    } else {
      // Password-only: match legacy admin hash or any user with that password (prefer owner)
      const legacy = site.admin?.passwordHash || readOverlay().passwordHash;
      if (hash === legacy || hash === readOverlay().passwordHash) {
        matched = users.find((u) => u.role === "owner") || {
          username: "owner",
          role: "owner",
          displayName: "Owner",
          passwordHash: hash,
        };
      } else {
        matched = users.find((u) => u.passwordHash === hash) || null;
      }
    }

    if (!matched) return false;

    const role = matched.role || "staff";
    sessionPassword = password;
    sessionStorage.setItem(
      SESSION_KEY,
      JSON.stringify({
        at: Date.now(),
        token: hash.slice(0, 16),
        adminHash: hash,
        pwd: password,
        username: matched.username || username || "owner",
        displayName: matched.displayName || matched.username || "Staff",
        role,
      })
    );
    return true;
  }

  function getSessionUser() {
    if (!isAuthed()) return null;
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      if (!parsed) return null;
      return {
        username: parsed.username || "owner",
        displayName: parsed.displayName || parsed.username || "Staff",
        role: parsed.role || "owner",
      };
    } catch {
      return null;
    }
  }

  function getSessionRole() {
    return getSessionUser()?.role || null;
  }

  function canPublish() {
    const role = getSessionRole();
    return role === "owner" || role === "editor";
  }

  function canSocialPost() {
    const role = getSessionRole();
    return role === "owner" || role === "editor";
  }

  function canManageUsers() {
    return getSessionRole() === "owner";
  }

  function getSessionPassword() {
    if (!isAuthed()) {
      sessionPassword = null;
      return null;
    }
    if (sessionPassword) return sessionPassword;
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed?.pwd) {
        sessionPassword = String(parsed.pwd);
        return sessionPassword;
      }
    } catch (_) {}
    return null;
  }

  function setSessionPassword(password) {
    if (!password) {
      sessionPassword = null;
      return;
    }
    sessionPassword = String(password);
  }

  function getPublishApiBase() {
    return isCloud() ? "api/admin" : PUBLISH_API;
  }

  async function publishApiFetch(route, options = {}) {
    const base = getPublishApiBase().replace(/\/$/, "");
    const path = route ? `/${route.replace(/^\//, "")}` : "";
    const res = await fetch(`${base}${path}`, {
      ...options,
      cache: "no-store",
      headers: {
        ...(options.headers || {}),
      },
    });
    let data = {};
    try {
      data = await res.json();
    } catch {
      data = {};
    }
    if (!res.ok || data.ok === false) {
      throw new Error(data.error || `Publish request failed (${res.status}).`);
    }
    return data;
  }

  async function checkPublishHealth() {
    if (isCloud()) return cloudApi("health");
    return publishApiFetch("health", { method: "GET" });
  }

  async function checkPublishStatus(versionId) {
    const query = versionId ? `?version=${encodeURIComponent(versionId)}&_=${Date.now()}` : `?_=${Date.now()}`;
    const liveUrl = isCloud() ? "data/content-version.json" : LIVE_VERSION_URL;
    const res = await fetch(`${liveUrl}${query}`, { cache: "no-store" });
    if (!res.ok) {
      return { ok: true, live: false, versionId, liveVersionId: null, liveUrl: LIVE_VERSION_URL };
    }
    const data = await res.json();
    return {
      ok: true,
      live: Boolean(versionId && data.versionId === versionId),
      versionId,
      liveVersionId: data.versionId || null,
      publishedAt: data.publishedAt || null,
      liveUrl: LIVE_VERSION_URL,
    };
  }

  async function waitForPublishLive(versionId, { attempts = 24, intervalMs = 5000 } = {}) {
    if (isCloud()) {
      attempts = Math.min(attempts, 10);
      intervalMs = Math.min(intervalMs, 1500);
    }
    for (let i = 0; i < attempts; i += 1) {
      const status = await checkPublishStatus(versionId);
      if (status.live) return status;
      await new Promise((resolve) => setTimeout(resolve, intervalMs));
    }
    return checkPublishStatus(versionId);
  }

  async function publishContent({ adminPassword, adminSessionHash, sourceTab, sections } = {}) {
    if (isCloud()) {
      const bundle = await exportBundle(sections);
      return cloudApi("publish", { method: "POST", body: { bundle, source: { tab: sourceTab || "" } } });
    }
    const password = String(adminPassword || getSessionPassword() || "").trim();
    const sessionHash = adminSessionHash || (!password ? getAdminAuthHash() : null);
    const authBody = password
      ? { adminPassword: password }
      : sessionHash
        ? { adminSessionHash: sessionHash }
        : null;
    if (!authBody) {
      throw new Error("Sign in again to publish live.");
    }
    const bundle = await exportBundle(sections);
    const result = await publishApiFetch("publish", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        bundle,
        ...authBody,
        source: { tab: sourceTab || "" },
      }),
    });
    if (password) setSessionPassword(password);
    return result;
  }

  async function finalizeLocalAfterPublish() {
    readOverlay();
    CONTENT_SECTIONS.forEach((section) => {
      if (section !== "socialManager") delete overlay.data[section];
    });
    writeOverlay();
    clearPreview();
    Object.keys(cache).forEach((k) => delete cache[k]);
    overlay = null;
    document.dispatchEvent(new CustomEvent("ws-config-updated", { detail: { section: "all" } }));
  }

  function getAdminAuthHash() {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const { at, adminHash } = JSON.parse(raw);
      if (!adminHash || Date.now() - at >= SESSION_HOURS * 60 * 60 * 1000) return null;
      return adminHash;
    } catch {
      return null;
    }
  }

  /** True when this tab has credentials the cloud bridge / Social Host can verify. */
  function hasBridgeCredentials() {
    if (!isAuthed()) return false;
    if (isCloud()) return true; // Social Host password is asked for separately, only when posting
    return Boolean(getSessionPassword() || getAdminAuthHash());
  }

  /** Auth payload for publish/outreach APIs — uses live session when staff is logged in. */
  function getAdminAuthPayload() {
    if (isCloud()) {
      const key = getSocialKey();
      return key ? { adminPassword: key } : null;
    }
    const password = getSessionPassword();
    if (password) return { adminPassword: password };
    const adminSessionHash = getAdminAuthHash();
    if (adminSessionHash) return { adminSessionHash };
    return null;
  }

  /** Re-verify password without signing out (e.g. social post from a stale session). */
  async function refreshBridgeCredentials(password) {
    if (isCloud()) {
      // On Cloudflare, staff logins are separate from the Social Host password on the posting PC.
      setSocialKey(String(password || "").trim());
      return Boolean(getSocialKey());
    }
    const user = getSessionUser();
    const username = user?.username || "owner";
    return login(username, String(password || "").trim());
  }

  function logout() {
    sessionPassword = null;
    sessionStorage.removeItem(SESSION_KEY);
    if (isCloud()) {
      setSocialKey("");
      fetch("api/admin/logout", { method: "POST", credentials: "same-origin" }).catch(() => {});
    }
  }

  function isAuthed() {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      if (!raw) return false;
      const { at } = JSON.parse(raw);
      return Date.now() - at < SESSION_HOURS * 60 * 60 * 1000;
    } catch {
      return false;
    }
  }

  async function changePassword(current, next) {
    if (isCloud()) {
      await cloudApi("password", { method: "POST", body: { current, next } });
      return true;
    }
    const site = await fetchFile("site");
    const currentHash = await sha256(current);
    const stored = readOverlay().passwordHash || site.admin?.passwordHash;
    if (currentHash !== stored) return false;
    readOverlay();
    overlay.passwordHash = await sha256(next);
    writeOverlay();
    return true;
  }

  function getPath(obj, path) {
    return path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);
  }

  migrateMenuSaveOnly();
  restoreFullMenuFromJson();
  runPublishedContentRestoreIfNeeded();
  repairOverlayEmptyArrays();

  if (typeof window !== "undefined") {
    let previewSyncTimer = null;
    window.addEventListener("storage", (e) => {
      if (e.key === STORAGE_KEY) {
        overlay = null;
        Object.keys(cache).forEach((k) => delete cache[k]);
        document.dispatchEvent(
          new CustomEvent("ws-config-updated", { detail: { section: "all" } })
        );
        return;
      }
      if (e.key === PREVIEW_STORE_KEY) {
        clearTimeout(previewSyncTimer);
        previewSyncTimer = setTimeout(() => {
          document.dispatchEvent(
            new CustomEvent("ws-config-updated", { detail: { section: "all" } })
          );
        }, 40);
      }
    });
  }

  global.WSConfig = {
    FILES,
    isCloud,
    cloudApi,
    cloudSession,
    cloudSetupOwner,
    getSocialKey,
    setSocialKey,
    getLastLoginError: () => lastLoginError,
    UPLOAD_PREFIX,
    get,
    getForPreview,
    readPreviewSync,
    save,
    savePreview,
    clearPreview,
    clearOverlay,
    restorePublishedContent,
    hasOverlay,
    exportAll,
    exportSection,
    exportBundle,
    importBundle,
    downloadJson,
    login,
    logout,
    isAuthed,
    getSessionUser,
    getSessionRole,
    canPublish,
    canSocialPost,
    canManageUsers,
    getAdminAuthHash,
    getAdminAuthPayload,
    hasBridgeCredentials,
    refreshBridgeCredentials,
    getSessionPassword,
    setSessionPassword,
    getPublishApiBase,
    checkPublishHealth,
    checkPublishStatus,
    waitForPublishLive,
    publishContent,
    finalizeLocalAfterPublish,
    changePassword,
    sha256,
    getPath,
    inferMediaType,
    isUploadRef,
    saveUpload,
    resolveMediaSrc,
    invalidateCache(section) {
      if (section) delete cache[section];
      else Object.keys(cache).forEach((k) => delete cache[k]);
    },
  };
})(window);
