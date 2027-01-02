// Brand sweep: checks every app page (and the public pages) against the approved Halberd brand kit
// (brand-check/halberd) automatically, the same way the brand-check skill scores one asset.
// For each page it takes a full-page screenshot, measures the colours with brandcheck.py compare (CIEDE2000 against the
// kit's tokens), reads the type, labels and images from the DOM, writes a findings file per page and scores it with
// brandcheck.py score. Then it prints one line per page and writes a summary.
// Usage: node tools/checks/brand-sweep.cjs http://localhost:8765/ [--fail-under 70] [--only overview,fleet] [--save]
// Output: findings, colour reads, screenshots and summary.md, in a temporary folder. With --save they go to
// brand-check/halberd/checks/sweep-<date>/, the record kept in the repo. A page whose colours can't be read fails the check.
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs'); const os = require('os'); const path = require('path');

const BASE = (process.argv[2] || 'http://localhost:8765/').replace(/\/?$/, '/');
const after = flag => process.argv.find((a, i) => process.argv[i - 1] === flag);
const FAIL_UNDER = Number(after('--fail-under') || 0), ONLY = after('--only')?.split(','), SAVE = process.argv.includes('--save');
const [PART, PARTS] = (after('--slice') || '1/1').split('/').map(Number);   // one share of the pages, for run-all.mjs
const ROOT = path.join(__dirname, '..', '..');
const KIT = path.join(ROOT, 'brand-check', 'halberd');
const BC = path.join(ROOT, '.claude', 'skills', 'brand-check', 'scripts', 'brandcheck.py');
const DATE = new Date().toISOString().slice(0, 10);
const OUT = SAVE ? path.join(KIT, 'checks', `sweep-${DATE}`) : fs.mkdtempSync(path.join(os.tmpdir(), 'halberd-brand-'));
fs.mkdirSync(path.join(OUT, 'shots'), { recursive: true });

// Every page people land on. Demo data, so the checks see full pages; one mixed-fleet page set for the other robots.
const A = 'app/?demo=1#/', M = 'app/?demo=mixed#/';
const PAGES = [
  ['public-home', ''], ['public-how', 'how-it-works/'], ['public-robots', 'robots/'], ['public-connections', 'connections/'],
  ['public-trial', 'trial/'], ['public-about', 'about/'], ['public-privacy', 'privacy.html'], ['public-terms', 'terms.html'],
  ['public-sample-report', 'monitoring/sample-report.html'],
  ['sign-in', 'app/'],
  ['overview', A + 'overview'], ['agent', A + 'agent'], ['tasks', A + 'tasks'], ['fleet', A + 'fleet'], ['production', A + 'production'],
  ['findings', A + 'findings'], ['finding', A + 'finding/20225300417%3ASafety%20stops'], ['maintenance', A + 'maintenance'], ['safety', A + 'safety'], ['financials', A + 'money'], ['cell', A + 'cell'], ['map', A + 'map'], ['plan', A + 'plan'],
  ['line', A + 'line'], ['today', A + 'today'], ['periods', A + 'periods'], ['jobs', A + 'jobs'], ['timeline', A + 'timeline'],
  ['scorecard', A + 'scorecard'], ['rules', A + 'rules'], ['shifts', A + 'shifts'], ['apps', A + 'apps'], ['connections', A + 'connections'],
  ['explore', A + 'explore'], ['reports', A + 'reports'], ['parts', A + 'parts'], ['quality', A + 'quality'], ['settings', A + 'settings'], ['connect', A + 'connect'], ['team', A + 'team'], ['site-data', A + 'site-data'],
  ['stock', A + 'stock'],
  ['people', A + 'people'], ['people-safety', A + 'people/safety'], ['people-report', A + 'people/report/2026-12'],
  ['profit', A + 'profit'],
  ['flow', A + 'flow'],
  ['readers', A + 'readers'],
  ['dashboards', A + 'dashboards'], ['pilot', A + 'dashboards/pilot'],
  ['orders', A + 'orders'],
  ['system', A + 'system'], ['robot', A + 'robot/20235300102'], ['robot-day', A + 'robot/20235300102/day'],
  ['robot-maintenance', A + 'robot/20235300102/maintenance'], ['robot-faults', A + 'robot/20235300102/faults'],
  ['robot-costs', A + 'robot/20235300102/costs'], ['robot-timeline', A + 'robot/20235300102/timeline'],
  ['mixed-overview', M + 'overview'], ['humanoid', M + 'fleet/H-014'], ['mobile-robot', M + 'fleet/AMR-008'],
  ['machine', M + 'machine/x-lathe'], ['intelligence', M + 'intelligence'], ['factories', M + 'factories'], ['factory-plan', M + 'factories/example'],
];

const FAMILIES_OK = /cormorant|source sans/i;
const run = (args) => execFileSync('python3', [BC, ...args], { encoding: 'utf8' });

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const rows = [], unread = [];
  for (const [name, url] of PAGES.filter(([n]) => !ONLY || ONLY.includes(n)).filter((_, i) => i % PARTS === PART - 1)) {
    const p = await ctx.newPage(); const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    try { await p.goto(BASE + url, { waitUntil: 'networkidle', timeout: 30000 }); } catch (e) { errs.push('load: ' + e.message.split('\n')[0]); }
    await p.waitForTimeout(1200);
    const shot = path.join(OUT, 'shots', `${name}.png`);
    await p.screenshot({ path: shot, fullPage: true });
    const dom = await p.evaluate(() => {
      const fam = {}, caps = [], tracked = [], tiny = [], dots = [], arrows = [];
      const vis = el => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
      for (const el of document.querySelectorAll('body *')) {
        if (!vis(el)) continue;
        const own = [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent.trim()).join(' ').trim();
        if (!own) continue;
        if (el.closest('code,pre,textarea,.share,.code')) continue;          // monospace is allowed for code and pasted data
        const cs = getComputedStyle(el), f = cs.fontFamily.split(',')[0].replace(/["']/g, '').trim();
        // SVG text is sized in drawing units: judge it by its size on screen.
        const px = el instanceof SVGElement ? el.getBoundingClientRect().height * 0.8 : parseFloat(cs.fontSize);
        fam[f] = (fam[f] || 0) + own.length;
        if (cs.textTransform === 'uppercase') caps.push(own.slice(0, 30));
        if (parseFloat(cs.letterSpacing) / parseFloat(cs.fontSize) > 0.06 && px >= 6) tracked.push(own.slice(0, 30));
        if (px < 12 && !el.closest('.iso-face-text, .iso svg text')) tiny.push(own.slice(0, 30));
        if (/\s·\s/.test(own)) dots.push(own.slice(0, 40));
        if ((el.closest('button,a.btn,[role=button]')) && /→|->/.test(own)) arrows.push(own.slice(0, 30));
      }
      const imgs = [...document.images].filter(vis).map(i => i.currentSrc || i.src);
      const raster = imgs.filter(s => /\.(png|jpe?g|webp|gif)(\?|$)/i.test(s) && !/^data:/.test(s));
      const svgs = [...document.querySelectorAll('svg')].filter(vis);
      const drawn = svgs.filter(s => { const r = s.getBoundingClientRect(); return r.width >= 64 && r.height >= 48; }).length
        + imgs.filter(s => /img\/drawn\//.test(s)).length;
      const isArt = v => /img\/drawn\//.test(v || '');
      const bgArt = [...document.querySelectorAll('*')].some(el => isArt(getComputedStyle(el).backgroundImage) || isArt(getComputedStyle(el, '::before').backgroundImage) || isArt(getComputedStyle(el, '::after').backgroundImage));
      return { fam, caps, tracked, tiny, dots, arrows, raster, drawn, bgArt, text: document.body.innerText.length };
    });
    await p.close();

    // Colour: measured.
    const colourFile = `${name}.colour.json`;
    // An older reading is never used in its place.
    fs.rmSync(path.join(OUT, colourFile), { force: true });
    try { run(['compare', KIT, shot, '--out', path.join(OUT, colourFile)]); }
    catch (e) { unread.push(name); console.log(`  ?  Not read    ${name}: ${String(e.stderr || e.message).trim().split('\n').at(-1)}`); continue; }

    // Type, layout, imagery, copy: read from the page.
    const total = Object.values(dom.fam).reduce((a, n) => a + n, 0) || 1;
    const offFam = Object.entries(dom.fam).filter(([f]) => !FAMILIES_OK.test(f) && !/monospace|ui-monospace|sfmono|menlo/i.test(f));
    const offShare = offFam.reduce((a, [, n]) => a + n, 0) / total;
    const r4 = offShare < 0.02 ? 'pass' : offShare < 0.15 ? 'partial' : 'fail';
    const r5 = dom.caps.length + dom.tracked.length + dom.dots.length + dom.arrows.length;
    const r7 = dom.tiny.length;
    const imageryScore = dom.raster.length ? 60 : (dom.drawn > 0 || dom.bgArt) ? 90 : 70;
    const findings = {
      asset: `${name} (${url || '/'}), 1440 wide, full page, sweep ${DATE}`,
      asset_quality: 'clear',
      color_compare: colourFile,
      categories: {
        typography: { token_score: Math.round(100 * (1 - offShare)), saw: `Families by text: ${Object.entries(dom.fam).sort((a, b) => b[1] - a[1]).map(([f, n]) => `${f} ${Math.round(100 * n / total)}%`).join(', ')}` },
        layout: { token_score: r7 ? 80 : 95, saw: `${r7} text runs under 12 px` },
        imagery: { token_score: imageryScore, saw: dom.raster.length ? `Raster images: ${dom.raster.map(s => s.split('/').pop()).join(', ')}` : dom.drawn || dom.bgArt ? `${dom.drawn} drawings or charts${dom.bgArt ? ', drawn background art' : ''}` : 'No drawing on the page' },
        copy: { token_score: r5 ? Math.max(60, 95 - 5 * r5) : 95, saw: `${dom.caps.length} uppercase, ${dom.tracked.length} letter-spaced, ${dom.dots.length} middle-dot, ${dom.arrows.length} arrow-button labels` },
      },
      rules: [
        { id: 'R4', category: 'typography', weight: 'must', result: r4, saw: offFam.length ? `Other families: ${offFam.map(([f, n]) => `${f} ${Math.round(100 * n / total)}%`).join(', ')}` : 'Cormorant Garamond and Source Sans 3 only', ...(r4 !== 'pass' ? { fix: 'Set headings in Cormorant Garamond and all other text in Source Sans 3' } : {}) },
        { id: 'R5', category: 'copy', weight: 'should', result: r5 === 0 ? 'pass' : r5 < 4 ? 'partial' : 'fail', saw: r5 ? [...dom.caps, ...dom.tracked, ...dom.dots, ...dom.arrows].slice(0, 6).join(' | ') : 'Sentence case, quiet labels', ...(r5 ? { fix: 'Sentence case, no letter spacing, no middle dots, no arrows on buttons' } : {}) },
        { id: 'R7', category: 'layout', weight: 'should', result: r7 === 0 ? 'pass' : 'partial', saw: r7 ? `Under 12 px: ${dom.tiny.slice(0, 4).join(' | ')}` : 'No text under 12 px', ...(r7 ? { fix: 'Raise these to at least 12 px' } : {}) },
        { id: 'R9', category: 'imagery', weight: 'should', result: dom.raster.length ? 'partial' : 'pass', saw: dom.raster.length ? `Raster images rather than drawings: ${dom.raster.map(s => s.split('/').pop()).join(', ')}` : 'No stock or raster images', ...(dom.raster.length ? { fix: 'Replace with lapis line drawings' } : {}) },
      ],
    };
    const fpath = path.join(OUT, `${name}.json`);
    fs.writeFileSync(fpath, JSON.stringify(findings, null, 2));
    let line = '';
    try { line = run(['score', fpath]).split('\n')[0]; } catch (e) { line = 'score failed'; }
    const m = line.match(/· (\d+) \/ 100 · ([^·]+) ·/);
    const res = JSON.parse(fs.readFileSync(fpath, 'utf8')).result || {};
    const colour = JSON.parse(fs.readFileSync(path.join(OUT, colourFile), 'utf8'));
    const top = colour.palette && colour.palette[0];
    rows.push({ name, url, score: m ? +m[1] : 0, band: m ? m[2].trim() : '?', colour: colour.color_token_score, ground: top ? `${top.hex} ${Math.round(top.share * 100)}%` : '', fam: offShare, imagery: findings.categories.imagery.saw, r5, r7, errs });
    console.log(`${String(m ? m[1] : '?').padStart(3)}  ${(m ? m[2].trim() : '?').padEnd(10)} colour ${String(colour.color_token_score).padStart(3)}  ${name.padEnd(20)} ${findings.categories.imagery.saw.slice(0, 50)}${errs.length ? '  ERR ' + errs[0] : ''}`);
  }
  await b.close();
  if (unread.length) { console.log(`\nThe colours of ${unread.length} page${unread.length === 1 ? '' : 's'} could not be read: ${unread.join(', ')}`); process.exit(1); }

  const avg = Math.round(rows.reduce((a, r) => a + r.score, 0) / rows.length);
  const md = [`# Brand sweep, ${DATE}`, '', `Every page against the approved kit (brand-check/halberd), scored with brandcheck.py. Average ${avg}.`, '',
    '| Page | Score | Band | Colour | Largest colour | Off-kit type | Imagery | Label issues | Under 12 px |', '|---|---|---|---|---|---|---|---|---|',
    ...rows.sort((a, b) => a.score - b.score).map(r => `| ${r.name} | ${r.score} | ${r.band} | ${r.colour} | ${r.ground} | ${Math.round(r.fam * 100)}% | ${r.imagery} | ${r.r5} | ${r.r7} |`)].join('\n');
  fs.writeFileSync(path.join(OUT, 'summary.md'), md + '\n');
  console.log(`\nAverage ${avg} over ${rows.length} pages. Summary: ${SAVE ? path.relative(ROOT, path.join(OUT, 'summary.md')) : path.join(OUT, 'summary.md')}`);
  const low = rows.filter(r => r.score < FAIL_UNDER);
  if (low.length) { console.log(`${low.length} pages under ${FAIL_UNDER}: ${low.map(r => r.name).join(', ')}`); process.exit(1); }
})();
