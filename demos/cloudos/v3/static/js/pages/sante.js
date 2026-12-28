/* Santé · objectif (perdre du poids, maintenir une bonne forme, gagner en masse) et liens
   entre la partie Nutrition (nutrition.js) et la partie Fitness (sport.js).

   Enregistré dans le journal Nutrition (aucune nouvelle base) :
     _settings.profil = { objectif, rythme, sexe, annee, taille, activite, cible, ajust, appliedAt }
     _settings.goal   = calories par jour (anneau, analyse, rappels : inchangés)
     _settings.macros = { prot, gluc, lip } en grammes
   Le poids vient des pesées Fitness (sport_db.json).

   Calcul : métabolisme de base de Mifflin-St Jeor × niveau d'activité, puis déficit ou
   surplus selon le rythme visé (≈ 7 000 kcal par kg), jamais sous le métabolisme de base.
   Protéines en g/kg selon l'objectif, lipides 25-30 % (au moins 0,8 g/kg), glucides le reste.
   Ajustement : après 2 semaines, la tendance réelle des pesées est comparée au rythme visé.
   Repères généraux : ce n'est pas un avis médical. */
(function () {
  const { $, $$, esc, icon, fmt, toast } = UI;
  const S = window.Sante || {};
  const N = S.nutrition, F = S.fitness, K = window.NutriKit;
  if (!N || !F || !K) return;
  const hint = UI.data("sante-hint") || {};

  const KCAL_PER_KG = 7000;
  const DAY = 864e5;
  const OBJ = {
    perte: { label: "Perte de poids", icon: "trending-down", sign: -1, def: 0.5, protKg: 2.0, lipPct: 0.25,
      rythmes: [[0.25, "Douce"], [0.5, "Conseillée"], [0.75, "Rapide"]] },
    maintien: { label: "Maintien de la forme", icon: "heart", sign: 0, def: 0, protKg: 1.6, lipPct: 0.3, rythmes: [] },
    masse: { label: "Prise de masse", icon: "dumbbell", sign: 1, def: 0.25, protKg: 1.8, lipPct: 0.25,
      rythmes: [[0.25, "Progressive"], [0.5, "Rapide"]] },
  };
  const ACT = [[1.2, "Sédentaire"], [1.375, "Légèrement actif"], [1.55, "Actif"], [1.725, "Très actif"], [1.9, "Extrêmement actif"]];
  const actLabel = (v) => (ACT.find(([x]) => x === +v) || [0, "—"])[1];

  const n0 = (v) => fmt.number(Math.round(+v || 0));
  const n1 = (v) => fmt.number(Math.round((+v || 0) * 10) / 10, (Math.round((+v || 0) * 10) % 10) ? 1 : 0);
  const signed = (v, f = n0) => (v > 0 ? "+" : v < 0 ? "−" : "") + f(Math.abs(v));
  const rate = (v) => `${signed(Math.round(v * 100) / 100, (x) => fmt.number(x, 2))} kg / sem.`;
  const isoOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const parseIso = (s) => new Date(s + "T12:00:00");
  const longDay = (d) => d.toLocaleDateString("fr-FR", { day: "numeric", month: "long" });

  const settings = () => N.settings();
  const profil = () => { const p = settings().profil; return p && OBJ[p.objectif] ? p : null; };

  // ------------------------------------------------------------------ Poids (pesées Fitness)
  function weights() {
    return F.weights().map((w) => ({ d: F.weightDate(w.date), w: +w.weight })).filter((x) => x.w > 0 && !isNaN(x.d));
  }
  function currentWeight() {
    const ws = weights();
    if (ws.length) { const l = ws[ws.length - 1]; return { w: l.w, d: l.d, legacy: false }; }
    const old = N.data().profile; // ancien profil Nutrition (avant la fusion)
    return old && +old.weight > 0 ? { w: +old.weight, d: null, legacy: true } : null;
  }

  // ------------------------------------------------------------------ Calcul
  function macros(kcal, p, refW) {
    const o = OBJ[p.objectif];
    const prot = Math.round(o.protKg * refW);
    const lip = Math.round(Math.max((kcal * o.lipPct) / 9, 0.8 * refW));
    const gluc = Math.max(0, Math.round((kcal - prot * 4 - lip * 9) / 4));
    return { prot, gluc, lip };
  }
  function plan(p, w) {
    if (!p || !OBJ[p.objectif] || !(w > 0) || !(+p.taille > 0) || !(+p.annee > 0) || !p.sexe || !(+p.activite > 0)) return null;
    const o = OBJ[p.objectif];
    const age = Math.max(10, new Date().getFullYear() - p.annee);
    const bmr = 10 * w + 6.25 * p.taille - 5 * age + (p.sexe === "f" ? -161 : 5);
    const tdee = bmr * p.activite;
    const rythme = o.sign ? +p.rythme || o.def : 0;
    const delta = (o.sign * rythme * KCAL_PER_KG) / 7;
    const ajust = Math.round(+p.ajust || 0);
    const floor = Math.round(Math.max(bmr, p.sexe === "f" ? 1200 : 1500));
    let kcal = tdee + delta + ajust, clamped = false;
    if (kcal < floor) { kcal = floor; clamped = true; }
    kcal = Math.round(kcal / 10) * 10;
    const h = p.taille / 100, bmi = w / (h * h);
    const refW = bmi > 30 ? Math.round(27 * h * h) : w; // protéines : poids de référence si IMC > 30
    return { w, age, bmr, tdee, rythme, delta, ajust, floor, clamped, kcal, bmi, refW, ...macros(kcal, p, refW) };
  }
  function warnings(p, pl) {
    const out = [];
    if (pl.clamped) out.push(["warn", `Objectif ramené à ${n0(pl.kcal)} kcal, votre métabolisme de base : pour aller plus vite, bougez davantage plutôt que de manger moins.`]);
    if (p.objectif === "perte" && pl.bmi < 18.5) out.push(["bad", `IMC de ${n1(pl.bmi)} : perdre du poids n'est pas conseillé. Parlez-en à un professionnel de santé.`]);
    else if (p.objectif === "perte" && pl.rythme > pl.w * 0.01) out.push(["warn", "Plus de 1 % de votre poids par semaine : vous risquez de perdre du muscle. Le rythme « Conseillée » est plus durable."]);
    if (p.objectif === "masse" && pl.bmi >= 27) out.push(["info", `IMC de ${n1(pl.bmi)} : une prise de masse progressive limite la prise de gras.`]);
    if (pl.age < 18) out.push(["info", "Formule prévue pour les adultes : à interpréter avec prudence avant 18 ans."]);
    if (pl.refW !== pl.w) out.push(["info", `Protéines calculées sur un poids de référence de ${n0(pl.refW)} kg (IMC au-dessus de 30).`]);
    const c = +p.cible;
    if (c > 0 && p.objectif === "perte" && c >= pl.w) out.push(["info", "Votre poids visé est déjà atteint : pensez à passer en « Maintenir »."]);
    if (c > 0 && p.objectif === "masse" && c <= pl.w) out.push(["info", "Votre poids visé est déjà atteint : pensez à passer en « Maintenir »."]);
    return out;
  }
  function eta(p, pl) {
    const c = +p.cible;
    if (!c || !pl || !pl.rythme || p.objectif === "maintien") return null;
    const diff = p.objectif === "perte" ? pl.w - c : c - pl.w;
    if (diff <= 0) return { done: true };
    const weeks = diff / pl.rythme;
    return { diff, weeks, date: new Date(Date.now() + weeks * 7 * DAY) };
  }
  const targetsOf = (pl) => ({ prot: pl.prot, gluc: pl.gluc, lip: pl.lip });
  function isApplied(pl) {
    const s = settings(), m = s.macros || {};
    return Math.abs((+s.goal || 0) - pl.kcal) < 20 && Math.abs((+m.prot || 0) - pl.prot) <= 2 && Math.abs((+m.lip || 0) - pl.lip) <= 3;
  }

  // ------------------------------------------------------------------ Ajustement selon la tendance du poids
  function slope(pts) {
    const n = pts.length, mx = pts.reduce((a, p) => a + p.x, 0) / n, my = pts.reduce((a, p) => a + p.y, 0) / n;
    const sxx = pts.reduce((a, p) => a + (p.x - mx) ** 2, 0);
    return sxx ? pts.reduce((a, p) => a + (p.x - mx) * (p.y - my), 0) / sxx : 0;
  }
  function adaptive(p, pl) {
    const now = new Date();
    const applied = p.appliedAt ? parseIso(p.appliedAt) : null;
    const since = applied ? Math.floor((now - applied) / DAY) : Infinity;
    if (since < 14) return { state: "wait", left: 14 - since, applied };
    const start = new Date(Math.max(+now - 28 * DAY, applied ? +applied : 0));
    const pts = weights().filter((x) => x.d >= start);
    const span = pts.length > 1 ? (pts[pts.length - 1].d - pts[0].d) / DAY : 0;
    if (pts.length < 3 || span < 14) return { state: "data", count: pts.length };
    const real = slope(pts.map((x) => ({ x: (x.d - pts[0].d) / DAY, y: x.w }))) * 7;
    const expected = OBJ[p.objectif].sign * pl.rythme;
    const diff = real - expected;
    // Journal sur la même période : seulement les jours bien remplis (≥ 50 % de l'objectif)
    const goal = +settings().goal || pl.kcal;
    const from = isoOf(start), to = N.addDays(N.todayIso(), -1);
    const days = N.dayKeys().filter((k) => k >= from && k <= to).map((k) => K.totals(N.items(k)).kcal).filter((v) => v >= goal * 0.5);
    const intake = days.length ? days.reduce((a, b) => a + b, 0) / days.length : null;
    const res = { real, expected, diff, intake, logged: days.length, weeks: span / 7, goal };
    if (Math.abs(diff) < 0.1) return { ...res, state: "ok" };
    // Le poids monte trop (ou baisse trop) et le journal montre qu'on mange au-dessus (ou en dessous) : rien à recalculer.
    if (days.length >= 7 && Math.abs(intake - goal) > 200 && Math.sign(intake - goal) === Math.sign(diff)) return { ...res, state: "adherence" };
    const corr = Math.max(-300, Math.min(300, Math.round((-diff * KCAL_PER_KG) / 7 / 50) * 50));
    if (!corr) return { ...res, state: "ok" };
    if (corr < 0 && pl.kcal + corr < pl.floor) return { ...res, state: "floor" };
    return { ...res, state: "adjust", corr, next: pl.kcal + corr };
  }

  // ------------------------------------------------------------------ Niveau d'activité suggéré (séances + pas)
  function activityHint() {
    const now = Date.now();
    const sessions = F.data().sessions.filter((s) => { const age = now - F.sessionDate(s); return age >= -DAY && age <= 28 * DAY; });
    const perWeek = sessions.length / 4;
    const t = N.todayIso();
    const steps = Object.entries(N.data()._steps || {}).filter(([k, v]) => k <= t && k > N.addDays(t, -14) && +v > 0).map(([, v]) => +v);
    const avgSteps = steps.length >= 5 ? steps.reduce((a, b) => a + b, 0) / steps.length : null;
    if (!sessions.length && avgSteps === null) return null;
    let level = perWeek < 1 ? 1.2 : perWeek < 3 ? 1.375 : perWeek < 5.5 ? 1.55 : 1.725;
    if (level === 1.2 && avgSteps >= 10000) level = 1.375;
    return { level, perWeek, avgSteps };
  }

  // ------------------------------------------------------------------ Formulaire
  let form = {};
  const SNAP = (v, list) => list.reduce((best, x) => (Math.abs(x - v) < Math.abs(best - v) ? x : best), list[0]);
  function draft() {
    const p = settings().profil;
    if (p && OBJ[p.objectif]) return { ...p };
    // Pré-remplissage : ancien profil Nutrition, date de naissance du compte
    const old = N.data().profile || {};
    const mod = +old.goalMod || 0;
    const born = /^\d{4}/.test(hint.naissance || "") ? +String(hint.naissance).slice(0, 4) : null;
    const objectif = old.goalMod === undefined ? null : mod > 0 ? "masse" : mod < 0 ? "perte" : "maintien";
    return {
      objectif,
      rythme: objectif && OBJ[objectif].sign ? SNAP(Math.abs(mod) / 1000, OBJ[objectif].rythmes.map(([r]) => r)) : null,
      sexe: old.gender === "F" ? "f" : old.gender === "H" ? "h" : null,
      annee: born || (+old.age > 0 ? new Date().getFullYear() - +old.age : null),
      taille: +old.height || null,
      activite: +old.activity > 0 ? SNAP(+old.activity, ACT.map(([v]) => v)) : 1.375,
      cible: null,
    };
  }
  function fillForm() {
    form = draft();
    $("#obj-annee").value = form.annee || "";
    $("#obj-taille").value = form.taille || "";
    $("#obj-cible").value = form.cible || "";
    $("#obj-activite").value = String(SNAP(+form.activite || 1.375, ACT.map(([v]) => v)));
    renderFormState();
  }
  function readInputs() {
    const num = (id) => { const v = String($(id).value).replace(",", ".").trim(); return v === "" || isNaN(+v) ? null : +v; };
    form.annee = num("#obj-annee");
    form.taille = num("#obj-taille");
    form.cible = num("#obj-cible");
    form.activite = +$("#obj-activite").value;
  }
  function renderFormState() {
    $$("#obj-choices [data-obj]").forEach((b) => { const on = b.dataset.obj === form.objectif; b.classList.toggle("active", on); b.setAttribute("aria-checked", on); });
    const o = OBJ[form.objectif];
    $("#obj-rythme-field").hidden = !(o && o.sign);
    if (o && o.sign) {
      if (!o.rythmes.some(([r]) => r === +form.rythme)) form.rythme = o.def;
      $("#obj-rythme").innerHTML = o.rythmes.map(([r, label]) => `<button type="button" data-r="${r}" class="${r === +form.rythme ? "active" : ""}">${esc(label)} · ${fmt.number(r, 2)} kg</button>`).join("");
      const kcal = Math.round((form.rythme * KCAL_PER_KG) / 7);
      $("#obj-rythme-hint").textContent = `${o.sign < 0 ? "Environ −" : "Environ +"}${n0(kcal)} kcal par jour par rapport à vos dépenses, soit ${fmt.number(form.rythme, 2)} kg par semaine.`;
    }
    $("#obj-cible-field").hidden = !(o && o.sign);
    $$("#obj-sexe [data-v]").forEach((b) => b.classList.toggle("active", b.dataset.v === form.sexe));
    renderActivityHint();
    renderWeightBox();
    renderResult();
  }
  function renderActivityHint() {
    const el = $("#obj-activite-hint"), a = activityHint();
    el.hidden = !a;
    if (!a) return;
    const parts = [`${fmt.number(a.perWeek, a.perWeek % 1 ? 1 : 0)} séance${a.perWeek > 1 ? "s" : ""} par semaine`];
    if (a.avgSteps !== null) parts.push(`${n0(a.avgSteps)} pas par jour`);
    const same = +$("#obj-activite").value === a.level;
    el.innerHTML = `${icon("activity", "icon-sm")}<span>D'après vos 4 dernières semaines (${parts.join(" · ")}) : <strong>${esc(actLabel(a.level))}</strong>.</span>
      ${same ? "" : `<button type="button" class="btn btn-sm btn-ghost" data-use-level="${a.level}">Utiliser</button>`}`;
  }
  function renderWeightBox() {
    const cw = currentWeight();
    $("#obj-weight").innerHTML = cw
      ? `<span class="ow-icon">${icon("weight")}</span><div class="grow"><div class="fw-600">${n1(cw.w)} kg</div>
          <div class="text-sm text-subtle">${cw.legacy ? "Poids de votre ancien profil Nutrition : notez-le pour le tenir à jour." : `Votre dernière pesée, le ${esc(longDay(cw.d))}.`}</div></div>
          <button type="button" class="btn btn-sm" data-open="weight">${icon("plus", "icon-sm")}Noter</button>`
      : `<span class="ow-icon">${icon("weight")}</span><div class="grow"><div class="fw-600">Poids inconnu</div><div class="text-sm text-subtle">Il sert à calculer vos besoins.</div></div>
          <button type="button" class="btn btn-sm btn-primary" data-open="weight">${icon("plus", "icon-sm")}Noter mon poids</button>`;
  }
  function sameProfile(a, b) {
    if (!a || !b || a.objectif !== b.objectif || !OBJ[a.objectif]) return false;
    const keys = ["sexe", "annee", "taille", "activite"].concat(OBJ[a.objectif].sign ? ["rythme", "cible"] : []);
    return keys.every((k) => (a[k] ?? null) === (b[k] ?? null));
  }

  // ------------------------------------------------------------------ Rendu : repères
  function renderResult() {
    const cw = currentWeight();
    const saved = profil();
    const same = sameProfile(form, saved);
    // Aperçu du formulaire, avec l'ajustement déjà appliqué s'il s'agit du même objectif
    const p = { ...form, ajust: saved && saved.objectif === form.objectif && +saved.rythme === +form.rythme ? saved.ajust : 0 };
    const pl = plan(p, cw && cw.w);
    const badge = $("#obj-applied"), body = $("#obj-result");
    if (!pl) {
      const miss = [!OBJ[form.objectif] && "votre objectif", !form.sexe && "votre sexe", !(form.annee > 0) && "votre année de naissance",
        !(form.taille > 0) && "votre taille", !cw && "votre poids"].filter(Boolean);
      badge.innerHTML = "";
      $("#obj-result-sub").textContent = "Calculés à partir de votre profil";
      body.innerHTML = UI.emptyState({ iconName: "target", title: "Encore quelques informations", text: `Indiquez ${miss.join(", ").replace(/, ([^,]*)$/, " et $1")} pour voir vos calories et vos macros.` });
      return;
    }
    const o = OBJ[p.objectif];
    $("#obj-result-sub").textContent = `${o.label}${o.sign ? ` · ${fmt.number(pl.rythme, 2)} kg par semaine` : ""} · ${actLabel(p.activite).toLowerCase()}`;
    let action = "";
    if (!saved) badge.innerHTML = `<span class="badge">Aperçu</span>`;
    else if (!same) badge.innerHTML = `<span class="badge badge-info">Aperçu, non enregistré</span>`;
    else if (!isApplied(pl)) {
      badge.innerHTML = `<span class="badge badge-warning">À mettre à jour</span>`;
      action = `<div class="alert alert-warning mt-4">${icon("refresh")}<div class="grow">Vos besoins ont changé (poids, âge) : votre journal utilise encore ${n0(settings().goal)} kcal.</div><button type="button" class="btn btn-sm btn-primary" data-apply-plan>Mettre à jour</button></div>`;
    } else badge.innerHTML = `<span class="badge badge-success">${icon("check", "icon-xs")}Appliqué au journal</span>`;

    const pct = (g, k) => Math.round((g * k * 100) / Math.max(1, pl.kcal));
    body.innerHTML = `
      <div class="obj-kcal"><strong>${n0(pl.kcal)}</strong><span>kcal par jour</span></div>
      <div class="obj-macros">
        <div class="om"><span><i class="dot prot"></i>Protéines</span><strong>${n0(pl.prot)} g</strong><small>${fmt.number(pl.prot / pl.w, 1)} g/kg · ${pct(pl.prot, 4)} %</small></div>
        <div class="om"><span><i class="dot gluc"></i>Glucides</span><strong>${n0(pl.gluc)} g</strong><small>${pct(pl.gluc, 4)} %</small></div>
        <div class="om"><span><i class="dot lip"></i>Lipides</span><strong>${n0(pl.lip)} g</strong><small>${pct(pl.lip, 9)} %</small></div>
      </div>
      <dl class="kv obj-calc mt-4">
        <dt>Métabolisme de base</dt><dd>${n0(pl.bmr)} kcal</dd>
        <dt>Dépenses (${esc(actLabel(p.activite).toLowerCase())}, × ${fmt.number(p.activite, 3).replace(/0+$/, "").replace(/,$/, "")})</dt><dd>${n0(pl.tdee)} kcal</dd>
        ${o.sign ? `<dt>${esc(o.label)}</dt><dd>${signed(pl.delta)} kcal</dd>` : ""}
        ${pl.ajust ? `<dt>Ajustement selon vos pesées</dt><dd>${signed(pl.ajust)} kcal</dd>` : ""}
      </dl>
      ${action}
      ${(() => { const w = warnings(p, pl); return w.length ? `<ul class="insights mt-4">${w.map(([t, x]) => `<li class="ins ins-${t}">${icon(t === "bad" ? "alert-circle" : t === "warn" ? "alert-triangle" : "info", "icon-sm")}<span>${esc(x)}</span></li>`).join("")}</ul>` : ""; })()}
      <p class="hint mt-4">Formule de Mifflin-St Jeor et repères généraux (ANSES, ISSN) : ce n'est pas un avis médical.</p>`;
    $("#obj-save").innerHTML = `${icon("check", "icon-sm")}${saved && same ? "Recalculer et appliquer" : "Enregistrer et appliquer"}`;
  }

  function renderAdapt() {
    const el = $("#obj-adapt"), p = profil(), cw = currentWeight();
    const pl = p && plan(p, cw && cw.w);
    if (!p || !pl) {
      el.innerHTML = `<p class="text-sm text-muted">Une fois votre objectif enregistré, pesez-vous 2 à 3 fois par semaine : après deux semaines, CloudOS compare votre poids réel au rythme visé et vous propose d'ajuster vos calories si besoin.</p>`;
      return;
    }
    const a = adaptive(p, pl);
    const box = (tone, ic, html, extra = "") => `<div class="ins ins-${tone}">${icon(ic, "icon-sm")}<div class="grow">${html}${extra}</div></div>`;
    const real = a.real !== undefined ? `<strong>${rate(a.real)}</strong> sur ${fmt.number(a.weeks, 1)} semaine${a.weeks >= 2 ? "s" : ""}` : "";
    const exp = a.expected !== undefined ? (a.expected ? `pour ${rate(a.expected)} visé` : "pour un poids stable visé") : "";
    let html;
    if (a.state === "wait") html = box("info", "clock", `Objectif appliqué ${a.applied ? `le ${esc(longDay(a.applied))}` : "récemment"}. Premier bilan possible dans <strong>${a.left} jour${a.left > 1 ? "s" : ""}</strong> : pesez-vous 2 à 3 fois par semaine, le matin à jeun.`);
    else if (a.state === "data") html = box("info", "weight", `Pas encore assez de pesées : ${a.count} depuis le début du suivi, il en faut au moins 3 réparties sur 2 semaines.`, `<div class="mt-2"><button type="button" class="btn btn-sm" data-open="weight">${icon("plus", "icon-sm")}Noter mon poids</button></div>`);
    else if (a.state === "ok") html = box("good", "check-circle", `Vous êtes dans le rythme : ${real} ${exp}. Gardez le cap !`);
    else if (a.state === "adherence") html = box("info", "utensils", `Rythme réel : ${real} ${exp}. Mais vous avez mangé en moyenne <strong>${n0(a.intake)} kcal</strong> par jour (${signed(Math.round(a.intake - a.goal))} kcal par rapport à l'objectif, ${a.logged} jours notés) : essayez d'abord de vous y tenir.`);
    else if (a.state === "floor") html = box("warn", "alert-triangle", `Rythme réel : ${real} ${exp}. Votre objectif est déjà proche du minimum conseillé : augmentez plutôt l'activité (pas, séances).`);
    else html = box("warn", "sliders", `Rythme réel : ${real} ${exp}. Suggestion : <strong>${signed(a.corr)} kcal par jour</strong>, soit ${n0(a.next)} kcal.`,
      `<div class="mt-2"><button type="button" class="btn btn-sm btn-primary" data-adapt="${a.corr}">Appliquer ${signed(a.corr)} kcal</button></div>`);
    if (pl.ajust && a.state !== "adjust") html += `<p class="hint mt-2">Ajustement en cours : ${signed(pl.ajust)} kcal. <a href="#" class="link" data-adapt-reset>Revenir au calcul de base</a></p>`;
    el.innerHTML = html;
  }

  function renderEta() {
    const el = $("#obj-eta"), p = profil(), cw = currentWeight();
    const pl = p && plan(p, cw && cw.w), e = pl && eta(p, pl);
    if (!e) { el.innerHTML = ""; return; }
    el.innerHTML = e.done
      ? `<span class="badge badge-success">${icon("check", "icon-xs")}Poids visé atteint</span>`
      : `<div class="text-sm text-subtle">Poids visé ${n1(p.cible)} kg</div><div class="fw-600">encore ${n1(e.diff)} kg · ≈ ${Math.ceil(e.weeks)} semaine${Math.ceil(e.weeks) > 1 ? "s" : ""}</div>
         <div class="text-sm text-subtle">vers ${esc(e.date.toLocaleDateString("fr-FR", { month: "long", year: "numeric" }))}</div>`;
  }

  // ------------------------------------------------------------------ Rendu : bandeau « Aujourd'hui »
  function renderBanner() {
    const el = $("#obj-banner"), p = profil(), s = settings();
    if (!p) {
      el.innerHTML = `<div class="obj-cta"><span class="oc-icon">${icon("target")}</span><div class="grow"><strong>Quel est votre objectif ?</strong>
        <span>Perdre du poids, maintenir votre forme ou gagner en masse : calories et protéines seront calculées pour vous.</span></div>
        <button type="button" class="btn btn-sm btn-primary" data-sante-tab="objectif">Choisir</button></div>`;
      return;
    }
    const o = OBJ[p.objectif], m = s.macros || {}, cw = currentWeight();
    const pl = plan(p, cw && cw.w), a = pl ? adaptive(p, pl) : null;
    const flag = a && a.state === "adjust" ? `<span class="badge badge-warning">Ajustement conseillé</span>`
      : pl && !isApplied(pl) ? `<span class="badge badge-warning">À mettre à jour</span>` : "";
    el.innerHTML = `<button type="button" class="obj-pill obj-${p.objectif}" data-sante-tab="objectif">
      <span class="oc-icon">${icon(o.icon, "icon-sm")}</span><strong>${esc(o.label)}</strong>
      ${o.sign ? `<span class="op-meta">${o.sign < 0 ? "−" : "+"}${fmt.number(+p.rythme || o.def, 2)} kg / sem.</span>` : ""}
      <span class="op-meta">${n0(s.goal)} kcal</span>
      ${m.prot ? `<span class="op-meta op-macros">P ${n0(m.prot)} · G ${n0(m.gluc)} · L ${n0(m.lip)} g</span>` : ""}
      ${flag}<span class="grow"></span>${icon("chevron-right", "icon-sm")}</button>`;
  }

  // ------------------------------------------------------------------ Rendu : pas (Activité) et bilan (Progression)
  function avgOf(arr) { return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null; }
  function renderStepsKpi() {
    const t = N.todayIso(), s = settings(), steps = N.data()._steps || {};
    const vals = Array.from({ length: 7 }, (_, i) => +steps[N.addDays(t, -i)] || 0).filter((v) => v > 0);
    const a = avgOf(vals);
    $("#k-steps").textContent = a === null ? "—" : n0(a);
    $("#k-steps-meta").textContent = a === null ? "Notez vos pas dans « Aujourd'hui »" : `moyenne 7 jours (${vals.length} notés) · objectif ${n0(s.stepGoal)}`;
  }
  function renderBilan() {
    const t = N.todayIso(), s = settings();
    const days = Array.from({ length: 7 }, (_, i) => N.addDays(t, -1 - i)).map((d) => N.items(d)).filter((l) => l.length).map((l) => K.totals(l));
    const kcal = avgOf(days.map((x) => x.kcal)), prot = avgOf(days.map((x) => x.prot));
    $("#bl-kcal").innerHTML = kcal === null ? "—" : `${n0(kcal)}<small> kcal</small>`;
    $("#bl-kcal-meta").textContent = kcal === null ? "Aucun jour noté cette semaine" : `${signed(Math.round(kcal - s.goal))} vs objectif · ${days.length} jour${days.length > 1 ? "s" : ""} noté${days.length > 1 ? "s" : ""}`;
    const pt = s.macros && s.macros.prot;
    $("#bl-prot").innerHTML = prot === null ? "—" : `${n0(prot)}<small> g</small>`;
    $("#bl-prot-meta").textContent = prot === null ? "moyenne par jour noté" : pt ? `visé ${n0(pt)} g · ${Math.round((prot / pt) * 100)} %` : "moyenne par jour noté";
    const now = new Date(); now.setHours(23, 59, 59, 0);
    const week = F.data().sessions.filter((x) => { const age = now - F.sessionDate(x); return age >= 0 && age < 7 * DAY; });
    $("#bl-sessions").textContent = week.length;
    const mins = week.reduce((a, x) => a + (+x.duration || 0), 0);
    $("#bl-sessions-meta").textContent = week.length ? `${n0(mins)} min au total` : "Aucune séance ces 7 jours";
    const ws = weights(), last = ws[ws.length - 1];
    const ref = last && ws.find((x) => last.d - x.d <= 30 * DAY); // première pesée des 30 derniers jours
    if (!last || !ref || ref === last) {
      $("#bl-weight").textContent = last ? `${n1(last.w)} kg` : "—";
      $("#bl-weight-meta").textContent = last ? "Pas encore d'évolution sur 30 jours" : "Aucune pesée";
    } else {
      const d = last.w - ref.w;
      $("#bl-weight").innerHTML = `${signed(Math.round(d * 10) / 10, (x) => fmt.number(x, 1))}<small> kg</small>`;
      $("#bl-weight-meta").textContent = `de ${n1(ref.w)} à ${n1(last.w)} kg depuis le ${longDay(ref.d)}`;
    }
  }

  function renderAll() {
    renderBanner(); renderAdapt(); renderEta(); renderStepsKpi(); renderBilan();
    renderWeightBox(); renderActivityHint(); renderResult();
  }

  // ------------------------------------------------------------------ Enregistrement
  async function apply(nextProfil, message) {
    const cw = currentWeight(), pl = plan(nextProfil, cw && cw.w);
    if (!pl) return false;
    const ok = await N.commit(() => {
      const s = settings();
      s.profil = nextProfil;
      s.goal = pl.kcal;
      s.macros = targetsOf(pl);
    }, message);
    if (ok) { F.renderAll(); fillForm(); }
    return ok;
  }

  $("#obj-choices").addEventListener("click", (e) => {
    const b = e.target.closest("[data-obj]");
    if (!b) return;
    readInputs();
    form.objectif = b.dataset.obj;
    renderFormState();
  });
  $("#obj-rythme").addEventListener("click", (e) => { const b = e.target.closest("[data-r]"); if (b) { readInputs(); form.rythme = +b.dataset.r; renderFormState(); } });
  $("#obj-sexe").addEventListener("click", (e) => { const b = e.target.closest("[data-v]"); if (b) { readInputs(); form.sexe = b.dataset.v; renderFormState(); } });
  $("#obj-form").addEventListener("input", () => { readInputs(); renderResult(); renderActivityHint(); });
  $("#obj-form").addEventListener("change", () => { readInputs(); renderResult(); renderActivityHint(); });
  $("#obj-activite-hint").addEventListener("click", (e) => {
    const b = e.target.closest("[data-use-level]");
    if (!b) return;
    $("#obj-activite").value = b.dataset.useLevel;
    readInputs(); renderResult(); renderActivityHint();
  });

  $("#obj-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    readInputs();
    const year = new Date().getFullYear();
    const fail = (msg, el) => { toast(msg, "warning"); if (el) el.focus(); return false; };
    if (!OBJ[form.objectif]) return fail("Choisissez d'abord votre objectif.");
    if (!form.sexe) return fail("Indiquez votre sexe : la formule de calcul en dépend.");
    if (!(form.annee >= 1920 && form.annee <= year - 10)) return fail("Année de naissance invalide.", $("#obj-annee"));
    if (!(form.taille >= 120 && form.taille <= 230)) return fail("Taille invalide (en centimètres).", $("#obj-taille"));
    if (form.cible !== null && !(form.cible >= 30 && form.cible <= 300)) return fail("Poids visé invalide.", $("#obj-cible"));
    const cw = currentWeight();
    if (!cw) { toast("Notez d'abord votre poids : il sert au calcul.", "warning"); F.openWeight(); return; }
    const saved = profil();
    const o = OBJ[form.objectif];
    // Même stratégie (objectif et rythme) : on garde l'ajustement et sa date ; sinon on repart du calcul de base.
    const sameStrategy = saved && saved.objectif === form.objectif && (!o.sign || +saved.rythme === +form.rythme);
    const next = {
      objectif: form.objectif, rythme: o.sign ? +form.rythme : 0, sexe: form.sexe, annee: Math.round(form.annee), taille: Math.round(form.taille),
      activite: +form.activite, cible: o.sign && form.cible ? Math.round(form.cible * 10) / 10 : null,
      ajust: sameStrategy ? Math.round(+saved.ajust || 0) : 0,
      appliedAt: sameStrategy && saved.appliedAt ? saved.appliedAt : N.todayIso(),
    };
    const pl = plan(next, cw.w);
    await apply(next, `Objectif enregistré : ${n0(pl.kcal)} kcal et ${n0(pl.prot)} g de protéines par jour.`);
  });

  // Boutons dans les cartes (re-rendues) : un seul écouteur sur le contenu de la page, remplacé à chaque rafraîchissement doux.
  $("#main").addEventListener("click", async (e) => {
    const tab = e.target.closest("[data-sante-tab]");
    if (tab) { showTab(tab.dataset.santeTab); window.scrollTo({ top: 0, behavior: "smooth" }); return; }
    if (e.target.closest("[data-apply-plan]")) {
      const p = profil();
      if (p) await apply({ ...p }, "Repères mis à jour.");
      return;
    }
    const ad = e.target.closest("[data-adapt]");
    if (ad) {
      const p = profil();
      if (p) await apply({ ...p, ajust: Math.round((+p.ajust || 0) + +ad.dataset.adapt), appliedAt: N.todayIso() }, `Objectif ajusté de ${signed(+ad.dataset.adapt)} kcal par jour.`);
      return;
    }
    if (e.target.closest("[data-adapt-reset]")) {
      e.preventDefault();
      const p = profil();
      if (p) await apply({ ...p, ajust: 0, appliedAt: N.todayIso() }, "Ajustement retiré : retour au calcul de base.");
    }
  });

  // ------------------------------------------------------------------ Liens avec les autres parties
  // Calories saisies à la main (modale « Repères du jour ») : gardées comme ajustement, macros recalculées.
  S.manualGoal = (s, before) => {
    const p = s.profil;
    if (!p || !OBJ[p.objectif] || !(s.goal > 0) || s.goal === before) return;
    p.ajust = Math.round((+p.ajust || 0) + (s.goal - before));
    p.appliedAt = N.todayIso();
    const cw = currentWeight(), pl = plan(p, cw && cw.w);
    if (pl) s.macros = macros(s.goal, p, pl.refW);
  };
  S.targetWeight = () => { const p = profil(); return p && OBJ[p.objectif].sign && +p.cible > 0 ? +p.cible : null; };

  // Nouvelle pesée : les repères suivent automatiquement (action de l'utilisateur sur cette page).
  let seenWeight = (currentWeight() || {}).w ?? null;
  S.onFitness = () => {
    const cw = currentWeight(), w = cw ? cw.w : null;
    if (w !== seenWeight) {
      seenWeight = w;
      const p = profil(), pl = p && plan(p, w);
      if (pl && !isApplied(pl) && sameProfile(form, p)) {
        N.commit(() => { const s = settings(); s.goal = pl.kcal; s.macros = targetsOf(pl); }, `Repères recalculés avec votre poids : ${n0(pl.kcal)} kcal par jour.`);
      }
    }
    renderAll();
    if (N.renderHydration) N.renderHydration(); // objectif d'eau et rétention suivent le poids et les séances
  };
  S.onNutrition = () => { renderBanner(); renderAdapt(); renderStepsKpi(); renderBilan(); renderResult(); };

  // ------------------------------------------------------------------ Onglets (#objectif, #activite, #progression)
  const TABS = ["jour", "objectif", "activite", "progression", "partage"]; // « partage » : sante-partage.js
  function showTab(name) {
    const b = $(`#sante-tabs [data-tab="${name}"]`);
    if (b && !b.classList.contains("active")) b.click();
  }
  $("#sante-tabs").addEventListener("tab:change", (e) => {
    const tab = e.detail;
    const strip = $("#sante-tabs"), btn = $(`#sante-tabs [data-tab="${tab}"]`);
    if (btn && strip.scrollWidth > strip.clientWidth) { // barre d'onglets qui défile (téléphone) : on montre l'onglet choisi
      const s = strip.getBoundingClientRect(), r = btn.getBoundingClientRect();
      strip.scrollTo({ left: strip.scrollLeft + r.left - s.left - (s.width - r.width) / 2, behavior: "smooth" });
    }
    if (TABS.includes(tab) && !location.hash.startsWith("#ajout")) history.replaceState(null, "", tab === "jour" ? location.pathname : "#" + tab);
    // Graphiques dessinés dans un onglet caché : on les redimensionne une fois visibles.
    const panel = $(`[data-panel="${tab}"]`);
    requestAnimationFrame(() => Object.values((window.Chart && window.Chart.instances) || {}).forEach((c) => { if (panel && c.canvas && panel.contains(c.canvas)) c.resize(); }));
  });
  function fromHash() { const h = location.hash.slice(1); if (TABS.includes(h)) showTab(h); }
  if (window.__santeListeners) window.removeEventListener("hashchange", window.__santeListeners.hash);
  window.__santeListeners = { hash: fromHash };
  window.addEventListener("hashchange", fromHash);

  fillForm();
  F.renderAll(); // trace le poids visé sur la courbe, puis renderAll() via onFitness
  // Les onglets génériques (cloudos.js) sont branchés au DOMContentLoaded, après les scripts de page.
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", fromHash, { once: true });
  else fromHash();
})();
