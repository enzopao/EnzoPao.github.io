/* Assistant IA (Ollama) */
(function () {
  const { $, $$, api, esc, icon, notifyError } = UI;
  let currentId = null, history = [], file = null, sending = false;

  // --- Markdown sécurisé + coloration syntaxique
  function md(text) {
    const html = window.marked ? marked.parse(String(text || ""), { breaks: true, gfm: true }) : esc(text);
    const clean = window.DOMPurify ? DOMPurify.sanitize(html) : esc(text);
    const box = document.createElement("div");
    box.className = "md";
    box.innerHTML = clean;
    $$("a", box).forEach((a) => { a.target = "_blank"; a.rel = "noopener"; });
    $$("pre code", box).forEach((code) => {
      if (window.hljs) { try { hljs.highlightElement(code); } catch (_) {} }
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "btn btn-sm copy-code";
      btn.innerHTML = icon("copy", "icon-sm") + "Copier";
      btn.onclick = () => UI.copy(code.innerText, "Code copié");
      code.parentElement.appendChild(btn);
    });
    return box;
  }

  // --- Fil de discussion
  const thread = $("#thread");
  const scroller = $("#chat-scroll");
  const scrollDown = () => { scroller.scrollTop = scroller.scrollHeight; };

  function showWelcome() {
    thread.innerHTML = "";
    thread.appendChild($("#welcome-tpl").content.cloneNode(true));
    $$(".suggestion", thread).forEach((s) => s.addEventListener("click", () => { $("#prompt").value = s.dataset.prompt; autoSize(); send(); }));
  }

  function addUser(text, fileName) {
    const el = document.createElement("div");
    el.className = "msg user";
    el.innerHTML = `<div class="bubble">${fileName ? `<div class="file-chip">${icon("paperclip", "icon-sm")}${esc(fileName)}</div>` : ""}${esc(text)}</div>`;
    thread.appendChild(el);
    scrollDown();
  }

  function addAi(text, { error = false, pending = false } = {}) {
    const el = document.createElement("div");
    el.className = "msg ai" + (error ? " error" : "");
    el.innerHTML = `<div class="avatar-ai">${icon("sparkles")}</div><div class="body"></div>`;
    const body = el.querySelector(".body");
    if (pending) body.innerHTML = '<div class="typing"><span></span><span></span><span></span></div>';
    else if (error) body.textContent = text;
    else body.appendChild(md(text));
    thread.appendChild(el);
    scrollDown();
    return el;
  }

  // --- Historique
  function groupLabel(ts) {
    const d = new Date(ts * 1000), now = new Date();
    const days = Math.floor((new Date(now.toDateString()) - new Date(d.toDateString())) / 86400000);
    if (days <= 0) return "Aujourd'hui";
    if (days === 1) return "Hier";
    if (days < 7) return "7 derniers jours";
    return "Plus ancien";
  }

  function renderHistory() {
    const list = $("#history-list");
    if (!history.length) { list.innerHTML = `<div class="text-sm text-subtle" style="padding:8px 10px">Aucune conversation pour l'instant.</div>`; return; }
    let last = "", html = "";
    history.forEach((c) => {
      const g = groupLabel(c.updated_at || 0);
      if (g !== last) { html += `<div class="history-group">${g}</div>`; last = g; }
      html += `<div class="history-item ${c.id === currentId ? "active" : ""}" data-id="${esc(c.id)}" role="button" tabindex="0">
        <span class="t">${esc(c.title)}</span>
        <button class="btn btn-ghost btn-icon btn-sm del" data-del="${esc(c.id)}" aria-label="Supprimer">${icon("trash", "icon-sm")}</button>
      </div>`;
    });
    list.innerHTML = html;
  }

  async function loadHistory() {
    try { history = (await api("/api/ai/history")).history || []; renderHistory(); }
    catch (e) { notifyError(e); }
  }

  function openChat(id) {
    const chat = history.find((c) => c.id === id);
    if (!chat) return;
    currentId = id;
    thread.innerHTML = "";
    chat.messages.forEach((m) => (m.role === "user" ? addUser(m.content) : addAi(m.content)));
    renderHistory();
    $("#history").classList.remove("open");
  }

  function newChat() {
    currentId = null;
    showWelcome();
    renderHistory();
    $("#history").classList.remove("open");
    $("#prompt").focus();
  }

  $("#history-list").addEventListener("click", async (e) => {
    const del = e.target.closest("[data-del]");
    if (del) {
      e.stopPropagation();
      if (!(await UI.confirm({ title: "Supprimer cette conversation ?", confirmText: "Supprimer", danger: true }))) return;
      try {
        await api("/api/ai/delete", { body: { chat_id: del.dataset.del } });
        if (currentId === del.dataset.del) newChat();
        loadHistory();
      } catch (err) { notifyError(err); }
      return;
    }
    const item = e.target.closest("[data-id]");
    if (item) openChat(item.dataset.id);
  });

  // --- Saisie
  const prompt = $("#prompt");
  function autoSize() { prompt.style.height = "auto"; prompt.style.height = Math.min(prompt.scrollHeight, 220) + "px"; }
  prompt.addEventListener("input", autoSize);
  prompt.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } });

  $("#attach").addEventListener("click", () => $("#file").click());
  $("#file").addEventListener("change", (e) => {
    file = e.target.files[0] || null;
    $("#attachment").hidden = !file;
    $("#file-name").textContent = file ? file.name : "";
  });
  function clearFile() { file = null; $("#file").value = ""; $("#attachment").hidden = true; }
  $("#file-clear").addEventListener("click", clearFile);

  async function send() {
    const text = prompt.value.trim();
    if ((!text && !file) || sending) return;
    sending = true;
    $("#send").disabled = true;
    if (!currentId) thread.innerHTML = "";
    addUser(text, file && file.name);
    const pending = addAi("", { pending: true });
    prompt.value = ""; autoSize();

    const opts = {};
    if (file) {
      const fd = new FormData();
      fd.append("prompt", text);
      if (currentId) fd.append("chat_id", currentId);
      fd.append("file", file);
      opts.form = fd;
    } else {
      opts.body = { prompt: text, chat_id: currentId };
    }
    clearFile();

    try {
      const res = await api("/api/ai/chat", opts);
      pending.parentNode.removeChild(pending);
      currentId = res.chat_id;
      addAi(res.reponse);
      loadHistory();
    } catch (e) {
      pending.parentNode.removeChild(pending);
      addAi(e.message, { error: true });
    } finally {
      sending = false;
      $("#send").disabled = false;
      prompt.focus();
    }
  }
  $("#composer").addEventListener("submit", (e) => { e.preventDefault(); send(); });

  $("#new-chat").addEventListener("click", newChat);
  $("#hist-toggle").addEventListener("click", () => $("#history").classList.toggle("open"));

  showWelcome();
  loadHistory();
  prompt.focus();
})();
