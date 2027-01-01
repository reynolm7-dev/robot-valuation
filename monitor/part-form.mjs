// app engine
// Parts and instructions as typed into their forms. Apart from flow.mjs, which every page's first load carries: only those forms need this.
const text = (v, n) => String(v ?? '').trim().slice(0, n);
const key = s => String(s ?? '').trim().toLowerCase();

// A part as typed into its form. Empty rows are left out.
export function checkPart(form, { parts = [], id = null } = {}) {
  const errors = [], name = text(form.name, 80);
  if (!name) errors.push('Give the part a name.');
  else if (parts.some(p => p.id !== id && key(p.name) === key(name))) errors.push(`There is already a part called ${name}.`);
  const price = form.price === '' || form.price == null ? null : Number(form.price);
  if (price != null && !(price >= 0)) errors.push('The price is euro a piece, or leave it empty.');
  const route = [];
  (form.route || []).forEach((s, i) => {
    if (!s.station && (s.minutes === '' || s.minutes == null) && !text(s.note, 200) && !+s.setup) return;
    const minutes = Number(s.minutes);
    if (!s.station) errors.push(`Step ${i + 1}: choose where it is done.`);
    if (!(minutes > 0 && minutes <= 10000)) errors.push(`Step ${i + 1}: give the minutes a piece takes, more than 0.`);
    const also = (s.also || []).filter(a => a && a !== s.station), setup = s.setup === '' || s.setup == null ? 0 : Number(s.setup);
    if (!(setup >= 0 && setup <= 10000)) errors.push(`Step ${i + 1}: set-up is in minutes, or leave it empty.`);
    route.push({ station: s.station, minutes, note: text(s.note, 200), ...(also.length ? { also } : {}), ...(setup > 0 && { setup }), ...(s.whole && i && { whole: true }) });
  });
  if (!route.length) errors.push('Add at least one step.');
  const material = [];
  (form.material || []).forEach(m => {
    if (!m.item && (m.qty === '' || m.qty == null)) return;
    const qty = Number(m.qty);
    if (!m.item || !(qty > 0)) errors.push('Each material needs an item and how much of it, more than 0.');
    else material.push({ item: m.item, qty });
  });
  return { errors, rec: { name, route, material, price } };
}
// An instruction: a few words, an https link, or both, beside a station or a part. Nothing is uploaded.
export function checkInstruction({ about = '', title = '', text: body = '', link = '' }) {
  const errors = [], rec = { about, title: text(title, 80), text: text(body, 1000), link: String(link ?? '').trim() };
  if (!/^(station|part):.+/.test(about)) errors.push('Choose what it is for.');
  if (!rec.title) errors.push('Give it a title.');
  if (!rec.text && !rec.link) errors.push('Write the instruction, or give a link to it.');
  if (rec.link) {
    let u = null; try { u = new URL(rec.link); } catch { /* not an address */ }
    if (!u || u.protocol !== 'https:' || u.username || u.password || rec.link.length > 500) errors.push('The link must be a web address that starts with https://, without a name or password in it.');
    else rec.link = u.href;
  }
  return { errors, rec };
}
