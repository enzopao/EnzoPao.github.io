/* Drive — gestionnaire de fichiers personnel */
(function () {
  const { $, $$, api, esc, icon, fmt, toast, notifyError, busy } = UI;
  const page = UI.data("page-data") || {};
  const ROOTS = {
    drive: { path: "", label: "Mon Drive" },
    shared: { path: "Partagés avec moi", label: "Partagés avec moi" },
    vault: { path: ".Coffre-fort", label: "Coffre-fort" },
  };
  const SYSTEM = new Set(["Partagés avec moi", ".Coffre-fort"]);
  const csrf = () => (document.querySelector('meta[name="csrf-token"]') || {}).content || "";

  let root = "drive";
  let path = "";
  let items = [];
  let view = localStorage.getItem("cloudos_drive_view") || "list";
  let vaultOpen = false;

  // ------------------------------------------------------------ Types de fichiers
  const EXT = {
    image: ["png", "jpg", "jpeg", "gif", "webp", "bmp", "avif", "heic"],
    video: ["mp4", "webm", "mov", "mkv", "avi", "m4v"],
    audio: ["mp3", "wav", "ogg", "flac", "m4a", "aac"],
    pdf: ["pdf"],
    archive: ["zip", "rar", "7z", "tar", "gz", "bz2", "xz"],
    code: ["py", "js", "ts", "json", "html", "css", "sh", "c", "cpp", "h", "java", "go", "rs", "php", "sql", "yml", "yaml", "xml", "md"],
    doc: ["doc", "docx", "odt", "txt", "rtf", "xls", "xlsx", "ods", "csv", "ppt", "pptx", "odp"],
  };
  const ICONS = { folder: "folder", image: "image", video: "video", audio: "music", pdf: "file-text", archive: "archive", code: "file-code", doc: "file-text", file: "file" };
  const TEXT_PREVIEW = ["txt", "md", "csv", "log", "json", "py", "js", "ts", "css", "sh", "yml", "yaml", "sql", "c", "cpp", "h", "java", "go", "rs", "php", "ini", "conf", "html", "xml", "svg"];

  const ext = (name) => (name.includes(".") ? name.split(".").pop().toLowerCase() : "");
  function kind(item) {
    if (item.is_dir) return "folder";
    const e = ext(item.name);
    for (const [k, list] of Object.entries(EXT)) if (list.includes(e)) return k;
    return "file";
  }
  const typeIcon = (k) => `<span class="ftype ${k}">${icon(ICONS[k] || "file")}</span>`;
  const full = (name) => (path ? path + "/" + name : name);
  const viewUrl = (p) => window.demoFichier(p);

  /** Nom affiché + expéditeur pour les fichiers reçus (« De_<user>_<nom> »). */
  function display(item) {
    if (root === "shared" && path === ROOTS.shared.path) {
      const m = /^De_([^_]+)_(.+)$/.exec(item.name);
      if (m) return { name: m[2], from: m[1] };
    }
    return { name: item.name, from: null };
  }

  // ------------------------------------------------------------ Déverrouillage
  const pinCtl = UI.bindPinInputs($("#pin"), () => unlock());

  async function unlock() {
    const value = pinCtl.value();
    if (value.length !== 4) return pinCtl.shake();
    const btn = $("#unlock");
    busy(btn, true);
    $("#pin-error").hidden = true;
    try {
      await api("/api/cloud/unlock", { body: { pin: value } });
      $("#locked").hidden = true;
      $("#drive").hidden = false;
      $("#lock-btn").hidden = false;
      openRoot("drive");
    } catch (e) {
      $("#pin-error").textContent = e.message;
      $("#pin-error").hidden = false;
      pinCtl.shake();
      pinCtl.clear();
    }
    busy(btn, false);
  }
  $("#unlock").addEventListener("click", unlock);

  $("#lock-btn").addEventListener("click", async () => {
    try { await api("/api/cloud/lock", { body: {} }); } catch (_) {}
    location.reload();
  });

  // ------------------------------------------------------------ Navigation
  async function openRoot(name) {
    if (name === "vault" && !vaultOpen) {
      const pwd = await UI.prompt({
        title: "Ouvrir le Coffre-fort",
        message: "Ce dossier est protégé par le mot de passe de votre compte.",
        label: "Mot de passe", type: "password", required: true, confirmText: "Déverrouiller",
        iconName: "folder-lock",
      });
      if (pwd === null) return;
      try {
        await api("/api/cloud/verify_password", { body: { password: pwd } });
        vaultOpen = true;
        $('[data-root="vault"]').classList.add("open");
      } catch (e) { return notifyError(e); }
    }
    root = name;
    $$(".drive-nav-item").forEach((b) => b.classList.toggle("active", b.dataset.root === name));
    load(ROOTS[name].path);
  }

  $("#drive-nav").addEventListener("click", (e) => {
    const b = e.target.closest("[data-root]");
    if (b) openRoot(b.dataset.root);
  });

  function crumbs() {
    const base = ROOTS[root];
    const rel = path.slice(base.path.length).replace(/^\//, "");
    const parts = rel ? rel.split("/") : [];
    let acc = base.path;
    const html = [`<button data-path="${esc(base.path)}">${esc(base.label)}</button>`];
    parts.forEach((p) => {
      acc = acc ? acc + "/" + p : p;
      html.push(icon("chevron-right", "sep"), `<button data-path="${esc(acc)}">${esc(p)}</button>`);
    });
    $("#crumbs").innerHTML = html.join("");
  }
  $("#crumbs").addEventListener("click", (e) => {
    const b = e.target.closest("[data-path]");
    if (b) load(b.dataset.path);
  });

  // ------------------------------------------------------------ Chargement
  async function load(p) {
    path = p;
    $("#search").value = "";
    crumbs();
    try {
      const data = await api("/api/cloud/list", { body: { path } });
      items = data.items || [];
      if (root === "drive" && path === "") items = items.filter((i) => !SYSTEM.has(i.name));
      quota(data.used_bytes, data.max_bytes);
      render();
    } catch (e) {
      if (e.status === 403 && /verrouill/i.test(e.message)) return location.reload();
      $("#files").innerHTML = UI.emptyState({ iconName: "alert-circle", title: "Dossier inaccessible", text: e.message });
    }
  }

  function quota(used, max) {
    const pct = max ? (used / max) * 100 : 0;
    $("#quota-bar").style.width = Math.min(pct, 100) + "%";
    $("#quota-bar").parentElement.className = "progress mt-2" + (pct > 90 ? " danger" : pct > 75 ? " warning" : "");
    $("#quota-pct").textContent = fmt.percent(pct, pct < 10 ? 1 : 0);
    $("#quota-text").textContent = `${fmt.bytes(used)} utilisés sur ${fmt.bytes(max)}`;
  }

  // ------------------------------------------------------------ Rendu
  function actionsFor(item) {
    const isSys = SYSTEM.has(item.name) && path === "";
    const a = [];
    if (!item.is_dir) a.push(["download", "download", "Télécharger"]);
    if (!item.is_dir && ext(item.name) === "zip") a.push(["extract", "package", "Extraire l'archive"]);
    if (!isSys && root !== "vault") a.push(["share", "share", "Partager"]);
    if (!isSys) a.push(["rename", "edit", "Renommer"], ["delete", "trash", "Supprimer"]);
    return a.map(([act, ic, title]) =>
      `<button class="btn btn-ghost btn-icon btn-sm${act === "delete" ? " text-danger" : ""}" data-act="${act}" title="${title}" aria-label="${title}">${icon(ic, "icon-sm")}</button>`
    ).join("");
  }

  function render() {
    const q = $("#search").value.trim().toLowerCase();
    const list = q ? items.filter((i) => display(i).name.toLowerCase().includes(q)) : items;
    $$("#view-toggle [data-view]").forEach((b) => b.classList.toggle("active", b.dataset.view === view));
    const host = $("#files");

    if (!list.length) {
      const empty = q
        ? { iconName: "search", title: "Aucun résultat", text: `Aucun élément ne correspond à « ${q} ».` }
        : root === "shared"
          ? { iconName: "share", title: "Rien de partagé pour l'instant", text: "Les fichiers que l'on vous envoie apparaîtront ici." }
          : { iconName: "upload-cloud", title: "Ce dossier est vide", text: "Glissez-déposez des fichiers ici ou utilisez le bouton Importer." };
      host.innerHTML = UI.emptyState(empty);
      return;
    }

    if (view === "grid") {
      host.innerHTML = `<div class="files-grid">${list.map((item) => {
        const k = kind(item), d = display(item);
        const thumb = k === "image" ? `<img src="${esc(viewUrl(full(item.name)))}" alt="" loading="lazy">` : typeIcon(k);
        return `<div class="tile" data-name="${esc(item.name)}" tabindex="0">
          <div class="thumb">${thumb}</div>
          <div class="meta"><div class="fname" title="${esc(d.name)}">${esc(d.name)}</div>
            <div class="sub">${d.from ? "De @" + esc(d.from) : item.is_dir ? "Dossier" : fmt.bytes(item.size)}</div></div>
          <div class="tile-actions">${actionsFor(item)}</div>
        </div>`;
      }).join("")}</div>`;
      return;
    }

    host.innerHTML = `<div class="table-wrap"><table class="table files-table">
      <thead><tr><th class="name-col">Nom</th><th class="col-date">Modifié</th><th class="num">Taille</th><th class="actions"></th></tr></thead>
      <tbody>${list.map((item) => {
        const k = kind(item), d = display(item);
        return `<tr data-name="${esc(item.name)}">
          <td class="name-col"><div class="name-cell">${typeIcon(k)}<span class="fname" title="${esc(d.name)}">${esc(d.name)}</span>${d.from ? `<span class="badge badge-accent sender">De @${esc(d.from)}</span>` : ""}</div></td>
          <td class="muted col-date">${item.modified ? fmt.relative(item.modified) : "—"}</td>
          <td class="num muted">${item.is_dir ? "—" : fmt.bytes(item.size)}</td>
          <td class="actions"><div class="row-actions">${actionsFor(item)}</div></td>
        </tr>`;
      }).join("")}</tbody></table></div>`;
  }

  $("#search").addEventListener("input", UI.debounce(render, 120));
  $("#view-toggle").addEventListener("click", (e) => {
    const b = e.target.closest("[data-view]");
    if (!b) return;
    view = b.dataset.view;
    localStorage.setItem("cloudos_drive_view", view);
    render();
  });

  $("#files").addEventListener("click", (e) => {
    const holder = e.target.closest("[data-name]");
    if (!holder) return;
    const item = items.find((i) => i.name === holder.dataset.name);
    if (!item) return;
    const btn = e.target.closest("[data-act]");
    if (btn) return ACTIONS[btn.dataset.act](item, btn);
    if (e.target.closest(".name-cell") || holder.classList.contains("tile")) open(item);
  });
  $("#files").addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || !e.target.classList.contains("tile")) return;
    const item = items.find((i) => i.name === e.target.dataset.name);
    if (item) open(item);
  });

  function open(item) {
    if (item.is_dir) return load(full(item.name));
    preview(item);
  }

  // ------------------------------------------------------------ Actions
  const ACTIONS = {
    async download(item) {
      try {
        const res = await api("/api/cloud/download", { body: { filepath: full(item.name) }, raw: true });
        const url = URL.createObjectURL(await res.blob());
        const a = document.createElement("a");
        a.href = url; a.download = display(item).name;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
      } catch (e) { notifyError(e); }
    },
    async extract(item, btn) {
      busy(btn, true);
      try {
        await api("/api/cloud/extract", { body: { filepath: full(item.name) } });
        toast("Archive extraite.");
        load(path);
      } catch (e) { notifyError(e); busy(btn, false); }
    },
    async rename(item) {
      const name = await UI.prompt({ title: "Renommer", label: "Nouveau nom", value: item.name, required: true, confirmText: "Renommer", iconName: "edit" });
      if (!name || name === item.name) return;
      try {
        await api("/api/cloud/rename", { body: { filepath: full(item.name), new_name: name } });
        toast("Élément renommé.");
        load(path);
      } catch (e) { notifyError(e); }
    },
    async delete(item) {
      const ok = await UI.confirm({
        title: `Supprimer « ${display(item).name} » ?`,
        message: item.is_dir ? "Le dossier et tout son contenu seront définitivement supprimés." : "Le fichier sera définitivement supprimé.",
        confirmText: "Supprimer", danger: true,
      });
      if (!ok) return;
      try {
        await api("/api/cloud/delete", { body: { filepath: full(item.name) } });
        toast("Élément supprimé.");
        load(path);
      } catch (e) { notifyError(e); }
    },
    share(item) { openShare(item); },
  };

  // ------------------------------------------------------------ Nouveau dossier
  $("#new-folder").addEventListener("click", async () => {
    const name = await UI.prompt({ title: "Nouveau dossier", label: "Nom du dossier", placeholder: "Projets 2026", required: true, confirmText: "Créer", iconName: "folder-plus" });
    if (!name) return;
    try {
      await api("/api/cloud/create_folder", { body: { path, name } });
      toast("Dossier créé.");
      load(path);
    } catch (e) { notifyError(e); }
  });

  // ------------------------------------------------------------ Import
  function uploadOne(file, onProgress) {
    return new Promise((resolve, reject) => {
      const form = new FormData();
      form.append("file", file);
      form.append("path", path);
      const xhr = new XMLHttpRequest();
      xhr.open("POST", "/api/cloud/upload");
      xhr.setRequestHeader("X-CSRF-Token", csrf());
      xhr.setRequestHeader("Accept", "application/json");
      xhr.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
      xhr.onload = () => {
        let data = {};
        try { data = JSON.parse(xhr.responseText); } catch (_) {}
        if (xhr.status === 413) return reject(new Error("Fichier trop volumineux pour le serveur."));
        if (xhr.status >= 400 || data.erreur) return reject(new Error(data.erreur || "Erreur " + xhr.status));
        resolve();
      };
      xhr.onerror = () => reject(new Error("Connexion interrompue pendant l'envoi."));
      xhr.send(form);
    });
  }

  async function upload(files) {
    files = Array.from(files || []);
    if (!files.length) return;
    if (root === "shared") return toast("Impossible d'importer dans « Partagés avec moi ».", "warning");
    const bar = document.createElement("div");
    bar.className = "upload-progress";
    bar.innerHTML = `${icon("upload-cloud")}<span class="label"></span><div class="progress"><span style="width:0"></span></div>`;
    $(".drive-toolbar").after(bar);
    let done = 0, failed = 0;
    for (const [i, file] of files.entries()) {
      $(".label", bar).textContent = `Envoi ${i + 1}/${files.length} · ${file.name}`;
      try {
        await uploadOne(file, (p) => { $(".progress > span", bar).style.width = ((i + p) / files.length) * 100 + "%"; });
        done++;
      } catch (e) {
        failed++;
        toast(`${file.name} : ${e.message}`, "error", 6000);
      }
    }
    bar.remove();
    $("#file-input").value = "";
    if (done) toast(done > 1 ? `${done} fichiers importés.` : "Fichier importé.");
    if (done || failed) load(path);
  }
  $("#file-input").addEventListener("change", (e) => upload(e.target.files));

  // Glisser-déposer
  let depth = 0;
  const main = $("#drive-main");
  const hasFiles = (e) => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes("Files");
  window.addEventListener("dragenter", (e) => {
    if (!hasFiles(e) || $("#drive").hidden || root === "shared") return;
    e.preventDefault(); depth++; main.classList.add("dragging");
  });
  window.addEventListener("dragleave", () => { depth = Math.max(0, depth - 1); if (!depth) main.classList.remove("dragging"); });
  window.addEventListener("dragover", (e) => { if (hasFiles(e)) e.preventDefault(); });
  window.addEventListener("drop", (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault(); depth = 0; main.classList.remove("dragging");
    if (!$("#drive").hidden && root !== "shared") upload(e.dataTransfer.files);
  });

  // ------------------------------------------------------------ Aperçu
  let previewItem = null;
  async function preview(item) {
    previewItem = item;
    const k = kind(item), e = ext(item.name), url = viewUrl(full(item.name));
    const body = $("#preview-body");
    $("#previewModal-title").textContent = display(item).name;
    if (k === "image") body.innerHTML = `<img src="${esc(url)}" alt="">`;
    else if (k === "video") body.innerHTML = `<video src="${esc(url)}" controls autoplay></video>`;
    else if (k === "audio") body.innerHTML = `<audio src="${esc(url)}" controls autoplay></audio>`;
    else if (k === "pdf") body.innerHTML = `<iframe src="${esc(url)}" title="Aperçu PDF"></iframe>`;
    else if (TEXT_PREVIEW.includes(e) && item.size < 512 * 1024) {
      body.innerHTML = `<div class="skeleton" style="width:100%;height:200px"></div>`;
      try {
        const txt = await (await api(url, { raw: true })).text();
        body.innerHTML = `<pre></pre>`;
        $("pre", body).textContent = txt;
      } catch (err) { body.innerHTML = UI.emptyState({ iconName: "alert-circle", title: "Aperçu impossible", text: err.message }); }
    } else {
      body.innerHTML = UI.emptyState({ iconName: ICONS[k] || "file", title: "Aperçu indisponible", text: `${fmt.bytes(item.size)} · téléchargez le fichier pour l'ouvrir.` });
    }
    UI.openModal("previewModal");
  }
  $("#preview-dl").addEventListener("click", () => previewItem && ACTIONS.download(previewItem));
  $("#previewModal").addEventListener("modal:close", () => { $("#preview-body").innerHTML = ""; });

  // ------------------------------------------------------------ Partage
  let shareItem = null, shareTo = "";
  const users = (page.users || []).slice().sort();

  function renderUsers() {
    const q = $("#share-search").value.replace("@", "").trim().toLowerCase();
    const list = users.filter((u) => u.toLowerCase().includes(q));
    $("#share-users").innerHTML = list.length
      ? list.map((u) => `<button type="button" class="share-user${u === shareTo ? " selected" : ""}" data-user="${esc(u)}"><span class="avatar sm">${esc(fmt.initials(u))}</span>@${esc(u)}${u === shareTo ? icon("check", "icon-sm") : ""}</button>`).join("")
      : `<p class="text-sm text-subtle" style="padding:8px 4px">Aucun utilisateur trouvé.</p>`;
    $("#share-submit").disabled = !shareTo;
  }

  function openShare(item) {
    shareItem = item; shareTo = "";
    $("#share-name").textContent = display(item).name;
    $("#share-dir-warn").hidden = !item.is_dir;
    $("#share-search").value = "";
    renderUsers();
    UI.openModal("shareModal");
    setTimeout(() => $("#share-search").focus(), 60);
  }
  $("#share-search").addEventListener("input", renderUsers);
  $("#share-users").addEventListener("click", (e) => {
    const b = e.target.closest("[data-user]");
    if (!b) return;
    shareTo = b.dataset.user;
    renderUsers();
  });
  $("#share-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!shareItem || !shareTo) return;
    const btn = $("#share-submit");
    busy(btn, true);
    try {
      await api("/api/cloud/share", { body: { filepath: full(shareItem.name), target_user: shareTo } });
      UI.closeModal("shareModal");
      toast(`${shareItem.is_dir ? "Dossier" : "Fichier"} envoyé à @${shareTo}.`);
    } catch (err) { notifyError(err); }
    busy(btn, false);
  });

  // ------------------------------------------------------------ Démarrage
  if (!$("#drive").hidden) openRoot("drive");
})();
