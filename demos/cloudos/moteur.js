/* =========================================================
   DÉMO STATIQUE DE CLOUDOS
   ---------------------------------------------------------
   Remplace le serveur : chaque appel reçoit une réponse
   enregistrée sur une famille fictive (Alex, Camille, Léa,
   Lucas). L'horloge est figée au jour de la capture.
   Rien n'est envoyé sur internet, rien n'est enregistré
   dans le navigateur : recharger la page remet tout à zéro.
   ========================================================= */
(() => {
    const script = document.currentScript;
    const RACINE = new URL('.', script.src).pathname;             // /demos/cloudos/
    const VERSION = script.dataset.version;                       // v1, v2 ou v3
    const BASE = `${RACINE}${VERSION}/`;
    const DEPART = Number(script.dataset.maintenant);
    const DEMO = 'Démo : cette action a besoin du vrai serveur, elle est désactivée ici.';

    /* ---------- Horloge figée au jour de la capture ---------- */
    const VraieDate = Date;
    const ecart = DEPART - VraieDate.now();
    const maintenant = () => VraieDate.now() + ecart;
    window.Date = new Proxy(VraieDate, {
        construct: (cible, args, nouveau) => Reflect.construct(cible, args.length ? args : [maintenant()], nouveau === window.Date ? cible : nouveau),
        apply: () => new VraieDate(maintenant()).toString(),
        get: (cible, cle) => (cle === 'now' ? maintenant : Reflect.get(cible, cle)),
    });

    /* ---------- Stockage en mémoire (seul le thème suit d'une page à l'autre, dans l'onglet) ---------- */
    const demande = (/^(dark|light)$/.exec(new URLSearchParams(location.search).get('theme') || '') || [])[0];
    const suivi = /^demo-theme:(dark|light)$/.exec(window.name || '');
    const theme = demande || (suivi && suivi[1]) || 'light';
    const memoire = (depart = {}) => {
        const m = new Map(Object.entries(depart));
        return {
            getItem: (k) => (m.has(String(k)) ? m.get(String(k)) : null),
            setItem: (k, v) => { m.set(String(k), String(v)); if (k === 'cloudos_theme') window.name = `demo-theme:${v}`; },
            removeItem: (k) => { m.delete(String(k)); }, clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; },
        };
    };
    if (demande) {
        window.name = `demo-theme:${demande}`;
        history.replaceState(history.state, '', location.pathname + location.hash);   // le choix est retenu : l'adresse redevient simple
    }
    for (const [nom, stock] of [['localStorage', memoire({ cloudos_theme: theme, weather_city: 'Lyon' })], ['sessionStorage', memoire()]]) {
        try { Object.defineProperty(window, nom, { configurable: true, get: () => stock }); } catch (e) { /* navigateur ancien */ }
    }

    // Les deux thèmes sont déclarés au navigateur : sans cela, Safari assombrit lui-même les pages claires
    const schema = document.createElement('style');
    schema.textContent = ':root{color-scheme:only light}:root[data-theme="light"]{color-scheme:only light!important}:root[data-theme="dark"]{color-scheme:dark!important}';
    document.head.prepend(schema);

    /* ---------- Choix clair / sombre fait dans la visionneuse du portfolio ---------- */
    const racine = document.documentElement;
    const medias = [];                                            // règles « prefers-color-scheme » des toutes premières pages
    const bouton = () => document.querySelector('#bTheme, [data-theme-toggle]');
    const reglerMedias = (t) => medias.forEach(([regle, sombre]) => { regle.media.mediaText = sombre === (t === 'dark') ? 'all' : 'not all'; });
    document.addEventListener('DOMContentLoaded', () => {
        for (const feuille of document.styleSheets) {
            try {
                for (const r of feuille.cssRules) if (r.media && /prefers-color-scheme/.test(r.media.mediaText)) medias.push([r, /dark/.test(r.media.mediaText)]);
            } catch (e) { /* feuille illisible : ignorée */ }
        }
        reglerMedias(theme);
    });
    window.demoTheme = {
        // Certaines des premières pages n'ont jamais eu de thème clair
        deux: () => Boolean(racine.dataset.theme || medias.length),
        choisir(t) {
            window.name = `demo-theme:${t}`;
            reglerMedias(t);
            if (!racine.dataset.theme || racine.dataset.theme === t) return;
            const b = bouton();
            if (b) {                                              // le vrai bouton de la page : graphiques et maquette 3D suivent
                Object.defineProperty(document, 'startViewTransition', { configurable: true, value: undefined });
                b.click();                                        // sans animation : le changement est immédiat
                delete document.startViewTransition;
            } else { localStorage.setItem('cloudos_theme', t); racine.dataset.theme = t; }
        },
    };

    /* ---------- Première version : saisie neutralisée ----------
       Ses pages affichaient le texte saisi sans le filtrer. Ici, il est lu sans chevrons ni guillemets :
       il ne peut pas devenir du code. Les versions suivantes filtrent elles-mêmes. */
    if (VERSION === 'v1') {
        const remplace = { '<': '‹', '>': '›', '"': '”' };
        const propre = (s) => (typeof s === 'string' ? s.replace(/^\s*javascript:/i, '').replace(/[<>"]/g, (c) => remplace[c]) : s);
        for (const Champ of [HTMLInputElement, HTMLTextAreaElement]) {
            const d = Object.getOwnPropertyDescriptor(Champ.prototype, 'value');
            Object.defineProperty(Champ.prototype, 'value', { ...d, get() { return this.type === 'hidden' ? d.get.call(this) : propre(d.get.call(this)); } });
        }
        const demander = window.prompt.bind(window);
        window.prompt = (...args) => propre(demander(...args));
    }

    /* ---------- Réponses ---------- */
    const vraiFetch = window.fetch.bind(window);
    let donnees = null;
    const charger = () => (donnees ||= vraiFetch(`${BASE}donnees.json`).then((r) => r.json()));
    const json = (corps, status = 200) => new Response(JSON.stringify(corps), { status, headers: { 'Content-Type': 'application/json' } });
    const refus = () => json({ statut: 'erreur', erreur: DEMO, message: DEMO }, 400);
    const ok = (plus = {}) => json({ statut: 'succes', ...plus });
    const FICHIERS = { 'plage.jpg': 'plage.svg', 'randonnee.jpg': 'randonnee.svg', 'sapin.jpg': 'sapin.svg', 'Notes serveur.md': 'notes-serveur.txt', 'Liste de courses.txt': 'liste-de-courses.txt', 'Playlist.m3u': 'playlist.m3u' };
    window.demoFichier = (chemin) => { const nom = String(chemin).split('/').pop(); return `${RACINE}fichiers/${FICHIERS[nom] || 'document.html'}`; };
    const REPONSE_IA = 'Vous êtes dans la **démo** : aucun modèle ne tourne derrière cette page.\n\nSur le vrai CloudOS, la question part vers le modèle choisi (Ollama sur le serveur de la maison) et la réponse s\'affiche ici, avec le code mis en couleur :\n\n```python\nprint("Bonjour depuis CloudOS")\n```';
    let coffre = null;

    async function repondre(url, methode, corps) {
        const d = await charger();
        const chemin = decodeURIComponent(url.pathname);
        if (methode === 'GET') {
            const complet = `GET ${chemin}${decodeURIComponent(url.search)}`;
            const cle = [complet, `GET ${chemin}`].find((k) => k in d);
            if (cle) return json(d[cle]);
            if (chemin.startsWith('/api/nutrition/product/')) return json({ product: null });
            return refus();
        }
        if (chemin === '/' || /^\/api\/auth\/(2fa\/verify|fast_login)$/.test(chemin)) {
            const r = ok({ redirect: BASE, url: BASE });
            Object.defineProperty(r, 'url', { value: `${location.origin}${BASE}#/accueil` });    // la V1 lit l'adresse finale
            return r;
        }
        if (chemin === '/api/cloud/list') {
            const cle = `POST /api/cloud/list ${corps.path || ''}`;
            return cle in d ? json(d[cle]) : json({ items: [], max_bytes: 10737418240, used_bytes: 11490304 });
        }
        if (chemin === '/api/passwords/list') { coffre ||= structuredClone(d['POST /api/passwords/list'].vault); return ok({ vault: coffre, migrated: false }); }
        if (chemin === '/api/passwords/add' && coffre) {
            const { pin, ...fiche } = corps; const i = coffre.findIndex((f) => String(f.id) === String(fiche.id));
            if (i >= 0) coffre[i] = { ...coffre[i], ...fiche }; else coffre.push({ ...fiche, id: maintenant() });
            return ok();
        }
        if (chemin === '/api/passwords/delete' && coffre) { coffre = coffre.filter((f) => String(f.id) !== String(corps.id)); return ok(); }
        if (chemin === '/api/ai/chat') return ok({ chat_id: corps.chat_id || 'demo', reponse: REPONSE_IA, response: REPONSE_IA, reply: REPONSE_IA });
        if (chemin === '/api/cinema/saga-posters') return ok({ posters: [], names: [] });
        if (`POST ${chemin}` in d) return json(d[`POST ${chemin}`]);
        // Enregistrements faits par la page elle-même : acceptés, mais seulement en mémoire
        if (/^\/api\/(finance|sport|nutrition|cinema)\/save$|^\/api\/cloud\/(unlock|lock|verify_password)$|^\/api\/sante\/encourager$|^\/api\/ai\/delete$/.test(chemin)) return ok();
        return refus();
    }

    window.fetch = async (entree, options = {}) => {
        const url = new URL(entree instanceof Request ? entree.url : entree, location.href);
        if (url.origin !== location.origin) {                      // la météo est la seule donnée externe de l'accueil
            if (url.hostname === 'wttr.in') return json((await charger()).meteo);
            throw new TypeError('Démo : appel externe bloqué');
        }
        const methode = (options.method || 'GET').toUpperCase();
        if (methode === 'GET' && url.pathname.startsWith(RACINE)) return vraiFetch(entree, options);
        let corps = {};
        if (options.body instanceof FormData) corps = Object.fromEntries(options.body.entries());
        else { try { corps = JSON.parse(options.body || '{}'); } catch (e) { corps = {}; } }
        await new Promise((fini) => setTimeout(fini, 120));
        return repondre(url, methode, corps);
    };
    // Ni caméra, ni notification, ni installation : la démo ne demande aucune autorisation
    const interdit = () => Promise.reject(new DOMException(DEMO, 'NotAllowedError'));
    try { if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = interdit; } catch (e) { /* rien */ }
    try { if (window.Notification) Notification.requestPermission = () => Promise.resolve('denied'); } catch (e) { /* rien */ }
    try { Object.defineProperty(navigator, 'serviceWorker', { configurable: true, get: () => undefined }); } catch (e) { /* rien */ }

    /* ---------- Liens et formulaires qui demandent le vrai serveur ---------- */
    const prevenir = () => (window.UI && UI.toast ? UI.toast(DEMO, 'info') : alert(DEMO));
    window.demoPrevenir = prevenir;
    document.addEventListener('click', (e) => {
        const a = e.target.closest && e.target.closest('a[href]');
        if (!a || a.getAttribute('href').startsWith('#') || /^(blob|data|javascript):/.test(a.href)) return;
        const url = new URL(a.href);
        if (url.origin !== location.origin || !url.pathname.startsWith(RACINE)) {
            if (a.dataset.demoRetour !== undefined) return;
            e.preventDefault(); e.stopPropagation(); prevenir();
        }
    }, true);
    document.addEventListener('submit', (e) => { if (!e.defaultPrevented) { e.preventDefault(); prevenir(); } });

    /* ---------- Repères de la démo ---------- */
    document.addEventListener('DOMContentLoaded', () => {
        const code = document.querySelector('.lock-card .pin-inputs, #lock-screen .pin-inputs, #lock-screen .pin-container, #lock-screen input');
        if (/\/(passwords|cloud)\/$/.test(location.pathname) && code) {
            const p = document.createElement('p');
            p.textContent = 'Démo : tapez 4 chiffres au hasard.';
            p.style.cssText = 'margin:14px 0 0;text-align:center;font-size:13px;opacity:.75';
            (code.matches('input') ? code.parentElement : code).after(p);
        }
        if (window.top === window) {
            const a = document.createElement('a');
            a.href = `/projets/versions.html#cloudos/${VERSION}`; a.dataset.demoRetour = '';
            a.textContent = 'Démo · données inventées';
            a.style.cssText = 'position:fixed;left:50%;bottom:12px;transform:translateX(-50%);z-index:99999;padding:7px 13px;border-radius:999px;background:#111827e6;color:#fff;font:600 12px/1.2 system-ui,sans-serif;text-decoration:none;white-space:nowrap;box-shadow:0 4px 18px #0006;border:1px solid #ffffff2e';
            document.body.append(a);
        }
    });
})();
