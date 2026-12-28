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
            window.name = `demo-theme:${b.dataset.choix}`;
            appliquer(b.dataset.choix);
        });
    });
    // Page rouverte avec le bouton « précédent » : reprendre le dernier choix
    window.addEventListener('pageshow', (e) => { if (e.persisted) appliquer(choisi()); });
})();
