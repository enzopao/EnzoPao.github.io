/* Maintenance : bandeau + applications suspendues */
(function () {
  const { $, $$ } = UI;
  const msg = $("#message");
  const toggles = $$(".app-toggle");
  const blocked = () => toggles.filter((t) => t.checked).map((t) => t.value);
  const initial = JSON.stringify([msg.value, blocked()]);

  function refresh() {
    const text = msg.value;
    $("#counter").textContent = `${text.length} / 500`;
    $("#preview").textContent = text;
    $("#preview-wrap").hidden = !text.trim();
    $("#clear").hidden = !text;
    toggles.forEach((t) => { t.closest(".list-item").querySelector(".app-state").hidden = !t.checked; });
    const n = blocked().length;
    $("#st-count").textContent = n;
    $("#st-banner").innerHTML = text.trim() ? '<span class="badge badge-warning">Actif</span>' : '<span class="badge">Désactivé</span>';
    $("#dirty").hidden = JSON.stringify([msg.value, blocked()]) === initial;
  }

  msg.addEventListener("input", refresh);
  toggles.forEach((t) => t.addEventListener("change", refresh));
  $("#clear").addEventListener("click", () => { msg.value = ""; refresh(); msg.focus(); });
  $("#all-on").addEventListener("click", () => { toggles.forEach((t) => (t.checked = true)); refresh(); });
  $("#all-off").addEventListener("click", () => { toggles.forEach((t) => (t.checked = false)); refresh(); });

  $("#save").addEventListener("click", async () => {
    const res = await UI.withAdminPin("/api/admin/maintenance/save", { message: msg.value, blocked_apps: blocked() }, {
      success: "Paramètres de maintenance appliqués.",
    });
    if (res) UI.softReload();
  });

  window.addEventListener("beforeunload", (e) => { if (!$("#dirty").hidden) { e.preventDefault(); e.returnValue = ""; } });
  refresh();
})();
