// F7 part traceability and F8 quality link, from CSV exports the factory already has. Pure functions plus a CLI.
// Parts CSV (from the cell's PLC, MES or a scanner log), one row per part per cell:
//   part_id,cell,start,end            times in ISO 8601, e.g. 2027-01-12T10:31:05Z (or with +00:00 / +01:00)
// Quality CSV (inspection results):
//   part_id,result,reason            result: pass or fail; reason optional
// The site folder's hourly summaries say how the robot was behaving when each part was made.
// Usage: node monitor/parts.mjs monitor/runs/cell-3 --parts parts.csv [--quality quality.csv] [--part ID] [--out parts.html]
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { fromWire, JOINTS } from './rules.mjs';

const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : null; };

// Small CSV reader: header row, commas, double quotes around fields that hold commas or quotes.
export function parseCsv(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some(x => x !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some(x => x !== '')) rows.push(row);
  const [head, ...body] = rows;
  const keys = (head ?? []).map(h => h.trim().toLowerCase());
  return body.map(r => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? '').trim()])));
}

const time = (v, what) => { const t = Date.parse(v); if (Number.isNaN(t)) throw new Error(`${what}: "${v}" isn't a date and time`); return t / 1000; };

// hours: the site's hourly summary files. Returns one record per part row, with the cycles and findings at the time.
export function traceParts(partRows, hours) {
  const hs = hours.filter(h => h.summary?.samples).map(h => ({ from: Date.parse(h.periodFrom) / 1000, to: Date.parse(h.periodTo) / 1000,
    s: fromWire(h.summary), findings: h.findings ?? [], robot: h.robot ?? {} }));
  return partRows.map((r, i) => {
    if (!r.part_id) throw new Error(`parts row ${i + 2}: no part_id`);
    const start = time(r.start, `parts row ${i + 2} start`), end = time(r.end, `parts row ${i + 2} end`);
    const during = hs.filter(h => h.to > start && h.from <= end);
    const cycles = during.flatMap(h => h.s.cycles).filter(c => c.start >= start - 1 && c.start <= end);
    const flags = during.flatMap(h => h.findings).filter(f => f.level !== 'ok');
    return { part: r.part_id, cell: r.cell || '', start, end, robot: during[0]?.robot.serial ?? '',
      cycles: cycles.length, cycleSeconds: median(cycles.map(c => c.seconds)),
      current: JOINTS.map((_, j) => median(cycles.map(c => c.meanCurrent[j]).filter(v => v != null))),
      maxTemperature: during.length ? Math.max(...during.flatMap(h => h.s.maxTemperature)) : null,
      findings: [...new Map(flags.map(f => [`${f.check}|${f.level}`, f])).values()] };
  });
}

// "Parts made while <check> was at Act now": narrows a recall to the parts actually at risk.
export function partsAtRisk(records, level = 'act') {
  const by = new Map();
  for (const r of records) for (const f of r.findings) if (f.level === level) {
    if (!by.has(f.check)) by.set(f.check, []);
    by.get(f.check).push(r.part);
  }
  return [...by.entries()].map(([check, parts]) => ({ check, parts: [...new Set(parts)] }));
}

// F8: for each signal, splits parts at the signal's median and compares reject rates. Flags a signal when one side
// rejects at least twice as often as the other and has at least 5 rejects.
export function qualityLink(records, qualityRows) {
  const result = new Map(qualityRows.map(q => [q.part_id, { fail: /^(fail|reject|ng|no)$/i.test(q.result), reason: q.reason || '' }]));
  const joined = records.filter(r => result.has(r.part)).map(r => ({ ...r, ...result.get(r.part) }));
  const fails = joined.filter(r => r.fail).length;
  const signals = [
    { name: 'cycle time', unit: 's', get: r => r.cycleSeconds },
    { name: 'hottest joint temperature', unit: '°C', get: r => r.maxTemperature },
    ...JOINTS.map((n, j) => ({ name: `${n.toLowerCase()} joint current`, unit: 'A', get: r => r.current[j] })),
  ];
  const flagged = [];
  for (const sig of signals) {
    const vals = joined.map(r => ({ v: sig.get(r), fail: r.fail })).filter(x => x.v != null);
    if (vals.length < 20) continue;
    const cut = median(vals.map(x => x.v));
    const lo = vals.filter(x => x.v < cut), hi = vals.filter(x => x.v >= cut);
    if (!lo.length || !hi.length) continue;
    const rate = a => a.filter(x => x.fail).length / a.length;
    const [rl, rh] = [rate(lo), rate(hi)];
    const worse = rl > rh ? { side: 'below', rate: rl, other: rh, n: lo.filter(x => x.fail).length } : { side: 'at or above', rate: rh, other: rl, n: hi.filter(x => x.fail).length };
    if (worse.n >= 5 && worse.rate >= 2 * Math.max(worse.other, 0.001))
      flagged.push({ signal: sig.name, unit: sig.unit, cut, ...worse,
        text: `Rejects are ${(worse.rate * 100).toFixed(1)}% when ${sig.name} is ${worse.side} ${cut.toFixed(sig.unit === 'A' ? 2 : 1)} ${sig.unit}, against ${(worse.other * 100).toFixed(1)}% otherwise` });
  }
  const reasons = Object.entries(joined.filter(r => r.fail).reduce((m, r) => (m[r.reason || 'no reason given'] = (m[r.reason || 'no reason given'] ?? 0) + 1, m), {}))
    .sort((a, b) => b[1] - a[1]);
  return { parts: joined.length, fails, rate: joined.length ? fails / joined.length : null, flagged: flagged.sort((a, b) => b.rate / Math.max(b.other, 0.001) - a.rate / Math.max(a.other, 0.001)), reasons };
}

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const iso = t => new Date(t * 1000).toISOString().slice(0, 19).replace('T', ' ');

export function renderParts(records, quality = null, { title = 'Parts and quality' } = {}) {
  const risk = partsAtRisk(records);
  return `<!doctype html><html lang="en-IE"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title>
<style>body{margin:0;background:#e6e7e5;color:#000;font:15px/1.45 Barlow,Arial,sans-serif}main{max-width:900px;margin:0 auto;padding:24px 16px}h1{font:700 34px/1 "Barlow Condensed",Arial Narrow,sans-serif;text-transform:uppercase}h2{font:600 19px/1.2 "Barlow Condensed",Arial Narrow,sans-serif;text-transform:uppercase;border-bottom:2px solid #000;margin-top:28px}table{width:100%;border-collapse:collapse;background:#fff}th,td{border:1px solid #c4c6c3;padding:6px 8px;text-align:left}th{font:500 12px "IBM Plex Mono",monospace;color:#4f5256}.wrap{overflow-x:auto}.act{color:#8f2a0a;font-weight:600}@media (prefers-color-scheme:dark){body{background:#000;color:#f0f0ee}table{background:#121314}th,td{border-color:#2a2c2f}h2{border-color:#f0f0ee}.act{color:#ff6b3d}}</style></head><body><main>
<h1>${esc(title)}</h1>
<p>${records.length} part records from ${records.length ? iso(Math.min(...records.map(r => r.start))) : ''} to ${records.length ? iso(Math.max(...records.map(r => r.end))) : ''} UTC.</p>
<h2>Parts made while a check was at Act now</h2>
${risk.length ? risk.map(r => `<p><span class="act">${esc(r.check)}: ${r.parts.length} part${r.parts.length === 1 ? '' : 's'}.</span> ${esc(r.parts.slice(0, 50).join(', '))}${r.parts.length > 50 ? ` and ${r.parts.length - 50} more` : ''}</p>`).join('\n') : '<p>None. Every part was made with all checks below Act now.</p>'}
${quality ? `<h2>Quality</h2>
<p>${quality.fails} rejects out of ${quality.parts} inspected parts (${quality.rate == null ? 'n/a' : (quality.rate * 100).toFixed(1) + '%'}).</p>
${quality.flagged.length ? quality.flagged.map(f => `<p><b>${esc(f.text)}.</b></p>`).join('\n') : '<p>No robot signal goes with the rejects yet.</p>'}
${quality.reasons.length ? `<div class="wrap"><table><tr><th>Reject reason</th><th>Parts</th></tr>${quality.reasons.map(([r, n]) => `<tr><td>${esc(r)}</td><td>${n}</td></tr>`).join('')}</table></div>` : ''}
<p>A signal that goes with rejects isn't proof it causes them. Check it on the cell before changing anything.</p>` : ''}
<h2>Every part</h2>
<div class="wrap"><table><tr><th>Part</th><th>Cell</th><th>Made (UTC)</th><th>Robot</th><th>Cycles</th><th>Median cycle, s</th><th>Findings then</th></tr>
${records.map(r => `<tr><td>${esc(r.part)}</td><td>${esc(r.cell)}</td><td>${iso(r.start)}</td><td>${esc(r.robot)}</td><td>${r.cycles}</td><td>${r.cycleSeconds?.toFixed(2) ?? ''}</td><td>${r.findings.map(f => `<span class="${f.level === 'act' ? 'act' : ''}">${esc(f.check)} (${f.level === 'act' ? 'Act now' : 'Watch'})</span>`).join(', ')}</td></tr>`).join('\n')}
</table></div></main></body></html>`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: a, positionals: [dir] } = parseArgs({ allowPositionals: true, options: {
    parts: { type: 'string' }, quality: { type: 'string' }, part: { type: 'string' }, out: { type: 'string' } } });
  if (!dir || !a.parts) { console.error('Usage: node monitor/parts.mjs <site folder> --parts parts.csv [--quality quality.csv] [--part ID] [--out file.html]'); process.exit(1); }
  const hours = fs.readdirSync(dir).filter(n => n.startsWith('summary-') && n.endsWith('.json')).map(n => JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8')));
  const records = traceParts(parseCsv(fs.readFileSync(a.parts, 'utf8')), hours);
  if (a.part) { console.log(JSON.stringify(records.filter(r => r.part === a.part), null, 2)); process.exit(0); }
  const q = a.quality ? qualityLink(records, parseCsv(fs.readFileSync(a.quality, 'utf8'))) : null;
  const out = a.out || path.join(dir, 'parts.html');
  fs.writeFileSync(out, renderParts(records, q));
  console.log(out);
}
