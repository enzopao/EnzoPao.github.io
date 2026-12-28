/* Services et infrastructure — catalogue documenté */
(function () {
  const { $, $$, api, esc, icon, fmt, toast, notifyError, busy } = UI;
  const page = UI.data("page-data") || {};
  /** Harmonise l'ancien format (name, system, rating /10, dateAdded jj/mm/aaaa) avec le nouveau. */
  function normalize(d) {
    const out = { ...d };
    out.title = d.title || d.name || "Service sans nom";
    out.category = d.category || d.system || (d.type && d.type !== "PDF" ? String(d.type).trim() : "") || "Autre";
    if (!d.date && d.dateAdded) {
      const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(d.dateAdded);
      out.date = m ? `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}` : "";
    }
    if ((d.note_efficiency === undefined || d.note_efficiency === "") && d.rating !== undefined && d.rating !== "") {
      const r = parseFloat(d.rating);
      if (!isNaN(r)) out.note_efficiency = String(Math.round((r > 5 ? r / 2 : r) * 2) / 2);
    }
    return out;
  }
  let items = (Array.isArray(page.items) ? page.items : []).map(normalize);
  const canEdit = !!page.canEdit;
  let catFilter = "all";

  function osStyle(cat) {
    const c = String(cat || "").toLowerCase();
    if (c.includes("windows")) return ["monitor", "#0EA5E9"];
    if (c.includes("debian")) return ["terminal", "#D70A53"];
    if (c.includes("kali")) return ["shield", "#367BF0"];
    if (c.includes("ubuntu")) return ["terminal", "#E95420"];
    if (c.includes("linux")) return ["terminal", "#F59E0B"];
    if (c.includes("docker")) return ["package", "#2496ED"];
    if (c.includes("nginx") || c.includes("web")) return ["globe", "#009639"];
    if (c.includes("tailscale") || c.includes("vpn")) return ["network", "#6366F1"];
    if (c.includes("réseau") || c.includes("reseau") || c.includes("network")) return ["wifi", "#14B8A6"];
    if (c.includes("proxmox") || c.includes("virtual")) return ["layers", "#E57000"];
    return ["server", "#64748B"];
  }
  const num = (v) => { const n = parseFloat(v); return isNaN(n) ? null : n; };
  const stars = (v) => {
    const n = num(v);
    return `<div class="stars" title="${n === null ? "Non noté" : fmt.number(n, 1) + " / 5"}">${Array.from({ length: 5 }, (_, i) => `<span class="${n !== null && i < Math.round(n) ? "on" : ""}">${icon("star")}</span>`).join("")}</div>`;
  };
  const hasDoc = (d) => d.url && d.url !== "#";

  function render() {
    const cats = [...new Set(items.map((d) => d.category || "Autre"))].sort((a, b) => a.localeCompare(b, "fr"));
    const effs = items.map((d) => num(d.note_efficiency)).filter((n) => n !== null);
    $("#k-total").textContent = items.length;
    $("#k-cats").textContent = cats.length;
    $("#k-eff").innerHTML = effs.length ? `${fmt.number(effs.reduce((a, b) => a + b, 0) / effs.length, 1)}<small> / 5</small>` : "—";
    $("#k-docs").textContent = items.filter(hasDoc).length;
    if (catFilter !== "all" && !cats.includes(catFilter)) catFilter = "all";
    $("#cats").innerHTML = cats.length > 1 ? [`<button class="chip${catFilter === "all" ? " active" : ""}" data-cat="all">Toutes</button>`]
      .concat(cats.map((c) => `<button class="chip${catFilter === c ? " active" : ""}" data-cat="${esc(c)}">${esc(c)}</button>`)).join("") : "";
    if ($("#cat-list")) $("#cat-list").innerHTML = [...new Set(["Windows", "Debian", "Kali Linux", "Docker", "Nginx", "Tailscale", "Réseau", ...cats])].map((c) => `<option value="${esc(c)}">`).join("");

    const q = $("#search").value.trim().toLowerCase();
    const list = items.filter((d) => (catFilter === "all" || (d.category || "Autre") === catFilter)
      && (!q || `${d.title} ${d.description || ""} ${d.category}`.toLowerCase().includes(q)));
    if (!list.length) {
      $("#catalog").innerHTML = `<div class="card">${UI.emptyState(q || catFilter !== "all"
        ? { iconName: "search", title: "Aucun service trouvé", text: "Modifiez la recherche ou la catégorie." }
        : { iconName: "server", title: "Catalogue vide", text: "Documentez ici chaque service installé : rôle, date, qualité de mise en place.", actionHtml: canEdit ? `<button class="btn btn-primary btn-sm" data-add>${icon("plus", "icon-sm")}Ajouter un service</button>` : "" })}</div>`;
      return;
    }
    const sorted = [...list].sort((x, y) => String(x.category).localeCompare(String(y.category), "fr") || String(x.title).localeCompare(String(y.title), "fr"));
    $("#catalog").innerHTML = `<div class="srv-grid">${sorted.map((d) => {
      const [ic, color] = osStyle(d.category);
      return `
        <article class="card srv">
          <div class="top"><span class="os" style="background:linear-gradient(135deg, ${color}, color-mix(in srgb, ${color} 60%, black))">${icon(ic)}</span>
            <div style="min-width:0;flex:1"><div class="name">${esc(d.title)}</div><div class="date">${d.date ? "En service depuis le " + esc(fmt.date(d.date + "T12:00:00", { day: "numeric", month: "long", year: "numeric" })) : "Date inconnue"}</div></div>
            <span class="badge">${esc(d.category)}</span></div>
          <p class="desc${d.description ? "" : " none"}">${esc(d.description || "Aucune description renseignée.")}</p>
          <div class="scores">
            <div class="score"><div class="lbl">${icon("settings")}Mise en place</div>${stars(d.note_setup)}</div>
            <div class="score"><div class="lbl">${icon("zap")}Efficacité</div>${stars(d.note_efficiency)}</div>
          </div>
          <div class="foot">
            ${hasDoc(d) ? `<a class="btn btn-sm" href="${esc(d.url)}" target="_blank" rel="noopener noreferrer">${icon("file-text", "icon-sm")}Documentation</a>` : `<span class="text-xs text-subtle">Pas de documentation</span>`}
            ${canEdit ? `<div class="actions"><button class="btn btn-ghost btn-icon btn-sm" data-edit="${esc(d.id)}" title="Modifier" aria-label="Modifier">${icon("edit", "icon-sm")}</button>
              <button class="btn btn-ghost btn-icon btn-sm text-danger" data-del="${esc(d.id)}" title="Supprimer" aria-label="Supprimer">${icon("trash", "icon-sm")}</button></div>` : ""}
          </div>
        </article>`;
    }).join("")}</div>`;
  }

  $("#search").addEventListener("input", UI.debounce(render, 120));
  $("#cats").addEventListener("click", (e) => { const b = e.target.closest("[data-cat]"); if (b) { catFilter = b.dataset.cat; render(); } });

  if (canEdit) {
    // Notes en étoiles
    function starInput(holder, value) {
      const target = $("#" + holder.dataset.stars);
      target.value = value || "";
      holder.innerHTML = Array.from({ length: 5 }, (_, i) => `<button type="button" data-v="${i + 1}" class="${i < (+value || 0) ? "on" : ""}" aria-label="${i + 1} sur 5">${icon("star")}</button>`).join("");
    }
    $$("[data-stars]").forEach((h) => h.addEventListener("click", (e) => {
      const b = e.target.closest("[data-v]");
      if (!b) return;
      const cur = $("#" + h.dataset.stars).value;
      starInput(h, cur === b.dataset.v ? "" : b.dataset.v);
    }));

    $("#f-file").addEventListener("change", () => {
      const f = $("#f-file").files[0];
      $("#drop-text").textContent = f ? f.name : "Choisir un fichier PDF";
      $("#drop").classList.toggle("has-file", !!f);
    });

    function openForm(d) {
      $("#srv-form").reset();
      $("#f-id").value = d ? d.id : "";
      $("#f-title").value = d ? d.title : "";
      $("#f-cat").value = d ? d.category : "";
      $("#f-date").value = d && d.date ? d.date : new Date().toISOString().slice(0, 10);
      $("#f-desc").value = d ? d.description || "" : "";
      $("#f-url").value = d && hasDoc(d) ? d.url : "";
      $$("[data-stars]").forEach((h) => starInput(h, d ? (h.dataset.stars === "f-setup" ? d.note_setup : d.note_efficiency) : ""));
      $("#drop-text").textContent = d && hasDoc(d) ? "Remplacer le PDF (facultatif)" : "Choisir un fichier PDF";
      $("#drop").classList.remove("has-file");
      $("#srvModal-title").textContent = d ? "Modifier le service" : "Nouveau service";
      UI.openModal("srvModal");
      setTimeout(() => $("#f-title").focus(), 60);
    }

    document.addEventListener("click", async (e) => {
      if (e.target.closest("#add, [data-add]")) return openForm();
      const ed = e.target.closest("[data-edit]");
      if (ed) return openForm(items.find((d) => String(d.id) === ed.dataset.edit));
      const del = e.target.closest("[data-del]");
      if (!del) return;
      const d = items.find((x) => String(x.id) === del.dataset.del);
      if (!d || !(await UI.confirm({ title: `Supprimer « ${d.title} » ?`, message: "Le service sera retiré du catalogue.", confirmText: "Supprimer", danger: true }))) return;
      try {
        await api(`/api/services/delete/${encodeURIComponent(d.id)}`, { body: {} });
        items = items.filter((x) => x !== d);
        toast("Service supprimé.");
        render();
      } catch (err) { notifyError(err); }
    });

    $("#srv-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = $("#f-submit");
      busy(btn, true);
      try {
        let url = $("#f-url").value.trim() || "#";
        const id = $("#f-id").value;
        const prev = id ? items.find((d) => String(d.id) === id) : null;
        if (!$("#f-url").value.trim() && prev && hasDoc(prev)) url = prev.url;
        const file = $("#f-file").files[0];
        if (file) {
          const form = new FormData();
          form.append("file", file);
          url = (await api("/api/services/upload", { form })).url;
        }
        const cat = $("#f-cat").value.trim();
        const item = {
          ...(prev || {}),
          id: id ? (isNaN(Number(id)) ? id : Number(id)) : Math.floor(Date.now() / 1000),
          title: $("#f-title").value.trim(), category: cat.charAt(0).toUpperCase() + cat.slice(1),
          description: $("#f-desc").value.trim(), note_setup: $("#f-setup").value, note_efficiency: $("#f-eff").value,
          date: $("#f-date").value, url, type: "PDF",
        };
        await api("/api/services/save", { body: item });
        items = items.filter((d) => String(d.id) !== String(item.id)).concat([item]);
        UI.closeModal("srvModal");
        toast(id ? "Service modifié." : "Service ajouté.");
        render();
      } catch (err) { notifyError(err); }
      busy(btn, false);
    });
  }

  render();
})();
