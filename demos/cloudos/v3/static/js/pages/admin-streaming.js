/* Plateformes de streaming proposées dans CinéVerse */
(function () {
  const { $, $$, api, esc, icon, toast, notifyError, busy } = UI;
  const body = $("#rows");

  function addRow(p = { name: "", url: "" }) {
    const tr = document.createElement("tr");
    tr.innerHTML = `
      <td><input class="input input-sm p-name" value="${esc(p.name)}" placeholder="Netflix"></td>
      <td><input class="input input-sm p-url" type="url" value="${esc(p.url)}" placeholder="https://…"></td>
      <td class="actions"><button class="btn btn-ghost btn-icon btn-sm" title="Retirer">${icon("trash")}</button></td>`;
    tr.querySelector("button").addEventListener("click", () => { tr.parentNode.removeChild(tr); refreshEmpty(); });
    body.appendChild(tr);
    refreshEmpty();
    return tr;
  }

  function refreshEmpty() {
    const none = !body.children.length;
    $("#empty").hidden = !none;
    $("#empty").innerHTML = none ? UI.emptyState({ iconName: "tv", title: "Aucune plateforme", text: "Ajoutez les services de streaming que vos utilisateurs peuvent ouvrir depuis CinéVerse." }) : "";
  }

  (UI.data("page-data") || []).forEach(addRow);
  refreshEmpty();

  $("#add").addEventListener("click", () => addRow().querySelector("input").focus());
  $("#save").addEventListener("click", async (e) => {
    const platforms = $$("#rows tr").map((tr) => ({ name: $(".p-name", tr).value.trim(), url: $(".p-url", tr).value.trim() }))
      .filter((p) => p.name && p.url);
    if (platforms.some((p) => !/^https?:\/\//.test(p.url))) return toast("Chaque adresse doit commencer par http:// ou https://", "warning");
    busy(e.currentTarget, true);
    try {
      await api("/api/cinema/streaming/save_config", { body: { platforms } });
      toast("Configuration enregistrée.");
    } catch (err) { notifyError(err); }
    busy(e.currentTarget, false);
  });
})();
