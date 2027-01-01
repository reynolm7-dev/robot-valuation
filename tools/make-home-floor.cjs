// The factory floor on the home page: the demo factory's own floor, without its labels and marks (the page draws the one it
// needs in HTML, so its words stay sharp and readable). Run node tools/build-site.mjs and node tools/serve.mjs first:
//   node tools/make-home-floor.cjs [http://127.0.0.1:8130/]
// Writes site/img/still/home-floor.webp and home-floor-1000.webp, with a clear ground. Needs Playwright and Pillow.
const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const BASE = process.argv[2] || 'http://127.0.0.1:8130/', OUT = path.join(__dirname, '..', 'site', 'img', 'still');
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1440, height: 1250 }, deviceScaleFactor: 3 });
  await p.goto(BASE + 'app/?demo=1#/overview'); await p.waitForSelector('svg.fv .fv-over'); await p.waitForTimeout(2500);
  await p.addStyleTag({ content: '.fv-over,.fv-lances{display:none!important} html,body,body *:not(svg.fv *){background:transparent!important;box-shadow:none!important}' });
  const shot = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'home-floor-')), 'floor.png');
  await p.locator('svg.fv').screenshot({ path: shot, omitBackground: true, animations: 'disabled' });
  await b.close();
  execFileSync('python3', ['-I', '-c', `
import sys
from PIL import Image
i = Image.open(sys.argv[1]).convert('RGBA')
for w, name in ((2000, 'home-floor'), (1000, 'home-floor-1000')):
    i.resize((w, round(i.height * w / i.width)), Image.LANCZOS).save(f'{sys.argv[2]}/{name}.webp', quality=82, method=6)
    print(name, w, round(i.height * w / i.width))`, shot, OUT], { stdio: 'inherit' });
})();
