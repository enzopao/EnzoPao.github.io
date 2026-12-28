/* Annonces */
(function () {
  const { $, $$, toast } = UI;
  let level = "info";

  $("#n-level").addEventListener("click", (e) => {
    const b = e.target.closest("[data-level]");
    if (!b) return;
    level = b.dataset.level;
    $$("#n-level button").forEach((x) => x.classList.toggle("active", x === b));
  });

  $("#news-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const title = $("#n-title").value.trim();
    if (!title) return toast("Le titre est obligatoire.", "warning");
    UI.closeModal("newsModal");
    const res = await UI.withAdminPin("/api/admin/news/action", {
      action: "add", title, content: $("#n-content").value.trim(), level,
    }, { success: "Annonce publiée." });
    if (res) UI.softReload();
  });

  $$("[data-delete]").forEach((b) => b.addEventListener("click", async () => {
    if (!(await UI.confirm({ title: "Supprimer cette annonce ?", message: "Elle disparaîtra de l'accueil des utilisateurs.", confirmText: "Supprimer", danger: true }))) return;
    const res = await UI.withAdminPin("/api/admin/news/action", { action: "delete", id: b.dataset.delete }, { success: "Annonce supprimée." });
    if (res) UI.softReload();
  }));
})();
