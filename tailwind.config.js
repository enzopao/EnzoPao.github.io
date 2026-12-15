// Configuration Tailwind du site (reprend celle qui était passée au CDN dans chaque page).
// Régénérer le CSS après avoir ajouté ou modifié des classes :
//   npx tailwindcss@3.4.17 -i assets/css/tailwind.src.css -o assets/css/tailwind.css --minify
module.exports = {
    content: ['./index.html', './mentions-legales.html', './projets/**/*.{html,js}'],
    theme: {
        extend: {
            fontFamily: {
                sans: ['"Plus Jakarta Sans"', 'system-ui', 'sans-serif'],
                mono: ['"JetBrains Mono"', 'ui-monospace', 'monospace'],
            },
        },
    },
};
