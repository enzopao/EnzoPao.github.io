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

    /* ---------- Apparition au défilement ---------- */
    const reveals = document.querySelectorAll('.reveal');
    reveals.forEach((el) => {
        [...el.querySelectorAll('.reveal-child, .lift, .flow-link')]
            .filter((c) => c.parentElement.closest('.reveal') === el)
            .forEach((c, i) => c.style.setProperty('--i', i));
    });
    const onVisible = (el, cb, threshold = 0.12) => {
        if (!('IntersectionObserver' in window)) { cb(); return; }
        const io = new IntersectionObserver((entries) => {
            entries.forEach((entry) => {
                if (entry.isIntersecting) { cb(); io.disconnect(); }
            });
        }, { threshold, rootMargin: '0px 0px -6% 0px' });
        io.observe(el);
    };
    reveals.forEach((el) => onVisible(el, () => el.classList.add('is-visible')));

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
            const dur = 1600;
            const step = (now) => {
                const p = Math.min((now - start) / dur, 1);
                const eased = 1 - Math.pow(1 - p, 4);
                show(Math.round(target * eased));
                if (p < 1) requestAnimationFrame(step);
            };
            requestAnimationFrame(step);
        }, 0.6);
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
            titres.forEach((t) => { if (!t.closest('.en-pause')) t.style.backgroundPosition = `${pan.toFixed(1)}% center`; });
        }, 50);
    }

    /* ---------- Halo qui suit la souris ---------- */
    if (canHover) {
        document.querySelectorAll('.spotlight').forEach((card) => {
            card.addEventListener('pointermove', (e) => {
                const r = card.getBoundingClientRect();
                card.style.setProperty('--mx', `${e.clientX - r.left}px`);
                card.style.setProperty('--my', `${e.clientY - r.top}px`);
            });
        });
    }

    /* ---------- Parallaxe des pastilles du héros ---------- */
    const hero = document.querySelector('[data-hero]');
    if (hero && canHover && !reduceMotion) {
        const layers = hero.querySelectorAll('[data-depth]');
        hero.addEventListener('pointermove', (e) => {
            const r = hero.getBoundingClientRect();
            const x = (e.clientX - r.left) / r.width - 0.5;
            const y = (e.clientY - r.top) / r.height - 0.5;
            layers.forEach((l) => {
                const d = parseFloat(l.dataset.depth);
                l.style.translate = `${(x * d).toFixed(1)}px ${(y * d).toFixed(1)}px`;
            });
        });
        hero.addEventListener('pointerleave', () => layers.forEach((l) => { l.style.translate = '0px 0px'; }));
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
                const delay = line.hasAttribute('data-cmd') ? 650 : (parseInt(line.dataset.wait, 10) || 140);
                setTimeout(next, delay);
            };
            setTimeout(next, 250);
        }, 0.35);
    });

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
            lb.setAttribute('aria-hidden', 'false');
            document.body.style.overflow = 'hidden';
            lb.querySelector('.lb-close').focus();
        };
        const close = () => {
            lb.classList.remove('open');
            lb.setAttribute('aria-hidden', 'true');
            document.body.style.overflow = '';
            if (lastFocus) lastFocus.focus();
        };
        const go = (d) => { index = (index + d + shots.length) % shots.length; render(); };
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
            const ease = 'cubic-bezier(.22, 1, .36, 1)';
            frame.animate([{ opacity: 0, transform: `translateX(${dir * 32}px) scale(.98)` }, { opacity: 1, transform: 'none' }], { duration: 480, easing: ease });
            [...list.children, ...tags.children].forEach((el, k) => el.animate(
                [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }],
                { duration: 420, delay: 90 + k * 35, easing: ease, fill: 'backwards' },
            ));
        };

        const open = (i) => {
            current = i;
            lastFocus = document.activeElement;
            render();
            modal.classList.add('open');
            modal.setAttribute('aria-hidden', 'false');
            document.body.style.overflow = 'hidden';
            animateIn(0);
            q('.am-close').focus({ preventScroll: true });
        };
        const close = () => {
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
