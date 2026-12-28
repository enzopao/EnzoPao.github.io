/* Finances — comptes, opérations, opérations régulières, crédits.
   Le format des données est inchangé par rapport à la version précédente
   (comptes / transactions / abonnements / dettes) pour rester compatible. */
(function () {
  const { $, $$, api, esc, icon, fmt, toast, notifyError } = UI;

  // ------------------------------------------------------------ Données
  let data = UI.data("page-data") || {};
  if (typeof data === "string") { try { data = JSON.parse(data); } catch (_) { data = {}; } }
  ["comptes", "transactions", "abonnements", "dettes"].forEach((k) => { if (!Array.isArray(data[k])) data[k] = []; });

  const CAT_OUT = [
    ["Alimentation", "shopping-bag"], ["Abonnement", "repeat"], ["Logement", "home"], ["Auto / Véhicule", "map-pin"],
    ["Remboursement dette", "trending-down"], ["Sortie / Loisirs", "popcorn"], ["Voyage", "globe"],
    ["Informatique / Serveur", "monitor"], ["Scolarité", "pen-line"], ["Santé", "heart"], ["Autre Dépense", "package"],
  ];
  const CAT_IN = [["Salaire", "coins"], ["Remboursement", "rotate-ccw"], ["Cadeau", "gift"], ["Autre Revenu", "trending-up"]];
  const CAT_ICON = Object.fromEntries([...CAT_OUT, ...CAT_IN, ["Virement", "arrow-left-right"]]);
  const ACC_TYPES = {
    "Courant": ["landmark", "#3B82F6"], "Épargne": ["coins", "#22C55E"], "Investissement": ["trending-up", "#8B5CF6"],
    "Espèces": ["wallet", "#F59E0B"], "Ticket Resto": ["utensils", "#F97316"], "Fidélité": ["gift", "#EC4899"],
  };
  const GROUPS = [
    ["Comptes bancaires et espèces", "landmark", ["Courant", "Épargne", "Investissement", "Espèces"]],
    ["Titres-restaurant", "utensils", ["Ticket Resto"]],
    ["Cartes de fidélité", "gift", ["Fidélité"]],
  ];

  const sameId = (a, b) => String(a) === String(b);
  const num = (v) => { const n = parseFloat(v); return isNaN(n) ? 0 : n; };
  const accById = (id) => data.comptes.find((a) => sameId(a.id, id));
  const isEuro = (acc) => !acc || !acc.unit || acc.unit === "€";
  const money = (v, unit) => (!unit || unit === "€" ? fmt.currency(num(v)) : fmt.number(num(v), 0) + " " + unit);
  const signed = (v, unit) => (v > 0 ? "+" : v < 0 ? "−" : "") + money(Math.abs(v), unit);
  const trMonth = (t) => t.month || (t.date ? t.date.slice(0, 7) : "");
  const newId = () => Date.now() + Math.floor(Math.random() * 1000);

  // ------------------------------------------------------------ Dates (en UTC pour éviter les décalages)
  const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const parseDay = (s) => { const [y, m, d] = String(s).split("-").map(Number); return new Date(Date.UTC(y, (m || 1) - 1, d || 1)); };
  const dayStr = (d) => d.toISOString().slice(0, 10);
  const shiftMonth = (ym, n) => { const [y, m] = ym.split("-").map(Number); const d = new Date(Date.UTC(y, m - 1 + n, 1)); return d.toISOString().slice(0, 7); };
  const monthName = (ym, style = "long") => new Date(ym + "-15T12:00:00").toLocaleDateString("fr-FR", { month: style, year: "numeric" });
  const daysUntil = (s) => Math.round((parseDay(s) - parseDay(todayStr())) / 86400000);

  function parseFreq(f) {
    if (f === "mensuel" || !f) return [1, "mois"];
    if (f === "hebdomadaire") return [1, "semaines"];
    if (f === "annuel") return [1, "ans"];
    const [n, u] = String(f).split("_");
    return [Math.max(1, parseInt(n, 10) || 1), u || "mois"];
  }
  function freqLabel(f) {
    const [n, u] = parseFreq(f);
    if (n === 1) return { jours: "Tous les jours", semaines: "Toutes les semaines", mois: "Tous les mois", ans: "Tous les ans" }[u] || "Tous les " + u;
    return `Tous les ${n} ${u}`;
  }
  function perMonth(sub) {
    const [n, u] = parseFreq(sub.frequency);
    const factor = { jours: 30.44, semaines: 4.345, mois: 1, ans: 1 / 12 }[u] || 1;
    return (num(sub.amount) * factor) / n;
  }
  function advance(d, f) {
    const [n, u] = parseFreq(f);
    if (u === "jours") d.setUTCDate(d.getUTCDate() + n);
    else if (u === "semaines") d.setUTCDate(d.getUTCDate() + 7 * n);
    else if (u === "ans") d.setUTCFullYear(d.getUTCFullYear() + n);
    else d.setUTCMonth(d.getUTCMonth() + n);
  }

  // ------------------------------------------------------------ Écritures comptables
  /** Applique (sign = 1) ou annule (sign = -1) l'effet d'une opération sur les soldes. */
  function applyTr(tr, sign) {
    const amount = num(tr.amount) * sign;
    const src = accById(tr.accountId);
    if (tr.type === "Virement") {
      const dst = accById(tr.targetAccountId);
      if (src) src.balance = num(src.balance) - amount;
      if (dst) dst.balance = num(dst.balance) + amount;
      return;
    }
    if (src) src.balance = num(src.balance) + (tr.type === "Entrée" ? amount : -amount);
    if (tr.debtId) {
      const debt = data.dettes.find((d) => sameId(d.id, tr.debtId));
      if (debt) debt.remainingAmount = num(debt.remainingAmount) - amount;
    }
  }

  /** Enregistre les échéances passées des opérations régulières. */
  function runSubscriptions() {
    const today = parseDay(todayStr());
    let changed = false;
    data.abonnements.forEach((sub) => {
      if (sub.status === "resilie" || !sub.nextDate) return;
      const next = parseDay(sub.nextDate);
      let guard = 0;
      while (next <= today && guard++ < 500) {
        const type = sub.type || "Sortie";
        const tr = {
          id: newId(), month: dayStr(next).slice(0, 7), date: dayStr(next), type, amount: num(sub.amount),
          title: (type === "Entrée" ? "Revenu régulier : " : type === "Virement" ? "Virement permanent : " : "Abonnement : ") + sub.name,
          category: type === "Entrée" ? "Salaire" : type === "Virement" ? "Virement" : "Abonnement",
          accountId: sub.accountId, targetAccountId: type === "Virement" ? sub.targetAccountId : null,
        };
        data.transactions.push(tr);
        applyTr(tr, 1);
        advance(next, sub.frequency);
        sub.nextDate = dayStr(next);
        changed = true;
      }
    });
    return changed;
  }

  /** Applique une modification, sauvegarde, et annule localement si le serveur refuse. */
  async function commit(mutate, message) {
    const snapshot = JSON.stringify(data);
    try {
      if (mutate() === false) return false;
      await api("/api/finance/save", { body: data });
      if (message) toast(message);
      renderAll();
      return true;
    } catch (e) {
      data = JSON.parse(snapshot);
      notifyError(e);
      renderAll();
      return false;
    }
  }

  // ------------------------------------------------------------ Mois sélectionné
  let month = todayStr().slice(0, 7);
  function setMonth(ym) {
    month = ym;
    $("#month").value = ym;
    $("#month-text").textContent = monthName(ym);
    renderAll();
  }
  $("#month-prev").addEventListener("click", () => setMonth(shiftMonth(month, -1)));
  $("#month-next").addEventListener("click", () => setMonth(shiftMonth(month, 1)));
  $("#month").addEventListener("change", (e) => e.target.value && setMonth(e.target.value));

  // ------------------------------------------------------------ Calculs
  function monthTotals(ym) {
    let inc = 0, out = 0;
    const cats = {};
    data.transactions.forEach((t) => {
      if (trMonth(t) !== ym || t.type === "Virement" || !isEuro(accById(t.accountId))) return;
      if (t.type === "Entrée") inc += num(t.amount);
      else { out += num(t.amount); cats[t.category || "Autre Dépense"] = (cats[t.category || "Autre Dépense"] || 0) + num(t.amount); }
    });
    return { inc, out, net: inc - out, cats };
  }
  const totalAssets = () => data.comptes.reduce((s, a) => s + (isEuro(a) ? num(a.balance) : 0), 0);
  const totalDebts = () => data.dettes.reduce((s, d) => s + Math.max(0, num(d.remainingAmount)), 0);

  function upcomingFor(acc, ym) {
    let delta = 0;
    data.abonnements.forEach((s) => {
      if (s.status === "resilie" || !s.nextDate || !s.nextDate.startsWith(ym)) return;
      const type = s.type || "Sortie";
      if (type === "Virement") {
        if (sameId(s.accountId, acc.id)) delta -= num(s.amount);
        if (sameId(s.targetAccountId, acc.id)) delta += num(s.amount);
      } else if (sameId(s.accountId, acc.id)) delta += type === "Entrée" ? num(s.amount) : -num(s.amount);
    });
    return delta;
  }

  // ------------------------------------------------------------ Synthèse
  let assetsChart = null, annualChart = null;

  function renderDash() {
    const assets = totalAssets(), debts = totalDebts(), net = assets - debts;
    const m = monthTotals(month);
    const debtTotal = data.dettes.reduce((s, d) => s + num(d.totalAmount), 0);

    $("#k-net").textContent = money(net);
    $("#k-net").closest(".stat").classList.toggle("negative", net < 0);
    $("#k-net-meta").innerHTML = m.inc || m.out
      ? `<span class="trend ${m.net >= 0 ? "up" : "down"}">${icon(m.net >= 0 ? "arrow-up-right" : "arrow-down-right")}${signed(m.net)}</span> en ${esc(monthName(month, "long").split(" ")[0])}`
      : "Aucune opération ce mois-ci";
    $("#k-assets").textContent = money(assets);
    $("#k-assets-meta").textContent = `${data.comptes.length} compte${data.comptes.length > 1 ? "s" : ""}`;
    $("#k-debts").textContent = money(debts);
    $("#k-debts-meta").textContent = debtTotal ? `${fmt.percent(((debtTotal - debts) / debtTotal) * 100)} déjà remboursé` : "Aucun crédit en cours";
    $("#k-save").textContent = signed(m.net);
    $("#k-save").className = "stat-value amount " + (m.net > 0 ? "pos" : m.net < 0 ? "neg" : "");
    $("#k-save-meta").textContent = m.inc ? `Taux d'épargne : ${fmt.percent((m.net / m.inc) * 100, 1)}` : "Aucun revenu enregistré";

    // Bilan du mois
    $("#month-title").textContent = "Bilan de " + monthName(month);
    $("#m-in").textContent = "+" + money(m.inc);
    $("#m-out").textContent = "−" + money(m.out);
    $("#m-net").textContent = signed(m.net);
    $("#m-net").className = "amount " + (m.net >= 0 ? "pos" : "neg");
    const max = Math.max(m.inc + m.out, 1);
    $("#m-bar-in").style.width = (m.inc / max) * 100 + "%";
    $("#m-bar-out").style.width = (m.out / max) * 100 + "%";
    const top = Object.entries(m.cats).sort((a, b) => b[1] - a[1])[0];
    let insight;
    if (!m.inc && !m.out) insight = "Aucune opération sur ce mois. Ajoutez vos dépenses et revenus pour obtenir une analyse.";
    else {
      const rate = m.inc ? (m.net / m.inc) * 100 : 0;
      insight = m.net > 0 ? `Bonne gestion : vous avez mis de côté <strong>${fmt.percent(rate, 1)}</strong> de vos revenus.`
        : m.net < 0 ? `Mois déficitaire de <strong>${money(-m.net)}</strong>. Vérifiez vos dépenses non essentielles.`
          : "Vous êtes exactement à l'équilibre ce mois-ci.";
      if (top) insight += ` Premier poste de dépense : <strong>${esc(top[0])}</strong> (${money(top[1])}).`;
    }
    $("#m-insight").innerHTML = icon("sparkles") + `<div>${insight}</div>`;

    // Répartition
    const cats = Object.entries(m.cats).sort((a, b) => b[1] - a[1]);
    $("#cat-desc").textContent = monthName(month);
    $("#cat-split").innerHTML = cats.length
      ? cats.slice(0, 6).map(([c, v]) => `<div class="cat-row"><span class="ftag out">${icon(CAT_ICON[c] || "package")}</span>
          <span class="name">${esc(c)}</span><span class="val amount">${money(v)} <span class="text-subtle text-xs">${fmt.percent((v / m.out) * 100)}</span></span>
          <div class="progress danger"><span style="width:${(v / cats[0][1]) * 100}%"></span></div></div>`).join("")
      : UI.emptyState({ iconName: "pie-chart", title: "Aucune dépense", text: "Les dépenses du mois s'afficheront ici par catégorie." });

    // Échéances
    const next = data.abonnements.filter((s) => s.status !== "resilie" && s.nextDate).sort((a, b) => a.nextDate.localeCompare(b.nextDate)).slice(0, 5);
    $("#upcoming").innerHTML = next.length ? next.map(subRow).join("")
      : UI.emptyState({ iconName: "calendar", title: "Aucune échéance", text: "Ajoutez vos abonnements, salaires et virements permanents.", actionHtml: `<button class="btn btn-sm" data-new="sub">${icon("plus", "icon-sm")}Opération régulière</button>` });

    renderAssetsChart(assets);
  }

  function renderAssetsChart(assets) {
    if (!window.Chart) return;
    const now = todayStr().slice(0, 7);
    const months = Array.from({ length: 6 }, (_, i) => shiftMonth(now, i - 5));
    const values = [];
    let running = assets;
    for (let i = months.length - 1; i >= 0; i--) {
      values.unshift(Math.round(running * 100) / 100);
      const t = monthTotals(months[i]);
      running = running - t.inc + t.out;
    }
    const c = UI.chartColors();
    const ctx = $("#assets-chart").getContext("2d");
    const grad = ctx.createLinearGradient(0, 0, 0, 260);
    grad.addColorStop(0, "rgba(34,197,94,0.28)");
    grad.addColorStop(1, "rgba(34,197,94,0)");
    if (assetsChart) assetsChart.destroy();
    assetsChart = new Chart(ctx, {
      type: "line",
      data: {
        labels: months.map((m) => new Date(m + "-15T12:00:00").toLocaleDateString("fr-FR", { month: "short" })),
        datasets: [{ data: values, borderColor: c.success, backgroundColor: grad, fill: true, tension: 0.35, borderWidth: 2.5, pointRadius: 3, pointHoverRadius: 5, pointBackgroundColor: c.success }],
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: (i) => money(i.parsed.y) } } },
        scales: { y: { ticks: { callback: (v) => fmt.number(v) + " €" } }, x: { grid: { display: false } } },
      },
    });
  }

  // ------------------------------------------------------------ Opérations
  let accFilter = "all";
  function describe(tr, viewAcc) {
    if (tr.type === "Virement") {
      const src = accById(tr.accountId), dst = accById(tr.targetAccountId);
      const incoming = viewAcc && sameId(tr.targetAccountId, viewAcc);
      return {
        title: viewAcc ? (incoming ? `Virement depuis ${src ? src.name : "?"}` : `Virement vers ${dst ? dst.name : "?"}`) : "Virement interne",
        sub: tr.title || `${src ? src.name : "?"} → ${dst ? dst.name : "?"}`,
        cls: "tr", ico: "arrow-left-right", sign: viewAcc ? (incoming ? 1 : -1) : 0, unit: (src || {}).unit,
      };
    }
    const debt = tr.debtId ? data.dettes.find((d) => sameId(d.id, tr.debtId)) : null;
    return {
      title: tr.category || (tr.type === "Entrée" ? "Revenu" : "Dépense"),
      sub: [tr.title, debt ? "Remboursement : " + debt.name : ""].filter(Boolean).join(" · "),
      cls: tr.type === "Entrée" ? "in" : "out", ico: CAT_ICON[tr.category] || (tr.type === "Entrée" ? "trending-up" : "package"),
      sign: tr.type === "Entrée" ? 1 : -1, unit: (accById(tr.accountId) || {}).unit,
    };
  }

  function renderTransactions() {
    const chips = [`<button class="chip${accFilter === "all" ? " active" : ""}" data-acc="all">Tous les comptes</button>`]
      .concat(data.comptes.map((a) => `<button class="chip${sameId(accFilter, a.id) ? " active" : ""}" data-acc="${esc(a.id)}">${esc(a.name)}</button>`));
    $("#tr-accounts").innerHTML = data.comptes.length > 1 ? chips.join("") : "";

    const card = $("#tr-card");
    if (!data.comptes.length) {
      card.innerHTML = UI.emptyState({ iconName: "landmark", title: "Commencez par créer un compte", text: "Vos opérations sont rattachées à un compte bancaire, une carte ou des espèces.", actionHtml: `<button class="btn btn-primary btn-sm" data-new="acc">${icon("plus", "icon-sm")}Créer un compte</button>` });
      return;
    }
    const q = $("#tr-search").value.trim().toLowerCase();
    const view = accFilter === "all" ? null : accFilter;
    const rows = data.transactions
      .filter((t) => trMonth(t) === month)
      .filter((t) => !view || sameId(t.accountId, view) || (t.type === "Virement" && sameId(t.targetAccountId, view)))
      .filter((t) => !q || [t.title, t.category, (accById(t.accountId) || {}).name].join(" ").toLowerCase().includes(q))
      .sort((a, b) => (b.date || "").localeCompare(a.date || "") || num(b.id) - num(a.id));

    if (!rows.length) {
      card.innerHTML = UI.emptyState({ iconName: "receipt", title: q ? "Aucun résultat" : "Aucune opération ce mois-ci", text: q ? "Essayez un autre terme." : "Déclarez vos dépenses et revenus pour suivre votre budget.", actionHtml: q ? "" : `<button class="btn btn-primary btn-sm" data-new="tr">${icon("plus", "icon-sm")}Nouvelle opération</button>` });
      return;
    }
    let inc = 0, out = 0;
    const showDate = rows.some((t) => t.date);
    const body = rows.map((t) => {
      const d = describe(t, view);
      const acc = accById(t.accountId);
      if (isEuro(acc) && t.type !== "Virement") t.type === "Entrée" ? (inc += num(t.amount)) : (out += num(t.amount));
      const amt = d.sign === 0 ? money(t.amount, d.unit) : signed(d.sign * num(t.amount), d.unit);
      return `<tr data-tr="${esc(t.id)}">
        <td><div class="desc"><span class="ftag ${d.cls}">${icon(d.ico)}</span><div style="min-width:0"><div class="t">${esc(d.title)}</div>${d.sub ? `<div class="s">${esc(d.sub)}</div>` : ""}</div></div></td>
        <td class="muted col-acc">${esc(acc ? acc.name : "—")}</td>
        ${showDate ? `<td class="muted nowrap">${t.date ? fmt.date(t.date, { day: "2-digit", month: "short" }) : "—"}</td>` : ""}
        <td class="num amount ${d.sign > 0 ? "pos" : d.sign < 0 ? "neg" : ""}">${amt}</td>
      </tr>`;
    }).join("");
    card.innerHTML = `<div class="table-wrap"><table class="table tr-table">
      <thead><tr><th>Opération</th><th class="col-acc">Compte</th>${showDate ? "<th>Date</th>" : ""}<th class="num">Montant</th></tr></thead><tbody>${body}</tbody></table></div>
      <div class="tr-summary"><span>${rows.length} opération${rows.length > 1 ? "s" : ""}</span><span>Entrées<strong class="amount pos">+${money(inc)}</strong></span><span>Sorties<strong class="amount neg">−${money(out)}</strong></span></div>`;
  }
  $("#tr-search").addEventListener("input", UI.debounce(renderTransactions, 120));
  $("#tr-accounts").addEventListener("click", (e) => { const b = e.target.closest("[data-acc]"); if (b) { accFilter = b.dataset.acc; renderTransactions(); } });
  $("#tr-card").addEventListener("click", (e) => { const r = e.target.closest("[data-tr]"); if (r) openTr(data.transactions.find((t) => sameId(t.id, r.dataset.tr))); });

  // ------------------------------------------------------------ Opérations régulières
  function subRow(s) {
    const type = s.type || "Sortie";
    const acc = accById(s.accountId), dst = accById(s.targetAccountId);
    const stopped = s.status === "resilie";
    const days = s.nextDate ? daysUntil(s.nextDate) : null;
    const d = s.nextDate ? parseDay(s.nextDate) : null;
    const when = stopped ? "Arrêtée" : days === 0 ? "Aujourd'hui" : days === 1 ? "Demain" : days > 1 ? `Dans ${days} jours` : "";
    const meta = [type === "Entrée" ? "Revenu" : type === "Virement" ? "Virement" : "Prélèvement", freqLabel(s.frequency),
      type === "Virement" ? `${acc ? acc.name : "?"} → ${dst ? dst.name : "?"}` : acc ? acc.name : "?"].join(" · ");
    const sign = type === "Entrée" ? 1 : type === "Virement" ? 0 : -1;
    const chip = d && !stopped
      ? `<div class="date-chip${days <= 3 && sign < 0 ? " soon" : ""}"><div class="m">${d.toLocaleDateString("fr-FR", { month: "short", timeZone: "UTC" }).replace(".", "")}</div><div class="d">${d.getUTCDate()}</div></div>`
      : `<span class="ftag">${icon("pause")}</span>`;
    return `<div class="list-item clickable${stopped ? " stopped" : ""}" data-sub="${esc(s.id)}">${chip}
      <div class="grow"><div class="title">${esc(s.name)}</div><div class="sub">${esc(meta)}</div></div>
      <div style="text-align:right"><div class="amount ${sign > 0 ? "pos" : sign < 0 ? "neg" : ""}" style="font-weight:600">${sign === 0 ? money(s.amount, (acc || {}).unit) : signed(sign * num(s.amount), (acc || {}).unit)}</div><div class="when">${when}</div></div></div>`;
  }

  function renderSubs() {
    const active = data.abonnements.filter((s) => s.status !== "resilie").sort((a, b) => (a.nextDate || "").localeCompare(b.nextDate || ""));
    const stopped = data.abonnements.filter((s) => s.status === "resilie");
    const sum = (type) => active.filter((s) => (s.type || "Sortie") === type).reduce((t, s) => t + perMonth(s), 0);
    $("#s-in").textContent = "+" + money(sum("Entrée"));
    $("#s-out").textContent = "−" + money(sum("Sortie"));
    $("#s-tr").textContent = money(sum("Virement"));
    $("#subs-list").innerHTML = active.length ? active.map(subRow).join("")
      : UI.emptyState({ iconName: "repeat", title: "Aucune opération régulière", text: "Loyer, salaire, abonnements : elles seront enregistrées automatiquement à chaque échéance.", actionHtml: `<button class="btn btn-primary btn-sm" data-new="sub">${icon("plus", "icon-sm")}Ajouter</button>` });
    $("#subs-stopped-card").hidden = !stopped.length;
    $("#subs-stopped").innerHTML = stopped.map(subRow).join("");
  }
  document.addEventListener("click", (e) => { const r = e.target.closest("[data-sub]"); if (r) openSub(data.abonnements.find((s) => sameId(s.id, r.dataset.sub))); });

  // ------------------------------------------------------------ Crédits
  function renderDebts() {
    $("#debts-list").innerHTML = data.dettes.length ? data.dettes.map((d) => {
      const total = num(d.totalAmount), rest = Math.max(0, num(d.remainingAmount)), paid = total - rest;
      const pct = total > 0 ? Math.min(100, Math.max(0, (paid / total) * 100)) : 0;
      return `<div class="card interactive debt-card" data-debt="${esc(d.id)}">
        <div class="top"><div class="row"><span class="ftag out">${icon("credit-card")}</span><strong>${esc(d.name)}</strong></div>
          <span class="badge ${pct >= 100 ? "badge-success" : "badge-accent"}">${fmt.percent(pct)} remboursé</span></div>
        <div class="remaining amount">${money(rest)} <span class="text-sm text-subtle" style="font-weight:400">restants</span></div>
        <div class="progress success"><span style="width:${pct}%"></span></div>
        <div class="meta"><span>Remboursé : ${money(paid)}</span><span>Emprunté : ${money(total)}</span></div>
      </div>`;
    }).join("") : `<div class="card" style="grid-column:1/-1">${UI.emptyState({ iconName: "credit-card", title: "Aucun crédit en cours", text: "Suivez vos prêts bancaires ou l'argent prêté par vos proches. Le reste dû est déduit de votre patrimoine.", actionHtml: `<button class="btn btn-primary btn-sm" data-new="debt">${icon("plus", "icon-sm")}Ajouter un crédit</button>` })}</div>`;
  }
  $("#debts-list").addEventListener("click", (e) => { const c = e.target.closest("[data-debt]"); if (c) openDebt(data.dettes.find((d) => sameId(d.id, c.dataset.debt))); });

  // ------------------------------------------------------------ Comptes
  function renderAccounts() {
    const host = $("#accounts-list");
    if (!data.comptes.length) {
      host.innerHTML = `<div class="card">${UI.emptyState({ iconName: "landmark", title: "Aucun compte", text: "Ajoutez vos comptes bancaires, livrets, espèces ou cartes de fidélité.", actionHtml: `<button class="btn btn-primary btn-sm" data-new="acc">${icon("plus", "icon-sm")}Créer un compte</button>` })}</div>`;
      return;
    }
    host.innerHTML = GROUPS.map(([title, ic, types]) => {
      const accs = data.comptes.filter((a) => types.includes(a.type));
      if (!accs.length) return "";
      const total = accs.filter(isEuro).reduce((s, a) => s + num(a.balance), 0);
      return `<div class="acc-group"><div class="acc-group-head"><h3>${icon(ic)}${esc(title)}</h3>${accs.some(isEuro) ? `<span class="text-sm text-muted">Total <strong class="amount">${money(total)}</strong></span>` : ""}</div>
        <div class="acc-grid">${accs.map((a) => {
          const [aic, tone] = ACC_TYPES[a.type] || ["wallet", "#6384FF"];
          const delta = upcomingFor(a, month);
          const card = a.cardNumber ? String(a.cardNumber) : "";
          const masked = card.length > 4 ? "•••• " + card.slice(-4) : card;
          return `<div class="card interactive acc-card" data-acc-edit="${esc(a.id)}" style="--acc-tone:${tone}">
            <div class="head"><div><div class="name">${esc(a.name)}</div><div class="text-xs text-subtle mt-1">${esc(a.type)}</div></div>
              <span class="ftag" style="background:color-mix(in srgb, ${tone} 16%, transparent);color:${tone}">${icon(aic)}</span></div>
            <div class="balance${num(a.balance) < 0 ? " amount neg" : ""}">${money(a.balance, a.unit)}</div>
            <div class="foot"><span class="mono">${esc(masked) || "&nbsp;"}</span>${delta ? `<span>Fin de mois : <strong>${money(num(a.balance) + delta, a.unit)}</strong></span>` : ""}</div>
          </div>`;
        }).join("")}</div></div>`;
    }).join("");
  }
  $("#accounts-list").addEventListener("click", (e) => { const c = e.target.closest("[data-acc-edit]"); if (c) openAcc(accById(c.dataset.accEdit)); });

  // ------------------------------------------------------------ Formulaires
  function fillAccounts(sel, value) {
    sel.innerHTML = data.comptes.map((a) => `<option value="${esc(a.id)}">${esc(a.name)} · ${esc(money(a.balance, a.unit))}</option>`).join("");
    if (value !== undefined && value !== null) sel.value = String(value);
  }
  function segValue(seg) { return ($(".active", seg) || {}).dataset?.type || "Sortie"; }
  function setSeg(seg, type) { $$("[data-type]", seg).forEach((b) => b.classList.toggle("active", b.dataset.type === type)); }
  function needAccount() {
    if (data.comptes.length) return true;
    toast("Créez d'abord un compte.", "warning");
    openAcc();
    return false;
  }

  // Opération
  function syncTrForm() {
    const type = segValue($("#tr-type"));
    $$('#trModal [data-for="cat"]').forEach((f) => (f.hidden = type === "Virement"));
    $('#trModal [data-for="transfer"]').hidden = type !== "Virement";
    $('#trModal [data-for="debt"]').hidden = type !== "Sortie" || !data.dettes.length;
    $("#tr-account-label").textContent = type === "Virement" ? "Depuis le compte" : "Compte";
    const cats = type === "Entrée" ? CAT_IN : CAT_OUT;
    const cur = $("#tr-category").value;
    $("#tr-category").innerHTML = cats.map(([c]) => `<option>${esc(c)}</option>`).join("");
    if (cats.some(([c]) => c === cur)) $("#tr-category").value = cur;
  }
  $("#tr-type").addEventListener("click", (e) => { const b = e.target.closest("[data-type]"); if (b) { setSeg($("#tr-type"), b.dataset.type); syncTrForm(); } });

  function openTr(tr) {
    if (!needAccount()) return;
    $("#tr-form").reset();
    $("#tr-id").value = tr ? tr.id : "";
    setSeg($("#tr-type"), tr ? tr.type : "Sortie");
    fillAccounts($("#tr-account"), tr ? tr.accountId : accFilter !== "all" ? accFilter : undefined);
    fillAccounts($("#tr-target"), tr ? tr.targetAccountId : undefined);
    $("#tr-debt").innerHTML = `<option value="">Aucun</option>` + data.dettes.map((d) => `<option value="${esc(d.id)}">${esc(d.name)} · reste ${esc(money(d.remainingAmount))}</option>`).join("");
    syncTrForm();
    $("#tr-month").value = tr ? trMonth(tr) || month : month;
    if (tr) {
      $("#tr-amount").value = tr.amount;
      $("#tr-title").value = tr.title || "";
      if (tr.category && tr.type !== "Virement") $("#tr-category").value = tr.category === "Remboursement dette" ? "Remboursement dette" : tr.category;
      $("#tr-debt").value = tr.debtId || "";
    }
    $("#trModal-title").textContent = tr ? "Modifier l'opération" : "Nouvelle opération";
    $("#tr-delete").hidden = !tr;
    UI.openModal("trModal");
    setTimeout(() => $("#tr-amount").focus(), 60);
  }

  $("#tr-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = $("#tr-id").value;
    const type = segValue($("#tr-type"));
    const accountId = Number($("#tr-account").value);
    const amount = num($("#tr-amount").value);
    if (amount <= 0) return toast("Le montant doit être positif.", "warning");
    const tr = { id: id ? Number(id) : newId(), title: $("#tr-title").value.trim(), month: $("#tr-month").value, type, amount, accountId, targetAccountId: null, debtId: null, category: "" };
    if (type === "Virement") {
      tr.targetAccountId = Number($("#tr-target").value);
      tr.category = "Virement";
      tr.title = "";
      if (tr.targetAccountId === accountId) return toast("Choisissez deux comptes différents.", "warning");
    } else {
      tr.category = $("#tr-category").value;
      if (type === "Sortie" && $("#tr-debt").value) { tr.debtId = Number($("#tr-debt").value); tr.category = "Remboursement dette"; }
    }
    const ok = await commit(() => {
      if (id) {
        const idx = data.transactions.findIndex((t) => sameId(t.id, id));
        if (idx > -1) {
          const old = data.transactions[idx];
          if (old.date) tr.date = old.date;
          applyTr(old, -1);
          data.transactions[idx] = tr;
        }
      } else data.transactions.push(tr);
      applyTr(tr, 1);
    }, id ? "Opération modifiée." : "Opération enregistrée.");
    if (ok) UI.closeModal("trModal");
  });

  $("#tr-delete").addEventListener("click", async () => {
    const id = $("#tr-id").value;
    if (!(await UI.confirm({ title: "Supprimer cette opération ?", message: "Les soldes concernés seront recalculés.", confirmText: "Supprimer", danger: true }))) return;
    const ok = await commit(() => {
      const tr = data.transactions.find((t) => sameId(t.id, id));
      if (tr) applyTr(tr, -1);
      data.transactions = data.transactions.filter((t) => !sameId(t.id, id));
    }, "Opération supprimée.");
    if (ok) UI.closeModal("trModal");
  });

  // Opération régulière
  function syncSubForm() {
    const type = segValue($("#sub-type"));
    $('#subModal [data-for="transfer"]').hidden = type !== "Virement";
    $("#sub-account-label").textContent = type === "Virement" ? "Depuis le compte" : type === "Entrée" ? "Versé sur le compte" : "Prélevé sur le compte";
  }
  $("#sub-type").addEventListener("click", (e) => { const b = e.target.closest("[data-type]"); if (b) { setSeg($("#sub-type"), b.dataset.type); syncSubForm(); } });

  function openSub(sub) {
    if (!sub && !needAccount()) return;
    $("#sub-form").reset();
    $("#sub-id").value = sub ? sub.id : "";
    setSeg($("#sub-type"), sub ? sub.type || "Sortie" : "Sortie");
    fillAccounts($("#sub-account"), sub ? sub.accountId : undefined);
    fillAccounts($("#sub-target"), sub ? sub.targetAccountId : undefined);
    const [n, u] = parseFreq(sub ? sub.frequency : "1_mois");
    $("#sub-interval").value = n;
    $("#sub-unit").value = u;
    $("#sub-next").value = sub ? sub.nextDate : todayStr();
    if (sub) { $("#sub-name").value = sub.name; $("#sub-amount").value = sub.amount; }
    syncSubForm();
    const stopped = sub && sub.status === "resilie";
    $("#subModal-title").textContent = sub ? "Modifier l'opération régulière" : "Nouvelle opération régulière";
    $("#sub-delete").hidden = !sub;
    $("#sub-toggle").hidden = !sub;
    $("#sub-toggle").innerHTML = stopped ? icon("play", "icon-sm") + "Réactiver" : icon("pause", "icon-sm") + "Arrêter";
    UI.openModal("subModal");
  }

  function readSub(existing) {
    const type = segValue($("#sub-type"));
    const sub = {
      id: existing ? existing.id : newId(), type, name: $("#sub-name").value.trim(), amount: num($("#sub-amount").value),
      frequency: `${Math.max(1, parseInt($("#sub-interval").value, 10) || 1)}_${$("#sub-unit").value}`,
      nextDate: $("#sub-next").value, accountId: Number($("#sub-account").value),
      targetAccountId: type === "Virement" ? Number($("#sub-target").value) : null,
      status: existing ? existing.status || "active" : "active",
    };
    if (!sub.name || sub.amount <= 0 || !sub.nextDate) { toast("Complétez le nom, le montant et l'échéance.", "warning"); return null; }
    if (type === "Virement" && sub.accountId === sub.targetAccountId) { toast("Choisissez deux comptes différents.", "warning"); return null; }
    return sub;
  }

  $("#sub-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = $("#sub-id").value;
    const existing = id ? data.abonnements.find((s) => sameId(s.id, id)) : null;
    const sub = readSub(existing);
    if (!sub) return;
    const ok = await commit(() => {
      if (existing) data.abonnements[data.abonnements.indexOf(existing)] = sub;
      else data.abonnements.push(sub);
      runSubscriptions();
    }, existing ? "Opération régulière modifiée." : "Opération régulière ajoutée.");
    if (ok) UI.closeModal("subModal");
  });

  $("#sub-toggle").addEventListener("click", async () => {
    const existing = data.abonnements.find((s) => sameId(s.id, $("#sub-id").value));
    if (!existing) return;
    const reactivate = existing.status === "resilie";
    const sub = reactivate ? readSub(existing) : existing;
    if (!sub) return;
    const ok = await commit(() => {
      sub.status = reactivate ? "active" : "resilie";
      data.abonnements[data.abonnements.indexOf(existing)] = sub;
      if (reactivate) runSubscriptions();
    }, reactivate ? "Opération réactivée." : "Opération arrêtée.");
    if (ok) UI.closeModal("subModal");
  });

  $("#sub-delete").addEventListener("click", async () => {
    const id = $("#sub-id").value;
    if (!(await UI.confirm({ title: "Supprimer cette opération régulière ?", message: "Les écritures déjà passées restent dans l'historique.", confirmText: "Supprimer", danger: true }))) return;
    const ok = await commit(() => { data.abonnements = data.abonnements.filter((s) => !sameId(s.id, id)); }, "Opération régulière supprimée.");
    if (ok) UI.closeModal("subModal");
  });

  // Compte
  function openAcc(acc) {
    $("#acc-form").reset();
    $("#acc-id").value = acc ? acc.id : "";
    if (acc) {
      $("#acc-name").value = acc.name; $("#acc-type").value = acc.type; $("#acc-unit").value = acc.unit || "€";
      $("#acc-balance").value = acc.balance; $("#acc-card").value = acc.cardNumber || "";
    }
    $("#accModal-title").textContent = acc ? "Modifier le compte" : "Nouveau compte";
    $("#acc-delete").hidden = !acc;
    UI.openModal("accModal");
    setTimeout(() => $("#acc-name").focus(), 60);
  }
  $("#acc-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = $("#acc-id").value;
    const acc = { id: id ? Number(id) : newId(), name: $("#acc-name").value.trim(), type: $("#acc-type").value, balance: num($("#acc-balance").value), unit: $("#acc-unit").value, cardNumber: $("#acc-card").value.trim() };
    const ok = await commit(() => {
      const idx = data.comptes.findIndex((a) => sameId(a.id, id));
      if (id && idx > -1) data.comptes[idx] = acc; else data.comptes.push(acc);
    }, id ? "Compte modifié." : "Compte créé.");
    if (ok) UI.closeModal("accModal");
  });
  $("#acc-delete").addEventListener("click", async () => {
    const id = $("#acc-id").value;
    if (!(await UI.confirm({ title: "Supprimer ce compte ?", message: "Toutes les opérations et opérations régulières liées à ce compte seront aussi supprimées.", confirmText: "Supprimer", danger: true }))) return;
    const ok = await commit(() => {
      data.comptes = data.comptes.filter((a) => !sameId(a.id, id));
      data.transactions = data.transactions.filter((t) => !sameId(t.accountId, id) && !sameId(t.targetAccountId, id));
      data.abonnements = data.abonnements.filter((s) => !sameId(s.accountId, id) && !sameId(s.targetAccountId, id));
      if (sameId(accFilter, id)) accFilter = "all";
    }, "Compte supprimé.");
    if (ok) UI.closeModal("accModal");
  });

  // Crédit
  function openDebt(debt) {
    $("#debt-form").reset();
    $("#debt-id").value = debt ? debt.id : "";
    if (debt) { $("#debt-name").value = debt.name; $("#debt-total").value = debt.totalAmount; $("#debt-remaining").value = debt.remainingAmount; }
    $("#debtModal-title").textContent = debt ? "Modifier le crédit" : "Nouveau crédit";
    $("#debt-delete").hidden = !debt;
    UI.openModal("debtModal");
    setTimeout(() => $("#debt-name").focus(), 60);
  }
  $("#debt-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const id = $("#debt-id").value;
    const debt = { id: id ? Number(id) : newId(), name: $("#debt-name").value.trim(), totalAmount: num($("#debt-total").value), remainingAmount: num($("#debt-remaining").value) };
    const ok = await commit(() => {
      const idx = data.dettes.findIndex((d) => sameId(d.id, id));
      if (id && idx > -1) data.dettes[idx] = debt; else data.dettes.push(debt);
    }, id ? "Crédit modifié." : "Crédit ajouté.");
    if (ok) UI.closeModal("debtModal");
  });
  $("#debt-delete").addEventListener("click", async () => {
    const id = $("#debt-id").value;
    if (!(await UI.confirm({ title: "Supprimer ce crédit ?", message: "Il ne sera plus déduit de votre patrimoine.", confirmText: "Supprimer", danger: true }))) return;
    const ok = await commit(() => { data.dettes = data.dettes.filter((d) => !sameId(d.id, id)); }, "Crédit supprimé.");
    if (ok) UI.closeModal("debtModal");
  });

  // Boutons « Ajouter » (menu, états vides)
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-new]");
    if (!b) return;
    ({ tr: () => openTr(), sub: () => openSub(), acc: () => openAcc(), debt: () => openDebt() })[b.dataset.new]();
  });

  // ------------------------------------------------------------ Bilan annuel
  function openAnnual() {
    const years = new Set(data.transactions.map((t) => trMonth(t).slice(0, 4)).filter((y) => y.length === 4));
    const now = new Date();
    years.add(String(now.getFullYear()));
    const def = now.getMonth() === 0 && years.has(String(now.getFullYear() - 1)) ? now.getFullYear() - 1 : now.getFullYear();
    $("#annual-year").innerHTML = [...years].sort().reverse().map((y) => `<option value="${y}"${String(def) === y ? " selected" : ""}>${y}</option>`).join("");
    UI.openModal("annualModal");
    setTimeout(renderAnnual, 30);
  }
  function renderAnnual() {
    const y = $("#annual-year").value;
    const months = Array.from({ length: 12 }, (_, i) => `${y}-${String(i + 1).padStart(2, "0")}`);
    const per = months.map(monthTotals);
    const inc = per.reduce((s, m) => s + m.inc, 0), out = per.reduce((s, m) => s + m.out, 0), net = inc - out;
    $("#a-in").textContent = "+" + money(inc);
    $("#a-out").textContent = "−" + money(out);
    $("#a-net").textContent = signed(net);
    $("#a-net").className = "amount " + (net >= 0 ? "pos" : "neg");
    let txt;
    if (!inc && !out) txt = "Aucune opération enregistrée pour cette année.";
    else {
      const rate = inc ? (net / inc) * 100 : 0;
      txt = net > 0 ? (rate >= 20 ? `Excellente année : <strong>${fmt.percent(rate, 1)}</strong> de vos revenus ont été épargnés.` : `Année positive : vous avez épargné <strong>${fmt.percent(rate, 1)}</strong> de vos revenus.`)
        : net < 0 ? `Année déficitaire : <strong>${money(-net)}</strong> dépensés de plus que gagnés. Revoyez vos abonnements et dépenses non essentielles.`
          : "Année à l'équilibre : visez une petite marge de sécurité l'an prochain.";
      const best = per.map((m, i) => [i, m.net]).filter(([, n], i) => per[i].inc || per[i].out).sort((a, b) => b[1] - a[1])[0];
      if (best) txt += ` Meilleur mois : <strong>${esc(monthName(months[best[0]], "long").split(" ")[0])}</strong>.`;
    }
    $("#a-insight").innerHTML = icon("sparkles") + `<div>${txt}</div>`;
    if (!window.Chart) return;
    const c = UI.chartColors();
    if (annualChart) annualChart.destroy();
    annualChart = new Chart($("#annual-chart"), {
      type: "bar",
      data: {
        labels: months.map((m) => new Date(m + "-15T12:00:00").toLocaleDateString("fr-FR", { month: "short" })),
        datasets: [
          { label: "Entrées", data: per.map((m) => m.inc), backgroundColor: c.success, borderRadius: 4, maxBarThickness: 14 },
          { label: "Sorties", data: per.map((m) => m.out), backgroundColor: c.danger, borderRadius: 4, maxBarThickness: 14 },
        ],
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { position: "bottom" }, tooltip: { callbacks: { label: (i) => `${i.dataset.label} : ${money(i.parsed.y)}` } } },
        scales: { y: { ticks: { callback: (v) => fmt.number(v) } }, x: { grid: { display: false } } },
      },
    });
  }
  $("#open-annual").addEventListener("click", openAnnual);
  $("#annual-year").addEventListener("change", renderAnnual);

  // ------------------------------------------------------------ Onglets et rendu global
  const tabs = $("#fin-tabs");
  tabs.addEventListener("tab:change", (e) => history.replaceState(null, "", "#" + e.detail));
  document.addEventListener("click", (e) => { const g = e.target.closest("[data-goto]"); if (g) $(`[data-tab="${g.dataset.goto}"]`, tabs).click(); });

  function renderAll() {
    $("#count-trans").textContent = data.transactions.filter((t) => trMonth(t) === month).length;
    $("#count-subs").textContent = data.abonnements.filter((s) => s.status !== "resilie").length;
    $("#count-debts").textContent = data.dettes.length;
    $("#count-acc").textContent = data.comptes.length;
    renderDash();
    renderTransactions();
    renderSubs();
    renderDebts();
    renderAccounts();
  }

  document.addEventListener("theme:change", () => setTimeout(renderAll, 30));

  // ------------------------------------------------------------ Démarrage
  UI.applyChartDefaults();
  const initialTab = location.hash.slice(1);
  if (initialTab && $(`[data-tab="${initialTab}"]`, tabs)) $(`[data-tab="${initialTab}"]`, tabs).click();
  setMonth(month);
  if (runSubscriptions()) {
    api("/api/finance/save", { body: data })
      .then(() => { toast("Échéances régulières enregistrées automatiquement.", "info"); renderAll(); })
      .catch(notifyError);
  }
})();
