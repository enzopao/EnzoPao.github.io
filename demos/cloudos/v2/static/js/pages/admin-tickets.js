/* Tickets d'assistance */
(function () {
  const { $, $$, toast } = UI;
  let replyId = null;

  function filter(f) {
    let shown = 0;
    $$(".ticket-card").forEach((c) => {
      const s = c.dataset.status;
      const show = f === "all" || (f === "active" ? s === "Ouvert" : s === f);
      c.hidden = !show;
      if (show) shown++;
    });
    $("#no-ticket").hidden = shown > 0;
  }
  $("#ticket-tabs").addEventListener("click", (e) => {
    const b = e.target.closest("[data-f]");
    if (!b) return;
    $$("#ticket-tabs button").forEach((x) => x.classList.toggle("active", x === b));
    filter(b.dataset.f);
  });
  filter("active");

  async function run(action, id, extra = {}, success) {
    const res = await UI.withAdminPin("/api/admin/tickets/action", { action, ticket_id: id, ...extra }, { success });
    if (res) UI.softReload();
  }

  $$("[data-reply]").forEach((b) => b.addEventListener("click", () => {
    replyId = b.dataset.reply;
    $("#replyModal-title").textContent = `Répondre à ${b.dataset.user}`;
    $("#r-text").value = "";
    UI.openModal("replyModal");
  }));
  $("#reply-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const text = $("#r-text").value.trim();
    if (!text) return toast("Écrivez une réponse.", "warning");
    UI.closeModal("replyModal");
    run("reply", replyId, { reponse: text }, "Réponse envoyée.");
  });

  $$("[data-act]").forEach((b) => b.addEventListener("click", async () => {
    const act = b.dataset.act;
    if (act === "delete" && !(await UI.confirm({ title: "Supprimer ce ticket ?", confirmText: "Supprimer", danger: true }))) return;
    const msg = { close: "Ticket clôturé.", reopen: "Ticket rouvert.", delete: "Ticket supprimé." }[act];
    run(act, b.dataset.id, {}, msg);
  }));
})();
