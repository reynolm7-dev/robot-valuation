// F17: a robot's service record. One dated page per robot serial (print it to PDF from the browser): hours, cycles,
// findings, stops and repairs, with a fingerprint so a buyer, lessor or insurer can check it wasn't edited.
// Repairs come from repairs.json in the site folder: [{ "date": "2027-02-03", "what": "...", "by": "integrator name" }].
// Usage: node monitor/service-record.mjs monitor/runs/cell-3 [--out record.html]
import { fromWire } from './rules.mjs';
import { sha256 } from './sha256.mjs';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// causes: notes people wrote once they found why a stop happened ({ [stopId]: { text, at } }), from the site settings.
export function serviceRecord(hours, events = [], repairs = [], causes = {}) {
  const hs = hours.filter(h => h.summary?.samples).sort((a, b) => a.periodFrom.localeCompare(b.periodFrom));
  if (!hs.length) throw new Error('no hourly summaries');
  const months = new Map();
  for (const h of hs) {
    const m = h.periodFrom.slice(0, 7), s = fromWire(h.summary);
    if (!months.has(m)) months.set(m, { month: m, poweredHours: 0, producingHours: 0, cycles: 0, safetyStops: 0, act: new Set(), watch: new Set() });
    const r = months.get(m);
    r.poweredHours += s.poweredMinutes / 60;
    r.producingHours += (s.productiveShare ?? 0) * s.poweredMinutes / 60;
    r.cycles += s.cycles.length;
    r.safetyStops += s.stops.length;
    for (const f of h.findings ?? []) (f.level === 'act' ? r.act : f.level === 'watch' ? r.watch : new Set()).add(f.check);
  }
  const rows = [...months.values()].map(r => ({ ...r, act: [...r.act], watch: [...r.watch] }));
  const robot = hs.at(-1).robot ?? {};
  const body = { robot, from: hs[0].periodFrom, to: hs.at(-1).periodTo, months: rows,
    stops: events.length,
    stopLog: events.filter(e => Number.isFinite(e.at)).sort((a, b) => a.at - b.at)
      .map(e => ({ at: new Date(e.at * 1000).toISOString().slice(0, 16).replace('T', ' '), kind: e.kind || 'Stop', cause: (e.id != null && causes[e.id]?.text) || null })),
    repairs: [...repairs].sort((a, b) => String(a.date).localeCompare(String(b.date))) };
  const fingerprint = sha256(JSON.stringify(body));
  return { ...body, fingerprint };
}

export function renderServiceRecord(r, { issued = new Date().toISOString().slice(0, 10) } = {}) {
  const tot = k => r.months.reduce((t, m) => t + m[k], 0);
  return `<!doctype html><html lang="en-IE"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Service record ${esc(r.robot.serial || '')}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600&family=Grenze:wght@600;700&display=swap">
<style>body{margin:0;background:#fff;color:#000;font:14px/1.45 Barlow,Arial,sans-serif}main{max-width:820px;margin:0 auto;padding:24px 16px}h1{font:700 32px/1.1 Grenze,Georgia,serif;margin:0 0 6px}h2{font:700 20px/1.2 Grenze,Georgia,serif;border-bottom:2px solid #000;margin-top:24px}table{width:100%;border-collapse:collapse}th,td{border:1px solid #c4c6c3;padding:5px 8px;text-align:left;vertical-align:top;font-variant-numeric:tabular-nums}th{font:500 12px Barlow,Arial,sans-serif;color:#4f5256}.n{text-align:right;font-variant-numeric:tabular-nums}.wrap{overflow-x:auto}footer{margin-top:24px;font:11px/1.4 Barlow,Arial,sans-serif;color:#4f5256;word-break:break-all}tr{break-inside:avoid}@media print{main{padding:10mm}}</style></head><body><main>
<h1>Robot service record</h1>
<p>${esc([r.robot.model, r.robot.serial && `serial ${r.robot.serial}`].filter(Boolean).join(', ') || 'Robot')}. ${esc(r.robot.software || '')}</p>
<p>Monitored by Halberd from ${esc(r.from.slice(0, 10))} to ${esc(r.to.slice(0, 10))}: ${tot('poweredHours').toFixed(0)} hours powered, ${tot('producingHours').toFixed(0)} hours producing, ${tot('cycles').toLocaleString('en-IE')} cycles, ${r.stops} stops recorded.</p>
<h2>Month by month</h2>
<div class="wrap"><table><tr><th>Month</th><th>Powered, h</th><th>Producing, h</th><th>Cycles</th><th>Safety stops</th><th>Act now</th><th>Watch</th></tr>
${r.months.map(m => `<tr><td>${m.month}</td><td class="n">${m.poweredHours.toFixed(0)}</td><td class="n">${m.producingHours.toFixed(0)}</td><td class="n">${m.cycles.toLocaleString('en-IE')}</td><td class="n">${m.safetyStops}</td><td>${esc(m.act.join(', ') || 'None')}</td><td>${esc(m.watch.join(', ') || 'None')}</td></tr>`).join('\n')}
</table></div>
<h2>Stops and the causes found</h2>
${r.stopLog?.length ? `<p>The site noted a cause for ${r.stopLog.filter(x => x.cause).length} of ${r.stopLog.length} stops.</p>
<div class="wrap"><table><tr><th>When, UTC</th><th>What</th><th>Cause found</th></tr>${r.stopLog.map(x => `<tr><td>${esc(x.at)}</td><td>${esc(x.kind)}</td><td>${esc(x.cause || 'Not noted')}</td></tr>`).join('')}</table></div>` : '<p>None recorded.</p>'}
<h2>Repairs and service</h2>
${r.repairs.length ? `<div class="wrap"><table><tr><th>Date</th><th>What</th><th>By</th></tr>${r.repairs.map(x => `<tr><td>${esc(x.date)}</td><td>${esc(x.what)}</td><td>${esc(x.by)}</td></tr>`).join('')}</table></div>` : '<p>None recorded.</p>'}
<footer>Issued ${esc(issued)} from Halberd's monitoring data. Fingerprint (SHA-256 of the record's data): ${r.fingerprint}. Ask Halberd to check a fingerprint against its copy. Not a manufacturer's service report.</footer>
</main></body></html>`;
}

if (globalThis.process?.argv?.[1]?.endsWith('service-record.mjs')) {
  const fs = await import('node:fs'), path = await import('node:path'), { parseArgs } = await import('node:util');
  const { values: a, positionals: [dir] } = parseArgs({ allowPositionals: true, options: { out: { type: 'string' } } });
  const read = p => fs.readdirSync(dir).filter(n => n.startsWith(p) && n.endsWith('.json')).map(n => JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')));
  const rp = path.join(dir, 'repairs.json');
  const rec = serviceRecord(read('summary-'), read('event-'), fs.existsSync(rp) ? JSON.parse(fs.readFileSync(rp, 'utf8')) : []);
  const out = a.out || path.join(dir, `service-record-${rec.robot.serial || 'robot'}.html`);
  fs.writeFileSync(out, renderServiceRecord(rec));
  console.log(out);
}
