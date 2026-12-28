/* Nutrition · page principale.
   Données : { "aaaa-mm-jj": [entrées], _settings, _steps, _foods } (voir blueprints/nutrition.py).
   Dépend de NutriKit (catalogue, qualité, analyse) et NutriScan (code-barres, étiquette). */
(function () {
  const { $, $$, api, esc, icon, fmt, toast, notifyError } = UI;
  const K = window.NutriKit, SCAN = window.NutriScan;
  const MEAL = Object.fromEntries(K.MEALS.map((m) => [m.id, m]));

  let data = UI.data("page-data") || {};
  if (typeof data !== "object" || Array.isArray(data)) data = {};
  // Tout premier format de l'app : { logs: [{ cal, date: "jj/mm/aaaa", name }], profile: { targetCal } }.
  // Converti en jours datés à l'ouverture ; enregistré à la prochaine modification (logs gardés en copie).
  if (Array.isArray(data.logs) && data.logs.length) {
    data.logs.forEach((l, i) => {
      const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(l.date || ""));
      if (!m) return;
      const k = `${m[3]}-${m[2]}-${m[1]}`;
      if (!Array.isArray(data[k])) data[k] = [];
      data[k].push({ id: l.id || Date.now() + i, name: l.name || "Aliment", qty: 1, unit: "u", kcal: +l.cal || 0, src: "old" });
    });
    data._legacyLogs = data.logs;
    delete data.logs;
  }
  if (!(data._settings && data._settings.goal) && data.profile && +data.profile.targetCal > 0) {
    (data._settings ||= {}).goal = Math.round(+data.profile.targetCal);
  }
  const settings = () => {
    const s = (data._settings ||= {});
    s.goal ||= 2000; s.stepGoal ||= 10000; s.stepWeek ||= s.stepGoal * 7; s.stepMonth ||= s.stepGoal * 30;
    return s;
  };
  const stepsMap = () => (data._steps ||= {});
  const myFoods = () => (data._foods ||= []);

  // ------------------------------------------------------------------ Dates
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const parse = (s) => new Date(s + "T12:00:00");
  const todayIso = () => iso(new Date());
  const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
  const dayKeys = () => Object.keys(data).filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k));
  let day = todayIso();
  const items = (d = day) => (Array.isArray(data[d]) ? data[d] : []);
  const longDate = (d) => parse(d).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
  const n0 = (v) => fmt.number(Math.round(+v || 0));
  const n1 = (v) => fmt.number(+v || 0, (+v || 0) % 1 ? 1 : 0);

  // ------------------------------------------------------------------ Sauvegarde (avec retour arrière si échec)
  let saving = Promise.resolve();
  async function commit(mutate, success) {
    const snapshot = JSON.stringify(data);
    mutate();
    render();
    const run = saving.then(() => api("/api/nutrition/save", { body: data, silent: true }));
    saving = run.catch(() => {});
    try {
      await run;
      if (success) toast(success, "success", 2200);
      return true;
    } catch (e) {
      data = JSON.parse(snapshot);
      render();
      notifyError(e);
      return false;
    }
  }

  // ------------------------------------------------------------------ Navigation entre les jours
  function setDay(d) {
    day = d;
    $("#d-input").value = d;
    const isToday = d === todayIso();
    $("#d-text").textContent = isToday ? "Aujourd'hui" : d === addDays(todayIso(), -1) ? "Hier" : longDate(d);
    $("#d-today").hidden = isToday;
    $("#d-next").disabled = d >= todayIso();
    render();
  }
  $("#d-prev").addEventListener("click", () => setDay(addDays(day, -1)));
  $("#d-next").addEventListener("click", () => { if (day < todayIso()) setDay(addDays(day, 1)); });
  $("#d-today").addEventListener("click", () => setDay(todayIso()));
  $("#d-input").addEventListener("change", (e) => e.target.value && setDay(e.target.value > todayIso() ? todayIso() : e.target.value));
  $("#week-strip").addEventListener("click", (e) => { const b = e.target.closest("[data-day]"); if (b) setDay(b.dataset.day); });

  // ------------------------------------------------------------------ Rendu
  let progressChart = null;
  function render() {
    renderWeek();
    renderSummary();
    renderSteps();
    renderMeals();
    renderAnalysis();
    renderProgress();
  }

  const gradePill = (g, est) => (g ? `<span class="ns ns-${g}" title="Nutri-Score ${g.toUpperCase()}${est ? " (estimé)" : ""}">${g.toUpperCase()}</span>` : `<span class="ns ns-none" title="Qualité inconnue">?</span>`);

  function renderWeek() {
    const goal = settings().goal;
    const t = todayIso();
    const days = Array.from({ length: 7 }, (_, i) => addDays(t, i - 6));
    $("#week-strip").innerHTML = days.map((d) => {
      const list = items(d);
      const kcal = list.reduce((s, e) => s + (+e.kcal || 0), 0);
      const a = list.length ? K.analyzeDay(list, { goal }) : null;
      const pct = Math.min(100, (kcal / goal) * 100);
      const label = d === t ? "Auj." : parse(d).toLocaleDateString("fr-FR", { weekday: "short" }).replace(".", "");
      return `<button class="wday${d === day ? " active" : ""}${d === t ? " today" : ""}" data-day="${d}" aria-pressed="${d === day}">
        <span class="wd-name">${esc(label)}</span><span class="wd-num">${parse(d).getDate()}</span>
        <span class="wd-kcal">${list.length ? n0(kcal) : "—"}</span>
        <span class="wd-bar"><i style="width:${pct}%" class="${kcal > goal * 1.1 ? "over" : ""}"></i></span>
        <span class="wd-q">${a ? `<i class="qdot q-${a.grade}"></i>` : ""}${stepsMap()[d] ? icon("footprints", "icon-xs") : ""}</span>
      </button>`;
    }).join("");
  }

  function renderSummary() {
    const list = items();
    const t = K.totals(list);
    const goal = settings().goal;
    const circ = 2 * Math.PI * 52;
    const fg = $("#ring-fg");
    fg.style.strokeDasharray = circ;
    fg.style.strokeDashoffset = circ * (1 - Math.min(t.kcal / goal, 1));
    fg.classList.toggle("over", t.kcal > goal * 1.05);
    $("#kcal").textContent = n0(t.kcal);
    const left = goal - t.kcal;
    $("#kcal-sub").innerHTML = left >= 0 ? `sur ${n0(goal)} kcal<br>reste ${n0(left)}` : `+${n0(-left)} kcal<br>au-dessus de l'objectif`;
    const kp = t.prot * 4, kg = t.gluc * 4, kl = t.lip * 9, ktot = kp + kg + kl || 1;
    $("#m-prot").textContent = n0(t.prot) + " g";
    $("#m-gluc").textContent = n0(t.gluc) + " g";
    $("#m-lip").textContent = n0(t.lip) + " g";
    $("#b-prot").style.width = (kp / ktot) * 100 + "%";
    $("#b-gluc").style.width = (kg / ktot) * 100 + "%";
    $("#b-lip").style.width = (kl / ktot) * 100 + "%";
    const micro = [
      ["Sucres", t.sucres, 50, "g"], ["Fibres", t.fibres, 25, "g", true], ["Sel", t.sel, 5, "g"],
    ];
    $("#micro").innerHTML = list.length ? micro.map(([label, v, ref, u, more]) => {
      const bad = more ? v < ref * 0.6 : v > ref;
      return `<div class="micro-item${list.length && bad ? " warn" : ""}"><span>${label}</span><strong>${n1(Math.round(v * 10) / 10)} ${u}</strong><small>${more ? "≥" : "<"} ${ref} ${u}</small></div>`;
    }).join("") : "";
  }

  // ---- Pas
  function weekRange(d) { const x = parse(d); const dow = (x.getDay() + 6) % 7; const start = addDays(d, -dow); return [start, addDays(start, 6)]; }
  function sumSteps(from, to) { return Object.entries(stepsMap()).filter(([k]) => k >= from && k <= to).reduce((s, [, v]) => s + (+v || 0), 0); }
  function renderSteps() {
    const s = settings();
    const v = +stepsMap()[day] || 0;
    const input = $("#steps-input");
    if (document.activeElement !== input) input.value = v || "";
    $("#steps-day").textContent = day === todayIso() ? "Aujourd'hui" : longDate(day);
    const [ws, we] = weekRange(day);
    const ms = day.slice(0, 8) + "01";
    const me = iso(new Date(parse(day).getFullYear(), parse(day).getMonth() + 1, 0));
    const rows = [
      ["Jour", v, s.stepGoal],
      ["Semaine", sumSteps(ws, we), s.stepWeek],
      ["Mois", sumSteps(ms, me), s.stepMonth],
    ];
    $("#steps-goals").innerHTML = rows.map(([label, val, goal]) => {
      const pct = Math.min(100, (val / goal) * 100);
      return `<div class="sg"><div class="sg-top"><span>${label}</span><span><strong>${n0(val)}</strong> / ${n0(goal)}</span></div>
        <div class="progress ${pct >= 100 ? "success" : ""}"><span style="width:${pct}%"></span></div></div>`;
    }).join("");
    $("#steps-burn").textContent = v ? `≈ ${n0(v * 0.04)} kcal dépensées en marchant · ≈ ${fmt.number(v * 0.00075, 1)} km` : "Saisissez vos pas (application Santé, montre…) ou ajoutez-les par paliers.";
    // Série de jours avec l'objectif atteint
    let streak = 0, d = day;
    while ((+stepsMap()[d] || 0) >= s.stepGoal) { streak++; d = addDays(d, -1); }
    const st = $("#steps-streak");
    st.hidden = streak < 2;
    st.className = "badge badge-success";
    st.innerHTML = `${icon("flame", "icon-xs")}${streak} jours d'affilée`;
  }
  let stepsTimer = null;
  function saveSteps(value) {
    const v = Math.max(0, Math.min(200000, Math.round(+value || 0)));
    clearTimeout(stepsTimer);
    stepsTimer = setTimeout(() => commit(() => { if (v) stepsMap()[day] = v; else delete stepsMap()[day]; }, null), 500);
  }
  $("#steps-input").addEventListener("input", (e) => { stepsMap()[day] = +e.target.value || 0; renderStepsLive(); saveSteps(e.target.value); });
  $("#steps-input").addEventListener("change", (e) => saveSteps(e.target.value));
  function renderStepsLive() { const a = document.activeElement; renderSteps(); renderWeek(); if (a) a.focus(); }
  $("#steps-quick").addEventListener("click", (e) => {
    const b = e.target.closest("[data-steps]");
    if (!b) return;
    const v = (+stepsMap()[day] || 0) + +b.dataset.steps;
    stepsMap()[day] = v;
    $("#steps-input").value = v;
    renderStepsLive();
    UI.bump && UI.bump($("#steps-input"));
    saveSteps(v);
  });

  // ---- Repas
  function renderMeals() {
    const list = items();
    $("#journal-title").textContent = day === todayIso() ? "Journal du jour" : `Journal · ${longDate(day)}`;
    $("#count").textContent = list.length ? `${list.length} aliment${list.length > 1 ? "s" : ""} · ${n0(K.totals(list).kcal)} kcal` : "Rien de noté pour l'instant";
    const groups = K.MEALS.map((m) => ({ ...m, list: list.map((e, i) => ({ e, i })).filter(({ e }) => e.meal === m.id) }));
    const loose = list.map((e, i) => ({ e, i })).filter(({ e }) => !MEAL[e.meal]);
    if (loose.length) groups.push({ id: "", label: "À classer", icon: "inbox", list: loose });
    $("#meals").innerHTML = groups.map((g) => {
      const kcal = g.list.reduce((s, { e }) => s + (+e.kcal || 0), 0);
      return `<section class="meal" data-meal-section="${g.id}">
        <header class="meal-head">
          <span class="meal-icon m-${g.id || "none"}">${icon(g.icon)}</span>
          <div class="grow"><div class="meal-name">${esc(g.label)}</div><div class="meal-kcal">${g.list.length ? `${n0(kcal)} kcal` : "Rien de noté"}</div></div>
          ${g.id ? `<button class="btn btn-sm btn-ghost" data-add-meal="${g.id}" aria-label="Ajouter au ${esc(g.label.toLowerCase())}">${icon("plus", "icon-sm")}<span>Ajouter</span></button>` : ""}
        </header>
        ${g.list.length ? `<ul class="meal-items">${g.list.map(({ e, i }) => {
          const gr = K.grade(e);
          return `<li class="food-row" data-edit="${i}" tabindex="0" role="button" aria-label="Modifier ${esc(e.name)}">
            ${gradePill(gr.grade, gr.estimated)}
            <div class="grow fr-main"><div class="fr-name">${esc(e.name)}${e.brand ? ` <span class="fr-brand">${esc(e.brand)}</span>` : ""}</div>
              <div class="fr-meta">${n1(e.qty)} ${K.unitLabel(e.unit, e.qty)} · P ${n0(e.prot)} · G ${n0(e.gluc)} · L ${n0(e.lip)}${e.nova === 4 ? ' · <span class="text-danger">ultra-transformé</span>' : ""}</div></div>
            <strong class="fr-kcal">${n0(e.kcal)}<small> kcal</small></strong>
            <button class="btn btn-ghost btn-icon btn-sm" data-remove="${i}" title="Retirer" aria-label="Retirer ${esc(e.name)}">${icon("trash", "icon-sm")}</button>
          </li>`;
        }).join("")}</ul>` : ""}
      </section>`;
    }).join("");
  }
  $("#meals").addEventListener("click", (e) => {
    const rm = e.target.closest("[data-remove]");
    if (rm) {
      e.stopPropagation();
      const i = +rm.dataset.remove, name = items()[i] && items()[i].name;
      const row = rm.closest(".food-row");
      const go = () => commit(() => { items().splice(i, 1); if (!items().length) delete data[day]; }, `${name} retiré.`);
      return UI.animateOut ? UI.animateOut(row, go) : go();
    }
    const add = e.target.closest("[data-add-meal]");
    if (add) return openAdd({ meal: add.dataset.addMeal });
    const row = e.target.closest("[data-edit]");
    if (row) openEdit(+row.dataset.edit);
  });
  $("#meals").addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && e.target.matches("[data-edit]")) { e.preventDefault(); openEdit(+e.target.dataset.edit); } });

  // ---- Analyse
  function renderAnalysis() {
    const list = items();
    const a = K.analyzeDay(list, { goal: settings().goal, steps: +stepsMap()[day] || 0, isPast: day < todayIso() });
    const badge = $("#day-grade");
    if (!a) {
      badge.hidden = true;
      $("#analysis").innerHTML = UI.emptyState({ iconName: "sparkles", title: "Rien à analyser", text: "Ajoutez vos repas : vous verrez ici ce qui est bien et ce qui est à surveiller." });
      return;
    }
    badge.hidden = false;
    badge.className = `day-grade q-${a.grade}`;
    badge.innerHTML = `<strong>${a.grade.toUpperCase()}</strong><span>${a.score}/100</span>`;
    const ic = { good: "check-circle", info: "info", warn: "alert-triangle", bad: "alert-circle" };
    $("#analysis").innerHTML = `<ul class="insights">${a.items.map((x) => `<li class="ins ins-${x.tone}">${icon(ic[x.tone], "icon-sm")}<span>${esc(x.text)}</span></li>`).join("")}</ul>
      ${a.missing ? `<p class="hint mt-4">${a.missing} aliment${a.missing > 1 ? "s" : ""} sans le détail sucres / sel / fibres : l'analyse est partielle.</p>` : ""}
      <p class="hint mt-2">Repères généraux (OMS, PNNS) : ce n'est pas un avis médical.</p>`;
  }

  // ---- Progression
  let metric = "kcal", period = 30;
  $("#p-metric").addEventListener("click", (e) => { const b = e.target.closest("[data-metric]"); if (!b) return; metric = b.dataset.metric; $$("#p-metric button").forEach((x) => x.classList.toggle("active", x === b)); renderProgress(); });
  $("#p-period").addEventListener("click", (e) => { const b = e.target.closest("[data-days]"); if (!b) return; period = +b.dataset.days; $$("#p-period button").forEach((x) => x.classList.toggle("active", x === b)); renderProgress(); });

  function valueFor(d) {
    const list = items(d);
    if (metric === "steps") return stepsMap()[d] ? +stepsMap()[d] : null;
    if (!list.length) return null;
    if (metric === "quality") return K.dayScore(list);
    const t = K.totals(list);
    if (metric === "sucres") return t.coverage("sucres") > 0.5 ? Math.round(t.sucres) : null;
    return Math.round(t.kcal);
  }
  const avg = (arr) => { const v = arr.filter((x) => x !== null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };

  function renderProgress() {
    if (!window.Chart) return;
    const end = todayIso();
    const days = Array.from({ length: period }, (_, i) => addDays(end, i - period + 1));
    const vals = days.map(valueFor);
    // La journée en cours est incomplète : affichée, mais pas comptée dans la moyenne ni la tendance.
    const done = vals.map((v, i) => (days[i] === end ? null : v));
    const ma = done.map((_, i) => { const w = done.slice(Math.max(0, i - 6), i + 1).filter((x) => x !== null); return w.length >= 3 ? Math.round(avg(w)) : null; });
    const prev = Array.from({ length: period }, (_, i) => valueFor(addDays(end, i - 2 * period + 1)));
    const s = settings();
    const goal = metric === "kcal" ? s.goal : metric === "steps" ? s.stepGoal : metric === "sucres" ? 50 : 65;
    const unit = { kcal: "kcal", steps: "pas", quality: "/100", sucres: "g" }[metric];
    const label = { kcal: "Calories", steps: "Pas", quality: "Score qualité", sucres: "Sucres" }[metric];

    // Tendance : moyenne de la période contre la période précédente (ou pente si pas d'historique)
    const cur = avg(done), before = avg(prev);
    const filled = done.filter((v) => v !== null).length;
    let trendHtml;
    if (filled < 3) {
      trendHtml = `<div class="trend-box neutral">${icon("info", "icon-sm")}<span>Pas encore assez de jours renseignés sur cette période (${filled}/3 minimum).</span></div>`;
    } else {
      let delta, better;
      if (before !== null && prev.filter((v) => v !== null).length >= 3) {
        delta = ((cur - before) / Math.max(1, Math.abs(before))) * 100;
        better = metric === "kcal" ? Math.abs(cur - goal) < Math.abs(before - goal) : metric === "sucres" ? cur < before : cur > before;
      } else {
        const pts = done.map((v, i) => [i, v]).filter(([, v]) => v !== null);
        const n = pts.length, sx = pts.reduce((a, [x]) => a + x, 0), sy = pts.reduce((a, [, y]) => a + y, 0);
        const sxy = pts.reduce((a, [x, y]) => a + x * y, 0), sxx = pts.reduce((a, [x]) => a + x * x, 0);
        const slope = (n * sxy - sx * sy) / Math.max(1, n * sxx - sx * sx);
        delta = ((slope * period) / Math.max(1, Math.abs(cur))) * 100;
        const endV = cur + slope * period / 2;
        better = metric === "kcal" ? Math.abs(endV - goal) < Math.abs(cur - goal) : metric === "sucres" ? slope < 0 : slope > 0;
      }
      const stable = Math.abs(delta) < 3;
      const tone = stable ? "neutral" : better ? "good" : "bad";
      const word = stable ? "Stable" : better ? "Progression" : "Régression";
      const ref = before !== null && prev.filter((v) => v !== null).length >= 3 ? `vs ${period} jours précédents` : "sur la période";
      trendHtml = `<div class="trend-box ${tone}">${icon(stable ? "minus" : delta > 0 ? "trending-up" : "trending-down", "icon-sm")}
        <span><strong>${word}</strong> · ${label.toLowerCase()} en moyenne : <strong>${n0(cur)} ${unit}</strong> (${delta > 0 ? "+" : ""}${fmt.number(delta, 0)} % ${ref})</span></div>`;
    }
    $("#p-trend").innerHTML = trendHtml;

    const c = UI.chartColors();
    const color = { kcal: "#F59E0B", steps: "#22C55E", quality: "#6384FF", sucres: "#EC4899" }[metric];
    const cfg = {
      type: "line",
      data: {
        labels: days.map((d) => parse(d).toLocaleDateString("fr-FR", period > 90 ? { month: "short" } : { day: "numeric", month: "short" })),
        datasets: [
          { label, data: vals, borderColor: color + "66", backgroundColor: color + "22", pointRadius: period > 90 ? 0 : 2.5, pointBackgroundColor: color, borderWidth: 1.5, spanGaps: false, fill: false, tension: 0.25 },
          { label: "Moyenne 7 jours", data: ma, borderColor: color, borderWidth: 3, pointRadius: 0, spanGaps: true, tension: 0.35, fill: { target: "origin", above: color + "14" } },
          { label: metric === "quality" ? "Bon niveau" : "Objectif", data: days.map(() => goal), borderColor: c.text, borderDash: [5, 5], borderWidth: 1, pointRadius: 0 },
        ],
      },
      options: {
        responsive: true, maintainAspectRatio: false, interaction: { mode: "index", intersect: false },
        plugins: { legend: { display: true, labels: { boxWidth: 12, usePointStyle: true } }, tooltip: { callbacks: { label: (ctx) => ctx.raw === null ? null : `${ctx.dataset.label} : ${n0(ctx.raw)} ${unit}` } } },
        scales: { x: { grid: { display: false }, ticks: { maxTicksLimit: innerWidth < 640 ? 5 : period > 90 ? 12 : 10, autoSkip: true, maxRotation: 0 } }, y: { beginAtZero: true, suggestedMax: metric === "quality" ? 100 : undefined } },
        onClick: (_, els) => { if (els[0]) setDay(days[els[0].index]); },
      },
    };
    if (progressChart) progressChart.destroy();
    progressChart = new Chart($("#p-chart"), cfg);
  }

  // ------------------------------------------------------------------ Fenêtre d'ajout / modification
  const add = { meal: "midi", food: null, editIndex: null, mode: "search", stopCam: null };

  function setMeal(m) { add.meal = m; $$("#a-meal [data-meal]").forEach((b) => { b.classList.toggle("active", b.dataset.meal === m); b.setAttribute("aria-checked", b.dataset.meal === m); }); }
  $("#a-meal").addEventListener("click", (e) => { const b = e.target.closest("[data-meal]"); if (b) setMeal(b.dataset.meal); });

  function setMode(m) {
    add.mode = m;
    $$("#a-mode [data-mode]").forEach((b) => b.classList.toggle("active", b.dataset.mode === m));
    $$("[data-mode-panel]").forEach((p) => (p.hidden = p.dataset.modePanel !== m));
    if (m !== "scan") stopCamera();
    if (m === "search" && !window.matchMedia("(pointer: coarse)").matches) setTimeout(() => $("#a-search").focus({ preventScroll: true }), 50);
  }
  $("#a-mode").addEventListener("click", (e) => { const b = e.target.closest("[data-mode]"); if (b) setMode(b.dataset.mode); });

  function showStep(detail) {
    $("#a-choose").hidden = detail;
    $("#a-detail").hidden = !detail;
    if (detail) stopCamera();
    const body = $("#addModal .modal-body");
    if (body) body.scrollTop = 0;
  }

  function openAdd({ meal } = {}) {
    add.editIndex = null; add.food = null;
    $("#addModal-title").textContent = "Ajouter un aliment";
    $("#a-submit").textContent = "Ajouter au journal";
    $("#a-delete").hidden = true;
    setMeal(meal || (day === todayIso() ? K.mealForNow() : "midi"));
    $("#a-search").value = "";
    renderFoodList();
    resetManual();
    showStep(false);
    setMode("search");
    $("#a-submit").disabled = true;
    UI.openModal("addModal");
  }

  /** Aliment reconstruit à partir d'une entrée du journal (y compris les anciennes entrées sans détail). */
  function foodFromEntry(e) {
    let per = e.per;
    if (!per) {
      const k = K.factor(e.unit, e.qty) || 1;
      per = Object.fromEntries(K.NUTRIENTS.map((n) => [n, K.num(e[n]) === null ? null : Math.round((e[n] / k) * 100) / 100]));
    }
    return { key: e.key || "entry", name: e.name, brand: e.brand || "", unit: e.unit || "g", w: e.w || null, per, ns: e.ns || null, nova: e.nova || null,
      fv: !!e.fv, sweet: !!e.sweet, additives: e.additives || 0, code: e.code || "", image: e.image || "", src: e.src || "man", portions: e.portions || [] };
  }

  function openEdit(i) {
    const e = items()[i];
    if (!e) return;
    add.editIndex = i;
    $("#addModal-title").textContent = "Modifier l'aliment";
    $("#a-submit").textContent = "Enregistrer";
    $("#a-delete").hidden = false;
    setMeal(MEAL[e.meal] ? e.meal : K.mealForNow());
    selectFood(foodFromEntry(e), e.qty);
    $("#a-back").hidden = true;
    UI.openModal("addModal");
  }

  // ---- Recherche (catalogue + mes aliments)
  const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  function allFoods() {
    const mine = myFoods().slice().sort((a, b) => (b.last || 0) - (a.last || 0));
    const mineNames = new Set(mine.map((f) => norm(f.name)));
    return { mine, catalog: K.CATALOG.filter((f) => !mineNames.has(norm(f.name))) };
  }
  function foodOption(f, i, group) {
    const g = K.grade(f);
    const p = f.per || {};
    return `<button type="button" class="food-opt" data-pick="${group}:${i}">
      ${gradePill(g.grade, g.estimated)}
      <span class="fo-name">${esc(f.name)}${f.brand ? ` <small>${esc(f.brand)}</small>` : ""}</span>
      <span class="fo-kcal">${n0(p.kcal)} kcal / ${K.baseLabel(f.unit)}</span></button>`;
  }
  let listed = { mine: [], catalog: [] };
  function renderFoodList() {
    const q = norm($("#a-search").value.trim());
    const { mine, catalog } = allFoods();
    const match = (f) => !q || norm(f.name + " " + (f.brand || "")).includes(q);
    listed = { mine: mine.filter(match).slice(0, q ? 30 : 8), catalog: catalog.filter(match) };
    let html = "";
    if (listed.mine.length) html += `<div class="fl-group">${q ? "Mes aliments" : "Récents"}</div>` + listed.mine.map((f, i) => foodOption(f, i, "mine")).join("");
    if (listed.catalog.length) html += `<div class="fl-group">Catalogue</div>` + listed.catalog.map((f, i) => foodOption(f, i, "catalog")).join("");
    if (!html) html = `<div class="fl-empty">Introuvable. Essayez le <button type="button" class="link" data-goto="scan">code-barres</button>, l'<button type="button" class="link" data-goto="label">étiquette</button> ou la <button type="button" class="link" data-goto="manual">saisie</button>.</div>`;
    $("#a-list").innerHTML = html;
  }
  $("#a-search").addEventListener("input", renderFoodList);
  $("#a-list").addEventListener("click", (e) => {
    const go = e.target.closest("[data-goto]");
    if (go) { if (go.dataset.goto === "manual") $("#n-name").value = $("#a-search").value; return setMode(go.dataset.goto); }
    const b = e.target.closest("[data-pick]");
    if (!b) return;
    const [group, i] = b.dataset.pick.split(":");
    selectFood(listed[group][+i]);
  });

  // ---- Étape 2 : quantité et qualité
  function selectFood(food, qty) {
    add.food = food;
    const g = K.grade(food);
    const v = K.verdict(food);
    $("#f-head").innerHTML = `
      <div class="fh-img">${food.image ? `<img src="${esc(food.image)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : icon("utensils")}</div>
      <div class="grow">
        <div class="fh-name">${esc(food.name)}</div>
        <div class="fh-sub">${[food.brand, food.code ? `Code ${food.code}` : "", food.src === "off" ? "Open Food Facts" : food.src === "cat" ? "Catalogue CloudOS" : ""].filter(Boolean).map(esc).join(" · ")}</div>
        <div class="ns-scale" title="Nutri-Score${g.estimated ? " estimé" : ""}">${["a", "b", "c", "d", "e"].map((x) => `<span class="ns-${x}${x === g.grade ? " on" : ""}">${x.toUpperCase()}</span>`).join("")}
          <small>${g.grade ? `Nutri-Score${g.estimated ? " estimé" : ""}` : "Nutri-Score inconnu"}</small></div>
      </div>
      ${food.nova ? `<span class="nova nova-${food.nova}" title="Groupe NOVA : degré de transformation">NOVA ${food.nova}</span>` : ""}`;
    const img = $("#f-head img");
    if (img) img.addEventListener("error", () => { img.parentElement.innerHTML = icon("utensils"); }, { once: true });
    $("#f-verdict").className = `verdict mt-4 v-${v.tone}`;
    $("#f-verdict").innerHTML = `${icon(v.tone === "good" ? "check-circle" : v.tone === "bad" ? "alert-circle" : v.tone === "warn" ? "alert-triangle" : "info")}<div><strong>${esc(v.title)}</strong><span>${esc(v.text)}</span></div>`;
    $("#f-badges").innerHTML = K.badges(food).map((b) => `<span class="fb fb-${b.tone}">${esc(b.text)}</span>`).join("");
    $("#f-unit").textContent = K.unitLabel(food.unit, 2);
    const portions = (food.portions || []).slice();
    if (food.serving && !portions.some((p) => p.qty === food.serving)) portions.unshift({ label: food.servingLabel ? `1 portion (${food.servingLabel})` : "1 portion", qty: food.serving });
    if (food.unit === "u") portions.push({ label: "1", qty: 1 }, { label: "2", qty: 2 }, { label: "3", qty: 3 });
    else if (!portions.length) portions.push({ label: "50", qty: 50 }, { label: "100", qty: 100 }, { label: "150", qty: 150 });
    $("#f-portions").innerHTML = portions.slice(0, 4).map((p) => `<button type="button" class="chip-btn" data-qty="${p.qty}">${esc(p.label)}${/^\d+$/.test(p.label) ? "" : ` <small>${n1(p.qty)}${food.unit === "u" ? "" : " " + food.unit}</small>`}</button>`).join("");
    const def = qty ?? (food.unit === "u" ? 1 : portions[0] && food.unit !== "u" ? portions[0].qty : 100);
    $("#f-qty").value = def;
    $("#f-per-title").textContent = `Valeurs pour ${K.baseLabel(food.unit)}`;
    const P = food.per || {};
    const rows = [["Énergie", P.kcal, "kcal"], ["Matières grasses", P.lip, "g"], ["dont saturées", P.satures, "g"], ["Glucides", P.gluc, "g"], ["dont sucres", P.sucres, "g"], ["Fibres", P.fibres, "g"], ["Protéines", P.prot, "g"], ["Sel", P.sel, "g"]];
    $("#f-per").innerHTML = rows.map(([l, v, u]) => `<dt>${l}</dt><dd>${K.num(v) === null ? "—" : `${n1(Math.round(v * 10) / 10)} ${u}`}</dd>`).join("");
    $("#a-back").hidden = add.editIndex !== null;
    showStep(true);
    updatePreview();
  }
  function updatePreview() {
    const qty = parseFloat(String($("#f-qty").value).replace(",", "."));
    const ok = add.food && qty > 0;
    $("#a-submit").disabled = !ok;
    $$("#f-portions [data-qty]").forEach((b) => b.classList.toggle("active", +b.dataset.qty === qty));
    if (!ok) { $("#f-preview").innerHTML = "&nbsp;"; return; }
    const t = K.portion(add.food, qty);
    $("#f-preview").innerHTML = `<div class="qp-kcal"><strong>${n0(t.kcal)}</strong> kcal</div>
      <div class="qp-macros"><span><i class="dot prot"></i>${n1(t.prot)} g</span><span><i class="dot gluc"></i>${n1(t.gluc)} g</span><span><i class="dot lip"></i>${n1(t.lip)} g</span></div>`;
  }
  $("#f-qty").addEventListener("input", updatePreview);
  $("#f-qty").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); $("#a-submit").click(); } });
  $("#f-portions").addEventListener("click", (e) => { const b = e.target.closest("[data-qty]"); if (!b) return; $("#f-qty").value = b.dataset.qty; updatePreview(); });
  $("#a-back").addEventListener("click", () => { add.food = null; $("#a-submit").disabled = true; showStep(false); });

  function rememberFood(food) {
    if (food.src === "cat") return;
    const list = myFoods();
    const key = food.code ? "code:" + food.code : "name:" + norm(food.name);
    const i = list.findIndex((f) => (f.code ? "code:" + f.code : "name:" + norm(f.name)) === key);
    const item = { ...food, key, last: Date.now() };
    delete item.portions;
    if (i >= 0) list.splice(i, 1);
    list.unshift(item);
    if (list.length > 150) list.length = 150;
  }

  $("#a-submit").addEventListener("click", async () => {
    const food = add.food;
    const qty = parseFloat(String($("#f-qty").value).replace(",", "."));
    if (!food || !(qty > 0)) return;
    const t = K.portion(food, qty);
    const entry = {
      id: Date.now().toString(36), name: food.name, brand: food.brand || "", qty, unit: food.unit, meal: add.meal,
      ...t, per: food.per, w: food.w || null, ns: food.ns || null, nova: food.nova || null, fv: !!food.fv, sweet: !!food.sweet,
      additives: food.additives || 0, code: food.code || "", image: food.image || "", src: food.src || "man",
    };
    Object.keys(entry).forEach((k) => (entry[k] === null || entry[k] === "" || entry[k] === 0 && ["additives"].includes(k)) && !["qty", "kcal"].includes(k) && delete entry[k]);
    const editing = add.editIndex;
    UI.busy($("#a-submit"), true);
    const ok = await commit(() => {
      if (editing !== null) items()[editing] = { ...items()[editing], ...entry, id: items()[editing].id || entry.id };
      else (data[day] ||= []).push(entry);
      if (editing === null) rememberFood(food);
    }, editing !== null ? "Aliment modifié." : `${food.name} ajouté au ${MEAL[add.meal].label.toLowerCase()}.`);
    UI.busy($("#a-submit"), false);
    if (ok) UI.closeModal("addModal");
  });

  $("#a-delete").addEventListener("click", async () => {
    const i = add.editIndex;
    if (i === null) return;
    const name = items()[i].name;
    if (await commit(() => { items().splice(i, 1); if (!items().length) delete data[day]; }, `${name} retiré.`)) UI.closeModal("addModal");
  });

  // ---- Code-barres
  function stopCamera() {
    if (add.stopCam) { add.stopCam(); add.stopCam = null; }
    $("#scanner").classList.remove("live");
    $("#scan-start").hidden = false;
    $("#scan-stop").hidden = true;
  }
  const scanStatus = (msg, tone = "") => { const el = $("#scan-status"); el.textContent = msg; el.className = `hint ${tone ? "text-" + tone : ""}`; };
  $("#scan-start").addEventListener("click", async () => {
    if (!SCAN.cameraAvailable()) return scanStatus("La caméra n'est utilisable qu'en HTTPS. Utilisez « Photo du code-barres » ou saisissez le code.", "danger");
    scanStatus("Ouverture de la caméra…");
    try {
      $("#scanner").classList.add("live");
      $("#scan-start").hidden = true; $("#scan-stop").hidden = false;
      add.stopCam = await SCAN.startCamera($("#scan-video"), (code) => {
        if (navigator.vibrate) navigator.vibrate(60);
        stopCamera();
        lookup(code);
      });
      scanStatus("Visez le code-barres : la lecture est automatique.");
    } catch (e) {
      stopCamera();
      scanStatus(e.message || "Caméra indisponible.", "danger");
    }
  });
  $("#scan-stop").addEventListener("click", () => { stopCamera(); scanStatus("Caméra arrêtée."); });
  $("#scan-photo").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    scanStatus("Recherche du code-barres sur la photo…");
    try {
      const code = await SCAN.decodeImage(file);
      if (code) lookup(code);
      else scanStatus("Aucun code-barres lisible. Rapprochez-vous, évitez les reflets, ou saisissez les chiffres.", "danger");
    } catch (err) { scanStatus(err.message, "danger"); }
  });
  $("#scan-lookup").addEventListener("click", () => lookup($("#scan-code").value));
  $("#scan-code").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); lookup($("#scan-code").value); } });

  async function lookup(raw) {
    const code = String(raw || "").replace(/\D/g, "");
    $("#scan-code").value = code;
    if (code.length < 8) return scanStatus("Le code-barres doit comporter au moins 8 chiffres.", "danger");
    const known = myFoods().find((f) => f.code === code);
    if (known) { scanStatus(`${known.name} : déjà dans vos aliments.`, "success"); return selectFood(known); }
    scanStatus(`Recherche du produit ${code}…`);
    try {
      let p = (await api(`/api/nutrition/product/${code}`, { silent: true })).product;
      // UPC-A (12 chiffres) : Open Food Facts l'enregistre souvent en EAN-13 avec un 0 devant.
      if (!p && code.length === 12) p = (await api(`/api/nutrition/product/0${code}`, { silent: true })).product;
      if (!p) {
        scanStatus("Produit inconnu d'Open Food Facts : photographiez son tableau nutritionnel ou saisissez les valeurs.", "danger");
        resetManual(); $("#n-code").value = code;
        setTimeout(() => setMode("label"), 1200);
        return;
      }
      scanStatus(`${p.name} trouvé.`, "success");
      selectFood({ ...p, key: "code:" + p.code, src: "off", portions: [] });
    } catch (e) {
      scanStatus(e.message, "danger");
    }
  }

  // ---- Étiquette (lecture du tableau nutritionnel)
  $("#label-photo").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    $("#label-preview").src = URL.createObjectURL(file);
    $("#label-run").hidden = false;
    $("#label-bar").style.width = "2%";
    try {
      const res = await SCAN.readLabel(file, (p, step) => { $("#label-bar").style.width = Math.round(p * 100) + "%"; $("#label-step").textContent = step; });
      if (!res.found.length || res.values.kcal === undefined && res.found.length < 2) {
        $("#label-step").textContent = "Tableau illisible : reprenez la photo de plus près, ou saisissez les valeurs.";
        return;
      }
      const code = $("#n-code").value;
      resetManual();
      $("#n-code").value = code;
      $("#n-base").value = res.unit === "ml" ? "ml" : "g";
      Object.entries(res.values).forEach(([k, v]) => { const f = $("#n-" + k); if (f) { f.value = String(Math.round(v * 100) / 100).replace(".", ","); f.classList.add("ocr-hit"); } });
      $("#n-ocr-note").hidden = false;
      setMode("manual");
      toast(`${res.found.length} valeur${res.found.length > 1 ? "s" : ""} lue${res.found.length > 1 ? "s" : ""} : vérifiez avant de continuer.`, "info", 4000);
      setTimeout(() => $("#n-name").focus({ preventScroll: true }), 100);
    } catch (err) {
      $("#label-step").textContent = err.message || "Lecture impossible.";
    } finally {
      setTimeout(() => URL.revokeObjectURL($("#label-preview").src), 5000);
    }
  });

  // ---- Saisie libre
  function resetManual() {
    $("#manual-form").reset();
    $$("#manual-form .ocr-hit").forEach((x) => x.classList.remove("ocr-hit"));
    $("#n-ocr-note").hidden = true;
    $("#n-weight-field").hidden = true;
    $("#n-code").value = "";
    $("#label-run").hidden = true;
  }
  $("#n-base").addEventListener("change", () => { $("#n-weight-field").hidden = $("#n-base").value !== "u"; });
  $("#manual-form").addEventListener("input", (e) => e.target.classList.remove("ocr-hit"));
  $("#manual-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const val = (id) => { const v = String($(id).value).trim().replace(",", "."); return v === "" || isNaN(+v) ? null : +v; };
    const name = $("#n-name").value.trim();
    if (!name) { $("#n-name").focus(); return toast("Donnez un nom à l'aliment.", "warning"); }
    if (val("#n-kcal") === null) { $("#n-kcal").focus(); return toast("Indiquez au moins l'énergie (kcal).", "warning"); }
    const unit = $("#n-base").value;
    const per = Object.fromEntries(K.NUTRIENTS.map((n) => [n, val("#n-" + n)]));
    selectFood({ key: "", name, brand: $("#n-brand").value.trim(), unit, w: unit === "u" ? val("#n-weight") : null, per,
      fv: $("#n-fv").checked, code: $("#n-code").value || "", src: $("#n-ocr-note").hidden ? "man" : "ocr", portions: [] });
  });

  $("#addModal").addEventListener("modal:close", () => { stopCamera(); if (location.hash.startsWith("#ajout")) history.replaceState(null, "", location.pathname); });

  // ------------------------------------------------------------------ Objectifs
  $("#open-goals").addEventListener("click", () => {
    const s = settings();
    $("#g-kcal").value = s.goal; $("#g-steps").value = s.stepGoal; $("#g-week").value = s.stepWeek; $("#g-month").value = s.stepMonth;
    UI.openModal("goalsModal");
  });
  $("#g-steps").addEventListener("input", (e) => { const v = +e.target.value || 0; if (v) { $("#g-week").value = v * 7; $("#g-month").value = v * 30; } });
  $("#goals-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const v = { goal: +$("#g-kcal").value || 2000, stepGoal: +$("#g-steps").value || 10000, stepWeek: +$("#g-week").value || 70000, stepMonth: +$("#g-month").value || 300000 };
    if (await commit(() => Object.assign(settings(), v), "Objectifs mis à jour.")) UI.closeModal("goalsModal");
  });

  // ------------------------------------------------------------------ Rappels
  const REMINDER_ROWS = [...K.MEALS.map((m) => ({ id: m.id, label: m.label, icon: m.icon })), { id: "pas", label: "Nombre de pas", icon: "footprints" }];
  const DEFAULTS = { matin: ["08:00", true], midi: ["12:30", true], soir: ["19:30", true], grignotage: ["16:00", false], pas: ["21:00", true] };
  const reminders = () => {
    const r = (settings().reminders ||= {});
    REMINDER_ROWS.forEach(({ id }) => { r[id] ||= { on: DEFAULTS[id][1], time: DEFAULTS[id][0] }; });
    return r;
  };
  $("#open-reminders").addEventListener("click", () => {
    const r = reminders();
    $("#r-list").innerHTML = REMINDER_ROWS.map(({ id, label, icon: ic }) => `
      <div class="reminder-row">
        <span class="meal-icon m-${id}">${icon(ic)}</span>
        <span class="grow fw-600">${esc(label)}</span>
        <input class="input mono r-time" type="time" data-r-time="${id}" value="${esc(r[id].time)}" aria-label="Heure du rappel ${esc(label)}">
        <span class="switch"><input type="checkbox" data-r-on="${id}" ${r[id].on ? "checked" : ""} aria-label="Activer le rappel ${esc(label)}"><span class="track"></span></span>
      </div>`).join("");
    const perm = "Notification" in window ? Notification.permission : "unsupported";
    $("#r-notify").checked = !!settings().notify && perm === "granted";
    $("#r-notify").disabled = perm === "unsupported" || perm === "denied";
    $("#r-notify-hint").textContent = perm === "unsupported" ? "Ce navigateur ne gère pas les notifications : utilisez le calendrier."
      : perm === "denied" ? "Notifications bloquées pour ce site : autorisez-les dans les réglages du navigateur."
      : "Notification quand CloudOS est ouvert et que le repas n'est pas encore noté.";
    UI.openModal("remindersModal");
  });
  $("#r-notify").addEventListener("change", async (e) => {
    if (e.target.checked && "Notification" in window && Notification.permission !== "granted") {
      const p = await Notification.requestPermission();
      if (p !== "granted") { e.target.checked = false; toast("Notifications refusées : le calendrier reste la solution la plus fiable.", "warning", 4000); }
    }
  });
  function readReminderForm() {
    const r = {};
    REMINDER_ROWS.forEach(({ id }) => { r[id] = { on: $(`[data-r-on="${id}"]`).checked, time: $(`[data-r-time="${id}"]`).value || DEFAULTS[id][0] }; });
    return r;
  }
  async function saveReminders(silent) {
    const r = readReminderForm(), notify = $("#r-notify").checked;
    const ok = await commit(() => { settings().reminders = r; settings().notify = notify; }, silent ? null : "Rappels enregistrés.");
    if (ok) document.dispatchEvent(new CustomEvent("nutrition:reminders"));
    return ok;
  }
  $("#reminders-form").addEventListener("submit", async (e) => { e.preventDefault(); if (await saveReminders(false)) UI.closeModal("remindersModal"); });
  $("#r-ics").addEventListener("click", async () => {
    if (!Object.values(readReminderForm()).some((x) => x.on)) return toast("Activez au moins un rappel.", "warning");
    if (!(await saveReminders(true))) return;
    window.demoPrevenir();
    toast("Ouvrez le fichier reçu puis « Tout ajouter » : les rappels arrivent dans votre calendrier.", "info", 6000);
  });

  // ------------------------------------------------------------------ Démarrage
  $("#add-open").addEventListener("click", () => openAdd());
  function fromHash() {
    const h = location.hash.slice(1);
    if (h.startsWith("ajout")) { setDay(todayIso()); openAdd({ meal: MEAL[h.split("-")[1]] ? h.split("-")[1] : undefined }); }
    else if (h === "pas") { setDay(todayIso()); setTimeout(() => { $("#steps-card").scrollIntoView({ behavior: "smooth", block: "center" }); $("#steps-input").focus({ preventScroll: true }); }, 300); history.replaceState(null, "", location.pathname); }
  }
  // La page peut être ré-exécutée (rafraîchissement doux) : on remplace les écouteurs globaux.
  const onTheme = () => setTimeout(renderProgress, 30);
  if (window.__nutriListeners) {
    window.removeEventListener("hashchange", window.__nutriListeners.hash);
    document.removeEventListener("theme:change", window.__nutriListeners.theme);
  }
  window.__nutriListeners = { hash: fromHash, theme: onTheme };
  window.addEventListener("hashchange", fromHash);
  document.addEventListener("theme:change", onTheme);
  UI.applyChartDefaults();
  setDay(day);
  fromHash();
})();
