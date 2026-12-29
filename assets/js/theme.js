/* =========================================================
   THÈME CLAIR / SOMBRE
   ---------------------------------------------------------
   Le site s'ouvre en clair ; le visiteur choisit avec le bouton.
   Son choix suit d'une page à l'autre dans l'onglet (window.name) :
   rien n'est enregistré dans le navigateur.
   Chargé dans <head>, avant l'affichage, pour éviter tout flash.
   ========================================================= */
(() => {
    const racine = document.documentElement;
    const choisi = () => (/^demo-theme:(dark|light)$/.exec(window.name || '') || [])[1] || 'light';
    const meta = document.querySelector('meta[name="theme-color"]');
    const couleur = meta && meta.content;

    const appliquer = (theme) => {
        racine.dataset.theme = theme;
        if (meta) meta.content = theme === 'dark' ? '#020617' : couleur;
        document.querySelectorAll('.choix-theme [data-choix]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.choix === theme)));
    };

    appliquer(choisi());
    document.addEventListener('DOMContentLoaded', () => {
        appliquer(choisi());
        document.addEventListener('click', (e) => {
            const b = e.target.closest('.choix-theme [data-choix]');
            if (!b) return;
            const theme = b.dataset.choix;
            window.name = `demo-theme:${theme}`;
            if (theme === racine.dataset.theme) return;
            // Le nouveau thème s'ouvre en cercle depuis le bouton
            if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) { appliquer(theme); return; }
            const r = b.getBoundingClientRect();
            const x = r.left + r.width / 2;
            const y = r.top + r.height / 2;
            const rayon = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
            racine.classList.add('bascule-theme');
            const passage = document.startViewTransition(() => appliquer(theme));
            passage.ready.then(() => racine.animate(
                { clipPath: [`circle(0 at ${x}px ${y}px)`, `circle(${rayon}px at ${x}px ${y}px)`] },
                { duration: 520, easing: 'cubic-bezier(.4, 0, .3, 1)', pseudoElement: '::view-transition-new(root)' },
            )).catch(() => {});
            passage.finished.finally(() => racine.classList.remove('bascule-theme'));
        });
    });
    // Arrivée par un lien du site : la capture est déjà à l'écran, son entrée n'est pas rejouée
    window.addEventListener('pagereveal', (e) => { if (e.viewTransition) racine.classList.add('arrive'); });
    // Page rouverte avec le bouton « précédent » : reprendre le dernier choix
    window.addEventListener('pageshow', (e) => { if (e.persisted) appliquer(choisi()); });
})();
