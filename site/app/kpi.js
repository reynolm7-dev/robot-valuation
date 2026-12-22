// A row of figures, the same on every page: the number, its label under it, then its status or a line of context.
// How a figure is worked out sits in its (i) tooltip. A count of 0 reads as a muted "None".
import { mark } from './marks.js';
const GRADE = { ok: 'Good', watch: 'Fair', act: 'Low', none: 'No data' };
const plain = h => String(h || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().replace(/"/g, '&quot;');
// k: its label, v: the number, sub: a line of context, how: how it is worked out. sig grades it (ok, watch, act), flag puts
// a status mark by a label that is itself a state ("To act on now"). With href the whole figure is a link and how is its
// tooltip. spark is a small trend line beside the number.
export const kpi = ({ id, k, v, sub, sig, flag, how, href, spark = '' }) => {
  const none = ['0', 'None'].includes(String(v).trim()), tag = href ? 'a' : 'div';
  const line = `${sig ? `<span class="lvl ${sig}">${mark(sig)}${GRADE[sig]}</span>` : ''}${sub ? `<span>${sub}</span>` : ''}`;
  return `<${tag} class="kpi${none ? ' zero' : ''}"${id ? ` id="${id}"` : ''}${href ? ` href="${href}"${how ? ` data-tip="${plain(how)}"` : ''}` : ''}><p class="kv">${none ? 'None' : v}</p>${spark}<p class="kk">${flag && !none ? mark(flag) : ''}${k}</p>${how && !href ? `<button type="button" class="qtip kq" data-tip="${plain(how)}" aria-label="How ${plain(k)} is worked out">i</button>` : ''}${line ? `<p class="ks">${line}</p>` : ''}</${tag}>`;
};
export const kpis = list => `<div class="kpis">${list.filter(Boolean).join('')}</div>`;
// The trend line that goes beside a number: v is one value a day, null for a day without data.
export function kspark(v) {
  const ok = v.filter(x => x != null); if (ok.length < 2) return '';
  const lo = Math.min(...ok), hi = Math.max(...ok), W = 72, H = 24, X = i => 2 + i / (v.length - 1) * (W - 6), Y = x => H - 4 - (hi > lo ? (x - lo) / (hi - lo) : 0.5) * (H - 8);
  const p = v.map((x, i) => x == null ? null : [X(i), Y(x)]).filter(Boolean), l = p.at(-1);
  return `<svg class="kspark" viewBox="0 0 ${W} ${H}" aria-hidden="true"><polyline points="${p.map(q => q.map(z => z.toFixed(1)).join(',')).join(' ')}"/><circle cx="${l[0].toFixed(1)}" cy="${l[1].toFixed(1)}" r="2.5"/></svg>`;
}
