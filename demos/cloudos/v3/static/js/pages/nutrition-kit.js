/* Nutrition · catalogue, qualité des aliments et analyse de la journée.
   Fonctions pures, sans accès au DOM : exposées dans window.NutriKit.

   Repères utilisés (généraux, pas un avis médical) :
   - Nutri-Score : valeur d'Open Food Facts si connue, sinon estimation (algorithme 2023, aliments généraux) ;
   - NOVA 4 = produit ultra-transformé ;
   - seuils « élevé » pour 100 g : sucres 22,5 g, graisses saturées 5 g, sel 1,5 g, lipides 17,5 g ;
   - journée : sel < 5 g (OMS), sucres < 50 g (idéal 25 g), fibres ≥ 25 g, protéines 10-20 % des calories,
     graisses saturées < 12 % des calories, 5 portions de fruits et légumes de 80 g ;
   - sommeil : 7 à 9 h par nuit pour un adulte, cycles d'environ 90 min. */
(function () {
  const NUTRIENTS = ["kcal", "prot", "gluc", "sucres", "lip", "satures", "fibres", "sel"];
  const MEALS = [
    { id: "matin", label: "Petit-déjeuner", short: "Matin", icon: "sunrise" },
    { id: "midi", label: "Déjeuner", short: "Midi", icon: "sun" },
    { id: "soir", label: "Dîner", short: "Soir", icon: "moon" },
    { id: "grignotage", label: "Grignotage", short: "En-cas", icon: "cookie" },
  ];

  // nom, kcal, prot, gluc, sucres, lip, satures, fibres, sel, options
  // Valeurs pour 100 g / 100 ml (ou pour 1 unité si unit: "u"). Ordres de grandeur issus des tables usuelles (Ciqual, OFF).
  const RAW = [
    ["Blanc de poulet", 110, 23, 0, 0, 1.5, 0.4, 0, 0.15, { ns: "a", nova: 1, portions: [["1 filet", 130]] }],
    ["Steak haché 5 %", 130, 21, 0, 0, 5, 2.2, 0, 0.2, { ns: "a", nova: 1, portions: [["1 steak", 100]] }],
    ["Saumon", 208, 20, 0, 0, 13, 3.1, 0, 0.15, { ns: "b", nova: 1, portions: [["1 pavé", 125]] }],
    ["Thon au naturel", 116, 26, 0, 0, 1, 0.3, 0, 0.9, { ns: "a", nova: 3, portions: [["1 boîte égouttée", 105]] }],
    ["Cordon bleu", 230, 14, 18, 1.5, 11, 3.5, 0.8, 1.6, { ns: "d", nova: 4, portions: [["1 pièce", 100]] }],
    ["Jambon blanc", 115, 21, 1, 0.8, 3, 1.1, 0, 1.8, { ns: "d", nova: 4, portions: [["1 tranche", 40]] }],
    ["Œuf", 75, 6, 0.6, 0.2, 5, 1.6, 0, 0.18, { unit: "u", w: 55, ns: "a", nova: 1 }],
    ["Tofu", 144, 15, 3, 0.6, 9, 1.3, 1.2, 0.02, { ns: "a", nova: 3, portions: [["1 portion", 100]] }],
    ["Riz blanc (cuit)", 130, 2.7, 28, 0.1, 0.3, 0.1, 0.4, 0, { ns: "a", nova: 1, portions: [["1 assiette", 180]] }],
    ["Riz complet (cuit)", 112, 2.6, 23, 0.4, 0.9, 0.2, 1.8, 0, { ns: "a", nova: 1, portions: [["1 assiette", 180]] }],
    ["Pâtes (cuites)", 157, 5.8, 30, 0.6, 0.9, 0.2, 1.8, 0, { ns: "a", nova: 1, portions: [["1 assiette", 200]] }],
    ["Pomme de terre (cuite)", 86, 1.9, 20, 0.9, 0.1, 0, 1.8, 0.01, { ns: "a", nova: 1, portions: [["2 moyennes", 200]] }],
    ["Pain complet", 247, 9, 41, 3.5, 3.4, 0.7, 7, 1.1, { ns: "b", nova: 3, portions: [["1 tranche", 40]] }],
    ["Baguette", 270, 9, 56, 2.5, 1.3, 0.3, 2.7, 1.3, { ns: "c", nova: 3, portions: [["1/4 de baguette", 60]] }],
    ["Flocons d'avoine", 372, 13, 59, 1, 7, 1.2, 10, 0.01, { ns: "a", nova: 1, portions: [["1 bol", 50]] }],
    ["Lentilles (cuites)", 116, 9, 20, 0.5, 0.4, 0.1, 7.9, 0.01, { ns: "a", nova: 1, fv: true, portions: [["1 assiette", 200]] }],
    ["Brocoli", 34, 2.8, 4, 1.7, 0.4, 0.1, 2.6, 0.03, { ns: "a", nova: 1, fv: true, portions: [["1 portion", 150]] }],
    ["Haricots verts", 31, 1.8, 4.3, 1.5, 0.2, 0, 3.4, 0, { ns: "a", nova: 1, fv: true, portions: [["1 portion", 150]] }],
    ["Carotte", 41, 0.9, 7.6, 4.7, 0.2, 0, 2.8, 0.07, { ns: "a", nova: 1, fv: true, portions: [["1 carotte", 80]] }],
    ["Tomate", 18, 0.9, 2.6, 2.6, 0.2, 0, 1.2, 0.01, { ns: "a", nova: 1, fv: true, portions: [["1 tomate", 120]] }],
    ["Salade verte", 15, 1.4, 1.5, 0.8, 0.2, 0, 1.3, 0.03, { ns: "a", nova: 1, fv: true, portions: [["1 bol", 60]] }],
    ["Avocat", 160, 2, 1.9, 0.7, 15, 2.1, 6.7, 0, { ns: "a", nova: 1, fv: true, portions: [["1/2 avocat", 80]] }],
    ["Pomme", 52, 0.3, 14, 10, 0.2, 0, 2.4, 0, { ns: "a", nova: 1, fv: true, portions: [["1 pomme", 150]] }],
    ["Banane", 89, 1.1, 23, 12, 0.3, 0.1, 2.6, 0, { ns: "a", nova: 1, fv: true, portions: [["1 banane", 120]] }],
    ["Orange", 47, 0.9, 9, 9, 0.1, 0, 2.4, 0, { ns: "a", nova: 1, fv: true, portions: [["1 orange", 150]] }],
    ["Fromage blanc 0 %", 48, 8, 4, 4, 0, 0.1, 0, 0.1, { ns: "a", nova: 1, portions: [["1 pot", 100]] }],
    ["Yaourt nature", 61, 3.5, 4.7, 4.7, 3.3, 2.1, 0, 0.13, { ns: "a", nova: 1, portions: [["1 pot", 125]] }],
    ["Lait demi-écrémé", 46, 3.3, 4.8, 4.8, 1.6, 1, 0, 0.1, { unit: "ml", ns: "b", nova: 1, portions: [["1 bol", 250], ["1 verre", 200]] }],
    ["Emmental", 380, 28, 0, 0, 29, 18, 0, 0.7, { ns: "d", nova: 3, portions: [["1 portion", 30]] }],
    ["Amandes", 579, 21, 9, 4.4, 50, 3.8, 12.5, 0, { ns: "a", nova: 1, portions: [["1 poignée", 25]] }],
    ["Huile d'olive", 884, 0, 0, 0, 100, 14, 0, 0, { ns: "b", nova: 2, portions: [["1 c. à soupe", 10]] }],
    ["Beurre", 717, 0.9, 0.1, 0.1, 81, 51, 0, 0.02, { ns: "e", nova: 2, portions: [["1 noisette", 10]] }],
    ["Chocolat noir 70 %", 598, 7.8, 33, 28, 43, 26, 11, 0.02, { ns: "e", nova: 3, portions: [["2 carrés", 20]] }],
    ["Croissant", 406, 8, 46, 11, 21, 13, 2, 1, { ns: "d", nova: 3, portions: [["1 croissant", 60]] }],
    ["Céréales chocolatées", 380, 8, 78, 25, 3.5, 1, 6, 0.6, { ns: "c", nova: 4, portions: [["1 bol", 40]] }],
    ["Biscuits secs sucrés", 440, 7.5, 74, 23, 12, 7.5, 2.5, 0.9, { ns: "d", nova: 4, portions: [["3 biscuits", 25]] }],
    ["Chips", 536, 6.6, 53, 0.5, 34, 3.1, 4.8, 1.3, { ns: "d", nova: 3, portions: [["1 petit paquet", 30]] }],
    ["Pizza (surgelée)", 240, 10, 30, 3, 8, 3.5, 2, 1.2, { ns: "c", nova: 4, portions: [["1/2 pizza", 200]] }],
    ["Barre protéinée", 360, 30, 35, 4, 10, 5, 8, 0.5, { ns: "c", nova: 4, portions: [["1 barre", 45]] }],
    ["Soda", 42, 0, 10.6, 10.6, 0, 0, 0, 0.01, { unit: "ml", ns: "e", nova: 4, portions: [["1 canette", 330], ["1 verre", 200]] }],
    ["Soda light / zéro", 0.4, 0, 0, 0, 0, 0, 0, 0.02, { unit: "ml", ns: "c", nova: 4, sweet: true, portions: [["1 canette", 330], ["1 verre", 200]] }],
    ["Jus d'orange (100 % pur jus)", 45, 0.7, 10, 9, 0.2, 0, 0.3, 0, { unit: "ml", ns: "c", nova: 1, portions: [["1 verre", 200]] }],
  ];
  const CATALOG = RAW.map(([name, kcal, prot, gluc, sucres, lip, satures, fibres, sel, o]) => ({
    key: "cat:" + name, name, unit: o.unit || "g", w: o.w || null, src: "cat",
    per: { kcal, prot, gluc, sucres, lip, satures, fibres, sel },
    ns: o.ns || null, nova: o.nova || null, fv: !!o.fv, sweet: !!o.sweet,
    portions: (o.portions || []).map(([label, qty]) => ({ label, qty })),
  }));

  // ------------------------------------------------------------------ Catalogue complet
  // bdd/app/nutrition_catalog_db.json (plus de 1 000 aliments, /api/nutrition/catalogue) remplace la liste
  // ci-dessus une fois chargé ; celle-ci reste la solution de repli si le fichier est absent.
  const norm = (s) => String(s || "").toLowerCase().replace(/œ/g, "oe").replace(/æ/g, "ae")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const words = (s) => " " + s.replace(/[^a-z0-9%]+/g, " ").trim();
  let INDEX = [];
  function indexCatalog(labels = {}) {
    INDEX = CATALOG.map((f) => {
      const n = norm(f.name);
      return { f, n, w: words(n), a: (f.alias || []).map(norm), s: norm([f.name, ...(f.alias || []), f.pays, labels[f.cat]].join(" ")) };
    });
  }
  indexCatalog();

  /** Remplace le catalogue par le contenu du fichier JSON ; false si le document est vide ou invalide. */
  function setCatalog(doc) {
    const foods = doc && Array.isArray(doc.foods) ? doc.foods.filter((f) => f && f.name && f.per) : [];
    if (!foods.length) return false;
    const labels = Object.fromEntries((doc.categories || []).map((c) => [c.id, c.label]));
    CATALOG.splice(0, CATALOG.length, ...foods.map((f) => ({
      key: "cat:" + f.name, name: f.name, unit: f.unit === "ml" ? "ml" : "g", w: null, src: "cat",
      per: f.per, ns: f.ns || null, nova: f.nova || null, fv: !!f.fv, sweet: !!f.sweet,
      portions: (f.portions || []).map((p) => ({ label: p.label, qty: p.qty })),
      cat: f.cat || "", catLabel: labels[f.cat] || "", pays: f.pays || "", alias: f.alias || [], top: !!f.top,
    })));
    indexCatalog(labels);
    return true;
  }

  /** Recherche classée : nom exact, début du nom, alias exact (« coca », « nutella »), début d'un mot du nom,
      nom contenant, début d'un alias, puis pays / catégorie ; à rang égal, aliments de base puis noms courts. */
  function searchCatalog(query, limit = 60) {
    const q = norm(query).trim();
    if (!q) {
      const top = CATALOG.filter((f) => f.top);
      return top.length ? top : CATALOG.slice(0, 50);
    }
    const terms = q.split(/\s+/);
    const qw = words(q);
    const hits = [];
    for (const it of INDEX) {
      if (!terms.every((t) => it.s.includes(t))) continue;
      const rank = it.n === q ? 0 : (it.w + " ").startsWith(qw + " ") ? 1 : it.n.startsWith(q) ? 1.2
        : it.a.includes(q) ? 1.5 : it.w.includes(qw) ? 2
        : it.n.includes(q) ? 3 : it.a.some((a) => a.startsWith(q)) ? 3.5 : terms.every((t) => it.n.includes(t)) ? 4 : 5;
      hits.push([rank, it.f.top ? 0 : 1, it.n.length, it.f]);
    }
    hits.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
    return hits.slice(0, limit).map((h) => h[3]);
  }

  // ------------------------------------------------------------------ Outils
  const num = (v) => (v === null || v === undefined || v === "" || isNaN(+v) ? null : +v);
  const r1 = (v) => Math.round(v * 10) / 10;
  const unitLabel = (unit, qty) => (unit === "u" ? (qty > 1 ? "unités" : "unité") : unit === "ml" ? "ml" : "g");
  const baseLabel = (unit) => (unit === "u" ? "1 unité" : unit === "ml" ? "100 ml" : "100 g");

  /** Valeurs pour 100 g (ou 100 ml), même pour un aliment compté à l'unité quand son poids est connu. */
  function per100(food) {
    const p = food.per || {};
    if (food.unit !== "u") return p;
    if (!food.w) return null;
    const k = 100 / food.w;
    return Object.fromEntries(NUTRIENTS.map((n) => [n, num(p[n]) === null ? null : p[n] * k]));
  }

  /** Quantité -> facteur multiplicateur appliqué aux valeurs de référence. */
  const factor = (unit, qty) => (unit === "u" ? +qty : +qty / 100);

  /** Totaux d'une portion. */
  function portion(food, qty) {
    const k = factor(food.unit, qty);
    const out = {};
    NUTRIENTS.forEach((n) => { const v = num((food.per || {})[n]); out[n] = v === null ? null : r1(v * k); });
    return out;
  }

  // ------------------------------------------------------------------ Nutri-Score (estimation)
  const steps = (v, limits) => { let p = 0; for (const l of limits) if (v > l) p++; return p; };
  function estimateNutriScore(food) {
    const p = per100(food);
    if (!p || [p.kcal, p.sucres, p.satures, p.sel].some((v) => num(v) === null)) return null;
    const kj = p.kcal * 4.184;
    const N = steps(kj, [335, 670, 1005, 1340, 1675, 2010, 2345, 2680, 3015, 3350])
      + steps(p.sucres, [3.4, 6.8, 10, 14, 17, 20, 24, 27, 31, 34, 37, 41, 44, 48, 51])
      + steps(p.satures, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
      + steps(p.sel, [0.2, 0.4, 0.6, 0.8, 1, 1.2, 1.4, 1.6, 1.8, 2, 2.2, 2.4, 2.6, 2.8, 3, 3.2, 3.4, 3.6, 3.8, 4]);
    const fib = steps(num(p.fibres) || 0, [3, 4.1, 5.2, 6.3, 7.4]);
    const prot = steps(num(p.prot) || 0, [2.4, 4.8, 7.2, 9.6, 12, 14, 17]);
    const fv = food.fv ? 5 : 0;
    const P = fib + fv + (N >= 11 && !food.fv ? 0 : prot);
    const s = N - P + (food.sweet ? 4 : 0);
    return s <= 0 ? "a" : s <= 2 ? "b" : s <= 10 ? "c" : s <= 18 ? "d" : "e";
  }
  /** Nutri-Score connu (Open Food Facts / catalogue) ou estimé ; { grade, estimated }. */
  function grade(food) {
    if (food.ns) return { grade: food.ns, estimated: false };
    const g = estimateNutriScore(food);
    return g ? { grade: g, estimated: true } : { grade: null, estimated: false };
  }

  // ------------------------------------------------------------------ Points forts / faibles d'un aliment
  function badges(food) {
    const p = per100(food) || {};
    const out = [];
    const add = (tone, text) => out.push({ tone, text });
    const liquid = food.unit === "ml";
    if (food.nova === 4) add("bad", "Ultra-transformé (NOVA 4)");
    if (food.sweet) add("warn", "Contient des édulcorants");
    if (num(food.additives) >= 3) add("warn", `${food.additives} additifs`);
    if (num(p.sucres) !== null && p.sucres > (liquid ? 8 : 22.5)) add("bad", `Très sucré (${fmtN(p.sucres)} g / ${liquid ? "100 ml" : "100 g"})`);
    else if (num(p.sucres) !== null && p.sucres > (liquid ? 5 : 12.5)) add("warn", `Assez sucré (${fmtN(p.sucres)} g)`);
    if (num(p.satures) !== null && p.satures > 5) add("bad", `Riche en graisses saturées (${fmtN(p.satures)} g)`);
    if (num(p.sel) !== null && p.sel > 1.5) add("bad", `Très salé (${fmtN(p.sel)} g de sel)`);
    else if (num(p.sel) !== null && p.sel > 0.9) add("warn", `Assez salé (${fmtN(p.sel)} g de sel)`);
    if (food.fv) add("good", "Fruit, légume ou légumineuse");
    // Repères des allégations européennes : part des calories apportée par les protéines (≥ 12 % source, ≥ 20 % riche).
    const protPct = num(p.prot) !== null && num(p.kcal) ? (p.prot * 4 / p.kcal) * 100 : null;
    if (protPct !== null && protPct >= 20 && p.prot >= 5) add("good", `Riche en protéines (${fmtN(p.prot)} g)`);
    else if (protPct !== null && protPct >= 12 && p.prot >= 2) add("good", "Source de protéines");
    if (num(p.fibres) !== null && p.fibres >= 6) add("good", `Riche en fibres (${fmtN(p.fibres)} g)`);
    else if (num(p.fibres) !== null && p.fibres >= 3) add("good", "Source de fibres");
    if (food.nova === 1) add("good", "Peu ou pas transformé");
    return out;
  }
  const fmtN = (v) => Number(v).toLocaleString("fr-FR", { maximumFractionDigits: 1 });

  /** Verdict court sur un aliment, y compris « peu calorique mais à limiter ». */
  function verdict(food) {
    const g = grade(food).grade;
    const b = badges(food);
    const bad = b.filter((x) => x.tone === "bad");
    const p = per100(food) || {};
    const light = num(p.kcal) !== null && p.kcal < (food.unit === "ml" ? 20 : 80);
    if (light && (food.nova === 4 || food.sweet || g === "d" || g === "e")) {
      return { tone: "warn", title: "Peu calorique, mais à limiter",
        text: food.sweet ? "Presque sans calories, mais ultra-transformé et sucré avec des édulcorants : il entretient le goût du sucré. L'eau reste la meilleure boisson."
          : "Peu de calories ne veut pas dire bon pour la santé : ce produit est ultra-transformé ou mal noté. À garder occasionnel." };
    }
    if (g === "a" || g === "b") {
      if (food.nova === 4) return { tone: "warn", title: "Bien noté, mais ultra-transformé", text: "Le profil nutritionnel est correct, mais c'est un produit industriel très transformé : préférez une version simple quand c'est possible." };
      return { tone: "good", title: "À privilégier", text: food.fv ? "Excellent choix : riche en fibres, vitamines et minéraux." : "Bon profil nutritionnel." + (num(p.prot) >= 12 ? " Une bonne source de protéines." : "") };
    }
    if (g === "c") return { tone: "neutral", title: "Avec modération", text: bad.length ? bad.map((x) => x.text.toLowerCase()).join(", ") + "." : "Profil moyen : à équilibrer avec des fruits, des légumes et des aliments peu transformés." };
    if (g === "d" || g === "e") {
      const why = bad.length ? " : " + bad.map((x) => x.text.replace(/\s*\(.*\)/, "").toLowerCase()).join(", ") : "";
      return { tone: "bad", title: "À limiter", text: `Nutri-Score ${g.toUpperCase()}${why}. Plaisir occasionnel, en petite quantité.` };
    }
    return { tone: "neutral", title: "Qualité inconnue", text: "Renseignez sucres, graisses saturées et sel pour obtenir une estimation." };
  }

  // ------------------------------------------------------------------ Analyse de la journée
  const GRADE_SCORE = { a: 100, b: 80, c: 60, d: 35, e: 15 };
  const gradeFromScore = (s) => (s >= 80 ? "a" : s >= 65 ? "b" : s >= 50 ? "c" : s >= 35 ? "d" : "e");

  function totals(entries) {
    const t = Object.fromEntries(NUTRIENTS.map((n) => [n, 0]));
    const known = Object.fromEntries(NUTRIENTS.map((n) => [n, 0]));
    entries.forEach((e) => NUTRIENTS.forEach((n) => { const v = num(e[n]); if (v !== null) { t[n] += v; known[n] += num(e.kcal) || 0; } }));
    t.coverage = (n) => (t.kcal ? known[n] / t.kcal : 0);
    return t;
  }

  /** Score de qualité 0-100 d'une journée (null si vide). */
  function dayScore(entries) {
    const a = analyzeDay(entries, {});
    return a ? a.score : null;
  }

  /** objective : "perte" | "maintien" | "masse" (application Santé) ; protTarget : protéines visées en g. */
  function analyzeDay(entries, { goal = 2000, steps = 0, isPast = false, objective = null, protTarget = 0 } = {}) {
    if (!entries || !entries.length) return null;
    const t = totals(entries);
    const items = [];
    const add = (tone, text, weight = 0) => items.push({ tone, text, weight });
    let penalty = 0, bonus = 0;

    // Qualité moyenne des aliments, pondérée par les calories
    let wsum = 0, ssum = 0;
    const toLimit = [];
    entries.forEach((e) => {
      const g = grade(e).grade;
      const w = Math.max(num(e.kcal) || 0, 5);
      wsum += w; ssum += w * (g ? GRADE_SCORE[g] : 60);
      if ((g === "d" || g === "e") && !toLimit.includes(e.name)) toLimit.push(`${e.name} (${g.toUpperCase()})`);
    });
    let score = wsum ? ssum / wsum : 60;

    // Calories (selon l'objectif : perte, maintien ou prise de masse)
    const burn = Math.round((steps || 0) * 0.04);
    const over = Math.round(t.kcal - goal), under = Math.round(goal - t.kcal);
    if (objective === "perte") {
      if (t.kcal > goal * 1.05) add("warn", `${fmtN(over)} kcal au-dessus de votre objectif de perte de poids${burn ? ` (vos pas en ont brûlé environ ${fmtN(burn)})` : ""}.`);
      else if (t.kcal >= goal * 0.85) add("good", "Calories dans votre objectif de perte de poids.");
      else if (isPast && t.kcal < goal * 0.6) add("info", "Journée peu remplie : pensez à tout noter. Manger beaucoup trop peu fait aussi perdre du muscle.");
    } else if (objective === "masse") {
      if (t.kcal > goal * 1.15) add("info", `${fmtN(over)} kcal au-dessus de l'objectif : un surplus trop important se stocke surtout en gras.`);
      else if (t.kcal >= goal * 0.95) add("good", "Calories suffisantes pour votre prise de masse.");
      else if (isPast) add(t.kcal < goal * 0.6 ? "info" : "warn", t.kcal < goal * 0.6 ? "Journée peu remplie : pensez à tout noter pour une analyse fiable." : `Il manquait ${fmtN(under)} kcal pour votre prise de masse.`);
      else if (t.kcal > goal * 0.5) add("info", `Encore ${fmtN(under)} kcal pour atteindre votre objectif de prise de masse.`);
    } else {
      if (t.kcal > goal * 1.1) add("warn", `${fmtN(over)} kcal au-dessus de votre objectif${burn ? ` (vos pas en ont brûlé environ ${fmtN(burn)})` : ""}.`);
      else if (t.kcal >= goal * 0.9) add("good", "Calories dans votre objectif.");
      else if (isPast && t.kcal < goal * 0.6) add("info", "Journée peu remplie : pensez à tout noter pour une analyse fiable.");
    }

    // Protéines : quantité visée par l'objectif, sinon part des calories
    if (protTarget > 0 && t.kcal > 300) {
      const p = Math.round(t.prot), tgt = Math.round(protTarget);
      if (p >= tgt * 0.9) add("good", `Protéines : ${fmtN(p)} g sur ${fmtN(tgt)} g visés, objectif atteint.`);
      else if (isPast || t.kcal > goal * 0.7) { add("warn", `${fmtN(p)} g de protéines sur ${fmtN(tgt)} g visés : viande maigre, poisson, œufs, skyr, légumineuses.`); penalty += objective === "maintien" ? 0 : 3; }
      else add("info", `Protéines : ${fmtN(p)} g sur ${fmtN(tgt)} g visés pour la journée.`);
    } else if (t.kcal > 300) {
      const protPct = (t.prot * 4 / t.kcal) * 100;
      if (protPct < 10) add("warn", `Peu de protéines (${fmtN(Math.round(protPct))} % des calories) : œufs, poisson, légumineuses, laitages.`);
      else if (protPct <= 25) add("good", `Protéines bien présentes (${fmtN(Math.round(protPct))} % des calories).`);
    }
    // Sucres
    if (t.coverage("sucres") > 0.5) {
      if (t.sucres > 50) { add("bad", `${fmtN(Math.round(t.sucres))} g de sucres : au-dessus du repère de 50 g (idéalement 25 g).`); penalty += 8; }
      else if (t.sucres > 25) add("info", `${fmtN(Math.round(t.sucres))} g de sucres : sous les 50 g, mais au-dessus de l'idéal de 25 g.`);
      else add("good", `Sucres maîtrisés (${fmtN(Math.round(t.sucres))} g).`);
    }
    // Graisses saturées
    if (t.coverage("satures") > 0.5 && t.kcal > 300) {
      const satPct = (t.satures * 9 / t.kcal) * 100;
      if (satPct > 12) { add("warn", `Graisses saturées élevées (${fmtN(Math.round(satPct))} % des calories, repère < 12 %) : beurre, fromage, viennoiseries, charcuterie.`); penalty += 6; }
    }
    // Sel
    if (t.coverage("sel") > 0.5) {
      if (t.sel > 5) { add("bad", `${fmtN(r1(t.sel))} g de sel : au-dessus du repère de 5 g par jour.`); penalty += 8; }
      else if (t.sel > 0) add("good", `Sel raisonnable (${fmtN(r1(t.sel))} g).`);
    }
    // Fibres
    if (t.coverage("fibres") > 0.5) {
      if (t.fibres >= 25) { add("good", `Riche en fibres (${fmtN(Math.round(t.fibres))} g).`); bonus += 5; }
      else if (t.kcal > goal * 0.6) { add("warn", `Seulement ${fmtN(Math.round(t.fibres))} g de fibres (repère 25-30 g) : légumes, fruits, céréales complètes, légumineuses.`); penalty += 4; }
    }
    // Fruits et légumes (portions de 80 g)
    const fvGrams = entries.filter((e) => e.fv).reduce((s, e) => s + (e.unit === "u" ? (e.w || 80) * e.qty : +e.qty || 0), 0);
    const fvPortions = Math.floor(fvGrams / 80);
    if (fvPortions >= 5) { add("good", "5 portions de fruits et légumes : objectif atteint !"); bonus += 5; }
    else {
      add(fvPortions ? "info" : "warn", `${fvPortions} portion${fvPortions > 1 ? "s" : ""} de fruits et légumes sur 5 conseillées.`);
      // Journée terminée (ou bien remplie) : le manque de fruits et légumes pèse sur la note.
      if (isPast || t.kcal > goal * 0.6) penalty += fvPortions === 0 ? 10 : fvPortions < 3 ? 5 : 0;
    }
    // Ultra-transformés
    const upf = entries.filter((e) => e.nova === 4).reduce((s, e) => s + (num(e.kcal) || 0), 0);
    if (t.kcal && upf / t.kcal > 0.3) { add("bad", `${fmtN(Math.round((upf / t.kcal) * 100))} % de vos calories viennent de produits ultra-transformés.`); penalty += 8; }
    else if (entries.some((e) => e.nova) && upf === 0) add("good", "Aucun produit ultra-transformé.");
    // Grignotage
    const snack = entries.filter((e) => e.meal === "grignotage").reduce((s, e) => s + (num(e.kcal) || 0), 0);
    if (t.kcal > 500 && snack / t.kcal > 0.25) add("warn", `Le grignotage représente ${fmtN(Math.round((snack / t.kcal) * 100))} % de vos calories.`);
    // Aliments à limiter
    if (toLimit.length) add("bad", `À limiter : ${toLimit.slice(0, 4).join(", ")}${toLimit.length > 4 ? "…" : ""}.`);

    score = Math.max(0, Math.min(100, Math.round(score - penalty + bonus)));
    const order = { bad: 0, warn: 1, info: 2, good: 3 };
    items.sort((a, b) => order[a.tone] - order[b.tone]);
    const missing = entries.filter((e) => num(e.sucres) === null).length;
    return { score, grade: gradeFromScore(score), items, totals: t, fvPortions, missing };
  }

  /** Rétention d'eau : estimation à partir de repères simples, jamais un diagnostic.
      salt / saltPrev : sel du jour et de la veille en g (null si inconnu) ; water / waterGoal en ml ;
      expected : part de l'objectif d'eau attendue à cette heure (1 pour un jour passé) ;
      weight : { delta (kg), days } prise ou perte récente ; steps : pas du jour (null si non comptés) ;
      felt : ressenti noté (true, false ou null) ; when : « aujourd'hui » ou « ce jour-là ».
      Renvoie { level: "low" | "mid" | "high" | "unknown", label, score, factors: [{ tone, text }] }. */
  function retention({ salt = null, saltPrev = null, water = null, waterGoal = 2000, expected = 1, weight = null, steps = null, felt = null, when = "aujourd'hui" } = {}) {
    const f = [];
    let score = 0, known = 0;
    const d1 = (v) => String(Math.round(v * 10) / 10).replace(".", ",");
    const litres = (ml) => `${d1(ml / 1000)} L`;
    // Sel (OMS : moins de 5 g par jour) : son effet se voit souvent le lendemain, on regarde donc aussi la veille.
    if (salt !== null || saltPrev !== null) {
      known++;
      const prevHigher = saltPrev !== null && (salt === null || saltPrev > salt);
      const top = prevHigher ? saltPrev : salt, which = prevHigher ? "la veille" : when;
      if (top > 8) { score += 2; f.push({ tone: "bad", text: `Beaucoup de sel ${which} : ${d1(top)} g (repère : moins de 5 g). Le sel retient l'eau, souvent jusqu'au lendemain.` }); }
      else if (top > 5) { score += 1; f.push({ tone: "warn", text: `Sel un peu élevé ${which} : ${d1(top)} g (repère : moins de 5 g).` }); }
      else f.push({ tone: "good", text: `Sel raisonnable : ${d1(top)} g${prevHigher ? " la veille" : ""}.` });
    }
    // Eau bue : boire suffisamment aide les reins à éliminer le sel.
    if (water === null) {
      f.push({ tone: "info", text: "Eau non notée : ajoutez vos verres pour affiner l'estimation." });
    } else if (expected < 0.2) {
      f.push({ tone: "info", text: `${litres(water)} bus pour l'instant : la journée commence.` });
    } else {
      known++;
      const target = waterGoal * expected, ratio = target ? water / target : 1;
      const aim = expected < 1 ? ` (à cette heure, visez environ ${litres(target)})` : ` sur ${litres(waterGoal)}`;
      if (ratio < 0.5) { score += 1; f.push({ tone: "warn", text: `Peu d'eau : ${litres(water)}${aim}. Bien boire aide à éliminer le sel.` }); }
      else if (ratio < 0.8) f.push({ tone: "info", text: `Eau un peu juste : ${litres(water)}${aim}.` });
      else f.push({ tone: "good", text: `Bien hydraté : ${litres(water)}${expected < 1 ? " pour l'instant" : ""}.` });
    }
    // Poids : une variation de plus d'un demi-kilo en quelques jours est surtout de l'eau.
    if (weight && weight.delta !== null && weight.days > 0) {
      known++;
      const span = `${weight.days} jour${weight.days > 1 ? "s" : ""}`;
      if (weight.delta >= 1) { score += 2; f.push({ tone: "bad", text: `Poids : +${d1(weight.delta)} kg en ${span}. Une prise aussi rapide est surtout de l'eau, pas de la graisse.` }); }
      else if (weight.delta >= 0.6) { score += 1; f.push({ tone: "warn", text: `Poids : +${d1(weight.delta)} kg en ${span}, probablement de l'eau.` }); }
      else if (weight.delta <= -0.6) f.push({ tone: "good", text: `Poids : −${d1(-weight.delta)} kg en ${span} : l'eau retenue s'élimine.` });
      else f.push({ tone: "good", text: `Poids stable sur ${span}.` });
    }
    // Activité : rester assis longtemps favorise les jambes lourdes.
    if (steps !== null) {
      known++;
      if (steps < 4000) { score += 1; f.push({ tone: "warn", text: `Peu bougé : ${steps.toLocaleString("fr-FR")} pas. Marcher aide la circulation (jambes lourdes, chevilles gonflées).` }); }
      else if (steps >= 7000) f.push({ tone: "good", text: `Actif : ${steps.toLocaleString("fr-FR")} pas.` });
    }
    const level = !known ? "unknown" : score >= 3 ? "high" : score >= 1 ? "mid" : "low";
    if (felt === true && level === "low") f.push({ tone: "info", text: "Vous avez noté de la rétention sans cause évidente ici : chaleur, longue station assise ou debout, cycle, repas salé non noté… Si elle persiste ou s'accompagne d'essoufflement, parlez-en à un médecin." });
    else if (felt === true && score > 0) f.push({ tone: "info", text: "Votre ressenti concorde avec ces repères." });
    else if (felt === false && level === "high") f.push({ tone: "info", text: "Vous ne ressentez rien de particulier : tant mieux, ces repères ne sont que des signaux." });
    const order = { bad: 0, warn: 1, info: 2, good: 3 };
    f.sort((a, b) => order[a.tone] - order[b.tone]);
    const label = { unknown: "Pas assez d'informations", low: "Peu probable", mid: "Possible", high: "Probable" }[level];
    return { level, label, score, factors: f };
  }

  /** Objectif d'eau en ml : 30 ml par kg (entre 1,5 et 3 L), 2 L sans poids connu, +0,5 L un jour de séance. */
  function waterTarget(weightKg, sessionDay = false) {
    const base = weightKg > 0 ? Math.min(3000, Math.max(1500, Math.round((weightKg * 30) / 50) * 50)) : 2000;
    return base + (sessionDay ? 500 : 0);
  }

  // ------------------------------------------------------------------ Sommeil
  // Une nuit : { id, debut: "aaaa-mm-jjThh:mm", fin: "aaaa-mm-jjThh:mm", reveils?: n } en heure locale.
  // Elle compte pour le jour du réveil. Repères adultes : 7 à 9 h par nuit ; un cycle dure environ 90 min.
  const SLEEP_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;
  const CYCLE = 90, SLEEP_MIN = 15, SLEEP_MAX = 20 * 60;
  const pad2 = (n) => String(n).padStart(2, "0");
  const isoDay = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const shiftDay = (s, n) => { const d = new Date(s + "T12:00:00"); d.setDate(d.getDate() + n); return isoDay(d); };
  /** « aaaa-mm-jjThh:mm » → Date locale (null si la date n'existe pas). */
  function sleepTime(s) {
    const m = SLEEP_RE.exec(String(s || ""));
    if (!m || +m[4] > 23 || +m[5] > 59) return null;
    const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
    return d.getMonth() === +m[2] - 1 && d.getDate() === +m[3] ? d : null;
  }
  /** Date → « aaaa-mm-jjThh:mm » (valeur d'un champ datetime-local). */
  const sleepStamp = (d) => `${isoDay(d)}T${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  const reveilsOf = (r) => (r === null || r === undefined || r === "" ? null : Number.isInteger(+r) && +r >= 0 && +r <= 30 ? +r : null);
  /** Cycles d'environ 90 min contenus dans une durée (arrondis). */
  const sleepCycles = (min) => Math.max(0, Math.round((+min || 0) / CYCLE));
  /** Nuit normalisée, ou null si elle est invalide (heures illisibles, moins de 15 min, plus de 20 h). */
  function sleepNight(n) {
    if (!n || typeof n !== "object") return null;
    const a = sleepTime(n.debut), b = sleepTime(n.fin);
    if (!a || !b) return null;
    const minutes = Math.round((b - a) / 60000);
    if (minutes < SLEEP_MIN || minutes > SLEEP_MAX) return null;
    return { id: n.id, debut: n.debut, fin: n.fin, day: n.fin.slice(0, 10), start: a, end: b, minutes,
      bed: a.getHours() * 60 + a.getMinutes(), wake: b.getHours() * 60 + b.getMinutes(), reveils: reveilsOf(n.reveils), cycles: sleepCycles(minutes) };
  }
  /** Nuits valides, de la plus ancienne à la plus récente. */
  const sleepNights = (list) => (Array.isArray(list) ? list : []).map(sleepNight).filter(Boolean).sort((x, y) => x.end - y.end);
  /** Par jour de réveil : { minutes (total), main (la plus longue), nights, reveils (somme connue ou null) }. */
  function sleepByDay(list) {
    const out = {};
    for (const n of sleepNights(list)) {
      const d = (out[n.day] ||= { day: n.day, minutes: 0, main: n, nights: [], reveils: null });
      d.minutes += n.minutes;
      d.nights.push(n);
      if (n.minutes > d.main.minutes) d.main = n;
      if (n.reveils !== null) d.reveils = (d.reveils || 0) + n.reveils;
    }
    return out;
  }
  /** Écart signé entre deux heures de la journée (minutes), entre -720 et 720 : 23:30 → 00:15 = +45. */
  const clockDiff = (a, b) => ((((a - b + 720) % 1440) + 1440) % 1440) - 720;
  /** Heure moyenne sur un cercle (23:30 et 00:30 donnent 00:00, pas 12:00). */
  function clockMean(list) {
    if (!list.length) return null;
    let s = 0, c = 0;
    for (const m of list) { const t = (m / 1440) * 2 * Math.PI; s += Math.sin(t); c += Math.cos(t); }
    if (Math.abs(s) < 1e-9 && Math.abs(c) < 1e-9) return list[0];
    return ((Math.round((Math.atan2(s, c) / (2 * Math.PI)) * 1440) % 1440) + 1440) % 1440;
  }
  /** Bilan des `days` nuits qui se terminent au plus tard le jour `endDay` (inclus). */
  function sleepStats(list, endDay, days = 7) {
    const from = shiftDay(endDay, -(days - 1));
    const by = sleepByDay(list);
    const rows = Object.keys(by).filter((d) => d >= from && d <= endDay).sort().map((d) => by[d]);
    const base = { days, from, to: endDay, count: rows.length };
    if (!rows.length) return { ...base, avg: null, min: null, max: null, bed: null, wake: null, spread: null, reveils: null, reveilsKnown: 0, inRange: 0 };
    const mins = rows.map((r) => r.minutes), mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
    const bed = clockMean(rows.map((r) => r.main.bed)), wake = clockMean(rows.map((r) => r.main.wake));
    const rv = rows.map((r) => r.reveils).filter((x) => x !== null);
    return { ...base, avg: Math.round(mean(mins)), min: Math.min(...mins), max: Math.max(...mins), bed, wake,
      spread: rows.length >= 2 ? Math.round(mean(rows.map((r) => Math.abs(clockDiff(r.main.bed, bed))))) : null,
      reveils: rv.length ? Math.round(mean(rv) * 10) / 10 : null, reveilsKnown: rv.length,
      inRange: mins.filter((m) => m >= 420 && m <= 540).length };
  }
  /** Repère de durée (adulte) : moins de 6 h, 6 à 7 h, 7 à 9 h, plus de 9 h. */
  function sleepVerdict(min) {
    if (min < 360) return { tone: "bad", label: "Nuit courte" };
    if (min < 420) return { tone: "warn", label: "Un peu courte" };
    if (min <= 540) return { tone: "good", label: "Bonne durée" };
    return { tone: "info", label: "Nuit longue" };
  }
  /** 450 → « 7 h 30 », 420 → « 7 h », 45 → « 45 min » (espaces insécables). */
  function sleepDuration(min) {
    min = Math.round(+min || 0);
    const h = Math.floor(min / 60), m = min % 60;
    return h ? `${h}\u00a0h${m ? `\u00a0${pad2(m)}` : ""}` : `${m}\u00a0min`;
  }
  /** Minutes depuis minuit → « 23:05 ». */
  const clockLabel = (m) => { m = ((Math.round(m) % 1440) + 1440) % 1440; return `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`; };
  /** Heures d'endormissement pour se réveiller en fin de cycle (6 puis 5 cycles), 15 min pour s'endormir comprises. */
  const sleepBedtimes = (wake, latency = 15) => [6, 5].map((n) => ({ cycles: n, at: (((wake - n * CYCLE - latency) % 1440) + 1440) % 1440 }));
  /** Contrôle d'une nuit avant enregistrement : message d'erreur, ou null si elle est valable. */
  function sleepCheck(e, list, now = new Date()) {
    const a = sleepTime(e.debut), b = sleepTime(e.fin);
    if (!a) return "Indiquez la date et l'heure du coucher.";
    if (!b) return "Indiquez la date et l'heure du réveil.";
    if (b <= a) return "Le réveil doit être après le coucher.";
    const m = Math.round((b - a) / 60000);
    if (m < SLEEP_MIN) return "Moins de 15 minutes de sommeil : vérifiez les heures.";
    if (m > SLEEP_MAX) return "Plus de 20 heures de sommeil : vérifiez les dates.";
    if (b - now > 5 * 60000) return "Le réveil ne peut pas être dans le futur.";
    if (e.reveils !== null && e.reveils !== undefined && e.reveils !== "" && reveilsOf(e.reveils) === null) return "Réveils : un nombre entier entre 0 et 30.";
    const clash = sleepNights(list).find((n) => n.id !== e.id && n.start < b && a < n.end);
    if (clash) return `Cette nuit chevauche celle du ${clash.end.toLocaleDateString("fr-FR", { day: "numeric", month: "long" })} (${clockLabel(clash.bed)} → ${clockLabel(clash.wake)}).`;
    return null;
  }

  /** Repas proposé selon l'heure. */
  function mealForNow(d = new Date()) {
    const m = d.getHours() * 60 + d.getMinutes();
    return m < 10 * 60 + 30 ? "matin" : m < 15 * 60 ? "midi" : m < 18 * 60 ? "grignotage" : "soir";
  }

  window.NutriKit = { NUTRIENTS, MEALS, CATALOG, setCatalog, searchCatalog, norm, per100, portion, factor, grade, badges, verdict, totals, analyzeDay, dayScore, retention, waterTarget, mealForNow, unitLabel, baseLabel, num,
    sleepTime, sleepStamp, sleepNight, sleepNights, sleepByDay, sleepStats, sleepVerdict, sleepDuration, sleepCycles, sleepBedtimes, sleepCheck, clockLabel, clockMean, clockDiff };
})();
