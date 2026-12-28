/* =========================================================
   DÉMO STATIQUE D'AGENT-HOME
   ---------------------------------------------------------
   Remplace le serveur : chaque appel aux agents reçoit une
   réponse enregistrée sur une maison fictive (la famille
   Durand). Les dates sont recalées sur l'heure actuelle.
   Rien n'est envoyé sur internet, rien n'est enregistré
   dans le navigateur : recharger la page remet tout à zéro.
   ========================================================= */
(() => {
    const script = document.currentScript;
    const RACINE = new URL('.', script.src).pathname;             // /demos/agent-home/
    const VERSION = script.dataset.version;                       // v1, v2, v3 ou v4
    const BASE = `${RACINE}${VERSION}/`;
    const AGENTS = {
        monitoring: ['Réseau', 5001], supervision: ['Supervision', 5002], secu: ['Sécurité', 5050], incidents: ['Incidents', 5051],
        opti: ['Optimisation', 5000], mail: ['Mails', 5011], domotique: ['Maison', 5003],
    };
    const SIMULE = 'Démo : action simulée, rien n\'est envoyé.';

    /* ---------- Stockage en mémoire (rien n'est gardé dans le navigateur) ---------- */
    const memoire = (depart = {}) => {
        const m = new Map(Object.entries(depart));
        return {
            getItem: (k) => (m.has(String(k)) ? m.get(String(k)) : null), setItem: (k, v) => { m.set(String(k), String(v)); if (k === 'theme' && /^(dark|light)$/.test(v)) window.name = `demo-theme:${v}`; },
            removeItem: (k) => { m.delete(String(k)); }, clear: () => m.clear(), key: (i) => [...m.keys()][i] ?? null, get length() { return m.size; },
        };
    };
    // Le thème choisi suit d'une page à l'autre, dans l'onglet seulement (window.name, rien sur le disque)
    const demande = (/^(dark|light)$/.exec(new URLSearchParams(location.search).get('theme') || '') || [])[0];
    const suivi = /^demo-theme:(dark|light)$/.exec(window.name || '');
    const theme = demande || (suivi && suivi[1]) || 'light';
    if (demande) {
        window.name = `demo-theme:${demande}`;
        history.replaceState(history.state, '', location.pathname + location.hash);   // le choix est retenu : l'adresse redevient simple
    }
    for (const [nom, stock] of [['localStorage', memoire({ theme })], ['sessionStorage', memoire({ homelab_auth: 'true' })]]) {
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
            } else { localStorage.setItem('theme', t); racine.dataset.theme = t; }
        },
    };

    /* ---------- Recalage des dates ---------- */
    const p2 = (n) => String(n).padStart(2, '0');
    const JOURS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
    const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
    const ISO = /^(\d{4})-(\d{2})-(\d{2})([T ])(\d{2}):(\d{2})(?::(\d{2})(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?$/;
    const TEXTE = /\b(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})\b/g;
    const RFC = /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun), \d{1,2} \w{3} \d{4} \d{2}:\d{2}:\d{2} [+-]\d{4}$/;
    const FR = new RegExp(`(lun|mar|mer|jeu|ven|sam|dim)\\. (\\d{1,2}) (${MOIS.map((m) => m.replace('.', '\\.')).join('|')}) à (\\d{2}):(\\d{2})`, 'g');
    const HEURE = /(^|[^\w:./-])([01]\d|2[0-3]):([0-5]\d)(?![\w:])/g;
    const EPOCH = new Set(['generated_at', 'ts', 'fin_ts', '_capture_epoch']);
    const FUSEAU_CAPTURE = 60;                                    // minutes : captures faites à l'heure de Paris, en hiver

    function recaleur(capture, heuresLibres) {
        const ecart = Math.round((Date.now() - capture) / 60000) * 60000;
        // Heure sans fuseau de la capture -> heure locale du visiteur, décalée
        const local = (a, mo, j, h, mi, s = 0) => new Date(Date.UTC(a, mo - 1, j, h, mi, s) - FUSEAU_CAPTURE * 60000 + ecart);
        const jour = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
        const annee = new Date(capture).getFullYear();
        const texte = (s) => {
            const m = ISO.exec(s);
            if (m) {
                const [, a, mo, j, sep, h, mi, sec, frac, fuseau] = m;
                if (fuseau) return new Date(Date.parse(s.replace(' ', 'T')) + ecart).toISOString().replace('T', sep);
                const d = local(+a, +mo, +j, +h, +mi, +(sec || 0));
                return `${jour(d)}${sep}${p2(d.getHours())}:${p2(d.getMinutes())}${sec ? `:${p2(d.getSeconds())}` : ''}${frac || ''}`;
            }
            if (RFC.test(s)) return new Date(Date.parse(s) + ecart).toUTCString().replace('GMT', '+0000');
            let r = s.replace(TEXTE, (_, a, mo, j, h, mi, sec) => { const d = local(+a, +mo, +j, +h, +mi, +sec); return `${jour(d)} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`; });
            if (r.search(FR) >= 0) {
                r = r.replace(FR, (_, _j, j, mois, h, mi) => { const d = local(annee, MOIS.indexOf(mois) + 1, +j, +h, +mi); return `${JOURS[d.getDay()]} ${d.getDate()} ${MOIS[d.getMonth()]} à ${p2(d.getHours())}:${p2(d.getMinutes())}`; });
            } else if (heuresLibres) {
                r = r.replace(HEURE, (_, avant, h, mi) => { const d = local(2000, 1, 2, +h, +mi); return `${avant}${p2(d.getHours())}:${p2(d.getMinutes())}`; });
            }
            return r;
        };
        const tout = (o, cle = '') => {
            if (Array.isArray(o)) return cle === 'points' ? o.map((p) => (Array.isArray(p) && typeof p[0] === 'number' ? [p[0] + ecart / 1000, ...p.slice(1)] : p)) : o.map((v) => tout(v, cle));
            if (o && typeof o === 'object') return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, tout(v, k)]));
            if (typeof o === 'string') return texte(o);
            if (EPOCH.has(cle) && typeof o === 'number' && o > 1.6e9 && o < 2e9) return o + ecart / 1000;
            return o;
        };
        return tout;
    }

    /* ---------- Données : captures des agents, chargées à la demande ---------- */
    const vraiFetch = window.fetch.bind(window);
    const copie = (o) => JSON.parse(JSON.stringify(o));
    const fichiers = {}, cache = {};
    const brut = (nom) => (fichiers[nom] ||= vraiFetch(`${RACINE}donnees/${nom}.json`).then((r) => r.json()));
    async function agent(nom) {
        const minute = Math.floor(Date.now() / 60000);
        if (cache[nom]?.minute !== minute) {
            const b = await brut(nom);
            cache[nom] = { minute, d: recaleur(Date.parse(b._capture), nom === 'opti')(b) };
        }
        return cache[nom].d;
    }
    const statuts = {}, mails = {}, confirmations = {}, ports = {};

    function confirmer(o) {
        if (Array.isArray(o)) { o.forEach(confirmer); return o; }
        if (!o || typeof o !== 'object') return o;
        if ('question' in o && confirmations[o.id]) Object.assign(o, confirmations[o.id], { niveau_confirme: o.etat === 'active' ? o.niveau : o.pire });
        for (const k of Object.keys(o)) {
            if (k === 'pending' && Array.isArray(o[k])) o[k] = o[k].filter((x) => !(x && confirmations[x.id]));
            confirmer(o[k]);
        }
        if (typeof o.pending_count === 'number' && Array.isArray(o.pending)) o.pending_count = o.pending.length;
        if (typeof o.pending === 'number' && Array.isArray(o.alerts)) o.pending = o.alerts.filter((a) => a.question && a.confirmation == null).length;
        return o;
    }
    async function vue(nom) {
        const d = await agent(nom);
        return nom === 'monitoring' && Object.keys(confirmations).length ? confirmer(copie(d)) : d;
    }

    /* ---------- Mails : lu, favori, classé, supprimé pendant la visite ---------- */
    const s = (n) => (n > 1 ? 's' : '');
    const listeMails = (d) => d['/api/mails'].items.filter((m) => !mails[m.id]?.supprime).map((m) => ({ ...m, ...mails[m.id] }));
    function resumeMails(d) {
        const items = listeMails(d), date = (m) => m.received_iso || m.processed_at || '', tri = (l) => l.sort((a, b) => date(b).localeCompare(date(a)));
        const nonLus = items.filter((m) => !m.read), crit = nonLus.filter((m) => m.severity === 'critique').length, graves = nonLus.filter((m) => m.severity === 'grave').length;
        const choisis = tri([...nonLus]).slice(0, 12);
        if (choisis.length < 8) choisis.push(...tri(items.filter((m) => m.read)).slice(0, 8 - choisis.length));
        const niveau = crit ? 'bad' : graves ? 'warn' : 'ok', n = nonLus.length, imp = crit + graves;
        return { ...d['/api/summary'], status: { ok: 'À jour', warn: 'À traiter', bad: 'Critique' }[niveau], level: niveau,
            summary: n ? `${n} mail${s(n)} non lu${s(n)}${imp ? `, dont ${imp} important${s(imp)}` : ''}` : 'Aucun mail en attente',
            unread_count: n, important_count: imp, critical_count: crit,
            items: choisis.map((m) => ({ id: m.id, subject: m.subject || '(Sans objet)', preview: m.snippet || '', sender: m.from || (m.sender || '').split(' → ')[0],
                account: m.account_label || m.account, time: date(m), unread: !m.read, important: ['grave', 'critique'].includes(m.severity), severity: m.severity,
                category: m.category, flagged: !!m.flagged, folder: m.folder })) };
    }
    function statsMails(d) {
        const items = listeMails(d), st = copie(d['/api/stats']), nb = (f) => items.filter(f).length;
        for (const [g, v] of Object.entries(st.severities || {})) { v.count = nb((m) => m.severity === g); v.unread = nb((m) => m.severity === g && !m.read); }
        return Object.assign(st, { total: items.length, unread: nb((m) => !m.read), flagged: nb((m) => m.flagged), important_unread: nb((m) => !m.read && ['grave', 'critique'].includes(m.severity)) });
    }
    async function actionMails(corps, unSeul) {
        const d = await agent('mail'), connus = new Map(d['/api/mails'].items.map((m) => [m.id, m]));
        const ids = unSeul != null ? [unSeul] : corps.ids || (corps.id != null ? [corps.id] : []);
        const action = String(corps.action || '').toLowerCase(), valeur = corps.value !== false;
        const faits = ids.filter((i) => connus.has(i) && !mails[i]?.supprime), n = faits.length;
        if (!n) return [404, { ok: false, error: 'Mail introuvable.' }];
        const messages = {
            lu: `${n} mail${s(n)} marqué${s(n)} comme ${valeur ? '' : 'non '}lu${s(n)}.`,
            favori: `${n} mail${s(n)} ${valeur ? 'ajouté' : 'retiré'}${s(n)} ${valeur ? 'aux' : 'des'} favoris.`,
            classer: `${n} mail${s(n)} classé${s(n)} (démo : rien n'est déplacé).`, supprimer: `${n} mail${s(n)} retiré${s(n)} de la démo.`,
        };
        if (!messages[action]) return [400, { ok: false, error: 'Action inconnue.' }];
        for (const i of faits) {
            const e = (mails[i] ||= {});
            if (action === 'lu') e.read = valeur;
            if (action === 'favori') e.flagged = valeur;
            if (action === 'classer') e.folder = connus.get(i).category || 'Général';
            if (action === 'supprimer') e.supprime = true;
        }
        const actuels = new Map(listeMails(d).map((m) => [m.id, m]));
        const r = { ok: true, action, value: valeur, done: n, failed: 0, failed_ids: [], warning: null, message: messages[action],
            removed: faits.filter((i) => !actuels.has(i)), mails: faits.filter((i) => actuels.has(i)).map((i) => actuels.get(i)) };
        if (ids.length === 1 && !corps.ids) Object.assign(r, { id: faits[0], removed: !actuels.has(faits[0]), mail: actuels.get(faits[0]) || null });
        return [200, r];
    }

    /* ---------- Tableau de bord ---------- */
    async function synthese() {
        const instant = new Date().toISOString(), agents = {};
        await Promise.all(Object.entries(AGENTS).map(async ([nom, [label, port]], i) => {
            const data = nom === 'mail' ? resumeMails(await agent('mail')) : (await vue(nom))['/api/summary'];
            agents[nom] = { name: nom, label, port, ui: `${BASE}agent-${nom}/`, distant: '', online: true, latency_ms: 3 + (i * 7) % 11, error: null, data, checked_at: instant };
        }));
        const n = Object.keys(AGENTS).length;
        return { generated_at: instant, online: n, total: n, agents: Object.fromEntries(Object.keys(AGENTS).map((k) => [k, agents[k]])), statuts: { ...statuts } };
    }
    async function lireDashboard(reste) {
        if (reste === '/health') return [200, { agent: 'dashboard', ok: true, port: 5060, token_required: false }];
        if (reste === '/summary') return [200, await synthese()];
        const un = /^\/summary\/([a-z]+)$/.exec(reste);
        if (un && AGENTS[un[1]]) return [200, (await synthese()).agents[un[1]]];
        if (reste === '/statuts') return [200, { statuts, modes: ['daily', 'maintenance', 'eteint'] }];
        if (reste === '/agents') return [200, Object.fromEntries(Object.entries(AGENTS).map(([k, [label, port]]) => [k, { label, port }]))];
        if (reste === '/auth/etat') return [200, (await brut('dashboard')).auth_etat];
        if (reste === '/auth/appareils') { const b = await brut('dashboard'); return [200, recaleur(Date.parse(b._capture), false)({ appareils: b.appareils })]; }
        return [404, { error: 'Ressource introuvable.' }];
    }
    async function lireAgent(nom, reste, requete) {
        const d = await vue(nom);
        if (nom === 'mail') {
            if (reste === '/mails') return [200, { ...d['/api/mails'], items: listeMails(d) }];
            if (reste === '/summary') return [200, resumeMails(d)];
            if (reste === '/stats') return [200, statsMails(d)];
        }
        requete.delete('_');
        for (const cle of [`/api${reste}?${requete}`, `/api${reste}`]) if (cle in d) return [200, d[cle]];
        return [404, { error: 'Ressource introuvable (non enregistrée pour la démo).' }];
    }
    async function ecrire(chemin, corps) {
        if (chemin === '/api-dashboard/statuts') {
            const { agent: nom, mode } = corps, note = String(corps.note || '').split(/\s+/).join(' ').trim().slice(0, 200);
            if (!AGENTS[nom] || !['daily', 'maintenance', 'eteint'].includes(mode)) return [400, { ok: false, error: 'Agent ou statut inconnu.' }];
            if (mode === 'maintenance' && !note) return [400, { ok: false, error: 'Dis ce que tu fais pendant cette maintenance.' }];
            if (mode === 'daily') delete statuts[nom]; else statuts[nom] = { mode, note, depuis: new Date().toISOString() };
            const l = AGENTS[nom][0];
            return [200, { ok: true, statuts, message: { daily: `${l} repasse en Daily : ses alertes comptent de nouveau.`, maintenance: `${l} en maintenance : ses alertes sont mises de côté.`, eteint: `${l} éteint : plus d'alerte ni de « hors ligne » pour cet agent.` }[mode] }];
        }
        const m = /^\/api-mail\/mails\/(\d+)\/(action|read)$/.exec(chemin);
        if (m || chemin === '/api-dashboard/mail/action' || chemin === '/api-mail/mails/action') {
            return actionMails(m?.[2] === 'read' ? { action: 'lu', value: corps.read !== false } : corps, m ? +m[1] : null);
        }
        if (chemin === '/api-mail/mails/read_all') {
            const ids = listeMails(await agent('mail')).filter((x) => !x.read).map((x) => x.id), n = ids.length;
            if (n) await actionMails({ ids, action: 'lu' });
            return [200, { ok: true, updated: n, warning: null, message: `${n} mail${s(n)} marqué${s(n)} comme lu${s(n)}.` }];
        }
        const a = /^\/api-monitoring\/alertes\/(\d+)\/confirmation$/.exec(chemin);
        if (a || chemin === '/api-dashboard/monitoring/alerte') {
            const id = a ? +a[1] : corps.id, alerte = (await agent('monitoring'))['/api/alertes'].alerts.find((x) => x.id === id);
            if (typeof corps.volontaire !== 'boolean') return [400, { ok: false, error: 'Réponse attendue : « volontaire » à true ou false.' }];
            if (!alerte?.question) return [404, { ok: false, error: 'Alerte introuvable ou sans question.' }];
            confirmations[id] = { confirmation: corps.volontaire ? 'volontaire' : 'involontaire', note: String(corps.note || '').slice(0, 200), confirmee_le: new Date().toISOString() };
            const nom = alerte.hostname || 'le serveur';
            return [200, { ok: true, alert: (await vue('monitoring'))['/api/alertes'].alerts.find((x) => x.id === id),
                message: corps.volontaire ? `Noté : coupure volontaire de ${nom}. Il n'est plus compté comme une panne jusqu'à son retour.` : `Noté : panne de ${nom}. L'alerte reste active jusqu'à son retour.` }];
        }
        if (chemin === '/api-dashboard/auth/deconnexion') return [200, { ok: true, message: 'Démo : la session reste ouverte.' }];
        return [200, { ok: true, status: 'ok', message: SIMULE }];
    }

    /* ---------- Première version (v1) : une seule page et une API « homelab » ---------- */
    const alea = (base, ampleur) => Math.max(1, Math.min(99, Math.round(base + (Math.random() - 0.5) * ampleur)));
    const v1 = {
        materiel: [
            { name: 'Serveur Debian', type: 'server', ip: '127.0.0.1', is_online: true, stats: () => ({ cpu: alea(14, 12), ram: alea(38, 3), disk: 41, temp: alea(46, 4) }) },
            { name: 'NAS', type: 'server', ip: '192.168.10.20', is_online: true, stats: () => ({ cpu: alea(8, 6), ram: alea(52, 3), disk: 88, temp: alea(39, 3) }) },
            { name: 'PC de Thomas', type: 'pc', ip: '192.168.10.45', is_online: true, stats: () => ({ cpu: alea(27, 22), gpu: alea(34, 26), ram: alea(61, 6), disk: 57, temp: alea(58, 7) }) },
            { name: 'Imprimante', type: 'printer', ip: '192.168.10.62', is_online: true, stats: () => ({ ink_c: 72, ink_m: 48, ink_y: 63, ink_k: 21 }) },
        ],
        services: [
            ['nginx.service', 'Serveur web et reverse proxy', true], ['docker.service', 'Conteneurs', true], ['tailscaled.service', 'VPN Tailscale', true],
            ['ssh.service', 'Accès distant', true], ['jellyfin.service', 'Vidéothèque familiale', true], ['fail2ban.service', 'Protection contre la force brute', false],
        ].map(([name, description, ok]) => ({ name, description, status: ok ? 'active' : 'failed', is_active: ok })),
        appareils: [
            ['Livebox', 1, 'online', false], ['homelab', 10, 'online', false], ['NAS', 20, 'online', true], ['PC de Thomas', 45, 'online', true], ['MacBook de Camille', 41, 'online', false],
            ['iPhone de Thomas', 52, 'online', false], ['Console de Hugo', 76, 'online', false], ['TV Séjour', 60, 'online', false], ['Imprimante', 62, 'online', false],
            ['PC de Léa', 40, 'offline', true], ['Switch bureau', 3, 'offline', false], ['Répéteur Wi-Fi', 2, 'offline', false],
        ].map(([name, n, status, favorite]) => ({ name, ip: `192.168.10.${n}`, mac: `02:00:5E:10:00:${n.toString(16).padStart(2, '0').toUpperCase()}`, status, favorite })),
    };
    function homelab(chemin, corps) {
        switch (chemin) {
            case 'auth': return [200, { status: 'success' }];
            case 'monitoring': return [200, { hardware: v1.materiel.map((m) => ({ ...m, stats: m.stats() })) }];
            case 'services': return [200, { services: v1.services }];
            case 'devices': case 'scan': return [200, { devices: v1.appareils }];
            case 'services/add': v1.services.push({ name: corps.name, description: corps.description, status: 'active', is_active: true }); break;
            case 'services/remove': v1.services = v1.services.filter((x) => x.name !== corps.name); break;
            case 'monitoring/add': v1.materiel.push({ name: corps.name, ip: corps.ip, type: corps.type, is_online: true, stats: () => ({ cpu: '--', gpu: '--', ram: '--', disk: '--', temp: '--' }) }); break;
            case 'monitoring/remove': v1.materiel = v1.materiel.filter((x) => x.ip !== corps.ip); break;
            case 'rename': case 'favorite': { const a = v1.appareils.find((x) => x.mac === corps.mac); if (a) Object.assign(a, corps.name ? { name: corps.name } : { favorite: corps.favorite }); break; }
            case 'service/logs': {
                const sv = v1.services.find((x) => x.name === corps.service), t = new Date(Date.now() - 6 * 3600e3), h = (d) => `${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
                return [200, { logs: `● ${sv?.name} - ${sv?.description}\n     Loaded: loaded (/lib/systemd/system/${sv?.name}; enabled; preset: enabled)\n     Active: ${sv?.is_active ? 'active (running)' : 'failed (Result: exit-code)'} since ${h(t)}; 6h ago\n   Main PID: ${sv?.is_active ? 842 : '1311 (code=exited, status=255/EXCEPTION)'}\n\n${h(t)} homelab systemd[1]: ${sv?.is_active ? `Started ${sv?.name}` : `${sv?.name}: Main process exited, code=exited`}\n\nDémo : journal inventé.` }];
            }
            default:
        }
        return [200, { status: 'success' }];
    }
    const meteo = (url) => {
        if (url.hostname.startsWith('geocoding')) return { results: [{ latitude: 45.76, longitude: 4.84, name: 'Lyon' }] };
        if (url.hostname.startsWith('air-quality')) return { current: { european_aqi: 32 } };
        return { current: { temperature_2m: 7.4, apparent_temperature: 4.8, wind_speed_10m: 11.2, weather_code: 2 }, daily: { temperature_2m_max: [9.6], temperature_2m_min: [1.9] } };
    };

    /* ---------- fetch : tout ce qui visait un agent reçoit une réponse enregistrée ---------- */
    const json = ([status, corps]) => (typeof corps === 'string'
        ? new Response(corps, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
        : new Response(JSON.stringify(corps), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } }));
    const attendre = (ms) => new Promise((r) => { setTimeout(r, ms); });
    const image = (id) => vraiFetch(`${RACINE}images/camera-${String(id).split('-')[0].replace(/\D/g, '')}.jpg`);

    window.fetch = async (entree, options = {}) => {
        const url = new URL(typeof entree === 'string' || entree instanceof URL ? entree : entree.url, location.href);
        const methode = (options.method || entree.method || 'GET').toUpperCase(), chemin = decodeURIComponent(url.pathname);
        let corps = {};
        if (methode !== 'GET' && typeof options.body === 'string') { try { corps = JSON.parse(options.body) || {}; } catch (e) { /* corps vide */ } }
        if (url.origin !== location.origin) {
            return /(^|\.)open-meteo\.com$/.test(url.hostname) ? json([200, meteo(url)]) : json([503, { error: 'Démo : aucun accès à internet.' }]);
        }
        const h = /^\/homelab\/api\/(.+)$/.exec(chemin);
        if (h) { await attendre(h[1] === 'scan' ? 900 : 60); return json(homelab(h[1], corps)); }
        const m = /^\/api-([a-z]+)(\/.*)$/.exec(chemin);
        if (!m || (m[1] !== 'dashboard' && !AGENTS[m[1]])) return chemin.startsWith(RACINE) ? vraiFetch(entree, options) : json([404, { error: 'Ressource introuvable.' }]);
        const [, nom, reste] = m;
        if (methode !== 'GET' && methode !== 'HEAD') { await attendre(180); return json(await ecrire(chemin, corps)); }
        if (nom === 'dashboard' && reste === '/maison3d.js') return vraiFetch(`${RACINE}${VERSION}/maison3d.js`);
        const cam = nom === 'dashboard' ? /^\/domotique\/(?:cameras\/(\d+)\/image|captures\/([^/]+))$/.exec(reste)
            : nom === 'domotique' ? /^\/(?:(?:cameras|appareils)\/(\d+)\/(?:image|snapshot|capture)|captures\/([^/]+))$/.exec(reste) : null;
        if (cam) return image(cam[1] || cam[2]);
        return json(await (nom === 'dashboard' ? lireDashboard(reste) : lireAgent(nom, reste, url.searchParams)));
    };

    /* ---------- Démo ouverte seule (hors du portfolio) : petit repère avec retour ---------- */
    document.addEventListener('DOMContentLoaded', () => {
        if (window.top === window) {
            const a = document.createElement('a');
            a.href = `/projets/versions.html#agent-home/${VERSION}`;
            a.textContent = 'Démo · données inventées';
            a.style.cssText = 'position:fixed;left:50%;bottom:12px;transform:translateX(-50%);z-index:99999;padding:7px 13px;border-radius:999px;background:#111827e6;color:#fff;font:600 12px/1.2 system-ui,sans-serif;text-decoration:none;white-space:nowrap;box-shadow:0 4px 18px #0006;border:1px solid #ffffff2e';
            document.body.append(a);
        }
    });
})();
