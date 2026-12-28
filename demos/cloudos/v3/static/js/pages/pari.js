/* Paris sportifs : matchs réels, cotes actualisées, coupon simple ou combiné, règlement automatique (points virtuels) */
(function () {
  const { $, $$, api, esc, icon, fmt, toast, notifyError, busy } = UI;
  if (window.__pariCleanup) window.__pariCleanup(); // page rechargée en douceur : on repart d'un état propre

  const me = (UI.data("page-data") || {}).me || "";
  const KEY = `pari-coupon:${me}`;
  const LIVE = new Set(["IN_PLAY", "PAUSED", "LIVE"]);
  const DONE = new Set(["FINISHED", "AWARDED"]);
  const MK = { "1N2": "Résultat", DC: "Double chance", OU25: "Nombre de buts", BTTS: "Les deux équipes marquent", SCORE: "Score exact" };
  const MAX_SELS = 12;

  let S = { matches: [], competitions: [], my_bets: [], stats: {}, leaderboard: [], status: {}, balance: 0, stamp: "", table_comps: [] };
  let byId = new Map();
  let comp = localStorage.getItem("pari-comp") || "all";
  let betsFilter = "open";
  let coupon = loadCoupon();
  let detailId = null, detailData = null;
  let tableComp = null;
  const tableCache = {};
  let timer = null, clock = null, first = true;
  let knownBets = null;
  const prevScores = new Map();
  let flash = new Set();

  // ------------------------------------------------------------ Outils
  const pts = (n) => `${fmt.number(Math.round(Number(n) || 0))} pts`;
  const odd = (v) => fmt.number(v, 2);
  const isLive = (m) => LIVE.has(m.status);
  const isDone = (m) => DONE.has(m.status);
  const timeOf = (utc) => new Date(utc).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  const dateOf = (utc) => new Date(utc).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  // Date d'un pari (« AAAA-MM-JJ HH:MM », heure du serveur) → « 21 déc. · 15:22 »
  const betDate = (v) => { const d = new Date(String(v || "").replace(" ", "T")); return isNaN(d) ? String(v || "") : `${dateOf(d)} · ${timeOf(d)}`; };
  const pct = (p) => `${Math.round((p || 0) * 100)} %`;

  function dayKey(utc) { const d = new Date(utc); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; }
  function dayLabel(utc) {
    const t = new Date(); t.setHours(0, 0, 0, 0);
    const x = new Date(utc); x.setHours(0, 0, 0, 0);
    const diff = Math.round((x - t) / 86400000);
    if (diff === 0) return "Aujourd'hui";
    if (diff === 1) return "Demain";
    if (diff === -1) return "Hier";
    return cap(x.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }));
  }
  function crest(t, cls = "") {
    if (t && t.crest) return `<img class="crest ${cls}" src="${esc(t.crest)}" alt="" loading="lazy" referrerpolicy="no-referrer">`;
    return `<span class="crest ph ${cls}">${esc(((t && (t.tla || t.short)) || "?").slice(0, 3))}</span>`;
  }
  function statusText(m) {
    if (m.status === "PAUSED") return "Mi-temps";
    if (isLive(m)) return m.minute ? `${m.minute}'${m.injury ? "+" + m.injury : ""}` : "En direct";
    if (isDone(m)) return "Terminé";
    return { POSTPONED: "Reporté", SUSPENDED: "Suspendu", CANCELLED: "Annulé" }[m.status] || timeOf(m.utc);
  }
  const scoreOf = (m) => (m.score && m.score.ft) || [null, null];
  const hasScore = (m) => isLive(m) || isDone(m);

  function pickLabel(m, market, pick) {
    const h = m.home.short, a = m.away.short;
    switch (market) {
      case "1N2": return { 1: h, N: "Match nul", 2: a }[pick];
      case "DC": return { "1N": `${h} ou nul`, 12: `${h} ou ${a}`, N2: `Nul ou ${a}` }[pick];
      case "OU25": return pick === "over" ? "Plus de 2,5 buts" : "Moins de 2,5 buts";
      case "BTTS": return pick === "yes" ? "Les deux marquent : oui" : "Les deux marquent : non";
      case "SCORE": return pick === "autre" ? "Autre score" : `Score ${pick.replace("-", " – ")}`;
      default: return pick;
    }
  }
  function srcLabel(m, market) {
    const s = (m.src || {})[market];
    if (s === "bookmakers") return `<span class="src bk" title="Médiane des cotes des bookmakers européens">${icon("check", "icon-sm")}Bookmakers${m.books ? ` · ${m.books}` : ""}</span>`;
    if (s === "marche") return `<span class="src mk" title="Calculée à partir des probabilités des bookmakers">Dérivée des bookmakers</span>`;
    return `<span class="src md" title="Modèle statistique de CloudOS (résultats de la saison)">Calculée par CloudOS</span>`;
  }

  // ------------------------------------------------------------ Chargement et actualisation continue
  async function load(force = false) {
    clearTimeout(timer);
    try {
      const q = !force && S.stamp ? `?since=${encodeURIComponent(S.stamp)}` : "";
      const r = await api(`/api/pari/data${q}`, { silent: !first });
      if (!r.unchanged) apply(r);
    } catch (e) {
      if (first) notifyError(e);
    }
    first = false;
    schedule();
  }
  function schedule() {
    clearTimeout(timer);
    const hot = (S.status && S.status.hot) || S.matches.some(isLive);
    timer = setTimeout(load, document.hidden ? 180000 : hot ? 20000 : 60000);
  }
  const onVisible = () => { if (!document.hidden) load(); };
  document.addEventListener("visibilitychange", onVisible);
  clock = setInterval(renderFeed, 30000);
  window.__pariCleanup = () => { clearTimeout(timer); clearInterval(clock); document.removeEventListener("visibilitychange", onVisible); };

  function apply(r) {
    if (knownBets) {
      for (const b of r.my_bets || []) if (knownBets.get(b.id) === "En attente" && b.status !== "En attente") settleToast(b);
    }
    knownBets = new Map((r.my_bets || []).map((b) => [b.id, b.status]));
    flash = new Set();
    for (const m of r.matches || []) {
      const sc = scoreOf(m).join("-"), before = prevScores.get(m.id);
      if (!first && before !== undefined && before !== sc && hasScore(m)) flash.add(m.id);
      prevScores.set(m.id, sc);
    }
    const prevBalance = S.balance;
    S = r;
    byId = new Map((r.matches || []).map((m) => [m.id, m]));
    refreshCoupon();
    render();
    if (!first && prevBalance !== S.balance) { const el = $("#balance"); el.classList.remove("m-bump"); void el.offsetWidth; el.classList.add("m-bump"); }
    if (detailId) renderDetail();
  }
  function settleToast(b) {
    if (b.status === "Gagné") toast(`Pari gagné : ${b.match_name}, +${pts(b.gain)} 🎉`, "success", 8000);
    else if (b.status === "Perdu") toast(`Pari perdu : ${b.match_name}.`, "info", 6000);
    else toast(`Pari remboursé : ${b.match_name}.`, "info", 6000);
  }

  // ------------------------------------------------------------ État des sources
  function renderFeed() {
    const st = S.status || {};
    const parts = [];
    if (st.fd === "ok") parts.push(`<span class="dot ${st.hot ? "live" : "ok"}"></span>Données actualisées ${st.updated ? fmt.relative(st.updated * 1000) : ""}${st.hot ? " · suivi en direct" : ""}`);
    else if (st.fd === "error") parts.push(`<span class="dot err"></span>Données momentanément indisponibles${st.admin && st.fd_error ? ` (${esc(st.fd_error)})` : ""}`);
    else if (st.fd === "waiting") parts.push(`<span class="dot wait"></span>Premier chargement des matchs en cours…`);
    if (st.fd !== "no_key") {
      if (st.odds === "ok") parts.push(`Cotes des bookmakers${st.admin && st.odds_remaining != null ? ` · ${fmt.number(st.odds_remaining)} crédits restants ce mois` : ""}`);
      else if (st.odds === "error") parts.push(`Cotes calculées par CloudOS${st.odds_error ? ` (${esc(st.odds_error)})` : ""}`);
      else parts.push("Cotes calculées par CloudOS");
    }
    $("#feed").innerHTML = parts.join(`<span class="sep">·</span>`);
  }
  function renderSetup() {
    const st = S.status || {};
    if (st.fd !== "no_key") { $("#setup").innerHTML = ""; return; }
    $("#setup").innerHTML = `<div class="card setup">${icon("info")}<div><strong>Les matchs ne sont pas encore branchés.</strong>
      ${st.admin
        ? `<p>Ajoutez la clé gratuite de <a href="https://www.football-data.org/client/register" target="_blank" rel="noopener noreferrer">football-data.org</a> dans <code>/opt/.env</code> (<code>CLOUDOS_FOOTBALL_DATA_KEY=…</code>) et, pour les vraies cotes, celle de <a href="https://the-odds-api.com/#get-access" target="_blank" rel="noopener noreferrer">The Odds API</a> (<code>CLOUDOS_ODDS_API_KEY=…</code>), puis rechargez le service.</p>`
        : `<p>L'administrateur doit encore configurer la source des données. Votre solde et vos paris sont conservés.</p>`}</div></div>`;
  }

  // ------------------------------------------------------------ Matchs
  function renderComps() {
    const live = S.matches.filter(isLive).length;
    const total = S.matches.filter((m) => m.open).length;
    if (comp !== "all" && comp !== "live" && !S.competitions.some((c) => c.code === comp)) comp = "all";
    if (comp === "live" && !live) comp = "all";
    const chip = (key, label, n, extra = "") => `<button class="chip${comp === key ? " active" : ""}${extra}" data-comp="${key}">${label}${n ? ` <span class="n">${n}</span>` : ""}</button>`;
    $("#comps").innerHTML = chip("all", "Tous", total) + (live ? chip("live", `<span class="dot live"></span>En direct`, live, " live") : "")
      + S.competitions.map((c) => chip(c.code, esc(c.name), c.count + c.live)).join("");
  }

  function oddBtn(m, market, pick, label) {
    const v = m.odds && m.odds[market] && m.odds[market][pick];
    if (!v) return `<button class="odd" disabled><span class="k">${label}</span><span class="v">—</span></button>`;
    const s = coupon.sels.find((x) => x.match_id === m.id);
    const on = s && s.market === market && s.pick === pick;
    return `<button class="odd${on ? " on" : ""}" data-m="${esc(m.id)}" data-mk="${market}" data-p="${esc(pick)}" aria-pressed="${on}"><span class="k">${label}</span><span class="v">${odd(v)}</span></button>`;
  }
  function marketCount(m) { return m.odds ? Object.values(m.odds).reduce((t, d) => t + Object.keys(d).length, 0) : 0; }

  function matchRow(m, showComp) {
    const [h, a] = scoreOf(m);
    const sc = hasScore(m);
    const winH = sc && isDone(m) && h > a, winA = sc && isDone(m) && a > h;
    let right;
    if (m.open && m.odds) {
      right = `<div class="m-odds">${oddBtn(m, "1N2", "1", "1")}${oddBtn(m, "1N2", "N", "N")}${oddBtn(m, "1N2", "2", "2")}
        <button class="m-more" data-open="${esc(m.id)}" title="Tous les paris et les statistiques">+${marketCount(m) - 3}</button></div>`;
    } else if (m.open) {
      right = `<div class="m-closed">Cotes bientôt disponibles</div>`;
    } else {
      right = `<button class="m-stats" data-open="${esc(m.id)}" aria-label="Statistiques" title="Statistiques">${icon("bar-chart", "icon-sm")}<span>Statistiques</span></button>`;
    }
    return `<div class="match${isLive(m) ? " is-live" : ""}${isDone(m) ? " is-done" : ""}" data-id="${esc(m.id)}">
      <button class="m-main" data-open="${esc(m.id)}">
        <span class="m-when">${isLive(m) ? `<span class="dot live"></span>` : ""}<b>${statusText(m)}</b>${showComp ? `<span class="m-comp">${esc(m.compName)}</span>` : ""}</span>
        <span class="m-team${winH ? " win" : ""}">${crest(m.home)}<span class="nm">${esc(m.home.short)}</span>${sc ? `<b class="sc${flash.has(m.id) ? " flash" : ""}">${h ?? 0}</b>` : ""}</span>
        <span class="m-team${winA ? " win" : ""}">${crest(m.away)}<span class="nm">${esc(m.away.short)}</span>${sc ? `<b class="sc${flash.has(m.id) ? " flash" : ""}">${a ?? 0}</b>` : ""}</span>
      </button>
      ${right}
    </div>`;
  }

  function renderDays() {
    const list = S.matches.filter((m) => comp === "all" || (comp === "live" ? isLive(m) : m.comp === comp));
    if (!list.length) {
      const st = S.status || {};
      $("#days").innerHTML = st.fd === "no_key" ? "" : `<div class="card">${UI.emptyState({
        iconName: "calendar", title: S.matches.length ? "Aucun match ici" : "Aucun match dans les 7 prochains jours",
        text: S.matches.length ? "Choisissez une autre compétition." : st.fd === "waiting" ? "Chargement des matchs en cours…" : "Les prochains matchs apparaîtront ici dès leur publication.",
      })}</div>`;
      return;
    }
    const groups = [];
    const live = list.filter(isLive);
    if (live.length) groups.push({ title: `<span class="dot live"></span>En direct`, items: live });
    const rest = list.filter((m) => !isLive(m));
    // Terminés d'abord pour hier/aujourd'hui, puis à venir dans l'ordre
    const map = new Map();
    for (const m of rest) {
      const k = dayKey(m.utc);
      if (!map.has(k)) map.set(k, { title: dayLabel(m.utc), items: [], t: new Date(m.utc).setHours(0, 0, 0, 0) });
      map.get(k).items.push(m);
    }
    const today = new Date().setHours(0, 0, 0, 0);
    const days = [...map.values()].sort((x, y) => (x.t < today) - (y.t < today) || (x.t < today ? y.t - x.t : x.t - y.t));
    groups.push(...days);
    $("#days").innerHTML = groups.map((g) => `<section class="day">
      <h3 class="day-title">${g.title}<span>${g.items.length} match${g.items.length > 1 ? "s" : ""}</span></h3>
      <div class="card matches">${g.items.map((m) => matchRow(m, comp === "all" || comp === "live")).join("")}</div>
    </section>`).join("");
  }

  function syncOddButtons() {
    $$(".odd[data-m]").forEach((b) => {
      const s = coupon.sels.find((x) => x.match_id === b.dataset.m);
      const on = !!s && s.market === b.dataset.mk && s.pick === b.dataset.p;
      b.classList.toggle("on", on);
      b.setAttribute("aria-pressed", on);
    });
  }

  // ------------------------------------------------------------ Coupon
  function loadCoupon() {
    try {
      const c = JSON.parse(localStorage.getItem(KEY));
      if (c && Array.isArray(c.sels)) return { mode: c.mode === "simple" ? "simple" : "combine", stake: c.stake || 10, sels: c.sels.slice(0, MAX_SELS) };
    } catch (_) { /* coupon illisible : on repart de zéro */ }
    return { mode: "combine", stake: 10, sels: [] };
  }
  const saveCoupon = () => localStorage.setItem(KEY, JSON.stringify(coupon));

  function toggle(mid, market, pick) {
    const m = byId.get(mid);
    if (!m || !m.open || !m.odds || !m.odds[market] || !m.odds[market][pick]) return;
    const i = coupon.sels.findIndex((s) => s.match_id === mid);
    const cur = i >= 0 ? coupon.sels[i] : null;
    if (cur && cur.market === market && cur.pick === pick) coupon.sels.splice(i, 1);
    else {
      const v = m.odds[market][pick];
      const s = { match_id: mid, market, pick, cote: v, label: pickLabel(m, market, pick), home: m.home.short, away: m.away.short, utc: m.utc };
      if (cur) coupon.sels[i] = s;
      else if (coupon.sels.length >= MAX_SELS) return toast(`${MAX_SELS} sélections au maximum par coupon.`, "warning");
      else coupon.sels.push(s);
    }
    saveCoupon();
    renderCoupon();
    syncOddButtons();
    if (detailId) renderDetail();
    const fab = $("#coupon-fab");
    fab.classList.remove("m-pulse"); void fab.offsetWidth; fab.classList.add("m-pulse");
  }

  /** Met le coupon à jour avec les dernières cotes reçues (et repère les matchs commencés). */
  function refreshCoupon() {
    let changed = false;
    for (const s of coupon.sels) {
      const m = byId.get(s.match_id);
      const closed = !m || !m.open;
      if (closed !== !!s.closed) { s.closed = closed; changed = true; }
      const v = m && m.odds && m.odds[s.market] && m.odds[s.market][s.pick];
      if (v && v !== s.cote) { s.prev = s.cote; s.cote = v; changed = true; }
    }
    if (changed) saveCoupon();
  }

  function couponTotals() {
    const sels = coupon.sels;
    const stake = Math.max(0, Math.floor(Number(coupon.stake) || 0));
    const simple = coupon.mode === "simple" && sels.length > 1;
    const total = sels.reduce((t, s) => t * s.cote, 1);
    const n = simple ? sels.length : 1;
    const gain = simple ? sels.reduce((t, s) => t + stake * s.cote, 0) : stake * total;
    return { stake, simple, total, n, totalStake: stake * n, gain };
  }

  function couponHtml() {
    const sels = coupon.sels;
    if (!sels.length) {
      return `<div class="cp-head"><strong>${icon("ticket")}Coupon</strong></div>
        <p class="cp-empty">Touchez une cote pour l'ajouter. Avec plusieurs matchs, choisissez un pari <b>combiné</b> (cotes multipliées, tout doit être juste) ou des paris <b>simples</b>.</p>`;
    }
    const t = couponTotals();
    const closed = sels.some((s) => s.closed);
    return `<div class="cp-head"><strong>${icon("ticket")}Coupon <span class="count">${sels.length}</span></strong><span class="cp-n">${sels.length} sélection${sels.length > 1 ? "s" : ""}</span><button type="button" class="btn btn-ghost btn-sm" data-cp="clear">Vider</button></div>
      ${sels.length > 1 ? `<div class="segmented cp-mode"><button type="button" class="${!t.simple ? "active" : ""}" data-cp-mode="combine">Combiné</button><button type="button" class="${t.simple ? "active" : ""}" data-cp-mode="simple">Simples</button></div>` : ""}
      <div class="cp-list">${sels.map((s) => {
        const trend = s.prev && s.prev !== s.cote ? (s.cote > s.prev ? `<span class="tr up" title="Cote en hausse (${odd(s.prev)} avant)">▲</span>` : `<span class="tr down" title="Cote en baisse (${odd(s.prev)} avant)">▼</span>`) : "";
        return `<div class="cp-sel${s.closed ? " off" : ""}">
          <div class="cp-top"><span class="cp-pick">${esc(s.label)}</span><span class="cp-odd">${trend}${odd(s.cote)}</span>
            <button type="button" class="cp-x" data-cp-rm="${esc(s.match_id)}" aria-label="Retirer">${icon("x", "icon-sm")}</button></div>
          <div class="cp-sub">${MK[s.market] || ""} · ${esc(s.home)} – ${esc(s.away)}${s.closed ? ` · <b class="text-danger">match commencé</b>` : ` · ${dateOf(s.utc)} ${timeOf(s.utc)}`}</div>
        </div>`;
      }).join("")}</div>
      <div class="cp-stake">
        <label class="label">${t.simple ? "Mise par pari" : "Mise"}</label>
        <div class="input-wrap"><input class="input mono" type="number" inputmode="numeric" min="1" step="1" data-cp-stake value="${t.stake || ""}" aria-label="Mise"><span class="input-addon text-subtle">pts</span></div>
        <div class="chips">${[10, 25, 50, 100].map((q) => `<button type="button" class="chip" data-cp-q="${q}">${q}</button>`).join("")}<button type="button" class="chip" data-cp-q="max">Tout</button></div>
      </div>
      <div class="cp-sum">${couponSumHtml()}</div>
      <button type="button" class="btn btn-primary btn-block cp-go" data-cp="place"${closed ? " disabled" : ""}>${icon("check")}Parier <span data-cp-total>${pts(t.totalStake)}</span></button>
      ${closed ? `<p class="cp-note">Retirez les matchs déjà commencés pour valider.</p>` : ""}`;
  }
  function couponSumHtml() {
    const t = couponTotals();
    const over = t.totalStake > (S.balance || 0);
    return `<div><span>${t.simple ? `${t.n} paris simples` : coupon.sels.length > 1 ? `Combiné de ${coupon.sels.length}` : "Cote"}</span><strong>${t.simple ? "" : odd(t.total)}</strong></div>
      ${t.simple ? `<div><span>Mise totale</span><strong>${pts(t.totalStake)}</strong></div>` : ""}
      <div class="gain"><span>Gain potentiel${t.simple ? " si tout passe" : ""}</span><strong>${pts(t.gain)}</strong></div>
      ${over ? `<p class="cp-note text-danger">Solde insuffisant (${pts(S.balance)}).</p>` : ""}`;
  }
  function renderCoupon() {
    const html = couponHtml();
    for (const id of ["#coupon", "#coupon-m"]) { const el = $(id); if (el) el.innerHTML = html; }
    const fab = $("#coupon-fab");
    const n = coupon.sels.length;
    fab.hidden = !n;
    if (n) {
      const t = couponTotals();
      fab.innerHTML = `${icon("ticket")}<span class="f-n">${n}</span><span class="f-t">${n > 1 && !t.simple ? `Combiné · cote ${odd(t.total)}` : n > 1 ? `${n} paris simples` : `Cote ${odd(t.total)}`}</span><span class="f-go">Voir le coupon${icon("chevron-right", "icon-sm")}</span>`;
    }
    if (!n && $("#couponModal").classList.contains("open")) UI.closeModal("couponModal");
  }
  function updateSums(source) {
    const t = couponTotals();
    $$(".cp-sum").forEach((el) => { el.innerHTML = couponSumHtml(); });
    $$("[data-cp-total]").forEach((el) => { el.textContent = pts(t.totalStake); });
    $$("[data-cp-stake]").forEach((el) => { if (el !== source) el.value = t.stake || ""; });
  }

  async function place(btn) {
    const sels = coupon.sels;
    if (!sels.length) return;
    if (sels.some((s) => s.closed)) return toast("Retirez d'abord les matchs déjà commencés.", "warning");
    const t = couponTotals();
    if (t.stake < 1) return toast("Indiquez une mise d'au moins 1 point.", "warning");
    if (t.totalStake > (S.balance || 0)) return toast("Solde insuffisant.", "warning");
    busy(btn, true);
    try {
      await api("/api/pari/place", { body: {
        mode: t.simple ? "simple" : "combine", mise: t.stake,
        selections: sels.map(({ match_id, market, pick, cote }) => ({ match_id, market, pick, cote })),
      } });
      coupon.sels = [];
      saveCoupon();
      UI.closeModal("couponModal");
      toast(t.n > 1 ? `${t.n} paris enregistrés. Bonne chance !` : "Pari enregistré. Bonne chance !");
      await load(true);
    } catch (e) {
      const d = e.data || {};
      if (d.changes) {
        for (const c of d.changes) {
          const s = sels.find((x) => x.match_id === c.match_id && x.market === c.market && x.pick === c.pick);
          if (s) { s.prev = s.cote; s.cote = c.cote; }
        }
        saveCoupon(); renderCoupon();
        toast(e.message, "warning", 7000);
      } else if (d.closed) {
        const s = sels.find((x) => x.match_id === d.closed);
        if (s) s.closed = true;
        saveCoupon(); renderCoupon();
        notifyError(e);
      } else notifyError(e);
    }
    busy(btn, false);
  }

  // ------------------------------------------------------------ Fiche d'un match
  function findMatch(id) {
    if (byId.has(id)) return byId.get(id);
    if (detailData && detailData.match && detailData.match.id === id) return detailData.match;
    return null;
  }
  async function openMatch(id) {
    if (!findMatch(id)) return;
    detailId = id; detailData = null;
    renderDetail();
    UI.openModal("matchModal");
    try {
      const d = await api(`/api/pari/match/${encodeURIComponent(id)}`, { silent: true });
      if (detailId === id) { detailData = d; renderDetail(); }
    } catch (e) {
      if (detailId === id) { detailData = { error: e.message }; renderDetail(); }
    }
  }

  function marketBlock(m, market, cols, picks, label = (p) => pickLabel(m, market, p)) {
    if (!m.odds || !m.odds[market]) return "";
    return `<div class="mkt"><div class="mkt-h"><span>${MK[market]}</span>${srcLabel(m, market)}</div>
      <div class="mkt-grid" style="--c:${cols}">${picks.map((p) => oddBtn(m, market, p, esc(label(p)))).join("")}</div></div>`;
  }
  function scoreBlock(m) {
    if (!m.odds || !m.odds.SCORE) return "";
    const keys = Object.keys(m.odds.SCORE).filter((k) => k !== "autre");
    const col = (f) => keys.filter((k) => { const [h, a] = k.split("-").map(Number); return f(h, a); })
      .map((k) => oddBtn(m, "SCORE", k, k.replace("-", " – "))).join("");
    return `<div class="mkt"><div class="mkt-h"><span>${MK.SCORE}</span>${srcLabel(m, "SCORE")}</div>
      <div class="scores"><div><div class="sh">${esc(m.home.short)}</div>${col((h, a) => h > a)}</div><div><div class="sh">Nul</div>${col((h, a) => h === a)}</div><div><div class="sh">${esc(m.away.short)}</div>${col((h, a) => a > h)}</div></div>
      ${m.odds.SCORE.autre ? `<div class="mkt-grid mt-2" style="--c:1">${oddBtn(m, "SCORE", "autre", "Autre score (5 buts ou plus pour une équipe)")}</div>` : ""}</div>`;
  }
  const formChips = (list) => list.length ? list.slice(0, 5).map((r) => `<span class="fm ${r.res}" title="${esc(`${dateOf(r.utc)} · ${r.comp} · ${r.venue === "dom" ? "contre" : "chez"} ${r.opp} · ${r.score[0]}–${r.score[1]}`)}">${r.res}</span>`).join("") : `<span class="text-subtle text-sm">—</span>`;
  const rec = (r) => r ? `${r.v}V ${r.n}N ${r.d}D` : "—";

  function statsHtml(m) {
    const d = detailData;
    if (!d) return `<div class="dt-load">${[1, 2, 3].map(() => `<div class="skeleton" style="height:58px"></div>`).join("")}</div>`;
    if (d.error) return `<p class="text-sm text-subtle">${esc(d.error)}</p>`;
    const out = [];
    const p = d.probs;
    if (p && m.status !== "FINISHED") {
      out.push(`<div class="dt-block"><h4>Probabilités</h4>
        <div class="pbar"><span style="--w:${p["1"] * 100}%" class="p1">${pct(p["1"])}</span><span style="--w:${p.N * 100}%" class="pn">${pct(p.N)}</span><span style="--w:${p["2"] * 100}%" class="p2">${pct(p["2"])}</span></div>
        <div class="plabels"><span>${esc(m.home.short)}</span><span>Nul</span><span>${esc(m.away.short)}</span></div>
        <div class="kpis">${d.lam ? `<div><span>Buts attendus</span><strong>${fmt.number(d.lam[0], 1)} – ${fmt.number(d.lam[1], 1)}</strong></div>` : ""}
          <div><span>Plus de 2,5 buts</span><strong>${pct(p.over)}</strong></div><div><span>Les deux marquent</span><strong>${pct(p.btts)}</strong></div></div>
        ${d.market ? `<p class="dt-note">D'après ${d.market.books} bookmaker${d.market.books > 1 ? "s" : ""}${d.market.names && d.market.names.length ? ` (${esc(d.market.names.slice(0, 4).join(", "))}${d.market.names.length > 4 ? "…" : ""})` : ""}, cotes relevées ${fmt.relative(d.market.at)}.</p>` : `<p class="dt-note">Estimation du modèle CloudOS à partir des résultats de la saison.</p>`}
      </div>`);
    }
    const sh = d.standing.home, sa = d.standing.away;
    if (sh.total || sa.total) {
      const row = (label, a, b) => `<tr><td class="num">${a}</td><th>${label}</th><td class="num">${b}</td></tr>`;
      const t1 = sh.total || {}, t2 = sa.total || {};
      out.push(`<div class="dt-block"><h4>Classement${t1.group || t2.group ? ` (${esc((t1.group || t2.group).replace("GROUP_", "Groupe "))})` : ""}</h4>
        <table class="cmp"><thead><tr><td class="num">${crest(m.home, "sm")}</td><th></th><td class="num">${crest(m.away, "sm")}</td></tr></thead><tbody>
        ${row("Position", t1.pos ? `${t1.pos}<small>/${t1.size}</small>` : "—", t2.pos ? `${t2.pos}<small>/${t2.size}</small>` : "—")}
        ${row("Points", t1.pts ?? "—", t2.pts ?? "—")}
        ${row("Bilan", rec(sh.total), rec(sa.total))}
        ${row("Buts pour / contre", t1.mj ? `${t1.bp}:${t1.bc}` : "—", t2.mj ? `${t2.bp}:${t2.bc}` : "—")}
        ${row("Buts par match", t1.mj ? fmt.number(t1.bp / t1.mj, 1) : "—", t2.mj ? fmt.number(t2.bp / t2.mj, 1) : "—")}
        ${row("Encaissés par match", t1.mj ? fmt.number(t1.bc / t1.mj, 1) : "—", t2.mj ? fmt.number(t2.bc / t2.mj, 1) : "—")}
        ${row("À domicile / à l'extérieur", rec(sh.venue), rec(sa.venue))}
        </tbody></table></div>`);
    }
    if (d.form.home.length || d.form.away.length) {
      const list = (rows) => rows.slice(0, 5).map((r) => `<div class="fr"><span class="fm ${r.res}">${r.res}</span><span class="grow">${r.venue === "dom" ? "" : "@ "}${esc(r.opp)}</span><b>${r.score[0]}–${r.score[1]}</b><span class="text-subtle">${dateOf(r.utc)}</span></div>`).join("");
      out.push(`<div class="dt-block"><h4>Forme (5 derniers matchs)</h4><div class="forms">
        <div><div class="fh">${crest(m.home, "sm")}${esc(m.home.short)} <span class="chips-f">${formChips(d.form.home)}</span></div>${list(d.form.home)}</div>
        <div><div class="fh">${crest(m.away, "sm")}${esc(m.away.short)} <span class="chips-f">${formChips(d.form.away)}</span></div>${list(d.form.away)}</div>
      </div></div>`);
    }
    if (d.h2h && d.h2h.n) {
      const h = d.h2h;
      out.push(`<div class="dt-block"><h4>Face-à-face (${h.n} dernier${h.n > 1 ? "s" : ""})</h4>
        <div class="h2h"><div><strong>${h.home.wins ?? 0}</strong><span>${esc(m.home.short)}</span></div><div><strong>${h.home.draws ?? 0}</strong><span>Nuls</span></div><div><strong>${h.away.wins ?? 0}</strong><span>${esc(m.away.short)}</span></div><div><strong>${fmt.number(h.goals / h.n, 1)}</strong><span>Buts / match</span></div></div>
        ${h.matches.map((x) => `<div class="fr"><span class="text-subtle">${x.utc ? new Date(x.utc).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "2-digit" }) : ""}</span><span class="grow">${esc(x.home)} – ${esc(x.away)}</span><b>${x.score[0] ?? "?"}–${x.score[1] ?? "?"}</b><span class="text-subtle hide-sm">${esc(x.comp || "")}</span></div>`).join("")}
      </div>`);
    } else if (d.h2h_error === "busy") {
      out.push(`<div class="dt-block"><h4>Face-à-face</h4><p class="text-sm text-subtle">Disponible dans un instant : rouvrez la fiche dans une minute.</p></div>`);
    }
    const sc = d.scorers;
    if (sc.home.length || sc.away.length) {
      const l = (rows) => rows.map((s) => `<div class="fr"><span class="grow">${esc(s.name)}</span><b>${s.goals} but${s.goals > 1 ? "s" : ""}</b>${s.assists ? `<span class="text-subtle">${s.assists} passe${s.assists > 1 ? "s" : ""}</span>` : ""}</div>`).join("") || `<p class="text-sm text-subtle">—</p>`;
      out.push(`<div class="dt-block"><h4>Meilleurs buteurs</h4><div class="forms"><div><div class="fh">${crest(m.home, "sm")}${esc(m.home.short)}</div>${l(sc.home)}</div><div><div class="fh">${crest(m.away, "sm")}${esc(m.away.short)}</div>${l(sc.away)}</div></div></div>`);
    }
    return out.join("") || `<p class="text-sm text-subtle">Les statistiques de cette compétition arrivent au prochain chargement.</p>`;
  }

  function renderDetail() {
    const base = findMatch(detailId);
    if (!base) return;
    const m = { ...(detailData && detailData.match), ...byId.get(detailId) };
    if (!m.home) Object.assign(m, base);
    $("#matchModal-title").textContent = `${m.home.short} – ${m.away.short}`;
    const [h, a] = scoreOf(m);
    const mid = hasScore(m) ? `<div class="hs${isLive(m) ? " live" : ""}">${h ?? 0}<span>–</span>${a ?? 0}</div><div class="hst">${isLive(m) ? `<span class="dot live"></span>` : ""}${statusText(m)}</div>`
      : `<div class="hs t">${timeOf(m.utc)}</div><div class="hst">${cap(new Date(m.utc).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }))}</div>`;
    const markets = m.open && m.odds ? `<div class="dt-markets">
        ${marketBlock(m, "1N2", 3, ["1", "N", "2"])}
        ${marketBlock(m, "DC", 3, ["1N", "12", "N2"])}
        ${marketBlock(m, "OU25", 2, ["over", "under"])}
        ${marketBlock(m, "BTTS", 2, ["yes", "no"], (p) => (p === "yes" ? "Oui" : "Non"))}
        ${scoreBlock(m)}
      </div>`
      : `<div class="dt-closed">${icon("lock", "icon-sm")}${m.open ? "Cotes bientôt disponibles." : hasScore(m) ? "Paris fermés : le match a commencé." : "Paris fermés pour ce match."}</div>`;
    $("#match-body").innerHTML = `<div class="hero">
        <div class="hero-comp">${esc(m.compName || "")}${m.matchday ? ` · journée ${m.matchday}` : ""}</div>
        <div class="hero-row"><div class="ht">${crest(m.home, "lg")}<span>${esc(m.home.name)}</span></div><div class="hm">${mid}</div><div class="ht">${crest(m.away, "lg")}<span>${esc(m.away.name)}</span></div></div>
      </div>
      ${markets}
      <div class="dt-stats">${statsHtml(m)}</div>`;
  }

  // ------------------------------------------------------------ Mes paris
  function selIcon(s) {
    if (s.result === "won") return `<span class="bs-ico won">${icon("check", "icon-sm")}</span>`;
    if (s.result === "lost") return `<span class="bs-ico lost">${icon("x", "icon-sm")}</span>`;
    if (s.result === "void") return `<span class="bs-ico void">${icon("rotate-ccw", "icon-sm")}</span>`;
    if (s.live && LIVE.has(s.live.status)) return `<span class="bs-ico live"><span class="dot live"></span></span>`;
    return `<span class="bs-ico wait">${icon("clock", "icon-sm")}</span>`;
  }
  function selState(s) {
    const lv = s.live;
    if (s.result === "void") return "Remboursé (match annulé ou reporté)";
    if (s.score && s.result) return `Score final ${s.score[0]}–${s.score[1]}`;
    if (!lv) return s.kickoff ? `${dateOf(s.kickoff)} ${timeOf(s.kickoff)}` : "";
    const sc = lv.score && lv.score[0] != null ? `${lv.score[0]}–${lv.score[1]}` : "";
    if (LIVE.has(lv.status)) return `<b class="text-live">En direct ${sc}${lv.minute ? ` (${lv.minute}')` : ""}</b>`;
    if (DONE.has(lv.status)) return `Terminé ${sc}`;
    if (lv.status === "POSTPONED") return "Reporté";
    return `${dateOf(lv.utc)} ${timeOf(lv.utc)}`;
  }
  const BADGE = { "Gagné": "badge-success", "Perdu": "badge-danger", "En attente": "badge-warning", "Annulé": "" };

  function renderBets() {
    const all = S.my_bets || [];
    const list = all.filter((b) => (betsFilter === "open") === (b.status === "En attente"));
    $$("#bets-filter [data-f]").forEach((b) => b.classList.toggle("active", b.dataset.f === betsFilter));
    if (!list.length) {
      $("#bets").innerHTML = `<div class="card">${UI.emptyState({ iconName: "ticket", title: betsFilter === "open" ? "Aucun pari en cours" : "Aucun pari terminé",
        text: betsFilter === "open" ? "Touchez une cote dans l'onglet Matchs pour composer un coupon." : "Vos paris réglés apparaîtront ici." })}</div>`;
      return;
    }
    $("#bets").innerHTML = list.map((b) => {
      const sels = b.selections || [];
      const won = sels.filter((s) => s.result === "won").length;
      let gainTxt;
      if (b.status === "Gagné") gainTxt = `<span class="pos">+${pts((b.gain ?? b.mise * b.cote) - b.mise)}</span>`;
      else if (b.status === "Perdu") gainTxt = `<span class="neg">−${pts(b.mise)}</span>`;
      else if (b.status === "Annulé") gainTxt = `<span class="text-subtle">Mise rendue</span>`;
      else gainTxt = `Gain possible <b>${pts(b.mise * b.cote)}</b>`;
      const body = sels.length ? sels.map((s) => `<div class="bs ${s.result || ""}">${selIcon(s)}
          <div class="grow min-w-0"><div class="bs-pick">${esc(s.label)} <span class="bs-odd">${odd(s.cote)}</span></div>
          <div class="bs-sub">${esc(s.market_name || MK[s.market] || "")} · ${esc(s.home)} – ${esc(s.away)} · ${selState(s)}</div></div></div>`).join("")
        : `<div class="bs"><span class="bs-ico wait">${icon("ticket", "icon-sm")}</span><div class="grow"><div class="bs-pick">${esc(b.choice || "")} <span class="bs-odd">${odd(b.cote)}</span></div><div class="bs-sub">${esc(b.match_name || "")}</div></div></div>`;
      return `<article class="card bet">
        <div class="bet-h"><div class="min-w-0"><div class="bet-title">${esc(b.match_name || "Pari")}</div>
          <div class="text-xs text-subtle">${esc(betDate(b.date))}${sels.length > 1 ? ` · ${won}/${sels.length} validée${won > 1 ? "s" : ""}` : ""}</div></div>
          <span class="badge ${BADGE[b.status] ?? ""}">${esc(b.status)}</span></div>
        <div class="bet-sels">${body}</div>
        <div class="bet-f"><span>Mise <b>${pts(b.mise)}</b></span><span>Cote <b>${odd(b.cote_finale || b.cote)}</b></span><span class="grow"></span><span>${gainTxt}</span></div>
      </article>`;
    }).join("");
  }

  // ------------------------------------------------------------ Bilan, joueurs
  function renderStats() {
    const s = S.stats || {};
    $("#balance").textContent = pts(S.balance || 0);
    $("#c-pending").textContent = s.pending || 0;
    $("#mini-stats").innerHTML = `
      <div><span>Réussite</span><strong>${esc(s.win_rate || "—")}</strong></div>
      <div><span>Bénéfice</span><strong class="${s.profit > 0 ? "pos" : s.profit < 0 ? "neg" : ""}">${s.profit > 0 ? "+" : ""}${fmt.number(s.profit || 0)}</strong></div>
      <div><span>En jeu</span><strong>${pts(s.in_play || 0)}</strong></div>
      <div><span>Paris</span><strong>${s.total_bets || 0} <small class="text-subtle">${s.won || 0} gagnés</small></strong></div>`;
  }
  function renderPlayers() {
    const board = S.leaderboard || [];
    const row = (u, i) => `<div class="list-item${u.name === me ? " me" : ""}"><span class="rank${i < 3 ? " r" + (i + 1) : ""}">${i + 1}</span><span class="avatar sm">${esc(fmt.initials(u.name))}</span>
      <div class="grow"><div class="title">@${esc(u.name)}${u.name === me ? " (vous)" : ""}</div><div class="text-xs text-subtle">${u.won} gagné${u.won > 1 ? "s" : ""} · ${u.lost} perdu${u.lost > 1 ? "s" : ""}${u.in_play ? ` · ${pts(u.in_play)} en jeu` : ""}</div></div>
      <span class="pts">${pts(u.points)}</span></div>`;
    $("#ranking").innerHTML = board.length > 3 ? board.slice(3).map((u, i) => row(u, i + 3)).join("") : "";
    $("#ranking").closest(".card").hidden = board.length <= 3;
    const n = Math.min(board.length, 3) || 1;
    $("#podium").style.gridTemplateColumns = `repeat(${n}, minmax(0, 1fr))`;
    $("#podium").style.maxWidth = `${n * 240}px`;
    $("#podium").innerHTML = board.slice(0, 3).map((u, i) => `<div class="step p${i + 1}"><span class="avatar">${esc(fmt.initials(u.name))}</span><div class="name">@${esc(u.name)}</div><div class="score">${pts(u.points)}${u.in_play ? ` <small>+${pts(u.in_play)} en jeu</small>` : ""}</div><div class="block">${i + 1}</div></div>`).join("")
      || `<div class="card" style="grid-column:1/-1">${UI.emptyState({ iconName: "trophy", title: "Classement vide" })}</div>`;
  }

  // ------------------------------------------------------------ Classements des compétitions
  function renderTableComps() {
    const list = S.table_comps || [];
    if (!tableComp || !list.some((c) => c.code === tableComp)) tableComp = (list.find((c) => c.code === (comp !== "all" && comp !== "live" ? comp : "FL1")) || list[0] || {}).code || null;
    $("#table-comps").innerHTML = list.map((c) => `<button class="chip${c.code === tableComp ? " active" : ""}" data-tcomp="${c.code}">${esc(c.name)}</button>`).join("");
  }
  async function loadTable(force = false) {
    renderTableComps();
    if (!tableComp) {
      $("#table").innerHTML = UI.emptyState({ iconName: "list", title: "Pas encore de classement", text: "Les classements arrivent avec les premières données." });
      $("#scorers").innerHTML = "";
      return;
    }
    const code = tableComp;
    const cached = tableCache[code];
    if (cached) renderTable(cached);
    else { $("#table").innerHTML = `<div class="card-body"><div class="skeleton" style="height:320px"></div></div>`; $("#scorers").innerHTML = ""; }
    if (!cached || force || Date.now() - cached._at > 300000) {
      try {
        const d = await api(`/api/pari/competition/${code}`, { silent: true });
        d._at = Date.now();
        tableCache[code] = d;
        if (tableComp === code) renderTable(d);
      } catch (e) { if (!cached) $("#table").innerHTML = `<div class="card-body text-sm text-subtle">${esc(e.message)}</div>`; }
    }
  }
  const FORM = { W: "V", D: "N", L: "D" };
  function renderTable(d) {
    const tables = d.tables || [];
    $("#table").innerHTML = tables.length ? tables.map((t) => `
      <div class="card-header"><div class="card-title">${icon("list")}${esc(d.name)}${t.group ? ` · ${esc(t.group.replace("GROUP_", "Groupe "))}` : ""}</div>${d.matchday && !t.group ? `<span class="text-xs text-subtle">Journée ${d.matchday}</span>` : ""}</div>
      <div class="table-wrap"><table class="table standings"><thead><tr><th class="num">#</th><th>Équipe</th><th class="num">MJ</th><th class="num hide-sm">V</th><th class="num hide-sm">N</th><th class="num hide-sm">D</th><th class="num hide-sm">Buts</th><th class="num">Diff.</th><th class="num">Pts</th><th class="hide-sm">Forme</th></tr></thead>
      <tbody>${t.rows.map((r) => `<tr><td class="num"><span class="pos-n">${r.pos}</span></td><td><span class="tm">${crest(r.team, "sm")}<span>${esc(r.team.short)}</span></span></td><td class="num">${r.mj}</td><td class="num hide-sm">${r.v}</td><td class="num hide-sm">${r.n}</td><td class="num hide-sm">${r.d}</td><td class="num hide-sm">${r.bp}:${r.bc}</td><td class="num">${r.diff > 0 ? "+" : ""}${r.diff}</td><td class="num"><b>${r.pts}</b></td>
        <td class="hide-sm">${r.form ? String(r.form).split(",").slice(-5).map((x) => `<span class="fm ${FORM[x] || "N"}">${FORM[x] || "?"}</span>`).join("") : ""}</td></tr>`).join("")}</tbody></table></div>`).join("")
      : UI.emptyState({ iconName: "list", title: "Classement indisponible", text: d.error ? d.error : "Pas de classement pour cette compétition en ce moment." });
    $("#scorers").innerHTML = `<div class="card-header"><div class="card-title">${icon("target")}Meilleurs buteurs</div></div>
      ${(d.scorers || []).length ? `<div class="list">${d.scorers.slice(0, 15).map((s, i) => `<div class="list-item"><span class="rank${i < 3 ? " r" + (i + 1) : ""}">${i + 1}</span>${crest(s.team, "sm")}<div class="grow min-w-0"><div class="title">${esc(s.name)}</div><div class="text-xs text-subtle">${esc(s.team.short)}${s.assists ? ` · ${s.assists} passe${s.assists > 1 ? "s" : ""} déc.` : ""}${s.pen ? ` · ${s.pen} penalty` : ""}</div></div><span class="pts">${s.goals}</span></div>`).join("")}</div>`
      : `<div class="card-body text-sm text-subtle">Pas encore de buteurs pour cette compétition.</div>`}`;
  }

  // ------------------------------------------------------------ Rendu global et événements
  function render() {
    renderFeed(); renderSetup(); renderStats(); renderComps(); renderDays(); renderCoupon(); renderBets(); renderPlayers();
    if (!$('[data-panel="classements"]').hidden) loadTable();
  }

  function onClick(e) {
    const t = e.target;
    const o = t.closest(".odd[data-m]");
    if (o) { e.preventDefault(); return toggle(o.dataset.m, o.dataset.mk, o.dataset.p); }
    const op = t.closest("[data-open]");
    if (op) return openMatch(op.dataset.open);
    const c = t.closest("[data-comp]");
    if (c) { comp = c.dataset.comp; localStorage.setItem("pari-comp", comp); renderComps(); renderDays(); return; }
    const rm = t.closest("[data-cp-rm]");
    if (rm) { coupon.sels = coupon.sels.filter((s) => s.match_id !== rm.dataset.cpRm); saveCoupon(); renderCoupon(); syncOddButtons(); if (detailId) renderDetail(); return; }
    const md = t.closest("[data-cp-mode]");
    if (md) { coupon.mode = md.dataset.cpMode; saveCoupon(); renderCoupon(); return; }
    const q = t.closest("[data-cp-q]");
    if (q) {
      const n = coupon.mode === "simple" && coupon.sels.length > 1 ? coupon.sels.length : 1;
      coupon.stake = q.dataset.cpQ === "max" ? Math.max(1, Math.floor((S.balance || 0) / n)) : Number(q.dataset.cpQ);
      saveCoupon(); updateSums(); return;
    }
    const cp = t.closest("[data-cp]");
    if (cp && cp.dataset.cp === "clear") { coupon.sels = []; saveCoupon(); renderCoupon(); syncOddButtons(); if (detailId) renderDetail(); return; }
    if (cp && cp.dataset.cp === "place") return place(cp);
    const tc = t.closest("[data-tcomp]");
    if (tc) { tableComp = tc.dataset.tcomp; loadTable(); return; }
    const f = t.closest("#bets-filter [data-f]");
    if (f) { betsFilter = f.dataset.f; renderBets(); }
  }
  function onInput(e) {
    const s = e.target.closest("[data-cp-stake]");
    if (s) { coupon.stake = Math.max(0, Math.floor(Number(s.value) || 0)); saveCoupon(); updateSums(s); }
  }
  // Écouteurs posés sur le contenu et les fenêtres de la page (remplacés à chaque rechargement en douceur)
  for (const root of [$("#main"), $("#page-modals")]) {
    if (!root) continue;
    root.addEventListener("click", onClick);
    root.addEventListener("input", onInput);
  }
  $("#coupon-fab").addEventListener("click", () => UI.openModal("couponModal"));
  $("#matchModal").addEventListener("modal:close", () => { detailId = null; detailData = null; });
  $("#pari-tabs").addEventListener("click", (e) => { if (e.target.closest('[data-tab="classements"]')) setTimeout(() => loadTable(), 0); });
  $("#sync").addEventListener("click", async () => {
    const btn = $("#sync");
    busy(btn, true);
    try {
      const r = await api("/api/pari/sync", { body: {} });
      toast(r.queued ? "Actualisation demandée : les données arrivent dans quelques secondes." : "Données déjà en cours d'actualisation.", "info");
      setTimeout(() => load(true), 6000);
      await load(true);
    } catch (e) { notifyError(e); }
    busy(btn, false);
  });

  renderCoupon();
  load(true);
})();
