/* Santé · espace partagé (onglet « Partage »).
   Chacun choisit ce qu'il montre (_settings.partage du journal Nutrition, enregistré avec lui) ;
   le serveur (/api/sante/partage) n'envoie que les catégories cochées. Tout membre peut consulter.
   Copier un repas l'ajoute à son propre journal d'aujourd'hui, dans le même repas.
   Sommeil : le serveur envoie les nuits brutes ({ debut, fin, reveils? }), calculées ici avec NutriKit
   comme sur sa propre carte (barres partagées avec sante-sommeil.js via S.sleep.bars).
   Chargé après sante.js : utilise window.Sante.nutrition (réglages, sauvegarde, journal). */
(function () {
  const { $, $$, api, esc, icon, fmt, toast, notifyError } = UI;
  const S = window.Sante || {};
  const N = S.nutrition, K = window.NutriKit;
  if (!N || !K || !$("#pt-members")) return;

  const EMOJIS = [["👏", "Bravo"], ["💪", "Courage"], ["🔥", "En feu"], ["❤️", "J'adore"]];
  const CATS = [["repas", "Repas", "utensils"], ["objectif", "Objectifs", "target"], ["activite", "Activité", "dumbbell"], ["sommeil", "Sommeil", "moon"], ["poids", "Poids", "weight"]];
  const MEAL = Object.fromEntries(K.MEALS.map((m) => [m.id, m]));
  const COLORS = ["#6384FF", "#22C55E", "#F59E0B", "#EC4899", "#06B6D4", "#8B5CF6", "#EF4444", "#84CC16"];
  const OBJ_ICON = { perte: "trending-down", maintien: "heart", masse: "dumbbell" };
  const BOARD = {
    pas: ["Pas cumulés sur les 7 derniers jours.", "partager son activité"],
    seances: ["Séances des 7 derniers jours (à égalité : le plus de minutes).", "partager son activité"],
    regularite: ["Jours avec au moins un aliment noté, sur 7.", "partager ses repas"],
    sommeil: ["Nuits de 7 à 9 h sur les 7 dernières (sieste comprise). À égalité : le plus de nuits notées.", "partager son sommeil"],
  };
  const SLEEP_TONE = { good: "badge-success", warn: "badge-warning", bad: "badge-danger", info: "badge-info" };

  let view = null, loadedAt = 0, loading = null, board = "pas";
  let detail = null, detailDay = null, detailSleep = {}, weightChart = null;

  // ------------------------------------------------------------------ Petits outils
  const n0 = (v) => fmt.number(Math.round(+v || 0));
  const n1 = (v) => fmt.number(+v || 0, (+v || 0) % 1 ? 1 : 0);
  const plural = (n, word) => `${n} ${word}${n > 1 ? "s" : ""}`;
  const litres = (ml) => { const c = Math.round((+ml || 0) / 10); return `${fmt.number(c / 100, c % 100 === 0 ? 0 : c % 10 ? 2 : 1)} L`; };
  const pace = (v) => fmt.number(v, Math.round(v * 100) % 10 ? 2 : 1); // 0,25 · 0,5 · 0,75 kg par semaine
  const signed = (v) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${fmt.number(Math.abs(v), 1)}`;
  const parse = (s) => new Date(s + "T12:00:00");
  function dayLabel(d) {
    const t = N.todayIso();
    if (d === t) return "aujourd'hui";
    if (d === N.addDays(t, -1)) return "hier";
    return parse(d).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "short" });
  }
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const reveilsText = (r) => (r === null ? "" : r === 0 ? "aucun réveil" : plural(r, "réveil"));
  const hm = (m) => `${Math.floor(m / 60)}h${String(Math.round(m) % 60).padStart(2, "0")}`; // 7h30 : version courte
  function color(user) { let h = 0; for (const c of String(user)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return COLORS[h % COLORS.length]; }
  const avatar = (user, nom, cls = "") => `<span class="avatar ${cls}" style="background:${color(user)}" aria-hidden="true">${esc(fmt.initials(nom))}</span>`;
  const seenKey = () => `sante-partage-vu:${(view && view.moi.user) || ""}`;

  // ------------------------------------------------------------------ Chargement
  function load(force) {
    if (loading) return loading;
    if (!force && view && Date.now() - loadedAt < 60000) return Promise.resolve(view);
    loading = api(`/api/sante/partage?jour=${N.todayIso()}`, { silent: true })
      .then((r) => { view = r; loadedAt = Date.now(); render(); return view; })
      .catch((e) => {
        if (!view) $("#pt-members").innerHTML = `<div class="card">${UI.emptyState({ iconName: "alert-triangle", title: "Espace partagé indisponible", text: e.message || "Réessayez dans un instant." })}</div>`;
        else notifyError(e);
      })
      .finally(() => { loading = null; });
    return loading;
  }

  // ------------------------------------------------------------------ Rendu : onglet
  function render() {
    if (!view) return;
    renderMe(); renderReceived(); renderMembers(); renderBoard(); renderBadge();
  }

  function renderMe() {
    const m = view.moi, el = $("#pt-me");
    if (m.systeme) {
      el.innerHTML = `<div class="pt-cta">${icon("info")}<div class="grow"><strong>Compte système</strong><span>Vous pouvez consulter l'espace partagé, mais ce compte n'y apparaît jamais.</span></div></div>`;
      return;
    }
    if (!m.partage) {
      el.innerHTML = `<div class="pt-cta"><span class="oc-icon pt-ic">${icon("users")}</span><div class="grow"><strong>Vous n'êtes pas visible</strong>
        <span>Montrez vos repas, objectifs, séances, nuits ou poids à la famille et aux amis : vous choisissez quoi, et vous pouvez arrêter quand vous voulez.</span></div>
        <button type="button" class="btn btn-sm btn-primary" data-pt-settings>${icon("eye", "icon-sm")}Partager</button></div>`;
      return;
    }
    const cats = CATS.filter(([k]) => m.partage[k]);
    el.innerHTML = `<button type="button" class="obj-pill pt-pill" data-pt-settings>
      <span class="oc-icon pt-ic">${icon("eye", "icon-sm")}</span><strong>Vous partagez</strong>
      ${cats.map(([, label, ic]) => `<span class="op-meta">${icon(ic, "icon-xs")}${esc(label)}</span>`).join("")}
      ${m.partage.classement ? "" : `<span class="op-meta">hors classement</span>`}
      <span class="grow"></span><span class="pt-edit">Modifier</span>${icon("chevron-right", "icon-sm")}</button>`;
  }

  function refText(r) {
    if (r.ref.startsWith("seance:")) return r.seance ? `votre séance de ${esc(r.seance.sport)} (${esc(dayLabel(r.seance.date))})` : "une de vos séances";
    const d = r.ref.slice(5);
    return d === N.todayIso() ? "votre journée" : `votre journée d'${d === N.addDays(N.todayIso(), -1) ? "hier" : `du ${esc(parse(d).toLocaleDateString("fr-FR", { day: "numeric", month: "long" }))}`}`;
  }
  function renderReceived() {
    const el = $("#pt-recus"), list = view.recus || [];
    el.hidden = !list.length;
    if (!list.length) return;
    const seen = +localStorage.getItem(seenKey()) || 0;
    el.innerHTML = `<div class="card"><div class="card-header"><div><h3 class="card-title">${icon("heart")}Encouragements reçus</h3><p class="card-subtitle">Ces 14 derniers jours</p></div></div>
      <ul class="pt-recus-list">${list.slice(0, 8).map((r) => `<li class="${r.at > seen ? "new" : ""}"><span class="pt-emo-big" aria-hidden="true">${r.emoji}</span>
        <span class="grow"><strong>${esc(r.de)}</strong> a encouragé ${refText(r)}</span><small>${esc(fmt.relative(r.at * 1000))}</small></li>`).join("")}</ul></div>`;
  }

  function reactBar(user, ref, groups = {}, mine = false) {
    if (mine) {
      const got = EMOJIS.filter(([e]) => groups[e] && groups[e].n);
      return got.length ? `<div class="pt-react is-mine">${got.map(([e, label]) => `<span class="pt-emo" title="${esc(`${label} : ${groups[e].noms.join(", ")}`)}">${e}<span>${groups[e].n}</span></span>`).join("")}</div>` : "";
    }
    return `<div class="pt-react" data-to="${esc(user)}" data-ref="${esc(ref)}">${EMOJIS.map(([e, label]) => {
      const g = groups[e] || { n: 0, moi: false, noms: [] };
      return `<button type="button" class="pt-emo${g.moi ? " on" : ""}" data-emoji="${e}" aria-pressed="${g.moi}" aria-label="${esc(label)}"
        title="${esc(g.noms.length ? `${label} : ${g.noms.join(", ")}` : label)}">${e}${g.n ? `<span>${g.n}</span>` : ""}</button>`;
    }).join("")}</div>`;
  }

  function objectiveLine(o) {
    if (!o || !o.label) return "";
    return `${o.label}${o.rythme ? ` · ${o.type === "perte" ? "−" : "+"}${pace(o.rythme)} kg/sem.` : ""}`;
  }

  /** Nuit dernière, moyenne sur 7 nuits et mini-barres des 7 derniers jours. */
  function sleepTile(nuits) {
    const t = view.jour, by = K.sleepByDay(nuits), last = by[t], st = K.sleepStats(nuits, t, 7);
    const mini = Array.from({ length: 7 }, (_, i) => N.addDays(t, i - 6)).map((d) => {
      const m = by[d] ? by[d].minutes : 0;
      return `<i${m ? ` style="height:${Math.max(8, Math.min(100, (m / 600) * 100))}%"` : ` class="none"`}></i>`;
    }).join("");
    const facts = last ? [`${K.clockLabel(last.main.bed)} → ${K.clockLabel(last.main.wake)}`, reveilsText(last.reveils)].filter(Boolean) : ["Nuit non notée"];
    if (st.count) facts.push(`moy. ${K.sleepDuration(st.avg)} sur ${plural(st.count, "nuit")}`);
    return `<div class="pt-stat pt-wide pt-sleep"><div class="grow">
        <span class="pt-lbl">${icon("moon", "icon-xs")}Sommeil</span>
        <strong>${last ? K.sleepDuration(last.minutes) : "—"}${last ? "<small> nuit dernière</small>" : ""}</strong>
        <span class="pt-meta">${esc(facts.join(" · "))}</span></div>
      <span class="pt-sleep-bars" title="7 dernières nuits" aria-hidden="true">${mini}</span></div>`;
  }

  function memberCard(m) {
    const me = m.user === view.moi.user, o = m.objectif, stats = [];
    if (m.jour) {
      const goal = o && o.kcal, pct = goal ? Math.min(100, (m.jour.kcal / goal) * 100) : 0;
      stats.push(`<div class="pt-stat pt-wide"><span class="pt-lbl">${icon("utensils", "icon-xs")}Mangé aujourd'hui</span>
        <strong>${n0(m.jour.kcal)}<small>${goal ? ` / ${n0(goal)}` : ""} kcal</small></strong>
        ${goal ? `<div class="progress"><span style="width:${pct}%"></span></div>` : ""}
        <span class="pt-meta">${m.jour.aliments ? `${plural(m.jour.aliments, "aliment")} · ${m.jour.repas.map((r) => MEAL[r].short.toLowerCase()).join(", ")}` : "Rien de noté pour l'instant"}</span></div>`);
    }
    if (m.sommeil) stats.push(sleepTile(m.sommeil.nuits || []));
    if (m.activite) {
      const a = m.activite;
      stats.push(`<div class="pt-stat"><span class="pt-lbl">${icon("footprints", "icon-xs")}Pas</span><strong>${a.pas ? n0(a.pas) : "—"}</strong><span class="pt-meta">${a.pas7 ? `${n0(a.pas7)} en 7 j` : "non notés"}</span></div>`);
      stats.push(`<div class="pt-stat"><span class="pt-lbl">${icon("droplet", "icon-xs")}Eau</span><strong>${a.eau ? litres(a.eau) : "—"}</strong><span class="pt-meta">${a.eau ? "aujourd'hui" : "non notée"}</span></div>`);
      stats.push(`<div class="pt-stat"><span class="pt-lbl">${icon("dumbbell", "icon-xs")}Séances</span><strong>${a.seances7}<small> en 7 j</small></strong>
        <span class="pt-meta">${a.derniere ? `${esc(a.derniere.sport)}, ${esc(dayLabel(a.derniere.date))}` : "Aucune séance"}</span></div>`);
    }
    if (m.poids) {
      stats.push(`<div class="pt-stat"><span class="pt-lbl">${icon("weight", "icon-xs")}Poids</span><strong>${n1(m.poids.kg)}<small> kg</small></strong>
        <span class="pt-meta">${m.poids.delta30 !== null ? `${signed(m.poids.delta30)} kg en 30 j` : esc(dayLabel(m.poids.date))}</span></div>`);
    }
    const sub = objectiveLine(o) || (m.partage.objectif ? "Pas encore d'objectif" : CATS.filter(([k]) => m.partage[k]).map(([, l]) => l).join(" · "));
    const canReact = m.partage.repas || m.partage.activite || m.partage.sommeil;
    return `<article class="card pt-member">
      <header class="pt-head">${avatar(m.user, m.nom)}
        <div class="grow"><div class="pt-name">${esc(m.nom)}${me ? ` <span class="badge">Vous</span>` : ""}</div>
          <div class="pt-sub">${o && o.type ? `<span class="pt-obj obj-${o.type}">${icon(OBJ_ICON[o.type], "icon-xs")}</span>` : ""}${esc(sub)}</div></div>
        <button type="button" class="btn btn-sm" data-pt-open="${esc(m.user)}">Voir${icon("chevron-right", "icon-sm")}</button></header>
      ${stats.length ? `<div class="pt-stats">${stats.join("")}</div>` : ""}
      ${canReact ? reactBar(m.user, `jour:${view.jour}`, m.reactions, me) : ""}
    </article>`;
  }

  function renderMembers() {
    const list = view.membres || [];
    $("#pt-count").textContent = list.length;
    $("#pt-members").innerHTML = list.length ? list.map(memberCard).join("") : `<div class="card">${UI.emptyState({
      iconName: "users", title: "Personne ne partage pour l'instant",
      text: view.moi.partage ? "Vous êtes visible : dès qu'un autre compte activera son partage, il apparaîtra ici." : "Activez votre partage pour montrer l'exemple : chacun choisit ce qu'il montre.",
      actionHtml: view.moi.partage || view.moi.systeme ? "" : `<button type="button" class="btn btn-primary btn-sm" data-pt-settings>${icon("eye", "icon-sm")}Partager</button>`,
    })}</div>`;
  }

  function renderBoard() {
    const rows = (view.classement || {})[board] || [];
    $$("#pt-board-tabs [data-board]").forEach((b) => b.classList.toggle("active", b.dataset.board === board));
    const max = Math.max(1, ...rows.map((r) => r.valeur));
    const value = (r) => board === "pas" ? `${n0(r.valeur)}<small> pas</small>` : board === "seances" ? `${r.valeur}<small> séance${r.valeur > 1 ? "s" : ""}</small>`
      : board === "sommeil" ? `${r.valeur}<small> / 7 nuits</small>` : `${r.valeur}<small> / 7 j</small>`;
    $("#pt-board").innerHTML = rows.length ? rows.map((r, i) => `<div class="list-item pt-rank${r.user === view.moi.user ? " me" : ""}">
        <span class="pt-pos${i < 3 && r.valeur ? ` p${i + 1}` : ""}">${i + 1}</span>${avatar(r.user, r.nom, "sm")}
        <div class="grow"><div class="title">${esc(r.nom)}${r.user === view.moi.user ? " (vous)" : ""}</div>
          <div class="pt-bar"><span style="width:${(r.valeur / max) * 100}%"></span></div>
          ${board === "seances" && r.minutes ? `<div class="sub">${n0(r.minutes)} min au total</div>` : ""}
          ${board === "sommeil" ? `<div class="sub">${r.nuits ? `${plural(r.nuits, "nuit")} notée${r.nuits > 1 ? "s" : ""}` : "aucune nuit notée"}</div>` : ""}</div>
        <strong class="pt-val">${value(r)}</strong></div>`).join("")
      : `<div class="pt-board-empty">Personne pour l'instant : il faut ${BOARD[board][1]} pour y apparaître.</div>`;
    $("#pt-board-hint").textContent = BOARD[board][0];
  }

  function renderBadge() {
    const seen = +localStorage.getItem(seenKey()) || 0;
    const fresh = (view.recus || []).filter((r) => r.at > seen).length;
    const b = $("#c-partage");
    b.hidden = !fresh;
    b.textContent = fresh;
    b.title = fresh ? `${plural(fresh, "nouvel encouragement")}` : "";
  }
  function markSeen() {
    if (!view) return;
    const last = Math.max(0, ...(view.recus || []).map((r) => r.at));
    if (last > (+localStorage.getItem(seenKey()) || 0)) {
      localStorage.setItem(seenKey(), String(last));
      setTimeout(renderBadge, 1500); // on laisse voir les nouveautés un instant
    }
  }

  // ------------------------------------------------------------------ Détail d'un membre
  async function openMember(user) {
    detail = null;
    $("#memberModal-title").textContent = "Chargement…";
    $("#pm-body").innerHTML = `<div class="pt-loading">${icon("users")}<span>Chargement…</span></div>`;
    UI.openModal("memberModal");
    try {
      detail = await api(`/api/sante/partage/${encodeURIComponent(user)}?jour=${N.todayIso()}`, { silent: true });
    } catch (e) {
      $("#memberModal-title").textContent = "Espace partagé";
      $("#pm-body").innerHTML = UI.emptyState({ iconName: "eye", title: "Plus visible", text: e.message });
      return;
    }
    detailDay = detail.jours[0].date;
    detailSleep = detail.partage.sommeil ? K.sleepByDay(detail.sommeil || []) : {};
    renderDetail();
  }

  function renderDetail() {
    const d = detail, p = d.partage;
    $("#memberModal-title").textContent = d.nom;
    const chips = CATS.filter(([k]) => p[k]).map(([, l, ic]) => `<span class="chip">${icon(ic, "icon-xs")}${esc(l)}</span>`).join("");
    let html = `<div class="pm-head">${avatar(d.user, d.nom, "lg")}<div class="grow"><div class="pm-chips">${chips}</div>
      ${d.moi ? `<p class="hint">C'est vous : voici exactement ce que les autres voient.</p>` : ""}</div></div>`;
    if (p.objectif) html += objectiveBlock(d.objectif || {});
    if (p.repas || p.activite || p.sommeil) {
      html += `<div class="pm-days" role="tablist" aria-label="Jour">${d.jours.map((j) => {
        const kcal = j.aliments ? j.aliments.reduce((a, e) => a + (+e.kcal || 0), 0) : null;
        const night = detailSleep[j.date];
        const dt = parse(j.date);
        return `<button type="button" class="pm-day${j.date === detailDay ? " active" : ""}" data-pm-day="${j.date}" role="tab" aria-selected="${j.date === detailDay}">
          <span>${j.date === N.todayIso() ? "Auj." : esc(dt.toLocaleDateString("fr-FR", { weekday: "short" }).replace(".", ""))}</span><strong>${dt.getDate()}</strong>
          <small>${kcal !== null ? (kcal ? n0(kcal) : "—") : night ? hm(night.minutes) : j.seances && j.seances.length ? icon("dumbbell", "icon-xs") : "·"}</small></button>`;
      }).join("")}</div><div id="pm-day"></div>`;
    }
    if (p.sommeil) html += sleepSection();
    if (p.poids) html += `<section class="pm-section"><h4>${icon("weight", "icon-sm")}Poids</h4><div id="pm-weight"></div></section>`;
    $("#pm-body").innerHTML = html;
    if (p.repas || p.activite || p.sommeil) renderDetailDay();
    if (p.poids) renderWeight();
  }

  /** Moyennes sur 7 et 30 nuits, heures habituelles, réveils, et les 7 dernières nuits en barres. */
  function sleepSection() {
    const nuits = detail.sommeil || [], t = N.todayIso();
    const s7 = K.sleepStats(nuits, t, 7), s30 = K.sleepStats(nuits, t, 30);
    if (!s30.count) return `<section class="pm-section pm-sleep-sec"><h4>${icon("moon", "icon-sm")}Sommeil</h4><p class="text-sm text-subtle">Aucune nuit notée ces 30 derniers jours.</p></section>`;
    const tile = (label, value, meta, ic) => `<div class="ss"><div class="ss-label">${icon(ic, "icon-xs")}${label}</div><div class="ss-value">${value}</div><div class="ss-meta">${meta}</div></div>`;
    return `<section class="pm-section pm-sleep-sec"><h4>${icon("moon", "icon-sm")}Sommeil</h4>
      <div class="sleep-stats">
        ${tile("Moyenne 7 nuits", s7.count ? K.sleepDuration(s7.avg) : "—", s7.count ? `${plural(s7.count, "nuit")} notée${s7.count > 1 ? "s" : ""}` : "aucune nuit", "clock")}
        ${tile("Moyenne 30 nuits", K.sleepDuration(s30.avg), `${s30.inRange}/${s30.count} entre 7 et 9&nbsp;h`, "bar-chart")}
        ${tile("Coucher → lever", `${K.clockLabel(s30.bed)}<small> → </small>${K.clockLabel(s30.wake)}`, s30.spread === null ? "en moyenne" : `±&nbsp;${s30.spread}&nbsp;min selon les soirs`, "moon")}
        ${tile("Réveils / nuit", s30.reveils === null ? "—" : fmt.number(s30.reveils, s30.reveils % 1 ? 1 : 0), s30.reveils === null ? "non notés" : `sur ${plural(s30.reveilsKnown, "nuit")}`, "repeat")}
      </div>
      <div class="pm-sleep-bars" id="pm-sleep-bars">${S.sleep ? S.sleep.bars(detailSleep, t, 7, null, detailDay) : ""}</div>
    </section>`;
  }

  function objectiveBlock(o) {
    const goals = o.sportifs || [];
    if (!o.label && !goals.length) return `<section class="pm-section"><h4>${icon("target", "icon-sm")}Objectifs</h4><p class="text-sm text-subtle">Pas encore d'objectif défini.</p></section>`;
    return `<section class="pm-section"><h4>${icon("target", "icon-sm")}Objectifs</h4>
      ${o.label ? `<div class="obj-pill pm-obj obj-${o.type}"><span class="oc-icon">${icon(OBJ_ICON[o.type], "icon-sm")}</span><strong>${esc(o.label)}</strong>
        ${o.rythme ? `<span class="op-meta">${o.type === "perte" ? "−" : "+"}${pace(o.rythme)} kg / sem.</span>` : ""}
        ${o.kcal ? `<span class="op-meta">${n0(o.kcal)} kcal</span>` : ""}
        ${o.macros ? `<span class="op-meta op-macros">P ${n0(o.macros.prot)} · G ${n0(o.macros.gluc)} · L ${n0(o.macros.lip)} g</span>` : ""}
        ${o.cible ? `<span class="op-meta">visé ${n1(o.cible)} kg</span>` : ""}</div>` : ""}
      ${goals.length ? `<div class="pm-goals">${goals.map((g) => `<div class="pm-goal"><div class="row" style="justify-content:space-between"><span>${esc(g.name)}</span>
        <span class="text-subtle">${n1(g.current)} / ${n1(g.target)} ${esc(g.unit)}</span></div><div class="progress ${g.pct >= 100 ? "success" : ""}"><span style="width:${g.pct}%"></span></div></div>`).join("")}</div>` : ""}
    </section>`;
  }

  function foodRow(e, i, mine) {
    const gr = K.grade(e);
    return `<li class="food-row pm-food">
      ${gr.grade ? `<span class="ns ns-${gr.grade}" title="Nutri-Score ${gr.grade.toUpperCase()}${gr.estimated ? " (estimé)" : ""}">${gr.grade.toUpperCase()}</span>` : `<span class="ns ns-none">?</span>`}
      <div class="grow fr-main"><div class="fr-name">${esc(e.name)}${e.brand ? ` <span class="fr-brand">${esc(e.brand)}</span>` : ""}</div>
        <div class="fr-meta">${n1(e.qty)} ${esc(K.unitLabel(e.unit, e.qty))} · P ${n0(e.prot)} · G ${n0(e.gluc)} · L ${n0(e.lip)}</div></div>
      <strong class="fr-kcal">${n0(e.kcal)}<small> kcal</small></strong>
      ${mine ? "" : `<button type="button" class="btn btn-ghost btn-icon btn-sm" data-copy-food="${i}" title="Ajouter à mon journal d'aujourd'hui" aria-label="Ajouter ${esc(e.name)} à mon journal">${icon("plus", "icon-sm")}</button>`}
    </li>`;
  }

  function renderDetailDay() {
    const d = detail, p = d.partage, j = d.jours.find((x) => x.date === detailDay);
    if (!j) return;
    const ref = `jour:${j.date}`;
    let html = `<div class="pm-day-head"><h4>${esc(cap(dayLabel(j.date)))}</h4>${reactBar(d.user, ref, d.reactions[ref], d.moi)}</div>`;
    if (p.sommeil) {
      const n = detailSleep[j.date];
      if (n) {
        const v = K.sleepVerdict(n.minutes), c = K.sleepCycles(n.minutes);
        html += `<div class="pm-night">${icon("moon", "icon-sm")}<strong>${K.sleepDuration(n.minutes)}</strong>
          <span>${K.clockLabel(n.main.bed)} → ${K.clockLabel(n.main.wake)}</span><span>${c ? `≈&nbsp;${plural(c, "cycle")}` : "moins d'un cycle"}</span>
          ${n.reveils !== null ? `<span>${reveilsText(n.reveils)}</span>` : ""}<span class="badge ${SLEEP_TONE[v.tone]}">${esc(v.label)}</span></div>`;
      } else html += `<p class="pm-empty">${icon("moon", "icon-sm")}Nuit non notée.</p>`;
    }
    if (p.repas) {
      const list = j.aliments || [];
      if (list.length) {
        const t = K.totals(list), a = K.analyzeDay(list, { goal: (d.objectif && d.objectif.kcal) || 2000 });
        html += `<div class="pm-total"><strong>${n0(t.kcal)}<small> kcal</small></strong><span>P ${n0(t.prot)} g · G ${n0(t.gluc)} g · L ${n0(t.lip)} g</span>
          ${a ? `<span class="pm-grade" title="Qualité de la journée">${`<span class="ns ns-${a.grade}">${a.grade.toUpperCase()}</span>`} ${a.score}/100</span>` : ""}</div>`;
        const groups = K.MEALS.map((m) => ({ ...m, rows: list.map((e, i) => ({ e, i })).filter(({ e }) => e.meal === m.id) }));
        const loose = list.map((e, i) => ({ e, i })).filter(({ e }) => !MEAL[e.meal]);
        if (loose.length) groups.push({ id: "", label: "Autres", icon: "inbox", rows: loose });
        html += groups.filter((g) => g.rows.length).map((g) => `<section class="meal pm-meal">
          <header class="meal-head"><span class="meal-icon m-${g.id || "none"}">${icon(g.icon)}</span>
            <div class="grow"><div class="meal-name">${esc(g.label)}</div><div class="meal-kcal">${n0(g.rows.reduce((s, { e }) => s + (+e.kcal || 0), 0))} kcal</div></div>
            ${d.moi ? "" : `<button type="button" class="btn btn-sm" data-copy-meal="${g.id}">${icon("copy", "icon-sm")}<span>Copier le repas</span></button>`}</header>
          <ul class="meal-items">${g.rows.map(({ e, i }) => foodRow(e, i, d.moi)).join("")}</ul></section>`).join("");
      } else html += `<p class="pm-empty">${icon("utensils", "icon-sm")}Rien de noté ce jour-là.</p>`;
    }
    if (p.activite) {
      html += `<div class="pm-act"><span>${icon("footprints", "icon-sm")}${j.pas ? `<strong>${n0(j.pas)}</strong> pas` : "pas non notés"}</span><span>${icon("droplet", "icon-sm")}${j.eau ? `<strong>${litres(j.eau)}</strong> d'eau` : "eau non notée"}</span>
        <span>${icon("dumbbell", "icon-sm")}<strong>${(j.seances || []).length}</strong> séance${(j.seances || []).length > 1 ? "s" : ""}</span></div>`;
      html += (j.seances || []).map((s) => {
        const r = `seance:${s.id}`;
        return `<div class="pm-session"><div class="pm-session-head"><div class="grow"><strong>${esc(s.sport)}</strong><span>${s.duration ? `${n0(s.duration)} min` : ""}${s.exercises.length ? ` · ${plural(s.exercises.length, "exercice")}` : ""}</span></div>
          ${reactBar(d.user, r, d.reactions[r], d.moi)}</div>
          ${s.exercises.length ? `<div class="table-wrap"><table class="table table-compact"><thead><tr><th>Exercice</th><th class="num">Séries</th><th class="num">Rép.</th><th class="num">Charge</th></tr></thead>
            <tbody>${s.exercises.map((e) => `<tr><td>${esc(e.name)}</td><td class="num">${esc(e.sets || "—")}</td><td class="num">${esc(e.reps || "—")}</td><td class="num">${esc(e.weight || "—")}</td></tr>`).join("")}</tbody></table></div>` : ""}
        </div>`;
      }).join("");
    }
    $("#pm-day").innerHTML = html;
  }

  function renderWeight() {
    const ws = detail.poids || [], el = $("#pm-weight");
    if (weightChart) { weightChart.destroy(); weightChart = null; }
    if (!ws.length) { el.innerHTML = `<p class="text-sm text-subtle">Aucune pesée ces 90 derniers jours.</p>`; return; }
    const last = ws[ws.length - 1], first = ws[0];
    const target = detail.objectif && detail.objectif.cible;
    el.innerHTML = `<div class="pm-weight-head"><strong>${n1(last.kg)}<small> kg</small></strong><span>le ${esc(parse(last.date).toLocaleDateString("fr-FR", { day: "numeric", month: "long" }))}</span>
      ${ws.length > 1 ? `<span class="op-meta">${signed(Math.round((last.kg - first.kg) * 10) / 10)} kg depuis le ${esc(parse(first.date).toLocaleDateString("fr-FR", { day: "numeric", month: "short" }))}</span>` : ""}</div>
      ${ws.length > 1 && window.Chart ? `<div class="chart-box pm-chart"><canvas id="pm-weight-chart"></canvas></div>` : ""}`;
    if (ws.length < 2 || !window.Chart) return;
    const c = UI.chartColors();
    weightChart = new Chart($("#pm-weight-chart"), {
      type: "line",
      data: {
        labels: ws.map((w) => parse(w.date).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })),
        datasets: [
          { label: "Poids", data: ws.map((w) => w.kg), borderColor: "#84CC16", backgroundColor: "rgba(132,204,22,0.15)", fill: true, tension: 0.3, borderWidth: 2, pointRadius: 3, pointBackgroundColor: "#84CC16" },
          ...(target ? [{ label: "Poids visé", data: ws.map(() => target), borderColor: c.text, borderDash: [5, 5], borderWidth: 1, pointRadius: 0, fill: false }] : []),
        ],
      },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: (i) => `${fmt.number(i.parsed.y, 1)} kg${i.datasetIndex ? " (visé)" : ""}` } } },
        scales: { x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 6 } }, y: { ticks: { callback: (v) => `${v} kg` } } } },
    });
  }

  // ------------------------------------------------------------------ Copier dans son journal
  async function copyEntries(list, message) {
    const t = N.todayIso();
    const stamp = Date.now();
    const fresh = list.map((e, i) => ({ ...e, id: (stamp + i).toString(36) }));
    return N.commit(() => { const data = N.data(); (data[t] ||= []).push(...fresh); }, message);
  }
  const mealPhrase = (id) => (MEAL[id] ? `votre ${MEAL[id].label.toLowerCase()}` : "votre journal");

  // ------------------------------------------------------------------ Encourager
  async function react(btn) {
    const bar = btn.closest(".pt-react"), to = bar.dataset.to, ref = bar.dataset.ref, emoji = btn.dataset.emoji;
    btn.disabled = true;
    try {
      const r = await api("/api/sante/encourager", { body: { to, ref, emoji }, silent: true });
      if (view) {
        const m = view.membres.find((x) => x.user === to);
        if (m && ref === `jour:${view.jour}`) m.reactions = r.reactions;
      }
      if (detail && detail.user === to) detail.reactions[ref] = r.reactions;
      // Même journée affichée dans la carte et dans le détail : les deux barres restent d'accord.
      $$(`.pt-react[data-to="${CSS.escape(to)}"][data-ref="${CSS.escape(ref)}"]`).forEach((b) => { b.outerHTML = reactBar(to, ref, r.reactions, false); });
      if (r.ajoute && navigator.vibrate) navigator.vibrate(12);
    } catch (e) { btn.disabled = false; notifyError(e); }
  }

  // ------------------------------------------------------------------ Réglages du partage
  function openSettings() {
    const p = N.settings().partage || {};
    const fresh = !p.actif && p.repas === undefined;
    $("#pt-actif").checked = !!p.actif || fresh;
    const def = { repas: true, objectif: true, activite: true, sommeil: true, poids: false, classement: true };
    $$("#pt-cats input[name]").forEach((i) => { i.checked = fresh ? def[i.name] : i.name === "classement" ? p.classement !== false : !!p[i.name]; });
    syncSettings();
    UI.openModal("partageModal");
  }
  function syncSettings() { $("#pt-cats").classList.toggle("is-off", !$("#pt-actif").checked); }
  $("#pt-actif").addEventListener("change", syncSettings);
  $("#pt-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const next = { actif: $("#pt-actif").checked };
    $$("#pt-cats input[name]").forEach((i) => { next[i.name] = i.checked; });
    const shown = CATS.filter(([k]) => next[k]).map(([, l]) => l.toLowerCase());
    if (next.actif && !shown.length) return toast("Cochez au moins une catégorie, ou désactivez le partage.", "warning");
    const msg = next.actif ? `Partage enregistré : les autres voient ${shown.join(", ").replace(/, ([^,]*)$/, " et $1")}.` : "Partage arrêté : plus rien n'est visible.";
    const btn = $('#partageModal [type="submit"]');
    UI.busy(btn, true);
    const ok = await N.commit(() => { N.settings().partage = next; }, msg);
    UI.busy(btn, false);
    if (ok) { UI.closeModal("partageModal"); load(true); }
  });

  // ------------------------------------------------------------------ Événements
  $("[data-panel=\"partage\"]").addEventListener("click", (e) => {
    if (e.target.closest("[data-pt-settings]")) return openSettings();
    const o = e.target.closest("[data-pt-open]");
    if (o) return openMember(o.dataset.ptOpen);
    const b = e.target.closest(".pt-react [data-emoji]");
    if (b) return react(b);
    const t = e.target.closest("#pt-board-tabs [data-board]");
    if (t) { board = t.dataset.board; renderBoard(); }
  });
  $("#pt-refresh").addEventListener("click", () => load(true));
  $("#pm-body").addEventListener("click", async (e) => {
    const b = e.target.closest(".pt-react [data-emoji]");
    if (b) return react(b);
    const day = e.target.closest("[data-pm-day]") || e.target.closest("#pm-sleep-bars [data-day]");
    if (day) {
      const d = day.dataset.pmDay || day.dataset.day;
      if (!detail || !detail.jours.some((x) => x.date === d)) return;
      detailDay = d;
      $$("#pm-body [data-pm-day]").forEach((x) => { const on = x.dataset.pmDay === detailDay; x.classList.toggle("active", on); x.setAttribute("aria-selected", on); });
      $$("#pm-sleep-bars [data-day]").forEach((x) => x.classList.toggle("cur", x.dataset.day === detailDay));
      return renderDetailDay();
    }
    const j = detail && detail.jours.find((x) => x.date === detailDay);
    if (!j) return;
    const food = e.target.closest("[data-copy-food]");
    if (food) {
      const it = j.aliments[+food.dataset.copyFood];
      if (!it) return;
      UI.busy(food, true);
      await copyEntries([it], `${it.name} ajouté à ${mealPhrase(it.meal)} d'aujourd'hui.`);
      UI.busy(food, false);
      return;
    }
    const meal = e.target.closest("[data-copy-meal]");
    if (meal) {
      const id = meal.dataset.copyMeal;
      const list = j.aliments.filter((x) => (id ? x.meal === id : !MEAL[x.meal]));
      if (!list.length) return;
      UI.busy(meal, true);
      await copyEntries(list, `Repas de ${detail.nom} copié dans ${mealPhrase(id)} d'aujourd'hui (${plural(list.length, "aliment")}).`);
      UI.busy(meal, false);
    }
  });

  $("#sante-tabs").addEventListener("tab:change", (e) => {
    if (e.detail !== "partage") return;
    load(false).then(() => markSeen());
  });

  load(false); // pour le badge des nouveaux encouragements
})();
