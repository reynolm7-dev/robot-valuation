// Real screenshots of the app for the website, the decks and LinkedIn, from the demo factory (simulated data, which
// every caption must say). Builds nothing itself: run node tools/build-site.mjs first, then serve dist/ on port 8765:
//   (cd dist && python3 -m http.server 8765) & node tools/make-screens.cjs
// Writes site/img/screens/<id>.jpg (a 1440 x 900 view drawn at 2x for sharp text) and <id>-960.jpg (Pillow resize).
const { chromium } = require('playwright');
const path = require('path');
const OUT = path.join(__dirname, '..', 'site', 'img', 'screens');
const SHOTS = [
  { id: 'overview', hash: '#/overview', wait: '.kpis', alt: 'Halberd Overview: OEE, uptime and output, the alerts and where the time went' },
  { id: 'map', demo: 'mixed', hash: '#/map', wait: '.isomap', scroll: '.simnote', alt: 'Halberd Map: a blue isometric plan of a mixed fleet, each robot coloured by its health' },
  { id: 'home', hash: '#/today', wait: '#hout .rtot', alt: 'Halberd Today: output today against the target, the week\'s score and the to-do list' },
  { id: 'robots', hash: '#/robots', wait: '.mark', alt: 'Halberd Robots: every cell on the factory floor with its status' },
  { id: 'money', hash: '#/money', wait: '#fixes', scroll: '#fixes', alt: 'Halberd Money: what fixes gained, checked in the data' },
  { id: 'notes', hash: '#/notes', wait: '.notes', alt: 'Halberd Notes from the floor, each pinned with what was measured at the time' },
  { id: 'robot', hash: '#/robot/20235300101/health', wait: '.rtab', alt: 'One robot\'s health against its own normal, with trends' },
];
(async () => {
  const b = await chromium.launch();
  for (const s of SHOTS) {
    const p = await b.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
    await p.addInitScript(() => { try { localStorage.clear(); localStorage.setItem('assay-theme', 'vault'); } catch {} });
    await p.goto(`http://localhost:8765/app/?demo=${s.demo || 1}${s.hash}`); await p.waitForSelector(s.wait, { timeout: 40000 });
    await p.addStyleTag({ content: '#demoBar,.toast{display:none!important}' });
    if (s.scroll) await p.$eval(s.scroll, e => e.scrollIntoView({ block: 'start' }));
    await p.waitForTimeout(s.delay || 600);
    await p.screenshot({ path: path.join(OUT, `${s.id}.jpg`), type: 'jpeg', quality: 82, animations: 'disabled', timeout: 60000 });
    require('child_process').execFileSync('python3', ['-c', `from PIL import Image; i=Image.open('${path.join(OUT, s.id)}.jpg'); i.resize((960, round(i.height*960/i.width)), Image.LANCZOS).save('${path.join(OUT, s.id)}-960.jpg', quality=82, optimize=True)`]);
    console.log(s.id); await p.close();
  }
  require('fs').writeFileSync(path.join(OUT, 'screens.js'), `// Real screenshots of the app, demo factory with simulated data (tools/make-screens.cjs).\nexport const SCREENS = ${JSON.stringify(SHOTS.map(({ id, alt }) => ({ id, alt })), null, 1)};\n`);
  await b.close();
})();
