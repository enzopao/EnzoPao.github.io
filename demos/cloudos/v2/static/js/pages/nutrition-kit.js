/* Nutrition · catalogue, qualité des aliments et analyse de la journée.
   Fonctions pures, sans accès au DOM : exposées dans window.NutriKit.

   Repères utilisés (généraux, pas un avis médical) :
   - Nutri-Score : valeur d'Open Food Facts si connue, sinon estimation (algorithme 2023, aliments généraux) ;
   - NOVA 4 = produit ultra-transformé ;
   - seuils « élevé » pour 100 g : sucres 22,5 g, graisses saturées 5 g, sel 1,5 g, lipides 17,5 g ;
   - journée : sel < 5 g (OMS), sucres < 50 g (idéal 25 g), fibres ≥ 25 g, protéines 10-20 % des calories,
     graisses saturées < 12 % des calories, 5 portions de fruits et légumes de 80 g. */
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

  function analyzeDay(entries, { goal = 2000, steps = 0, isPast = false } = {}) {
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

    // Calories
    const burn = Math.round((steps || 0) * 0.04);
    if (t.kcal > goal * 1.1) add("warn", `${fmtN(Math.round(t.kcal - goal))} kcal au-dessus de votre objectif${burn ? ` (vos pas en ont brûlé environ ${fmtN(burn)})` : ""}.`);
    else if (t.kcal >= goal * 0.9) add("good", "Calories dans votre objectif.");
    else if (isPast && t.kcal < goal * 0.6) add("info", "Journée peu remplie : pensez à tout noter pour une analyse fiable.");

    // Protéines (part des calories)
    if (t.kcal > 300) {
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

  /** Repas proposé selon l'heure. */
  function mealForNow(d = new Date()) {
    const m = d.getHours() * 60 + d.getMinutes();
    return m < 10 * 60 + 30 ? "matin" : m < 15 * 60 ? "midi" : m < 18 * 60 ? "grignotage" : "soir";
  }

  window.NutriKit = { NUTRIENTS, MEALS, CATALOG, per100, portion, factor, grade, badges, verdict, totals, analyzeDay, dayScore, mealForNow, unitLabel, baseLabel, num };
})();
