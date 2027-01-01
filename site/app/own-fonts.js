// Reports are whole pages, and the kept ones ask Google for their lettering. Shown in the app or from a private link they use the site's own
// copy instead, so nobody's address goes to Google (site/privacy.html says so; tools/checks/pages/outside.cjs checks it).
const FILES = [['Cormorant Garamond', 'cormorant-garamond', '500 700'], ['Source Sans 3', 'source-sans-3', '400 700']];
const LINK = /<link\b[^>]*fonts\.googleapis\.com[^>]*>/g;
export const fontStyle = base => `<style>${FILES.flatMap(([name, file, weight]) => ['latin-ext', 'latin'].map(set => `@font-face{font-family:"${name}";font-weight:${weight};font-display:swap;src:url("${new URL(`../brand/fonts/${file}-${set}.woff2`, base).href}") format("woff2")${set === 'latin' ? ';unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215' : ''}}`)).join('')}</style>`;
export const ownFonts = (html, base = location.href) => String(html ?? '').replace(LINK, () => fontStyle(base));
