// A still picture of the mixed-fleet demo plant for the Map page, with the live marks laid over it. The picture is an
// AI-generated illustration (ChatGPT, from brand-check/halberd/prompts/chatgpt-art.md, section 7), not a drawing to
// scale, so each robot and machine has a hand-placed point on it, in the picture's own pixels (1672 x 941). Mobile
// robots take the next free spot in the area their software reports. Pure: returns an SVG string; selection works as on
// the drawn floor (class passet, data-id).
import { MARKS } from './floor-view.js';

const W = 1672, H = 941;
export const STILL_SRC = '../img/still/mixed-fleet.webp';
export const STILL_CREDIT = 'AI-generated illustration of the simulated demo plant, not to scale. The marks are live.';
const AT = {
  '20235300901': [222, 425], 'm:x-lathe': [345, 372], '20235300902': [578, 418], 'm:x-mill': [440, 360],
  'm:x-conv': [1210, 455], '20245300903': [1455, 488],
  'H-011': [810, 395], 'H-012': [915, 395], 'H-014': [855, 590], 'H-015': [1010, 600], 'H-021': [350, 700],
};
const SPOTS = {
  Stores: [[488, 628], [706, 738], [560, 690]], Charging: [[1128, 852], [1278, 808], [1420, 762]],
  Dispatch: [[1330, 560], [1180, 540]], 'Assembly 1': [[1010, 440]], 'Assembly 2': [[700, 610]], Machining: [[420, 470]],
};
const LABELS = [['Machining', 470, 478], ['Assembly 1', 850, 482], ['Dispatch', 1320, 600], ['Stores', 200, 838], ['Assembly 2', 935, 700], ['Charging', 1250, 925]];
const KIND_WORD = { machine: 'machine', arm: 'robot arm', amr: 'mobile robot', humanoid: 'humanoid' };
const SEV_WORD = { crit: 'Act now', warn: 'Watch', attn: 'Service due' };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// Is this layout the mixed-fleet demo the picture shows? Every hand-placed id must be in it.
export const stillFits = layout => { const ids = new Set(layout.items.map(it => it.id)); return Object.keys(AT).every(id => ids.has(id)); };

export function stillMap(layout, { issues = [], sel = null, names = {}, label = 'Factory floor' } = {}) {
  const issueOf = Object.fromEntries([...issues].reverse().map(i => [i.subject, i]));
  const used = {};
  const place = it => AT[it.id] || (() => { const area = it.asset?.status === 'Charging' ? 'Charging' : it.area, list = SPOTS[area] || SPOTS.Stores, k = used[area] = (used[area] || 0); used[area]++; return list[k % list.length]; })();
  const items = layout.items.map(it => ({ it, p: place(it) })).sort((a, b) => a.p[1] - b.p[1]);
  const marks = items.map(({ it, p: [x, y] }) => {
    const is = issueOf[it.id], a = it.asset || {}, name = names[it.id] || it.id;
    const say = `${name}, ${KIND_WORD[it.kind] || it.kind}${a.status ? `, ${a.status}` : ''}${is ? `, ${SEV_WORD[is.sev]}: ${is.title}` : ''}`;
    return `<g class="fv-item passet still-it${sel === it.id ? ' sel' : ''}" data-id="${esc(it.id)}" data-in="${esc(it.area)}" tabindex="0" role="button" aria-pressed="${sel === it.id}" aria-label="${esc(say)}"><title>${esc(say)}</title><ellipse class="fv-ring" cx="${x}" cy="${y}" rx="46" ry="23"/>${is ? `<line class="fv-stem" x1="${x}" y1="${y - 30}" x2="${x}" y2="${y - 52}"/>${MARKS[is.sev](x, y - 64, is.sev === 'attn' ? 9 : 12)}` : ''}<circle class="fv-hit" cx="${x}" cy="${y - 20}" r="40"/></g>`;
  }).join('');
  const n = items.length;
  return `<svg class="fv still" viewBox="0 0 ${W} ${H}" role="group" aria-label="${esc(label)}, as a picture: ${n} robots and machines in ${LABELS.length} areas${issues.length ? `, ${issues.length} need${issues.length === 1 ? 's' : ''} someone` : ''}. Select one for its details."><image href="${STILL_SRC}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="xMidYMid meet"/>${LABELS.map(([t, x, y]) => `<text class="still-area" x="${x}" y="${y}" text-anchor="middle">${t}</text>`).join('')}${marks}</svg>`;
}
