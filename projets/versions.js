/* =========================================================
   VERSIONS CONSULTABLES
   ---------------------------------------------------------
   Adresse : /projets/versions.html#<projet>/<version>[/page]
   Pour ajouter une version : déposer ses pages dans
   /demos/<projet>/<version>/ puis l'ajouter ci-dessous.
   ========================================================= */
(() => {
    const AGENTS = [['', 'Accueil'], ['agent-monitoring/', 'Réseau'], ['agent-supervision/', 'Supervision'], ['agent-secu/', 'Sécurité'], ['agent-domotique/', 'Maison'], ['agent-mail/', 'Mails'], ['agent-opti/', 'Trajets']];
    const PROJETS = {
        'agent-home': {
            nom: 'agent-home', icone: 'fa-robot', theme: 'theme-fuchsia', fiche: '/projets/agent-home.html', defaut: 'v4',
            versions: {
                v1: { titre: 'Premier panneau', date: '3 déc. 2026', resume: 'une seule page : météo, état du serveur et réveil des machines autour d\'une orbe animée.', pages: [] },
                v2: { titre: 'Sept agents', date: 'mi-déc. 2026', resume: 'un service par rôle, une page par agent et un tableau de bord qui réunit leurs synthèses.', pages: AGENTS },
                v3: { titre: 'Liquid Glass', date: '21 déc. 2026', resume: 'menu latéral, panneaux de verre dépoli et tuile de date sur toutes les pages.', pages: AGENTS },
                v4: { titre: 'Maison en 3D', date: '24 déc. 2026', resume: 'la maquette de la maison devient l\'accueil, avec les appareils dans leur pièce et le design « bleu plan ».', pages: AGENTS },
            },
        },
        cloudos: {
            nom: 'CloudOS', icone: 'fa-cloud', theme: '', fiche: '/projets/cloudos.html', defaut: 'v3',
            versions: {
                v1: { titre: 'Première version', date: '3 déc. 2026', resume: 'des pages indépendantes, chacune avec son propre style.', pages: [['', 'Accueil'], ['page/finance/', 'Finances'], ['page/cinema/', 'CinéVerse'], ['page/sport/', 'Fitness'], ['page/pari/', 'Paris'], ['admin/', 'Administration'], ['connexion/', 'Connexion']] },
                v2: { titre: 'Refonte 2.2', date: '15 déc. 2026', resume: 'une seule interface pour onze applications, en thème clair ou sombre.', pages: [['', 'Accueil'], ['page/finance/', 'Finances'], ['page/cinema/', 'CinéVerse'], ['page/nutrition/', 'Nutrition'], ['page/pari/', 'Paris'], ['admin/', 'Administration'], ['connexion/', 'Connexion']] },
                v3: { titre: 'Version 2.6', date: '28 déc. 2026', resume: 'Santé réunit nutrition et sport, Cote suit la valeur des objets, les paris passent aux vrais matchs.', pages: [['', 'Accueil'], ['page/sante/', 'Santé'], ['page/cote/', 'Cote'], ['page/pari/', 'Paris'], ['page/cinema/', 'CinéVerse'], ['admin/', 'Administration'], ['connexion/', 'Connexion']] },
            },
        },
    };

    const $ = (id) => document.getElementById(id);
    const cadre = $('v-demo');
    const scene = document.querySelector('.v-scene');
    let courant = null;                                             // { projet, version, page }

    /* ---------- Thème clair / sombre, commun à la visionneuse et à la démo ----------
       Au départ : le réglage de l'appareil. Le choix reste dans l'onglet (window.name), rien n'est enregistré. */
    const racine = document.documentElement;
    const appareil = matchMedia('(prefers-color-scheme: dark)');
    const theme = () => racine.dataset.theme;
    const demo = () => { try { return cadre.contentWindow.demoTheme || null; } catch (e) { return null; } };
    const seule = (chemin) => { $('v-seule').href = `${chemin}?theme=${theme()}`; };
    const signaler = () => { const d = demo(); $('v-fixe').hidden = theme() === 'dark' || !d || d.deux(); };
    function habiller(t) {
        racine.dataset.theme = t;
        document.querySelector('meta[name="theme-color"]').content = t === 'dark' ? '#020617' : '#ffffff';
        document.querySelectorAll('[data-choix]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.choix === t)));
        cadre.name = `demo-theme:${t}`;
        seule(new URL($('v-seule').href).pathname);
        signaler();
    }
    function choisir(t) {
        habiller(t);
        const d = demo();
        if (d) d.choisir(t);
    }
    document.querySelectorAll('[data-choix]').forEach((b) => b.addEventListener('click', () => {
        window.name = `demo-theme:${b.dataset.choix}`;
        choisir(b.dataset.choix);
    }));
    appareil.addEventListener('change', () => { if (!/^demo-theme:/.test(window.name)) choisir(appareil.matches ? 'dark' : 'light'); });
    // Bouton de thème de la démo elle-même : la visionneuse suit
    const suivre = new MutationObserver(([m]) => {
        const t = m.target.dataset.theme;
        if (m.target.ownerDocument !== cadre.contentDocument || !/^(dark|light)$/.test(t) || t === theme()) return;
        window.name = `demo-theme:${t}`;
        habiller(t);
    });

    const lire = () => {
        const [p, v, ...reste] = decodeURIComponent(location.hash.slice(1)).split('/');
        const projet = Object.hasOwn(PROJETS, p) ? p : 'agent-home';
        const { versions, defaut } = PROJETS[projet];
        const version = Object.hasOwn(versions, v) ? v : defaut;
        const voulue = reste.filter(Boolean).join('/');
        // Seules les pages connues sont ouvertes : l'adresse ne peut pas charger autre chose dans le cadre
        const page = versions[version].pages.map(([chemin]) => chemin).find((c) => c.replace(/\/$/, '') === voulue) || '';
        return { projet, version, page };
    };
    const adresse = ({ projet, version, page }) => `/demos/${projet}/${version}/${page}`;
    const ancre = (projet, version, page = '') => `#${projet}/${version}${page ? `/${page.replace(/\/$/, '')}` : ''}`;

    const lien = (href, actif, ...contenu) => {
        const a = document.createElement('a');
        a.href = href;
        if (actif) a.setAttribute('aria-current', 'true');
        a.append(...contenu);
        return a;
    };
    const marquerPage = (page) => {
        [...$('v-pages').children].forEach((a) => {
            if (a.dataset.page === page) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
        });
    };

    function afficher() {
        const c = lire();
        const p = PROJETS[c.projet];
        const v = p.versions[c.version];
        document.title = `${p.nom} ${c.version.toUpperCase()} · ${v.titre} | Versions consultables`;
        document.body.classList.toggle('theme-fuchsia', p.theme === 'theme-fuchsia');
        $('v-retour').href = p.fiche;
        $('v-icone').className = `fas ${p.icone}`;
        $('v-projet').textContent = p.nom;
        $('v-nom').textContent = v.titre;
        $('v-date').textContent = v.date;
        $('v-resume').textContent = v.resume;
        seule(adresse(c));
        $('v-fixe').hidden = true;
        cadre.title = `Démo interactive : ${p.nom}, ${v.titre}`;

        $('v-onglets').replaceChildren(...Object.entries(p.versions).map(([id, x]) => {
            const n = document.createElement('span');
            n.textContent = id.toUpperCase();
            return lien(ancre(c.projet, id), id === c.version, n, x.titre);
        }));
        $('v-onglets').querySelector('[aria-current]').scrollIntoView({ block: 'nearest', inline: 'center' });
        $('v-pages').hidden = v.pages.length < 2;
        $('v-pages').replaceChildren(...v.pages.map(([chemin, nom]) => {
            const a = lien(ancre(c.projet, c.version, chemin), chemin === c.page, nom);
            a.dataset.page = chemin;
            return a;
        }));

        courant = c;
        $('v-attente').classList.remove('fini');
        // replace : le bouton « précédent » du navigateur suit les versions, pas les chargements du cadre
        if (cadre.contentWindow && cadre.src) cadre.contentWindow.location.replace(adresse(c)); else cadre.src = adresse(c);
    }

    // Quand on navigue dans la démo elle-même, le raccourci actif suit
    cadre.addEventListener('load', () => {
        $('v-attente').classList.add('fini');
        if (!courant) return;
        try {
            const chemin = cadre.contentWindow.location.pathname;
            suivre.disconnect();
            suivre.observe(cadre.contentDocument.documentElement, { attributeFilter: ['data-theme'] });
            const d = demo();
            if (d) d.choisir(theme());                             // choix changé pendant le chargement
            signaler();
            const base = `/demos/${courant.projet}/${courant.version}/`;
            if (!chemin.startsWith(base)) return;
            marquerPage(chemin.slice(base.length).replace(/index\.html$/, ''));
            seule(chemin);
        } catch (e) { /* page d'erreur du navigateur : rien à suivre */ }
    });

    // Même raccourci cliqué deux fois : l'adresse ne change pas, on recharge quand même la page demandée
    $('v-pages').addEventListener('click', (e) => {
        const a = e.target.closest('a');
        if (a && a.hash === location.hash) { e.preventDefault(); afficher(); }
    });

    document.querySelectorAll('[data-taille]').forEach((b) => {
        if (b === scene) return;
        b.addEventListener('click', () => {
            scene.dataset.taille = b.dataset.taille;
            document.querySelectorAll('button[data-taille]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
        });
    });

    window.addEventListener('hashchange', afficher);
    habiller(theme());
    afficher();
})();
