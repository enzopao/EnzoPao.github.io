/* =========================================================================
   Rappels Nutrition (application Santé) dans le navigateur
   Aux heures choisies, si le repas (ou le nombre de pas) n'est pas encore noté :
   - un message dans la page, avec un bouton pour ajouter directement ;
   - une notification système si l'onglet est en arrière-plan et que
     l'utilisateur l'a autorisée.
   Chaque rappel ne s'affiche qu'une fois par jour (mémorisé dans le navigateur).
   Un rappel manqué de moins de 3 h est rattrapé au chargement de la page.
   ========================================================================= */
(() => {
  if (window.__cloudosReminders || !window.UI) return;
  window.__cloudosReminders = true;

  const { api, toast, esc } = UI;
  const KEY = "cloudos.nutrition.rappels";
  const CATCH_UP = 3 * 3600e3;
  const TEXT = {
    matin: ["Petit-déjeuner", "Pensez à noter votre petit-déjeuner."],
    midi: ["Déjeuner", "Pensez à noter votre déjeuner."],
    soir: ["Dîner", "Pensez à noter votre dîner."],
    grignotage: ["Encas", "Un encas aujourd'hui ? Notez-le pour garder un suivi juste."],
    pas: ["Nombre de pas", "Combien de pas aujourd'hui ? Notez-les avant la fin de la journée."],
  };
  let timers = [];

  const today = () => {
    const d = new Date();
    return new Date(d.getTime() - d.getTimezoneOffset() * 60e3).toISOString().slice(0, 10);
  };
  const link = (k) => `/demos/cloudos/v3/page/sante/#${k === "pas" ? "pas" : "ajout-" + k}`;

  function shown() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) || "{}");
      if (s.date === today() && Array.isArray(s.done)) return s;
    } catch (_) {}
    return { date: today(), done: [] };
  }
  function markShown(k) {
    const s = shown();
    if (!s.done.includes(k)) s.done.push(k);
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (_) {}
  }

  const status = () => api(`/api/nutrition/rappels?date=${today()}`, { silent: true });

  async function fire(k) {
    if (shown().done.includes(k)) return;
    let st;
    try { st = await status(); } catch (_) { return; }
    const r = st.reminders && st.reminders[k];
    if (!r || !r.on || (st.logged && st.logged[k])) return;
    markShown(k);
    const [title, body] = TEXT[k];

    const onNutrition = location.pathname === "/demos/cloudos/v3/page/sante/";
    const el = toast(body, "info", 15000);
    const msg = el && el.querySelector(".toast-msg");
    if (msg) {
      msg.innerHTML = `<strong>${esc(title)}</strong><br>${esc(body)}
        <a class="btn btn-sm btn-primary mt-2" href="${link(k)}">${k === "pas" ? "Saisir mes pas" : "Ajouter"}</a>`;
      if (onNutrition) msg.querySelector("a").addEventListener("click", () => el.querySelector("button").click());
    }

    if (st.browser && document.hidden && "Notification" in window && Notification.permission === "granted") {
      try {
        const n = new Notification(`CloudOS · ${title}`, { body, tag: `nutrition-${k}`, icon: "/demos/cloudos/v3/static/img/favicon.svg" });
        n.onclick = () => { window.focus(); location.href = link(k); n.close(); };
      } catch (_) { /* certains navigateurs mobiles exigent un service worker */ }
    }
  }

  async function schedule() {
    timers.forEach(clearTimeout);
    timers = [];
    let st;
    try { st = await status(); } catch (_) { return; }
    const now = Date.now(), done = shown().done;
    let late = 0;
    Object.entries(st.reminders || {}).forEach(([k, r]) => {
      if (!r.on || !TEXT[k] || done.includes(k) || (st.logged && st.logged[k])) return;
      const [h, m] = String(r.time).split(":").map(Number);
      const at = new Date(); at.setHours(h, m, 0, 0);
      const delay = at.getTime() - now;
      if (delay > 0) timers.push(setTimeout(() => fire(k), delay));
      else if (-delay < CATCH_UP) timers.push(setTimeout(() => fire(k), 2500 + 1200 * late++));
    });
    // Nouvelle journée : on recalcule juste après minuit.
    const midnight = new Date(); midnight.setHours(24, 0, 30, 0);
    timers.push(setTimeout(schedule, midnight.getTime() - now));
  }

  document.addEventListener("nutrition:reminders", schedule);
  // Un onglet resté ouvert longtemps en veille : on revérifie au retour.
  let lastCheck = Date.now();
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && Date.now() - lastCheck > 10 * 60e3) { lastCheck = Date.now(); schedule(); }
  });
  schedule();
})();
