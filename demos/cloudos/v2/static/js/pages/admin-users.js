/* Administration des utilisateurs */
(function () {
  const { $, $$, toast } = UI;

  // --- Recherche et filtre par groupe
  let group = "all";
  function filter() {
    const q = $("#search").value.trim().toLowerCase();
    let visible = 0;
    $$("#users-table tbody tr").forEach((tr) => {
      const show = tr.dataset.search.includes(q) && (group === "all" || tr.dataset.group === group);
      tr.hidden = !show;
      if (show) visible++;
    });
    $("#no-result").hidden = visible > 0;
    $("#users-table").hidden = visible === 0;
  }
  $("#search").addEventListener("input", filter);
  $("#group-filter").addEventListener("click", (e) => {
    const b = e.target.closest("[data-group]");
    if (!b) return;
    group = b.dataset.group;
    $$("#group-filter button").forEach((x) => x.classList.toggle("active", x === b));
    filter();
  });

  // --- Modale ajout / modification
  const modalTitle = $("#userModal-title");
  function openForm(user) {
    const edit = !!user;
    $("#m-action").value = edit ? "edit" : "add";
    modalTitle.textContent = edit ? `Modifier @${user.username}` : "Nouvel utilisateur";
    $("#m-username").value = edit ? user.username : "";
    $("#m-username").disabled = edit;
    $("#m-prenom").value = edit ? user.prenom : "";
    $("#m-nom").value = edit ? user.nom : "";
    $("#m-date").value = edit ? user.date : "";
    $("#m-group").value = edit ? user.group : $("#m-group").options[0]?.value || "";
    $("#m-password").value = "";
    $("#m-pin").value = "";
    $("#m-password").placeholder = edit ? "Laisser vide pour conserver" : "Mot de passe initial";
    $("#m-pin").placeholder = edit ? "Laisser vide pour conserver" : "1234";
    $("#pwd-hint").textContent = edit ? "Renseignez uniquement pour réinitialiser." : "Communiquez-le à l'utilisateur.";
    const apps = edit ? user.apps || [] : [];
    $$('#user-form input[name="apps"]').forEach((c) => (c.checked = apps.includes(c.value)));
    $("#pin-warning").hidden = true;
    UI.openModal("userModal");
  }
  $("#m-pin").addEventListener("input", () => { $("#pin-warning").hidden = !($("#m-action").value === "edit" && $("#m-pin").value); });

  $("#btn-add").addEventListener("click", () => openForm(null));
  $$("[data-edit]").forEach((b) => b.addEventListener("click", () => openForm(JSON.parse(b.dataset.edit))));

  $("#user-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const action = $("#m-action").value;
    const payload = {
      action,
      username: $("#m-username").value.trim(),
      prenom: $("#m-prenom").value.trim(),
      nom: $("#m-nom").value.trim(),
      date_naissance: $("#m-date").value,
      groups: [$("#m-group").value],
      password: $("#m-password").value,
      user_pin: $("#m-pin").value.trim(),
      installed_apps: $$('#user-form input[name="apps"]:checked').map((c) => c.value),
    };
    if (!/^[a-zA-Z0-9._-]{2,32}$/.test(payload.username)) return toast("Identifiant invalide (lettres, chiffres, . _ - uniquement).", "warning");
    if (action === "add" && (!payload.password || !payload.user_pin)) return toast("Le mot de passe et le code PIN sont obligatoires.", "warning");
    if (payload.user_pin && !/^\d{4}$/.test(payload.user_pin)) return toast("Le code PIN doit contenir exactement 4 chiffres.", "warning");

    const res = await UI.withAdminPin("/api/admin/users/action", payload, {
      success: action === "add" ? "Utilisateur créé." : "Modifications enregistrées.",
    });
    if (res) UI.softReload();
  });

  // --- Suppression
  $$("[data-delete]").forEach((b) => b.addEventListener("click", async () => {
    const username = b.dataset.delete;
    const ok = await UI.confirm({
      title: `Supprimer @${username} ?`,
      message: "Le compte sera supprimé définitivement. Ses fichiers du Drive restent sur le disque.",
      confirmText: "Supprimer", danger: true,
    });
    if (!ok) return;
    const res = await UI.withAdminPin("/api/admin/users/action", { action: "delete", username }, { success: "Utilisateur supprimé." });
    if (res) UI.softReload();
  }));

  // --- Révocation des appareils de confiance
  $$("[data-reset-devices]").forEach((b) => b.addEventListener("click", async () => {
    const username = b.dataset.resetDevices;
    const res = await UI.withAdminPin("/api/admin/users/action", { action: "reset_devices", username }, {
      title: "Révoquer les appareils", message: `Les appareils de confiance de @${username} devront être liés à nouveau.`,
      success: "Appareils révoqués.",
    });
    if (res) UI.softReload();
  }));

  // --- Réinitialisation de la double authentification (téléphone perdu)
  $$("[data-reset-2fa]").forEach((b) => b.addEventListener("click", async () => {
    const username = b.getAttribute("data-reset-2fa");
    const res = await UI.withAdminPin("/api/admin/users/action", { action: "reset_2fa", username }, {
      title: "Réinitialiser la double authentification",
      message: `@${username} pourra se connecter avec le seul mot de passe, puis réactiver l'A2F depuis le menu du compte.`,
      success: "Double authentification réinitialisée.",
    });
    if (res) UI.softReload();
  }));
})();
