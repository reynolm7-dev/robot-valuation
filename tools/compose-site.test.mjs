// The page builder behind the public website: what a page file may hold, and what stops a build.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { baseLinks, brokenAnchors, checkPage, composePage, fill, mailto, navHtml, pagePath, readPage, relativeLinks, statusHtml, visibleText } from './compose-site.mjs';

const site = JSON.parse(readFileSync(new URL('../site/_site.json', import.meta.url), 'utf8'));
const layout = readFileSync(new URL('../site/_layout.html', import.meta.url), 'utf8');
const PAGE = '<!--page\ntitle: Robots: Halberd\ndescription: Which robots Halberd reads today.\nnav: robots\nstyles: connect, robots\n-->\n<h1>Robots</h1><p>{{contact}} <!--status ur--></p><a href="/trial/">Try</a>';
const parts = { mark: '<svg class="mark"></svg>' }, values = { contact: 'a&b@example.com', build: { year: 2026 } };

test('a page file gives its settings and its content', () => {
  const { settings, body } = readPage(PAGE);
  assert.deepEqual(settings, { title: 'Robots: Halberd', description: 'Which robots Halberd reads today.', nav: 'robots', styles: 'connect, robots' });
  assert.ok(body.startsWith('<h1>Robots</h1>'));
});

test('a page without settings, or with a setting nobody knows, stops the build', () => {
  assert.throws(() => readPage('<h1>Hi</h1>', 'x.html'), /x\.html: start the page/);
  assert.throws(() => readPage('<!--page\ntitle: A\ndescription: B\ncolour: red\n-->\n'), /"colour: red" is not a page setting/);
  assert.throws(() => readPage('<!--page\ntitle: A\n-->\n'), /needs a description/);
});

test('names are filled in and escaped, and an unknown name stops the build', () => {
  const ctx = { site, values: { a: '<b>', n: { m: 3 } }, parts: { one: 'x<!--part two-->', two: '{{n.m}}' } };
  assert.equal(fill('{{a}} <!--part one-->', ctx), '&lt;b&gt; x3');
  assert.throws(() => fill('{{gone}}', ctx, 'p.html'), /p\.html: nothing called \{\{gone\}\}/);
  assert.throws(() => fill('{{n}}', ctx), /nothing called \{\{n\}\}/);
  assert.throws(() => fill('<!--part gone-->', ctx), /no part called "gone"/);
  assert.throws(() => fill('<!--part loop-->', { ...ctx, parts: { loop: '<!--part loop-->' } }), /includes itself/);
});

test('only what works today gets the solid line', () => {
  assert.equal(statusHtml(site, 'ur'), '<span class="status">Today</span>');
  for (const id of ['opcua', 'mqtt', 'fanuc', 'abb', 'kuka', 'mobile', 'humanoid']) assert.match(statusHtml(site, id), /^<span class="status later">(In testing|Planned|Support in development)</, id);
  assert.throws(() => statusHtml(site, 'siemens'), /no status called "siemens"/);
});

test('the trial and terms buttons open an email with the request filled in', () => {
  assert.equal(mailto('me@example.com', site.mail.trial), 'mailto:me@example.com?subject=Free%20monitoring%20trial&body=Robot%20%28model%20and%20rough%20age%29%3A%0AWhat%20it%20does%3A%0ACompany%20and%20town%3A%0AA%20good%20time%20for%20a%2015-minute%20call%3A%0A');
  assert.equal(mailto('me@example.com', site.mail.terms), 'mailto:me@example.com?subject=Monitoring%20trial%20terms&body=Please%20send%20me%20the%20one-page%20trial%20terms.%0A');
});

test('links from the root become relative to the page, or carry the base path on the 404', () => {
  const html = '<a href="/">h</a><a href="/robots/#arms">r</a><img src="/img/a.png" srcset="/img/a.png 1x, /img/b.png 2x"><a href="//cdn.example">x</a><a href="https://example.com/">y</a><a href="#main">z</a>';
  assert.equal(relativeLinks(html, 'index.html'), '<a href="./">h</a><a href="robots/#arms">r</a><img src="img/a.png" srcset="img/a.png 1x, img/b.png 2x"><a href="//cdn.example">x</a><a href="https://example.com/">y</a><a href="#main">z</a>');
  assert.match(relativeLinks(html, 'robots/index.html'), /href="\.\.\/">h.*href="\.\.\/robots\/#arms".*srcset="\.\.\/img\/a\.png 1x, \.\.\/img\/b\.png 2x"/);
  assert.match(baseLinks(html, '/robot-valuation/'), /href="\/robot-valuation\/">h.*src="\/robot-valuation\/img\/a\.png"/);
  assert.equal(pagePath('robots/index.html'), '/robots/'); assert.equal(pagePath('index.html'), '/'); assert.equal(pagePath('privacy.html'), '/privacy.html');
});

test('the menu marks the page you are on, once', () => {
  assert.equal((navHtml(site, 'robots').match(/aria-current="page"/g) || []).length, 1);
  assert.match(navHtml(site, 'trial'), /class="btn small" href="\/trial\/" aria-current="page"/);
  assert.doesNotMatch(navHtml(site, undefined), /aria-current/);
});

test('a page comes out whole: one frame, nothing left to fill, nothing to complain about', () => {
  const html = composePage({ file: 'robots/index.html', text: PAGE, layout, site, parts, values });
  assert.match(html, /<title>Robots: Halberd<\/title>/); assert.match(html, /a&amp;b@example\.com/);
  assert.match(html, /assets\/connect\.css[\s\S]*assets\/robots\.css/);
  assert.deepEqual(checkPage(html, 'robots/index.html', { banned: site.banned }), []);
});

test('the checks find what is wrong with a page', () => {
  const bad = '<html><title>T</title><main><h1>a</h1><h1>b</h1><img src="x.png"><p id="a">Read-only</p><p id="a">{{left}}</p></main>';
  const found = checkPage(bad, 'p.html', { banned: site.banned }).join('\n');
  for (const want of [/no description/, /2 main headings/, /no <main id="main">/, /no language/, /without alt text/, /without its size/, /"a" is used twice/, /\{\{left\}\} was not filled in/, /"Read-only" can't go on the site/]) assert.match(found, want);
});

test('banned words are found in what a reader sees or hears, not in code', () => {
  assert.match(visibleText('<img alt="a pit crew"><script>readOnly</script><p>We&nbsp;read</p>'), /We read.*a pit crew/);
  assert.doesNotMatch(visibleText('<style>.read-only{}</style><!-- read-only -->'), /read-only/);
});

test('a link to a place on a page needs that place', () => {
  const pages = new Map([['index.html', '<a href="robots/#arms">x</a><a href="robots/#legs">y</a><a href="#top">z</a><b id="top"></b>'], ['robots/index.html', '<b id="arms"></b><a href="../#flow">w</a>']]);
  assert.deepEqual(brokenAnchors(pages), ['index.html: robots/#legs (no "legs" on that page)', 'robots/index.html: ../#flow (no "flow" on that page)']);
});

test('every link in the menu and the footer has words and starts at the site root', () => {
  for (const l of [...site.nav, site.cta, ...site.footer.flatMap(g => g.links)]) { assert.ok(l.text, JSON.stringify(l)); assert.match(l.href, /^\//, l.text); }
});
