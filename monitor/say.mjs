// How a robot, a day and a length of time are said in a sentence. Small, and apart from the answers (ask.mjs), because the
// app's first page needs these words and none of the answers.
const SHORT = /\s*(?::|\s[-–—]\s)/;
// The part of a name before a colon or a dash: "Cell 3" in "Cell 3: deburr and pack".
export const shortName = n => { const i = String(n).search(SHORT); return i >= 3 ? n.slice(0, i) : n; };
// What people call a robot or machine in a sentence, so a name with a colon in it never meets the sentence's own. "Cell 3"
// when that is a place of its own with one robot; otherwise the thing and where it stands: "the infeed conveyor on Line A",
// "the CNC mill at Cell 2", "the lathe tending robot in Machining".
// A robot nobody has named in Settings is called by its model and serial number. "the UR5e" will do while no other shares it.
export const modelOnly = r => r?.kind === 'machine' ? null : /^(\S+) \d{6,}$/.exec(r?.name || '')?.[1] || null;
const PLACE = /\b(?:cell|robot|arm|station|machine)\b|\d/i, THING = /(?:er|or|arm|bot|cell|station|machine|mill|lathe|press|saw|belt)$/i;
export function sayName(row, rows = []) {
  if (!row) return 'it';
  const model = modelOnly(row); if (model && rows.filter(r => modelOnly(r) === model).length < 2) return `the ${model}`;
  const plain = s => /^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s, machine = row.kind === 'machine', s = shortName(row.name);
  const rest = String(row.name).slice(s.length).replace(/^\s*(?::|[-–—])\s*/, '');
  if (!rest) return machine && /^[A-Z][a-z-]+(?: [a-z-]+)+$/.test(s) ? `the ${plain(s)}` : s;
  const line = /^line\b/i.test(s), place = !line && PLACE.test(s);
  if (place && rows.filter(r => shortName(r.name) === s && (r.kind !== 'machine' || machine)).length === 1) return s;
  return `the ${plain(rest)}${machine || THING.test(rest) ? '' : ' robot'} ${line ? 'on' : place ? 'at' : 'in'} ${s}`;
}
// The period most answers are about, in words: the last 7 days, or since the first robot was connected when that is less.
export const dayIn = (t, tz = 'UTC') => new Date(t * 1000).toLocaleDateString('en-IE', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '');
export const weekWords = (since, now, tz = 'UTC') => since != null && now && since > now - 7 * 86400 + 3600 ? `since ${dayIn(since, tz)}` : 'in the last 7 days';
// A payback as people say it: in months when it is under a year.
export const yrs = y => y < 1 ? `${Math.max(1, Math.round(y * 12))} month${Math.round(y * 12) > 1 ? 's' : ''}` : `${y.toFixed(1)} years`;

// Where output is counted, in words. With one robot there is no line for it to be the last on.
export const countedAt = (name, robots) => robots > 1 ? `${name}, the last robot on the line` : name;
// Planned time that was not spent running, and the parts that cost. A small loss is never "0 hours".
export function lostText(hours, parts) {
  const h = Math.round(hours), n = Math.round(parts || 0), num = x => x.toLocaleString('en-IE');
  if (!h && hours < 0.02) return 'No planned time was lost';
  return `${h ? `${num(h)} planned ${h === 1 ? 'hour was' : 'hours were'}` : 'Less than an hour of planned time was'} not spent running${n ? `: about ${num(n)} ${n === 1 ? 'part' : 'parts'} not made` : ''}`;
}
