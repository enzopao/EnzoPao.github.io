/* Accueil utilisateur */
(function () {
  const { $, $$, api, toast, notifyError, busy, openModal, closeModal } = UI;
  const page = UI.data("page-data") || {};

  // Met à jour la version bureau (#id) et la version mobile ([data-bind]) d'une même information
  function bind(key, text) {
    const el = document.getElementById(key);
    if (el) el.textContent = text;
    $$(`[data-bind="${key}"]`).forEach((x) => { x.textContent = text; });
  }

  // --- Salutation et date
  function refreshClock() {
    const now = new Date();
    const h = now.getHours();
    bind("greeting", h >= 5 && h < 18 ? "Bonjour" : "Bonsoir");
    const d = now.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
    const t = now.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
    bind("today", d.charAt(0).toUpperCase() + d.slice(1) + " · " + t);
  }
  refreshClock();
  clearInterval(window.__cloudosClock);
  window.__cloudosClock = setInterval(refreshClock, 30000);

  // --- Météo (wttr.in, appel depuis le navigateur)
  let city = localStorage.getItem("weather_city") || "";
  async function loadWeather() {
    try {
      const res = await fetch(`https://wttr.in/${encodeURIComponent(city)}?format=j1`);
      const data = await res.json();
      bind("w-temp", data.current_condition[0].temp_C + "°");
      bind("w-loc", city || data.nearest_area[0].areaName[0].value);
    } catch (_) {
      bind("w-temp", "--°");
      bind("w-loc", city || "Indisponible");
    }
  }
  async function editCity() {
    const value = await UI.prompt({
      title: "Ville pour la météo", label: "Ville", value: city, placeholder: "Ex. Lyon",
      hint: "Laissez vide pour une détection automatique.", confirmText: "Enregistrer",
    });
    if (value === null) return;
    city = value;
    if (value) localStorage.setItem("weather_city", value);
    else localStorage.removeItem("weather_city");
    bind("w-loc", "…");
    loadWeather();
  }
  $$("#weather, [data-weather]").forEach((b) => b.addEventListener("click", editCity));
  loadWeather();

  // --- Anniversaire
  const bday = $("#birthday");
  if (bday) {
    if (sessionStorage.getItem("bday_dismissed")) bday.hidden = true;
    else $("#bday-close").onclick = () => { sessionStorage.setItem("bday_dismissed", "1"); bday.hidden = true; };
  }

  // --- Appareil de confiance
  function renderDevice() {
    const linked = !!localStorage.getItem("cloudos_device_token");
    const badge = $("#device-badge");
    const btn = $("#device-btn");
    badge.textContent = linked ? "Lié" : "Non lié";
    badge.className = "badge " + (linked ? "badge-success" : "");
    btn.innerHTML = linked ? UI.icon("x") + "Délier cet appareil" : UI.icon("link") + "Lier cet appareil";
    btn.className = "btn btn-block mt-4 " + (linked ? "" : "btn-soft");
  }
  $("#device-btn").addEventListener("click", async (e) => {
    const btn = e.currentTarget;
    const token = localStorage.getItem("cloudos_device_token");
    busy(btn, true);
    try {
      if (token) {
        await api("/api/auth/unlink_device", { body: { token } });
        localStorage.removeItem("cloudos_device_token");
        localStorage.removeItem("cloudos_username");
        toast("Cet appareil n'est plus lié à votre compte.");
      } else {
        const res = await api("/api/auth/link_device", { body: {} });
        localStorage.setItem("cloudos_device_token", res.token);
        localStorage.setItem("cloudos_username", res.username);
        toast("Appareil lié : vous pourrez vous connecter avec votre code PIN.");
      }
    } catch (err) { notifyError(err); }
    busy(btn, false);
    renderDevice();
  });
  renderDevice();

  // --- Catalogue
  $$("#storeModal [data-app]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const uninstall = btn.dataset.action === "delete";
      if (uninstall && !(await UI.confirm({ title: "Retirer cette application ?", message: "Vos données sont conservées : vous pourrez la réinstaller à tout moment.", confirmText: "Retirer", danger: true }))) return;
      busy(btn, true);
      try {
        await api("/api/apps/action", { body: { app_id: btn.dataset.app, action: btn.dataset.action } });
        await UI.softReload();
        toast(uninstall ? "Application retirée." : "Application installée.");
      } catch (err) { busy(btn, false); notifyError(err); }
    });
  });

  // --- Assistance
  $("#support-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const text = $("#ticket-text").value.trim();
    if (!text) return $("#ticket-text").focus();
    const btn = $("#ticket-submit");
    busy(btn, true);
    try {
      await api("/api/tickets/new", { body: { type: $("#ticket-type").value, text } });
      toast("Votre demande a bien été envoyée.");
      closeModal("supportModal");
      UI.softReload();
    } catch (err) { busy(btn, false); notifyError(err); }
  });

  // --- Profil
  async function saveProfile(prefix, btn) {
    const payload = {
      prenom: $(`#${prefix}-prenom`).value.trim(),
      nom: $(`#${prefix}-nom`).value.trim(),
      date_naissance: $(`#${prefix}-date`).value,
    };
    if (!payload.prenom || !payload.nom || !payload.date_naissance) return toast("Merci de remplir tous les champs.", "warning");
    busy(btn, true);
    try {
      await api("/api/user/profile", { body: payload });
      toast("Profil enregistré.");
      closeModal("completeProfileModal");
      closeModal("profileModal");
      UI.softReload();
    } catch (err) { busy(btn, false); notifyError(err); }
  }
  $("#profile-form").addEventListener("submit", (e) => { e.preventDefault(); saveProfile("i", $("#profile-submit")); });
  $("#complete-form").addEventListener("submit", (e) => { e.preventDefault(); saveProfile("c", $("#complete-submit")); });

  $("#password-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const current = $("#p-current").value, next = $("#p-new").value, confirm = $("#p-confirm").value;
    if (next.length < 6) return toast("Le nouveau mot de passe doit contenir au moins 6 caractères.", "warning");
    if (next !== confirm) return toast("Les deux mots de passe ne correspondent pas.", "warning");
    const btn = $("#password-submit");
    busy(btn, true);
    try {
      await api("/api/user/password", { body: { current_password: current, new_password: next } });
      toast("Mot de passe mis à jour.");
      e.target.reset();
      closeModal("profileModal");
    } catch (err) { notifyError(err); }
    busy(btn, false);
  });

  // --- Ouverture des modales via l'URL (#store, #support, #profile)
  const routes = { store: "storeModal", support: "supportModal", profile: "profileModal" };
  function route() {
    const key = location.hash.replace("#", "");
    if (routes[key]) { openModal(routes[key]); history.replaceState(null, "", location.pathname); }
  }
  window.onhashchange = route;

  if (!page.profileComplete) {
    openModal("completeProfileModal");
  } else {
    route();
    if (sessionStorage.getItem("cloudos_reopen") === "store") { sessionStorage.removeItem("cloudos_reopen"); openModal("storeModal"); }
  }
})();
