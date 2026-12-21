// node scene.cjs out.svg '<json opts with parts:[{name,s,d,turn,lift}]>'  s = metres along screen-right, d = metres toward the viewer
const { chromium } = require('playwright'); const fs = require('fs');
const [,, out, js] = process.argv; const o = JSON.parse(js), r2 = Math.SQRT1_2;
const parts = o.parts.map(p => ({ url: `/simready/${p.name}.json`, at: [(p.s || 0) * r2 + (p.d || 0) * r2 + (p.x || 0), -(p.s || 0) * r2 + (p.d || 0) * r2 + (p.z || 0)], turn: p.turn || 0, lift: p.lift || 0 }));
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage(); p.on('pageerror', e => console.log('err', e.message));
  await p.goto('http://localhost:8770/tracer/trace.html'); await p.waitForFunction(() => window.ready);
  const r = await p.evaluate(([parts, o]) => window.trace(parts.length === 1 && !parts[0].at[0] && !parts[0].at[1] ? parts[0].url : parts, o), [parts, o]);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${r.w} ${r.h}" width="${r.w}" height="${r.h}" fill="none" stroke="#2B4590" stroke-linecap="round" stroke-linejoin="round"><path d="${r.fine}" stroke-width="${o.fw || .6}" opacity=".7"/><path d="${r.bold}" stroke-width="${o.bw || 1.2}"/></svg>\n`;
  fs.writeFileSync(out, svg); console.log(out.split('/').pop(), r.w + 'x' + r.h, 'kb', (svg.length / 1024).toFixed(0), 'gz', (require('zlib').gzipSync(svg).length / 1024).toFixed(0)); await b.close();
})();
