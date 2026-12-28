/* Vue d'ensemble administrateur : jauges en direct, alimentation, blocage IP */
(function () {
  const { $, $$, api, toast, notifyError } = UI;
  const CIRC = 2 * Math.PI * 52;
  const history = [];

  function setGauge(name, value) {
    const g = $(`[data-gauge="${name}"]`);
    if (!g) return;
    const v = Math.max(0, Math.min(100, Number(value) || 0));
    g.querySelector(".fg").style.strokeDashoffset = CIRC * (1 - v / 100);
    g.querySelector(".gauge-val span").textContent = Math.round(v);
    g.classList.toggle("warn", v >= 70 && v < 90);
    g.classList.toggle("crit", v >= 90);
  }

  function drawSpark() {
    const svg = $("#cpu-spark");
    if (!svg || history.length < 2) return;
    const w = 600, h = 80, max = 100;
    const step = w / (60 - 1);
    const start = w - (history.length - 1) * step;
    const pts = history.map((v, i) => [start + i * step, h - (v / max) * (h - 6) - 3]);
    const line = pts.map((p, i) => (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" ");
    svg.querySelector(".line").setAttribute("d", line);
    svg.querySelector(".area").setAttribute("d", `${line} L ${w} ${h} L ${pts[0][0].toFixed(1)} ${h} Z`);
  }

  function render(info) {
    setGauge("cpu", info.cpu);
    setGauge("ram", info.ram_usage);
    setGauge("disk", info.disk_percent);
    $("#ram-sub").textContent = `${info.ram_used} / ${info.ram_total} Go`;
    $("#disk-sub").textContent = `${info.disk_used} / ${info.disk_total} Go`;
    $("#uptime").textContent = info.uptime;
    if (info.load) $("#load-avg").textContent = "Charge moyenne " + info.load.join(" · ");
    history.push(Number(info.cpu) || 0);
    if (history.length > 60) history.shift();
    drawSpark();

    const worst = Math.max(info.cpu, info.ram_usage, info.disk_percent);
    const badge = $("#health-badge");
    if (worst >= 90) { badge.className = "badge badge-danger"; badge.innerHTML = '<span class="dot"></span>Critique'; }
    else if (worst >= 75) { badge.className = "badge badge-warning"; badge.innerHTML = '<span class="dot"></span>Sous tension'; }
    else { badge.className = "badge badge-success"; badge.innerHTML = '<span class="dot"></span>Opérationnel'; }
  }

  async function poll() {
    if (document.hidden) return;
    try { render(await api("/api/admin/sysinfo", { silent: true })); } catch (_) { /* serveur occupé : on réessaie */ }
  }

  render(UI.data("page-data") || {});
  setTimeout(poll, 1200);
  setInterval(poll, 5000);

  // --- Alimentation
  $$("[data-power]").forEach((btn) => btn.addEventListener("click", async () => {
    const reboot = btn.dataset.power === "reboot";
    const ok = await UI.confirm({
      title: reboot ? "Redémarrer le serveur ?" : "Éteindre le serveur ?",
      message: "Tous les services seront interrompus" + (reboot ? " pendant le redémarrage." : ". Un accès physique sera nécessaire pour le rallumer."),
      confirmText: reboot ? "Redémarrer" : "Éteindre", danger: true,
    });
    if (!ok) return;
    const res = await UI.withAdminPin("/api/admin/power", { action: btn.dataset.power });
    if (res) toast(reboot ? "Redémarrage en cours… la page se rechargera automatiquement." : "Extinction en cours.", "info", 10000);
    if (res && reboot) setTimeout(() => location.reload(), 45000);
  }));

  // --- Blocage rapide d'une IP suspecte
  $$("[data-ban]").forEach((btn) => btn.addEventListener("click", async () => {
    const ip = btn.dataset.ban;
    const res = await UI.withAdminPin("/api/admin/firewall/action", { action: "add", ip }, {
      title: `Bloquer ${ip} ?`, message: "Cette adresse n'aura plus accès au serveur.", success: `${ip} a été ajoutée au pare-feu.`,
    });
    if (res) { btn.disabled = true; btn.innerHTML = UI.icon("check", "icon-sm") + "Bloquée"; }
  }));
})();
