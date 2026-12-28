/* Administration des jeux (quiz) */
(function () {
  const { $, $$ } = UI;
  let target = null;

  async function run(action, extra, success) {
    const res = await UI.withAdminPin("/api/admin/games/action", { game: "quiz", action, ...extra }, { success });
    if (res) UI.softReload();
  }

  $$("[data-action]").forEach((b) => b.addEventListener("click", async () => {
    if (b.dataset.confirm && !(await UI.confirm({ title: b.dataset.confirm, message: "Cette action est irréversible.", confirmText: "Confirmer", danger: true }))) return;
    run(b.dataset.action, { game_id: b.dataset.game, target_user: b.dataset.user }, "Action effectuée.");
  }));

  $$("[data-edit]").forEach((b) => b.addEventListener("click", () => {
    target = b.dataset.edit;
    $("#scoreModal-title").textContent = `Score de @${target}`;
    $("#e-score").value = b.dataset.score;
    $("#e-games").value = b.dataset.games;
    UI.openModal("scoreModal");
  }));

  // Clôture des paris sportifs
  $$("[data-settle]").forEach((b) => b.addEventListener("click", async () => {
    const id = b.dataset.settle;
    const sel = $(`[data-winner="${CSS.escape(id)}"]`);
    const label = sel.options[sel.selectedIndex].text;
    if (!(await UI.confirm({ title: "Valider ce résultat ?", message: `Résultat retenu : ${label}. Les gains seront crédités immédiatement.`, confirmText: "Valider" }))) return;
    const res = await UI.withAdminPin("/api/admin/games/action", { game: "pari", action: "settle", event_id: id, winner: sel.value }, { success: "Paris clôturés." });
    if (res) UI.softReload();
  }));
  $$("[data-refund]").forEach((b) => b.addEventListener("click", async () => {
    if (!(await UI.confirm({ title: "Rembourser ce pari ?", message: "La mise est rendue au joueur et le pari est annulé.", confirmText: "Rembourser", danger: true }))) return;
    const res = await UI.withAdminPin("/api/admin/games/action", { game: "pari", action: "refund", bet_id: b.dataset.refund }, { success: "Pari remboursé." });
    if (res) UI.softReload();
  }));
  $$("[data-cancel]").forEach((b) => b.addEventListener("click", async () => {
    if (!(await UI.confirm({ title: "Annuler cet événement ?", message: "Toutes les mises en attente seront remboursées.", confirmText: "Rembourser", danger: true }))) return;
    const res = await UI.withAdminPin("/api/admin/games/action", { game: "pari", action: "cancel", event_id: b.dataset.cancel }, { success: "Mises remboursées." });
    if (res) UI.softReload();
  }));

  $("#score-form").addEventListener("submit", (e) => {
    e.preventDefault();
    UI.closeModal("scoreModal");
    run("edit_score", { target_user: target, score: $("#e-score").value, games: $("#e-games").value }, "Score mis à jour.");
  });
})();
