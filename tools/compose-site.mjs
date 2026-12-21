// Puts the public website's pages into one frame. The frame (header, menu, footer, preview tags) is site/_layout.html,
// the words and links it shares are in site/_site.json, and each page file holds only its own content. site/README.md
// says how to add a page. Pure functions, no files and no network: tools/build-site.mjs reads and writes.
//
// In a page, the layout or a part:
//   {{contact}}        text from _site.json or the build's figures; escaped, so it is safe in a heading or an attribute
//   <!--part mark-->   HTML from site/_parts/, or drawn by the build (tools/site-figures.mjs)
//   <!--status ur-->   whether something works today, from _site.json, so no two pages can disagree
//   href="/robots/"    links start at the site's root; the build makes them relative to the page
// A name nobody knows stops the build, so a typo can't reach the site.

export const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const SETTINGS = ['title', 'description', 'share', 'nav', 'styles', 'scripts', 'class', 'robots'];

// A page file opens with a comment that holds its settings, one "name: value" to a line.
export function readPage(text, file = 'page') {
  const m = text.match(/^\s*<!--page\n([\s\S]*?)\n-->\n?/);
  if (!m) throw new Error(`${file}: start the page with a <!--page … --> comment that gives its title and description`);
  const settings = {};
  for (const line of m[1].split('\n')) {
    if (!line.trim()) continue;
    const k = line.match(/^\s*([a-z]+):\s*(.*?)\s*$/);
    if (!k || !SETTINGS.includes(k[1])) throw new Error(`${file}: "${line.trim()}" is not a page setting (${SETTINGS.join(', ')})`);
    settings[k[1]] = k[2];
  }
  for (const k of ['title', 'description']) if (!settings[k]) throw new Error(`${file}: the page needs a ${k}`);
  return { settings, body: text.slice(m[0].length) };
}

const lookup = (values, path) => path.split('.').reduce((o, k) => o?.[k], values);

// Whether something works today: a short line, solid for yes and dashed for not yet, and the words.
export function statusHtml(site, id, file = 'page') {
  const state = site.status?.[id], words = site.statusWords?.[state];
  if (!words) throw new Error(`${file}: no status called "${id}" in _site.json`);
  return `<span class="status${state === 'today' ? '' : ' later'}">${esc(words)}</span>`;
}

export function fill(html, { values, parts, site }, file = 'page', inside = []) {
  return html
    .replace(/<!--status ([\w-]+)-->/g, (_, id) => statusHtml(site, id, file))
    .replace(/<!--part ([\w-]+)-->/g, (_, name) => {
      if (parts[name] == null) throw new Error(`${file}: no part called "${name}"`);
      if (inside.includes(name)) throw new Error(`${file}: the part "${name}" includes itself`);
      return fill(parts[name], { values, parts, site }, `${file} (part ${name})`, [...inside, name]).trim();
    })
    .replace(/\{\{([\w.-]+)\}\}/g, (_, path) => {
      const v = lookup(values, path);
      if (v == null || typeof v === 'object') throw new Error(`${file}: nothing called {{${path}}}`);
      return esc(v);
    });
}

// A mailto link with the subject and the questions filled in. mail: { subject, lines }.
export function mailto(address, { subject, lines }) {
  const enc = s => encodeURIComponent(s).replace(/[!'()*]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
  return `mailto:${address}?subject=${enc(subject)}&body=${enc(lines.map(l => l + '\n').join(''))}`;
}

const link = (l, here) => `<a href="${esc(l.href)}"${here ? ' aria-current="page"' : ''}>${esc(l.text)}</a>`;
export const navHtml = (site, current) => `<ul>${site.nav.map(l => `<li>${link(l, l.id === current)}</li>`).join('')}</ul>\n    `
  + `<a class="btn small" href="${esc(site.cta.href)}"${site.cta.id === current ? ' aria-current="page"' : ''}>${esc(site.cta.text)}</a>`;
export const footerHtml = (site, current) => site.footer.map(g =>
  `<div><h2>${esc(g.title)}</h2><ul>${g.links.map(l => `<li>${link(l, l.id && l.id === current)}</li>`).join('')}</ul></div>`).join('\n      ');

// The page's own address: robots/index.html is /robots/, privacy.html is /privacy.html.
export const pagePath = file => '/' + file.replace(/(^|\/)index\.html$/, '$1');

const ATTR = /\b(href|src|action)="(\/(?!\/)[^"]*)"/g, SET = /\b(srcset|imagesrcset)="([^"]*)"/g;
const rewrite = (html, to) => html.replace(ATTR, (_, a, u) => `${a}="${to(u)}"`)
  .replace(SET, (_, a, list) => `${a}="${list.split(',').map(x => { const t = x.trim(); return /^\/(?!\/)/.test(t) ? to(t) : t; }).join(', ')}"`);

// Links from the root become relative to the page, so the site works at /robot-valuation/ and on a domain of its own.
export function relativeLinks(html, file) {
  const up = '../'.repeat(file.split('/').length - 1);
  return rewrite(html, u => (up + u.slice(1)) || './');
}
// The 404 is served at any depth, so its links carry the site's own base path instead ("/robot-valuation/" or "/").
export const baseLinks = (html, base) => rewrite(html, u => base + u.slice(1));

// One page: its content filled in and placed in the frame. tags: the preview tags and icons, already made for this page.
export function composePage({ file, text, layout, site, parts = {}, values = {}, tags = '' }) {
  const { settings: s, body } = readPage(text, file);
  const v = { ...values, page: { title: s.title, description: s.description, class: s.class || 'page' } };
  const list = k => (s[k] || '').split(',').map(x => x.trim()).filter(Boolean);
  const own = {
    ...parts,
    main: body,
    nav: navHtml(site, s.nav),
    footer: footerHtml(site, s.nav),
    tags,
    robots: s.robots ? `<meta name="robots" content="${esc(s.robots)}">` : '',
    styles: list('styles').map(f => `<link rel="stylesheet" href="/assets/${esc(f)}.css">`).join('\n'),
    scripts: list('scripts').map(f => `<script src="/assets/${esc(f)}.js" defer></script>`).join('\n'),
  };
  return fill(layout, { values: v, parts: own, site }, file).replace(/\n{2,}/g, '\n');
}

// What a reader sees: no tags, no styles, no scripts. Alt text and labels count too.
export function visibleText(html) {
  const spoken = [...html.matchAll(/\b(?:alt|aria-label|content|title)="([^"]*)"/g)].map(m => m[1]).join(' ');
  return (html.replace(/<(style|script|svg)\b[\s\S]*?<\/\1>/g, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]+>/g, ' ') + ' ' + spoken)
    .replace(/&nbsp;/g, ' ').replace(/&#39;|&rsquo;/g, "'").replace(/&amp;/g, '&').replace(/\s+/g, ' ');
}

// Everything wrong with a finished page, as sentences. An empty list means it can go out.
export function checkPage(html, file, { banned = [] } = {}) {
  const out = [], say = m => out.push(`${file}: ${m}`);
  const title = html.match(/<title>([^<]*)<\/title>/)?.[1]?.trim(), desc = html.match(/<meta name="description" content="([^"]*)"/)?.[1];
  if (!title) say('no title'); else if (title.length > 70) say(`the title is ${title.length} characters; keep it to 70`);
  if (!desc) say('no description'); else if (desc.length > 230) say(`the description is ${desc.length} characters; keep it to 230`);
  const h1 = (html.match(/<h1[\s>]/g) || []).length;
  if (h1 !== 1) say(`${h1} main headings (h1); a page needs one`);
  if (!/<main[^>]*\bid="main"/.test(html)) say('no <main id="main">, where the skip link goes');
  if (!/<html[^>]*\blang="/.test(html)) say('no language on <html>');
  for (const [tag] of html.matchAll(/<img\b[^>]*>/g)) {
    if (!/\balt="/.test(tag)) say(`an image without alt text: ${tag.slice(0, 80)}`);
    if (!/\bwidth="\d/.test(tag) || !/\bheight="\d/.test(tag)) say(`an image without its size, so the page jumps: ${tag.slice(0, 80)}`);
  }
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]), twice = ids.filter((x, i) => ids.indexOf(x) !== i);
  if (twice.length) say(`the id "${twice[0]}" is used twice`);
  const left = html.match(/\{\{[^}]*\}\}|<!--(?:part|status|page)\b[^>]*-->/);
  if (left) say(`${left[0]} was not filled in`);
  const text = visibleText(html);
  for (const b of banned) { const m = text.match(new RegExp(b.pattern, 'i')); if (m) say(`"${m[0]}" can't go on the site: ${b.why}`); }
  return out;
}

// Every #fragment a page links to on this site has to exist. pages: Map of file name to its HTML.
export function brokenAnchors(pages) {
  const ids = new Map([...pages].map(([f, h]) => [f, new Set([...h.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]))])), out = [];
  for (const [file, html] of pages) for (const [, url] of html.matchAll(/\bhref="([^"]*#[^"]*)"/g)) {
    if (/^[a-z]+:/i.test(url)) continue;
    const [path, frag] = url.split('#');
    const at = new URL(path.split('?')[0] || pagePath(file).split('/').pop() || './', 'http://x' + pagePath(file)).pathname;
    const target = (at.endsWith('/') ? at + 'index.html' : at).slice(1);
    if (frag && ids.has(target) && !ids.get(target).has(frag)) out.push(`${file}: ${url} (no "${frag}" on that page)`);
  }
  return out;
}
