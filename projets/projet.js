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
    const onScroll = () => {
        const y = window.scrollY;
        const max = document.documentElement.scrollHeight - window.innerHeight;
        if (progress) progress.style.transform = `scaleX(${max > 0 ? Math.min(y / max, 1) : 0})`;
        if (navbar) navbar.classList.toggle('scrolled', y > 24);
        if (toTop) toTop.classList.toggle('show', y > window.innerHeight * 0.8);
        // L'écran du héros se redresse en défilant
        if (screen && !reduceMotion) {
            const p = Math.min(y / (window.innerHeight * 0.55), 1);
            screen.style.setProperty('--tilt', `${(14 * (1 - p)).toFixed(2)}deg`);
            screen.style.setProperty('--sc', (0.94 + 0.06 * p).toFixed(3));
        }
    };
    let ticking = false;
    window.addEventListener('scroll', () => {
        if (ticking) return;
        ticking = true;
        requestAnimationFrame(() => { onScroll(); ticking = false; });
    }, { passive: true });
    onScroll();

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
})();
