/* Santé · partie Fitness (onglet « Activité » et courbe de poids de l'onglet « Objectif »).
   Format conservé : { weightHistory: [{date: "jj/mm/aaaa", weight}], sessions: [...], goals: [...] }
   Chargé après nutrition.js : s'ajoute à l'espace commun window.Sante. */
(function () {
  const { $, $$, api, esc, icon, fmt, toast, notifyError } = UI;
  const S = (window.Sante ||= {});

  let data = UI.data("sport-data") || {};
  if (typeof data !== "object" || Array.isArray(data)) data = {};
  ["weightHistory", "sessions", "goals"].forEach((k) => { if (!Array.isArray(data[k])) data[k] = []; });

  const SPORTS = {
    "Musculation et force": ["Musculation", "Haltérophilie", "Powerlifting", "Crossfit", "Street Workout"],
    "Cardio et endurance": ["Course à pied", "Vélo / Cyclisme", "Natation", "Rameur", "Corde à sauter"],
    "Sports de combat": ["Boxe Anglaise", "Boxe Thaï / Kickboxing", "MMA", "Judo / JJB", "Lutte"],
    "Sports collectifs": ["Football", "Basketball", "Rugby", "Handball", "Volleyball"],
    "Sports de raquette": ["Tennis", "Badminton", "Tennis de Table", "Padel / Squash"],
    "Bien-être et autres": ["Yoga / Pilates", "Escalade", "Randonnée", "Autre"],
  };
  const FAMILY = [
    ["Musculation et force", "dumbbell", "#84CC16"], ["Cardio et endurance", "activity", "#06B6D4"], ["Sports de combat", "zap", "#EF4444"],
    ["Sports collectifs", "users", "#F59E0B"], ["Sports de raquette", "target", "#8B5CF6"], ["Bien-être et autres", "heart", "#EC4899"],
  ];
  function family(sport) {
    for (const [name, ic, color] of FAMILY) if ((SPORTS[name] || []).includes(sport)) return { ic, color };
    return { ic: "activity", color: "#64748B" };
  }
  $("#s-sport").innerHTML = Object.entries(SPORTS).map(([g, list]) => `<optgroup label="${esc(g)}">${list.map((s) => `<option>${esc(s)}</option>`).join("")}</optgroup>`).join("");

  // ------------------------------------------------------------ Dates
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const frDate = () => new Date().toLocaleDateString("fr-FR");
  /** Les pesées sont stockées en « jj/mm/aaaa ». */
  function weightDate(s) {
    const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(s));
    return m ? new Date(+m[3], +m[2] - 1, +m[1]) : new Date(s);
  }
  const sessionDate = (s) => new Date(String(s.date) + "T12:00:00");
  const sortedWeights = () => [...data.weightHistory].sort((a, b) => weightDate(a.date) - weightDate(b.date));
  const sortedSessions = () => [...data.sessions].sort((a, b) => String(b.date).localeCompare(String(a.date)) || b.id - a.id);
  const duration = (m) => { m = Math.round(+m || 0); return m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? " " + String(m % 60).padStart(2, "0") : ""}` : `${m} min`; };

  async function save(message) {
    try {
      await api("/api/sport/save", { body: data });
      if (message) toast(message);
      return true;
    } catch (e) { notifyError(e); return false; }
  }

  // ------------------------------------------------------------ Vue d'ensemble
  let weightChart = null, activityChart = null;

  function goalPct(g) {
    const cur = +g.current, tgt = +g.target;
    if (g.start !== undefined && +g.start !== tgt) return Math.max(0, Math.min(100, ((cur - g.start) / (tgt - g.start)) * 100));
    if (tgt <= 0) return 0;
    return Math.max(0, Math.min(100, (cur / tgt) * 100));
  }

  function streakWeeks() {
    // Nombre de semaines consécutives (jusqu'à la semaine en cours ou la précédente) avec au moins une séance
    const weekKey = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x.getTime(); };
    const weeks = new Set(data.sessions.map((s) => weekKey(sessionDate(s))));
    let cursor = weekKey(new Date());
    if (!weeks.has(cursor)) cursor -= 7 * 86400000;
    let n = 0;
    while (weeks.has(cursor)) { n++; cursor -= 7 * 86400000; }
    return n;
  }

  function renderOverview() {
    const ws = sortedWeights();
    const last = ws[ws.length - 1];
    $("#k-weight").innerHTML = last ? `${fmt.number(last.weight, 1)}<small> kg</small>` : "—";
    if (ws.length > 1) {
      const diff = +last.weight - +ws[0].weight;
      $("#k-weight-meta").textContent = `${diff > 0 ? "+" : diff < 0 ? "−" : ""}${fmt.number(Math.abs(diff), 1)} kg depuis le ${weightDate(ws[0].date).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })}`;
    } else $("#k-weight-meta").textContent = last ? "Première mesure" : "Aucune mesure";

    const ym = today().slice(0, 7);
    const prevYm = (() => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return d.toISOString().slice(0, 7); })();
    const month = data.sessions.filter((s) => String(s.date).startsWith(ym));
    const prev = data.sessions.filter((s) => String(s.date).startsWith(prevYm));
    $("#k-month").textContent = month.length;
    $("#k-month-meta").textContent = prev.length ? `${prev.length} le mois dernier` : "Premier mois de suivi";
    const minutes = month.reduce((t, s) => t + (+s.duration || 0), 0);
    $("#k-time").textContent = duration(minutes);
    $("#k-time-meta").textContent = month.length ? `${duration(minutes / month.length)} par séance en moyenne` : "ce mois-ci";
    const streak = streakWeeks();
    $("#k-streak").innerHTML = `${streak}<small> semaine${streak > 1 ? "s" : ""}</small>`;
    $("#k-streak-meta").textContent = streak ? "avec au moins une séance" : "Reprenez cette semaine !";

    $("#c-sessions").textContent = data.sessions.length;
    $("#c-goals").textContent = data.goals.length;

    // Séances récentes
    const recent = sortedSessions().slice(0, 5);
    $("#recent").innerHTML = recent.length ? recent.map((s) => {
      const f = family(s.sport);
      return `<div class="list-item"><span class="sport-ico" style="background:color-mix(in srgb, ${f.color} 16%, transparent);color:${f.color}">${icon(f.ic)}</span>
        <div class="grow"><div class="title">${esc(s.sport)}</div><div class="sub">${(s.exercises || []).length ? `${s.exercises.length} exercice${s.exercises.length > 1 ? "s" : ""}` : esc(s.notes || "Séance libre")}</div></div>
        <div class="meta-right"><strong>${duration(s.duration)}</strong>${fmt.relative(sessionDate(s))}</div></div>`;
    }).join("") : UI.emptyState({ iconName: "dumbbell", title: "Aucune séance", text: "Enregistrez votre première séance pour démarrer le suivi.", actionHtml: `<button class="btn btn-primary btn-sm" data-open="session">${icon("plus", "icon-sm")}Nouvelle séance</button>` });

    renderCharts(ws);
  }

  function renderCharts(ws) {
    if (!window.Chart) return;
    const c = UI.chartColors();
    $("#weight-sub").textContent = ws.length ? `${ws.length} mesure${ws.length > 1 ? "s" : ""}` : "Aucune mesure pour l'instant";
    if (weightChart) weightChart.destroy();
    const target = S.targetWeight ? S.targetWeight() : null; // poids visé (onglet Objectif)
    const wctx = $("#weight-chart").getContext("2d");
    const grad = wctx.createLinearGradient(0, 0, 0, 260);
    grad.addColorStop(0, "rgba(132,204,22,0.28)");
    grad.addColorStop(1, "rgba(132,204,22,0)");
    weightChart = new Chart(wctx, {
      type: "line",
      data: {
        labels: ws.map((w) => weightDate(w.date).toLocaleDateString("fr-FR", { day: "numeric", month: "short" })),
        datasets: [
          { data: ws.map((w) => +w.weight), borderColor: "#84CC16", backgroundColor: grad, fill: true, tension: 0.35, borderWidth: 2.5, pointRadius: 3, pointBackgroundColor: "#84CC16" },
          ...(target && ws.length ? [{ label: "Poids visé", data: ws.map(() => target), borderColor: c.text, borderDash: [5, 5], borderWidth: 1, pointRadius: 0, fill: false }] : []),
        ],
      },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: (i) => fmt.number(i.parsed.y, 1) + " kg" + (i.datasetIndex ? " (visé)" : "") } } }, scales: { x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 7 } }, y: { ticks: { callback: (v) => v + " kg" } } } },
    });

    // Minutes par semaine (8 semaines)
    const monday = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
    const start = monday(new Date());
    const weeks = Array.from({ length: 8 }, (_, i) => { const d = new Date(start); d.setDate(d.getDate() - (7 - i) * 7); return d; });
    const mins = weeks.map((w) => {
      const end = new Date(w); end.setDate(end.getDate() + 7);
      return data.sessions.filter((s) => { const d = sessionDate(s); return d >= w && d < end; }).reduce((t, s) => t + (+s.duration || 0), 0);
    });
    if (activityChart) activityChart.destroy();
    activityChart = new Chart($("#activity-chart"), {
      type: "bar",
      data: {
        labels: weeks.map((w, i) => (i === 7 ? "Cette sem." : w.toLocaleDateString("fr-FR", { day: "numeric", month: "short" }))),
        datasets: [{ data: mins, backgroundColor: weeks.map((_, i) => (i === 7 ? "#84CC16" : "rgba(132,204,22,0.45)")), borderRadius: 6, maxBarThickness: 28 }],
      },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: (i) => duration(i.parsed.y) } } }, scales: { x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 8 } }, y: { beginAtZero: true } } },
    });
  }

  // ------------------------------------------------------------ Historique
  function renderHistory() {
    const used = [...new Set(data.sessions.map((s) => s.sport))].sort();
    const cur = $("#h-sport").value;
    $("#h-sport").innerHTML = `<option value="all">Tous les sports</option>` + used.map((s) => `<option${s === cur ? " selected" : ""}>${esc(s)}</option>`).join("");
    const list = sortedSessions().filter((s) => $("#h-sport").value === "all" || s.sport === $("#h-sport").value);
    if (!list.length) {
      $("#history").innerHTML = `<div class="card">${UI.emptyState({ iconName: "calendar", title: "Historique vide", text: "Vos séances apparaîtront ici, regroupées par mois.", actionHtml: `<button class="btn btn-primary btn-sm" data-open="session">${icon("plus", "icon-sm")}Nouvelle séance</button>` })}</div>`;
      return;
    }
    const groups = {};
    list.forEach((s) => (groups[String(s.date).slice(0, 7)] ||= []).push(s));
    $("#history").innerHTML = Object.entries(groups).map(([ym, sessions]) => {
      const total = sessions.reduce((t, s) => t + (+s.duration || 0), 0);
      const label = new Date(ym + "-15T12:00:00").toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
      return `<div class="month-group"><h3>${esc(label)} · ${sessions.length} séance${sessions.length > 1 ? "s" : ""} · ${duration(total)}</h3>${sessions.map((s) => {
        const f = family(s.sport);
        const exos = (s.exercises || []).filter((e) => e && e.name);
        return `<div class="card session">
          <div class="head"><span class="sport-ico" style="background:color-mix(in srgb, ${f.color} 16%, transparent);color:${f.color}">${icon(f.ic)}</span>
            <div class="grow"><div class="t">${esc(s.sport)}</div><div class="s">${esc(sessionDate(s).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }))} · ${duration(s.duration)}</div></div>
            <button class="btn btn-ghost btn-icon btn-sm text-danger" data-del-session="${esc(s.id)}" title="Supprimer" aria-label="Supprimer">${icon("trash", "icon-sm")}</button></div>
          ${exos.length ? `<div class="table-wrap"><table class="table table-compact"><thead><tr><th>Exercice</th><th class="num">Séries</th><th class="num">Répétitions</th><th class="num">Charge / temps</th></tr></thead>
            <tbody>${exos.map((e) => `<tr><td>${esc(e.name)}</td><td class="num">${esc(e.sets || "—")}</td><td class="num">${esc(e.reps || "—")}</td><td class="num">${esc(e.weight && e.weight !== "-" ? e.weight : "—")}</td></tr>`).join("")}</tbody></table></div>` : ""}
          ${s.notes ? `<div class="notes">${esc(s.notes)}</div>` : ""}
        </div>`;
      }).join("")}</div>`;
    }).join("");
  }
  $("#h-sport").addEventListener("change", renderHistory);
  $("#history").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-del-session]");
    if (!b) return;
    if (!(await UI.confirm({ title: "Supprimer cette séance ?", message: "Elle sera retirée de votre historique.", confirmText: "Supprimer", danger: true }))) return;
    data.sessions = data.sessions.filter((s) => String(s.id) !== b.dataset.delSession);
    if (await save("Séance supprimée.")) renderAll();
  });

  // ------------------------------------------------------------ Objectifs
  function renderGoals() {
    $("#goals").innerHTML = data.goals.length ? data.goals.map((g) => {
      const p = goalPct(g);
      return `<div class="card goal-card${p >= 100 ? " done" : ""}">
        <div class="head"><div><div class="text-sm text-muted">${esc(g.unit)}</div><strong>${esc(g.name)}</strong></div>
          <div class="row-sm">${p >= 100 ? `<span class="badge badge-success">${icon("check", "icon-sm")}Atteint</span>` : ""}
          <button class="btn btn-ghost btn-icon btn-sm" data-del-goal="${esc(g.id)}" title="Supprimer" aria-label="Supprimer">${icon("trash", "icon-sm")}</button></div></div>
        <div class="pct">${fmt.number(p)} %</div>
        <div><div class="progress lg ${p >= 100 ? "success" : ""}"><span style="width:${p}%"></span></div>
          <div class="vals mt-2"><span>Actuel <strong>${fmt.number(g.current, 1)}</strong></span><span>Cible <strong>${fmt.number(g.target, 1)}</strong></span></div></div>
        <form class="update" data-goal="${esc(g.id)}"><input class="input input-sm" type="number" step="0.1" placeholder="Nouvelle valeur" required aria-label="Nouvelle valeur"><button class="btn btn-sm">Mettre à jour</button></form>
      </div>`;
    }).join("") : `<div class="card" style="grid-column:1/-1">${UI.emptyState({ iconName: "target", title: "Aucun objectif", text: "Fixez-vous un cap : une charge, une distance, un poids de forme.", actionHtml: `<button class="btn btn-primary btn-sm" data-open="goal">${icon("plus", "icon-sm")}Nouvel objectif</button>` })}</div>`;
  }
  $("#goals").addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = e.target.closest("[data-goal]");
    const g = data.goals.find((x) => String(x.id) === form.dataset.goal);
    const v = parseFloat(form.querySelector("input").value);
    if (!g || isNaN(v)) return;
    const before = goalPct(g);
    g.current = v;
    if (await save(goalPct(g) >= 100 && before < 100 ? "Objectif atteint, bravo !" : "Objectif mis à jour.")) renderAll();
  });
  $("#goals").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-del-goal]");
    if (!b) return;
    if (!(await UI.confirm({ title: "Supprimer cet objectif ?", confirmText: "Supprimer", danger: true }))) return;
    data.goals = data.goals.filter((g) => String(g.id) !== b.dataset.delGoal);
    if (await save("Objectif supprimé.")) renderAll();
  });

  // ------------------------------------------------------------ Formulaires
  function exoRow(e = {}) {
    $("#exos").insertAdjacentHTML("beforeend", `<div class="exo-grid exo-row">
      <input class="input input-sm e-name" placeholder="Squat" value="${esc(e.name || "")}" required>
      <input class="input input-sm e-sets" type="number" min="1" placeholder="4" value="${esc(e.sets || "")}">
      <input class="input input-sm e-reps" type="number" min="1" placeholder="10" value="${esc(e.reps || "")}">
      <input class="input input-sm e-weight" placeholder="80 kg" value="${esc(e.weight && e.weight !== "-" ? e.weight : "")}">
      <button type="button" class="btn btn-ghost btn-icon btn-sm" data-remove title="Retirer" aria-label="Retirer">${icon("x", "icon-sm")}</button></div>`);
    $("#exo-labels").hidden = false;
  }
  $("#exo-add").addEventListener("click", () => { exoRow(); $("#exos .exo-row:last-child .e-name").focus(); });
  $("#exos").addEventListener("click", (e) => {
    const b = e.target.closest("[data-remove]");
    if (!b) return;
    b.closest(".exo-row").outerHTML = "";
    $("#exo-labels").hidden = !$("#exos .exo-row");
  });

  const OPENERS = {
    session() {
      $("#s-form").reset(); $("#exos").innerHTML = ""; $("#exo-labels").hidden = true;
      $("#s-date").value = today();
      const last = sortedSessions()[0];
      if (last) $("#s-sport").value = last.sport;
      UI.openModal("sessionModal");
    },
    weight() {
      $("#w-form").reset();
      const ws = sortedWeights();
      if (ws.length) $("#w-value").placeholder = fmt.number(ws[ws.length - 1].weight, 1);
      UI.openModal("weightModal");
      setTimeout(() => $("#w-value").focus(), 60);
    },
    goal() { $("#g-form").reset(); UI.openModal("goalModal"); setTimeout(() => $("#g-name").focus(), 60); },
  };
  // Écouteurs globaux remplacés si la page est ré-exécutée (rafraîchissement doux).
  function onDocClick(e) {
    const b = e.target.closest("[data-open]");
    if (b && OPENERS[b.dataset.open]) { e.preventDefault(); OPENERS[b.dataset.open](); }
    const g = e.target.closest("[data-goto]");
    const sec = g && document.getElementById("sec-" + g.dataset.goto);
    if (sec) { e.preventDefault(); sec.scrollIntoView({ behavior: "smooth", block: "start" }); }
  }
  const onTheme = () => setTimeout(renderOverview, 30);
  if (window.__fitListeners) {
    document.removeEventListener("click", window.__fitListeners.click);
    document.removeEventListener("theme:change", window.__fitListeners.theme);
  }
  window.__fitListeners = { click: onDocClick, theme: onTheme };
  document.addEventListener("click", onDocClick);
  document.addEventListener("theme:change", onTheme);

  $("#s-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const exercises = $$("#exos .exo-row").map((r) => ({
      name: $(".e-name", r).value.trim(), sets: $(".e-sets", r).value, reps: $(".e-reps", r).value, weight: $(".e-weight", r).value.trim() || "-",
    })).filter((x) => x.name);
    data.sessions.push({ id: Date.now(), date: $("#s-date").value, duration: $("#s-duration").value, sport: $("#s-sport").value, notes: $("#s-notes").value.trim(), exercises });
    if (await save("Séance enregistrée.")) { UI.closeModal("sessionModal"); renderAll(); }
    else data.sessions.pop();
  });

  $("#w-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const v = parseFloat($("#w-value").value);
    if (isNaN(v)) return;
    const d = frDate();
    const existing = data.weightHistory.find((w) => w.date === d);
    if (existing) existing.weight = v; else data.weightHistory.push({ date: d, weight: v });
    if (await save("Poids enregistré.")) { UI.closeModal("weightModal"); renderAll(); }
  });

  $("#g-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const current = parseFloat($("#g-current").value), target = parseFloat($("#g-target").value);
    data.goals.push({ id: Date.now(), name: $("#g-name").value.trim(), current, start: current, target, unit: $("#g-unit").value.trim() });
    if (await save("Objectif ajouté.")) { UI.closeModal("goalModal"); renderAll(); }
  });

  function renderAll() {
    renderOverview(); renderHistory(); renderGoals();
    if (S.onFitness) S.onFitness();
  }
  // Accès pour sante.js : poids (pour les besoins caloriques), séances (niveau d'activité).
  S.fitness = { data: () => data, weights: sortedWeights, weightDate, sessionDate, renderAll, openWeight: () => OPENERS.weight() };
  UI.applyChartDefaults();
  renderAll();
})();
