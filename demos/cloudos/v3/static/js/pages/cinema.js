/* CinéVerse — vidéothèque personnelle et familiale */
(function () {
  const { $, $$, api, esc, icon, fmt, toast, notifyError, busy } = UI;
  const page = UI.data("page-data") || {};
  const me = page.me;
  const all = page.all && typeof page.all === "object" ? page.all : {};
  if (!Array.isArray(all[me])) all[me] = [];
  const platforms = Array.isArray(page.platforms) ? page.platforms : [];

  const GENRES = ["Action", "Animation", "Aventure", "Biopic", "Comédie", "Comédie dramatique", "Comédie musicale", "Documentaire", "Drame",
    "Espionnage", "Famille", "Fantastique", "Guerre", "Héros", "Historique", "Horreur", "Policier", "Romance", "Sci-Fi", "Sport", "Thriller", "Western", "Autre"];
  const PER_SHELF = 12;
  const TONES = [["#1E3A8A", "#7C3AED"], ["#7F1D1D", "#EA580C"], ["#064E3B", "#0891B2"], ["#4C1D95", "#DB2777"], ["#0F172A", "#475569"], ["#713F12", "#CA8A04"], ["#134E4A", "#16A34A"]];

  // ------------------------------------------------------------ Normalisation (données historiques hétérogènes)
  function pick(obj, keys) {
    const ks = Object.keys(obj || {});
    for (const k of keys) {
      const found = ks.find((x) => x.toLowerCase() === k);
      if (found !== undefined && obj[found] !== null && obj[found] !== "") return obj[found];
    }
    return null;
  }
  const parseRating = (r) => { const n = parseFloat(String(r ?? "").replace(",", ".")); return isNaN(n) ? null : n; };
  function sagaAverage(list) {
    const vals = (list || []).map((s) => parseRating(pick(s, ["rating", "note", "score"]))).filter((v) => v !== null);
    return vals.length ? (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1) : "";
  }
  function normalize(m) {
    const raw = String(pick(m, ["status", "statut", "etat"]) || "À voir").toLowerCase();
    const status = raw.includes("cours") ? "En cours" : raw.includes("vu") && !raw.includes("voir") ? "Déjà Vu" : raw.includes("déjà") ? "Déjà Vu" : "À voir";
    const sagaFlag = pick(m, ["is_saga", "saga"]);
    const isSaga = sagaFlag === true || String(sagaFlag).toLowerCase() === "true";
    const sagas = (pick(m, ["sagas", "saga_details"]) || []).map((s) => ({
      name: s.name || "", rating: status === "À voir" ? "" : s.rating ?? "",
      ...(typeof s.poster === "string" ? { poster: s.poster } : {}), // "" : cherchée, introuvable
    }));
    let rating = pick(m, ["rating", "note", "score"]) ?? "";
    if (status === "À voir") rating = "";
    else if (isSaga && sagas.length) rating = sagaAverage(sagas) || rating;
    const genre = String(pick(m, ["genre", "category", "categorie"]) || "Autre").replace(/^[^\p{L}]+/u, "").trim() || "Autre";
    return {
      id: pick(m, ["id"]) ?? Date.now() + Math.floor(Math.random() * 1000),
      title: String(pick(m, ["title", "name", "titre", "nom"]) || "Titre inconnu"),
      type: pick(m, ["type", "format"]) || "Film",
      genre, status, rating: String(rating), isSaga, sagas,
      poster: String(pick(m, ["poster", "poster_url", "affiche", "image", "url"]) || "").trim(),
      scary: pick(m, ["scary_level", "peur", "niveau_peur"]) ?? "",
      gore: pick(m, ["gore_level", "gore", "niveau_gore"]) ?? "",
      platform: pick(m, ["platform", "plateforme"]) || "",
      addedAt: pick(m, ["added_at"]) || "",
      watchedAt: pick(m, ["watched_at"]) || "",
    };
  }
  const toStored = (m) => ({
    id: m.id, title: m.title, type: m.type, genre: m.genre, poster: m.poster, stream_link: "", status: m.status, rating: m.rating,
    scary_level: m.scary, gore_level: m.gore, is_saga: m.isSaga, sagas: m.sagas, platform: m.platform || "-",
    ...(m.addedAt ? { added_at: m.addedAt } : {}), ...(m.watchedAt ? { watched_at: m.watchedAt } : {}),
  });

  // ------------------------------------------------------------ État
  let profile = "";          // "" = ma collection
  let movies = all[me].map(normalize);
  let cat = "biblio";
  let typeFilter = "all";
  let sortMode = "genre";
  const pages = {};
  const readOnly = () => profile !== "";

  // Profils de la famille
  Object.keys(all).filter((u) => u !== me && (me === "test" || u !== "test") && (all[u] || []).length).sort()
    .forEach((u) => $("#profile").insertAdjacentHTML("beforeend", `<option value="${esc(u)}">Collection de ${esc(u)}</option>`));
  if ($("#profile").options.length === 1) $("#profile").closest(".input-wrap").hidden = true;

  $("#m-genre").innerHTML = GENRES.map((g) => `<option>${esc(g)}</option>`).join("");

  // ------------------------------------------------------------ Affiches
  function tone(title) {
    let h = 0;
    for (const c of title) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return TONES[h % TONES.length];
  }
  function fallbackArt(m) {
    const [a, b] = tone(m.title);
    return `<div class="fallback-art" style="background:linear-gradient(160deg, ${a}, ${b})">${icon("film")}<span>${esc(m.title)}</span></div>`;
  }
  const isUrl = (u) => /^https?:\/\//i.test(String(u || ""));
  // ------------------------------------------------------------ Vu / À voir
  // Un épisode ou une saison noté « ? » n'est pas encore vu : l'œuvre apparaît aussi dans « À voir ».
  // Elle reste dans la bibliothèque dès qu'au moins un épisode est vu (noté, ou laissé sans note).
  const isQ = (r) => String(r ?? "").trim() === "?";
  const leftToSee = (m) => (m.status !== "À voir" && m.isSaga ? m.sagas.filter((s) => isQ(s.rating)) : []);
  function inSeen(m) {
    if (m.status === "À voir") return false;
    return m.isSaga && m.sagas.length ? m.sagas.some((s) => !isQ(s.rating)) : !isQ(m.rating);
  }
  function inTodo(m) {
    if (m.status === "À voir") return true;
    return m.isSaga && m.sagas.length ? m.sagas.some((s) => isQ(s.rating)) : isQ(m.rating);
  }
  const todoView = (m) => cat === "avoir" && leftToSee(m).length > 0;

  // ------------------------------------------------------------ Combien d'œuvres dans une fiche ?
  // Chaque film d'une saga compte pour une œuvre (avec sa note) ; les saisons d'une série forment une seule œuvre.
  // Une saga est une série quand la plupart de ses entrées s'appellent « Saison N » (quel que soit son type).
  const SEASON_RE = /^\s*(saison|season|s)\s*\d/i;
  const filmSaga = (m) => m.isSaga && m.sagas.length > 0 && m.sagas.filter((s) => SEASON_RE.test(s.name)).length * 2 < m.sagas.length;
  const plain = (t) => String(t).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  /** Nom d'un film de saga, complété par celui de la saga s'il ne le contient pas (« Harry Potter : Chambre des secrets »). */
  const workTitle = (m, s) => { const n = s.name.trim(); return !n ? m.title : plain(n).includes(plain(m.title)) ? n : `${m.title.trim()} : ${n}`; };
  /** Œuvres vues que représente une fiche : [{ m, title, r (note ou null), poster }]. */
  function seenWorks(m) {
    if (!inSeen(m)) return [];
    if (!filmSaga(m)) return [{ m, title: m.title, r: parseRating(m.rating), poster: "" }];
    return m.sagas.filter((s) => !isQ(s.rating)).map((s) => ({ m, title: workTitle(m, s), r: parseRating(s.rating), poster: isUrl(s.poster) ? s.poster : "" }));
  }
  /** Nombre d'œuvres encore à voir dans une fiche. */
  function todoCount(m) {
    if (!inTodo(m)) return 0;
    if (!filmSaga(m)) return 1;
    return m.status === "À voir" ? m.sagas.length : m.sagas.filter((s) => isQ(s.rating)).length;
  }
  const countIn = (m, tab) => (tab === "avoir" ? todoCount(m) : seenWorks(m).length);
  const sum = (list, f) => list.reduce((t, x) => t + f(x), 0);

  /** Images d'une œuvre : l'affiche principale, puis celle de chaque épisode ou saison (sans doublon).
   *  todo : seulement les épisodes encore à voir (s'ils ont une affiche). */
  function slides(m, todo = false) {
    const out = [], seen = new Set();
    const add = (url, label) => { if (isUrl(url) && !seen.has(url)) { seen.add(url); out.push({ url, label }); } };
    if (todo) {
      leftToSee(m).forEach((s) => add(s.poster, s.name));
      if (out.length) return out;
    }
    add(m.poster, m.title);
    if (m.isSaga) m.sagas.forEach((s) => add(s.poster, s.name));
    return out;
  }
  function workArt(w) {
    return w.poster ? `<img src="${esc(w.poster)}" alt="" loading="lazy" referrerpolicy="no-referrer" data-fallback>` : art(w.m);
  }
  function art(m, eager = false, todo = false) {
    const first = slides(m, todo)[0];
    return first
      ? `<img src="${esc(first.url)}" alt="" ${eager ? 'decoding="async"' : 'loading="lazy"'} referrerpolicy="no-referrer" data-fallback>`
      : fallbackArt(m);
  }

  // ------------------------------------------------------------ Diaporama des sagas (une image toutes les 15 s)
  const ROTATE_MS = 15000;
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  const rot = { cards: new Map(), timer: null, io: null, detail: null };
  /** Fond-enchaîné vers l'image n° next d'un diaporama ; l'image est chargée avant d'apparaître. */
  function advance(holder, st, next, done) {
    if (!holder || st.busy || !st.list.length) return;
    next = ((next % st.list.length) + st.list.length) % st.list.length;
    const slide = st.list[next];
    st.busy = true;
    const img = new Image();
    img.alt = ""; img.decoding = "async"; img.referrerPolicy = "no-referrer"; img.className = "cv-slide"; // « .slide » est déjà pris par le bilan annuel (cinema-recap.css)
    img.onload = () => {
      st.busy = false;
      if (!holder.isConnected) return;
      const old = [...holder.children].filter((c) => c.matches("img, .fallback-art"));
      holder.insertBefore(img, holder.querySelector(".rating, .flag, .slide-meta"));
      const show = () => img.classList.add("is-in");
      if (calm.matches) show(); else requestAnimationFrame(() => requestAnimationFrame(show));
      setTimeout(() => old.forEach((o) => o.remove()), calm.matches ? 0 : 900);
      st.idx = next;
      st.due = Date.now() + ROTATE_MS;
      if (done) done(next);
    };
    img.onerror = () => { // image disparue : retirée du diaporama
      st.busy = false;
      st.list.splice(next, 1);
      if (st.idx >= next && st.idx > 0) st.idx--;
      st.due = Date.now() + 1000;
      if (done) done(st.idx, true);
    };
    img.src = slide.url;
  }
  function tick() {
    if (document.hidden) return;
    const now = Date.now();
    if (!calm.matches) {
      rot.cards.forEach((st, card) => {
        if (!card.isConnected) { rot.cards.delete(card); return; }
        if (st.visible && !st.busy && now >= st.due && st.list.length > 1) advance($(".art", card), st, st.idx + 1);
      });
    }
    const d = rot.detail;
    if (d && d.list.length > 1 && !d.busy && now >= d.due && $("#detailModal").classList.contains("open") && !calm.matches) detailGo(d.idx + 1);
  }
  function startTimer() { if (!rot.timer) rot.timer = setInterval(tick, 1000); }
  /** Après chaque affichage des étagères : un diaporama par affiche de saga qui a plusieurs images. */
  function setupCards() {
    rot.cards.clear();
    if (rot.io) rot.io.disconnect();
    if (!("IntersectionObserver" in window)) return;
    rot.io = new IntersectionObserver((entries) => entries.forEach((en) => {
      const st = rot.cards.get(en.target);
      if (st) st.visible = en.isIntersecting;
    }), { rootMargin: "80px" });
    const byId = new Map(movies.map((m) => [String(m.id), m]));
    let k = 0;
    $$("#shelves .poster").forEach((card) => {
      const m = byId.get(card.dataset.id);
      const list = m ? slides(m, todoView(m)) : [];
      if (list.length < 2) return;
      // départs décalés : les affiches ne changent pas toutes à la même seconde
      rot.cards.set(card, { list, idx: 0, due: Date.now() + ROTATE_MS + (k++ % 8) * 1600, visible: false, busy: false });
      rot.io.observe(card);
    });
    if (rot.cards.size) startTimer();
  }
  /** Une saga vient de recevoir ses affiches : son affiche se met à jour sans redessiner l'étagère. */
  function refreshCard(m) {
    $$(`#shelves .poster[data-id="${CSS.escape(String(m.id))}"]`).forEach((card) => {
      const list = slides(m, todoView(m));
      const holder = $(".art", card);
      if (!list.length || !holder) return;
      const prev = rot.cards.get(card);
      const st = { list, idx: 0, due: Date.now() + ROTATE_MS, visible: prev ? prev.visible : true, busy: false };
      if (list.length > 1) {
        rot.cards.set(card, st);
        if (rot.io && !prev) rot.io.observe(card);
        startTimer();
      }
      if ($(".fallback-art", holder)) advance(holder, st, 0); // pas d'affiche principale : la première trouvée
    });
  }
  document.addEventListener("page:before-swap", () => { // rafraîchissement doux : ce script sera relancé
    clearInterval(rot.timer); rot.timer = null;
    if (rot.io) rot.io.disconnect();
    rot.cards.clear();
    fill.stopped = true;
  }, { once: true });
  // Remplace les affiches cassées par la vignette générée
  document.addEventListener("error", (e) => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement) || !img.hasAttribute("data-fallback")) return;
    const holder = img.closest("[data-id]") || img.closest(".detail-poster");
    const m = holder && holder.dataset.id ? movies.find((x) => String(x.id) === holder.dataset.id) : current;
    img.outerHTML = m ? fallbackArt(m) : "";
  }, true);

  function ratingLabel(m) {
    if (m.status === "À voir") return "";
    if (m.rating.trim() === "?") return "?";
    const r = parseRating(m.rating);
    return r === null ? "" : fmt.number(r, r % 1 ? 1 : 0);
  }

  // ------------------------------------------------------------ Statistiques
  function renderStats() {
    const seen = movies.filter(inSeen);
    const todo = movies.filter(inTodo);
    const started = todo.filter((m) => leftToSee(m).length).length; // sagas vues en partie
    const works = seen.flatMap(seenWorks);
    const nSeen = works.length, nTodo = sum(todo, todoCount);
    const rated = works.map((w) => w.r).filter((r) => r !== null);
    const byType = (list) => ["Film", "Série", "Animé"].map((t) => [t, list.filter((w) => w.m.type === t).length]).filter(([, n]) => n);
    $("#st-seen").textContent = nSeen;
    $("#st-seen-meta").textContent = byType(works).map(([t, n]) => `${n} ${t.toLowerCase()}${n > 1 ? "s" : ""}`).join(" · ") || "Rien pour l'instant";
    $("#st-todo").textContent = nTodo;
    $("#st-todo-meta").textContent = !nTodo ? "Liste vide" : started ? `dont ${started} saga${started > 1 ? "s" : ""} à finir` : "dans la liste d'envies";
    $("#st-avg").innerHTML = rated.length ? `${fmt.number(rated.reduce((a, b) => a + b, 0) / rated.length, 1)}<small> / 10</small>` : "—";
    $("#st-avg-meta").textContent = rated.length ? `sur ${rated.length} œuvre${rated.length > 1 ? "s" : ""} notée${rated.length > 1 ? "s" : ""}` : "Aucune note";
    const counts = {};
    works.forEach((w) => (counts[w.m.genre] = (counts[w.m.genre] || 0) + 1));
    const fav = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    $("#st-genre").textContent = fav ? fav[0] : "—";
    $("#st-genre-meta").textContent = fav ? `${fav[1]} œuvre${fav[1] > 1 ? "s" : ""} vue${fav[1] > 1 ? "s" : ""}` : " ";
    $("#c-biblio").textContent = nSeen;
    $("#c-avoir").textContent = nTodo;
    $("#subtitle").textContent = readOnly() ? `Collection de ${profile} · consultation seule` : "Votre vidéothèque : films, séries et animés vus ou à voir.";
    $("#add").hidden = readOnly();
  }

  // ------------------------------------------------------------ Étagères
  function sortByRating(a, b) {
    const ra = parseRating(a.rating) ?? -1, rb = parseRating(b.rating) ?? -1;
    return rb - ra || String(b.id).localeCompare(String(a.id), undefined, { numeric: true });
  }

  function posterCard(m) {
    const left = cat === "avoir" ? leftToSee(m) : []; // saga entamée, vue depuis « À voir »
    const r = cat === "avoir" ? "" : ratingLabel(m); // pas de note sur l'étagère « À voir »
    const flags = [];
    if (m.status === "En cours") flags.push(`<span class="live">En cours</span>`);
    if (left.length) flags.push(`<span class="todo">${left.length}/${m.sagas.length} à voir</span>`);
    else if (m.isSaga) flags.push(`<span>Saga · ${m.sagas.length}</span>`);
    const meta = left.length
      ? `Reste : ${left.map((s) => esc(s.name)).join(", ")}`
      : `${esc(m.type)} · ${esc(m.genre)}${m.platform && m.platform !== "-" ? " · " + esc(m.platform) : ""}`;
    return `<button class="poster" data-id="${esc(String(m.id))}" type="button">
      <div class="art">${art(m, false, left.length > 0)}${r ? `<span class="rating">${icon("star")}${esc(r)}</span>` : ""}${flags.length ? `<div class="flag">${flags.join("")}</div>` : ""}</div>
      <div class="t" title="${esc(m.title)}">${esc(m.title)}</div>
      <div class="m"${left.length ? ` title="${meta}"` : ""}>${meta}</div>
    </button>`;
  }

  function shelf(key, title, list, row = false) {
    const n = sum(list, (m) => countIn(m, cat)); // œuvres : chaque film d'une saga compte
    if (row) {
      return `<section class="shelf"><div class="shelf-head"><h2>${esc(title)}</h2><span class="count">${n}</span></div>
        <div class="posters row-scroll">${list.map(posterCard).join("")}</div></section>`;
    }
    const shown = (pages[key] || 1) * PER_SHELF;
    const rest = list.length - shown;
    return `<section class="shelf"><div class="shelf-head"><h2>${esc(title)}</h2><span class="count">${n}</span></div>
      <div class="posters">${list.slice(0, shown).map(posterCard).join("")}</div>
      ${rest > 0 ? `<button class="btn btn-sm more-btn" data-more="${esc(key)}">${icon("chevron-down", "icon-sm")}Afficher ${Math.min(rest, PER_SHELF)} de plus <span class="text-subtle">(${rest} restants)</span></button>` : ""}</section>`;
  }

  function render() {
    renderStats();
    const genres = [...new Set(movies.map((m) => m.genre))].sort((a, b) => a.localeCompare(b, "fr"));
    const g = $("#genre").value;
    $("#genre").innerHTML = `<option value="all">Tous les genres</option>` + genres.map((x) => `<option${x === g ? " selected" : ""}>${esc(x)}</option>`).join("");

    const q = $("#search").value.trim().toLowerCase();
    const list = movies
      .filter((m) => (cat === "biblio" ? inSeen(m) : inTodo(m)))
      .filter((m) => typeFilter === "all" || m.type === typeFilter)
      .filter((m) => $("#genre").value === "all" || m.genre === $("#genre").value)
      .filter((m) => !q || m.title.toLowerCase().includes(q));

    const host = $("#shelves");
    if (!list.length) {
      setupCards();
      const filtered = q || typeFilter !== "all" || $("#genre").value !== "all";
      host.innerHTML = `<div class="card">${UI.emptyState(filtered
        ? { iconName: "search", title: "Aucun résultat", text: "Modifiez la recherche ou les filtres." }
        : cat === "biblio"
          ? { iconName: "popcorn", title: readOnly() ? "Rien à afficher" : "Votre bibliothèque est vide", text: readOnly() ? "Cette collection ne contient pas encore d'œuvre vue." : "Ajoutez les films et séries que vous avez vus pour garder une trace de vos notes.", actionHtml: readOnly() ? "" : `<button class="btn btn-primary btn-sm" data-add>${icon("plus", "icon-sm")}Ajouter une œuvre</button>` }
          : { iconName: "clock", title: "Rien à voir pour l'instant", text: readOnly() ? "" : "Notez ici les œuvres que vous voulez regarder plus tard.", actionHtml: readOnly() ? "" : `<button class="btn btn-primary btn-sm" data-add>${icon("plus", "icon-sm")}Ajouter à la liste</button>` })}</div>`;
      return;
    }
    if (sortMode === "genre") {
      const byGenre = [...new Set(list.map((m) => m.genre))].sort((a, b) => a.localeCompare(b, "fr"));
      host.innerHTML = byGenre.map((gn) => shelf(gn, gn, list.filter((m) => m.genre === gn).sort(sortByRating), true)).join("");
    } else if (sortMode === "rating") {
      host.innerHTML = shelf("_rating", "Meilleures notes", [...list].sort(sortByRating));
    } else {
      host.innerHTML = shelf("_recent", "Ajouts récents", [...list].sort((a, b) => String(b.id).localeCompare(String(a.id), undefined, { numeric: true })));
    }
    setupCards();
  }

  // ------------------------------------------------------------ Filtres
  $("#cine-tabs").addEventListener("click", (e) => {
    const b = e.target.closest("[data-cat]");
    if (!b) return;
    cat = b.dataset.cat;
    $$("#cine-tabs [data-cat]").forEach((x) => x.classList.toggle("active", x === b));
    Object.keys(pages).forEach((k) => delete pages[k]);
    render();
  });
  $("#type-filter").addEventListener("click", (e) => {
    const b = e.target.closest("[data-type]");
    if (!b) return;
    typeFilter = b.dataset.type;
    $$("#type-filter button").forEach((x) => x.classList.toggle("active", x === b));
    render();
  });
  $("#sort").addEventListener("click", (e) => {
    const b = e.target.closest("[data-sort]");
    if (!b) return;
    sortMode = b.dataset.sort;
    $$("#sort button").forEach((x) => x.classList.toggle("active", x === b));
    render();
  });
  $("#genre").addEventListener("change", render);
  $("#search").addEventListener("input", UI.debounce(render, 120));
  $("#profile").addEventListener("change", (e) => {
    profile = e.target.value;
    movies = (profile ? all[profile] || [] : all[me]).map(normalize);
    Object.keys(pages).forEach((k) => delete pages[k]);
    render();
  });
  $("#shelves").addEventListener("click", (e) => {
    const more = e.target.closest("[data-more]");
    if (more) { pages[more.dataset.more] = (pages[more.dataset.more] || 1) + 1; return render(); }
    if (e.target.closest("[data-add]")) return openForm();
    const card = e.target.closest(".poster");
    if (card) openDetail(movies.find((m) => String(m.id) === card.dataset.id));
  });

  // ------------------------------------------------------------ Détails
  let current = null;
  const levels = (n, cls = "") => {
    const v = Math.max(0, Math.min(5, parseInt(n, 10) || 0));
    return `<span class="levels ${cls}">${Array.from({ length: 5 }, (_, i) => `<i class="${i < v ? "on" : ""}"></i>`).join("")}</span> <span class="text-sm text-muted">${v}/5</span>`;
  };

  // Index « titre → œuvre » par liste, calculé une fois : les listes sont remplacées (jamais modifiées sur place) à chaque enregistrement
  const titleIndexes = new WeakMap();
  function byTitle(list) {
    if (!Array.isArray(list)) return new Map();
    let idx = titleIndexes.get(list);
    if (!idx) {
      idx = new Map();
      list.forEach((x) => { const n = normalize(x), k = n.title.toLowerCase(); if (!idx.has(k)) idx.set(k, n); });
      titleIndexes.set(list, idx);
    }
    return idx;
  }

  function detailPoster(m) {
    const list = slides(m);
    // ouverte depuis « À voir » : on commence par le prochain épisode à voir
    const next = todoView(m) ? leftToSee(m).find((s) => isUrl(s.poster)) : null;
    const start = next ? Math.max(0, list.findIndex((s) => s.url === next.poster)) : 0;
    $("#d-poster").innerHTML = (list.length
      ? `<img src="${esc(list[start].url)}" alt="" decoding="async" referrerpolicy="no-referrer" data-fallback>`
      : fallbackArt(m)) + (list.length > 1
      ? `<div class="slide-meta"><span class="slide-cap" id="d-cap">${esc(list[start].label)}</span>
          <span class="slide-dots" id="d-dots">${list.map((s, i) => `<button type="button" data-slide="${i}" class="${i === start ? "on" : ""}" aria-label="${esc(s.label)}"></button>`).join("")}</span></div>`
      : "");
    rot.detail = list.length > 1 ? { list, idx: start, due: Date.now() + ROTATE_MS, busy: false, id: String(m.id) } : null;
    if (rot.detail) startTimer();
    markEpisode();
  }
  function markEpisode() {
    const d = rot.detail;
    const shown = d ? d.list[d.idx] : null;
    $$("#d-saga .saga-list .row").forEach((r) => r.classList.toggle("showing", !!shown && r.dataset.url === shown.url));
    if (!d) return;
    $("#d-cap") && ($("#d-cap").textContent = shown ? shown.label : "");
    $$("#d-dots button").forEach((b, i) => b.classList.toggle("on", i === d.idx));
  }
  function detailGo(i) {
    const d = rot.detail;
    if (!d) return;
    advance($("#d-poster"), d, i, (idx, failed) => {
      if (failed) { // une image en moins : points recalculés
        $("#d-dots") && ($("#d-dots").innerHTML = d.list.map((s, j) => `<button type="button" data-slide="${j}" aria-label="${esc(s.label)}"></button>`).join(""));
        if (d.list.length < 2) $(".slide-meta", $("#d-poster"))?.remove();
      }
      markEpisode();
    });
  }
  $("#d-poster").addEventListener("click", (e) => {
    const b = e.target.closest("[data-slide]");
    if (b && rot.detail) detailGo(Number(b.dataset.slide));
  });
  $("#d-saga").addEventListener("click", (e) => {
    const row = e.target.closest(".row[data-url]");
    const d = rot.detail;
    if (!row || !d) return;
    const i = d.list.findIndex((s) => s.url === row.dataset.url);
    if (i >= 0 && i !== d.idx) detailGo(i);
  });

  function renderSaga(m) {
    $("#d-saga").innerHTML = m.isSaga && m.sagas.length
      ? `<h4 class="section-label mt-6">${m.sagas.every((s) => /^\s*(saison|season|s)\s*\d/i.test(s.name)) ? "Saisons" : "Épisodes de la saga"}</h4><div class="saga-list">${m.sagas.map((s) => {
        const sr = parseRating(s.rating);
        const thumb = isUrl(s.poster) ? `<img class="ep-thumb" src="${esc(s.poster)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<span class="ep-thumb none">${icon("film", "icon-sm")}</span>`;
        return `<div class="row"${isUrl(s.poster) ? ` data-url="${esc(s.poster)}"` : ""}><span class="ep-name">${thumb}<span>${esc(s.name)}</span></span><strong>${m.status === "À voir" ? "—" : isQ(s.rating) ? `<span class="badge badge-info">À voir</span>` : sr === null ? "—" : fmt.number(sr, sr % 1 ? 1 : 0)}</strong></div>`;
      }).join("")}</div>` : "";
  }

  function openDetail(m) {
    if (!m) return;
    current = m;
    $("#detailModal-title").textContent = m.title;
    const statusBadge = m.status === "À voir" ? "badge-info" : m.status === "En cours" ? "badge-warning" : "badge-success";
    $("#d-badges").innerHTML = `<span class="badge ${statusBadge}">${esc(m.status === "Déjà Vu" ? "Déjà vu" : m.status)}</span><span class="badge">${esc(m.type)}</span><span class="badge">${esc(m.genre)}</span>${m.isSaga ? `<span class="badge badge-accent">Saga</span>` : ""}${leftToSee(m).length ? `<span class="badge badge-info">${leftToSee(m).length} à voir</span>` : ""}`;
    const r = ratingLabel(m);
    $("#d-rating").className = "detail-rating" + (r ? "" : " none");
    $("#d-rating").innerHTML = r ? `${icon("star")}${esc(r)}<small>/ 10</small>` : m.status === "À voir" ? "Pas encore vu" : "Pas encore noté";
    const kv = [];
    if (m.platform && m.platform !== "-") kv.push(["Plateforme", esc(m.platform)]);
    if (m.genre === "Horreur" && String(m.scary).trim() !== "") kv.push(["Peur", levels(m.scary)]);
    if (m.genre === "Horreur" && String(m.gore).trim() !== "") kv.push(["Gore", levels(m.gore, "gore")]);
    if (/^https?:\/\//i.test(m.poster)) kv.push(["Affiche", `<a href="${esc(m.poster)}" target="_blank" rel="noopener noreferrer" class="row-sm">Ouvrir ${icon("external-link", "icon-sm")}</a>`]);
    $("#d-kv").innerHTML = kv.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("");
    renderSaga(m);
    // Notes des autres membres
    const notes = Object.keys(all).filter((u) => u !== me && u !== profile && (me === "test" || u !== "test")).map((u) => {
      const found = byTitle(all[u]).get(m.title.toLowerCase());
      const score = found ? parseRating(found.rating) : null;
      return score === null ? null : [u, score];
    }).filter(Boolean);
    if (profile) {
      const mine = byTitle(all[me]).get(m.title.toLowerCase());
      if (mine && parseRating(mine.rating) !== null) notes.unshift(["Vous", parseRating(mine.rating)]);
    }
    $("#d-community").innerHTML = notes.length
      ? notes.map(([u, s]) => `<div class="who"><span class="avatar">${esc(fmt.initials(u))}</span>${esc(u)}<span class="score">${icon("star", "icon-sm")} ${fmt.number(s, s % 1 ? 1 : 0)}</span></div>`).join("")
      : `<p class="text-sm text-subtle">Personne d'autre n'a encore noté cette œuvre.</p>`;
    $("#d-actions").querySelectorAll("#d-delete, #d-edit").forEach((b) => (b.hidden = readOnly()));
    detailPoster(m);
    UI.openModal("detailModal");
    if (needsPosters(m)) fetchPosters(m, true);
  }

  // ------------------------------------------------------------ Affiches des épisodes (TMDB, en arrière-plan)
  // Une saga dont des épisodes n'ont pas encore été cherchés est envoyée au serveur, une à la fois.
  // Pour votre collection, le serveur enregistre les affiches trouvées dans la fiche ; celle d'un autre membre est seulement lue.
  const fill = { queue: [], running: false, stopped: false, done: new Set() };
  const needsPosters = (m) => !!m && m.isSaga && m.sagas.some((s) => typeof s.poster !== "string" && s.name.trim());
  function fetchPosters(m, priority = false) {
    const owner = profile || "";
    const key = `${owner}|${m.id}`;
    if (fill.stopped || fill.done.has(key)) return;
    fill.queue = fill.queue.filter((j) => j.key !== key);
    const job = { key, id: m.id, owner };
    if (priority) fill.queue.unshift(job); else fill.queue.push(job);
    runFill();
  }
  async function runFill() {
    if (fill.running) return;
    fill.running = true;
    while (fill.queue.length && !fill.stopped) {
      const job = fill.queue.shift();
      if (fill.done.has(job.key)) continue;
      fill.done.add(job.key);
      try {
        const r = await api("/api/cinema/saga-posters", { silent: true, body: { id: job.id, ...(job.owner ? { owner: job.owner } : {}) } });
        applyPosters(job, Array.isArray(r.posters) ? r.posters : [], Array.isArray(r.names) ? r.names : []);
      } catch (e) {
        fill.stopped = true; // clé TMDB absente, réseau ou serveur indisponible : nouvel essai à la prochaine visite
      }
    }
    fill.running = false;
  }
  function applyPosters(job, posters, names) {
    const stored = ((job.owner ? all[job.owner] : all[me]) || []).find((x) => String(pick(x, ["id"])) === String(job.id));
    const eps = stored && pick(stored, ["sagas", "saga_details"]);
    if (!Array.isArray(eps)) return;
    let changed = false;
    posters.forEach((url, i) => {
      const ep = eps[i];
      if (typeof url === "string" && ep && typeof ep === "object" && typeof ep.poster !== "string"
          && String(ep.name || "").trim() === String(names[i] ?? "").trim()) { ep.poster = url; changed = true; }
    });
    if (!changed || (job.owner || "") !== profile) return;
    const i = movies.findIndex((x) => String(x.id) === String(job.id));
    if (i < 0) return;
    movies[i] = normalize(stored);
    refreshCard(movies[i]);
    if (current && String(current.id) === String(job.id) && $("#detailModal").classList.contains("open")) {
      current = movies[i];
      renderSaga(current);
      detailPoster(current);
    }
  }
  $("#detailModal").addEventListener("modal:close", () => { rot.detail = null; });
  $("#d-edit").addEventListener("click", () => { UI.closeModal("detailModal"); openForm(current); });
  $("#d-delete").addEventListener("click", async () => {
    if (!current) return;
    if (!(await UI.confirm({ title: `Supprimer « ${current.title} » ?`, message: "L'œuvre sera retirée de votre collection.", confirmText: "Supprimer", danger: true }))) return;
    try {
      await api(`/api/cinema/delete/${encodeURIComponent(current.id)}`, { body: {} });
      all[me] = all[me].filter((x) => String(pick(x, ["id"])) !== String(current.id));
      movies = all[me].map(normalize);
      UI.closeModal("detailModal");
      toast("Œuvre supprimée.");
      render();
    } catch (e) { notifyError(e); }
  });

  // ------------------------------------------------------------ Formulaire
  function preview() {
    const url = $("#m-poster").value.trim();
    const box = $("#m-preview");
    if (/^https?:\/\//i.test(url)) {
      box.classList.add("has-img");
      box.innerHTML = `<img src="${esc(url)}" alt="" referrerpolicy="no-referrer">`;
      $("img", box).onerror = () => { box.classList.remove("has-img"); box.innerHTML = icon("alert-circle") + "<span>Image introuvable</span>"; };
    } else {
      box.classList.remove("has-img");
      box.innerHTML = icon("image") + "<span>Aperçu de l'affiche</span>";
    }
  }
  function syncForm() {
    const todo = $("#m-status").value === "À voir";
    const saga = $("#m-saga").checked;
    $("#m-rating").disabled = todo || saga;
    $("#m-rating").placeholder = saga ? "Moyenne des épisodes" : todo ? "Pas encore vu" : "8,5";
    if (todo || saga) $("#m-rating").value = "";
    $$("[data-horror]").forEach((f) => (f.hidden = $("#m-genre").value !== "Horreur"));
    $("#m-saga-editor").hidden = !saga;
    $$("#m-saga-list .s-rating").forEach((i) => { i.disabled = todo; if (todo) i.value = ""; });
  }
  const thumbHtml = (url) => (isUrl(url) ? `<img src="${esc(url)}" alt="" referrerpolicy="no-referrer">` : icon("image", "icon-sm"));
  function addEpisode(name = "", rating = "", poster) {
    const known = typeof poster === "string";
    $("#m-saga-list").insertAdjacentHTML("beforeend", `<div class="saga-item" data-name="${esc(name)}"${known ? ` data-poster="${esc(poster)}"` : ""}>
      <button type="button" class="s-thumb" data-thumb title="Affiche de l'épisode" aria-label="Affiche de l'épisode">${thumbHtml(poster)}</button>
      <input class="input input-sm s-name" placeholder="Titre de l'épisode ou « Saison 2 »" value="${esc(name)}">
      <input class="input input-sm s-rating" inputmode="decimal" placeholder="Note ou ?" title="« ? » : pas encore vu, l'épisode apparaît dans « À voir »" value="${esc(String(rating).replace(".", ","))}">
      <button type="button" class="btn btn-ghost btn-icon btn-sm" data-remove title="Retirer">${icon("x", "icon-sm")}</button>
      <input class="input input-sm s-poster" type="url" placeholder="Lien de l'affiche (vide : recherche automatique)" value="${isUrl(poster) ? esc(poster) : ""}" hidden></div>`);
    syncForm();
  }
  $("#m-saga-list").addEventListener("click", (e) => {
    const b = e.target.closest("[data-remove]");
    if (b) { b.closest(".saga-item").outerHTML = ""; return; }
    const t = e.target.closest("[data-thumb]");
    if (t) {
      const field = $(".s-poster", t.closest(".saga-item"));
      field.hidden = !field.hidden;
      if (!field.hidden) field.focus();
    }
  });
  $("#m-saga-list").addEventListener("input", UI.debounce((e) => {
    if (!e.target.classList.contains("s-poster")) return;
    $(".s-thumb", e.target.closest(".saga-item")).innerHTML = thumbHtml(e.target.value.trim());
  }, 250));
  /** Affiche enregistrée pour un épisode du formulaire (absente = à chercher automatiquement). */
  function episodePoster(row, name) {
    const typed = $(".s-poster", row).value.trim();
    const had = row.dataset.poster;           // undefined : jamais cherchée
    const renamed = name !== (row.dataset.name || "").trim();
    if (isUrl(typed)) return renamed && typed === had ? undefined : typed; // renommé sans toucher au lien : nouvelle recherche
    if (isUrl(had)) return "";                // lien effacé exprès : pas d'affiche, pas de recherche
    return undefined;                         // introuvable la dernière fois, ou nouvel épisode : on (re)cherche
  }
  $("#m-saga-add").addEventListener("click", () => addEpisode());
  ["#m-status", "#m-saga", "#m-genre"].forEach((s) => $(s).addEventListener("change", syncForm));
  $("#m-poster").addEventListener("input", UI.debounce(preview, 300));

  function openForm(m) {
    $("#m-form").reset();
    $("#m-saga-list").innerHTML = "";
    $("#m-id").value = m ? m.id : "";
    $("#formModal-title").textContent = m ? "Modifier l'œuvre" : "Ajouter une œuvre";
    if (m) {
      $("#m-title").value = m.title;
      $("#m-type").value = ["Film", "Série", "Animé"].includes(m.type) ? m.type : "Film";
      $("#m-genre").value = GENRES.includes(m.genre) ? m.genre : "Autre";
      $("#m-status").value = m.status;
      $("#m-rating").value = m.isSaga ? "" : m.rating.replace(".", ",");
      $("#m-scary").value = m.scary; $("#m-gore").value = m.gore;
      $("#m-platform").value = m.platform === "-" ? "" : m.platform;
      $("#m-poster").value = m.poster;
      $("#m-saga").checked = m.isSaga;
      m.sagas.forEach((s) => addEpisode(s.name, s.rating, s.poster));
    } else {
      $("#m-status").value = cat === "avoir" ? "À voir" : "Déjà Vu";
    }
    syncForm();
    preview();
    UI.openModal("formModal");
    setTimeout(() => $("#m-title").focus(), 60);
  }
  $("#add").addEventListener("click", () => openForm());

  $("#m-lookup").addEventListener("click", async () => {
    const title = $("#m-title").value.trim();
    if (!title) { $("#m-title").focus(); return toast("Saisissez d'abord un titre.", "warning"); }
    const btn = $("#m-lookup");
    busy(btn, true);
    try {
      const r = await api(`/api/cinema/lookup?title=${encodeURIComponent(title)}&year=${encodeURIComponent($("#m-year").value)}`);
      if (r.poster) $("#m-poster").value = r.poster;
      if (r.type) $("#m-type").value = r.type;
      if (r.genre && GENRES.includes(r.genre)) $("#m-genre").value = r.genre;
      syncForm();
      preview();
      toast(`Trouvé : ${r.title}${r.year ? " (" + r.year + ")" : ""}`, "info");
    } catch (e) { notifyError(e); }
    busy(btn, false);
  });

  const cleanRating = (raw) => { raw = String(raw || "").trim(); if (raw === "?") return "?"; const n = parseRating(raw); return n === null ? "" : String(Math.max(0, Math.min(10, n))); };
  const cleanLevel = (raw) => { const n = parseInt(raw, 10); return isNaN(n) ? "" : String(Math.max(0, Math.min(5, n))); };

  $("#m-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = $("#m-id").value;
    const status = $("#m-status").value;
    const isSaga = $("#m-saga").checked;
    const sagas = isSaga ? $$("#m-saga-list .saga-item").map((row) => {
      const name = $(".s-name", row).value.trim();
      const poster = episodePoster(row, name);
      return { name, rating: status === "À voir" ? "" : cleanRating($(".s-rating", row).value), ...(poster === undefined ? {} : { poster }) };
    }).filter((s) => s.name) : [];
    const horror = $("#m-genre").value === "Horreur";
    const movie = {
      id: id ? (isNaN(Number(id)) ? id : Number(id)) : Date.now(),
      title: $("#m-title").value.trim(), type: $("#m-type").value, genre: $("#m-genre").value, status,
      rating: status === "À voir" ? "" : isSaga ? sagaAverage(sagas) : cleanRating($("#m-rating").value),
      isSaga, sagas, poster: $("#m-poster").value.trim(), platform: $("#m-platform").value.trim(),
      scary: horror ? cleanLevel($("#m-scary").value) : "", gore: horror ? cleanLevel($("#m-gore").value) : "",
    };
    if (!movie.title) return;
    const btn = $("#m-submit");
    busy(btn, true);
    try {
      const prevMovie = movies.find((x) => String(x.id) === String(movie.id));
      if (prevMovie) { movie.addedAt = prevMovie.addedAt; movie.watchedAt = prevMovie.watchedAt; }
      const stored = toStored(movie);
      const saved = await api("/api/cinema/save", { body: stored });
      if (saved.added_at) stored.added_at = saved.added_at;
      if (saved.watched_at) stored.watched_at = saved.watched_at; else delete stored.watched_at;
      all[me] = all[me].filter((x) => String(pick(x, ["id"])) !== String(movie.id)).concat([stored]);
      if (!profile) movies = all[me].map(normalize);
      UI.closeModal("formModal");
      toast(id ? "Œuvre modifiée." : "Œuvre ajoutée.");
      const savedMovie = profile ? null : movies.find((x) => String(x.id) === String(movie.id));
      if (needsPosters(savedMovie)) { fill.done.delete(`|${savedMovie.id}`); fill.stopped = false; fetchPosters(savedMovie, true); }
      const target = status === "À voir" ? "avoir" : "biblio";
      if (target !== cat) $(`#cine-tabs [data-cat="${target}"]`).click(); else render();
    } catch (err) { notifyError(err); }
    busy(btn, false);
  });

  // ------------------------------------------------------------ Plateformes
  if (platforms.length) {
    $("#platforms-card").hidden = false;
    $("#platforms").innerHTML = platforms.filter((p) => /^https?:\/\//i.test(p.url || "")).map((p) => {
      const [a, b] = tone(p.name || "?");
      return `<a class="platform" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer"><span class="dot" style="background:linear-gradient(135deg, ${a}, ${b})">${esc((p.name || "?")[0].toUpperCase())}</span>${esc(p.name || p.url)}${icon("external-link")}</a>`;
    }).join("");
  }

  // Accès en lecture pour le bilan annuel (cinema-recap.js)
  window.CineVerse = {
    movies: () => movies,
    owner: () => profile || me,
    me, all, normalize, art, parseRating,
    seenWorks, todoCount, workArt, filmSaga, // une œuvre par film de saga, une par série
  };
  render();
  // Première visite après la mise à jour : affiches de toutes vos sagas, une par une, en arrière-plan
  [...movies].sort((a, b) => (a.status === "À voir") - (b.status === "À voir")).filter(needsPosters).forEach((m) => fetchPosters(m));
})();
