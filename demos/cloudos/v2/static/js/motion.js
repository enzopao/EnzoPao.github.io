/* CloudOS · Animations d'interface
   - entrée en cascade des blocs à l'arrivée sur une page ;
   - apparition des blocs situés plus bas, au fil du défilement ;
   - onde au clic sur les boutons ;
   - mise en avant des éléments ajoutés après coup (nouvelle ligne, nouvelle carte) ;
   - compteurs des statistiques qui défilent jusqu'à leur valeur ;
   - aides : UI.animateOut(el), UI.pulse(el), UI.bump(el).
   Rien ne s'anime si l'utilisateur a demandé à réduire les animations. */
(function () {
  if (window.__cloudosMotion) return;
  window.__cloudosMotion = true;

  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  const root = document.documentElement;

  // Blocs animés à l'entrée. Les zones qui gèrent déjà leurs propres animations sont exclues.
  const BLOCKS = [
    ".page-header", ".card", ".stat", ".alert", ".empty", ".list-item",
    ".table tbody tr", ".springboard > *", ".app-grid > *", ".grid > *", ".m-hero",
  ].join(",");
  const OPT_OUT = "[data-no-motion], .recap, .board, .chess, .quiz-play, .modal, .dropdown-menu, .toasts";
  const NEW_ITEMS = ".list-item, .card, .table tbody tr, .file-item, .grid > *, .springboard > *";
  const RIPPLE_OUT = "[data-no-motion], .recap, .board, .chess";
  const OURS = new Set(["mIn", "mNew", "mRow", "mPanel", "mAlert", "mOut"]);
  const MAX_STAGGER = 14;

  const visible = (el) => {
    const r = el.getBoundingClientRect();
    return r.bottom > 0 && r.top < innerHeight && r.width > 0;
  };
  const hasOwnAnimation = (el) => {
    const name = getComputedStyle(el).animationName;
    return name && name !== "none" && !name.split(",").every((n) => OURS.has(n.trim()));
  };

  // ------------------------------------------------------------------ Entrée de page
  let io = null;
  function enter(scope) {
    if (reduce.matches || !scope) return;
    const picked = [];
    scope.querySelectorAll(BLOCKS).forEach((el) => {
      if (el.closest(OPT_OUT) || el.hidden || el.offsetParent === null) return;
      if (picked.some((p) => p.contains(el))) return;         // un seul niveau : pas de cascade imbriquée
      if (hasOwnAnimation(el)) return;
      picked.push(el);
    });

    let i = 0;
    const later = [];
    picked.forEach((el) => {
      if (visible(el)) {
        el.style.setProperty("--m-d", `${Math.min(i++, MAX_STAGGER) * 40}ms`);
        el.classList.add("m-in");
        el.addEventListener("animationend", () => { el.classList.remove("m-in"); el.style.removeProperty("--m-d"); }, { once: true });
      } else later.push(el);
    });

    if (!later.length || !("IntersectionObserver" in window)) return;
    io = io || new IntersectionObserver((entries) => {
      let k = 0;
      entries.forEach((en) => {
        if (!en.isIntersecting) return;
        const el = en.target;
        io.unobserve(el);
        el.style.setProperty("--m-d", `${Math.min(k++, 6) * 50}ms`);
        el.classList.remove("m-wait");
        el.classList.add("m-in");
        el.addEventListener("animationend", () => { el.classList.remove("m-in"); el.style.removeProperty("--m-d"); }, { once: true });
      });
    }, { rootMargin: "0px 0px -6% 0px", threshold: 0.04 });
    later.forEach((el) => { el.classList.add("m-wait"); io.observe(el); });
    // Filet de sécurité : rien ne doit rester caché (impression, onglet en arrière-plan…)
    setTimeout(() => later.forEach((el) => {
      if (el.classList.contains("m-wait") && visible(el)) { el.classList.remove("m-wait"); io.unobserve(el); }
    }), 4000);
  }

  // ------------------------------------------------------------------ Compteurs
  const NUM_RE = /^([^\d-]*)(-?[\d\s  ]+(?:[.,]\d+)?)(.*)$/;
  function countUp(scope) {
    if (reduce.matches) return;
    scope.querySelectorAll(".stat-value, [data-count-up]").forEach((el) => {
      if (el.closest(OPT_OUT) || el.children.length || el.dataset.mCounted) return;
      const m = (el.textContent || "").trim().match(NUM_RE);
      if (!m) return;
      const raw = m[2].replace(/[\s  ]/g, "");
      const decimals = (raw.split(/[.,]/)[1] || "").length;
      const target = parseFloat(raw.replace(",", "."));
      if (!isFinite(target) || Math.abs(target) < 2) return;
      const sep = /,/.test(raw) ? "," : ".";
      const grouped = /[\s  ]/.test(m[2].trim());
      const fmt = (v) => {
        let s = v.toFixed(decimals);
        let [int, dec] = s.split(".");
        if (grouped) int = int.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
        return m[1] + int + (dec ? sep + dec : "") + m[3];
      };
      el.dataset.mCounted = "1";
      const final = el.textContent;
      const start = performance.now();
      const dur = Math.min(1100, 500 + Math.log10(Math.abs(target) + 1) * 180);
      const step = (now) => {
        const t = Math.min(1, (now - start) / dur);
        const e = 1 - Math.pow(1 - t, 4);
        el.textContent = t < 1 ? fmt(target * e) : final;
        if (t < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  }

  // ------------------------------------------------------------------ Onde au clic
  document.addEventListener("pointerdown", (e) => {
    if (reduce.matches || e.button !== 0) return;
    const btn = e.target.closest(".btn");
    if (!btn || btn.disabled || btn.closest(RIPPLE_OUT)) return;
    const r = btn.getBoundingClientRect();
    const dot = document.createElement("span");
    dot.className = "m-ripple";
    dot.style.setProperty("--s", `${Math.max(r.width, r.height) * 2.2}px`);
    dot.style.setProperty("--x", `${e.clientX - r.left}px`);
    dot.style.setProperty("--y", `${e.clientY - r.top}px`);
    btn.classList.add("m-ripple-host");
    btn.appendChild(dot);
    setTimeout(() => {
      dot.remove();
      if (!btn.querySelector(".m-ripple")) btn.classList.remove("m-ripple-host");
    }, 650);
  }, { passive: true });

  // ------------------------------------------------------------------ Nouveaux éléments
  let ready = false;
  const mo = new MutationObserver((records) => {
    if (!ready || reduce.matches || root.classList.contains("is-swapping")) return;
    const added = [];
    for (const rec of records) {
      rec.addedNodes.forEach((n) => {
        if (n.nodeType !== 1 || n.classList.contains("m-ripple")) return;
        if (n.matches(NEW_ITEMS)) added.push(n);
      });
    }
    // Un rafraîchissement complet d'une liste (sondage régulier) n'est pas un ajout : on ne l'anime pas.
    if (!added.length || added.length > 3) return;
    added.forEach((n) => {
      if (n.closest(OPT_OUT) || hasOwnAnimation(n)) return;
      n.classList.add("m-new");
      n.addEventListener("animationend", () => n.classList.remove("m-new"), { once: true });
    });
  });

  // Après une mise à jour douce (UI.softReload) : seuls les éléments réellement nouveaux sont mis en avant.
  const sig = (el) => (el.dataset.id || el.getAttribute("data-search") || el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 120);
  let before = null;
  document.addEventListener("page:before-swap", () => {
    const main = document.getElementById("main");
    before = main ? new Set([...main.querySelectorAll(NEW_ITEMS)].map(sig)) : null;
  });
  document.addEventListener("page:refresh", () => {
    const main = document.getElementById("main");
    if (!before || !main || reduce.matches) return;
    const fresh = [...main.querySelectorAll(NEW_ITEMS)].filter((el) => !before.has(sig(el)) && !el.closest(OPT_OUT));
    before = null;
    if (!fresh.length || fresh.length > 4) return;
    const top = fresh.filter((el) => !fresh.some((o) => o !== el && o.contains(el)));
    top.forEach((el) => {
      el.classList.add("m-new");
      el.addEventListener("animationend", () => el.classList.remove("m-new"), { once: true });
    });
  });

  // ------------------------------------------------------------------ Aides publiques
  function animateOut(el, done) {
    if (!el) return Promise.resolve();
    return new Promise((resolve) => {
      const finish = () => { done ? done(el) : el.remove(); resolve(); };
      if (reduce.matches) return finish();
      el.classList.add("m-out");
      el.addEventListener("animationend", finish, { once: true });
      setTimeout(finish, 400);
    }).catch(() => {});
  }
  const replay = (cls) => (el) => {
    if (!el || reduce.matches) return;
    el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls);
    el.addEventListener("animationend", () => el.classList.remove(cls), { once: true });
  };
  if (window.UI) Object.assign(window.UI, { animateOut, pulse: replay("m-pulse"), bump: replay("m-bump") });

  // ------------------------------------------------------------------ Démarrage
  function start() {
    const main = document.getElementById("main") || document.querySelector(".login-box") || document.body;
    enter(main);
    countUp(main);
    mo.observe(document.body, { childList: true, subtree: true });
    setTimeout(() => (ready = true), 900);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();

})();
