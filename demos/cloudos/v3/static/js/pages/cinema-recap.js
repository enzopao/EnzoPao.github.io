/* CinéVerse — bilan annuel façon « story » (écrans successifs, plein écran).
   Disponible seulement en décembre : il disparaît le 1er janvier et revient le 1er décembre.
   Le reste de l'année, la fenêtre « Statistiques » (cinema-stats.js) réutilise les mêmes calculs. */
(function () {
  const { $, $$, esc, icon, fmt, toast } = UI;
  const CV = window.CineVerse;
  if (!CV) return;

  const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
  const PERSONAS = {
    "Sci-Fi": ["Explorateur de galaxies", "Vaisseaux, futurs possibles et paradoxes temporels : votre écran est un hublot sur l'inconnu."],
    "Fantastique": ["Voyageur des mondes imaginaires", "Dragons, magie et prophéties : la réalité ne vous suffit pas."],
    "Horreur": ["Âme intrépide", "Là où d'autres ferment les yeux, vous montez le son."],
    "Action": ["Accro à l'adrénaline", "Explosions, poursuites et cascades : vous aimez quand ça bouge."],
    "Comédie": ["Chasseur de fous rires", "Pour vous, une bonne soirée se mesure au nombre d'éclats de rire."],
    "Comédie dramatique": ["Équilibriste des émotions", "Rire et larmes dans la même scène : votre genre de prédilection."],
    "Drame": ["Cœur sensible", "Les grandes histoires humaines vous touchent, et vous ne vous en cachez pas."],
    "Romance": ["Grand romantique", "Regards appuyés et happy ends : vous croyez au coup de foudre."],
    "Animation": ["Éternel rêveur", "L'animation n'a pas d'âge, et vous le prouvez."],
    "Thriller": ["Fin limier", "Tension, suspense et retournements : rien ne vous échappe."],
    "Policier": ["Fin limier", "Enquêtes et coupables idéaux : vous aviez deviné avant tout le monde."],
    "Documentaire": ["Esprit curieux", "Vous regardez pour comprendre le monde, une histoire vraie à la fois."],
    "Aventure": ["Aventurier dans l'âme", "Cartes au trésor et contrées lointaines : votre canapé voyage loin."],
    "Héros": ["Fan de super-héros", "Capes, pouvoirs et multivers : vous ne ratez aucune sortie."],
    "Historique": ["Passeur d'histoire", "Les grandes époques revivent sous vos yeux."],
    "Guerre": ["Passeur d'histoire", "Les grands conflits et ceux qui les ont vécus vous passionnent."],
    "Biopic": ["Passeur d'histoire", "Les vies extraordinaires vous inspirent."],
  };
  const ECLECTIC = ["Cinéphile éclectique", "Impossible de vous mettre dans une case : vous piochez dans tous les genres."];

  // Une fiche compte pour autant d'œuvres vues que de films vus dans sa saga (une série = une œuvre)
  const nSeen = (m) => CV.seenWorks(m).length;
  const seen = (m) => nSeen(m) > 0;
  const plural = (n, word, pl) => `${fmt.number(n)} ${n > 1 ? (pl || word + "s") : word}`;

  // Date d'une œuvre : visionnage, sinon ajout, sinon horodatage contenu dans l'identifiant
  function dateOf(m) {
    const s = m.watchedAt || m.addedAt;
    if (s) { const d = new Date(String(s).slice(0, 10) + "T12:00:00"); if (!isNaN(d)) return d; }
    const n = Number(m.id);
    if (n > 1e12 && n < 4e12) return new Date(n);
    if (n > 1e9 && n < 4e9) return new Date(n * 1000);
    return null;
  }
  function yearsOf(list) {
    return [...new Set(list.filter(seen).map(dateOf).filter(Boolean).map((d) => d.getFullYear()))].sort((a, b) => b - a);
  }
  // Saison du bilan : du 1er au 31 décembre (date de l'appareil)
  const isSeason = (d = new Date()) => d.getMonth() === 11;
  function defaultYear(list) {
    const years = yearsOf(list);
    const now = new Date().getFullYear();
    return years.includes(now) ? now : years[0] || now;
  }

  // ------------------------------------------------------------------ Calculs
  // year : une année, ou null pour toutes les années (œuvres sans date comprises).
  function compute(year) {
    const all = CV.movies();
    const dated = all.map((m) => ({ m, d: dateOf(m), w: CV.seenWorks(m) })).filter((x) => x.w.length);
    const inYear = (d) => year === null || (d && d.getFullYear() === year);
    const items = dated.filter((x) => inYear(x.d));
    const list = items.map((x) => x.m);
    const works = items.flatMap((x) => x.w);
    const r = { year, list, works, total: works.length, undated: dated.filter((x) => !x.d).reduce((t, x) => t + x.w.length, 0) };
    r.types = ["Film", "Série", "Animé"].map((t) => [t, works.filter((w) => w.m.type === t).length]).filter(([, n]) => n);
    r.sagas = list.filter((m) => m.isSaga && m.sagas.length);
    r.episodes = r.sagas.reduce((t, m) => t + m.sagas.length, 0);
    r.months = Array(12).fill(0);
    items.forEach((x) => { if (x.d) r.months[x.d.getMonth()] += x.w.length; });
    r.byYear = {};
    items.forEach((x) => { if (x.d) r.byYear[x.d.getFullYear()] = (r.byYear[x.d.getFullYear()] || 0) + x.w.length; });
    const best = Math.max(...r.months);
    r.bestMonth = best ? r.months.indexOf(best) : -1;
    r.activeMonths = r.months.filter(Boolean).length;
    const g = {};
    works.forEach((w) => (g[w.m.genre] = (g[w.m.genre] || 0) + 1));
    r.genres = Object.entries(g).sort((a, b) => b[1] - a[1]);
    const rated = works.filter((w) => w.r !== null); // { m, title, r, poster } : chaque film noté d'une saga à part
    r.rated = rated;
    r.avg = rated.length ? rated.reduce((t, x) => t + x.r, 0) / rated.length : null;
    r.top = [...rated].sort((a, b) => b.r - a.r).slice(0, 5);
    r.lowest = rated.length > 2 ? [...rated].sort((a, b) => a.r - b.r)[0] : null;
    r.perfect = rated.filter((x) => x.r >= 10).length;
    const p = {};
    works.forEach((w) => { const k = String(w.m.platform || "").trim(); if (k && !["-", "?", "—"].includes(k)) p[k] = (p[k] || 0) + 1; });
    r.platforms = Object.entries(p).sort((a, b) => b[1] - a[1]);
    r.horror = list.filter((m) => m.genre === "Horreur");
    r.horrorCount = works.filter((w) => w.m.genre === "Horreur").length;
    const scary = r.horror.map((m) => parseFloat(m.scary)).filter((v) => !isNaN(v) && v > 0);
    r.scaryAvg = scary.length ? scary.reduce((a, b) => a + b, 0) / scary.length : null;
    const gore = r.horror.map((m) => parseFloat(m.gore)).filter((v) => !isNaN(v) && v > 0);
    r.goreAvg = gore.length ? gore.reduce((a, b) => a + b, 0) / gore.length : null;
    r.watchlist = all.filter((m) => CV.todoCount(m) > 0).sort((a, b) => (a.status === "À voir") - (b.status === "À voir") || (dateOf(b) || 0) - (dateOf(a) || 0));
    r.watchCount = r.watchlist.reduce((t, m) => t + CV.todoCount(m), 0);
    const top = r.genres[0];
    r.persona = top && (r.genres.length < 4 || top[1] / r.total >= 0.25) ? (PERSONAS[top[0]] || ECLECTIC) : ECLECTIC;
    r.critic = r.avg === null ? null : r.avg >= 8 ? ["Spectateur enthousiaste", "Vous savez trouver le meilleur dans chaque œuvre."]
      : r.avg < 6.5 ? ["Critique exigeant", "Une bonne note chez vous, ça se mérite."] : ["Juge équilibré", "Ni trop sévère, ni trop généreux : vos notes font référence."];
    // Classement familial sur la même année
    const owner = CV.owner();
    r.family = Object.entries(CV.all || {})
      .filter(([u, l]) => Array.isArray(l) && (u === owner || u !== "test"))
      .map(([u, l]) => [u, l.map(CV.normalize).filter((m) => inYear(dateOf(m))).reduce((t, m) => t + nSeen(m), 0)])
      .filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
    return r;
  }

  // ------------------------------------------------------------------ Écrans
  const poster = (m, cls = "") => `<div class="rc-poster ${cls}" data-id="${esc(m.id)}">${CV.art(m)}</div>`;
  const workPoster = (w, cls = "") => `<div class="rc-poster ${cls}" data-id="${esc(w.m.id)}">${CV.workArt(w)}</div>`;
  const reveal = (html, i) => `<div class="rv" style="--i:${i}">${html}</div>`;

  function slides(r) {
    const owner = CV.owner();
    const mine = owner === CV.me;
    const who = mine ? "Votre" : `L'année de @${esc(owner)} :`;
    const out = [];

    out.push({ cls: "s-intro", html: `
      ${reveal(`<div class="rc-kicker">${icon("sparkles")}CinéVerse · bilan annuel</div>`, 0)}
      ${reveal(`<h2 class="rc-giant">${r.year}</h2>`, 1)}
      ${reveal(`<p class="rc-lead">${mine ? "Votre année devant l'écran, en quelques chiffres." : `L'année de @${esc(owner)} devant l'écran.`}</p>`, 2)}
      ${reveal(`<div class="rc-posters-fan">${r.list.filter((m) => /^https?:/i.test(m.poster)).slice(0, 5).map((m) => poster(m)).join("") || r.list.slice(0, 5).map((m) => poster(m)).join("")}</div>`, 3)}
      ${reveal(`<p class="rc-hint">${icon("arrow-right", "icon-sm")}Touchez l'écran ou utilisez les flèches</p>`, 4)}` });

    if (!r.total) {
      out.push({ cls: "s-empty", html: `
        ${reveal(`<div class="rc-icon">${icon("film")}</div>`, 0)}
        ${reveal(`<h3 class="rc-title">Aucune œuvre vue en ${r.year}</h3>`, 1)}
        ${reveal(`<p class="rc-lead">Marquez des films ou des séries comme « Déjà vu » et votre bilan se construira tout seul.</p>`, 2)}
        ${r.undated ? reveal(`<p class="rc-note">${plural(r.undated, "œuvre ancienne", "œuvres anciennes")} sans date ne ${r.undated > 1 ? "sont" : "est"} pas comptée${r.undated > 1 ? "s" : ""}.</p>`, 3) : ""}` });
      return out;
    }

    out.push({ cls: "s-total", html: `
      ${reveal(`<p class="rc-kicker">${mine ? "Cette année, vous avez vu" : `Cette année, @${esc(owner)} a vu`}</p>`, 0)}
      ${reveal(`<div class="rc-number" data-count="${r.total}">0</div>`, 1)}
      ${reveal(`<p class="rc-title">${r.total > 1 ? "œuvres" : "œuvre"}</p>`, 2)}
      ${reveal(`<div class="rc-chips">${r.types.map(([t, n]) => `<span>${icon(t === "Film" ? "film" : t === "Série" ? "tv" : "sparkles", "icon-sm")}${plural(n, t.toLowerCase())}</span>`).join("")}</div>`, 3)}
      ${r.sagas.length ? reveal(`<p class="rc-lead">dont ${plural(r.sagas.length, "saga")} pour ${plural(r.episodes, "épisode")} au total.</p>`, 4) : ""}
      ${r.undated ? reveal(`<p class="rc-note">${plural(r.undated, "œuvre ancienne", "œuvres anciennes")} sans date ${r.undated > 1 ? "ne sont" : "n'est"} pas comptée${r.undated > 1 ? "s" : ""}.</p>`, 5) : ""}` });

    if (r.bestMonth >= 0) {
      const max = Math.max(...r.months, 1);
      out.push({ cls: "s-months", html: `
        ${reveal(`<p class="rc-kicker">Votre mois le plus cinéphile</p>`, 0)}
        ${reveal(`<h3 class="rc-big">${cap(MONTHS[r.bestMonth])}</h3>`, 1)}
        ${reveal(`<p class="rc-lead">${plural(r.months[r.bestMonth], "œuvre vue", "œuvres vues")} en un mois. Vous avez regardé quelque chose ${r.activeMonths} mois sur 12.</p>`, 2)}
        ${reveal(`<div class="rc-bars">${r.months.map((n, i) => `<div class="b${i === r.bestMonth ? " best" : ""}"><span style="--h:${Math.max(4, (n / max) * 100)}%"><em>${n || ""}</em></span><small>${MONTHS[i][0].toUpperCase()}</small></div>`).join("")}</div>`, 3)}` });
    }

    if (r.genres.length) {
      const [g, n] = r.genres[0];
      out.push({ cls: "s-genres", html: `
        ${reveal(`<p class="rc-kicker">Votre genre de l'année</p>`, 0)}
        ${reveal(`<h3 class="rc-big">${esc(g)}</h3>`, 1)}
        ${reveal(`<p class="rc-lead">${plural(n, "œuvre")}, soit ${Math.round((n / r.total) * 100)} % de votre année.</p>`, 2)}
        ${reveal(`<div class="rc-genre-list">${r.genres.slice(0, 5).map(([name, c], i) => `
          <div class="gl"><span class="gl-name">${i + 1}. ${esc(name)}</span><span class="gl-bar"><i style="--w:${(c / r.genres[0][1]) * 100}%"></i></span><span class="gl-n">${c}</span></div>`).join("")}</div>`, 3)}` });
    }

    if (r.top.length) {
      const [first, ...rest] = r.top;
      out.push({ cls: "s-top", html: `
        ${reveal(`<p class="rc-kicker">Votre top ${r.top.length} de l'année</p>`, 0)}
        ${reveal(`<div class="rc-top1">${workPoster(first, "lg")}<div><span class="rank">N° 1</span><h3>${esc(first.title)}</h3><p>${esc(first.m.type)} · ${esc(first.m.genre)}</p><span class="note">${icon("star", "icon-sm")}${fmt.number(first.r, first.r % 1 ? 1 : 0)} / 10</span></div></div>`, 1)}
        ${rest.length ? reveal(`<div class="rc-top-rest">${rest.map((x, i) => `<div class="tr">${workPoster(x)}<span class="rank">${i + 2}</span><p>${esc(x.title)}</p><small>${icon("star", "icon-sm")}${fmt.number(x.r, x.r % 1 ? 1 : 0)}</small></div>`).join("")}</div>`, 2) : ""}` });
    }

    if (r.critic) {
      out.push({ cls: "s-critic", html: `
        ${reveal(`<p class="rc-kicker">Votre note moyenne</p>`, 0)}
        ${reveal(`<div class="rc-number">${fmt.number(r.avg, 1)}<small>/10</small></div>`, 1)}
        ${reveal(`<h3 class="rc-title">${r.critic[0]}</h3><p class="rc-lead">${r.critic[1]}</p>`, 2)}
        ${reveal(`<div class="rc-facts">
          ${r.perfect ? `<div>${icon("star")}<span><strong>${plural(r.perfect, "note parfaite", "notes parfaites")}</strong> à 10 sur 10</span></div>` : ""}
          ${r.lowest ? `<div>${icon("trending-down")}<span>La plus sévère : <strong>${esc(r.lowest.title)}</strong> (${fmt.number(r.lowest.r, r.lowest.r % 1 ? 1 : 0)} / 10)</span></div>` : ""}
          <div>${icon("check-circle")}<span><strong>${r.rated.length} sur ${r.total}</strong> œuvres notées</span></div>
        </div>`, 3)}` });
    }

    if (r.platforms.length || r.horror.length) {
      out.push({ cls: "s-habits", html: `
        ${reveal(`<p class="rc-kicker">Vos habitudes</p>`, 0)}
        ${r.platforms.length ? reveal(`<h3 class="rc-big">${esc(r.platforms[0][0])}</h3><p class="rc-lead">Votre plateforme favorite, avec ${plural(r.platforms[0][1], "œuvre")}.</p>
          ${r.platforms.length > 1 ? `<div class="rc-chips">${r.platforms.slice(1, 5).map(([p, n]) => `<span>${esc(p)} · ${n}</span>`).join("")}</div>` : ""}`, 1) : ""}
        ${r.horror.length ? reveal(`<div class="rc-horror">${icon("flame")}<div><strong>${plural(r.horrorCount, "film d'horreur", "films d'horreur")}</strong>
          <span>${r.scaryAvg !== null ? `Niveau de peur moyen : ${fmt.number(r.scaryAvg, 1)} / 5. ${r.scaryAvg >= 4 ? "Vous avez les nerfs solides." : "Frissons maîtrisés."}` : "Vous avez osé, c'est déjà ça."}</span></div></div>`, 2) : ""}` });
    }

    out.push({ cls: "s-persona", html: `
      ${reveal(`<p class="rc-kicker">Votre profil de spectateur</p>`, 0)}
      ${reveal(`<div class="rc-badge">${icon("award")}</div>`, 1)}
      ${reveal(`<h3 class="rc-big">${r.persona[0]}</h3>`, 2)}
      ${reveal(`<p class="rc-lead">${r.persona[1]}</p>`, 3)}` });

    if (r.family.length > 1) {
      const pos = r.family.findIndex(([u]) => u === owner);
      out.push({ cls: "s-family", html: `
        ${reveal(`<p class="rc-kicker">Le classement de la famille</p>`, 0)}
        ${reveal(`<h3 class="rc-big">${pos === 0 ? "N° 1 de la famille" : `${pos + 1}<sup>e</sup> sur ${r.family.length}`}</h3>`, 1)}
        ${reveal(`<div class="rc-family">${r.family.slice(0, 6).map(([u, n], i) => `
          <div class="fm${u === owner ? " me" : ""}"><span class="pos">${i + 1}</span><span class="avatar sm">${esc(fmt.initials(u))}</span><span class="name">@${esc(u)}</span><span class="n">${plural(n, "œuvre")}</span></div>`).join("")}</div>`, 2)}` });
    }

    const next = r.watchlist.slice(0, 3);
    out.push({ cls: "s-final", html: `
      ${reveal(`<div class="rc-card">
        <div class="rc-card-head"><span>${icon("film")}CinéVerse</span><span>${r.year}</span></div>
        <h3>${mine ? "Mon année ciné" : `L'année ciné de @${esc(owner)}`}</h3>
        <div class="rc-card-grid">
          <div><strong>${r.total}</strong><span>œuvres vues</span></div>
          <div><strong>${r.avg !== null ? fmt.number(r.avg, 1) : "—"}</strong><span>note moyenne</span></div>
          <div><strong>${r.genres[0] ? esc(r.genres[0][0]) : "—"}</strong><span>genre favori</span></div>
          <div><strong>${r.bestMonth >= 0 ? cap(MONTHS[r.bestMonth]) : "—"}</strong><span>meilleur mois</span></div>
        </div>
        ${r.top[0] ? `<div class="rc-card-top">${workPoster(r.top[0], "sm")}<div><small>Coup de cœur</small><strong>${esc(r.top[0].title)}</strong></div></div>` : ""}
        <div class="rc-card-persona">${icon("award", "icon-sm")}${r.persona[0]}</div>
      </div>`, 0)}
      ${next.length ? reveal(`<p class="rc-note">En ${r.year + 1}, il reste ${plural(r.watchCount, "œuvre")} dans la liste « À voir », à commencer par <strong>${next.map((m) => esc(m.title)).join("</strong>, <strong>")}</strong>.</p>`, 1) : ""}
      ${reveal(`<div class="rc-actions"><button class="rc-btn ghost" data-rc="restart">${icon("rotate-ccw", "icon-sm")}Revoir</button><button class="rc-btn ghost" data-rc="copy">${icon("copy", "icon-sm")}Copier le résumé</button><button class="rc-btn" data-rc="close">Terminer</button></div>`, 2)}` });
    return out;
  }

  function summaryText(r) {
    const lines = [`Mon année ciné ${r.year} sur CinéVerse`, `${plural(r.total, "œuvre vue", "œuvres vues")}`];
    if (r.genres[0]) lines.push(`Genre favori : ${r.genres[0][0]}`);
    if (r.avg !== null) lines.push(`Note moyenne : ${fmt.number(r.avg, 1)} / 10`);
    if (r.top.length) lines.push(`Top ${r.top.length} : ${r.top.map((x, i) => `${i + 1}. ${x.title}`).join(", ")}`);
    lines.push(`Profil : ${r.persona[0]}`);
    return lines.join("\n");
  }

  // ------------------------------------------------------------------ Lecteur
  let root = null, idx = 0, data = null, count = 0, lastFocus = null;

  function open(year) {
    data = compute(year);
    const list = slides(data);
    count = list.length; idx = 0;
    lastFocus = document.activeElement;
    const years = yearsOf(CV.movies());
    root = document.createElement("div");
    root.className = "recap";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-label", `Bilan annuel ${year}`);
    root.innerHTML = `
      <div class="recap-frame">
        <div class="recap-bars">${list.map(() => "<span><i></i></span>").join("")}</div>
        <div class="recap-top">
          <span class="recap-who"><span class="avatar sm">${esc(fmt.initials(CV.owner()))}</span>@${esc(CV.owner())}</span>
          ${years.length > 1 ? `<select class="recap-year-select" aria-label="Année">${years.map((y) => `<option${y === year ? " selected" : ""}>${y}</option>`).join("")}</select>` : ""}
          <button class="recap-close" data-rc="close" aria-label="Fermer">${icon("x")}</button>
        </div>
        <div class="recap-stage">${list.map((s, i) => `<section class="slide ${s.cls}" data-i="${i}" aria-hidden="true"><div class="slide-inner">${s.html}</div></section>`).join("")}</div>
        <button class="recap-nav prev" data-rc="prev" aria-label="Écran précédent">${icon("chevron-left")}</button>
        <button class="recap-nav next" data-rc="next" aria-label="Écran suivant">${icon("chevron-right")}</button>
      </div>`;
    document.body.appendChild(root);
    document.body.style.overflow = "hidden";
    requestAnimationFrame(() => { root.classList.add("open"); go(0); });
    bind();
  }

  function close() {
    if (!root) return;
    const el = root;
    root = null;
    el.classList.remove("open");
    document.body.style.overflow = "";
    document.removeEventListener("keydown", onKey);
    setTimeout(() => el.remove(), 260);
    if (lastFocus) lastFocus.focus();
  }

  function go(i) {
    if (!root) return;
    idx = Math.max(0, Math.min(count - 1, i));
    $$(".slide", root).forEach((s, k) => {
      s.classList.toggle("active", k === idx);
      s.classList.toggle("past", k < idx);
      s.setAttribute("aria-hidden", k === idx ? "false" : "true");
    });
    $$(".recap-bars > span", root).forEach((b, k) => { b.className = k < idx ? "done" : k === idx ? "current" : ""; });
    $(".recap-nav.prev", root).hidden = idx === 0;
    $(".recap-nav.next", root).hidden = idx === count - 1;
    const active = $(".slide.active", root);
    const num = active && $("[data-count]", active);
    if (num) countUp(num, Number(num.dataset.count));
  }

  function countUp(el, target) {
    const t0 = performance.now(), dur = 900;
    const step = (t) => {
      const p = Math.min(1, (t - t0) / dur);
      el.textContent = fmt.number(Math.round(target * (1 - Math.pow(1 - p, 3))));
      if (p < 1 && root) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function onKey(e) {
    if (e.key === "Escape") close();
    else if (e.key === "ArrowRight" || e.key === " ") { e.preventDefault(); go(idx + 1); }
    else if (e.key === "ArrowLeft") go(idx - 1);
  }

  function bind() {
    document.addEventListener("keydown", onKey);
    root.addEventListener("click", (e) => {
      const b = e.target.closest("[data-rc]");
      if (b) {
        const a = b.dataset.rc;
        if (a === "close") close();
        else if (a === "next") go(idx + 1);
        else if (a === "prev") go(idx - 1);
        else if (a === "restart") go(0);
        else if (a === "copy") UI.copy(summaryText(data), "Résumé copié : collez-le où vous voulez.");
        return;
      }
      if (e.target.closest("select, a, button")) return;
      // Clic sur l'écran : tiers gauche = retour, reste = suivant
      const stage = e.target.closest(".recap-stage");
      if (!stage) return;
      const rect = stage.getBoundingClientRect();
      go(e.clientX - rect.left < rect.width / 3 ? idx - 1 : idx + 1);
    });
    const sel = $(".recap-year-select", root);
    if (sel) sel.addEventListener("change", () => { const y = Number(sel.value); close(); setTimeout(() => open(y), 270); });
    // Balayage sur écran tactile
    let x0 = null;
    root.addEventListener("touchstart", (e) => { x0 = e.touches[0].clientX; }, { passive: true });
    root.addEventListener("touchend", (e) => {
      if (x0 === null) return;
      const dx = e.changedTouches[0].clientX - x0;
      x0 = null;
      if (Math.abs(dx) > 50) { go(dx < 0 ? idx + 1 : idx - 1); e.preventDefault(); }
    });
  }

  // ------------------------------------------------------------------ Points d'entrée
  function refreshEntry() {
    const list = CV.movies();
    const year = defaultYear(list);
    $$(".recap-year").forEach((el) => { el.textContent = year; });
    const season = isSeason();
    const has = season && compute(year).total > 0;
    $("#recap-open").hidden = !season;
    $("#recap-open").disabled = !list.some(seen);
    $("#recap-banner").hidden = !has;
  }
  $("#recap-open").addEventListener("click", () => open(defaultYear(CV.movies())));
  $("#recap-banner").addEventListener("click", () => open(defaultYear(CV.movies())));
  $("#profile").addEventListener("change", () => setTimeout(refreshEntry, 0));
  document.addEventListener("submit", () => setTimeout(refreshEntry, 800));
  refreshEntry();

  // Pour la fenêtre « Statistiques »
  CV.recap = { compute, yearsOf, dateOf, seen, isSeason, defaultYear, open: (y) => open(y ?? defaultYear(CV.movies())), MONTHS, cap, plural };
  if (location.hash === "#bilan" && isSeason()) open(defaultYear(CV.movies())); // hors saison : la fenêtre Statistiques
})();
