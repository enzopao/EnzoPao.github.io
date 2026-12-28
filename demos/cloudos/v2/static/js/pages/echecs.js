/* Échecs : plateau maison (sans jQuery), IA intégrée, parties en ligne et locales. */
(function () {
  const { $, $$, api, esc, icon, fmt, toast, notifyError, busy } = UI;
  const me = (UI.data("page-data") || {}).me || "";
  const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
  const GLYPH = { k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟︎" };
  const VALUE = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
  const FILES = "abcdefgh";
  const LEVELS = { 1: "Facile", 2: "Moyen", 3: "Difficile" };

  const chess = new Chess();
  let mode = null;            // "bot" | "local" | "multi"
  let myColor = "w";
  let orientation = "w";
  let level = 1;
  let gameId = null, remote = null, waitingId = null;
  let selected = null, lastMove = null, ended = false, thinking = false;
  let pollTimer = null;

  // ------------------------------------------------------------------ Menu
  function segmented(id) {
    $(id).addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      $$("button", $(id)).forEach((x) => x.classList.toggle("active", x === b));
    });
  }
  segmented("#level"); segmented("#side");
  const segValue = (id) => $(`${id} .active`).dataset.v;

  async function loadLobby() {
    if (!$("#v-lobby").hidden || waitingId) {
      try {
        const d = await api("/api/echecs/lobby", { silent: true });
        renderLobby(d);
      } catch (e) { /* silencieux : nouvel essai au prochain cycle */ }
    }
  }
  function renderLobby(d) {
    const mine = d.my_games || [];
    const open = (d.games || []).filter((g) => !g.mine);
    if (waitingId) {
      const started = mine.find((g) => g.id === waitingId);
      if (started) { waitingId = null; $("#wait").hidden = true; return startMulti(started.id, started.color); }
    }
    const rows = [
      ...mine.map((g) => `<div class="room${g.my_turn ? " turn" : ""}"><span class="avatar sm">${esc(fmt.initials(g.opponent || "?"))}</span>
        <div class="grow"><div class="title">Contre @${esc(g.opponent || "?")}</div><div class="sub">${g.my_turn ? "À vous de jouer" : "Tour de l'adversaire"} · ${g.moves} coup${g.moves > 1 ? "s" : ""}</div></div>
        <button class="btn btn-sm ${g.my_turn ? "btn-primary" : ""}" data-resume="${esc(g.id)}" data-color="${g.color}">Reprendre</button></div>`),
      ...open.map((g) => `<div class="room"><span class="avatar sm">${esc(fmt.initials(g.host))}</span>
        <div class="grow"><div class="title">Salon de @${esc(g.host)}</div><div class="sub">Créé ${esc(fmt.relative(g.created_at))}</div></div>
        <button class="btn btn-sm btn-primary" data-join="${esc(g.id)}">Rejoindre</button></div>`),
    ];
    $("#rooms").innerHTML = rows.length ? rows.join("") : `<p class="text-sm text-subtle">Aucun salon ouvert pour le moment.</p>`;
    $("#create").disabled = !!waitingId;

    const s = d.stats || {};
    $("#record").innerHTML = `<div class="w"><strong>${s.wins || 0}</strong><span>Victoires</span></div><div><strong>${s.draws || 0}</strong><span>Nulles</span></div><div class="l"><strong>${s.losses || 0}</strong><span>Défaites</span></div>`;
    const reason = { checkmate: "Mat", stalemate: "Pat", draw: "Nulle", repetition: "Répétition", material: "Matériel insuffisant", resign: "Abandon" };
    const h = d.history || [];
    $("#history").innerHTML = h.length ? `<div class="table-wrap"><table class="table">
      <thead><tr><th>Adversaire</th><th>Résultat</th><th>Fin</th><th class="num">Coups</th><th>Date</th></tr></thead><tbody>
      ${h.map((x) => {
        const opp = x.white === me ? x.black : x.white;
        const res = !x.winner ? `<span class="badge">Nulle</span>` : x.winner === me ? `<span class="badge badge-success">Victoire</span>` : `<span class="badge badge-danger">Défaite</span>`;
        return `<tr><td>@${esc(opp || "?")} <span class="text-xs text-subtle">${x.white === me ? "(vous : blancs)" : "(vous : noirs)"}</span></td><td>${res}</td><td class="text-muted">${esc(reason[x.reason] || x.reason || "")}</td><td class="num">${x.moves || 0}</td><td class="text-muted nowrap">${esc(x.date || "")}</td></tr>`;
      }).join("")}</tbody></table></div>`
      : UI.emptyState({ iconName: "crown", title: "Aucune partie en ligne", text: "Vos parties contre les autres membres apparaîtront ici." });
  }

  $("#rooms").addEventListener("click", async (e) => {
    const j = e.target.closest("[data-join]"), r = e.target.closest("[data-resume]");
    if (r) return startMulti(r.dataset.resume, r.dataset.color);
    if (!j) return;
    try {
      const res = await api("/api/echecs/join", { body: { game_id: j.dataset.join } });
      startMulti(j.dataset.join, res.color);
    } catch (err) { notifyError(err); loadLobby(); }
  });
  $("#create").addEventListener("click", async () => {
    busy($("#create"), true);
    try {
      const r = await api("/api/echecs/create", { body: {} });
      waitingId = r.game_id;
      $("#wait").hidden = false;
      toast("Salon créé. Il apparaît chez les autres membres.");
    } catch (e) { notifyError(e); }
    busy($("#create"), false);
    loadLobby();
  });
  $("#cancel-room").addEventListener("click", async () => {
    if (waitingId) await api("/api/echecs/leave", { body: { game_id: waitingId } }).catch(() => {});
    waitingId = null; $("#wait").hidden = true; loadLobby();
  });

  // ------------------------------------------------------------------ Démarrage d'une partie
  function enterGame() {
    $("#v-lobby").hidden = true; $("#v-game").hidden = false; $("#g-actions").hidden = false;
    selected = null; ended = false; thinking = false;
    $("#undo").hidden = mode === "multi";
    $("#resign").innerHTML = mode === "multi" ? `${icon("flag", "icon-sm")}Abandonner` : `${icon("refresh", "icon-sm")}Recommencer`;
    $("#subtitle").textContent = mode === "bot" ? `Partie contre l'ordinateur, niveau ${LEVELS[level].toLowerCase()}.`
      : mode === "local" ? "Partie à deux sur cet appareil." : `Partie en ligne · salon ${gameId}.`;
    render();
  }
  function startBot() {
    mode = "bot"; gameId = null;
    level = Number(segValue("#level"));
    const side = segValue("#side");
    myColor = side === "r" ? (Math.random() < 0.5 ? "w" : "b") : side;
    orientation = myColor;
    chess.reset(); lastMove = null;
    enterGame();
    if (myColor === "b") botMove();
  }
  function startLocal() {
    mode = "local"; gameId = null; myColor = "w"; orientation = "w";
    chess.reset(); lastMove = null;
    enterGame();
  }
  async function startMulti(id, color) {
    mode = "multi"; gameId = id; myColor = color; orientation = color; remote = null;
    chess.reset(); lastMove = null;
    enterGame();
    await pollGame();
    clearInterval(pollTimer);
    pollTimer = setInterval(pollGame, 1000);
  }
  $("#play-bot").addEventListener("click", startBot);
  $("#play-local").addEventListener("click", startLocal);

  function backToMenu() {
    clearInterval(pollTimer); pollTimer = null;
    mode = null; gameId = null;
    UI.closeModal("endModal");
    $("#v-game").hidden = true; $("#v-lobby").hidden = false; $("#g-actions").hidden = true;
    $("#subtitle").textContent = "Affrontez l'ordinateur, un proche en ligne ou jouez à deux sur le même écran.";
    loadLobby();
  }
  $("#back").addEventListener("click", backToMenu);
  $("#end-menu").addEventListener("click", backToMenu);
  $("#end-again").addEventListener("click", () => {
    UI.closeModal("endModal");
    if (mode === "bot") startBot();
    else if (mode === "local") startLocal();
    else { backToMenu(); $("#create").click(); }
  });

  // ------------------------------------------------------------------ Partie en ligne
  async function pollGame() {
    if (mode !== "multi" || !gameId) return;
    try {
      const { game } = await api("/api/echecs/state", { body: { game_id: gameId }, silent: true });
      remote = game;
      const fen = !game.fen || game.fen === "start" ? START : game.fen;
      if (fen !== chess.fen()) {
        chess.load(fen);
        lastMove = game.last_move || null;
        selected = null;
      }
      render();
      if (game.status === "finished" && !ended) finish(game);
    } catch (e) {
      if (e.status === 404) { toast("Cette partie n'existe plus.", "warning"); backToMenu(); }
    }
  }

  // ------------------------------------------------------------------ Rendu
  const isMyTurn = () => !ended && !thinking && (mode === "local" || chess.turn() === myColor) && (mode !== "multi" || (remote && remote.status === "playing"));

  function captured() {
    const count = { w: { p: 8, n: 2, b: 2, r: 2, q: 1 }, b: { p: 8, n: 2, b: 2, r: 2, q: 1 } };
    let material = 0;
    chess.board().forEach((row) => row.forEach((p) => {
      if (!p) return;
      if (count[p.color][p.type] !== undefined) count[p.color][p.type]--;
      material += (p.color === "w" ? 1 : -1) * VALUE[p.type];
    }));
    // pièces prises PAR chaque camp = pièces adverses manquantes
    const list = (c) => ["q", "r", "b", "n", "p"].flatMap((t) => Array(Math.max(0, count[c][t])).fill(GLYPH[t])).join("");
    return { byW: list("b"), byB: list("w"), material };
  }

  function playerBar(color) {
    const cap = captured();
    const names = mode === "multi" && remote ? { w: remote.host, b: remote.guest } : mode === "bot" ? { [myColor]: me, [myColor === "w" ? "b" : "w"]: "Ordinateur" } : { w: "Blancs", b: "Noirs" };
    const name = names[color] || "En attente…";
    const adv = color === "w" ? cap.material : -cap.material;
    const active = !ended && chess.turn() === color;
    const av = name === "Ordinateur" ? `<span class="avatar sm" style="background:var(--tone-violet)">${icon("bot", "icon-sm")}</span>` : `<span class="avatar sm">${esc(fmt.initials(name))}</span>`;
    return `<span class="turn-dot"></span>${av}<div class="grow"><span class="name">${mode === "multi" || name === me ? "@" : ""}${esc(name)}</span>
      ${mode === "bot" && name === "Ordinateur" ? `<span class="text-xs text-subtle"> · ${LEVELS[level]}</span>` : ""}
      <div class="caps">${color === "w" ? cap.byW : cap.byB}${adv > 0 ? `<span class="adv">+${Math.round(adv / 100)}</span>` : ""}</div></div>
      <span class="badge">${color === "w" ? "Blancs" : "Noirs"}</span>`;
  }

  function render() {
    const board = chess.board();
    const ranks = orientation === "w" ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
    const files = orientation === "w" ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];
    const targets = selected ? chess.moves({ square: selected, verbose: true }) : [];
    const inCheck = chess.in_check() ? chess.turn() : null;
    const canPlay = isMyTurn();
    let html = "";
    ranks.forEach((r, ri) => files.forEach((f, fi) => {
      const sq = FILES[f] + (r + 1);
      const p = board[7 - r][f];
      const cls = ["sq"];
      if ((r + f) % 2 === 0) cls.push("d");
      if (lastMove && (lastMove.from === sq || lastMove.to === sq)) cls.push("last");
      if (selected === sq) cls.push("sel");
      const t = targets.find((m) => m.to === sq);
      if (t) cls.push("hint", t.captured ? "cap" : "");
      if (p && p.type === "k" && p.color === inCheck) cls.push("check");
      const mine = p && canPlay && p.color === chess.turn();
      html += `<div class="${cls.join(" ")}" data-sq="${sq}">
        ${ri === 7 ? `<span class="coord f">${FILES[f]}</span>` : ""}${fi === 0 ? `<span class="coord r">${r + 1}</span>` : ""}
        ${p ? `<span class="pc ${p.color}${mine ? " mine" : ""}" draggable="${mine}">${GLYPH[p.type]}</span>` : ""}</div>`;
    }));
    $("#board").innerHTML = html;
    $("#board").classList.toggle("locked", !canPlay);

    const top = orientation === "w" ? "b" : "w";
    $("#p-top").innerHTML = playerBar(top); $("#p-top").classList.toggle("active", !ended && chess.turn() === top);
    $("#p-bottom").innerHTML = playerBar(orientation); $("#p-bottom").classList.toggle("active", !ended && chess.turn() === orientation);

    const hist = chess.history();
    const remoteMoves = mode === "multi" && remote && remote.moves && remote.moves.length >= hist.length ? remote.moves : hist;
    $("#moves").innerHTML = remoteMoves.length ? Array.from({ length: Math.ceil(remoteMoves.length / 2) }, (_, i) =>
      `<li><span class="n">${i + 1}.</span><span>${esc(remoteMoves[2 * i])}</span><span>${esc(remoteMoves[2 * i + 1] || "")}</span></li>`).join("")
      : `<li class="empty-moves">Aucun coup joué.</li>`;
    $("#moves").scrollTop = $("#moves").scrollHeight;
    renderStatus();
  }

  function renderStatus() {
    const el = $("#status");
    const set = (cls, ic, text) => { el.className = "status " + cls; el.innerHTML = `${icon(ic)}<span>${text}</span>`; };
    if (ended) return set("", "flag", "Partie terminée");
    if (mode === "multi" && remote && remote.status === "waiting") return set("think", "clock", "En attente d'un adversaire…");
    if (thinking) return set("think", "bot", "L'ordinateur réfléchit…");
    const turn = chess.turn() === "w" ? "Blancs" : "Noirs";
    const check = chess.in_check();
    if (mode === "local") return set(check ? "bad" : "", check ? "alert-triangle" : "clock", `${check ? "Échec ! " : ""}Au tour des ${turn}`);
    if (chess.turn() === myColor) return set(check ? "bad" : "good", check ? "alert-triangle" : "play", check ? "Échec ! À vous de jouer" : "À vous de jouer");
    return set("think", "clock", mode === "bot" ? "Tour de l'ordinateur" : "Tour de l'adversaire");
  }

  // ------------------------------------------------------------------ Interaction
  function trySelect(sq) {
    const p = chess.get(sq);
    if (p && p.color === chess.turn()) { selected = selected === sq ? null : sq; render(); return true; }
    return false;
  }
  async function tryMove(from, to) {
    const legal = chess.moves({ square: from, verbose: true }).filter((m) => m.to === to);
    if (!legal.length) return false;
    let promotion;
    if (legal[0].flags.includes("p")) promotion = await askPromotion(chess.turn());
    const mv = chess.move({ from, to, promotion: promotion || "q" });
    if (!mv) return false;
    selected = null; lastMove = { from, to };
    afterMove(mv);
    return true;
  }

  $("#board").addEventListener("click", async (e) => {
    const cell = e.target.closest(".sq");
    if (!cell || !isMyTurn()) return;
    const sq = cell.dataset.sq;
    if (selected && (await tryMove(selected, sq))) return;
    if (!trySelect(sq) && selected) { selected = null; render(); }
  });
  // Glisser-déposer (souris)
  $("#board").addEventListener("dragstart", (e) => {
    const cell = e.target.closest(".sq");
    if (!cell || !isMyTurn()) return e.preventDefault();
    selected = cell.dataset.sq;
    e.dataTransfer.setData("text/plain", selected);
    e.dataTransfer.effectAllowed = "move";
    requestAnimationFrame(render);
  });
  $("#board").addEventListener("dragover", (e) => e.preventDefault());
  $("#board").addEventListener("drop", async (e) => {
    e.preventDefault();
    const cell = e.target.closest(".sq");
    const from = e.dataTransfer.getData("text/plain");
    if (cell && from && !(await tryMove(from, cell.dataset.sq))) render();
  });

  function askPromotion(color) {
    return new Promise((resolve) => {
      $("#promo").innerHTML = ["q", "r", "b", "n"].map((t) => `<button type="button" data-p="${t}" class="pc ${color}" style="font-size:40px">${GLYPH[t]}</button>`).join("");
      UI.openModal("promoModal");
      $("#promo").onclick = (e) => {
        const b = e.target.closest("[data-p]");
        if (!b) return;
        UI.closeModal("promoModal");
        resolve(b.dataset.p);
      };
    });
  }

  function endInfo() {
    if (chess.in_checkmate()) return { reason: "checkmate", winner: chess.turn() === "w" ? "b" : "w" };
    if (chess.in_stalemate()) return { reason: "stalemate", winner: null };
    if (chess.in_threefold_repetition()) return { reason: "repetition", winner: null };
    if (chess.insufficient_material()) return { reason: "material", winner: null };
    if (chess.in_draw()) return { reason: "draw", winner: null };
    return null;
  }

  async function afterMove(mv) {
    const end = endInfo();
    render();
    if (mode === "multi") {
      try {
        await api("/api/echecs/move", { body: { game_id: gameId, fen: chess.fen(), san: mv.san, from: mv.from, to: mv.to, end } });
        await pollGame();
      } catch (e) { notifyError(e); await pollGame(); }
      return;
    }
    if (end) return finish({ reason: end.reason, winner: end.winner });
    if (mode === "bot" && chess.turn() !== myColor) botMove();
  }

  function finish(info) {
    ended = true;
    render();
    const winner = info.winner;
    const names = mode === "multi" && remote ? { w: remote.host, b: remote.guest } : null;
    const reasons = { checkmate: "par échec et mat", resign: "par abandon", stalemate: "Pat : aucun coup légal possible.", repetition: "Nulle par triple répétition.", material: "Nulle : matériel insuffisant.", draw: "Partie nulle." };
    let title, text, iconName = "trophy", tone = "";
    if (!winner) { title = "Partie nulle"; text = reasons[info.reason] || "Partie nulle."; iconName = "scale"; }
    else if (mode === "local") { title = `Victoire des ${winner === "w" ? "Blancs" : "Noirs"}`; text = `Gagné ${reasons[info.reason] || ""}.`; }
    else if (winner === myColor) { title = "Victoire !"; text = `Vous gagnez ${reasons[info.reason] || ""}${names ? ` contre @${names[winner === "w" ? "b" : "w"]}` : ""}.`; tone = "success"; }
    else { title = "Défaite"; text = `${names ? `@${names[winner]}` : "L'ordinateur"} l'emporte ${reasons[info.reason] || ""}.`; iconName = "flag"; tone = "danger"; }
    $("#endModal-title").textContent = title;
    $("#end-text").textContent = text;
    const ic = $("#endModal .modal-icon");
    ic.innerHTML = icon(iconName);
    ic.className = "modal-icon " + tone;
    $("#end-again").innerHTML = `${icon("refresh", "icon-sm")}${mode === "multi" ? "Nouveau salon" : "Rejouer"}`;
    setTimeout(() => UI.openModal("endModal"), 450);
  }

  $("#flip").addEventListener("click", () => { orientation = orientation === "w" ? "b" : "w"; render(); });
  $("#undo").addEventListener("click", () => {
    if (ended || thinking) return;
    chess.undo();
    if (mode === "bot" && chess.turn() !== myColor) chess.undo();
    const h = chess.history({ verbose: true });
    lastMove = h.length ? { from: h[h.length - 1].from, to: h[h.length - 1].to } : null;
    selected = null; render();
  });
  $("#resign").addEventListener("click", async () => {
    if (mode !== "multi") return mode === "bot" ? startBot() : startLocal();
    if (ended) return backToMenu();
    const okd = await UI.confirm({ title: "Abandonner la partie ?", message: "La victoire sera attribuée à votre adversaire.", confirmText: "Abandonner", danger: true });
    if (!okd) return;
    try { await api("/api/echecs/leave", { body: { game_id: gameId } }); await pollGame(); } catch (e) { notifyError(e); }
  });

  // ------------------------------------------------------------------ IA (alpha-bêta)
  // Tables de position simplifiées (point de vue des blancs, rang 8 en haut)
  const PST = {
    p: [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5, 0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
    n: [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30, -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
    b: [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10, -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
    r: [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
    q: [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5, 0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
    k: [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20],
  };
  function evaluate() {
    let s = 0;
    const b = chess.board();
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
      const p = b[r][f];
      if (!p) continue;
      const idx = p.color === "w" ? r * 8 + f : (7 - r) * 8 + f;
      s += (p.color === "w" ? 1 : -1) * (VALUE[p.type] + PST[p.type][idx]);
    }
    return s;
  }
  function ordered() {
    return chess.moves({ verbose: true }).sort((a, b) => (b.captured ? VALUE[b.captured] - VALUE[a.piece] / 10 : 0) - (a.captured ? VALUE[a.captured] - VALUE[b.piece] / 10 : 0));
  }
  function search(depth, alpha, beta, maximizing) {
    if (chess.in_checkmate()) return maximizing ? -100000 - depth : 100000 + depth;
    if (chess.in_draw()) return 0;
    if (depth === 0) return evaluate();
    const moves = ordered();
    if (maximizing) {
      let best = -Infinity;
      for (const m of moves) {
        chess.move(m); best = Math.max(best, search(depth - 1, alpha, beta, false)); chess.undo();
        alpha = Math.max(alpha, best); if (beta <= alpha) break;
      }
      return best;
    }
    let best = Infinity;
    for (const m of moves) {
      chess.move(m); best = Math.min(best, search(depth - 1, alpha, beta, true)); chess.undo();
      beta = Math.min(beta, best); if (beta <= alpha) break;
    }
    return best;
  }
  function chooseMove() {
    const white = chess.turn() === "w";
    const moves = ordered();
    if (level === 1 && Math.random() < 0.3) return moves[Math.floor(Math.random() * moves.length)];
    const depth = level === 1 ? 1 : level === 2 ? 2 : 3;
    let best = null, bestScore = white ? -Infinity : Infinity;
    for (const m of moves) {
      chess.move(m);
      const score = search(depth - 1, -Infinity, Infinity, !white) + (level < 3 ? Math.random() * 20 - 10 : 0);
      chess.undo();
      if (white ? score > bestScore : score < bestScore) { bestScore = score; best = m; }
    }
    return best || moves[0];
  }
  function botMove() {
    thinking = true; render();
    setTimeout(() => {
      const m = chooseMove();
      thinking = false;
      if (!m || mode !== "bot") return render();
      const mv = chess.move(m);
      lastMove = { from: mv.from, to: mv.to };
      afterMove(mv);
    }, 350);
  }

  // ------------------------------------------------------------------ Démarrage
  loadLobby();
  setInterval(loadLobby, 3000);
})();
