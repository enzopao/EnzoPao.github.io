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
    const sagas = (pick(m, ["sagas", "saga_details"]) || []).map((s) => ({ name: s.name || "", rating: status === "À voir" ? "" : s.rating ?? "" }));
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
  function art(m) {
    return /^https?:\/\//i.test(m.poster)
      ? `<img src="${esc(m.poster)}" alt="" loading="lazy" referrerpolicy="no-referrer" data-fallback>`
      : fallbackArt(m);
  }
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
    const seen = movies.filter((m) => m.status !== "À voir");
    const todo = movies.filter((m) => m.status === "À voir");
    const rated = seen.map((m) => parseRating(m.rating)).filter((r) => r !== null);
    const byType = (list) => ["Film", "Série", "Animé"].map((t) => [t, list.filter((m) => m.type === t).length]).filter(([, n]) => n);
    $("#st-seen").textContent = seen.length;
    $("#st-seen-meta").textContent = byType(seen).map(([t, n]) => `${n} ${t.toLowerCase()}${n > 1 ? "s" : ""}`).join(" · ") || "Rien pour l'instant";
    $("#st-todo").textContent = todo.length;
    $("#st-todo-meta").textContent = todo.length ? "dans la liste d'envies" : "Liste vide";
    $("#st-avg").innerHTML = rated.length ? `${fmt.number(rated.reduce((a, b) => a + b, 0) / rated.length, 1)}<small> / 10</small>` : "—";
    $("#st-avg-meta").textContent = rated.length ? `sur ${rated.length} œuvre${rated.length > 1 ? "s" : ""} notée${rated.length > 1 ? "s" : ""}` : "Aucune note";
    const counts = {};
    seen.forEach((m) => (counts[m.genre] = (counts[m.genre] || 0) + 1));
    const fav = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
    $("#st-genre").textContent = fav ? fav[0] : "—";
    $("#st-genre-meta").textContent = fav ? `${fav[1]} œuvre${fav[1] > 1 ? "s" : ""} vue${fav[1] > 1 ? "s" : ""}` : " ";
    $("#c-biblio").textContent = seen.length;
    $("#c-avoir").textContent = todo.length;
    $("#subtitle").textContent = readOnly() ? `Collection de ${profile} · consultation seule` : "Votre vidéothèque : films, séries et animés vus ou à voir.";
    $("#add").hidden = readOnly();
  }

  // ------------------------------------------------------------ Étagères
  function sortByRating(a, b) {
    const ra = parseRating(a.rating) ?? -1, rb = parseRating(b.rating) ?? -1;
    return rb - ra || String(b.id).localeCompare(String(a.id), undefined, { numeric: true });
  }

  function posterCard(m) {
    const r = ratingLabel(m);
    const flags = [];
    if (m.status === "En cours") flags.push(`<span class="live">En cours</span>`);
    if (m.isSaga) flags.push(`<span>Saga · ${m.sagas.length}</span>`);
    return `<button class="poster" data-id="${esc(String(m.id))}" type="button">
      <div class="art">${art(m)}${r ? `<span class="rating">${icon("star")}${esc(r)}</span>` : ""}${flags.length ? `<div class="flag">${flags.join("")}</div>` : ""}</div>
      <div class="t" title="${esc(m.title)}">${esc(m.title)}</div>
      <div class="m">${esc(m.type)} · ${esc(m.genre)}${m.platform && m.platform !== "-" ? " · " + esc(m.platform) : ""}</div>
    </button>`;
  }

  function shelf(key, title, list, row = false) {
    if (row) {
      return `<section class="shelf"><div class="shelf-head"><h2>${esc(title)}</h2><span class="count">${list.length}</span></div>
        <div class="posters row-scroll">${list.map(posterCard).join("")}</div></section>`;
    }
    const shown = (pages[key] || 1) * PER_SHELF;
    const rest = list.length - shown;
    return `<section class="shelf"><div class="shelf-head"><h2>${esc(title)}</h2><span class="count">${list.length}</span></div>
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
      .filter((m) => (cat === "biblio" ? m.status !== "À voir" : m.status === "À voir"))
      .filter((m) => typeFilter === "all" || m.type === typeFilter)
      .filter((m) => $("#genre").value === "all" || m.genre === $("#genre").value)
      .filter((m) => !q || m.title.toLowerCase().includes(q));

    const host = $("#shelves");
    if (!list.length) {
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

  function openDetail(m) {
    if (!m) return;
    current = m;
    $("#detailModal-title").textContent = m.title;
    $("#d-poster").innerHTML = art(m);
    const statusBadge = m.status === "À voir" ? "badge-info" : m.status === "En cours" ? "badge-warning" : "badge-success";
    $("#d-badges").innerHTML = `<span class="badge ${statusBadge}">${esc(m.status === "Déjà Vu" ? "Déjà vu" : m.status)}</span><span class="badge">${esc(m.type)}</span><span class="badge">${esc(m.genre)}</span>${m.isSaga ? `<span class="badge badge-accent">Saga</span>` : ""}`;
    const r = ratingLabel(m);
    $("#d-rating").className = "detail-rating" + (r ? "" : " none");
    $("#d-rating").innerHTML = r ? `${icon("star")}${esc(r)}<small>/ 10</small>` : m.status === "À voir" ? "Pas encore vu" : "Pas encore noté";
    const kv = [];
    if (m.platform && m.platform !== "-") kv.push(["Plateforme", esc(m.platform)]);
    if (m.genre === "Horreur" && String(m.scary).trim() !== "") kv.push(["Peur", levels(m.scary)]);
    if (m.genre === "Horreur" && String(m.gore).trim() !== "") kv.push(["Gore", levels(m.gore, "gore")]);
    if (/^https?:\/\//i.test(m.poster)) kv.push(["Affiche", `<a href="${esc(m.poster)}" target="_blank" rel="noopener noreferrer" class="row-sm">Ouvrir ${icon("external-link", "icon-sm")}</a>`]);
    $("#d-kv").innerHTML = kv.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("");
    $("#d-saga").innerHTML = m.isSaga && m.sagas.length
      ? `<h4 class="section-label mt-6">Épisodes de la saga</h4><div class="saga-list">${m.sagas.map((s) => {
        const sr = parseRating(s.rating);
        return `<div class="row"><span>${esc(s.name)}</span><strong>${m.status === "À voir" ? "—" : String(s.rating).trim() === "?" ? "?" : sr === null ? "—" : fmt.number(sr, sr % 1 ? 1 : 0)}</strong></div>`;
      }).join("")}</div>` : "";
    // Notes des autres membres
    const notes = Object.keys(all).filter((u) => u !== me && u !== profile && (me === "test" || u !== "test")).map((u) => {
      const found = (all[u] || []).map(normalize).find((x) => x.title.toLowerCase() === m.title.toLowerCase());
      const score = found ? parseRating(found.rating) : null;
      return score === null ? null : [u, score];
    }).filter(Boolean);
    if (profile) {
      const mine = all[me].map(normalize).find((x) => x.title.toLowerCase() === m.title.toLowerCase());
      if (mine && parseRating(mine.rating) !== null) notes.unshift(["Vous", parseRating(mine.rating)]);
    }
    $("#d-community").innerHTML = notes.length
      ? notes.map(([u, s]) => `<div class="who"><span class="avatar">${esc(fmt.initials(u))}</span>${esc(u)}<span class="score">${icon("star", "icon-sm")} ${fmt.number(s, s % 1 ? 1 : 0)}</span></div>`).join("")
      : `<p class="text-sm text-subtle">Personne d'autre n'a encore noté cette œuvre.</p>`;
    $("#d-actions").querySelectorAll("#d-delete, #d-edit").forEach((b) => (b.hidden = readOnly()));
    UI.openModal("detailModal");
  }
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
  function addEpisode(name = "", rating = "") {
    $("#m-saga-list").insertAdjacentHTML("beforeend", `<div class="saga-item">
      <input class="input input-sm s-name" placeholder="Titre de l'épisode" value="${esc(name)}">
      <input class="input input-sm s-rating" inputmode="decimal" placeholder="Note" value="${esc(String(rating).replace(".", ","))}">
      <button type="button" class="btn btn-ghost btn-icon btn-sm" data-remove title="Retirer">${icon("x", "icon-sm")}</button></div>`);
    syncForm();
  }
  $("#m-saga-list").addEventListener("click", (e) => { const b = e.target.closest("[data-remove]"); if (b) b.closest(".saga-item").outerHTML = ""; });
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
      m.sagas.forEach((s) => addEpisode(s.name, s.rating));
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
    const sagas = isSaga ? $$("#m-saga-list .saga-item").map((row) => ({
      name: $(".s-name", row).value.trim(), rating: status === "À voir" ? "" : cleanRating($(".s-rating", row).value),
    })).filter((s) => s.name) : [];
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
  };
  render();
})();
