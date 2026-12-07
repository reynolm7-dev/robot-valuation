// Checks that the quick price check on Selling with Assay uses the same depreciation rates as the valuation desk.
// Run from the repo root: node tools/checks/quick-value.cjs
const fs = require('fs');
const desk = fs.readFileSync('site/assets/valuation.js', 'utf8'), quick = fs.readFileSync('site/assets/quickvalue.js', 'utf8');
const rate = (src, cat) => { const m = src.match(new RegExp(cat + ':\\s*\\{[^}]*?rate:\\s*([\\d.]+),\\s*floor:\\s*([\\d.]+)')); return m && m.slice(1).join('/'); };
let bad = 0;
for (const cat of ['arm', 'cobot']) {
  const d = rate(desk, cat), q = rate(quick, cat);
  console.log(cat, 'desk', d, 'quick', q, d && d === q ? 'ok' : 'DIFFERENT'); if (!d || d !== q) bad++;
}
for (const k of ['HOURS_PER_YEAR = 4000', '0.10 * (hours']) if (!desk.includes(k) || !quick.includes(k)) { console.log('missing in one file:', k); bad++; }
process.exit(bad ? 1 : 0);
