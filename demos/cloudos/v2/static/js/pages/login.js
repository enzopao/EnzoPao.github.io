/* Connexion : formulaire classique + connexion rapide par PIN (appareil de confiance) */
(function () {
  const { $, api, busy } = UI;
  const root = $(".login");

  function showError(box, message) {
    box.querySelector(".msg").textContent = message;
    box.hidden = false;
  }

  function success(url) {
    root.classList.add("is-success");
    setTimeout(() => (window.location.href = url), 450);
  }

  // --- Afficher / masquer le mot de passe
  $("#toggle-pwd").addEventListener("click", (e) => {
    const input = $("#password");
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    e.currentTarget.innerHTML = UI.icon(show ? "eye-off" : "eye");
  });

  // --- Connexion classique
  $("#login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const err = $("#login-error");
    const btn = $("#login-btn");
    err.hidden = true;
    const username = $("#username").value.trim();
    const password = $("#password").value;
    if (!username || !password) return showError(err, "Renseignez votre identifiant et votre mot de passe.");
    busy(btn, true);
    try {
      const res = await api("/", { body: { username, password } });
      if (res.need_2fa) return showTwofa(username);
      success(res.redirect);
    } catch (ex) {
      busy(btn, false);
      showError(err, ex.message);
      $("#password").select();
    }
  });

  // --- Double authentification (seconde étape)
  let otp = null;
  let recoveryMode = false;

  function showTwofa(username) {
    busy($("#login-btn"), false);
    $("#standard-login").hidden = true;
    $("#twofa-step").hidden = false;
    $("#tf-error").hidden = true;
    $("#tf-subtitle").textContent = `Compte @${username} : saisissez le code à 6 chiffres de votre application d'authentification.`;
    if (!otp) otp = UI.bindPinInputs($("#tf-code"), () => submitTwofa());
    else otp.clear();
  }

  function setRecoveryMode(on) {
    recoveryMode = on;
    $("#tf-code").hidden = on;
    $("#tf-recovery-field").hidden = !on;
    $("#tf-toggle span").textContent = on ? "Utiliser l'application" : "Utiliser un code de secours";
    $("#tf-error").hidden = true;
    if (on) $("#tf-recovery").focus(); else otp && otp.clear();
  }

  async function submitTwofa() {
    const err = $("#tf-error");
    const btn = $("#tf-btn");
    const code = recoveryMode ? $("#tf-recovery").value.trim() : otp.value();
    if (!recoveryMode && code.length !== 6) return otp.shake();
    if (recoveryMode && code.replace(/[^a-z0-9]/gi, "").length !== 8) return showError(err, "Un code de secours comporte 8 caractères.");
    if (btn.disabled) return;
    err.hidden = true;
    busy(btn, true);
    try {
      const res = await api("/api/auth/2fa/verify", { body: { code } });
      if (res.recovery_used) {
        sessionStorage.setItem("cloudos_flash", `Code de secours utilisé. Il vous en reste ${res.recovery_left}.`);
      }
      success(res.redirect);
    } catch (ex) {
      busy(btn, false);
      showError(err, ex.message);
      if (ex.status === 410) { setTimeout(backToLogin, 1600); return; }
      if (recoveryMode) $("#tf-recovery").select();
      else { otp.shake(); otp.clear(); }
    }
  }

  function backToLogin() {
    $("#twofa-step").hidden = true;
    $("#standard-login").hidden = false;
    setRecoveryMode(false);
    $("#password").value = "";
    $("#password").focus();
  }

  $("#tf-form").addEventListener("submit", (e) => { e.preventDefault(); submitTwofa(); });
  $("#tf-toggle").addEventListener("click", () => setRecoveryMode(!recoveryMode));
  $("#tf-back").addEventListener("click", backToLogin);

  // --- Connexion rapide (PIN)
  const token = localStorage.getItem("cloudos_device_token");
  const savedUser = localStorage.getItem("cloudos_username");
  if (!token || !savedUser) return;

  $("#standard-login").hidden = true;
  $("#fast-login").hidden = false;
  $("#fl-avatar").textContent = UI.fmt.initials(savedUser);
  $("#fl-subtitle").textContent = `Saisissez le code PIN de @${savedUser}`;

  const pinBox = $("#fl-pin");
  const pin = UI.bindPinInputs(pinBox, () => submitPin());

  async function submitPin() {
    const value = pin.value();
    const err = $("#fl-error");
    const btn = $("#fl-btn");
    if (value.length !== 4) return pin.shake();
    err.hidden = true;
    busy(btn, true);
    try {
      const res = await api("/api/auth/fast_login", { body: { username: savedUser, token, pin: value } });
      success(res.redirect);
    } catch (ex) {
      busy(btn, false);
      showError(err, ex.message);
      pin.shake();
      pin.clear();
    }
  }

  $("#fl-btn").addEventListener("click", submitPin);
  $("#fl-switch").addEventListener("click", () => {
    $("#fast-login").hidden = true;
    $("#standard-login").hidden = false;
    $("#username").focus();
  });
})();
