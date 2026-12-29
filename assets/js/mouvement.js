/* =========================================================
   MOUVEMENT
   Animations communes à l'accueil et aux pages de projets.
   Les gestes sont décrits dans assets/css/mouvement.css ; ici, on
   décide seulement quand ils partent et ce qui suit la souris.

   Dans le HTML, data-entree="..." choisit l'arrivée d'un bloc :
     titre      étiquette décodée, mots qui montent, trait qui se tend
     carte      arrive de son côté, en 3D
     cascade    chaque enfant arrive comme une petite carte
     pastilles  chaque enfant éclot sur place (étiquettes, boutons)
     puces      le texte est là, les icônes de la liste se cochent
     fil        frise : le câble avance d'étape en étape
     ecran      capture d'écran qui se redresse
     bandeaux   bandeaux défilants, lancés chacun de leur côté
     texte      simple montée
   ========================================================= */
(() => {
    const racine = document.documentElement;
    const calme = matchMedia('(prefers-reduced-motion: reduce)').matches || !('IntersectionObserver' in window) || !Element.prototype.animate;
    const souris = matchMedia('(hover: hover) and (pointer: fine)').matches;
    const tous = (s, dans = document) => [...dans.querySelectorAll(s)];
    const borne = (v, a, b) => Math.min(b, Math.max(a, v));
    const VIF = 'cubic-bezier(.16, .84, .3, 1)';

    // Mouvements réduits (ou navigateur trop ancien) : tout est affiché, rien ne bouge
    if (calme) { racine.classList.add('sans-mouvement'); return; }

    /* ---------- Outils ---------- */
    // Vrai pendant le défilement : ce qui suit la souris ou dessine en continu attend
    let defile = false;
    let finDefile;
    const auRepos = [];
    addEventListener('scroll', () => {
        if (!defile) { defile = true; auRepos.forEach((f) => f(false)); }
        clearTimeout(finDefile);
        finDefile = setTimeout(() => { defile = false; auRepos.forEach((f) => f(true)); }, 130);
    }, { passive: true });

    // Suivi amorti : des valeurs rejoignent leur cible en douceur, puis tout s'arrête
    const suivi = (appliquer, depart, inertie = 80) => {
        const val = [...depart];
        const cible = [...depart];
        let image = 0;
        let avant = 0;
        const pas = (t) => {
            const k = 1 - Math.exp(-borne(t - avant, 1, 50) / inertie);
            avant = t;
            let bouge = false;
            for (let i = 0; i < val.length; i++) {
                const ecart = cible[i] - val[i];
                if (Math.abs(ecart) > .0015) { val[i] += ecart * k; bouge = true; } else val[i] = cible[i];
            }
            appliquer(val, bouge);
            image = bouge ? requestAnimationFrame(pas) : 0;
        };
        const vers = (...v) => {
            v.forEach((x, i) => { cible[i] = x; });
            if (!image) { avant = performance.now(); image = requestAnimationFrame(pas); }
        };
        vers.poser = (...v) => v.forEach((x, i) => { val[i] = cible[i] = x; });
        return vers;
    };

    /* ---------- Safari sur Mac : l'horloge des animations est tenue ici ----------
       Pendant un geste au trackpad, Safari fige toute animation CSS sur sa première image,
       puis la fait sauter à la fin (vu image par image dans Safari 27.3 : 530 ms de blocage).
       Une animation en pause dont on avance l'heure à chaque image, elle, reste fluide.
       Les gestes restent décrits dans mouvement.css ; ailleurs, cette partie ne fait rien. */
    const safari = souris && /^Apple/.test(navigator.vendor);
    // Régler l'heure d'une animation CSS recalcule les styles de la page à chaque fois ;
    // ses étapes sont donc recopiées dans une animation simple, qui n'a pas ce coût.
    // Tout est lu d'abord, puis tout est écrit : alterner les deux ferait recalculer la page à chaque tour.
    const prendre = (anims) => anims.filter((a) => a.effect)
        .map((a) => [a, a.effect.target, a.effect.getKeyframes(), { ...a.effect.getTiming(), pseudoElement: a.effect.pseudoElement }, a.effect.getComputedTiming().endTime])
        .map(([a, cible, etapes, temps, fin]) => {
            const simple = cible.animate(etapes, temps);
            simple.pause();
            a.cancel();
            return [simple, fin];
        });
    const menees = new Map(); // animation en cours → [heure de départ, durée totale]
    let imageMenee = 0;
    const mener = (t) => {
        menees.forEach((m, a) => {
            if (m[0] === null) m[0] = t;
            if (t - m[0] < m[1]) a.currentTime = t - m[0];
            else { menees.delete(a); a.cancel(); } // le bloc est à sa place, l'effet peut partir
        });
        imageMenee = menees.size ? requestAnimationFrame(mener) : 0;
    };
    const conduire = (anims) => {
        if (!safari) return;
        prendre(anims).forEach(([a, fin]) => menees.set(a, [null, fin]));
        if (menees.size && !imageMenee) imageMenee = requestAnimationFrame(mener);
    };
    // Barre du haut et bouton de retour : leurs transitions partent pendant le défilement
    if (safari) ['navbar', 'back-to-top'].map((id) => document.getElementById(id)).filter(Boolean).forEach((el) => {
        el.addEventListener('transitionrun', (e) => {
            if (e.target !== el || e.pseudoElement || !defile || !/^(transform|translate|opacity)$/.test(e.propertyName)) return;
            conduire(el.getAnimations().filter((a) => a.transitionProperty === e.propertyName));
        });
    });

    /* ---------- Étiquette de section : les signes se décodent de gauche à droite ---------- */
    const SIGNES = '01<>/[]{}#=+*_-';
    const decoder = (el) => {
        const noeud = [...el.childNodes].find((n) => n.nodeType === 3 && n.nodeValue.trim());
        if (!noeud) return;
        const texte = noeud.nodeValue;
        const debut = performance.now();
        let avant = 0;
        const pas = (t) => {
            const p = (t - debut) / 320;
            if (p >= 1) { noeud.nodeValue = texte; return; }
            if (t - avant > 30) {
                avant = t;
                const fait = p * texte.length;
                noeud.nodeValue = [...texte].map((c, i) => (i < fait || /[\s·]/.test(c) ? c : SIGNES[Math.random() * SIGNES.length | 0])).join('');
            }
            requestAnimationFrame(pas);
        };
        requestAnimationFrame(pas);
    };

    /* ---------- Titres de section : un masque par mot ---------- */
    const couperEnMots = (titre) => {
        let m = 0;
        [...titre.childNodes].filter((n) => n.nodeType === 3).forEach((n) => {
            const morceaux = document.createDocumentFragment();
            n.nodeValue.split(/(\s+)/).forEach((mot) => {
                if (!mot.trim()) { if (mot) morceaux.append(' '); return; }
                const masque = document.createElement('span');
                masque.className = 'mot';
                const dedans = document.createElement('span');
                dedans.style.setProperty('--m', m++);
                dedans.textContent = mot;
                masque.append(dedans);
                morceaux.append(masque);
            });
            n.replaceWith(morceaux);
        });
        titre.style.setProperty('--pas-mot', `${Math.min(34, 170 / m).toFixed(0)}ms`); // un titre long n'attend pas plus qu'un court
    };

    /* ---------- Frise : le câble rejoint l'étape qui vient d'arriver ---------- */
    const preparerFrise = (liste) => {
        liste.classList.add('a-fil');
        const fil = document.createElement('li');
        const paquet = document.createElement('li');
        fil.className = 'tl-fil';
        paquet.className = 'tl-paquet';
        [fil, paquet].forEach((e) => { e.setAttribute('role', 'presentation'); e.setAttribute('aria-hidden', 'true'); liste.append(e); });
        const etapes = tous(':scope > .tl-item', liste);
        let atteint = -1;
        let y = 0;
        let prevu = false;
        const rejoindre = () => {
            prevu = false;
            const item = etapes[atteint];
            const noeud = item.offsetTop + 15;
            fil.style.scale = `1 ${atteint === etapes.length - 1 ? 1 : borne((noeud - fil.offsetTop) / fil.offsetHeight, 0, 1)}`;
            const trajet = paquet.animate([
                { translate: `0 ${y}px`, scale: '.4', easing: 'cubic-bezier(.3, .7, .3, 1)' },
                { translate: `0 ${noeud - 4}px`, scale: '1.5', offset: .78 },
                { translate: `0 ${noeud - 4}px`, scale: '0' },
            ], { duration: 600 });
            if (safari) conduire([trajet, ...fil.getAnimations()]);
            y = noeud - 4;
        };
        // Plusieurs étapes peuvent arriver ensemble : un seul trajet, jusqu'à la dernière
        liste.avancer = (item) => {
            atteint = Math.max(atteint, etapes.indexOf(item));
            if (!prevu) { prevu = true; queueMicrotask(rejoindre); }
        };
    };

    /* ---------- Bandeaux : lancés vite, ils retrouvent leur allure ---------- */
    const allure = (bloc, depart, duree) => {
        const pistes = safari ? [] : tous('.marquee-track', bloc).flatMap((p) => p.getAnimations());
        clearInterval(bloc.freinage);
        const debut = performance.now();
        const regler = () => {
            const p = borne((performance.now() - debut) / duree, 0, 1);
            const v = 1 + (depart - 1) * (1 - p) ** 3;
            bloc.vitesse = v;
            pistes.forEach((a) => a.updatePlaybackRate(v));
            if (p === 1) clearInterval(bloc.freinage);
        };
        regler();
        bloc.freinage = setInterval(regler, 70);
    };

    /* ---------- Arrivées ---------- */
    const suites = { cascade: 1, pastilles: 1, fil: 1 };
    const blocs = []; // [élément qui arrive, son type]
    tous('[data-entree]').forEach((el) => {
        const type = el.dataset.entree;
        if (type === 'titre') { tous(':scope > h2', el).forEach(couperEnMots); [...el.children].forEach((e, i) => e.style.setProperty('--n', i)); }
        if (type === 'fil') preparerFrise(el);
        if (type === 'carte' || type === 'ecran') el.parentElement.classList.add('scene');
        if (type === 'cascade') el.classList.add('scene');
        if (suites[type]) [...el.children].filter((e) => !e.matches('.tl-fil, .tl-paquet')).forEach((e) => blocs.push([e, type]));
        else blocs.push([el, type]);
    });

    // Rang dans la rangée et place dans la largeur : lus d'un coup, puis écrits d'un coup.
    // Fait au chargement, jamais pendant le défilement (une variable qui change redessine le bloc).
    const situer = (liste) => {
        const rangees = new Map();
        const places = liste.filter(([el, type]) => type !== 'titre' && el.offsetWidth).map(([el, type]) => {
            const r = el.getBoundingClientRect();
            const parent = el.parentElement;
            if (!rangees.has(parent)) rangees.set(parent, []);
            const rangee = rangees.get(parent).find((x) => Math.abs(x.haut - el.offsetTop) < 12) || { haut: el.offsetTop, n: 0 };
            if (!rangee.n) rangees.get(parent).push(rangee);
            const n = type === 'fil' ? 0 : Math.min(rangee.n, 5);
            rangee.n += 1;
            // Une carte pleine largeur, ou seule sur un téléphone, arrive d'en bas
            return [el, n, r.width > innerWidth * .6 ? 0 : borne((r.left + r.width / 2) / innerWidth * 2 - 1, -1, 1).toFixed(2)];
        });
        places.forEach(([el, n, k]) => { el.style.setProperty('--n', n); el.style.setProperty('--k', k); });
    };
    situer(blocs);
    let ajuster;
    addEventListener('resize', () => { clearTimeout(ajuster); ajuster = setTimeout(() => situer(blocs.filter(([el]) => !el.classList.contains('vu'))), 250); });

    const arriver = (lot, guet) => {
        const partis = lot.filter((e) => e.isIntersecting).map((e) => e.target);
        partis.forEach((el) => lancerArrivee(el, guet));
        if (safari) conduire(partis.flatMap((el) => el.getAnimations({ subtree: true }).filter((a) => a.animationName && a.effect.getTiming().iterations === 1)));
    };
    const lancerArrivee = (el, guet) => {
        guet.unobserve(el);
        const type = el.dataset.entree || el.parentElement.dataset.entree;
        if (!el.style.getPropertyValue('--k')) situer([[el, type]]); // était caché au chargement (onglet)
        // Retour depuis une page de projet : sa capture voyage déjà jusqu'ici, elle et sa carte sont posées d'office
        if (performance.now() < 1500 && racine.classList.contains('arrive')) {
            const voyage = el.style.viewTransitionName ? el : el.querySelector('[style*="view-transition-name"]');
            if (voyage && document.referrer.includes(`/${voyage.style.viewTransitionName.replace('ecran-', '')}.html`)) el.classList.add('pose');
        }
        el.classList.add('vu');
        if (type === 'titre') { const etiquette = el.querySelector('.eyebrow'); if (etiquette) decoder(etiquette); }
        if (type === 'fil') el.parentElement.avancer(el);
        if (type === 'bandeaux') allure(el, 16, 1300);
    };
    // Un bloc part quand 14 px de sa vraie place sont à l'écran (en attente, il est 96 px plus bas) ;
    // un titre part dès le bord, avant qu'on ne voie son étiquette en clair.
    // Tout ce qui est au-dessus de l'écran compte comme vu.
    const guetter = (marge) => new IntersectionObserver(arriver, { rootMargin: `100000px 0px ${marge}px 0px` });
    const [enPlace, decale] = [guetter(4), guetter(82)];
    blocs.forEach(([el, type]) => (type === 'titre' || type === 'puces' ? enPlace : decale).observe(el));

    /* ---------- Titre de la page : chaque lettre sort de son masque ----------
       Les lettres sont posées exactement sur le vrai texte, puis lui rendent la place. */
    const jouerTitre = (titre) => {
        tous('.line > span', titre).forEach((bloc) => {
            const degrade = bloc.querySelector('.text-vibrant');
            let texte = degrade;
            if (!texte) { texte = document.createElement('span'); texte.append(...bloc.childNodes); bloc.append(texte); }
            const noeud = texte.firstChild;
            if (!noeud || noeud.nodeType !== 3) return;
            const cadre = bloc.getBoundingClientRect();
            const boite = texte.getBoundingClientRect();
            const plage = document.createRange();
            const calque = document.createElement('span');
            calque.setAttribute('aria-hidden', 'true');
            const lettres = [...noeud.nodeValue].map((c, i) => {
                if (!c.trim()) return null;
                plage.setStart(noeud, i);
                plage.setEnd(noeud, i + 1);
                const r = plage.getBoundingClientRect();
                const l = document.createElement('span');
                l.className = `lettre${degrade ? ' text-vibrant' : ''}`;
                l.textContent = c;
                l.style.cssText = `left:${r.left - cadre.left}px;top:${r.top - cadre.top}px;height:${r.height}px;line-height:${r.height}px;--l:${i}`;
                if (degrade) { l.style.backgroundSize = `${boite.width * 2}px 100%`; l.style.backgroundPosition = `${boite.left - r.left}px 0`; }
                return l;
            }).filter(Boolean);
            calque.append(...lettres);
            texte.style.opacity = 0;
            bloc.append(calque);
            const fin = () => { texte.style.opacity = ''; calque.remove(); };
            const derniere = lettres[lettres.length - 1];
            derniere.addEventListener('animationend', fin, { once: true });
            setTimeout(fin, 2500);
        });
        titre.classList.add('pret');
    };
    const titre = document.querySelector('[data-lettres]');
    if (titre) {
        const police = document.fonts ? Promise.race([document.fonts.load('800 40px "Plus Jakarta Sans"'), new Promise((f) => { setTimeout(f, 700); })]) : Promise.resolve();
        police.then(() => jouerTitre(titre)).catch(() => titre.classList.add('pret'));
    }

    /* ---------- Photo de l'accueil : bordure lancée, plateau 3D qui suit la souris ---------- */
    const plateau = document.querySelector('[data-plateau]');
    if (plateau) {
        const tour = plateau.getAnimations({ subtree: true }).find((a) => a.animationName === 'tour');
        if (tour) {
            const debut = performance.now();
            const frein = setInterval(() => {
                const p = borne((performance.now() - debut) / 1500, 0, 1);
                tour.updatePlaybackRate(1 + 11 * (1 - p) ** 3);
                if (p === 1) clearInterval(frein);
            }, 60);
        }
        if (souris) {
            const zone = plateau.closest('section');
            const pencher = suivi(([x, y]) => { plateau.style.transform = `rotateX(${(-y * 15).toFixed(2)}deg) rotateY(${(x * 20).toFixed(2)}deg)`; }, [0, 0], 120);
            zone.addEventListener('pointermove', (e) => { if (!defile) pencher(e.clientX / innerWidth - .5, e.clientY / innerHeight - .5); });
            zone.addEventListener('pointerleave', () => pencher(0, 0));
        }
    }

    /* ---------- Pastilles en profondeur (pages de projets) ---------- */
    if (souris) {
        tous('[data-hero]').forEach((zone) => {
            const couches = tous('[data-depth]', zone).map((el) => [el, parseFloat(el.dataset.depth) * 1.6]);
            if (!couches.length) return;
            const ecarter = suivi(([x, y]) => couches.forEach(([el, d]) => { el.style.translate = `${(x * d).toFixed(1)}px ${(y * d).toFixed(1)}px`; }), [0, 0], 120);
            zone.addEventListener('pointermove', (e) => { if (!defile) ecarter(e.clientX / innerWidth - .5, e.clientY / innerHeight - .5); });
            zone.addEventListener('pointerleave', () => ecarter(0, 0));
        });
    }

    /* ---------- Cartes : inclinées vers la souris, suivies par une lueur ---------- */
    if (souris) {
        tous('.card-hover, .spotlight').forEach((carte) => {
            const penche = carte.classList.contains('card-hover');
            const eclaire = carte.classList.contains('spotlight');
            let l = 0;
            let h = 0;
            let force = 0;
            let points = null;
            const suivre = suivi(([x, y, a], bouge) => {
                if (points) points.forEach((p) => { p.style.translate = `${(x * l).toFixed(1)}px ${(y * h).toFixed(1)}px`; });
                if (!penche) return;
                if (!bouge && a === 0) { carte.style.transform = ''; carte.classList.remove('suivie'); return; }
                carte.style.transform = `perspective(1000px) translateY(${(-7 * a).toFixed(2)}px) rotateX(${((.5 - y) * 2 * force * a).toFixed(2)}deg) rotateY(${((x - .5) * 2 * force * a).toFixed(2)}deg)`;
            }, [.5, .5, 0], 75);
            const place = (e) => { const r = carte.getBoundingClientRect(); return [borne((e.clientX - r.left) / r.width, 0, 1), borne((e.clientY - r.top) / r.height, 0, 1)]; };
            const entrer = (e) => {
                if (defile || carte.classList.contains('survolee')) return;
                l = carte.offsetWidth;
                h = carte.offsetHeight;
                force = borne(3000 / Math.max(l, h), 2.6, 9);
                if (eclaire && !points) {
                    points = ['lueur', 'lisere'].map((nom) => {
                        const c = document.createElement('span');
                        c.className = nom;
                        c.setAttribute('aria-hidden', 'true');
                        c.append(document.createElement('i'));
                        carte.append(c);
                        return c.firstChild;
                    });
                }
                const [x, y] = place(e);
                suivre.poser(x, y);
                carte.classList.add('survolee', 'suivie');
                suivre(x, y, 1);
            };
            carte.addEventListener('pointerenter', entrer);
            carte.addEventListener('pointermove', (e) => { if (defile) return; entrer(e); suivre(...place(e)); });
            carte.addEventListener('pointerleave', () => { if (!carte.classList.contains('survolee')) return; carte.classList.remove('survolee'); suivre(.5, .5, 0); });
        });

        /* ---------- Boutons : attirés par la souris, onde au clic ---------- */
        tous('.btn-shine, #nav-cta').forEach((b) => {
            const attirer = suivi(([x, y]) => { b.style.translate = x || y ? `${x.toFixed(1)}px ${y.toFixed(1)}px` : ''; }, [0, 0], 65);
            b.addEventListener('pointermove', (e) => {
                const r = b.getBoundingClientRect();
                attirer(borne((e.clientX - r.left - r.width / 2) * .16, -14, 14), borne((e.clientY - r.top - r.height / 2) * .28, -9, 9));
            });
            b.addEventListener('pointerleave', () => attirer(0, 0));
        });
    }
    tous('.btn-shine').forEach((b) => b.addEventListener('pointerdown', (e) => {
        const r = b.getBoundingClientRect();
        const onde = document.createElement('span');
        onde.className = 'onde-clic';
        onde.style.left = `${e.clientX - r.left}px`;
        onde.style.top = `${e.clientY - r.top}px`;
        onde.addEventListener('animationend', () => onde.remove());
        b.append(onde);
    }));

    /* ---------- Réseau : des paquets passent d'un nœud à l'autre ----------
       Un clic dans le vide envoie un « ping » : l'onde allume les nœuds qu'elle touche. */
    tous('canvas[data-reseau]').forEach((toile) => {
        const zone = toile.closest('section');
        const ctx = toile.getContext('2d');
        const LIEN = 150;
        const PORTEE = 200;
        const curseur = { x: -9999, y: -9999 };
        let L = 0;
        let H = 0;
        let noeuds = [];
        let paquets = [];
        let ondes = [];
        let image = 0;
        let avant = 0;
        let prochain = 0;
        let montee = 0;
        let visible = false;

        const palettes = {
            clair: { trait: '99, 102, 241', vif: '147, 51, 234', force: .24 },
            sombre: { trait: '148, 155, 250', vif: '232, 160, 255', force: .26 },
        };
        const palette = () => palettes[toile.dataset.reseau === 'sombre' || racine.dataset.theme === 'dark' ? 'sombre' : 'clair'];

        const taille = () => {
            const dpr = Math.min(devicePixelRatio || 1, 2);
            L = toile.clientWidth;
            H = toile.clientHeight;
            toile.width = L * dpr;
            toile.height = H * dpr;
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            const n = Math.round(borne(L * H / 18500, 20, 74));
            noeuds = Array.from({ length: n }, () => ({
                x: Math.random() * L, y: Math.random() * H,
                vx: (Math.random() - .5) * 24, vy: (Math.random() - .5) * 24,
                ix: 0, iy: 0, r: 1.2 + Math.random() * 1.5, eclat: 0, voisins: [],
            }));
            paquets = [];
        };

        const envoyer = (de, sauf) => {
            const choix = noeuds[de].voisins.filter((v) => v !== sauf);
            if (!choix.length || paquets.length > 9) return;
            const vers = choix[Math.random() * choix.length | 0];
            const a = noeuds[de];
            const b = noeuds[vers];
            paquets.push({ de, vers, t: 0, duree: 260 + Math.hypot(a.x - b.x, a.y - b.y) * 3.4 });
        };

        const dessiner = (t) => {
            image = visible && !document.hidden ? requestAnimationFrame(dessiner) : 0;
            const dt = borne(t - avant, 0, 50) / 1000;
            avant = t;
            if (defile) return;
            const c = palette();
            montee = Math.min(1, montee + dt * 2.2);
            ctx.clearRect(0, 0, L, H);
            const frein = Math.exp(-dt / .45);
            for (const n of noeuds) {
                n.x += (n.vx + n.ix) * dt;
                n.y += (n.vy + n.iy) * dt;
                n.ix *= frein;
                n.iy *= frein;
                if (n.x < 0 || n.x > L) { n.vx = Math.abs(n.vx) * (n.x < 0 ? 1 : -1); n.x = borne(n.x, 0, L); }
                if (n.y < 0 || n.y > H) { n.vy = Math.abs(n.vy) * (n.y < 0 ? 1 : -1); n.y = borne(n.y, 0, H); }
                n.eclat *= Math.exp(-dt / .4);
                n.voisins.length = 0;
            }

            // Liaisons, regroupées par intensité : cinq tracés au lieu d'une centaine
            const niveaux = [[], [], [], [], []];
            for (let i = 0; i < noeuds.length; i++) {
                const a = noeuds[i];
                for (let j = i + 1; j < noeuds.length; j++) {
                    const b = noeuds[j];
                    const dx = a.x - b.x;
                    const dy = a.y - b.y;
                    const d2 = dx * dx + dy * dy;
                    if (d2 > LIEN * LIEN) continue;
                    a.voisins.push(j);
                    b.voisins.push(i);
                    niveaux[Math.min(4, (1 - Math.sqrt(d2) / LIEN) * 5 | 0)].push(a, b);
                }
            }
            ctx.lineWidth = 1;
            niveaux.forEach((paires, n) => {
                if (!paires.length) return;
                ctx.strokeStyle = `rgba(${c.trait}, ${(n + .7) / 5 * c.force * montee})`;
                ctx.beginPath();
                for (let i = 0; i < paires.length; i += 2) { ctx.moveTo(paires[i].x, paires[i].y); ctx.lineTo(paires[i + 1].x, paires[i + 1].y); }
                ctx.stroke();
            });
            for (const n of noeuds) {
                const d = Math.hypot(n.x - curseur.x, n.y - curseur.y);
                if (d > PORTEE) continue;
                ctx.strokeStyle = `rgba(${c.vif}, ${(1 - d / PORTEE) * .55})`;
                ctx.beginPath();
                ctx.moveTo(n.x, n.y);
                ctx.lineTo(curseur.x, curseur.y);
                ctx.stroke();
            }

            // Ondes de « ping »
            ondes = ondes.filter((o) => {
                o.r += dt * 1150;
                const reste = 1 - o.r / o.max;
                if (reste <= 0) return false;
                ctx.strokeStyle = `rgba(${c.vif}, ${reste * .5})`;
                ctx.lineWidth = 1 + reste * 2;
                ctx.beginPath();
                ctx.arc(o.x, o.y, o.r, 0, Math.PI * 2);
                ctx.stroke();
                noeuds.forEach((n, i) => {
                    const d = Math.hypot(n.x - o.x, n.y - o.y);
                    if (Math.abs(d - o.r) > 26 || n.eclat > .8) return;
                    n.eclat = 1;
                    n.ix += (n.x - o.x) / (d || 1) * 90 * reste;
                    n.iy += (n.y - o.y) / (d || 1) * 90 * reste;
                    if (Math.random() < .22) envoyer(i, -1);
                });
                return true;
            });

            // Paquets : une tête claire et sa traînée
            if (t > prochain) { prochain = t + 260 + Math.random() * 380; envoyer(Math.random() * noeuds.length | 0, -1); }
            ctx.lineCap = 'round';
            paquets = paquets.filter((p) => {
                p.t += dt * 1000 / p.duree;
                const a = noeuds[p.de];
                const b = noeuds[p.vers];
                const q = Math.min(1, p.t);
                const f = q * q * (3 - 2 * q);
                const g = Math.max(0, f - .28);
                const x = a.x + (b.x - a.x) * f;
                const y = a.y + (b.y - a.y) * f;
                ctx.strokeStyle = `rgba(${c.vif}, .75)`;
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.moveTo(a.x + (b.x - a.x) * g, a.y + (b.y - a.y) * g);
                ctx.lineTo(x, y);
                ctx.stroke();
                ctx.fillStyle = `rgba(${c.vif}, .18)`;
                ctx.beginPath(); ctx.arc(x, y, 8, 0, Math.PI * 2); ctx.fill();
                ctx.fillStyle = `rgba(${c.vif}, 1)`;
                ctx.beginPath(); ctx.arc(x, y, 2.6, 0, Math.PI * 2); ctx.fill();
                if (p.t < 1) return true;
                b.eclat = 1;
                if (Math.random() < .78) envoyer(p.vers, p.de);
                return false;
            });

            // Nœuds
            ctx.fillStyle = `rgba(${c.trait}, ${.5 * montee})`;
            ctx.beginPath();
            for (const n of noeuds) { ctx.moveTo(n.x + n.r, n.y); ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2); }
            ctx.fill();
            for (const n of noeuds) {
                if (n.eclat < .04) continue;
                ctx.fillStyle = `rgba(${c.vif}, ${n.eclat * .2})`;
                ctx.beginPath(); ctx.arc(n.x, n.y, 5 + n.eclat * 8, 0, Math.PI * 2); ctx.fill();
                ctx.fillStyle = `rgba(${c.vif}, ${n.eclat})`;
                ctx.beginPath(); ctx.arc(n.x, n.y, n.r + n.eclat * 2.2, 0, Math.PI * 2); ctx.fill();
            }
        };

        const relancer = () => { if (visible && !document.hidden && !image) { avant = performance.now(); image = requestAnimationFrame(dessiner); } };
        const ping = (x, y) => { const r = toile.getBoundingClientRect(); ondes.push({ x: x - r.left, y: y - r.top, r: 0, max: Math.hypot(L, H) * .75 }); };
        taille();
        let attente;
        addEventListener('resize', () => { clearTimeout(attente); attente = setTimeout(taille, 200); });
        document.addEventListener('visibilitychange', relancer);
        new IntersectionObserver(([e]) => { visible = e.isIntersecting; relancer(); }).observe(zone);
        if (souris) {
            zone.addEventListener('pointermove', (e) => { const r = toile.getBoundingClientRect(); curseur.x = e.clientX - r.left; curseur.y = e.clientY - r.top; });
            zone.addEventListener('pointerleave', () => { curseur.x = curseur.y = -9999; });
        }
        zone.addEventListener('click', (e) => { if (!e.target.closest('a, button')) ping(e.clientX, e.clientY); });
        toile.ping = ping;
        const origine = document.querySelector('[data-ping]');
        if (origine) setTimeout(() => { const r = origine.getBoundingClientRect(); ping(r.left + 24, r.top + r.height / 2); }, 330);
    });

    /* ---------- Schémas des réalisations : les liaisons s'animent ---------- */
    const rect = (x, y, l, h, r) => `M${x + r} ${y}H${x + l - r}Q${x + l} ${y} ${x + l} ${y + r}V${y + h - r}Q${x + l} ${y + h} ${x + l - r} ${y + h}H${x + r}Q${x} ${y + h} ${x} ${y + h - r}V${y + r}Q${x} ${y} ${x + r} ${y}`;
    const cadres = [[24, 24], [328, 24], [24, 188], [328, 188]].map(([x, y], i) => [rect(x, y, 288, 148, 16), i * 700, 2100]);
    const liaisons = { // [tracé dans l'image de 640 × 360, départ en ms, durée en ms]
        'godzilla.svg': { c: '#818cf8', t: [['M194 170C300 170 330 92 426 92', 0, 1100], ['M194 172C300 172 330 182 426 182', 260, 1000], ['M194 174C300 174 330 272 426 272', 520, 1100]] },
        'assiz.svg': { c: '#f472b6', t: [['M156 100H176M270 100H302M428 100H466', 0, 900], ['M400 120V222', 700, 700], ['M384 262H330', 1300, 500], ['M426 258H476', 1300, 500], ['M232 300H210V138', 1900, 900]] },
        'gpopu.svg': { c: '#c084fc', t: [['M320 86V110H120V134', 0, 900], ['M320 86V134', 0, 600], ['M320 86V110H520V134', 0, 900], ['M120 182V204', 950, 400], ['M320 182V204', 950, 400]] },
        'stage-2025.svg': { c: '#2dd4bf', t: cadres },
        'stage-2026.svg': { c: '#38bdf8', t: cadres },
    };
    const CYCLE = 3600;
    const animerSchema = (img, plan) => {
        const boite = img.parentElement;
        const paquets = plan.t.map(() => { const p = document.createElement('span'); p.className = 'schema-paquet'; p.style.setProperty('--c', plan.c); p.setAttribute('aria-hidden', 'true'); boite.append(p); return p; });
        let largeur = 0;
        let anims = [];
        let enVue = false;
        const lancer = () => {
            const l = img.clientWidth;
            if (!l || l === largeur) return;
            largeur = l;
            anims.forEach((a) => a.cancel());
            anims = plan.t.map(([d, debut, duree], i) => {
                const trace = document.createElementNS('http://www.w3.org/2000/svg', 'path');
                trace.setAttribute('d', d);
                const long = trace.getTotalLength();
                const n = 16;
                const fin = duree / CYCLE;
                const points = Array.from({ length: n + 1 }, (_, k) => { const p = trace.getPointAtLength(long * k / n); return { translate: `${p.x * l / 640}px ${p.y * l / 640}px`, opacity: k === 0 || k === n ? 0 : 1, offset: k / n * fin }; });
                return paquets[i].animate([...points, { translate: points[n].translate, opacity: 0, offset: 1 }], { duration: CYCLE, delay: debut, iterations: Infinity });
            });
            if (!enVue) anims.forEach((a) => a.pause());
        };
        new IntersectionObserver(([e]) => { enVue = e.isIntersecting; if (enVue) lancer(); anims.forEach((a) => (enVue ? a.play() : a.pause())); }).observe(boite);
        new ResizeObserver(lancer).observe(img);
    };
    tous('.schema > img').forEach((img) => { const plan = liaisons[img.src.split('/').pop()]; if (plan) animerSchema(img, plan); });

    /* ---------- Repères (menu, onglets) : s'étirent jusqu'à la nouvelle place, puis se resserrent ---------- */
    const etirer = (el, de, a) => { // [x, y, largeur]
        const cadre = (x, y, l) => ({ translate: `${x}px ${y}px`, scale: `${l / a[2]} 1` });
        const g = Math.min(de[0], a[0]);
        const etapes = [{ ...cadre(...de), easing: 'cubic-bezier(.3, .7, .4, 1)' }, cadre(...a)];
        if (de[1] === a[1]) etapes.splice(1, 0, { ...cadre(g, a[1], Math.max(de[0] + de[2], a[0] + a[2]) - g), offset: .36, easing: VIF });
        conduire([el.animate(etapes, { duration: 380 })]);
    };
    const suivreRepere = (el, liste, choisi, poser) => {
        let place = null;
        const maj = () => {
            const actif = liste.querySelector(choisi);
            if (!actif || !actif.offsetWidth) return;
            const suivant = [actif.offsetLeft, actif.offsetTop, actif.offsetWidth];
            if (poser) poser(actif, suivant);
            if (place && place.actif !== actif) etirer(el, place.ou, suivant);
            place = { actif, ou: suivant };
        };
        maj();
        return maj;
    };
    const repereMenu = document.getElementById('nav-indicator');
    if (repereMenu) new MutationObserver(suivreRepere(repereMenu, repereMenu.parentElement, '.active')).observe(repereMenu, { attributes: true, attributeFilter: ['style'] });
    tous('[data-pouce]').forEach((liste) => {
        liste.classList.add('a-pouce');
        const pouce = document.createElement('span');
        pouce.className = 'pouce';
        pouce.setAttribute('aria-hidden', 'true');
        liste.prepend(pouce);
        const maj = suivreRepere(pouce, liste, '[aria-selected="true"]', (actif, [x, y, l]) => { pouce.style.cssText = `width:${l}px;height:${actif.offsetHeight}px;translate:${x}px ${y}px`; });
        new MutationObserver(maj).observe(liste, { attributes: true, subtree: true, attributeFilter: ['aria-selected'] });
        new ResizeObserver(maj).observe(liste);
    });

    /* ---------- Bandeaux : le défilement de la page les relance ---------- */
    tous('[data-entree="bandeaux"]').forEach((bloc) => {
        let enVue = false;
        // Safari sur Mac : même raison que plus haut, le script fait rouler les bandeaux tant qu'ils sont à l'écran
        let avant = 0;
        let pistes = [];
        const rouler = (t) => {
            const ecoule = Math.min(t - avant, 50) * (bloc.vitesse || 1);
            avant = t;
            if (!pistes.length) pistes = tous('.marquee-track.is-ready', bloc).flatMap((p) => prendre(p.getAnimations()).map(([a]) => [a, p.parentElement, 0]));
            pistes.forEach((p) => { if (!p[1].matches(':hover')) p[0].currentTime = p[2] += ecoule; });
            if (enVue) requestAnimationFrame(rouler);
        };
        new IntersectionObserver(([e]) => {
            if (safari && e.isIntersecting && !enVue) requestAnimationFrame((t) => { avant = t; rouler(t); });
            enVue = e.isIntersecting;
        }).observe(bloc);
        auRepos.push((arrete) => { if (enVue && bloc.classList.contains('vu') && arrete) allure(bloc, 7, 900); });
    });
})();
