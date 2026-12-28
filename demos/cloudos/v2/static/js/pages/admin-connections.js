/* Historique des connexions */
(function () {
  const { $, $$, api, esc, fmt, icon, notifyError } = UI;
  let events = [], status = "all", chart = null;

  function renderRows() {
    const q = $("#q").value.trim().toLowerCase();
    const rows = events.filter((e) =>
      (status === "all" || e.status === status) &&
      `${e.user} ${e.ip} ${e.timestamp}`.toLowerCase().includes(q));
    $("#count").textContent = rows.length;
    $("#rows").innerHTML = rows.slice(0, 500).map((e) => {
      const ok = e.status === "success";
      return `<tr>
        <td><span class="badge ${ok ? "badge-success" : "badge-danger"}">${icon(ok ? "check" : "x", "icon-sm")}${ok ? "Réussie" : "Refusée"}</span></td>
        <td><div class="user-cell"><span class="avatar sm">${esc(fmt.initials(e.user))}</span><span class="fw-500">${esc(e.user)}</span></div></td>
        <td class="mono">${esc(e.ip)}</td>
        <td class="hide-sm muted">${esc(e.method)}</td>
        <td class="num muted nowrap">${esc(fmt.datetime(e.timestamp.replace(" ", "T")))}</td>
      </tr>`;
    }).join("") || `<tr><td colspan="5">${UI.emptyState({ iconName: "search", title: "Aucun résultat", text: "Modifiez votre recherche ou le filtre." })}</td></tr>`;
  }

  function renderChart(series) {
    const c = UI.chartColors();
    const data = {
      labels: series.map((s) => s.date),
      datasets: [
        { label: "Réussies", data: series.map((s) => s.success), backgroundColor: c.accent, borderRadius: 4, maxBarThickness: 22 },
        { label: "Refusées", data: series.map((s) => s.failed), backgroundColor: c.danger, borderRadius: 4, maxBarThickness: 22 },
      ],
    };
    if (chart) { chart.data = data; chart.update(); return; }
    chart = new Chart($("#chart"), {
      type: "bar", data,
      options: {
        plugins: { legend: { position: "top", align: "end" } },
        scales: {
          x: { stacked: true, grid: { display: false } },
          y: { stacked: true, beginAtZero: true, ticks: { precision: 0 }, grid: { color: c.grid } },
        },
      },
    });
  }

  async function load() {
    try {
      const data = await api("/api/admin/connections/data");
      events = data.realtime || [];
      $("#s-success").textContent = data.stats.total_success;
      $("#s-failed").textContent = data.stats.total_failed;
      $("#s-avg").textContent = fmt.number(data.stats.average_daily, 1);
      $("#s-ips").textContent = data.stats.unique_ips;
      renderChart(data.series || []);
      renderRows();
    } catch (e) { notifyError(e); }
  }

  $("#q").addEventListener("input", UI.debounce(renderRows, 150));
  $("#status").addEventListener("click", (e) => {
    const b = e.target.closest("[data-s]");
    if (!b) return;
    status = b.dataset.s;
    $$("#status button").forEach((x) => x.classList.toggle("active", x === b));
    renderRows();
  });
  $("#refresh").addEventListener("click", load);
  UI.applyChartDefaults();
  load();
})();
