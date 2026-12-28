/* Quiz multijoueur : le serveur arbitre, le client affiche. */
(function () {
  const { $, $$, api, esc, icon, fmt, toast, notifyError, busy } = UI;
  const page = UI.data("page-data") || {};
  const me = page.me || "";
  const allUsers = page.users || [];
  const LETTERS = ["A", "B", "C", "D", "E", "F"];

  let game = null;          // partie active (vue serveur)
  let deadline = 0;         // fin du chrono, en horloge locale (secondes)
  let qKey = null;          // identifiant de la question affichée
  let scoresAsked = null;   // question pour laquelle le passage au classement a été demandé
  let lastMenu = "";        // évite de redessiner le menu à chaque sondage
  const invited = [];

  const show = (id) => ["v-menu", "v-lobby", "v-play", "v-board"].forEach((v) => { $("#" + v).hidden = v !== id; });
  const action = (act, extra = {}) => api("/api/quiz/action", { body: { game_id: game && game.id, action: act, ...extra } });
  const setHtml = (el, html) => { if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; } };
  const avatar = (name, cls = "sm") => `<span class="avatar ${cls}">${esc(fmt.initials(name))}</span>`;

  // ------------------------------------------------------------------ Menu
  function updateSummary() {
    const themes = $$(".theme.selected");
    const questions = themes.reduce((t, b) => t + Math.min(10, parseInt(b.querySelector(".tc").textContent, 10) || 0), 0);
    $("#create").disabled = !themes.length;
    $("#summary").textContent = themes.length
      ? `${themes.length} thème${themes.length > 1 ? "s" : ""} · ${questions} questions · ${invited.length + 1} joueur${invited.length ? "s" : ""}`
      : "Sélectionnez au moins un thème.";
  }
  $("#themes").addEventListener("click", (e) => {
    const t = e.target.closest(".theme");
    if (!t) return;
    t.classList.toggle("selected");
    updateSummary();
  });
  $("#t-all").addEventListener("click", () => {
    const all = $$(".theme");
    const on = all.some((t) => !t.classList.contains("selected"));
    all.forEach((t) => t.classList.toggle("selected", on));
    $("#t-all").textContent = on ? "Tout désélectionner" : "Tout sélectionner";
    updateSummary();
  });

  function renderPicked() {
    $("#p-selected").innerHTML = invited.map((u) => `<span class="chip active">@${esc(u)}<span class="x" data-remove="${esc(u)}" title="Retirer">×</span></span>`).join("");
    updateSummary();
  }
  function renderPicker() {
    const q = $("#p-search").value.trim().toLowerCase().replace(/^@/, "");
    const list = allUsers.filter((u) => !invited.includes(u) && (!q || u.toLowerCase().includes(q))).slice(0, 8);
    $("#p-menu").innerHTML = list.length ? list.map((u) => `<button type="button" data-add="${esc(u)}">${avatar(u)}@${esc(u)}</button>`).join("")
      : `<div class="text-sm text-subtle" style="padding:8px 10px">Aucun membre trouvé.</div>`;
    $("#p-menu").hidden = false;
  }
  $("#p-search").addEventListener("input", renderPicker);
  $("#p-search").addEventListener("focus", renderPicker);
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".picker")) $("#p-menu").hidden = true;
  });
  $("#p-menu").addEventListener("click", (e) => {
    const b = e.target.closest("[data-add]");
    if (!b) return;
    invited.push(b.dataset.add);
    $("#p-search").value = "";
    $("#p-menu").hidden = true;
    renderPicked();
  });
  $("#p-selected").addEventListener("click", (e) => {
    const x = e.target.closest("[data-remove]");
    if (!x) return;
    invited.splice(invited.indexOf(x.dataset.remove), 1);
    renderPicked();
  });

  $("#create").addEventListener("click", async () => {
    const themes = $$(".theme.selected").map((t) => t.dataset.theme);
    busy($("#create"), true);
    try {
      await api("/api/quiz/create", { body: { themes, invites: invited } });
      await poll();
    } catch (e) { notifyError(e); }
    busy($("#create"), false);
  });

  function renderMenu(data) {
    const key = JSON.stringify([data.invites, data.global_scores]);
    if (key === lastMenu) return;
    lastMenu = key;
    $("#invites").innerHTML = data.invites.map((i) => `
      <div class="invite">
        ${avatar(i.host)}
        <div class="grow"><div class="fw-600">@${esc(i.host)} vous invite à jouer</div>
          <div class="text-sm text-subtle">${esc(i.themes.join(" · "))} · ${i.players} joueur${i.players > 1 ? "s" : ""} prêt${i.players > 1 ? "s" : ""}</div></div>
        <button class="btn btn-ghost btn-sm" data-decline="${esc(i.id)}">Refuser</button>
        <button class="btn btn-primary btn-sm" data-join="${esc(i.id)}">${icon("log-in", "icon-sm")}Rejoindre</button>
      </div>`).join("");
    const scores = data.global_scores || [];
    $("#global").innerHTML = scores.length ? scores.slice(0, 10).map((s, i) => `
      <div class="list-item global-row">
        <span class="rank-n text-subtle fw-600" style="width:18px">${i + 1}</span>${avatar(s.name)}
        <div class="grow"><div class="title">@${esc(s.name)}${s.name === me ? " (vous)" : ""}</div><div class="sub">${s.games} partie${s.games > 1 ? "s" : ""}</div></div>
        <span class="pts">${fmt.number(s.score)} pts</span>
      </div>`).join("")
      : UI.emptyState({ iconName: "trophy", title: "Aucun score", text: "Terminez une partie pour apparaître ici." });
  }
  $("#invites").addEventListener("click", async (e) => {
    const j = e.target.closest("[data-join]"), d = e.target.closest("[data-decline]");
    if (!j && !d) return;
    try {
      await api("/api/quiz/action", { body: { game_id: (j || d).dataset.join || (j || d).dataset.decline, action: j ? "join" : "decline" } });
      lastMenu = "";
      await poll();
    } catch (err) { notifyError(err); }
  });

  // ------------------------------------------------------------------ Salon
  function renderLobby() {
    const host = game.host === me;
    const players = Object.entries(game.players).filter(([, p]) => p.status !== "declined");
    const ready = players.filter(([, p]) => p.status === "joined").length;
    $("#l-info").textContent = `${game.themes.join(" · ")} · ${game.total} questions. ${host ? "Lancez la partie quand tout le monde est prêt." : `En attente du lancement par @${game.host}.`}`;
    setHtml($("#l-players"), players.map(([name, p]) => `
      <div class="lobby-player${p.status === "joined" ? "" : " waiting"}">${avatar(name)}
        <div class="grow"><div class="name">@${esc(name)}${name === game.host ? " · hôte" : ""}</div>
        <div class="text-xs ${p.status === "joined" ? "text-success" : "text-subtle"}">${p.status === "joined" ? "Prêt" : "Invitation envoyée…"}</div></div>
        ${p.status === "joined" ? `<span style="color:var(--success)">${icon("check-circle", "icon-sm")}</span>` : ""}
      </div>`).join(""));
    const html = host
      ? `<button class="btn" data-act="cancel">Annuler le salon</button><button class="btn btn-primary" data-act="start">${icon("play", "icon-sm")}Lancer la partie (${ready} joueur${ready > 1 ? "s" : ""})</button>`
      : `<button class="btn" data-act="leave">${icon("log-out", "icon-sm")}Quitter le salon</button>`;
    setHtml($("#l-actions"), html);
  }

  // ------------------------------------------------------------------ Question
  function renderPlay() {
    const key = `${game.id}:${game.number}`;
    if (key !== qKey) {
      qKey = key;
      $("#q-theme").textContent = game.theme;
      $("#q-num").textContent = `Question ${game.number} sur ${game.total}`;
      $("#q-x2").hidden = !game.question.x2;
      $("#q-text").textContent = game.question.q;
      $("#q-answers").className = "answers";
      $("#q-answers").innerHTML = game.question.opts.map((o, i) => `<button class="answer" data-choice="${i}"><span class="letter">${LETTERS[i]}</span><span>${esc(o)}</span></button>`).join("");
    }
    deadline = Date.now() / 1000 + game.remaining;
    const mine = game.my_answer;
    $$(".answer").forEach((b, i) => {
      b.disabled = mine != null || game.revealed;
      b.classList.toggle("picked", mine === i && !game.revealed);
    });
    const joined = Object.values(game.players).filter((p) => p.status === "joined").length;
    if (game.revealed) {
      $("#q-answers").classList.add("revealed");
      $$(".answer").forEach((b, i) => {
        b.classList.toggle("correct", i === game.answer);
        b.classList.toggle("wrong", i === mine && i !== game.answer);
      });
      const pts = game.players[me] ? game.players[me].last : 0;
      $("#q-status").innerHTML = mine == null ? "Temps écoulé : aucune réponse."
        : mine === game.answer ? `<span style="color:var(--success);font-weight:600">Bonne réponse : +${fmt.number(pts)} points.</span>`
          : `<span style="color:var(--danger);font-weight:600">Raté. La bonne réponse était ${LETTERS[game.answer]}.</span>`;
      if (scoresAsked !== key) {
        scoresAsked = key;
        setTimeout(() => action("show_scores").then(poll).catch(() => {}), 3600 + game.remaining * 1000);
      }
    } else {
      $("#q-status").textContent = mine != null ? `Réponse enregistrée. ${game.answered} sur ${joined} joueurs ont répondu.` : `${game.answered} sur ${joined} joueurs ont répondu.`;
    }
    tick();
  }
  function tick() {
    if (!game || game.status !== "playing") return;
    const left = Math.max(0, deadline - Date.now() / 1000);
    const state = left <= 3 ? "danger" : left <= 6 ? "warn" : "";
    $("#q-time").textContent = Math.ceil(left);
    $("#q-time").className = "timer " + state;
    $("#q-bar").style.width = `${(left / game.time_limit) * 100}%`;
    $("#q-bar").className = state;
    if (left === 0 && !game.revealed) $$(".answer").forEach((b) => { b.disabled = true; });
  }
  setInterval(tick, 200);

  $("#q-answers").addEventListener("click", async (e) => {
    const b = e.target.closest(".answer");
    if (!b || b.disabled) return;
    const choice = Number(b.dataset.choice);
    $$(".answer").forEach((x) => { x.disabled = true; });
    b.classList.add("picked");
    try {
      await action("answer", { choice });
      await poll();
    } catch (err) { notifyError(err); }
  });

  // ------------------------------------------------------------------ Classement
  function renderBoard() {
    const final = game.status === "finished";
    const host = game.host === me;
    const rows = Object.entries(game.players).filter(([, p]) => p.status === "joined").sort((a, b) => b[1].score - a[1].score);
    $("#b-icon").className = "stage-icon" + (final ? " gold" : "");
    $("#b-icon").innerHTML = icon(final ? "trophy" : "bar-chart");
    $("#b-title").textContent = final ? (rows[0] && rows[0][0] === me ? "Victoire !" : "Partie terminée") : "Classement";
    $("#b-sub").textContent = final
      ? (rows[0] ? `@${rows[0][0]} remporte la partie avec ${fmt.number(rows[0][1].score)} points.` : "")
      : `Après la question ${game.number} sur ${game.total}.`;
    setHtml($("#b-list"), rows.map(([name, p], i) => `
      <div class="board-row${name === me ? " me" : ""}" style="animation-delay:${i * 0.06}s">
        <span class="pos">${i + 1}</span>${avatar(name)}<span class="grow">@${esc(name)}</span>
        ${final ? "" : `<span class="delta${p.last ? "" : " zero"}">+${fmt.number(p.last || 0)}</span>`}
        <span class="score">${fmt.number(p.score)} pts</span>
      </div>`).join(""));
    const last = game.number >= game.total;
    const html = final ? `<button class="btn btn-primary" data-act="leave">${icon("arrow-left", "icon-sm")}Retour au menu</button>`
      : host ? `<button class="btn" data-act="end">Terminer la partie</button><button class="btn btn-primary" data-act="next_question">${icon(last ? "trophy" : "arrow-right", "icon-sm")}${last ? "Voir les résultats" : "Question suivante"}</button>`
        : `<span class="text-sm text-subtle">En attente de @${esc(game.host)}…</span>`;
    setHtml($("#b-actions"), html);
  }

  // Boutons d'action communs (salon et classement)
  document.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-act]");
    if (!b || !game || !b.closest("#l-actions, #b-actions")) return;
    const act = b.dataset.act;
    if (act === "cancel" && !(await UI.confirm({ title: "Annuler le salon ?", message: "Les joueurs invités seront renvoyés au menu.", confirmText: "Annuler le salon", danger: true }))) return;
    if (act === "end" && !(await UI.confirm({ title: "Terminer la partie ?", message: "Les scores actuels seront enregistrés au classement général.", confirmText: "Terminer" }))) return;
    busy(b, true);
    try {
      await action(act);
      if (act === "cancel" || act === "leave") { game = null; lastMenu = ""; }
      await poll();
    } catch (err) { notifyError(err); busy(b, false); }
  });

  // ------------------------------------------------------------------ Boucle
  let polling = false;
  async function poll() {
    if (polling) return;
    polling = true;
    try {
      const data = await api("/api/quiz/state", { body: {}, silent: true });
      game = data.active_game;
      $("#game-actions").hidden = !game;
      if (game) $("#g-code").textContent = `Salon ${game.id}`;
      if (!game) { show("v-menu"); renderMenu(data); }
      else if (game.status === "lobby") { show("v-lobby"); renderLobby(); }
      else if (game.status === "playing") { show("v-play"); renderPlay(); }
      else { show("v-board"); renderBoard(); }
    } catch (e) {
      if (e.status === 401) location.reload();
    } finally { polling = false; }
  }

  updateSummary();
  poll();
  // Sondage adaptatif : rapide pendant une partie, plus espacé dans le menu
  (function loop() {
    setTimeout(async () => { if (!document.hidden) await poll(); loop(); }, game ? 700 : 2500);
  })();
  document.addEventListener("visibilitychange", () => { if (!document.hidden) poll(); });
})();
