/* PassVault — coffre-fort de mots de passe */
(function () {
  const { $, $$, api, esc, icon, toast, notifyError, busy, copy } = UI;
  const TONES = ["#3B82F6", "#14B8A6", "#8B5CF6", "#F59E0B", "#EC4899", "#10B981", "#F97316", "#6366F1", "#EF4444", "#06B6D4"];
  const AUTO_LOCK_MS = 5 * 60 * 1000;

  let pin = "", items = [], category = "all", lockTimer = null;
  const revealed = new Set();

  // ------------------------------------------------------------ Verrouillage
  const pinCtl = UI.bindPinInputs($("#pin"), () => unlock());

  async function unlock() {
    const value = pinCtl.value();
    if (value.length !== 4) return pinCtl.shake();
    const btn = $("#unlock");
    busy(btn, true);
    $("#pin-error").hidden = true;
    try {
      const res = await api("/api/passwords/list", { body: { pin: value } });
      pin = value;
      items = res.vault || [];
      $("#locked").hidden = true;
      $("#vault").hidden = false;
      $("#lock-btn").hidden = false;
      render();
      armAutoLock();
      if (res.migrated) toast("Vos identifiants ont été migrés vers le nouveau chiffrement.", "info");
    } catch (e) {
      $("#pin-error").textContent = e.message;
      $("#pin-error").hidden = false;
      pinCtl.shake();
      pinCtl.clear();
    }
    busy(btn, false);
  }

  function lock() {
    pin = ""; items = []; revealed.clear();
    $("#list").innerHTML = "";
    $("#vault").hidden = true;
    $("#locked").hidden = false;
    $("#lock-btn").hidden = true;
    UI.closeModal("itemModal");
    pinCtl.clear();
  }

  function armAutoLock() {
    clearTimeout(lockTimer);
    if (pin) lockTimer = setTimeout(() => { lock(); toast("Coffre verrouillé automatiquement.", "info"); }, AUTO_LOCK_MS);
  }
  ["click", "keydown", "mousemove", "touchstart"].forEach((ev) => document.addEventListener(ev, UI.debounce(armAutoLock, 500), { passive: true }));

  $("#unlock").addEventListener("click", unlock);
  $("#lock-btn").addEventListener("click", lock);

  // ------------------------------------------------------------ Affichage
  function toneFor(text) {
    let h = 0;
    for (const c of String(text)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return TONES[h % TONES.length];
  }

  function renderCats() {
    const cats = [...new Set(items.map((i) => i.category).filter(Boolean))].sort();
    $("#cat-list").innerHTML = cats.map((c) => `<option value="${esc(c)}">`).join("");
    if (!cats.length) { $("#cats").innerHTML = ""; return; }
    $("#cats").innerHTML = [`<button class="chip ${category === "all" ? "active" : ""}" data-cat="all">Tous</button>`]
      .concat(cats.map((c) => `<button class="chip ${category === c ? "active" : ""}" data-cat="${esc(c)}">${esc(c)}</button>`)).join("");
  }

  function render() {
    renderCats();
    const q = $("#search").value.trim().toLowerCase();
    const rows = items
      .filter((i) => category === "all" || i.category === category)
      .filter((i) => !q || [i.title, i.site, i.username].some((v) => String(v || "").toLowerCase().includes(q)))
      .sort((a, b) => a.title.localeCompare(b.title, "fr"));
    $("#count").textContent = items.length;

    if (!items.length) {
      $("#list").innerHTML = UI.emptyState({ iconName: "key", title: "Votre coffre est vide", text: "Ajoutez votre premier identifiant : il sera chiffré avec votre code PIN.", actionHtml: `<button class="btn btn-primary" data-new>${icon("plus")}Nouvel identifiant</button>` });
      return;
    }
    if (!rows.length) {
      $("#list").innerHTML = UI.emptyState({ iconName: "search", title: "Aucun résultat", text: "Essayez un autre terme de recherche." });
      return;
    }
    $("#list").innerHTML = rows.map((i) => {
      const shown = revealed.has(i.id);
      return `<div class="list-item vault-item" data-id="${i.id}">
        <div class="row" style="min-width:0">
          <span class="site-ico" style="background:${toneFor(i.site || i.title)}">${esc((i.site || i.title || "?").replace(/^https?:\/\/(www\.)?/, "").charAt(0))}</span>
          <div class="grow"><div class="title">${esc(i.title)}</div><div class="sub">${esc(i.site || "—")}${i.category ? ` · ${esc(i.category)}` : ""}</div></div>
        </div>
        <div class="col-user"><div class="field-label">Identifiant</div>
          <div class="secret"><span class="value">${esc(i.username || "—")}</span>${i.username ? `<button class="btn btn-ghost btn-icon btn-sm copy" data-copy-user title="Copier l'identifiant">${icon("copy", "icon-sm")}</button>` : ""}</div>
        </div>
        <div class="col-pass"><div class="field-label">Mot de passe</div>
          <div class="secret"><span class="value ${shown ? "" : "masked"}">${shown ? esc(i.password) : "••••••••••"}</span>
            <button class="btn btn-ghost btn-icon btn-sm" data-reveal title="${shown ? "Masquer" : "Afficher"}">${icon(shown ? "eye-off" : "eye", "icon-sm")}</button>
            <button class="btn btn-ghost btn-icon btn-sm copy" data-copy-pass title="Copier le mot de passe">${icon("copy", "icon-sm")}</button>
          </div>
        </div>
        <div class="dropdown">
          <button class="btn btn-ghost btn-icon btn-sm" data-dropdown aria-label="Actions">${icon("more-horizontal")}</button>
          <div class="dropdown-menu right">
            ${i.site ? `<a class="menu-item" href="${esc(/^https?:/.test(i.site) ? i.site : "https://" + i.site)}" target="_blank" rel="noopener">${icon("external-link")}Ouvrir le site</a>` : ""}
            <button class="menu-item" data-edit>${icon("edit")}Modifier</button>
            <div class="menu-sep"></div>
            <button class="menu-item danger" data-delete>${icon("trash")}Supprimer</button>
          </div>
        </div>
      </div>`;
    }).join("");
  }

  $("#search").addEventListener("input", render);
  $("#cats").addEventListener("click", (e) => { const c = e.target.closest("[data-cat]"); if (c) { category = c.dataset.cat; render(); } });

  $("#list").addEventListener("click", async (e) => {
    if (e.target.closest("[data-new]")) return openForm();
    const row = e.target.closest("[data-id]");
    if (!row) return;
    const item = items.find((i) => String(i.id) === row.dataset.id);
    if (!item) return;
    if (e.target.closest("[data-reveal]")) { revealed.has(item.id) ? revealed.delete(item.id) : revealed.add(item.id); render(); }
    else if (e.target.closest("[data-copy-pass]")) copy(item.password, "Mot de passe copié");
    else if (e.target.closest("[data-copy-user]")) copy(item.username, "Identifiant copié");
    else if (e.target.closest("[data-edit]")) openForm(item);
    else if (e.target.closest("[data-delete]")) {
      if (!(await UI.confirm({ title: `Supprimer « ${item.title} » ?`, message: "Cet identifiant sera définitivement effacé du coffre.", confirmText: "Supprimer", danger: true }))) return;
      try {
        await api("/api/passwords/delete", { body: { pin, id: item.id } });
        items = items.filter((i) => i.id !== item.id);
        render();
        toast("Identifiant supprimé.");
      } catch (err) { notifyError(err); }
    }
  });

  // ------------------------------------------------------------ Formulaire
  function strength(pwd) {
    let s = 0;
    if (pwd.length >= 8) s++;
    if (pwd.length >= 12) s++;
    if (/[a-z]/.test(pwd) && /[A-Z]/.test(pwd)) s++;
    if (/\d/.test(pwd)) s++;
    if (/[^A-Za-z0-9]/.test(pwd)) s++;
    return s;
  }
  function renderStrength() {
    const pwd = $("#f-pass").value;
    const s = strength(pwd);
    const levels = [["", "danger"], ["Très faible", "danger"], ["Faible", "danger"], ["Moyen", "warning"], ["Bon", "success"], ["Excellent", "success"]];
    const [label, tone] = pwd ? levels[s] : ["", ""];
    $("#f-meter").style.width = pwd ? `${(s / 5) * 100}%` : "0";
    $("#f-meter").parentElement.className = "progress " + tone;
    $("#f-strength").textContent = label || " ";
  }
  function generate(len = 20) {
    const sets = ["ABCDEFGHJKLMNPQRSTUVWXYZ", "abcdefghijkmnopqrstuvwxyz", "23456789", "!@#$%&*?-_=+"];
    const all = sets.join("");
    const rnd = (n) => crypto.getRandomValues(new Uint32Array(1))[0] % n;
    const chars = sets.map((s) => s[rnd(s.length)]);
    while (chars.length < len) chars.push(all[rnd(all.length)]);
    for (let i = chars.length - 1; i > 0; i--) { const j = rnd(i + 1); [chars[i], chars[j]] = [chars[j], chars[i]]; }
    return chars.join("");
  }

  function openForm(item) {
    $("#itemModal-title").textContent = item ? "Modifier l'identifiant" : "Nouvel identifiant";
    $("#f-id").value = item ? item.id : "";
    $("#f-title").value = item ? item.title : "";
    $("#f-site").value = item ? item.site : "";
    $("#f-user").value = item ? item.username : "";
    $("#f-cat").value = item ? item.category || "" : "";
    $("#f-notes").value = item ? item.notes || "" : "";
    $("#f-pass").value = item ? item.password : "";
    $("#f-pass").type = "password";
    renderStrength();
    UI.openModal("itemModal");
  }

  $("#add").addEventListener("click", () => openForm());
  $("#f-pass").addEventListener("input", renderStrength);
  $("#f-show").addEventListener("click", () => { const p = $("#f-pass"); p.type = p.type === "password" ? "text" : "password"; });
  $("#f-gen").addEventListener("click", () => { $("#f-pass").value = generate(); $("#f-pass").type = "text"; renderStrength(); });

  $("#item-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = {
      pin,
      id: $("#f-id").value ? Number($("#f-id").value) : undefined,
      title: $("#f-title").value.trim(),
      site: $("#f-site").value.trim(),
      username: $("#f-user").value.trim(),
      category: $("#f-cat").value.trim(),
      notes: $("#f-notes").value.trim(),
      password: $("#f-pass").value,
    };
    if (!payload.title || !payload.password) return toast("Le titre et le mot de passe sont obligatoires.", "warning");
    const btn = $("#f-submit");
    busy(btn, true);
    try {
      await api("/api/passwords/add", { body: payload });
      const res = await api("/api/passwords/list", { body: { pin } });
      items = res.vault || [];
      render();
      UI.closeModal("itemModal");
      toast(payload.id ? "Identifiant mis à jour." : "Identifiant ajouté au coffre.");
    } catch (err) { notifyError(err); }
    busy(btn, false);
  });
})();
