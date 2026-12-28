/* Pare-feu */
(function () {
  const { $, $$, api, esc, icon, notifyError, toast } = UI;
  const IPV4 = /^(\d{1,3}\.){3}\d{1,3}$/;
  const IPV6 = /^[0-9a-fA-F:]+$/;

  async function act(action, ip) {
    const res = await UI.withAdminPin("/api/admin/firewall/action", { action, ip }, {
      title: action === "add" ? `Bloquer ${ip} ?` : `Débloquer ${ip} ?`,
      success: action === "add" ? `${ip} est désormais bloquée.` : `${ip} a été débloquée.`,
    });
    if (res) load();
    return res;
  }

  async function load() {
    try {
      const data = await api("/api/admin/firewall/data");
      const banned = data.banned_ips || [];
      $("#ban-count").textContent = banned.length;
      $("#banned-list").innerHTML = banned.length
        ? `<div class="list">${banned.map((ip) => `
            <div class="list-item ip-row">
              <span class="stat-icon" style="width:32px;height:32px;margin:0;background:var(--danger-soft);color:var(--danger)">${icon("ban", "icon-sm")}</span>
              <div class="grow"><div class="title mono">${esc(ip)}</div><div class="sub">Accès refusé sur toutes les pages</div></div>
              <button class="btn btn-sm" data-unban="${esc(ip)}">${icon("unlock", "icon-sm")}Débloquer</button>
            </div>`).join("")}</div>`
        : UI.emptyState({ iconName: "shield-check", title: "Aucune adresse bloquée", text: "Ajoutez une adresse IP pour lui interdire l'accès au serveur." });

      const suspects = (data.suspects || []).filter((s) => !banned.includes(s.ip) && s.ip !== window.MY_IP);
      $("#suspects").innerHTML = suspects.length
        ? `<div class="list">${suspects.slice(0, 6).map((s) => `
            <div class="list-item">
              <div class="grow"><div class="title mono">${esc(s.ip)}</div><div class="sub">${s.count} échec(s) de connexion</div></div>
              <button class="btn btn-soft-danger btn-sm" data-ban="${esc(s.ip)}">${icon("ban", "icon-sm")}Bloquer</button>
            </div>`).join("")}</div>`
        : `<div class="card-body text-sm text-subtle">Aucune adresse suspecte non bloquée.</div>`;

      $$("[data-unban]").forEach((b) => b.addEventListener("click", () => act("delete", b.dataset.unban)));
      $$("#suspects [data-ban]").forEach((b) => b.addEventListener("click", () => act("add", b.dataset.ban)));
    } catch (e) { notifyError(e); }
  }

  $("#ban-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const ip = $("#new-ip").value.trim();
    if (!IPV4.test(ip) && !IPV6.test(ip)) return toast("Adresse IP invalide.", "warning");
    if (await act("add", ip)) $("#new-ip").value = "";
  });

  load();
})();
