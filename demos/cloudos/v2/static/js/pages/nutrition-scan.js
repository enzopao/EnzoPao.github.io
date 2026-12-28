/* Nutrition · scan du code-barres et lecture du tableau nutritionnel.
   - Code-barres : BarcodeDetector natif si disponible, sinon ZXing (chargé à la demande).
   - Tableau nutritionnel : Tesseract.js en français (chargé à la demande, ~5 Mo, mis en cache par le navigateur).
   Tout est servi par CloudOS : aucune image ne quitte l'appareil. Exposé dans window.NutriScan. */
(function () {
  const VENDOR = "/demos/cloudos/commun/vendor/";
  const FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e"];
  const loaded = {};
  function loadScript(src) {
    return (loaded[src] ||= new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src; s.async = true;
      s.onload = resolve;
      s.onerror = () => { delete loaded[src]; reject(new Error("Chargement impossible : " + src)); };
      document.head.appendChild(s);
    }));
  }

  // ------------------------------------------------------------------ Codes-barres
  /** Vérifie la clé de contrôle EAN-8 / EAN-13 / UPC-A pour écarter les lectures erronées. */
  function validEan(code) {
    if (!/^\d{8}$|^\d{12,14}$/.test(code)) return false;
    const d = code.split("").map(Number);
    const check = d.pop();
    const sum = d.reverse().reduce((s, n, i) => s + n * (i % 2 === 0 ? 3 : 1), 0);
    return (10 - (sum % 10)) % 10 === check;
  }

  let nativeOk = null;
  async function hasNative() {
    if (nativeOk !== null) return nativeOk;
    try { nativeOk = "BarcodeDetector" in window && (await BarcodeDetector.getSupportedFormats()).includes("ean_13"); }
    catch (_) { nativeOk = false; }
    if (window.__forceZXing) nativeOk = false;
    return nativeOk;
  }
  async function zxingReader() {
    await loadScript(VENDOR + "zxing.min.js");
    const Z = window.ZXing;
    const hints = new Map();
    hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.EAN_13, Z.BarcodeFormat.EAN_8, Z.BarcodeFormat.UPC_A, Z.BarcodeFormat.UPC_E]);
    hints.set(Z.DecodeHintType.TRY_HARDER, true);
    return new Z.BrowserMultiFormatReader(hints, 200);
  }

  /** Démarre la caméra arrière et appelle onCode(code) à la première lecture fiable. Renvoie stop(). */
  async function startCamera(video, onCode) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error("La caméra n'est pas disponible dans ce navigateur. Utilisez « Photo du code-barres ».");
    }
    let stopped = false, last = null, timer = null, reader = null, stream = null;
    const accept = (raw) => {
      const code = String(raw || "").replace(/\D/g, "");
      if (!validEan(code)) return;
      if (code === last) { stop(); onCode(code); } else last = code; // deux lectures identiques de suite
    };
    const stop = () => {
      if (stopped) return;
      stopped = true;
      clearInterval(timer);
      if (reader) try { reader.reset(); } catch (_) {}
      if (stream) stream.getTracks().forEach((t) => t.stop());
      video.srcObject = null;
    };
    const constraints = { video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false };
    try {
      if (await hasNative()) {
        stream = await navigator.mediaDevices.getUserMedia(constraints);
        video.srcObject = stream;
        video.setAttribute("playsinline", ""); video.muted = true;
        await video.play();
        const det = new BarcodeDetector({ formats: FORMATS });
        timer = setInterval(async () => {
          if (stopped || video.readyState < 2) return;
          try { const r = await det.detect(video); if (r[0]) accept(r[0].rawValue); } catch (_) {}
        }, 180);
      } else {
        reader = await zxingReader();
        video.setAttribute("playsinline", ""); video.muted = true;
        await reader.decodeFromConstraints(constraints, video, (res) => { if (res && !stopped) accept(res.getText()); });
        stream = video.srcObject;
      }
    } catch (e) {
      stop();
      if (e && (e.name === "NotAllowedError" || e.name === "SecurityError")) throw new Error("Accès à la caméra refusé. Autorisez-le dans les réglages du navigateur, ou utilisez « Photo du code-barres ».");
      if (e && e.name === "NotFoundError") throw new Error("Aucune caméra trouvée sur cet appareil.");
      throw e;
    }
    return stop;
  }

  function imageFromFile(file) {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => resolve({ img, url });
      img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Image illisible.")); };
      img.src = url;
    });
  }
  function toCanvas(img, maxSide, minSide = 0) {
    let w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    const scale = Math.max(minSide / Math.max(w, h), Math.min(1, maxSide / Math.max(w, h)));
    w = Math.round(w * scale); h = Math.round(h * scale);
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    c.getContext("2d").drawImage(img, 0, 0, w, h);
    return c;
  }

  /** Lit un code-barres sur une photo. Renvoie le code ou null. */
  async function decodeImage(file) {
    const { img, url } = await imageFromFile(file);
    try {
      if (await hasNative()) {
        const det = new BarcodeDetector({ formats: FORMATS });
        for (const side of [1600, 900]) {
          const r = await det.detect(toCanvas(img, side));
          const hit = r.map((x) => x.rawValue).find(validEan);
          if (hit) return hit;
        }
      }
      const reader = await zxingReader();
      for (const side of [1400, 900, 600]) {
        try {
          const res = await reader.decodeFromImageUrl(toCanvas(img, side).toDataURL("image/jpeg", 0.92));
          const code = res && res.getText();
          if (validEan(code)) return code;
        } catch (_) { /* rien trouvé à cette taille : on essaie la suivante */ }
      }
      return null;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  // ------------------------------------------------------------------ Tableau nutritionnel (OCR)
  /** Prépare la photo : redimensionnement, niveaux de gris, contraste étiré. */
  /** Zone qui contient l'impression (le tableau) : on ignore les grands fonds vides autour. */
  function inkBox(img) {
    const W0 = img.naturalWidth || img.width, H0 = img.naturalHeight || img.height;
    const k = Math.min(1, 400 / Math.max(W0, H0));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(W0 * k)); c.height = Math.max(1, Math.round(H0 * k));
    const ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const d = ctx.getImageData(0, 0, c.width, c.height).data, W = c.width, H = c.height;
    const g = new Uint8Array(W * H);
    let mean = 0;
    for (let i = 0; i < g.length; i++) { g[i] = (d[i * 4] * 299 + d[i * 4 + 1] * 587 + d[i * 4 + 2] * 114) / 1000; mean += g[i]; }
    mean /= g.length;
    const thr = mean - 60, rows = new Uint16Array(H), cols = new Uint16Array(W);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (g[y * W + x] < thr) { rows[y]++; cols[x]++; }
    const first = (a) => a.findIndex((v) => v > 1), last = (a) => a.length - 1 - [...a].reverse().findIndex((v) => v > 1);
    const x0 = first(cols), y0 = first(rows);
    const full = { x: 0, y: 0, w: W0, h: H0 };
    if (x0 < 0 || y0 < 0) return full;
    const m = 12, x1 = last(cols), y1 = last(rows);
    const box = { x: Math.max(0, (x0 - m) / k), y: Math.max(0, (y0 - m) / k) };
    box.w = Math.min(W0, (x1 + m) / k) - box.x; box.h = Math.min(H0, (y1 + m) / k) - box.y;
    // Rien à gagner (photo déjà cadrée) ou zone trop petite pour être un tableau : image entière.
    if (box.w * box.h > W0 * H0 * 0.8 || box.w < W0 * 0.15 || box.h < H0 * 0.1) return full;
    return box;
  }

  /** Recadre, met à l'échelle (texte assez grand pour l'OCR) et passe en niveaux de gris contrastés. */
  function preprocess(img) {
    const b = inkBox(img);
    const scale = Math.min(2000 / Math.max(b.w, b.h), Math.max(1, 1600 / b.w));
    const c = document.createElement("canvas");
    c.width = Math.round(b.w * scale); c.height = Math.round(b.h * scale);
    const ctx = c.getContext("2d");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, b.x, b.y, b.w, b.h, 0, 0, c.width, c.height);
    const d = ctx.getImageData(0, 0, c.width, c.height);
    const px = d.data, hist = new Uint32Array(256);
    for (let i = 0; i < px.length; i += 4) {
      const g = (px[i] * 299 + px[i + 1] * 587 + px[i + 2] * 114) / 1000;
      px[i] = g; hist[g | 0]++;
    }
    const total = px.length / 4;
    let lo = 0, hi = 255, acc = 0;
    for (; lo < 255; lo++) { acc += hist[lo]; if (acc > total * 0.01) break; }
    acc = 0;
    for (; hi > 0; hi--) { acc += hist[hi]; if (acc > total * 0.01) break; }
    const span = Math.max(1, hi - lo);
    for (let i = 0; i < px.length; i += 4) {
      const v = Math.max(0, Math.min(255, ((px[i] - lo) * 255) / span));
      px[i] = px[i + 1] = px[i + 2] = v;
    }
    ctx.putImageData(d, 0, 0);
    return c;
  }

  /** Lit le texte d'une photo de tableau nutritionnel puis en extrait les valeurs. */
  async function readLabel(file, onProgress = () => {}) {
    onProgress(0.02, "Chargement du moteur de lecture…");
    await loadScript(VENDOR + "tesseract/tesseract.min.js");
    const { img, url } = await imageFromFile(file);
    const canvas = preprocess(img);
    URL.revokeObjectURL(url);
    const worker = await window.Tesseract.createWorker("fra", 1, {
      workerPath: VENDOR + "tesseract/worker.min.js",
      corePath: VENDOR + "tesseract/",
      langPath: VENDOR + "tesseract",
      workerBlobURL: false,
      logger: (m) => {
        if (m.status === "recognizing text") onProgress(0.35 + m.progress * 0.65, "Lecture du tableau…");
        else if (/loading|initializ/.test(m.status)) onProgress(0.05 + (m.progress || 0) * 0.3, "Préparation…");
      },
    });
    try {
      const { data } = await worker.recognize(canvas);
      onProgress(1, "Terminé");
      return { text: data.text, ...parseLabel(data.text) };
    } finally {
      worker.terminate();
    }
  }

  /** Extrait les valeurs « pour 100 g » d'un texte de tableau nutritionnel (français ou anglais). */
  function parseLabel(text) {
    const clean = String(text || "")
      .normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
      .replace(/(\d)\s*[,·]\s*(\d)/g, "$1.$2")       // 1,5 -> 1.5
      .replace(/(\d)\s+(\d{3})(?=\s*(kj|kcal|k?cal)\b)/g, "$1$2") // 2 252 kJ -> 2252 kJ
      .replace(/\b(k[ceo]{1,2}a?[l1i]?|koa)\b/g, "kcal")    // keal, koa… -> kcal
      .replace(/\bo(?=[.,]?\d)/g, "0")                 // o,5 -> 0,5 (O lu à la place de 0)
      .replace(/(\d)o\b/g, "$10")
      .replace(/[|]/g, " ");
    // « Glucides 10 g dont sucres 6 g » sur une seule ligne : on coupe à « dont ».
    const lines = clean.split(/\n+|\bdont\b|\bof which\b/).map((l) => l.trim()).filter(Boolean);
    const LABELS = [
      ["satures", /satur/],
      ["sucres", /sucre|sugar/],
      ["fibres", /fibre|fiber/],
      ["prot", /protei|protein/],
      ["sel", /\bsel\b|\bsalt\b/],
      ["sodium", /sodium/],
      ["gluc", /glucide|carbohydrate|hydrates? de carbone/],
      ["lip", /matieres? grasses|lipide|graisses|\bfat\b/],
      ["kcal", /energ|kcal|calori/],
    ];
    const NUM = /(<\s*)?(\d+(?:\.\d+)?)\s*(kcal|kj|mg|g)?/g;
    const values = {};
    let unit = /100\s*ml/.test(clean) ? "ml" : "g";

    // L'OCR lit souvent « 19,5g » comme « 19,59 » : le « g » collé devient un 9.
    // On retire ce 9 quand le contexte le trahit (autre valeur en g sur la ligne, toutes les
    // valeurs finissent par 9, deux décimales, ou entier impossible pour 100 g).
    const fixGlued = (nums) => {
      const hasUnit = nums.some((n) => n.u === "g" || n.u === "mg");
      const all9 = nums.length >= 2 && nums.every((n) => !n.u && /\d9$/.test(n.raw));
      return nums.map((n) => {
        if (n.u || !/\d9$/.test(n.raw)) return n;
        const [int, dec = ""] = n.raw.split(".");
        if (!(hasUnit || all9 || dec.length >= 2 || (!dec && int.length >= 3))) return n;
        const raw = n.raw.slice(0, -1).replace(/\.$/, "");
        return { ...n, raw, v: parseFloat(raw), u: "g" };
      });
    };
    const firstNumber = (line, key) => {
      let nums = [...line.matchAll(NUM)].map((m) => ({ raw: m[2], v: parseFloat(m[2]), u: m[3] || "", lt: !!m[1] }))
        .filter((n) => !(n.v === 100 && /100\s*(g|ml)/.test(line))); // ignore « pour 100 g »
      if (key !== "kcal") nums = fixGlued(nums);
      if (!nums.length) return null;
      if (key === "kcal") {
        const kc = nums.find((n) => n.u === "kcal");
        if (kc) return kc.v;
        const kj = nums.find((n) => n.u === "kj");
        if (kj) return Math.round(kj.v / 4.184);
        return nums[0].v > 900 ? Math.round(nums[0].v / 4.184) : nums[0].v; // un seul nombre : kJ probable s'il est grand
      }
      const n = nums.find((x) => x.u !== "kcal" && x.u !== "kj");
      if (!n) return null;
      return n.u === "mg" ? n.v / 1000 : n.v;
    };

    lines.forEach((line, i) => {
      for (const [key, re] of LABELS) {
        if (!re.test(line)) continue;
        if (key === "kcal" && values.kcal !== undefined) break;
        if (key === "gluc" && /sucre|sugar/.test(line)) continue;
        if (key === "lip" && /satur/.test(line)) continue;
        if (values[key] !== undefined) break;
        let v = firstNumber(line.replace(re, " "), key);
        // Énergie en kJ sur une ligne, kcal sur la suivante : on préfère les kcal.
        if (key === "kcal" && !/kcal/.test(line) && lines[i + 1] && /kcal/.test(lines[i + 1]) && !LABELS.slice(0, -1).some(([, r]) => r.test(lines[i + 1]))) {
          v = firstNumber(lines[i + 1], key) ?? v;
        }
        // Valeur parfois sur la ligne suivante (colonnes lues séparément)
        if (v === null && lines[i + 1] && !LABELS.some(([, r]) => r.test(lines[i + 1]))) v = firstNumber(lines[i + 1], key);
        if (v !== null && v < 5000) values[key] = v;
        break;
      }
    });
    if (values.sel === undefined && values.sodium !== undefined) values.sel = Math.round(values.sodium * 2.5 * 100) / 100;
    delete values.sodium;
    // Garde-fous : des valeurs pour 100 g ne peuvent pas dépasser 100 g
    // Une virgule perdue (« 19,5 » lu « 195 ») : on la remet si cela redonne une valeur possible.
    ["prot", "gluc", "sucres", "lip", "satures", "fibres", "sel"].forEach((k) => {
      if (values[k] > 100 && values[k] < 1000 && Number.isInteger(values[k])) values[k] = values[k] / 10;
      if (values[k] > 100) delete values[k];
    });
    if (values.sucres > (values.gluc ?? Infinity)) delete values.sucres;
    if (values.satures > (values.lip ?? Infinity)) delete values.satures;
    return { values, unit, found: Object.keys(values) };
  }

  window.NutriScan = { startCamera, decodeImage, readLabel, parseLabel, validEan, hasNative, cameraAvailable: () => !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) && window.isSecureContext };
})();
