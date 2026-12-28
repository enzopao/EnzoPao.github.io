/* Santé · sommeil (carte « Sommeil » de l'onglet « Aujourd'hui »).
   Nuits : _sleep du journal Nutrition = [{ id, debut: "aaaa-mm-jjThh:mm", fin: "aaaa-mm-jjThh:mm", reveils? }]
   en heure locale, enregistrées avec le reste du journal (N.commit). Une nuit compte pour le jour du réveil.
   Calculs (durées, moyennes, cycles de 90 min) : NutriKit. La courbe « Sommeil » de Progression est dans nutrition.js.
   Une entrée illisible n'est jamais supprimée : elle est seulement ignorée à l'affichage. */
(function () {
  const { $, $$, esc, icon, fmt, toast } = UI;
  const S = window.Sante || {};
  const N = S.nutrition, K = window.NutriKit;
  if (!N || !K || !$("#sleep-card")) return;

  const TONE = { good: "badge-success", warn: "badge-warning", bad: "badge-danger", info: "badge-info" };
  const TONE_ICON = { good: "check-circle", warn: "alert-triangle", bad: "alert-circle", info: "info" };
  let period = 7, editing = null, histLimit = 40;

  // ------------------------------------------------------------------ Données
  const nights = () => (Array.isArray(N.data()._sleep) ? N.data()._sleep : []);
  const store = () => { const d = N.data(); if (!Array.isArray(d._sleep)) d._sleep = []; return d._sleep; };
  const findRaw = (id) => nights().find((n) => n && String(n.id) === String(id));
  const goal = () => N.sleepGoalMin();

  // ------------------------------------------------------------------ Petits outils
  const parse = (s) => new Date(s + "T12:00:00");
  const dur = K.sleepDuration, clock = K.clockLabel;
  const num = (v) => fmt.number(v, v % 1 ? 1 : 0);
  const plural = (n, w) => `${num(n)}\u00a0${w}${n >= 2 ? "s" : ""}`;
  const short = (d, o = { day: "numeric", month: "short" }) => parse(d).toLocaleDateString("fr-FR", o);
  /** Nuit qui se termine le jour d : « Nuit dernière », « Nuit du 26 au 27 déc. ». */
  function nightLabel(d) {
    if (d === N.todayIso()) return "Nuit dernière";
    const p = N.addDays(d, -1), a = parse(p), b = parse(d);
    return `Nuit du ${a.getMonth() === b.getMonth() ? a.getDate() : short(p)} au ${short(d)}`;
  }
  const round5 = (m) => (Math.round(m / 5) * 5) % 1440;
  const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);
  const cyclesText = (n) => (n ? `≈\u00a0${plural(n, "cycle")}` : "moins d'un cycle");
  const reveilsText = (r) => (r === null ? "réveils non notés" : r === 0 ? "aucun réveil" : plural(r, "réveil"));
  function badge(min) {
    const v = K.sleepVerdict(min);
    return `<span class="badge ${TONE[v.tone]}">${icon(TONE_ICON[v.tone], "icon-xs")}${esc(v.label)}</span>`;
  }
  /** Cycles de 90 min : une case par cycle, remplie selon la durée (comme les verres d'eau). */
  function cyclesHtml(min) {
    const n = Math.max(5, Math.min(12, Math.ceil(Math.max(min, goal()) / 90)));
    return Array.from({ length: n }, (_, i) => `<span class="cyc"><i style="width:${Math.max(0, Math.min(1, min / 90 - i)) * 100}%"></i></span>`).join("");
  }

  /** Barres jour par jour (zone 7-9 h en fond, objectif en pointillés si connu), jusqu'au jour `end` inclus.
      Partagé avec l'espace partagé (S.sleep.bars) : chaque barre porte data-day. */
  function barsHtml(by, end, period, goalMin, current) {
    const days = Array.from({ length: period }, (_, i) => N.addDays(end, i - period + 1));
    const mins = days.map((d) => (by[d] ? by[d].minutes : null));
    const top = Math.max(600, ...mins.filter((m) => m !== null));
    const pct = (m) => `${Math.round((m / top) * 1000) / 10}%`;
    const bars = days.map((d, i) => {
      const m = mins[i], name = short(d, { weekday: "long", day: "numeric", month: "long" });
      const label = esc(`${name} : ${m === null ? "pas de nuit notée" : dur(m)}`);
      return `<button type="button" class="sb${d === current ? " cur" : ""}${m === null ? " none" : ""}" data-day="${d}" aria-label="${label}" title="${label}">
        <i style="height:${m === null ? "0" : pct(m)}"></i></button>`;
    }).join("");
    const labels = period <= 7
      ? days.map((d) => `<span>${esc(parse(d).toLocaleDateString("fr-FR", { weekday: "narrow" }))}</span>`).join("")
      : `<span>${esc(short(days[0]))}</span><span>${esc(short(days[days.length - 1]))}</span>`;
    return `
      <div class="sb-plot" style="--band-lo:${pct(420)};--band-h:${pct(120)};--goal:${goalMin ? pct(goalMin) : "0"}">
        <span class="sb-band" aria-hidden="true"></span>${goalMin ? `<span class="sb-goal" aria-hidden="true"></span>` : ""}
        <div class="sb-cols" style="grid-template-columns:repeat(${period}, minmax(0, 1fr))">${bars}</div>
      </div>
      <div class="sb-labels${period <= 7 ? "" : " ends"}" ${period <= 7 ? `style="grid-template-columns:repeat(${period}, minmax(0, 1fr))"` : ""}>${labels}</div>
      <div class="sb-legend"><span><i class="k-band"></i>Repère 7 à 9&nbsp;h</span>${goalMin ? `<span><i class="k-goal"></i>Objectif ${dur(goalMin)}</span>` : ""}</div>`;
  }

  // ------------------------------------------------------------------ Carte
  function render() {
    const day = N.day(), today = N.todayIso();
    const by = K.sleepByDay(nights()), cur = by[day];
    $("#sleep-day").textContent = nightLabel(day);
    const vb = $("#sleep-verdict");
    vb.hidden = !cur;
    if (cur) {
      const v = K.sleepVerdict(cur.minutes);
      vb.className = `badge ${TONE[v.tone]}`;
      vb.innerHTML = `${icon(TONE_ICON[v.tone], "icon-xs")}${esc(v.label)}`;
    }
    if (cur) {
      const m = cur.main, c = K.sleepCycles(cur.minutes);
      $("#sleep-main").innerHTML = `
        <button type="button" class="sleep-amount" data-sleep-edit="${esc(m.id)}" title="Modifier cette nuit">
          <strong>${dur(cur.minutes)}</strong><span>/ ${dur(goal())}</span>${icon("edit", "icon-sm")}
        </button>
        <div class="sleep-cycles" title="Un cycle de sommeil dure environ 90 minutes">${cyclesHtml(cur.minutes)}</div>
        <div class="sleep-facts">
          <span class="sf-time">${icon("moon", "icon-xs")}${clock(m.bed)}<span class="sf-arrow">→</span>${icon("sunrise", "icon-xs")}${clock(m.wake)}</span>
          <span>${cyclesText(c)}</span>
          <span>${reveilsText(cur.reveils)}</span>
        </div>
        ${cur.nights.length > 1 ? `<p class="text-xs text-subtle">${cur.nights.length} périodes de sommeil ce jour-là (sieste comprise) : durées additionnées.</p>` : ""}`;
    } else {
      $("#sleep-main").innerHTML = `
        <div class="sleep-empty">
          <strong>—</strong>
          <span>${day === today ? "Pas encore de nuit notée ce matin." : "Aucune nuit notée pour ce jour."}<br>Coucher, réveil et réveils (facultatif) : c'est rapide.</span>
        </div>`;
    }
    $("#sleep-add").innerHTML = cur ? `${icon("edit", "icon-sm")}<span>Modifier</span>` : `${icon("plus", "icon-sm")}<span>Noter ma nuit</span>`;
    $("#sleep-add").dataset.edit = cur ? String(cur.main.id) : "";
    renderAverages(day, by);
  }

  function renderAverages(day, by) {
    const today = N.todayIso(), st = K.sleepStats(nights(), day, period), g = goal();
    $("#sleep-avg-sub").textContent = `${day === today ? `${period} dernières nuits` : `${period} nuits jusqu'au ${short(day)}`} · ${st.count} notée${st.count > 1 ? "s" : ""}`;
    if (!st.count) {
      $("#sleep-stats").innerHTML = `<p class="sleep-none">${icon("moon", "icon-sm")}<span>Notez quelques nuits pour voir votre durée moyenne, vos heures de coucher et de lever et vos réveils.</span></p>`;
    } else {
      const diff = st.avg - g;
      const vsGoal = Math.abs(diff) < 10 ? "dans l'objectif" : `${diff > 0 ? "+" : "−"}${dur(Math.abs(diff))} vs objectif`;
      const tile = (label, value, meta, ic) => `<div class="ss"><div class="ss-label">${icon(ic, "icon-xs")}${label}</div><div class="ss-value">${value}</div><div class="ss-meta">${meta}</div></div>`;
      $("#sleep-stats").innerHTML =
        tile("Durée moyenne", dur(st.avg), esc(vsGoal), "clock") +
        tile("Coucher", clock(st.bed), st.spread === null ? "&nbsp;" : `±&nbsp;${st.spread}&nbsp;min selon les soirs`, "moon") +
        tile("Lever", clock(st.wake), st.count >= 2 ? `${st.inRange}/${st.count} nuits entre 7 et 9&nbsp;h` : "&nbsp;", "sunrise") +
        tile("Réveils / nuit", st.reveils === null ? "—" : num(st.reveils), st.reveils === null ? "non notés" : `sur ${plural(st.reveilsKnown, "nuit")} renseignée${st.reveilsKnown > 1 ? "s" : ""}`, "repeat");
    }
    $("#sleep-bars").innerHTML = barsHtml(by, day, period, g, day);
    // Cycles : heures d'endormissement pour se réveiller en fin de cycle (90 min, 15 min pour s'endormir)
    const wake = st.wake !== null ? round5(st.wake) : 7 * 60, b = K.sleepBedtimes(wake);
    $("#sleep-tip").innerHTML = `${icon("sparkles", "icon-xs")}<span>Pour vous lever vers <strong>${clock(wake)}</strong> en fin de cycle, couchez-vous vers <strong>${clock(b[1].at)}</strong> (5 cycles) ou <strong>${clock(b[0].at)}</strong> (6 cycles). Repères indicatifs, pas un avis médical.</span>`;
  }

  $("#sleep-period").addEventListener("click", (e) => {
    const b = e.target.closest("[data-nights]");
    if (!b) return;
    period = +b.dataset.nights;
    $$("#sleep-period button").forEach((x) => { x.classList.toggle("active", x === b); x.setAttribute("aria-pressed", String(x === b)); });
    render();
  });
  $("#sleep-bars").addEventListener("click", (e) => { const b = e.target.closest("[data-day]"); if (b && b.dataset.day !== N.day()) N.setDay(b.dataset.day); });
  $("#sleep-main").addEventListener("click", (e) => { const b = e.target.closest("[data-sleep-edit]"); if (b) openNight(findRaw(b.dataset.sleepEdit)); });
  $("#sleep-add").addEventListener("click", (e) => { const id = e.currentTarget.dataset.edit; openNight(id ? findRaw(id) : null, N.day()); });
  $("#sleep-history").addEventListener("click", () => { histLimit = 40; renderHistory(); UI.openModal("sleepHistoryModal"); });

  // ------------------------------------------------------------------ Saisie d'une nuit
  /** Heures proposées pour la nuit qui se termine le jour d : réveil et coucher habituels (30 dernières nuits), sinon 7 h et 23 h. */
  function defaults(d) {
    const st = K.sleepStats(nights(), N.todayIso(), 30);
    const wake = st.wake !== null ? round5(st.wake) : 7 * 60, bed = st.bed !== null ? round5(st.bed) : 23 * 60;
    const now = new Date();
    let end = parse(d);
    end.setHours(Math.floor(wake / 60), wake % 60, 0, 0);
    if (end > now) { end = new Date(now); end.setMinutes(end.getMinutes() - (end.getMinutes() % 5), 0, 0); }
    let start = new Date(end);
    start.setHours(Math.floor(bed / 60), bed % 60, 0, 0);
    if (start >= end) start.setDate(start.getDate() - 1);
    if (end - start > 14 * 3600e3) start = new Date(end - 8 * 3600e3);
    return { debut: K.sleepStamp(start), fin: K.sleepStamp(end) };
  }
  /** Le dernier jour (aujourd'hui compris) sans nuit notée, sur 30 jours : pratique pour rattraper un oubli. */
  function firstFreeDay() {
    const by = K.sleepByDay(nights());
    for (let i = 0, d = N.todayIso(); i < 30; i++, d = N.addDays(d, -1)) if (!by[d]) return d;
    return N.todayIso();
  }
  function openNight(raw, d) {
    const n = raw ? K.sleepNight(raw) : null;
    editing = n ? raw : null;
    const v = n ? { debut: n.debut, fin: n.fin } : defaults(d || firstFreeDay());
    $("#sl-debut").value = v.debut;
    $("#sl-fin").value = v.fin;
    $("#sl-fin").max = $("#sl-debut").max = K.sleepStamp(new Date());
    $("#sl-reveils").value = n && n.reveils !== null ? n.reveils : "";
    $("#sleepModal-title").textContent = n ? "Modifier la nuit" : "Noter ma nuit";
    $("#sl-delete").hidden = !n;
    preview();
    UI.openModal("sleepModal");
  }
  function readForm() {
    const r = $("#sl-reveils").value.trim();
    const e = { id: editing ? editing.id : Date.now(), debut: $("#sl-debut").value, fin: $("#sl-fin").value };
    if (r !== "") e.reveils = Number.isInteger(+r) ? +r : r;
    return e;
  }
  function preview() {
    const e = readForm(), err = K.sleepCheck(e, nights());
    const box = $("#sl-preview");
    if (err) {
      box.className = "sl-preview warn";
      box.innerHTML = `${icon("alert-triangle", "icon-sm")}<span>${esc(err)}</span>`;
      return err;
    }
    const n = K.sleepNight(e);
    box.className = "sl-preview";
    box.innerHTML = `<div class="slp-main"><strong>${dur(n.minutes)}</strong>${badge(n.minutes)}</div>
      <div class="sleep-cycles sm">${cyclesHtml(n.minutes)}</div>
      <div class="text-sm text-subtle">${n.cycles ? `${cyclesText(n.cycles)} de 90&nbsp;min` : "moins d'un cycle de 90&nbsp;min"} · ${esc(lower(nightLabel(n.day)))} · ${reveilsText(n.reveils)}</div>`;
    return null;
  }
  ["input", "change"].forEach((t) => $("#sl-form").addEventListener(t, preview));
  $("#sl-form").addEventListener("click", (e) => {
    const b = e.target.closest("[data-rv]");
    if (!b) return;
    const cur = +$("#sl-reveils").value || 0; // vide = 0 : « + » donne 1
    $("#sl-reveils").value = Math.max(0, Math.min(30, cur + +b.dataset.rv));
    preview();
  });
  $("#sl-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const err = preview();
    if (err) return toast(err, "warning");
    const entry = readForm(), wasEditing = !!editing;
    const ok = await N.commit(() => {
      const list = store();
      const i = wasEditing ? list.findIndex((n) => n && String(n.id) === String(entry.id)) : -1;
      if (i >= 0) list[i] = entry; else list.push(entry);
    }, wasEditing ? "Nuit modifiée." : "Nuit enregistrée.");
    if (!ok) return;
    UI.closeModal("sleepModal");
    const d = entry.fin.slice(0, 10);
    if ($("#sleepHistoryModal").classList.contains("open")) renderHistory();
    else if (d !== N.day()) N.setDay(d);
  });
  $("#sl-delete").addEventListener("click", async () => {
    if (!editing) return;
    const n = K.sleepNight(editing);
    const yes = await UI.confirm({ title: "Supprimer cette nuit ?", message: n ? `${nightLabel(n.day)} : ${dur(n.minutes)} (${clock(n.bed)} → ${clock(n.wake)}).` : "", confirmText: "Supprimer", danger: true });
    if (!yes) return;
    const id = editing.id;
    const ok = await N.commit(() => { const list = store(); const i = list.findIndex((x) => x && String(x.id) === String(id)); if (i >= 0) list.splice(i, 1); }, "Nuit supprimée.");
    if (!ok) return;
    UI.closeModal("sleepModal");
    if ($("#sleepHistoryModal").classList.contains("open")) renderHistory();
  });

  // ------------------------------------------------------------------ Historique
  function renderHistory() {
    const all = K.sleepNights(nights()).reverse();
    const days = Object.values(K.sleepByDay(nights())); // une sieste s'ajoute à la nuit du même jour
    const head = `<div class="sh-top">
        <div class="text-sm text-subtle">${days.length ? `${plural(days.length, "nuit")} notée${days.length > 1 ? "s" : ""} · moyenne ${dur(days.reduce((a, d) => a + d.minutes, 0) / days.length)}` : "&nbsp;"}</div>
        <button type="button" class="btn btn-sm btn-primary" data-sh-add>${icon("plus", "icon-sm")}Ajouter une nuit</button>
      </div>`;
    if (!all.length) {
      $("#sh-body").innerHTML = head + UI.emptyState({ iconName: "moon", title: "Aucune nuit notée", text: "Notez l'heure du coucher et du réveil : la durée, les cycles et vos moyennes sont calculés pour vous." });
      return;
    }
    let month = "", html = "";
    for (const n of all.slice(0, histLimit)) {
      const m = n.end.toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
      if (m !== month) { month = m; html += `<div class="sh-month">${esc(m.charAt(0).toUpperCase() + m.slice(1))}</div>`; }
      html += `<button type="button" class="sh-row" data-sleep-edit="${esc(n.id)}" aria-label="${esc(`${nightLabel(n.day)} : ${dur(n.minutes)}, modifier`)}">
        <span class="sh-date"><strong>${n.end.getDate()}</strong><small>${esc(n.end.toLocaleDateString("fr-FR", { weekday: "short" }))}</small></span>
        <span class="sh-info">
          <span class="sh-line"><strong>${dur(n.minutes)}</strong><span class="text-subtle">${clock(n.bed)} → ${clock(n.wake)}</span></span>
          <small>${cyclesText(n.cycles)} · ${reveilsText(n.reveils)}</small>
        </span>
        ${badge(n.minutes)}
      </button>`;
    }
    const more = all.length > histLimit ? `<button type="button" class="btn btn-sm sh-more" data-sh-more>Afficher les nuits plus anciennes (${all.length - histLimit})</button>` : "";
    $("#sh-body").innerHTML = `${head}<div class="sh-list">${html}</div>${more}`;
  }
  $("#sh-body").addEventListener("click", (e) => {
    if (e.target.closest("[data-sh-add]")) return openNight(null);
    if (e.target.closest("[data-sh-more]")) { histLimit += 60; return renderHistory(); }
    const r = e.target.closest("[data-sleep-edit]");
    if (r) openNight(findRaw(r.dataset.sleepEdit));
  });

  S.sleep = { render, bars: barsHtml, nightLabel };
  render();
})();
