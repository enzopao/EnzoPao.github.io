/* ==========================================================================
   CloudOS — bibliothèque commune
   Exposée sous `window.UI`. Aucune dépendance.
   ========================================================================== */
(function () {
  "use strict";

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const csrf = () => (document.querySelector('meta[name="csrf-token"]') || {}).content || "";

  /* ---------------------------------------------------------------- API */
  class ApiError extends Error {
    constructor(message, status, data) { super(message); this.status = status; this.data = data; }
  }

  /**
   * Appel JSON vers le backend. Lève ApiError avec le message du serveur.
   *   await UI.api('/api/x', { body: {...} })            -> POST JSON
   *   await UI.api('/api/x')                              -> GET
   *   await UI.api('/api/x', { form: formData })          -> POST multipart
   *   await UI.api('/api/x', { body, raw: true })         -> Response brute
   */
  /* Barre de progression fine en haut de l'écran : n'apparaît que si une
     requête dure plus de 200 ms, pour ne pas clignoter sur les appels rapides. */
  const progress = (() => {
    let pending = 0, timer = null, el = null;
    const bar = () => el || (el = document.getElementById("nav-progress"));
    return {
      start() {
        pending++;
        if (pending === 1 && bar()) {
          clearTimeout(timer);
          timer = setTimeout(() => { bar().classList.remove("done"); bar().classList.add("active"); }, 200);
        }
      },
      done() {
        pending = Math.max(0, pending - 1);
        if (pending || !bar()) return;
        clearTimeout(timer);
        if (bar().classList.contains("active")) {
          bar().classList.add("done");
          setTimeout(() => bar().classList.remove("active", "done"), 320);
        }
      },
      reset() { pending = 0; clearTimeout(timer); if (bar()) bar().classList.remove("active", "done"); },
    };
  })();

  async function api(url, opts = {}) {
    if (opts.silent) return apiCall(url, opts);
    progress.start();
    try { return await apiCall(url, opts); } finally { progress.done(); }
  }

  async function apiCall(url, opts = {}) {
    const method = opts.method || (opts.body !== undefined || opts.form ? "POST" : "GET");
    const headers = { "X-CSRF-Token": csrf(), Accept: "application/json", ...(opts.headers || {}) };
    let payload;
    if (opts.form) payload = opts.form;
    else if (opts.body !== undefined) { headers["Content-Type"] = "application/json"; payload = JSON.stringify(opts.body); }

    let res;
    try {
      res = await fetch(url, { method, headers, body: payload, credentials: "same-origin" });
    } catch (e) {
      throw new ApiError("Impossible de joindre le serveur. Vérifiez votre connexion.", 0);
    }
    if (opts.raw) {
      if (!res.ok) {
        let msg = "Erreur " + res.status;
        try { msg = (await res.json()).erreur || msg; } catch (_) {}
        throw new ApiError(msg, res.status);
      }
      return res;
    }
    let data = null;
    const type = res.headers.get("content-type") || "";
    if (type.includes("application/json")) data = await res.json();
    else if (!res.ok) data = { erreur: "Erreur serveur (" + res.status + ")" };
    if (!res.ok || (data && data.erreur)) {
      throw new ApiError((data && data.erreur) || "Erreur " + res.status, res.status, data);
    }
    return data || {};
  }

  /* -------------------------------------------------------------- Icônes */
  function icon(name, cls = "") {
    return `<svg class="icon ${cls}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
  }

  /* ------------------------------------------------------------- Échappement */
  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  /* -------------------------------------------------------------- Formatage */
  const fmt = {
    bytes(n) {
      n = Number(n) || 0;
      const u = ["o", "Ko", "Mo", "Go", "To"];
      let i = 0;
      while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
      return (i === 0 ? n.toFixed(0) : n.toFixed(n < 10 ? 1 : 0)) + " " + u[i];
    },
    number(n, d = 0) { return Number(n || 0).toLocaleString("fr-FR", { minimumFractionDigits: d, maximumFractionDigits: d }); },
    currency(n, cur = "EUR") { return Number(n || 0).toLocaleString("fr-FR", { style: "currency", currency: cur }); },
    percent(n, d = 0) { return Number(n || 0).toLocaleString("fr-FR", { maximumFractionDigits: d }) + " %"; },
    date(v, opts = { day: "2-digit", month: "short", year: "numeric" }) {
      if (!v) return "—";
      const d = v instanceof Date ? v : new Date(typeof v === "number" && v < 1e12 ? v * 1000 : v);
      return isNaN(d) ? String(v) : d.toLocaleDateString("fr-FR", opts);
    },
    datetime(v) {
      if (!v) return "—";
      const d = v instanceof Date ? v : new Date(typeof v === "number" && v < 1e12 ? v * 1000 : v);
      return isNaN(d) ? String(v) : d.toLocaleString("fr-FR", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
    },
    relative(v) {
      const d = v instanceof Date ? v : new Date(typeof v === "number" && v < 1e12 ? v * 1000 : v);
      if (isNaN(d)) return String(v);
      const s = (Date.now() - d.getTime()) / 1000;
      if (s < 60) return "à l'instant";
      if (s < 3600) return `il y a ${Math.floor(s / 60)} min`;
      if (s < 86400) return `il y a ${Math.floor(s / 3600)} h`;
      if (s < 86400 * 7) return `il y a ${Math.floor(s / 86400)} j`;
      return fmt.date(d);
    },
    initials(name) {
      const parts = String(name || "?").replace(/[._-]/g, " ").trim().split(/\s+/);
      return ((parts[0] || "?")[0] + (parts[1] ? parts[1][0] : "")).toUpperCase();
    },
  };

  /* ---------------------------------------------------------------- Toasts */
  function toast(message, type = "success", timeout = 3800) {
    let host = $(".toasts");
    if (!host) { host = document.createElement("div"); host.className = "toasts"; host.setAttribute("aria-live", "polite"); document.body.appendChild(host); }
    const icons = { success: "check-circle", error: "alert-circle", warning: "alert-triangle", info: "info" };
    const el = document.createElement("div");
    el.className = `toast ${type}`;
    el.setAttribute("role", type === "error" ? "alert" : "status");
    el.innerHTML = `${icon(icons[type] || "info")}<div class="toast-msg">${esc(message)}</div>
      <button class="btn btn-ghost btn-icon btn-sm" aria-label="Fermer">${icon("x", "icon-sm")}</button>`;
    const close = () => { el.classList.add("leaving"); setTimeout(() => el.remove(), 180); };
    el.querySelector("button").onclick = close;
    host.appendChild(el);
    if (timeout) setTimeout(close, timeout);
    return el;
  }
  const notifyError = (e) => toast(e && e.message ? e.message : String(e), "error", 6000);

  /* ---------------------------------------------------------------- Modales */
  let openStack = [];
  /* Une fenêtre fermée passe « au repos » une fois son animation de fermeture finie : son contenu sort du
     rendu (content-visibility), si bien qu'ouvrir une fenêtre ne fait plus recalculer ni redessiner les autres. */
  const IDLE_AFTER = 500;
  const rest = (el) => { if (!el.classList.contains("open")) el.classList.add("modal-idle"); };
  const restAll = () => $$(".modal-backdrop:not(.open)").forEach(rest);
  function openModal(id) {
    const el = typeof id === "string" ? document.getElementById(id) : id;
    if (!el) return;
    clearTimeout(el._idleTimer);
    if (el.classList.contains("modal-idle")) {
      el.classList.remove("modal-idle");
      getComputedStyle(el.querySelector(".modal") || el).transform; // état fermé calculé d'abord : l'animation d'ouverture part bien de là
    }
    el.classList.add("open");
    el.setAttribute("aria-hidden", "false");
    openStack.push(el);
    document.body.style.overflow = "hidden";
    const touch = window.matchMedia("(pointer: coarse)").matches;
    const focusable = el.querySelector(touch ? "[autofocus]" : "[autofocus], input:not([type=hidden]):not([disabled]), select, textarea, .btn-primary");
    if (focusable) setTimeout(() => focusable.focus({ preventScroll: true }), 60);
    markScrollable(el);
    el.dispatchEvent(new CustomEvent("modal:open"));
  }
  /** Signale les corps de fenêtre qui défilent (ombre au-dessus des boutons). */
  function markScrollable(scope) {
    requestAnimationFrame(() => $$(".modal-body", scope).forEach((b) => b.classList.toggle("is-scrollable", b.scrollHeight > b.clientHeight + 2)));
  }
  window.addEventListener("resize", () => openStack.forEach(markScrollable));
  ["input", "click"].forEach((t) => document.addEventListener(t, (e) => {
    const m = e.target.closest && e.target.closest(".modal-backdrop.open");
    if (m) markScrollable(m);
  }));

  function closeModal(id) {
    const el = typeof id === "string" ? document.getElementById(id) : (id || openStack[openStack.length - 1]);
    if (!el) return;
    if (el.dataset.locked === "true") return;
    el.classList.remove("open");
    el.setAttribute("aria-hidden", "true");
    clearTimeout(el._idleTimer);
    el._idleTimer = setTimeout(() => rest(el), IDLE_AFTER);
    openStack = openStack.filter((m) => m !== el);
    if (!openStack.length) document.body.style.overflow = "";
    el.dispatchEvent(new CustomEvent("modal:close"));
  }

  document.addEventListener("click", (e) => {
    const opener = e.target.closest("[data-modal-open]");
    if (opener) { e.preventDefault(); openModal(opener.dataset.modalOpen); return; }
    const closer = e.target.closest("[data-modal-close]");
    if (closer) { e.preventDefault(); closeModal(closer.closest(".modal-backdrop")); return; }
    if (e.target.classList && e.target.classList.contains("modal-backdrop") && !e.target.dataset.static) closeModal(e.target);
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && openStack.length) {
      const top = openStack[openStack.length - 1];
      if (!top.dataset.static) closeModal(top);
    }
  });

  /** Construit une modale à la volée (utilisée par confirm / prompt / askPin). */
  function buildDialog({ title, message, iconName, tone = "", bodyHtml = "", confirmText = "Confirmer", cancelText = "Annuler", danger = false, size = "sm" }) {
    const wrap = document.createElement("div");
    wrap.className = "modal-backdrop";
    wrap.setAttribute("role", "dialog");
    wrap.setAttribute("aria-modal", "true");
    wrap.innerHTML = `
      <div class="modal ${size}">
        <div class="modal-header">
          ${iconName ? `<div class="modal-icon ${tone}">${icon(iconName)}</div>` : ""}
          <div class="grow"><h2>${esc(title)}</h2>${message ? `<p class="desc">${esc(message)}</p>` : ""}</div>
        </div>
        ${bodyHtml ? `<div class="modal-body">${bodyHtml}</div>` : '<div style="height:8px"></div>'}
        <div class="modal-footer">
          ${cancelText ? `<button type="button" class="btn" data-act="cancel">${esc(cancelText)}</button>` : ""}
          <button type="button" class="btn ${danger ? "btn-danger" : "btn-primary"}" data-act="ok">${esc(confirmText)}</button>
        </div>
      </div>`;
    document.body.appendChild(wrap);
    requestAnimationFrame(() => openModal(wrap));
    return wrap;
  }

  function dialog(opts, collect, onMount) {
    return new Promise((resolve) => {
      const wrap = buildDialog(opts);
      if (onMount) onMount(wrap);
      let done = false;
      const finish = (val) => {
        if (done) return; done = true;
        closeModal(wrap);
        setTimeout(() => wrap.remove(), 220);
        resolve(val);
      };
      wrap.querySelector('[data-act="ok"]').onclick = () => {
        const v = collect ? collect(wrap) : true;
        if (v === undefined) return; // validation échouée
        finish(v);
      };
      const cancel = wrap.querySelector('[data-act="cancel"]');
      if (cancel) cancel.onclick = () => finish(collect ? null : false);
      wrap.addEventListener("modal:close", () => finish(collect ? null : false));
      wrap.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && e.target.tagName !== "TEXTAREA") { e.preventDefault(); wrap.querySelector('[data-act="ok"]').click(); }
      });
    });
  }

  /** await UI.confirm({ title, message, confirmText, danger }) -> boolean */
  function confirmDialog(opts) {
    if (typeof opts === "string") opts = { title: opts };
    return dialog({ iconName: opts.danger ? "alert-triangle" : (opts.icon || "help-circle"), tone: opts.danger ? "danger" : "", ...opts });
  }

  /** await UI.prompt({ title, label, value, placeholder, type, required }) -> string | null */
  function promptDialog(opts) {
    const id = "dlg-" + Math.random().toString(36).slice(2);
    const field = opts.multiline
      ? `<textarea class="textarea" id="${id}" placeholder="${esc(opts.placeholder || "")}">${esc(opts.value || "")}</textarea>`
      : `<input class="input" id="${id}" type="${opts.type || "text"}" value="${esc(opts.value || "")}" placeholder="${esc(opts.placeholder || "")}" ${opts.attrs || ""}>`;
    const bodyHtml = `<div class="field">${opts.label ? `<label class="label" for="${id}">${esc(opts.label)}</label>` : ""}${field}${opts.hint ? `<div class="hint">${esc(opts.hint)}</div>` : ""}</div>`;
    return dialog({ confirmText: "Valider", ...opts, bodyHtml }, (wrap) => {
      const input = wrap.querySelector("#" + id);
      const v = input.value.trim();
      if (opts.required && !v) { input.focus(); input.style.borderColor = "var(--danger)"; return undefined; }
      return v;
    });
  }

  /** await UI.askPin({ title, message }) -> "1234" | null */
  function askPin(opts = {}) {
    const bodyHtml = `<div class="pin-inputs" data-pin>${'<input type="password" inputmode="numeric" maxlength="1" autocomplete="off">'.repeat(4)}</div>`;
    return dialog({
      title: opts.title || "Confirmation requise",
      message: opts.message || "Saisissez votre code PIN pour continuer.",
      iconName: "lock", confirmText: opts.confirmText || "Valider", ...opts, bodyHtml,
    }, (wrap) => {
      const pin = $$("input", wrap).map((i) => i.value).join("");
      if (pin.length !== 4) { const box = $("[data-pin]", wrap); box.classList.remove("shake"); void box.offsetWidth; box.classList.add("shake"); return undefined; }
      return pin;
    }, (wrap) => {
      // Saisie fluide case par case, validation automatique au 4e chiffre
      const box = $("[data-pin]", wrap);
      bindPinInputs(box, () => wrap.querySelector('[data-act="ok"]').click());
    });
  }

  function bindPinInputs(box, onComplete) {
    const inputs = $$("input", box);
    inputs.forEach((inp, i) => {
      inp.addEventListener("input", () => {
        inp.value = inp.value.replace(/\D/g, "").slice(-1);
        if (inp.value && i < inputs.length - 1) inputs[i + 1].focus();
        if (inputs.every((x) => x.value)) onComplete && onComplete(inputs.map((x) => x.value).join(""));
      });
      inp.addEventListener("keydown", (e) => {
        if (e.key === "Backspace" && !inp.value && i > 0) { inputs[i - 1].focus(); inputs[i - 1].value = ""; }
      });
      inp.addEventListener("paste", (e) => {
        const digits = (e.clipboardData.getData("text") || "").replace(/\D/g, "").slice(0, inputs.length);
        if (!digits) return;
        e.preventDefault();
        digits.split("").forEach((d, k) => { if (inputs[k]) inputs[k].value = d; });
        if (digits.length === inputs.length) onComplete && onComplete(digits);
        else inputs[digits.length].focus();
      });
    });
    setTimeout(() => inputs[0] && inputs[0].focus(), 80);
    return {
      value: () => inputs.map((x) => x.value).join(""),
      clear: () => { inputs.forEach((x) => (x.value = "")); inputs[0].focus(); },
      shake: () => { box.classList.remove("shake"); void box.offsetWidth; box.classList.add("shake"); },
    };
  }

  /** Exécute une action d'administration protégée par PIN. */
  async function withAdminPin(url, body, { title, message, success } = {}) {
    const pin = await askPin({ title: title || "Code PIN administrateur", message: message || "Cette action nécessite votre code PIN administrateur." });
    if (!pin) return null;
    try {
      const res = await api(url, { body: { ...body, pin } });
      if (success) toast(success);
      return res;
    } catch (e) { notifyError(e); return null; }
  }

  /* ------------------------------------------------------- Boutons occupés */
  function busy(btn, on = true) {
    if (!btn) return;
    btn.classList.toggle("is-loading", on);
    btn.disabled = on;
  }

  /** Enveloppe un gestionnaire async : état de chargement + toast d'erreur. */
  function action(btn, fn) {
    return async (...args) => {
      busy(btn, true);
      try { return await fn(...args); }
      catch (e) { notifyError(e); }
      finally { busy(btn, false); }
    };
  }

  /* ----------------------------------------------------------- Presse-papiers */
  async function copy(text, label = "Copié dans le presse-papiers") {
    try {
      await navigator.clipboard.writeText(text);
    } catch (_) {
      const ta = document.createElement("textarea");
      ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove();
    }
    toast(label, "success", 2000);
  }

  /* ------------------------------------------------------------------ Thème */
  function setTheme(theme) {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem("cloudos_theme", theme);
    document.dispatchEvent(new CustomEvent("theme:change", { detail: theme }));
    applyChartDefaults();
  }
  let lastPointer = null;
  document.addEventListener("pointerdown", (e) => { lastPointer = { x: e.clientX, y: e.clientY }; }, true);
  function toggleTheme() {
    const next = document.documentElement.dataset.theme === "light" ? "dark" : "light";
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!document.startViewTransition || reduce) return setTheme(next);
    const { x, y } = lastPointer || { x: innerWidth - 40, y: 40 };
    const r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    const root = document.documentElement;
    root.classList.add("theme-vt");
    const vt = document.startViewTransition(() => setTheme(next));
    vt.ready.then(() => {
      root.animate({ clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
        { duration: 520, easing: "cubic-bezier(.4,0,.2,1)", pseudoElement: "::view-transition-new(root)" });
    }).catch(() => {});
    vt.finished.catch(() => {}).finally(() => root.classList.remove("theme-vt"));
  }

  function cssVar(name) { return getComputedStyle(document.documentElement).getPropertyValue(name).trim(); }

  /** Palette cohérente pour Chart.js (lit les jetons CSS). */
  function chartColors() {
    return {
      text: cssVar("--text-2"), grid: cssVar("--chart-grid"), border: cssVar("--border"),
      accent: cssVar("--accent"), success: cssVar("--success"), danger: cssVar("--danger"),
      warning: cssVar("--warning"), info: cssVar("--info"), surface: cssVar("--surface"),
      series: ["#6384FF", "#22C55E", "#F59E0B", "#EC4899", "#06B6D4", "#8B5CF6", "#F97316", "#14B8A6", "#EF4444", "#84CC16"],
    };
  }
  function applyChartDefaults() {
    if (!window.Chart) return;
    const c = chartColors();
    const d = window.Chart.defaults;
    d.font.family = cssVar("--font") || "Inter, system-ui, sans-serif";
    d.locale = "fr-FR";
    d.font.size = 12;
    d.color = c.text;
    d.borderColor = c.grid;
    d.plugins.legend.labels.usePointStyle = true;
    d.plugins.legend.labels.boxWidth = 8;
    d.plugins.legend.labels.boxHeight = 8;
    d.plugins.tooltip.backgroundColor = cssVar("--surface-3") || "#222";
    d.plugins.tooltip.titleColor = cssVar("--text");
    d.plugins.tooltip.bodyColor = cssVar("--text-2");
    d.plugins.tooltip.borderColor = cssVar("--border-strong");
    d.plugins.tooltip.borderWidth = 1;
    d.plugins.tooltip.padding = 10;
    d.plugins.tooltip.cornerRadius = 8;
    d.maintainAspectRatio = false;
    for (const id in window.Chart.instances) {
      const ch = window.Chart.instances[id];
      Object.values(ch.options.scales || {}).forEach((s) => {
        if (s.grid) s.grid.color = c.grid;
        if (s.ticks) s.ticks.color = c.text;
      });
      ch.update("none");
    }
  }

  /* ------------------------------------------------------ Coque & menus */
  function initShell() {
    restAll();
    // Message laissé par la page précédente (ex. après une connexion)
    const flash = sessionStorage.getItem("cloudos_flash");
    if (flash) { sessionStorage.removeItem("cloudos_flash"); setTimeout(() => toast(flash, "info", 6000), 400); }
    // Menu latéral mobile
    document.addEventListener("click", (e) => {
      if (e.target.closest("[data-sidebar-toggle]")) document.body.classList.toggle("sidebar-open");
      else if (e.target.closest(".sidebar-backdrop")) document.body.classList.remove("sidebar-open");
    });
    // Menus déroulants
    document.addEventListener("click", (e) => {
      const trigger = e.target.closest("[data-dropdown]");
      $$(".dropdown.open").forEach((d) => { if (!trigger || d !== trigger.closest(".dropdown")) d.classList.remove("open"); });
      if (trigger) { e.preventDefault(); trigger.closest(".dropdown").classList.toggle("open"); }
    });
    // Thème
    document.addEventListener("click", (e) => { if (e.target.closest("[data-theme-toggle]")) toggleTheme(); });
    // Onglets génériques : <div class="tabs" data-tabs> <button data-tab="x"> + <div data-panel="x">
    document.addEventListener("click", (e) => {
      const b = e.target.closest("[data-tab]");
      const tabs = b && b.closest("[data-tabs]");
      if (!tabs) return;
      const scope = tabs.dataset.tabs ? document.getElementById(tabs.dataset.tabs) : document;
      $$("[data-tab]", tabs).forEach((x) => x.classList.toggle("active", x === b));
      $$("[data-panel]", scope).forEach((p) => (p.hidden = p.dataset.panel !== b.dataset.tab));
      tabs.dispatchEvent(new CustomEvent("tab:change", { detail: b.dataset.tab }));
    });
    // Navigation interne : retour visuel immédiat pendant le chargement de la page suivante
    document.addEventListener("click", (e) => {
      const a = e.target.closest("a[href]");
      if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      if (a.target && a.target !== "_self") return;
      if (a.hasAttribute("download") || a.origin !== location.origin) return;
      if (a.pathname === location.pathname && a.search === location.search) return;
      progress.start();
      document.body.classList.remove("sidebar-open");
    });
    // Retour arrière depuis le cache du navigateur : on remet la barre à zéro
    window.addEventListener("pageshow", () => progress.reset());
    applyChartDefaults();
  }

  /* ------------------------------------------------------------- Divers */
  function debounce(fn, ms = 250) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
  function data(id) {
    const el = document.getElementById(id);
    if (!el) return null;
    try { return JSON.parse(el.textContent); } catch (_) { return null; }
  }
  function emptyState({ iconName = "inbox", title, text = "", actionHtml = "" }) {
    return `<div class="empty"><div class="empty-icon">${icon(iconName)}</div><h3>${esc(title)}</h3>${text ? `<p>${esc(text)}</p>` : ""}${actionHtml}</div>`;
  }

  /* ------------------------------------------------- Rafraîchissement doux
     Recharge la page courante en arrière-plan et remplace seulement le contenu,
     les modales et le menu latéral, sans écran blanc ni perte de défilement.
     Les scripts de page sont ré-exécutés ; en cas de souci, rechargement classique. */
  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.onload = () => { s.remove(); resolve(); };
      s.onerror = reject;
      document.body.appendChild(s);
    });
  }
  let reloading = null;
  function softReload() {
    if (reloading) return reloading;
    reloading = (async () => {
      document.documentElement.classList.add("is-swapping");
      document.dispatchEvent(new CustomEvent("page:before-swap"));
      const scrollY = window.scrollY;
      const tabsState = $$("[data-tabs]").map((t, i) => {
        const a = $("[data-tab].active", t);
        return { key: t.id || i, tab: a && a.dataset.tab };
      });
      const openIds = openStack.filter((m) => m.id && m.closest("#page-modals")).map((m) => m.id);
      progress.start();
      try {
        const res = await fetch(location.href, { credentials: "same-origin", headers: { Accept: "text/html" } });
        if (!res.ok || res.redirected) throw new Error("reload");
        const doc = new DOMParser().parseFromString(await res.text(), "text/html");
        if (!$("#main", doc)) throw new Error("reload");
        const swap = () => {
          ["#main", "#page-modals", ".sidebar-scroll", ".sidebar-footer"].forEach((sel) => {
            const cur = $(sel), next = $(sel, doc);
            if (cur && next) cur.replaceWith(document.importNode(next, true));
          });
          $$('script[type="application/json"][id]', doc).forEach((s) => {
            const cur = document.getElementById(s.id);
            if (cur) cur.textContent = s.textContent;
          });
          const token = $('meta[name="csrf-token"]', doc);
          if (token) $('meta[name="csrf-token"]').content = token.content;
          openStack = openStack.filter((m) => document.body.contains(m));
          openIds.forEach((id) => {
            const m = document.getElementById(id);
            if (m) { m.classList.add("open"); m.setAttribute("aria-hidden", "false"); openStack.push(m); }
          });
          if (!openStack.length) document.body.style.overflow = "";
          restAll();
        };
        if (document.startViewTransition && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
          const vt = document.startViewTransition(swap);
          vt.ready.catch(() => {}); vt.finished.catch(() => {});
          await vt.updateCallbackDone;
        } else swap();
        if (window.Chart) Object.values(window.Chart.instances).forEach((c) => { if (!document.body.contains(c.canvas)) c.destroy(); });
        for (const s of $$('script[src*="/js/pages/"]', doc)) await loadScript(s.getAttribute("src"));
        $$("[data-tabs]").forEach((t, i) => {
          const saved = tabsState.find((x) => x.key === (t.id || i));
          const btn = saved && saved.tab && $(`[data-tab="${CSS.escape(saved.tab)}"]`, t);
          if (btn && !btn.classList.contains("active")) btn.click();
        });
        window.scrollTo(0, scrollY);
        document.dispatchEvent(new CustomEvent("page:refresh"));
      } catch (e) {
        location.reload();
      } finally {
        progress.done();
        reloading = null;
        setTimeout(() => document.documentElement.classList.remove("is-swapping"), 60);
      }
    })();
    return reloading;
  }

  window.UI = {
    $, $$, api, ApiError, icon, esc, fmt, toast, notifyError,
    openModal, closeModal, confirm: confirmDialog, prompt: promptDialog, askPin, bindPinInputs, withAdminPin,
    busy, action, copy, setTheme, toggleTheme, cssVar, chartColors, applyChartDefaults, debounce, data, emptyState,
    progress, softReload,
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initShell);
  else initShell();
})();
