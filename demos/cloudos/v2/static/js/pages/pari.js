/* Paris sportifs (points virtuels) */
(function () {
  const { $, $$, api, esc, icon, fmt, toast, notifyError, busy } = UI;
  const me = (UI.data("page-data") || {}).me || "";

  const SPORTS = [
    ["foot", "Football", [["foot_l1", "Ligue 1"], ["foot_epl", "Premier League"], ["foot_liga", "La Liga"], ["foot_seriea", "Serie A"], ["foot_bundesliga", "Bundesliga"],
      ["foot_ldc", "Ligue des champions"], ["foot_uel", "Europa League"], ["foot_uecl", "Conference League"], ["foot_cdm", "Coupe du monde"], ["foot_euro", "Euro"]]],
    ["tennis", "Tennis", [["tennis", "Tennis"]]],
    ["mma", "MMA", [["mma", "MMA"]]],
    ["f1", "Formule 1", [["f1", "Formule 1"]]],
    ["rugby", "Rugby", [["rugby", "Top 14"]]],
    ["esport", "E-sport", [["esport_valorant", "Valorant"], ["esport_csgo", "Counter-Strike 2"], ["esport_lol", "League of Legends"]]],
  ];
  const LABELS = { 1: "Domicile", N: "Nul", 2: "Extérieur" };

  let state = { balance: 0, events: {}, leaderboard: [], my_bets: [], stats: {} };
  let sport = "foot", league = "foot_l1";
  const pts = (n) => `${fmt.number(n)} pts`;

  async function load() {
    try {
      state = await api("/api/pari/data");
      render();
    } catch (e) { notifyError(e); }
  }

  // ------------------------------------------------------------ Événements
  const count = (key) => (state.events[key] || []).length;
  function renderNav() {
    $("#sports").innerHTML = SPORTS.map(([k, label, leagues]) => {
      const n = leagues.reduce((t, [lk]) => t + count(lk), 0);
      return `<button class="chip${k === sport ? " active" : ""}" data-sport="${k}">${esc(label)}${n ? ` <span class="text-subtle">${n}</span>` : ""}</button>`;
    }).join("");
    const leagues = SPORTS.find(([k]) => k === sport)[2];
    $("#leagues").innerHTML = leagues.length > 1 ? leagues.map(([lk, label]) => `<button class="chip${lk === league ? " active" : ""}" data-league="${lk}">${esc(label)}${count(lk) ? ` <span class="text-subtle">${count(lk)}</span>` : ""}</button>`).join("") : "";
  }

  function renderEvents() {
    const events = state.events[league] || [];
    if (!events.length) {
      const total = Object.values(state.events || {}).reduce((t, l) => t + l.length, 0);
      $("#events").innerHTML = `<div class="card" style="grid-column:1/-1">${UI.emptyState({
        iconName: "calendar", title: total ? "Aucun match dans cette compétition" : "Aucune cote disponible",
        text: total ? "Choisissez une autre compétition." : "Actualisez les cotes pour charger les prochains événements.",
        actionHtml: total ? "" : `<button class="btn btn-primary btn-sm" data-sync>${icon("refresh", "icon-sm")}Actualiser les cotes</button>`,
      })}</div>`;
      return;
    }
    $("#events").innerHTML = events.map((ev) => {
      const [comp, when] = String(ev.date || "").split(" - ");
      const teams = String(ev.match || "").split(" vs ");
      const ORDER = { 1: 0, N: 1, 2: 2 };
      const keys = Object.keys(ev.cotes || {}).sort((a, b) => (ORDER[a] ?? 9) - (ORDER[b] ?? 9));
      return `<article class="card event">
        <div class="when"><span>${esc(comp || "")}</span><span>${esc(when || "")}</span></div>
        <div class="teams">${teams.length === 2 ? `<span>${esc(teams[0])}</span><span class="vs">contre</span><span>${esc(teams[1])}</span>` : `<span>${esc(ev.match)}</span>`}</div>
        <div class="odds${keys.length > 3 ? " many" : ""}" style="--n:${Math.min(keys.length, 3)}">${keys.map((k) => `
          <button class="odd" data-ev="${esc(ev.id)}" data-choice="${esc(k)}"><span class="k">${esc(LABELS[k] ? `${k} · ${LABELS[k]}` : k)}</span><span class="v">${fmt.number(ev.cotes[k], 2)}</span></button>`).join("")}</div>
      </article>`;
    }).join("");
  }

  $("#sports").addEventListener("click", (e) => {
    const b = e.target.closest("[data-sport]");
    if (!b) return;
    sport = b.dataset.sport;
    const leagues = SPORTS.find(([k]) => k === sport)[2];
    league = (leagues.find(([lk]) => count(lk)) || leagues[0])[0];
    renderNav(); renderEvents();
  });
  $("#leagues").addEventListener("click", (e) => {
    const b = e.target.closest("[data-league]");
    if (!b) return;
    league = b.dataset.league;
    renderNav(); renderEvents();
  });

  // ------------------------------------------------------------ Bilan, paris, classement
  function statusBadge(s) {
    const cls = { "Gagné": "badge-success", "Perdu": "badge-danger", "En attente": "badge-warning", "Annulé": "" }[s] ?? "";
    return `<span class="badge ${cls}">${esc(s)}</span>`;
  }

  function renderSide() {
    const s = state.stats || {};
    $("#balance").textContent = pts(state.balance || 0);
    $("#s-rate").textContent = s.win_rate || "0%";
    $("#s-profit").textContent = (s.profit > 0 ? "+" : "") + fmt.number(s.profit || 0);
    $("#s-profit").className = s.profit > 0 ? "pos" : s.profit < 0 ? "neg" : "";
    $("#s-wagered").textContent = pts(s.total_wagered || 0);
    $("#s-pending").textContent = s.pending || 0;
    $("#c-pending").textContent = s.pending || 0;
    const row = (u, i) => `<div class="list-item${u.name === me ? " me" : ""}"><span class="rank${i < 3 ? " r" + (i + 1) : ""}">${i + 1}</span><span class="avatar sm">${esc(fmt.initials(u.name))}</span><div class="grow"><div class="title">@${esc(u.name)}${u.name === me ? " (vous)" : ""}</div></div><span class="pts">${pts(u.points)}</span></div>`;
    const board = state.leaderboard || [];
    $("#top5").innerHTML = board.length ? board.slice(0, 5).map(row).join("") : `<p class="text-sm text-subtle" style="padding:16px">Aucun joueur.</p>`;
    $("#ranking").innerHTML = board.length > 3 ? board.slice(3).map((u, i) => row(u, i + 3)).join("") : "";
    $("#ranking").closest(".card").hidden = board.length <= 3;
    const n = Math.min(board.length, 3) || 1;
    $("#podium").style.gridTemplateColumns = `repeat(${n}, minmax(0, 1fr))`;
    $("#podium").style.maxWidth = `${n * 240}px`;
    $("#podium").innerHTML = board.slice(0, 3).map((u, i) => `<div class="step p${i + 1}"><span class="avatar">${esc(fmt.initials(u.name))}</span><div class="name">@${esc(u.name)}</div><div class="score">${pts(u.points)}</div><div class="block">${i + 1}</div></div>`).join("")
      || `<div class="card" style="grid-column:1/-1">${UI.emptyState({ iconName: "trophy", title: "Classement vide" })}</div>`;
  }

  function renderBets() {
    const bets = state.my_bets || [];
    $("#bets").innerHTML = bets.length ? `<div class="table-wrap"><table class="table">
      <thead><tr><th>Pari</th><th>Choix</th><th class="num">Cote</th><th class="num">Mise</th><th class="num">Gain</th><th>Statut</th></tr></thead>
      <tbody>${bets.map((b) => {
        const gain = b.status === "Gagné" ? `<span class="pos">+${fmt.number(b.mise * b.cote - b.mise)}</span>` : b.status === "Perdu" ? `<span class="neg">−${fmt.number(b.mise)}</span>` : b.status === "En attente" ? `<span class="text-subtle">${fmt.number(b.mise * b.cote)} possible</span>` : "—";
        return `<tr><td><div class="fw-600">${esc(b.match_name || "—")}</div><div class="text-xs text-subtle">${esc(b.date || "")}</div></td>
          <td>${esc(LABELS[b.choice] ? `${b.choice} · ${LABELS[b.choice]}` : b.choice)}</td><td class="num">${fmt.number(b.cote, 2)}</td>
          <td class="num">${pts(b.mise)}</td><td class="num">${gain}</td><td>${statusBadge(b.status)}</td></tr>`;
      }).join("")}</tbody></table></div>`
      : UI.emptyState({ iconName: "ticket", title: "Aucun pari pour l'instant", text: "Choisissez un match dans l'onglet Événements et cliquez sur une cote." });
  }

  function render() { renderNav(); renderEvents(); renderSide(); renderBets(); }

  document.addEventListener("click", (e) => {
    const g = e.target.closest("[data-goto]");
    if (g) $(`#pari-tabs [data-tab="${g.dataset.goto}"]`).click();
    if (e.target.closest("[data-sync]")) sync();
  });

  // ------------------------------------------------------------ Actualisation des cotes
  async function sync() {
    const btn = $("#sync");
    busy(btn, true);
    try {
      await api("/api/pari/sync", { body: {} });
      toast("Cotes actualisées.");
      await load();
    } catch (e) { notifyError(e); }
    busy(btn, false);
  }
  $("#sync").addEventListener("click", sync);

  // ------------------------------------------------------------ Bulletin de pari
  let slip = null;
  function updateGain() {
    const stake = parseFloat($("#b-stake").value) || 0;
    $("#b-gain").textContent = pts(stake * (slip ? slip.cote : 0));
  }
  $("#events").addEventListener("click", (e) => {
    const b = e.target.closest(".odd");
    if (!b) return;
    const ev = (state.events[league] || []).find((x) => String(x.id) === b.dataset.ev);
    if (!ev) return;
    slip = { id: ev.id, choice: b.dataset.choice, cote: ev.cotes[b.dataset.choice] };
    const [comp, when] = String(ev.date || "").split(" - ");
    $("#b-league").textContent = [comp, when].filter(Boolean).join(" · ");
    $("#b-match").textContent = ev.match;
    $("#b-choice").textContent = LABELS[slip.choice] ? `${slip.choice} · ${LABELS[slip.choice]}` : slip.choice;
    $("#b-cote").textContent = "Cote " + fmt.number(slip.cote, 2);
    $("#b-stake").value = "";
    $("#b-stake").max = Math.floor(state.balance || 0);
    updateGain();
    UI.openModal("betModal");
    setTimeout(() => $("#b-stake").focus(), 60);
  });
  $("#b-stake").addEventListener("input", updateGain);
  $("#b-quick").addEventListener("click", (e) => {
    const q = e.target.closest("[data-q]");
    if (!q) return;
    $("#b-stake").value = q.dataset.q === "max" ? Math.floor(state.balance || 0) : q.dataset.q;
    updateGain();
  });
  $("#bet-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const stake = parseFloat($("#b-stake").value);
    if (!slip || !stake || stake <= 0) return;
    if (stake > state.balance) return toast("Solde insuffisant.", "warning");
    const btn = $("#b-submit");
    busy(btn, true);
    try {
      await api("/api/pari/place", { body: { event_id: slip.id, choice: slip.choice, mise: stake } });
      UI.closeModal("betModal");
      toast(`Pari enregistré : ${pts(stake)} à ${fmt.number(slip.cote, 2)}.`);
      await load();
    } catch (err) { notifyError(err); }
    busy(btn, false);
  });

  load();
})();
