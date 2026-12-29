/* =========================================================
   PAGES DE PRÉSENTATION DES PROJETS : animations communes
   ========================================================= */
(() => {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const canHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

    /* ---------- Liens GitHub (définis dans projets/liens.js) ---------- */
    const liens = window.LIENS_GITHUB || {};
    document.querySelectorAll('[data-github]').forEach((a) => {
        const url = (liens[a.dataset.github] || '').trim();
        if (/^https?:\/\//i.test(url)) {
            a.href = url;
            a.hidden = false;
        }
    });

    /* ---------- Déclenchement à l'arrivée à l'écran ---------- */
    const onVisible = (el, cb, threshold = 0.12, rootMargin = '0px 0px -6% 0px') => {
        if (!('IntersectionObserver' in window)) { cb(); return; }
        const io = new IntersectionObserver((entries) => {
            entries.forEach((entry) => {
                if (entry.isIntersecting) { cb(); io.disconnect(); }
            });
        }, { threshold, rootMargin });
        io.observe(el);
    };

    /* ---------- Animations en pause hors de l'écran ---------- */
    if ('IntersectionObserver' in window) {
        const veille = new IntersectionObserver((entries) => {
            entries.forEach((e) => e.target.classList.toggle('en-pause', !e.isIntersecting));
        }, { rootMargin: '-1px 0px' });
        document.querySelectorAll('main > section, body > footer').forEach((s) => veille.observe(s));
    }

    /* ---------- Compteurs ---------- */
    const fmt = new Intl.NumberFormat('fr-FR');
    document.querySelectorAll('[data-count]').forEach((el) => {
        const target = parseInt(el.dataset.count, 10);
        const prefix = el.dataset.prefix || '';
        const suffix = el.dataset.suffix || '';
        const show = (v) => { el.textContent = `${prefix}${fmt.format(v)}${suffix}`; };
        if (reduceMotion) { show(target); return; }
        show(0);
        onVisible(el, () => {
            const start = performance.now();
            const dur = 650;
            const step = (now) => {
                const p = Math.min((now - start) / dur, 1);
                const eased = 1 - Math.pow(1 - p, 4);
                show(Math.round(target * eased));
                if (p < 1) requestAnimationFrame(step);
            };
            requestAnimationFrame(step);
        }, 0.2);
    });

    /* ---------- Navigation, progression, retour en haut ---------- */
    const navbar = document.getElementById('navbar');
    const progress = document.getElementById('scroll-progress');
    const toTop = document.getElementById('back-to-top');
    const screen = document.querySelector('.hero-screen');
    let penche = -1;
    const onScroll = () => {
        const y = window.scrollY;
        const max = document.documentElement.scrollHeight - window.innerHeight;
        if (progress) progress.style.transform = `scaleX(${max > 0 ? Math.min(y / max, 1) : 0})`;
        if (navbar) navbar.classList.toggle('scrolled', y > 24);
        if (toTop) toTop.classList.toggle('show', y > window.innerHeight * 0.8);
        // L'écran du héros se redresse en défilant
        if (screen && !reduceMotion) {
            const p = Math.min(y / (window.innerHeight * 0.55), 1);
            if (p !== penche) {
                penche = p;
                screen.style.setProperty('--tilt', `${(14 * (1 - p)).toFixed(2)}deg`);
                screen.style.setProperty('--sc', (0.94 + 0.06 * p).toFixed(3));
            }
        }
    };
    let ticking = false;
    let lastScroll = -1000;
    window.addEventListener('scroll', () => {
        lastScroll = performance.now();
        if (ticking) return;
        ticking = true;
        requestAnimationFrame(() => { onScroll(); ticking = false; });
    }, { passive: true });
    onScroll();

    /* ---------- Dégradé du titre : 20 images/s, en attente pendant le défilement ---------- */
    if (!reduceMotion) {
        let pan = 0;
        const titres = [...document.querySelectorAll('.text-vibrant')];
        setInterval(() => {
            if (document.hidden || performance.now() - lastScroll < 150) return;
            pan = (pan + 200 * 50 / 7000) % 200;
            titres.forEach((t) => { if (!t.closest('.en-pause, .line:has(.lettre), [data-lettres]:not(.pret)')) t.style.backgroundPosition = `${pan.toFixed(1)}% center`; });
        }, 50);
    }

    /* ---------- Terminal : lignes affichées une à une ---------- */
    document.querySelectorAll('.terminal[data-type]').forEach((term) => {
        const lines = [...term.querySelectorAll('.term-line')];
        const showAll = () => lines.forEach((l) => l.classList.add('on'));
        if (reduceMotion) { showAll(); return; }
        onVisible(term, () => {
            let i = 0;
            const next = () => {
                if (i >= lines.length) return;
                const line = lines[i++];
                line.classList.add('on');
                const delay = line.hasAttribute('data-cmd') ? 260 : (parseInt(line.dataset.wait, 10) || 140) * 0.4;
                setTimeout(next, delay);
            };
            setTimeout(next, 60);
        }, 0.35);
    });

    /* ---------- Fenêtres : elles sortent de l'élément cliqué et y retournent ---------- */
    const VIF = 'cubic-bezier(.16, .84, .3, 1)';
    const versElement = (el, source) => {
        const a = el.getBoundingClientRect();
        const b = source.getBoundingClientRect();
        return `translate(${b.left + b.width / 2 - a.left - a.width / 2}px, ${b.top + b.height / 2 - a.top - a.height / 2}px) scale(${Math.max(b.width / a.width, 0.12)})`;
    };
    const sortirDe = (el, source) => {
        if (reduceMotion || !el.animate || !source) return;
        el.animate([
            { transform: versElement(el, source), easing: VIF },
            { transform: 'translate(0, -5px) scale(1.008)', offset: 0.58, easing: 'ease-in-out' },
            { transform: 'none' },
        ], { duration: 460 });
    };
    const rentrerDans = (el, source) => {
        if (reduceMotion || !el.animate || !source) return;
        el.animate([{ transform: 'none' }, { transform: versElement(el, source) }], { duration: 180, easing: 'cubic-bezier(.5, 0, .8, .4)' });
    };
    // Changement d'image ou d'application : arrive du côté demandé, lisible tout de suite
    const glisser = (el, dir, ecart) => {
        if (reduceMotion || !el.animate) return;
        el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 110 });
        el.animate([
            { transform: `translateX(${dir * ecart}px) scale(.95)`, easing: VIF },
            { transform: `translateX(${dir * -5}px) scale(1.004)`, offset: 0.56, easing: 'ease-in-out' },
            { transform: 'none' },
        ], { duration: 460 });
    };

    /* ---------- Visionneuse d'images ---------- */
    const shots = [...document.querySelectorAll('[data-shot]')];
    const lb = document.getElementById('lightbox');
    if (lb && shots.length) {
        const img = lb.querySelector('img');
        const cap = lb.querySelector('figcaption');
        const count = lb.querySelector('[data-lb-count]');
        let index = 0;
        let lastFocus = null;
        const render = () => {
            const s = shots[index];
            img.src = s.dataset.shot;
            img.alt = s.querySelector('img')?.alt || '';
            cap.textContent = s.dataset.caption || '';
            count.textContent = `${index + 1} / ${shots.length}`;
        };
        const open = (i) => {
            index = i;
            lastFocus = document.activeElement;
            render();
            lb.classList.add('open');
            const partir = () => sortirDe(img, shots[i]);
            if (img.complete && img.naturalWidth) partir(); else img.addEventListener('load', partir, { once: true });
            lb.setAttribute('aria-hidden', 'false');
            document.body.style.overflow = 'hidden';
            lb.querySelector('.lb-close').focus();
        };
        const close = () => {
            rentrerDans(img, shots[index]);
            lb.classList.remove('open');
            lb.setAttribute('aria-hidden', 'true');
            document.body.style.overflow = '';
            if (lastFocus) lastFocus.focus();
        };
        const go = (d) => { index = (index + d + shots.length) % shots.length; render(); glisser(img, d, 140); };
        shots.forEach((s, i) => s.addEventListener('click', () => open(i)));
        lb.querySelector('.lb-close').addEventListener('click', close);
        lb.querySelector('.lb-prev').addEventListener('click', () => go(-1));
        lb.querySelector('.lb-next').addEventListener('click', () => go(1));
        lb.addEventListener('click', (e) => { if (e.target === lb) close(); });
        document.addEventListener('keydown', (e) => {
            if (!lb.classList.contains('open')) return;
            if (e.key === 'Escape') close();
            if (e.key === 'ArrowLeft') go(-1);
            if (e.key === 'ArrowRight') go(1);
        });
        // Balayage sur mobile
        let sx = null;
        lb.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; }, { passive: true });
        lb.addEventListener('touchend', (e) => {
            if (sx === null) return;
            const dx = e.changedTouches[0].clientX - sx;
            if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1);
            sx = null;
        });
    }

    /* ---------- Aperçu des applications (CloudOS) et des agents (agent-home) ---------- */
    const modal = document.getElementById('app-modal');
    const cards = [...document.querySelectorAll('.app-card')];
    if (modal && cards.length) {
        const q = (sel) => modal.querySelector(sel);
        const panel = q('.am-panel');
        const frame = q('.am-frame');
        const shotBox = q('.am-shot');
        const shotImg = q('.am-shot img');
        const thumbs = q('.am-thumbs');
        const list = q('.am-list');
        const tags = q('.am-tags');
        const make = (tag, cls, text) => { const el = document.createElement(tag); if (cls) el.className = cls; if (text) el.textContent = text; return el; };

        // Contenu de chaque aperçu : lu dans le <template class="app-data"> de la carte
        const apps = cards.map((card) => {
            const c = card.querySelector('template.app-data')?.content || document.createDocumentFragment();
            return {
                card,
                name: card.querySelector('.app-open').textContent.trim(),
                desc: (c.querySelector('[data-desc]') || card.querySelector('p'))?.textContent.trim() || '',
                icon: card.querySelector('.icon-tile'),
                shots: [...c.querySelectorAll('img')].map((i) => ({
                    src: i.getAttribute('src'), w: i.getAttribute('width'), h: i.getAttribute('height'),
                    alt: i.getAttribute('alt') || '', url: i.dataset.url || '', label: i.dataset.label || '',
                })),
                items: [...c.querySelectorAll('li')].map((li) => li.textContent.trim()),
                tags: (c.querySelector('[data-tags]')?.textContent || '').split('·').map((t) => t.trim()).filter(Boolean),
            };
        });

        let current = 0;
        let lastFocus = null;

        const showShot = (k) => {
            const s = apps[current].shots[k];
            frame.hidden = !s;
            if (!s) return;
            shotBox.classList.remove('loaded');
            shotImg.onload = () => shotBox.classList.add('loaded');
            shotImg.width = s.w;
            shotImg.height = s.h;
            shotImg.alt = s.alt;
            shotImg.src = s.src;
            shotBox.href = s.src;
            if (shotImg.complete && shotImg.naturalWidth) shotBox.classList.add('loaded');
            q('[data-am-url]').textContent = s.url;
            thumbs.querySelectorAll('button').forEach((b, n) => b.setAttribute('aria-pressed', String(n === k)));
        };

        const render = () => {
            const a = apps[current];
            const prev = apps[(current - 1 + apps.length) % apps.length];
            const next = apps[(current + 1) % apps.length];
            q('#am-title').textContent = a.name;
            q('.am-desc').textContent = a.desc;
            q('[data-am-count]').textContent = `${current + 1} / ${apps.length}`;
            q('.am-icon').replaceChildren(a.icon.cloneNode(true));
            thumbs.replaceChildren(...(a.shots.length > 1 ? a.shots.map((s, k) => {
                const b = make('button', 'am-thumb', s.label);
                b.type = 'button';
                b.addEventListener('click', () => showShot(k));
                return b;
            }) : []));
            showShot(0);
            list.replaceChildren(...a.items.map((t) => make('li', '', t)));
            tags.replaceChildren(...a.tags.map((t) => make('span', '', t)));
            q('.am-prev b').textContent = prev.name;
            q('.am-next b').textContent = next.name;
            q('.am-prev').setAttribute('aria-label', `${modal.dataset.prevLabel || 'Application précédente'} : ${prev.name}`);
            q('.am-next').setAttribute('aria-label', `${modal.dataset.nextLabel || 'Application suivante'} : ${next.name}`);
            modal.querySelectorAll('.am-body, .am-stage, .am-info').forEach((el) => { el.scrollTop = 0; });
            // Précharge la première capture des applications voisines
            [prev, next].forEach((n) => { if (n.shots[0]) new Image().src = n.shots[0].src; });
        };

        const animateIn = (dir) => {
            if (reduceMotion || !frame.animate) return;
            if (dir) glisser(frame, dir, 110);
            // Le texte est lisible d'emblée ; seules les lignes finissent de se placer
            [...list.children, ...tags.children].forEach((el, k) => {
                const delay = 40 + k * 20;
                el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 100, delay, fill: 'backwards' });
                el.animate([{ transform: `translateX(${(dir || 1) * 26}px)`, easing: VIF }, { transform: `translateX(${(dir || 1) * -2}px)`, offset: 0.56, easing: 'ease-in-out' }, { transform: 'none' }], { duration: 420, delay, fill: 'backwards' });
            });
            const icone = q('.am-icon').firstElementChild;
            if (icone) icone.animate([{ transform: 'rotate(-110deg) scale(.3)', easing: VIF }, { transform: 'rotate(8deg) scale(1.12)', offset: 0.54, easing: 'ease-in-out' }, { transform: 'none' }], { duration: 520 });
        };

        const open = (i) => {
            current = i;
            lastFocus = document.activeElement;
            render();
            modal.classList.add('open');
            modal.setAttribute('aria-hidden', 'false');
            document.body.style.overflow = 'hidden';
            sortirDe(panel, apps[i].card);
            animateIn(0);
            q('.am-close').focus({ preventScroll: true });
        };
        const close = () => {
            rentrerDans(panel, apps[current].card);
            modal.classList.remove('open');
            modal.setAttribute('aria-hidden', 'true');
            document.body.style.overflow = '';
            if (lastFocus) lastFocus.focus({ preventScroll: true });
        };
        const go = (d) => { current = (current + d + apps.length) % apps.length; render(); animateIn(d); };

        apps.forEach((a, i) => a.card.addEventListener('click', () => open(i)));
        q('.am-close').addEventListener('click', close);
        q('.am-prev').addEventListener('click', () => go(-1));
        q('.am-next').addEventListener('click', () => go(1));
        modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
        document.addEventListener('keydown', (e) => {
            if (!modal.classList.contains('open')) return;
            if (e.key === 'Escape') { e.preventDefault(); close(); }
            else if (e.key === 'ArrowLeft') go(-1);
            else if (e.key === 'ArrowRight') go(1);
            else if (e.key === 'Tab') {
                // Garde le focus dans la fenêtre
                const f = [...panel.querySelectorAll('button')].filter((el) => el.offsetParent !== null);
                const first = f[0];
                const last = f[f.length - 1];
                if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
                else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
            }
        });
    }
})();
