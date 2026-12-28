/* Double authentification (TOTP) : activation, codes de secours, désactivation.
   Chargé une fois par le gabarit app.html ; la fenêtre #securityModal est commune à toutes les pages. */
(function () {
  if (window.__cloudosSecurity) return;
  window.__cloudosSecurity = true;

  const { api, esc, icon, busy, toast, openModal, bindPinInputs } = UI;
  const box = () => document.getElementById("sec-body");
  let state = { enabled: false, recovery_left: 0, enabled_at: null };

  const otpInputs = (id) =>
    `<div class="pin-inputs otp" id="${id}">${Array.from({ length: 6 }, (_, i) =>
      `<input inputmode="numeric" maxlength="1" autocomplete="${i ? "off" : "one-time-code"}" aria-label="Chiffre ${i + 1}">`).join("")}</div>`;

  const errorBox = () => `<div class="alert alert-danger mt-4" data-err hidden>${icon("alert-circle")}<div class="msg"></div></div>`;

  function showErr(message) {
    const el = box().querySelector("[data-err]");
    if (!el) return toast(message, "error");
    el.querySelector(".msg").textContent = message;
    el.hidden = false;
  }

  function render(html, focus) {
    box().innerHTML = html;
    const target = focus && box().querySelector(focus);
    if (target) setTimeout(() => target.focus(), 60);
  }

  function updateLabels() {
    document.querySelectorAll("[data-2fa-label]").forEach((el) => {
      el.textContent = state.enabled ? "Activée" : "Désactivée : ajoutez un code temporaire à votre mot de passe.";
    });
  }

  // ---------------------------------------------------------------- Vues
  function viewOff() {
    render(`
      <div class="sec-status off">
        <span class="sec-status-icon">${icon("shield")}</span>
        <div><div class="fw-600">Non activée</div><div class="text-subtle text-sm">Votre compte n'est protégé que par votre mot de passe.</div></div>
      </div>
      <ol class="sec-steps">
        <li><span>1</span><div><strong>Installez une application d'authentification</strong>Google Authenticator, Microsoft Authenticator, Authy, 1Password, Bitwarden ou l'app Mots de passe d'iOS.</div></li>
        <li><span>2</span><div><strong>Scannez le QR code</strong>Votre application affichera un code à 6 chiffres qui change toutes les 30 secondes.</div></li>
        <li><span>3</span><div><strong>Saisissez ce code à la connexion</strong>Après votre mot de passe. Même avec votre mot de passe, personne ne pourra entrer sans votre téléphone.</div></li>
      </ol>
      <form data-form="start" class="mt-6">
        <div class="field"><label class="label" for="sec-pwd">Confirmez votre mot de passe</label>
          <input class="input" type="password" id="sec-pwd" autocomplete="current-password" required></div>
        ${errorBox()}
        <div class="row mt-4" style="justify-content:flex-end"><button type="submit" class="btn btn-primary">${icon("shield-check")}Activer la double authentification</button></div>
      </form>`, "#sec-pwd");

    box().querySelector("[data-form=start]").addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = e.submitter || e.target.querySelector("button[type=submit]");
      busy(btn, true);
      try {
        const res = await api("/api/auth/2fa/setup", { body: { password: box().querySelector("#sec-pwd").value } });
        viewSetup(res);
      } catch (ex) { busy(btn, false); showErr(ex.message); }
    });
  }

  function viewSetup(res) {
    render(`
      <div class="sec-setup">
        <div class="sec-qr">${res.qr || `<div class="sec-qr-missing">${icon("smartphone")}<span>Saisissez la clé manuellement</span></div>`}</div>
        <div class="sec-setup-side">
          <div class="sec-kicker">Étape 1</div>
          <p class="fw-600">Scannez ce QR code avec votre application.</p>
          <p class="text-subtle text-sm mt-2">Impossible de scanner ? Ajoutez un compte « clé de configuration » avec cette clé :</p>
          <button type="button" class="sec-key mt-2" data-copy title="Copier la clé">${esc(res.secret)}${icon("copy", "icon-sm")}</button>
          <a class="btn btn-sm mt-2 show-sm" href="${esc(res.uri)}">${icon("smartphone")}Ouvrir dans l'application</a>
        </div>
      </div>
      <form data-form="confirm" class="mt-6">
        <div class="sec-kicker">Étape 2</div>
        <p class="fw-600 mb-4">Saisissez le code à 6 chiffres affiché par l'application.</p>
        ${otpInputs("sec-otp")}
        ${errorBox()}
        <div class="row mt-6" style="justify-content:space-between">
          <button type="button" class="btn btn-ghost" data-cancel>Annuler</button>
          <button type="submit" class="btn btn-primary">${icon("check")}Vérifier et activer</button>
        </div>
      </form>`);

    const raw = res.secret.replace(/\s/g, "");
    box().querySelector("[data-copy]").addEventListener("click", () => UI.copy(raw, "Clé copiée"));
    box().querySelector("[data-cancel]").addEventListener("click", viewOff);
    const form = box().querySelector("[data-form=confirm]");
    const otp = bindPinInputs(box().querySelector("#sec-otp"), () => form.requestSubmit());
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = form.querySelector("button[type=submit]");
      if (otp.value().length !== 6) return otp.shake();
      if (btn.disabled) return;
      busy(btn, true);
      try {
        const r = await api("/api/auth/2fa/enable", { body: { code: otp.value() } });
        state = r;
        updateLabels();
        toast("Double authentification activée", "success");
        viewCodes(r.recovery_codes, true);
      } catch (ex) { busy(btn, false); showErr(ex.message); otp.shake(); otp.clear(); }
    });
  }

  function viewCodes(codes, fresh) {
    const text = `Codes de secours ${document.title.split("·").pop().trim()}\n` +
      `Chaque code ne fonctionne qu'une seule fois.\n\n${codes.join("\n")}\n`;
    render(`
      ${fresh ? `<div class="sec-status on">${icon("check-circle")}<div><div class="fw-600">C'est activé !</div><div class="text-subtle text-sm">Dernière étape : mettez ces codes de secours à l'abri.</div></div></div>` : ""}
      <p class="mt-4">Si vous perdez votre téléphone, chacun de ces codes permet <strong>une</strong> connexion. Rangez-les dans un gestionnaire de mots de passe ou imprimez-les.</p>
      <div class="sec-codes mt-4">${codes.map((c) => `<code>${esc(c)}</code>`).join("")}</div>
      <div class="alert alert-warning mt-4">${icon("alert-triangle")}<div>Ils ne seront plus affichés. Les anciens codes ne fonctionnent plus.</div></div>
      <div class="row mt-6 sec-actions">
        <button type="button" class="btn" data-copy>${icon("copy")}Copier</button>
        <button type="button" class="btn" data-dl>${icon("download")}Télécharger</button>
        <button type="button" class="btn btn-primary grow-sm" data-done>J'ai enregistré mes codes</button>
      </div>`);
    box().querySelector("[data-copy]").addEventListener("click", () => UI.copy(codes.join("\n"), "Codes copiés"));
    box().querySelector("[data-dl]").addEventListener("click", () => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
      a.download = "codes-de-secours.txt";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
    box().querySelector("[data-done]").addEventListener("click", viewOn);
  }

  function viewOn() {
    const low = state.recovery_left <= 2;
    render(`
      <div class="sec-status on">
        <span class="sec-status-icon">${icon("shield-check")}</span>
        <div><div class="fw-600">Activée</div><div class="text-subtle text-sm">${state.enabled_at ? `Depuis le ${esc(state.enabled_at.split(" ")[0])}. ` : ""}Un code est demandé après votre mot de passe.</div></div>
      </div>
      <div class="sec-row mt-4">
        <span class="sec-row-icon${low ? " warn" : ""}">${icon("life-buoy")}</span>
        <div class="grow"><div class="fw-600">Codes de secours</div>
          <div class="text-sm ${low ? "text-danger" : "text-subtle"}">${state.recovery_left} code${state.recovery_left > 1 ? "s" : ""} restant${state.recovery_left > 1 ? "s" : ""}${low ? " : pensez à en générer de nouveaux" : ""}</div></div>
        <button type="button" class="btn btn-sm" data-go="regen">Régénérer</button>
      </div>
      <div class="sec-row mt-2">
        <span class="sec-row-icon">${icon("smartphone")}</span>
        <div class="grow"><div class="fw-600">Connexion rapide par PIN</div><div class="text-subtle text-sm">Sur un appareil de confiance, le PIN suffit : l'appareil sert de second facteur.</div></div>
      </div>
      <div class="sec-danger mt-6">
        <div><div class="fw-600">Désactiver la double authentification</div><div class="text-subtle text-sm">Votre compte ne sera plus protégé que par le mot de passe.</div></div>
        <button type="button" class="btn btn-sm sec-danger-btn" data-go="disable">Désactiver</button>
      </div>
      <div data-zone></div>`);
    box().querySelector("[data-go=regen]").addEventListener("click", viewRegen);
    box().querySelector("[data-go=disable]").addEventListener("click", viewDisable);
  }

  function viewRegen() {
    const zone = box().querySelector("[data-zone]");
    zone.innerHTML = `
      <form class="sec-inline mt-4" data-form="regen">
        <div class="fw-600 mb-2">Nouveaux codes de secours</div>
        <div class="field"><label class="label" for="sec-pwd2">Mot de passe</label><input class="input" type="password" id="sec-pwd2" autocomplete="current-password" required></div>
        ${errorBox()}
        <div class="row mt-4" style="justify-content:flex-end"><button type="button" class="btn btn-ghost" data-x>Annuler</button><button type="submit" class="btn btn-primary">Générer</button></div>
      </form>`;
    const form = zone.querySelector("form");
    form.querySelector("[data-x]").addEventListener("click", () => (zone.innerHTML = ""));
    form.querySelector("input").focus();
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = form.querySelector("button[type=submit]");
      busy(btn, true);
      try {
        const r = await api("/api/auth/2fa/recovery", { body: { password: form.querySelector("input").value } });
        state = r;
        viewCodes(r.recovery_codes, false);
      } catch (ex) { busy(btn, false); showErr(ex.message); }
    });
  }

  function viewDisable() {
    const zone = box().querySelector("[data-zone]");
    zone.innerHTML = `
      <form class="sec-inline danger mt-4" data-form="disable">
        <div class="fw-600 mb-2">Confirmer la désactivation</div>
        <div class="field"><label class="label" for="sec-pwd3">Mot de passe</label><input class="input" type="password" id="sec-pwd3" autocomplete="current-password" required></div>
        <div class="field"><label class="label" for="sec-code3">Code de l'application ou code de secours</label><input class="input mono" id="sec-code3" inputmode="text" autocomplete="one-time-code" placeholder="123456" required></div>
        ${errorBox()}
        <div class="row mt-4" style="justify-content:flex-end"><button type="button" class="btn btn-ghost" data-x>Annuler</button><button type="submit" class="btn btn-danger">Désactiver</button></div>
      </form>`;
    const form = zone.querySelector("form");
    form.querySelector("[data-x]").addEventListener("click", () => (zone.innerHTML = ""));
    form.querySelector("input").focus();
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = form.querySelector("button[type=submit]");
      busy(btn, true);
      try {
        await api("/api/auth/2fa/disable", { body: { password: form.querySelector("#sec-pwd3").value, code: form.querySelector("#sec-code3").value } });
        state = { enabled: false, recovery_left: 0, enabled_at: null };
        updateLabels();
        toast("Double authentification désactivée", "info");
        viewOff();
      } catch (ex) { busy(btn, false); showErr(ex.message); }
    });
  }

  // ---------------------------------------------------------------- Ouverture
  async function open() {
    render(`<div class="sec-loading"><span class="spinner"></span></div>`);
    openModal("securityModal");
    try {
      state = await api("/api/auth/2fa/status", { method: "GET", silent: true });
      state.enabled ? viewOn() : viewOff();
    } catch (ex) { render(`<div class="alert alert-danger">${icon("alert-circle")}<div>${esc(ex.message)}</div></div>`); }
  }

  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-security-open]")) { e.preventDefault(); open(); }
  });
  const fromHash = () => { if (location.hash === "#securite") { history.replaceState(null, "", location.pathname + location.search); open(); } };
  window.addEventListener("hashchange", fromHash);
  fromHash();
})();
