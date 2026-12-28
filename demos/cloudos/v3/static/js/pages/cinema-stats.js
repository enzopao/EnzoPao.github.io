/* CinéVerse — fenêtre « Statistiques », disponible toute l'année.
   Mêmes calculs que le bilan annuel (CineVerse.recap, cinema-recap.js), présentés sous forme classique :
   chiffres clés, rythme par mois ou par année, genres, notes, top 5, plateformes, horreur, famille. */
(function () {
  const { $, esc, icon, fmt } = UI;
  const CV = window.CineVerse, R = CV && CV.recap;
  if (!R) return;

  const SHORT = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
  const n0 = (v) => fmt.number(v);
  const note = (v) => fmt.number(v, v % 1 ? 1 : 0);
  const pct = (n, total) => (total ? Math.round((n / total) * 100) : 0);
  let year = null; // null = toutes les années

  // isText : valeur en mots (genre, mois) affichée plus petit et coupée si trop longue
  const tile = (ic, label, value, meta, isText) => `<div class="cs-kpi"><div class="stat-label">${icon(ic)}${esc(label)}</div>
    <div class="stat-value${isText ? " stat-text" : ""}">${value}</div><div class="stat-meta">${meta}</div></div>`;

  // Colonnes verticales (mois, années, notes)
  function columns(items, { label = "œuvre" } = {}) {
    const max = Math.max(1, ...items.map((x) => x.n));
    return `<div class="cs-cols" style="--count:${items.length}">${items.map((x) => `
      <div class="cs-col${x.cls ? " " + x.cls : ""}" title="${esc(x.title)} : ${R.plural(x.n, label)}">
        <em>${x.n || ""}</em><span class="cs-bar"><i style="--h:${x.n ? Math.max(4, (x.n / max) * 100) : 0}%"></i></span>
        <small><b>${esc(x.short)}</b><span>${esc(x.long || x.short)}</span></small>
      </div>`).join("")}</div>`;
  }
  // Barres horizontales (genres, plateformes, famille)
  function bars(rows, total, { me } = {}) {
    const max = Math.max(1, ...rows.map(([, n]) => n));
    return `<div class="cs-hbars">${rows.map(([name, n]) => `
      <div class="hb${me && name === me ? " me" : ""}"><span class="hb-name" title="${esc(name)}">${esc(name)}</span>
        <span class="hb-bar"><i style="--w:${(n / max) * 100}%"></i></span>
        <span class="hb-n">${n0(n)}${total ? `<small> · ${pct(n, total)} %</small>` : ""}</span></div>`).join("")}</div>`;
  }
  const section = (title, ic, html, cls = "") => `<section class="cs-section ${cls}"><h4>${icon(ic, "icon-sm")}${esc(title)}</h4>${html}</section>`;

  function render() {
    const r = R.compute(year);
    const owner = CV.owner();
    $("#cs-owner").textContent = owner === CV.me ? "" : `Collection de @${owner}`;
    const body = $("#cs-body");
    if (!r.total) {
      body.innerHTML = UI.emptyState({ iconName: "bar-chart", title: year === null ? "Aucune œuvre vue" : `Aucune œuvre vue en ${year}`,
        text: "Marquez des films ou des séries comme « Déjà vu » : vos statistiques se construisent toutes seules." });
      return;
    }

    // ---- Chiffres clés
    const types = r.types.map(([t, n]) => R.plural(n, t.toLowerCase())).join(" · ");
    const sagas = r.sagas.length ? ` · dont ${R.plural(r.sagas.length, "saga")}` : "";
    const fav = r.genres[0];
    let rhythmTile, rhythm;
    if (year === null) {
      const ys = Object.keys(r.byYear).map(Number).sort((a, b) => a - b);
      const best = ys.reduce((b, y) => (r.byYear[y] > (r.byYear[b] || 0) ? y : b), ys[0]);
      rhythmTile = ys.length ? tile("calendar", "Meilleure année", best, R.plural(r.byYear[best], "œuvre vue", "œuvres vues")) : tile("calendar", "Meilleure année", "—", "œuvres sans date");
      rhythm = ys.length ? columns(ys.map((y) => ({ n: r.byYear[y], short: String(y).slice(2), long: String(y), title: String(y) }))) : "";
    } else {
      const now = new Date();
      rhythmTile = tile("calendar", "Mois le plus actif", r.bestMonth >= 0 ? R.cap(R.MONTHS[r.bestMonth]) : "—",
        r.bestMonth >= 0 ? `${R.plural(r.months[r.bestMonth], "œuvre")} · actif ${r.activeMonths} mois sur 12` : "&nbsp;", true);
      rhythm = columns(r.months.map((n, i) => ({ n, short: SHORT[i][0].toUpperCase(), long: SHORT[i], title: R.cap(R.MONTHS[i]),
        cls: year === now.getFullYear() && i > now.getMonth() ? "future" : "" })));
    }
    const kpis = `<div class="cs-kpis">
      ${tile("check-circle", "Œuvres vues", n0(r.total), esc(types + sagas) || "&nbsp;")}
      ${tile("star", "Note moyenne", r.avg !== null ? `${fmt.number(r.avg, 1)}<small> / 10</small>` : "—", r.rated.length ? `${r.rated.length} notée${r.rated.length > 1 ? "s" : ""} sur ${r.total}` : "Aucune note")}
      ${tile("heart", "Genre favori", fav ? esc(fav[0]) : "—", fav ? `${R.plural(fav[1], "œuvre")} · ${pct(fav[1], r.total)} %` : "&nbsp;", true)}
      ${rhythmTile}
    </div>`;

    // ---- Notes : répartition
    const LBL = ["< 5", "5", "6", "7", "8", "9", "10"];
    const bins = Array(7).fill(0);
    r.rated.forEach((x) => { bins[x.r < 5 ? 0 : Math.min(10, Math.floor(x.r)) - 4]++; });
    const notes = r.rated.length ? columns(bins.map((n, i) => ({ n, short: LBL[i], title: `Note ${LBL[i]}` })), { label: "note" })
      + (r.lowest ? `<p class="cs-foot">La plus sévère : <strong>${esc(r.lowest.title)}</strong> (${note(r.lowest.r)} / 10)${r.perfect ? ` · ${R.plural(r.perfect, "note parfaite", "notes parfaites")}` : ""}</p>` : "")
      : `<p class="text-sm text-subtle">Aucune œuvre notée${year === null ? "" : ` en ${year}`}.</p>`;

    // ---- Top 5
    const top = r.top.length ? `<ol class="cs-top">${r.top.map((x, i) => `
      <li><span class="cs-rank">${i + 1}</span><div class="cs-thumb" data-id="${esc(x.m.id)}">${CV.workArt(x)}</div>
        <div class="grow"><div class="cs-title">${esc(x.title)}</div><div class="cs-meta">${esc(x.m.type)} · ${esc(x.m.genre)}</div></div>
        <span class="cs-note">${icon("star", "icon-xs")}${note(x.r)}</span></li>`).join("")}</ol>` : `<p class="text-sm text-subtle">Notez vos œuvres pour voir votre top 5.</p>`;

    // ---- Plateformes, horreur, famille
    const plats = r.platforms.length ? bars(r.platforms.slice(0, 6), r.total) : `<p class="text-sm text-subtle">Aucune plateforme renseignée.</p>`;
    const horror = r.horror.length ? `<div class="cs-horror">${icon("flame")}<div><strong>${R.plural(r.horrorCount, "œuvre d'horreur", "œuvres d'horreur")}</strong>
      <span>${[r.scaryAvg !== null && `peur moyenne ${fmt.number(r.scaryAvg, 1)} / 5`, r.goreAvg !== null && `gore moyen ${fmt.number(r.goreAvg, 1)} / 5`].filter(Boolean).join(" · ") || "sans niveau de peur renseigné"}</span></div></div>` : "";
    const family = r.family.length > 1 ? section(year === null ? "Classement de la famille" : `Classement de la famille en ${year}`, "users",
      bars(r.family.slice(0, 8).map(([u, n]) => ["@" + u, n]), 0, { me: "@" + owner }), "wide") : "";

    const undated = r.undated ? `<p class="cs-foot">${R.plural(r.undated, "œuvre ancienne", "œuvres anciennes")} sans date ${year === null
      ? `${r.undated > 1 ? "sont comptées" : "est comptée"} dans les totaux, mais pas dans le graphique par année.`
      : `${r.undated > 1 ? "ne sont pas comptées" : "n'est pas comptée"} dans les années : choisissez « Toutes les années ».`}</p>` : "";

    body.innerHTML = `${kpis}
      <div class="cs-grid">
        ${section(year === null ? "Œuvres vues par année" : `Œuvres vues par mois en ${year}`, "bar-chart", (rhythm || "") + undated, "wide")}
        ${section("Genres", "film", bars(r.genres.slice(0, 8), r.total) + (r.genres.length > 8 ? `<p class="cs-foot">et ${R.plural(r.genres.length - 8, "autre genre", "autres genres")}.</p>` : ""))}
        ${section("Répartition des notes", "star", notes)}
        ${section("Top 5", "award", top)}
        ${section("Plateformes", "tv", plats + horror)}
        ${family}
      </div>`;
  }

  function open() {
    const years = R.yearsOf(CV.movies()), now = new Date().getFullYear();
    year = years.includes(now) ? now : null; // l'année en cours si elle a des visionnages, sinon tout
    $("#cs-year").innerHTML = `<option value="">Toutes les années</option>${years.map((y) => `<option value="${y}">${y}</option>`).join("")}`;
    $("#cs-year").value = year === null ? "" : String(year);
    // En décembre, accès direct au bilan en story ; le reste de l'année, rappel de son retour.
    const season = R.isSeason();
    $("#cs-recap").hidden = !season;
    $("#cs-recap-year").textContent = R.defaultYear(CV.movies());
    $("#cs-season").hidden = season;
    render();
    UI.openModal("statsModal");
  }

  $("#stats-open").addEventListener("click", open);
  $("#cs-year").addEventListener("change", (e) => { year = e.target.value ? Number(e.target.value) : null; render(); });
  $("#cs-recap").addEventListener("click", () => { UI.closeModal("statsModal"); setTimeout(() => R.open(), 200); });
  if (location.hash === "#stats" || (location.hash === "#bilan" && !R.isSeason())) open();
})();
