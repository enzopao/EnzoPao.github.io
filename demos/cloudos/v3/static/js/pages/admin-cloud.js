/* Quotas de stockage */
(function () {
  const { $, $$, api, esc, fmt, icon, notifyError } = UI;
  let target = null;

  async function load() {
    try {
      const { stats } = await api("/api/admin/cloud/data");
      let used = 0, max = 0, alerts = 0;
      stats.sort((a, b) => b.used - a.used);
      $("#quota-body").innerHTML = stats.map((s) => {
        used += s.used; max += s.max;
        const pct = s.max ? Math.min(100, (s.used / s.max) * 100) : 0;
        if (pct >= 80) alerts++;
        const tone = pct >= 90 ? "danger" : pct >= 80 ? "warning" : "";
        return `<tr>
          <td><div class="user-cell"><span class="avatar sm">${esc(fmt.initials(s.user))}</span><span class="fw-600">${esc(s.user)}</span></div></td>
          <td class="quota-bar"><div class="row"><div class="progress ${tone} grow"><span style="width:${pct.toFixed(1)}%"></span></div><span class="text-sm text-subtle tabular" style="width:44px;text-align:right">${pct.toFixed(0)} %</span></div></td>
          <td class="num hide-sm muted">${fmt.bytes(s.used)}</td>
          <td class="num fw-600">${fmt.bytes(s.max)}</td>
          <td class="actions"><button class="btn btn-ghost btn-sm" data-user="${esc(s.user)}" data-max="${s.max}">${icon("edit", "icon-sm")}Modifier</button></td>
        </tr>`;
      }).join("") || `<tr><td colspan="5">${UI.emptyState({ iconName: "users", title: "Aucun utilisateur", text: "Aucun compte ne dispose d'un Drive." })}</td></tr>`;
      $("#k-used").textContent = fmt.bytes(used);
      $("#k-max").textContent = fmt.bytes(max);
      $("#k-used-meta").textContent = max ? `${((used / max) * 100).toFixed(1)} % de la capacité allouée` : "";
      $("#k-alert").textContent = alerts;
      $$("[data-user]").forEach((b) => b.addEventListener("click", () => {
        target = b.dataset.user;
        $("#quotaModal-title").textContent = `Quota de ${target}`;
        $("#q-value").value = +(b.dataset.max / 1024 ** 3).toFixed(2);
        UI.openModal("quotaModal");
      }));
    } catch (e) { notifyError(e); }
  }

  $("#q-presets").addEventListener("click", (e) => { const c = e.target.closest("[data-v]"); if (c) $("#q-value").value = c.dataset.v; });
  $("#quota-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const quota = parseFloat($("#q-value").value);
    if (!(quota > 0)) return;
    UI.closeModal("quotaModal");
    const res = await UI.withAdminPin("/api/admin/cloud/update_quota", { username: target, quota_gb: quota }, { success: "Quota mis à jour." });
    if (res) load();
  });
  $("#refresh").addEventListener("click", load);
  load();
})();
