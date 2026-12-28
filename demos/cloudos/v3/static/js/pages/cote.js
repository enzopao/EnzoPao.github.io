/* Cote : prix moyen d'un objet (neuf, reconditionné, occasion) et valeur d'une collection au fil du temps */
(function () {
  const { $, $$, api, esc, icon, fmt, toast, notifyError, busy } = UI;
  if (window.__coteCleanup) window.__coteCleanup(); // page rechargée en douceur : on repart d'un état propre

  const me = (UI.data("page-data") || {}).me || "";
  const LS = (k) => `cote-${k}:${me}`;
  const DEFAULT_COLL = "Ma collection";
  // Couleurs des séries validées (contraste, daltonisme) pour chaque thème ; une couleur fixe par état
  const PALETTE = {
    dark: ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b"],
    light: ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac"],
  };
  const SLOT_INDEX = { neuf: 0, normale: 0, manuel: 0, reconditionne: 1, reverse: 1, foil: 1, occasion: 2 };
  const GROUPS = [["neuf", "Neuf"], ["reconditionne", "Reconditionné"], ["occasion", "Occasion"], ["cartes", "Cartes"], ["manuel", "Cote perso"]];
  const PERIODS = { 30: "sur 1 mois", 365: "sur 1 an", all: "depuis l'ajout" };
  const KIND_ICON = { ebay: "package", pokemon: "layers", magic: "layers", manuel: "pen-line" };
  const HINTS = {
    ebay: "Précisez le modèle pour une cote juste (« PS5 slim 1 To », « Game Boy Color jaune »). Excluez un mot avec un tiret : « switch -manette ».",
    pokemon: "Nom de la carte en français ou en anglais, avec son numéro si vous l'avez : « Dracaufeu 4/102 ».",
    magic: "Nom de la carte en anglais ou en français : « Black Lotus », « Dragon shivân ».",
  };
  const PLACEHOLDERS = {
    ebay: "Ex. PS5 slim, iPhone 13 128 Go, Game Boy Color…",
    pokemon: "Ex. Dracaufeu 4/102, Pikachu VMAX…",
    magic: "Ex. Shivan Dragon, Black Lotus…",
  };
  const RANGE_HINT = `<p class="range-hint"><span class="rh-dot"></span>prix moyen <span class="rh-band"></span>moitié centrale des annonces <span class="rh-track"></span>du moins cher au plus cher</p>`;

  let S = { items: [], products: {}, collections: [], status: {}, today: 0, slots: {}, kinds: {}, kind_slots: {}, stamp: "" };
  let coll = localStorage.getItem(LS("coll")) || "all";
  let period = localStorage.getItem(LS("period")) || "365";
  if (!PERIODS[period]) period = "365";
  let sortBy = localStorage.getItem(LS("sort")) || "value";
  let splitBy = "collection";
  let kind = "ebay";
  let result = null;   // dernière recherche
  let adding = null;   // objet en cours d'ajout
  let detail = null;   // fiche ouverte : { id, product }
  let itemPeriod = "all";
  let timer = null, first = true;
  const charts = {};

  // ------------------------------------------------------------ Formats
  const nf = (d) => new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", minimumFractionDigits: d, maximumFractionDigits: d });
  const NF = [nf(0), nf(2)];
  const eur = (v) => (v == null || !isFinite(v) ? "—" : NF[Math.abs(v) < 1000 && Math.abs(v - Math.round(v)) > 0.004 ? 1 : 0].format(v));
  const eurAxis = (v) => (Math.abs(v) >= 10000 ? `${fmt.number(v / 1000, Math.abs(v) >= 100000 ? 0 : 1)} k€` : `${fmt.number(v)} €`);
  const sign = (v) => (v > 0.004 ? "+" : v < -0.004 ? "−" : "");
  const signedEur = (v) => (v == null ? "—" : sign(v) + eur(Math.abs(v)));
  const dir = (v) => (v > 0.00004 ? "up" : v < -0.00004 ? "down" : "flat");
  const arrow = (v) => ({ up: "▲", down: "▼", flat: "=" })[dir(v)];
  const pct = (p) => (p == null || !isFinite(p) ? "" : `${p > 0.00004 ? "+" : p < -0.00004 ? "−" : ""}${fmt.number(Math.abs(p) * 100, Math.abs(p) < 0.1 ? 1 : 0)} %`);
  const DAY = 86400000;
  const dayNum = (iso) => Math.round(Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10)) / DAY);
  const dayFmt = (n, o) => new Date(n * DAY).toLocaleDateString("fr-FR", { timeZone: "UTC", ...o });
  const dShort = (n) => dayFmt(n, { day: "numeric", month: "short" });
  const dLong = (n) => dayFmt(n, { day: "numeric", month: "long", year: "numeric" });
  const yearOf = (n) => new Date(n * DAY).getUTCFullYear();
  const dRange = (a, b) => (yearOf(a) === yearOf(b) ? `${dShort(a)} – ${dShort(b)}`
    : `${dayFmt(a, { day: "numeric", month: "short", year: "numeric" })} – ${dayFmt(b, { day: "numeric", month: "short", year: "numeric" })}`);
  const isoDay = (n) => new Date(n * DAY).toISOString().slice(0, 10);
  const safeUrl = (u) => (typeof u === "string" && /^https:\/\//.test(u) ? u : null);
  const theme = () => (document.documentElement.dataset.theme === "light" ? "light" : "dark");
  const slotColor = (slot) => PALETTE[theme()][SLOT_INDEX[slot] ?? 0];
  const slotName = (s) => S.slots[s] || s;
  const collOf = (it) => it.collection || DEFAULT_COLL;
  const groupOf = (it) => (it.kind === "pokemon" || it.kind === "magic" ? "cartes" : it.kind === "manuel" ? "manuel" : it.slot);
  const alpha = (hex, a) => {
    const h = hex.replace("#", "");
    const n = parseInt(h.length === 3 ? h.replace(/./g, "$&$&") : h, 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
  };
  // Texte posé dans un aplat coloré : blanc, sauf sur le jaune en thème clair
  const inkOn = (color) => (theme() === "light" && color === PALETTE.light[3] ? "#0b0b0b" : "#ffffff");

  function thumb(src, k, cls = "") {
    const u = safeUrl(src);
    return `<span class="thumb ${cls}">${u ? `<img src="${esc(u)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : icon(KIND_ICON[k] || "package")}</span>`;
  }

  // ------------------------------------------------------------ Valeurs (relevés quotidiens, dernier prix connu reporté)
  const series = (prod, slot) => (prod && prod.history && prod.history[slot]) || [];
  function priceAt(prod, slot, day) {
    const s = series(prod, slot);
    let lo = 0, hi = s.length - 1, ans = null;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (s[mid][0] <= day) { ans = s[mid][1]; lo = mid + 1; } else hi = mid - 1;
    }
    return ans;
  }
  const firstFrom = (prod, slot, day) => { const p = series(prod, slot).find((x) => x[0] >= day); return p ? p[1] : null; };
  const addedDay = (it) => dayNum(it.added);
  const prodOf = (it) => S.products[it.key];
  const itemPrice = (it, day = S.today, prod = prodOf(it)) => priceAt(prod, it.slot, day);
  const itemValue = (it, day = S.today) => { const p = itemPrice(it, day); return p == null ? null : p * it.qty; };
  // Prix de référence d'une période : au début de la période, ou au jour de l'ajout s'il est plus récent
  function baseline(it, start, prod = prodOf(it)) {
    const d = Math.max(start, addedDay(it));
    return priceAt(prod, it.slot, d) ?? firstFrom(prod, it.slot, d);
  }
  const startOf = (p) => (p === "all" ? -Infinity : S.today - Number(p));
  // Variation de cote (effet des prix seulement : un ajout ne compte pas comme une hausse)
  function change(items, start) {
    let now = 0, base = 0;
    for (const it of items) {
      const p = itemPrice(it), b = baseline(it, start);
      if (p == null || b == null) continue;
      now += p * it.qty;
      base += b * it.qty;
    }
    return base ? { abs: now - base, pct: (now - base) / base, base, now } : null;
  }
  function gainVsPurchase(items) {
    let gain = 0, cost = 0, n = 0;
    for (const it of items) {
      if (it.purchase_price == null) continue;
      const p = itemPrice(it);
      if (p == null) continue;
      gain += (p - it.purchase_price) * it.qty;
      cost += it.purchase_price * it.qty;
      n++;
    }
    return n ? { abs: gain, pct: cost ? gain / cost : null, n } : null;
  }
  function valueSeries(items, p) {
    if (!items.length) return [];
    const firstDay = Math.min(...items.map(addedDay));
    const from = p === "all" ? firstDay : Math.max(firstDay, S.today - Number(p));
    const pts = [];
    for (let d = from; d <= S.today; d++) {
      let v = 0, any = false;
      for (const it of items) {
        if (addedDay(it) > d) continue;
        const x = itemValue(it, d);
        if (x != null) { v += x; any = true; }
      }
      pts.push([d, any ? Math.round(v * 100) / 100 : null]);
    }
    return pts;
  }
  const visibleItems = () => (coll === "all" ? S.items : S.items.filter((it) => collOf(it) === coll));

  // ------------------------------------------------------------ Graphiques (Chart.js)
  const MARKS = {
    id: "coteMarks",
    beforeDatasetsDraw(chart, _a, o) {
      // Repères (prix d'achat, date d'ajout) : tirets fins, sous les courbes, avec leur nom et leur valeur
      const { ctx, chartArea: a, scales } = chart;
      const ink = UI.cssVar("--text-2");
      ctx.save();
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = ink;
      ctx.fillStyle = ink;
      ctx.font = `500 11px ${UI.cssVar("--font") || "sans-serif"}`;
      for (const r of o.refs || []) {
        ctx.beginPath();
        if (r.y != null) {
          const py = scales.y.getPixelForValue(r.y);
          if (py < a.top - 1 || py > a.bottom + 1) continue;
          ctx.moveTo(a.left, py); ctx.lineTo(a.right, py); ctx.stroke();
          ctx.textAlign = "left"; ctx.textBaseline = "bottom";
          ctx.fillText(r.label, a.left + 4, py - 3);
        } else if (r.x != null) {
          const px = scales.x.getPixelForValue(r.x);
          if (px < a.left || px > a.right) continue;
          ctx.moveTo(px, a.top); ctx.lineTo(px, a.bottom); ctx.stroke();
          ctx.textAlign = px > a.right - 60 ? "right" : "left"; ctx.textBaseline = "top";
          ctx.fillText(r.label, px + (ctx.textAlign === "right" ? -4 : 4), a.top + 2);
        }
      }
      ctx.restore();
    },
    afterDatasetsDraw(chart, _a, o) {
      // Valeur au bout de chaque courbe, si les étiquettes ne se chevauchent pas (sinon la légende suffit)
      if (!o.endLabels) return;
      const { ctx, chartArea: a } = chart;
      const labels = [];
      chart.data.datasets.forEach((ds, i) => {
        const meta = chart.getDatasetMeta(i);
        let k = ds.data.length - 1;
        while (k >= 0 && ds.data[k] == null) k--;
        if (k < 0 || meta.hidden) return;
        const el = meta.data[k];
        labels.push({ x: el.x, y: el.y, text: eur(ds.data[k]) });
      });
      labels.sort((p, q) => p.y - q.y);
      if (labels.some((l, i) => i && l.y - labels[i - 1].y < 15)) return;
      ctx.save();
      ctx.fillStyle = UI.cssVar("--text");
      ctx.font = `600 12px ${UI.cssVar("--font") || "sans-serif"}`;
      ctx.textBaseline = "middle";
      for (const l of labels) {
        ctx.textAlign = "left";
        ctx.fillText(l.text, Math.min(l.x + 9, a.right + 9), Math.max(a.top + 6, Math.min(a.bottom - 6, l.y)));
      }
      ctx.restore();
    },
    afterDraw(chart) {
      // Réticule : un trait vertical suit le pointeur et se cale sur le jour le plus proche
      const act = chart.tooltip && chart.tooltip.getActiveElements();
      if (!act || !act.length) return;
      const { ctx, chartArea: a } = chart;
      const x = act[0].element.x;
      ctx.save();
      ctx.strokeStyle = UI.cssVar("--text-3");
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x, a.top); ctx.lineTo(x, a.bottom); ctx.stroke();
      ctx.restore();
    },
  };

  function destroyChart(id) { if (charts[id]) { charts[id].destroy(); delete charts[id]; } }

  function drawLine(id, canvas, days, sets, opts = {}) {
    destroyChart(id);
    if (!window.Chart || !canvas) return;
    const c = UI.chartColors();
    const surface = UI.cssVar("--surface") || "#13151A";
    const yVals = sets.flatMap((s) => s.data.filter((v) => v != null)).concat((opts.refs || []).filter((r) => r.y != null).map((r) => r.y));
    const lastIdx = (data) => { let k = data.length - 1; while (k >= 0 && data[k] == null) k--; return k; };
    charts[id] = new window.Chart(canvas, {
      type: "line",
      data: {
        labels: days,
        datasets: sets.map((s) => {
          const li = lastIdx(s.data);
          return {
            label: s.label, data: s.data, borderColor: s.color, backgroundColor: s.fill ? alpha(s.color, 0.1) : s.color,
            fill: s.fill ? "origin" : false, borderWidth: 2, borderCapStyle: "round", borderJoinStyle: "round",
            tension: 0.25, spanGaps: true, pointRadius: (ctx) => (ctx.dataIndex === li ? 4 : 0), pointHoverRadius: 5,
            pointBackgroundColor: s.color, pointBorderColor: surface, pointBorderWidth: 2, pointHitRadius: 12,
          };
        }),
      },
      options: {
        animation: false,
        maintainAspectRatio: false,
        interaction: { mode: "index", intersect: false },
        layout: { padding: { top: 6, right: opts.endLabels ? 70 : 8 } },
        plugins: {
          legend: { display: false },
          coteMarks: { refs: opts.refs || [], endLabels: !!opts.endLabels },
          tooltip: {
            usePointStyle: true,
            callbacks: {
              title: (items) => dLong(days[items[0].dataIndex]),
              label: (ctx) => ` ${eur(ctx.parsed.y)}  ${ctx.dataset.label}`,
              labelPointStyle: () => ({ pointStyle: "line", rotation: 0 }),
            },
          },
        },
        scales: {
          x: {
            grid: { display: false }, border: { color: c.grid },
            ticks: {
              maxRotation: 0, autoSkip: true, autoSkipPadding: 18, maxTicksLimit: canvas.clientWidth < 480 ? 4 : 6,
              // Au-delà de six mois : le mois et l'année (« mars 26 ») ; sinon le jour (« 21 nov. »)
              callback: (_v, i) => (days.length > 180 ? dayFmt(days[i], { month: "short", year: "2-digit" }) : dShort(days[i])),
            },
          },
          y: {
            beginAtZero: false, grace: "10%", grid: { color: c.grid }, border: { display: false },
            suggestedMin: yVals.length ? Math.min(...yVals) : undefined, suggestedMax: yVals.length ? Math.max(...yVals) : undefined,
            ticks: { maxTicksLimit: 5, callback: (v) => eurAxis(v) },
          },
        },
      },
      plugins: [MARKS],
    });
  }

  // Vue tableau : chaque graphique a son équivalent lisible sans survol
  function renderTable(el, days, cols) {
    if (!el) return;
    const step = days.length > 62 ? 7 : 1;
    const rows = [];
    for (let i = days.length - 1; i >= 0; i -= step) rows.push(i);
    el.innerHTML = `<div class="table-wrap"><table class="table table-compact"><thead><tr><th>Date</th>${cols.map((c) => `<th class="num">${esc(c[0])}</th>`).join("")}</tr></thead>
      <tbody>${rows.map((i) => `<tr><td>${dLong(days[i])}</td>${cols.map((c) => `<td class="num">${eur(c[1][i])}</td>`).join("")}</tr>`).join("")}</tbody></table></div>
      ${step > 1 ? `<p class="hint mt-2">Un relevé par semaine affiché.</p>` : ""}`;
  }

  // ------------------------------------------------------------ Collection
  function render() {
    $("#c-items").textContent = S.items.length;
    renderEbaySetup();
    const empty = !S.items.length;
    $("#col-body").hidden = empty;
    $("#filters").hidden = empty;
    $("#export").hidden = empty;
    $("#col-empty").innerHTML = empty ? `<div class="card">${UI.emptyState({
      iconName: "coins", title: "Votre collection est vide",
      text: "Cherchez un objet ou une carte : son prix moyen s'affiche aussitôt. Ajoutez-le ensuite pour suivre sa valeur jour après jour.",
      actionHtml: `<button type="button" class="btn btn-primary" data-go-search>${icon("search")}Chercher un prix</button>`,
    })}</div>` : "";
    if (empty) { destroyChart("value"); return; }
    if (coll !== "all" && !S.collections.includes(coll)) coll = "all";
    renderFilters();
    const items = visibleItems();
    renderHero(items);
    renderValueChart(items);
    renderSplit(items);
    renderMovers(items);
    renderItems(items);
  }

  function renderFilters() {
    const counts = {};
    for (const it of S.items) counts[collOf(it)] = (counts[collOf(it)] || 0) + 1;
    const chips = S.collections.length > 1 ? [["all", "Toutes", S.items.length], ...S.collections.map((c) => [c, c, counts[c] || 0])] : [];
    $("#colls").innerHTML = chips.map(([id, label, n]) => `<button type="button" class="chip${coll === id ? " active" : ""}" data-coll="${esc(id)}" aria-pressed="${coll === id}">${esc(label)} <span class="n">${n}</span></button>`).join("")
      + (coll !== "all" || S.collections.length === 1 ? `<button type="button" class="btn btn-ghost btn-sm" data-rename="${esc(coll === "all" ? S.collections[0] : coll)}">${icon("edit", "icon-sm")}Renommer</button>` : "");
    $$("#period [data-p]").forEach((b) => { b.classList.toggle("active", b.dataset.p === period); b.setAttribute("aria-pressed", String(b.dataset.p === period)); });
  }

  function tile(label, c, meta, big) {
    const d = c ? dir(c.abs) : "flat";
    return `<div class="kpi"><span class="stat-label">${esc(label)}</span>
      <div class="kpi-value${c ? ` trend-${d}` : ""}">${big != null ? esc(big) : c ? `<span class="arw" aria-hidden="true">${arrow(c.abs)}</span>${signedEur(c.abs)}` : "—"}</div>
      <div class="kpi-meta">${c && c.pct != null ? `<b class="trend-${d}">${pct(c.pct)}</b>` : ""}${meta ? `<span>${esc(meta)}</span>` : ""}</div></div>`;
  }

  function renderHero(items) {
    const now = items.reduce((t, it) => t + (itemValue(it) || 0), 0);
    const pieces = items.reduce((t, it) => t + it.qty, 0);
    const unpriced = items.filter((it) => itemPrice(it) == null).length;
    const span = S.today - Math.min(...items.map(addedDay));
    $("#h-value").textContent = eur(now).replace(/\u202f/g, "\u00a0");
    $("#h-meta").innerHTML = [
      `${items.length} objet${items.length > 1 ? "s" : ""}${pieces !== items.length ? ` · ${fmt.number(pieces)} pièces` : ""}`,
      span > 0 ? `suivie depuis ${span} jour${span > 1 ? "s" : ""}` : "suivie depuis aujourd'hui",
      unpriced ? `<span class="text-warning">${unpriced} sans prix</span>` : "",
    ].filter(Boolean).join(" · ");
    const partial = (n) => (span < n ? `sur ${span} j de relevés` : "");
    const g = gainVsPurchase(items);
    $("#kpis").innerHTML = tile("Sur 1 mois", change(items, S.today - 30), partial(30))
      + tile("Sur 1 an", change(items, S.today - 365), partial(365))
      + tile("Depuis l'ajout", change(items, -Infinity), "")
      + tile("Plus-value vs achat", g, g ? `${g.n} objet${g.n > 1 ? "s" : ""} avec prix d'achat` : "Ajoutez vos prix d'achat");
  }

  function renderValueChart(items) {
    const pts = valueSeries(items, period);
    const days = pts.map((p) => p[0]);
    const vals = pts.map((p) => p[1]);
    const c = change(items, startOf(period));
    $("#chart-sub").innerHTML = pts.length ? `${dRange(days[0], days[days.length - 1])}${c ? ` · <span class="trend-${dir(c.abs)}">${arrow(c.abs)} ${signedEur(c.abs)} (${pct(c.pct)})</span>` : ""}` : "";
    const note = $("#value-note");
    const steps = pts.length > 2 && items.some((it) => addedDay(it) > days[0]);
    note.hidden = pts.length > 2 && !steps;
    note.textContent = pts.length <= 2 ? "Les prix sont relevés une fois par jour : la courbe se dessine au fil des jours."
      : "Les marches de la courbe sont vos ajouts ; les variations affichées ne tiennent compte que de l'évolution des prix.";
    drawLine("value", $("#value-chart"), days, [{ label: coll === "all" ? "Collection" : coll, data: vals, color: UI.chartColors().accent, fill: true }], { endLabels: true });
    renderTable($("#value-table"), days, [["Valeur", vals]]);
  }

  function renderSplit(items) {
    $$("#split-by [data-by]").forEach((b) => b.classList.toggle("active", b.dataset.by === splitBy));
    const total = items.reduce((t, it) => t + (itemValue(it) || 0), 0);
    const el = $("#split");
    if (!total) { el.innerHTML = `<p class="muted-note">Aucune valeur à répartir pour l'instant.</p>`; return; }
    const share = (v) => `${fmt.number((v / total) * 100, 0)} %`;
    if (splitBy === "collection") {
      const m = new Map();
      for (const it of items) m.set(collOf(it), (m.get(collOf(it)) || 0) + (itemValue(it) || 0));
      const rows = [...m].sort((a, b) => b[1] - a[1]);
      const max = rows[0][1] || 1;
      el.innerHTML = `<div class="rbars">${rows.map(([k, v]) => `<div class="rbar" tabindex="0" title="${esc(k)} : ${eur(v)} (${share(v)})">
        <span class="rb-name">${esc(k)}</span><span class="rb-val">${eur(v)}</span>
        <span class="rb-track"><span class="rb-fill" style="width:${Math.max(1, (v / max) * 100)}%"></span></span><span class="rb-pct">${share(v)}</span></div>`).join("")}</div>`;
      return;
    }
    const m = new Map(GROUPS.map(([g]) => [g, 0]));
    for (const it of items) m.set(groupOf(it), (m.get(groupOf(it)) || 0) + (itemValue(it) || 0));
    const parts = GROUPS.map(([g, label], i) => ({ g, label, v: m.get(g) || 0, color: PALETTE[theme()][i] })).filter((p) => p.v > 0);
    el.innerHTML = `<div class="segbar" role="img" aria-label="${esc(parts.map((p) => `${p.label} ${eur(p.v)} (${share(p.v)})`).join(", "))}">
      ${parts.map((p) => `<span class="seg" tabindex="0" style="flex:${p.v} 1 0;background:${p.color};color:${inkOn(p.color)}" title="${esc(p.label)} : ${eur(p.v)} (${share(p.v)})"><span class="seg-l">${share(p.v)}</span></span>`).join("")}</div>
      <ul class="seg-legend">${parts.map((p) => `<li><i style="background:${p.color}"></i><span>${esc(p.label)}</span><b>${eur(p.v)}</b></li>`).join("")}</ul>`;
    // Une part trop étroite n'affiche pas sa part en pourcentage (la légende et l'infobulle la donnent)
    requestAnimationFrame(() => $$("#split .seg").forEach((s) => {
      const l = s.querySelector(".seg-l");
      if (l && l.offsetWidth + 12 > s.clientWidth) l.remove();
    }));
  }

  function renderMovers(items) {
    const start = startOf(period);
    $("#movers-sub").textContent = PERIODS[period];
    const rows = items.map((it) => {
      const p = itemPrice(it), b = baseline(it, start);
      return p != null && b ? { it, abs: (p - b) * it.qty, pct: (p - b) / b } : null;
    }).filter((r) => r && Math.abs(r.pct) >= 0.0005);
    if (!rows.length) {
      $("#movers").innerHTML = `<p class="muted-note pad">Pas encore de variation : les prix sont relevés chaque jour.</p>`;
      return;
    }
    const ups = rows.filter((r) => r.pct > 0).sort((a, b) => b.pct - a.pct).slice(0, 3);
    const downs = rows.filter((r) => r.pct < 0).sort((a, b) => a.pct - b.pct).slice(0, 3);
    const max = Math.max(...[...ups, ...downs].map((r) => Math.abs(r.pct)));
    $("#movers").innerHTML = [...ups, ...downs].map((r) => `<button type="button" class="mover" data-item="${esc(r.it.id)}">
      ${thumb((prodOf(r.it) || {}).image, r.it.kind, "xs")}<span class="mv-name">${esc(r.it.name)}</span>
      <span class="mv-bar" aria-hidden="true"><span class="mv-fill ${dir(r.pct)}" style="width:${(Math.abs(r.pct) / max) * 50}%"></span></span>
      <span class="mv-val trend-${dir(r.pct)}">${arrow(r.pct)} ${pct(r.pct)}</span><span class="mv-eur">${signedEur(r.abs)}</span></button>`).join("");
  }

  function spark(it) {
    const prod = prodOf(it);
    const s = series(prod, it.slot);
    if (!s.length) return `<span class="spark"></span>`;
    const start = Math.max(period === "all" ? addedDay(it) : S.today - Number(period), s[0][0]);
    const pts = [];
    for (let d = start; d <= S.today; d++) { const v = priceAt(prod, it.slot, d); if (v != null) pts.push([d, v]); }
    if (pts.length < 2) return `<span class="spark"></span>`;
    const step = Math.ceil(pts.length / 60);
    const pick = pts.filter((_, i) => i % step === 0 || i === pts.length - 1);
    const ys = pick.map((p) => p[1]);
    const lo = Math.min(...ys), hi = Math.max(...ys), span = hi - lo || 1;
    const X = (i) => (i / (pick.length - 1)) * 100;
    const Y = (v) => (hi === lo ? 50 : 88 - ((v - lo) / span) * 76);
    const line = pick.map((p, i) => `${X(i).toFixed(2)},${Y(p[1]).toFixed(2)}`).join(" ");
    const last = pick[pick.length - 1];
    return `<span class="spark" aria-hidden="true"><svg viewBox="0 0 100 100" preserveAspectRatio="none"><polyline points="${line}" vector-effect="non-scaling-stroke"/></svg><i style="left:100%;top:${Y(last[1])}%"></i></span>`;
  }

  function renderItems(items) {
    const start = startOf(period);
    const rows = items.map((it) => {
      const p = itemPrice(it), b = baseline(it, start);
      return { it, v: p == null ? null : p * it.qty, ch: p != null && b ? (p - b) / b : null,
        gain: it.purchase_price != null && p != null ? (p - it.purchase_price) * it.qty : null };
    });
    const desc = (k) => (a, b) => (b[k] ?? -Infinity) - (a[k] ?? -Infinity);
    const sorters = {
      value: desc("v"), change: desc("ch"), gain: desc("gain"),
      name: (a, b) => a.it.name.localeCompare(b.it.name, "fr"),
      recent: (a, b) => (b.it.created || 0) - (a.it.created || 0),
    };
    rows.sort(sorters[sortBy] || sorters.value);
    $("#sort").value = sortBy;
    $("#items-count").textContent = `· ${items.length}`;
    $("#items").innerHTML = rows.map((r) => {
      const it = r.it, prod = prodOf(it) || {};
      return `<button type="button" class="card item" data-item="${esc(it.id)}">
        ${thumb(prod.image, it.kind)}
        <span class="it-info">
          <span class="it-name">${esc(it.name)}</span>
          <span class="it-sub">${esc(collOf(it))} · ${esc(slotName(it.slot))}${it.qty > 1 ? ` · ×${fmt.number(it.qty)}` : ""}</span>
          <span class="it-vals"><strong>${eur(r.v)}</strong>${r.ch != null ? `<span class="trend-${dir(r.ch)}">${arrow(r.ch)} ${pct(r.ch)}</span>` : ""}</span>
          ${spark(it)}
        </span>
        ${prod.error ? `<span class="it-warn" title="${esc(prod.error)}">${icon("alert-triangle", "icon-sm")}</span>` : ""}
      </button>`;
    }).join("");
  }

  // ------------------------------------------------------------ Prix par état (recherche et fiche)
  const reliability = (n) => (n >= 10 ? "fiable" : n >= 4 ? "indicatif" : "peu d'annonces");
  function condCards(slots, list, k, opts = {}) {
    slots = slots || {};
    return `<div class="conds n${list.length}">${list.map((s) => {
      const v = slots[s];
      const color = slotColor(s);
      const owned = opts.owned === s;
      const head = `<div class="cond-h"><i class="key" style="background:${color}"></i>${esc(slotName(s))}${owned ? `<span class="badge badge-accent">Votre état</span>` : ""}</div>`;
      if (!v) return `<div class="cond is-empty${owned ? " is-owned" : ""}">${head}<div class="cond-none">${k === "ebay" ? "Pas assez d'annonces" : "Pas de prix"}</div></div>`;
      let meta;
      if (k === "ebay") meta = `médiane ${eur(v.median)} · ${v.n} annonce${v.n > 1 ? "s" : ""}${v.total ? ` sur ${fmt.number(v.total)}` : ""} · ${reliability(v.n)}`;
      else if (k === "pokemon") meta = [v.trend ? `tendance ${eur(v.trend)}` : "", v.avg30 ? `moyenne 30 j ${eur(v.avg30)}` : "", v.low ? `dès ${eur(v.low)}` : ""].filter(Boolean).join(" · ") || "Cardmarket";
      else if (k === "magic") meta = "Prix Cardmarket";
      else meta = "Votre estimation";
      let lo = v.low, hi = v.high;
      if (hi - lo < 0.01) { lo *= 0.95; hi = hi * 1.05 || 1; }
      const X = (x) => Math.max(0, Math.min(100, ((x - lo) / (hi - lo)) * 100));
      const range = k === "ebay" && v.low != null ? `<div class="range" title="De ${eur(v.low)} à ${eur(v.high)} ; la moitié des annonces entre ${eur(v.p25)} et ${eur(v.p75)}">
          <span class="r-track" style="left:${X(v.low)}%;right:${100 - X(v.high)}%"></span>
          <span class="r-band" style="left:${X(v.p25)}%;right:${100 - X(v.p75)}%;background:${color}"></span>
          <span class="r-dot" style="left:${X(v.price)}%;background:${color}"></span></div>
        <div class="r-labels"><span>${eur(v.low)}</span><span>${eur(v.high)}</span></div>` : "";
      return `<div class="cond${owned ? " is-owned" : ""}">${head}<div class="cond-price">${eur(v.price)}</div><div class="cond-meta">${meta}</div>${range}
        ${opts.add ? `<button type="button" class="btn btn-sm cond-add" data-add-slot="${s}">${icon("plus", "icon-sm")}Ajouter en ${esc(slotName(s).toLowerCase())}</button>` : ""}</div>`;
    }).join("")}</div>`;
  }

  function listingsHtml(listings, open) {
    if (!listings) return "";
    const blocks = ["neuf", "reconditionne", "occasion"].filter((s) => (listings[s] || []).length).map((s) => `<div class="lst">
      <div class="lst-h"><i class="key" style="background:${slotColor(s)}"></i>${esc(slotName(s))}</div>
      ${listings[s].map((l) => `<a class="lst-row" href="${esc(safeUrl(l.url) || "#")}" target="_blank" rel="noopener noreferrer">${thumb(l.image, "ebay", "xs")}<span class="lst-title">${esc(l.title)}</span><span class="lst-price">${eur(l.price)}</span></a>`).join("")}</div>`);
    return blocks.length ? `<details class="listings"${open ? " open" : ""}><summary>${icon("chevron-right", "icon-sm")}Annonces proches du prix médian</summary><div class="lst-grid">${blocks.join("")}</div></details>` : "";
  }

  // ------------------------------------------------------------ Recherche
  function setKind(k) {
    kind = k;
    $$("#kind [data-kind]").forEach((b) => { b.classList.toggle("active", b.dataset.kind === k); b.setAttribute("aria-pressed", String(b.dataset.kind === k)); });
    $("#q").placeholder = PLACEHOLDERS[k];
    $("#q-hint").textContent = HINTS[k];
    if (result && result.kind !== k) { result = null; $("#results").innerHTML = ""; }
    renderEbaySetup();
  }

  function renderEbaySetup() {
    const el = $("#ebay-setup");
    const st = S.status || {};
    if (kind !== "ebay" || st.ebay !== "no_key") { el.innerHTML = ""; return; }
    el.innerHTML = `<div class="card setup">${icon("info")}<div><strong>La cote des objets n'est pas encore branchée.</strong>
      ${st.admin
        ? `<p>Créez un compte gratuit sur <a href="https://developer.ebay.com/" target="_blank" rel="noopener noreferrer">developer.ebay.com</a>, puis ajoutez la clé de production dans <code>/opt/.env</code> (<code>CLOUDOS_EBAY_CLIENT_ID=…</code> et <code>CLOUDOS_EBAY_CLIENT_SECRET=…</code>) et rechargez le service. Les cartes Pokémon et Magic fonctionnent déjà sans clé.</p>`
        : `<p>L'administrateur doit encore configurer la source des prix. Les cartes Pokémon et Magic fonctionnent déjà, et vous pouvez ajouter un objet avec votre propre estimation.</p>`}</div></div>`;
  }

  async function doSearch(category) {
    const q = $("#q").value.trim();
    if (q.length < 2) { $("#q").focus(); return; }
    if (kind === "ebay" && (S.status || {}).ebay === "no_key") { renderEbaySetup(); toast("La cote des objets n'est pas encore branchée.", "info"); return; }
    const btn = $("#q-go");
    busy(btn, true);
    $("#results").classList.add("is-loading");
    try {
      const send = () => api("/api/cote/search", { body: { kind, q, category: category || null } });
      let r;
      try { r = await send(); } catch (e) {
        if (e.status !== 429) throw e;
        await new Promise((ok) => setTimeout(ok, 1100)); // clic rapide juste après une recherche : on réessaie une fois
        r = await send();
      }
      result = { ...r.result, requested: category || null };
      renderResults();
    } catch (e) {
      notifyError(e);
    } finally {
      busy(btn, false);
      $("#results").classList.remove("is-loading");
    }
  }

  function renderResults() {
    const r = result;
    const el = $("#results");
    if (!r) { el.innerHTML = ""; return; }
    if (r.kind === "ebay") {
      const anyPrice = Object.values(r.slots || {}).some(Boolean);
      el.innerHTML = `<article class="card result">
        <div class="res-head">${thumb(r.image, "ebay", "lg")}<div class="min-w-0"><h3>${esc(r.name)}</h3>
          <p class="res-sub">${r.category ? `${esc(r.category.name)} · ` : ""}annonces à prix fixe sur eBay.fr, hors pièces détachées et prix aberrants · <a href="${esc(safeUrl(r.url) || "#")}" target="_blank" rel="noopener noreferrer">Voir sur eBay ${icon("external-link", "icon-sm")}</a></p></div></div>
        ${(r.categories || []).length > 1 ? `<div class="cats"><span class="text-subtle">Catégorie</span><div class="chips">${r.categories.map((c) => `<button type="button" class="chip${r.category && c.id === r.category.id ? " active" : ""}" data-cat="${esc(c.id)}">${esc(c.name)} <span class="n">${fmt.number(c.count)}</span></button>`).join("")}</div></div>` : ""}
        ${anyPrice ? condCards(r.slots, ["neuf", "reconditionne", "occasion"], "ebay", { add: true }) + RANGE_HINT
          : UI.emptyState({ iconName: "search", title: "Aucune annonce exploitable", text: "Essayez un nom plus simple ou une autre catégorie." })}
        ${listingsHtml(r.listings)}
      </article>`;
      return;
    }
    const list = r.results || [];
    el.innerHTML = list.length ? `<div class="tcg-grid">${list.map((c, i) => {
      const priced = Object.values(c.slots || {}).some(Boolean);
      return `<article class="card tcg">
        <div class="tcg-img">${safeUrl(c.image) ? `<img src="${esc(c.image)}" alt="${esc(c.name)}" loading="lazy" decoding="async">` : icon("layers")}</div>
        <div class="tcg-body"><div class="tcg-name">${esc(c.name)}</div>
          <div class="tcg-sub">${esc([c.set, c.kind === "magic" && c.number ? `n° ${c.number}` : null, c.rarity].filter(Boolean).join(" · "))}</div>
          <dl class="tcg-prices">${(S.kind_slots[c.kind] || []).map((s) => `<div><dt><i class="key" style="background:${slotColor(s)}"></i>${esc(slotName(s))}</dt><dd>${c.slots[s] ? eur(c.slots[s].price) : "—"}</dd></div>`).join("")}</dl>
          <button type="button" class="btn btn-sm" data-add-card="${i}"${priced ? "" : ` disabled title="Pas de prix Cardmarket pour cette version"`}>${icon("plus", "icon-sm")}Ajouter</button></div></article>`;
    }).join("")}</div><p class="src-note">Prix Cardmarket (en euros) via ${r.kind === "pokemon" ? "TCGdex" : "Scryfall"}, mis à jour chaque jour.</p>`
      : `<div class="card">${UI.emptyState({ iconName: "search", title: "Aucune carte trouvée", text: HINTS[r.kind] })}</div>`;
  }

  // ------------------------------------------------------------ Ajout
  function openAdd(spec) {
    adding = spec;
    const list = S.kind_slots[spec.kind] || ["manuel"];
    const lastColl = localStorage.getItem(LS("last-coll")) || (coll !== "all" ? coll : S.collections[0]) || DEFAULT_COLL;
    const manual = spec.kind === "manuel";
    $("#add-body").innerHTML = `
      <div class="add-head">${thumb(spec.image, spec.kind, "md")}<div class="min-w-0"><div class="add-name">${esc(spec.name || "Nouvel objet")}</div>
        <div class="text-subtle add-sub">${esc(S.kinds[spec.kind] || "")} · ${manual ? "vous mettez la cote à jour vous-même" : "prix relevé chaque jour"}</div></div></div>
      <div class="field"><label class="label" for="a-name">Nom</label><input class="input" id="a-name" name="name" maxlength="120" value="${esc(spec.name || "")}"${manual ? " required" : ""}></div>
      <div class="grid-2">
        ${manual ? `<div class="field"><label class="label" for="a-price">Votre estimation (€)</label><input class="input" id="a-price" name="price" inputmode="decimal" required placeholder="Ex. 120"></div>`
          : `<div class="field"><label class="label" for="a-slot">${spec.kind === "ebay" ? "État" : "Variante"}</label><select class="select" id="a-slot" name="slot">${list.map((s) => `<option value="${s}"${s === spec.slot ? " selected" : ""}>${esc(slotName(s))} · ${spec.slots && spec.slots[s] ? eur(spec.slots[s].price) : "pas de prix"}</option>`).join("")}</select></div>`}
        <div class="field"><label class="label" for="a-qty">Quantité</label><input class="input" id="a-qty" name="qty" type="number" inputmode="numeric" min="1" max="9999" step="1" value="1"></div>
      </div>
      <div class="field"><label class="label" for="a-coll">Collection</label><input class="input" id="a-coll" name="collection" maxlength="40" list="a-colls" value="${esc(lastColl)}">
        <datalist id="a-colls">${S.collections.map((c) => `<option value="${esc(c)}">`).join("")}</datalist>
        <div class="hint">Une collection existante, ou un nouveau nom (Consoles, Cartes Pokémon…).</div></div>
      <div class="grid-2">
        <div class="field"><label class="label" for="a-pp">Prix d'achat unitaire <span class="optional">(facultatif)</span></label><input class="input" id="a-pp" name="purchase_price" inputmode="decimal" placeholder="Ex. 299"></div>
        <div class="field"><label class="label" for="a-pd">Date d'achat <span class="optional">(facultatif)</span></label><input class="input" id="a-pd" name="purchase_date" type="date" max="${isoDay(S.today)}"></div>
      </div>
      <div class="field"><label class="label" for="a-notes">Notes <span class="optional">(facultatif)</span></label><textarea class="textarea" id="a-notes" name="notes" rows="2" maxlength="500"></textarea></div>`;
    UI.openModal("addModal");
  }

  async function submitAdd() {
    const f = new FormData($("#add-form"));
    const manual = adding.kind === "manuel";
    const name = String(f.get("name") || "").trim();
    if (manual && !name) { $("#a-name").focus(); return; }
    if (manual && !String(f.get("price") || "").trim()) { $("#a-price").focus(); return; }
    const btn = $("#add-submit");
    busy(btn, true);
    try {
      const r = await api("/api/cote/items", { body: {
        kind: adding.kind, query: adding.query, category: adding.category, key: adding.key, name,
        slot: manual ? "manuel" : f.get("slot"), qty: f.get("qty"), collection: f.get("collection"),
        purchase_price: f.get("purchase_price"), purchase_date: f.get("purchase_date"), notes: f.get("notes"), price: f.get("price"),
      } });
      localStorage.setItem(LS("last-coll"), r.item.collection);
      UI.closeModal("addModal");
      toast(`« ${r.item.name} » ajouté à ${r.item.collection}.`);
      await load(true);
    } catch (e) {
      notifyError(e);
    } finally {
      busy(btn, false);
    }
  }

  // ------------------------------------------------------------ Fiche d'un objet
  async function openItem(id) {
    const it = S.items.find((x) => x.id === id);
    if (!it) return;
    detail = { id, product: prodOf(it) || null };
    itemPeriod = "all";
    renderDetail();
    UI.openModal("itemModal");
    try {
      const r = await api(`/api/cote/product?key=${encodeURIComponent(it.key)}`, { silent: true });
      if (detail && detail.id === id) { detail.product = r.product; renderDetail(); }
    } catch (e) { notifyError(e); }
  }

  function renderDetail() {
    if (!detail) return;
    const it = S.items.find((x) => x.id === detail.id);
    if (!it) { detail = null; UI.closeModal("itemModal"); return; }
    const prod = detail.product || prodOf(it) || {};
    const list = (S.kind_slots[it.kind] || [it.slot]);
    $("#itemModal-title").textContent = it.name;
    const p = priceAt(prod, it.slot, S.today);
    const span = S.today - addedDay(it);
    const ch = (start) => { const b = baseline(it, start, prod); return p != null && b ? { abs: (p - b) * it.qty, pct: (p - b) / b } : null; };
    const gain = it.purchase_price != null && p != null ? { abs: (p - it.purchase_price) * it.qty, pct: (p - it.purchase_price) / it.purchase_price } : null;
    const shown = list.filter((s) => series(prod, s).length);
    const sub = [prod.source, it.kind === "ebay" ? prod.category : [prod.set, prod.number].filter(Boolean).join(" "), `ajouté le ${dLong(addedDay(it))}`].filter(Boolean);
    const link = safeUrl(prod.url || prod.link);
    const manual = it.kind === "manuel";
    $("#item-body").innerHTML = `
      <div class="it-head">${thumb(prod.image, it.kind, "lg")}<div class="min-w-0 grow">
        <div class="it-badges"><span class="badge">${esc(collOf(it))}</span><span class="badge badge-accent">${esc(slotName(it.slot))}${it.qty > 1 ? ` ×${fmt.number(it.qty)}` : ""}</span></div>
        <div class="it-sub2">${esc(sub.join(" · "))}</div></div></div>
      <div class="kpis kpis-detail">
        ${tile("Valeur actuelle", null, p != null && it.qty > 1 ? `${eur(p)} l'unité` : "", eur(p == null ? null : p * it.qty))}
        ${tile("Sur 1 mois", ch(S.today - 30), span < 30 ? `sur ${span} j` : "")}
        ${tile("Sur 1 an", ch(S.today - 365), span < 365 ? `sur ${span} j` : "")}
        ${tile("Depuis l'ajout", ch(-Infinity), "")}
        ${tile("Plus-value vs achat", gain, it.purchase_price != null ? `acheté ${eur(it.purchase_price)}${it.purchase_date ? ` le ${dayFmt(dayNum(it.purchase_date), { day: "numeric", month: "short", year: "numeric" })}` : ""}` : "prix d'achat non renseigné")}
      </div>
      <div class="chart-head">
        <div class="segmented seg-sm" id="ip" role="group" aria-label="Période">${[["30", "1 mois"], ["365", "1 an"], ["all", "Tout"]].map(([v, l]) => `<button type="button" data-ip="${v}" class="${itemPeriod === v ? "active" : ""}" aria-pressed="${itemPeriod === v}">${l}</button>`).join("")}</div>
        <button type="button" class="btn btn-ghost btn-sm" data-table-toggle="item-table" aria-expanded="false">${icon("list", "icon-sm")}Données</button>
      </div>
      <div class="chart-box sm"><canvas id="item-chart" role="img" aria-label="Évolution du prix de ${esc(it.name)}"></canvas></div>
      <div class="legend">${shown.map((s) => `<span><i class="lkey" style="background:${slotColor(s)}"></i>${esc(slotName(s))}${s === it.slot ? " <em>(votre état)</em>" : ""}</span>`).join("")}${it.purchase_price != null ? `<span><i class="lkey dashed"></i>Prix d'achat</span>` : ""}</div>
      <p class="chart-note" id="item-note" hidden>Les prix sont relevés une fois par jour : la courbe se dessine au fil des jours.</p>
      <div class="table-view" id="item-table" hidden></div>
      <h3 class="sec">Prix actuels</h3>
      ${condCards(prod.slots, list, it.kind, { owned: it.slot })}
      ${it.kind === "ebay" ? RANGE_HINT : ""}
      ${it.kind === "ebay" ? listingsHtml(prod.listings) || `<p class="muted-note">Les annonces de référence réapparaissent au prochain relevé.</p>` : ""}
      ${manual ? `<form class="manual-form" id="manual-form"><label class="label" for="m-price">Nouvelle estimation (€)</label>
        <div class="row-sm"><input class="input" id="m-price" name="price" inputmode="decimal" placeholder="${p != null ? esc(String(p).replace(".", ",")) : "Ex. 120"}"><button class="btn btn-sm" type="submit">${icon("check", "icon-sm")}Mettre à jour</button></div></form>` : ""}
      <div class="it-foot">
        <span>${prod.updated ? `Dernier relevé ${esc(fmt.relative(prod.updated))}` : ""}${prod.error ? ` · <span class="text-warning">${esc(prod.error)}</span>` : ""}</span>
        <span class="row-sm">${!manual ? `<button type="button" class="btn btn-ghost btn-sm" data-it-action="refresh">${icon("refresh", "icon-sm")}Actualiser</button>` : ""}${link ? `<a class="btn btn-ghost btn-sm" href="${esc(link)}" target="_blank" rel="noopener noreferrer">${icon("external-link", "icon-sm")}${it.kind === "ebay" ? "Voir sur eBay" : "Voir la carte"}</a>` : ""}</span>
      </div>
      <h3 class="sec">Mes informations</h3>
      <form class="edit-form" id="edit-form">
        <div class="field"><label class="label" for="e-name">Nom</label><input class="input" id="e-name" name="name" maxlength="120" value="${esc(it.name)}"></div>
        <div class="grid-2">
          ${manual ? "" : `<div class="field"><label class="label" for="e-slot">${it.kind === "ebay" ? "État" : "Variante"}</label><select class="select" id="e-slot" name="slot">${list.map((s) => `<option value="${s}"${s === it.slot ? " selected" : ""}>${esc(slotName(s))}</option>`).join("")}</select></div>`}
          <div class="field"><label class="label" for="e-qty">Quantité</label><input class="input" id="e-qty" name="qty" type="number" inputmode="numeric" min="1" max="9999" value="${it.qty}"></div>
        </div>
        <div class="field"><label class="label" for="e-coll">Collection</label><input class="input" id="e-coll" name="collection" maxlength="40" list="e-colls" value="${esc(collOf(it))}"><datalist id="e-colls">${S.collections.map((c) => `<option value="${esc(c)}">`).join("")}</datalist></div>
        <div class="grid-2">
          <div class="field"><label class="label" for="e-pp">Prix d'achat unitaire <span class="optional">(facultatif)</span></label><input class="input" id="e-pp" name="purchase_price" inputmode="decimal" value="${it.purchase_price != null ? esc(String(it.purchase_price).replace(".", ",")) : ""}"></div>
          <div class="field"><label class="label" for="e-pd">Date d'achat <span class="optional">(facultatif)</span></label><input class="input" id="e-pd" name="purchase_date" type="date" max="${isoDay(S.today)}" value="${esc(it.purchase_date || "")}"></div>
        </div>
        <div class="field"><label class="label" for="e-notes">Notes <span class="optional">(facultatif)</span></label><textarea class="textarea" id="e-notes" name="notes" rows="2" maxlength="500">${esc(it.notes || "")}</textarea></div>
        <div class="edit-actions"><button type="button" class="btn btn-ghost btn-sm danger-text" data-it-action="delete">${icon("trash", "icon-sm")}Retirer de la collection</button><button class="btn btn-primary btn-sm" type="submit" id="e-save">${icon("check", "icon-sm")}Enregistrer</button></div>
      </form>`;
    drawDetailChart(it, prod);
  }

  // Graphique de la fiche seul (changer de période ne touche pas au formulaire en cours de saisie)
  function drawDetailChart(it, prod) {
    const shown = (S.kind_slots[it.kind] || [it.slot]).filter((s) => series(prod, s).length);
    const firsts = shown.map((s) => series(prod, s)[0][0]);
    const histStart = firsts.length ? Math.min(...firsts) : S.today;
    const from = itemPeriod === "all" ? histStart : Math.max(histStart, S.today - Number(itemPeriod));
    const days = [];
    for (let d = from; d <= S.today; d++) days.push(d);
    const sets = shown.map((s) => ({ label: slotName(s), data: days.map((d) => priceAt(prod, s, d)), color: slotColor(s) }));
    const refs = [];
    if (it.purchase_price != null) refs.push({ y: it.purchase_price, label: `Prix d'achat ${eur(it.purchase_price)}` });
    const ai = days.indexOf(addedDay(it));
    if (ai > 0) refs.push({ x: ai, label: "Ajout" });
    $$("#ip [data-ip]").forEach((b) => { b.classList.toggle("active", b.dataset.ip === itemPeriod); b.setAttribute("aria-pressed", String(b.dataset.ip === itemPeriod)); });
    const note = $("#item-note");
    if (note) note.hidden = days.length > 2;
    drawLine("item", $("#item-chart"), days, sets, { refs, endLabels: true });
    renderTable($("#item-table"), days, sets.map((s) => [s.label, s.data]));
  }

  async function itemAction(action, btn) {
    const it = S.items.find((x) => x.id === (detail && detail.id));
    if (!it) return;
    if (action === "delete") {
      if (!(await UI.confirm({ title: "Retirer cet objet ?", message: `« ${it.name} » sortira de votre collection.${it.kind === "manuel" ? " Votre historique de cote sera supprimé." : ""}`, confirmText: "Retirer", danger: true }))) return;
      try {
        await api(`/api/cote/items/${encodeURIComponent(it.id)}/delete`, { body: {} });
        detail = null;
        UI.closeModal("itemModal");
        toast("Objet retiré de la collection.");
        await load(true);
      } catch (e) { notifyError(e); }
      return;
    }
    if (action === "refresh") {
      busy(btn, true);
      try {
        const r = await api("/api/cote/refresh", { body: { key: it.key } });
        if (detail && detail.id === it.id) detail.product = r.product;
        toast("Prix actualisés.");
        await load(true);
        renderDetail();
      } catch (e) { notifyError(e); busy(btn, false); }
    }
  }

  async function submitEdit() {
    const it = S.items.find((x) => x.id === (detail && detail.id));
    if (!it) return;
    const f = new FormData($("#edit-form"));
    const body = { name: f.get("name"), qty: f.get("qty"), collection: f.get("collection"), purchase_price: f.get("purchase_price"), purchase_date: f.get("purchase_date"), notes: f.get("notes") };
    if (f.has("slot")) body.slot = f.get("slot");
    const btn = $("#e-save");
    busy(btn, true);
    try {
      await api(`/api/cote/items/${encodeURIComponent(it.id)}`, { body });
      toast("Modifications enregistrées.");
      await load(true);
      const fresh = S.items.find((x) => x.id === it.id);
      if (detail && fresh && fresh.slot !== it.slot) {
        const r = await api(`/api/cote/product?key=${encodeURIComponent(fresh.key)}`, { silent: true });
        detail.product = r.product;
      }
      renderDetail();
    } catch (e) { notifyError(e); busy(btn, false); }
  }

  async function submitManual() {
    const it = S.items.find((x) => x.id === (detail && detail.id));
    const v = $("#m-price").value.trim();
    if (!it || !v) { $("#m-price").focus(); return; }
    try {
      await api(`/api/cote/items/${encodeURIComponent(it.id)}/price`, { body: { price: v } });
      toast("Cote mise à jour.");
      await load(true);
      const r = await api(`/api/cote/product?key=${encodeURIComponent(it.key)}`, { silent: true });
      if (detail) { detail.product = r.product; renderDetail(); }
    } catch (e) { notifyError(e); }
  }

  async function renameColl(old) {
    const name = await UI.prompt({ title: "Renommer la collection", label: "Nouveau nom", value: old, required: true, attrs: 'maxlength="40"' });
    if (!name || name === old) return;
    try {
      await api("/api/cote/collections/rename", { body: { old, new: name } });
      if (coll === old) { coll = name; localStorage.setItem(LS("coll"), coll); }
      toast("Collection renommée.");
      await load(true);
    } catch (e) { notifyError(e); }
  }

  function exportCsv() {
    const num = (v) => (v == null ? "" : String(Math.round(v * 100) / 100).replace(".", ","));
    const pc = (c) => (c ? num(c.pct * 100) : "");
    const rows = [["Nom", "Collection", "Type", "État", "Quantité", "Prix unitaire (€)", "Valeur (€)", "Sur 1 mois (%)", "Sur 1 an (%)", "Depuis l'ajout (%)", "Prix d'achat unitaire (€)", "Date d'achat", "Ajouté le", "Notes"]];
    for (const it of S.items) {
      const p = itemPrice(it);
      rows.push([it.name, collOf(it), S.kinds[it.kind] || it.kind, slotName(it.slot), it.qty, num(p), num(p == null ? null : p * it.qty),
        pc(change([it], S.today - 30)), pc(change([it], S.today - 365)), pc(change([it], -Infinity)),
        num(it.purchase_price), it.purchase_date || "", it.added, it.notes || ""]);
    }
    const csv = "\ufeff" + rows.map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(";")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `cote-collection-${isoDay(S.today)}.csv`;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  function goSearch() {
    const tab = $('#cote-tabs [data-tab="recherche"]');
    if (tab) tab.click();
    setTimeout(() => $("#q").focus(), 50);
  }

  // ------------------------------------------------------------ Chargement
  async function load(force) {
    clearTimeout(timer);
    try {
      const since = S.stamp && !force ? `?since=${encodeURIComponent(S.stamp)}` : "";
      const r = await api(`/api/cote/data${since}`, { silent: !first && !force });
      if (!r.unchanged) { S = r; render(); }
    } catch (e) {
      if (first || force) notifyError(e);
    }
    first = false;
    timer = setTimeout(() => load(), document.hidden ? 900000 : 300000);
  }

  // ------------------------------------------------------------ Événements
  function onClick(e) {
    const t = e.target;
    let b;
    if ((b = t.closest("[data-coll]"))) { coll = b.dataset.coll; localStorage.setItem(LS("coll"), coll); render(); return; }
    if ((b = t.closest("#period [data-p]"))) { period = b.dataset.p; localStorage.setItem(LS("period"), period); render(); return; }
    if ((b = t.closest("#split-by [data-by]"))) { splitBy = b.dataset.by; renderSplit(visibleItems()); return; }
    if ((b = t.closest("[data-rename]"))) { renameColl(b.dataset.rename); return; }
    if ((b = t.closest("[data-item]"))) { openItem(b.dataset.item); return; }
    if ((b = t.closest("[data-go-search]"))) { goSearch(); return; }
    if ((b = t.closest("#kind [data-kind]"))) { setKind(b.dataset.kind); $("#q").focus(); return; }
    if ((b = t.closest("[data-cat]"))) { doSearch(b.dataset.cat); return; }
    if ((b = t.closest("[data-add-slot]")) && result) {
      openAdd({ kind: "ebay", query: result.query, category: result.requested, name: result.name, image: result.image, slots: result.slots, slot: b.dataset.addSlot });
      return;
    }
    if ((b = t.closest("[data-add-card]")) && result) {
      const c = (result.results || [])[Number(b.dataset.addCard)];
      if (!c) return;
      const list = S.kind_slots[c.kind] || [];
      openAdd({ kind: c.kind, key: c.key, name: c.name, image: c.image, slots: c.slots, slot: list.find((s) => c.slots[s]) || list[0] });
      return;
    }
    if ((b = t.closest("#manual-add"))) { openAdd({ kind: "manuel", name: $("#q").value.trim(), slot: "manuel" }); return; }
    if ((b = t.closest("[data-table-toggle]"))) {
      const el = document.getElementById(b.dataset.tableToggle);
      if (el) { el.hidden = !el.hidden; b.setAttribute("aria-expanded", String(!el.hidden)); }
      return;
    }
    if ((b = t.closest("#ip [data-ip]")) && detail) {
      itemPeriod = b.dataset.ip;
      const it = S.items.find((x) => x.id === detail.id);
      if (it) drawDetailChart(it, detail.product || prodOf(it) || {});
      return;
    }
    if ((b = t.closest("[data-it-action]"))) { itemAction(b.dataset.itAction, b); }
  }
  function onSubmit(e) {
    const id = e.target.id;
    if (!["search-form", "add-form", "edit-form", "manual-form"].includes(id)) return;
    e.preventDefault();
    if (id === "search-form") doSearch();
    else if (id === "add-form") submitAdd();
    else if (id === "edit-form") submitEdit();
    else submitManual();
  }
  for (const root of [$("#main"), $("#page-modals")]) {
    if (!root) continue;
    root.addEventListener("click", onClick);
    root.addEventListener("submit", onSubmit);
  }
  $("#sort").addEventListener("change", (e) => { sortBy = e.target.value; localStorage.setItem(LS("sort"), sortBy); renderItems(visibleItems()); });
  $("#export").addEventListener("click", exportCsv);
  $("#go-search").addEventListener("click", goSearch);
  $("#cote-tabs").addEventListener("tab:change", (e) => { if (e.detail === "collection" && S.items.length) render(); });
  $("#itemModal").addEventListener("modal:close", () => { detail = null; destroyChart("item"); });
  const onVisible = () => { if (!document.hidden) load(); };
  const onTheme = () => { if (S.items.length) render(); if (result) renderResults(); if (detail) renderDetail(); };
  document.addEventListener("visibilitychange", onVisible);
  document.addEventListener("theme:change", onTheme);
  window.__coteCleanup = () => {
    clearTimeout(timer);
    document.removeEventListener("visibilitychange", onVisible);
    document.removeEventListener("theme:change", onTheme);
    Object.keys(charts).forEach(destroyChart);
  };

  setKind("ebay");
  load(true);
})();
