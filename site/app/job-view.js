// What the Tasks page shows of a job (engine/jobs.js): its stage and priority, its checklist, tools, parts and safety note,
// the fields that set them, and the filter at the head of the page. Markup only; tasks-page.js binds it.
import { STAGES, stageOf, stepsLeft, byReadings, FILTERS } from './engine/jobs.js';
import { esc, when } from './api.js';

const LABEL = Object.fromEntries(STAGES), PRI = { 1: 'High priority', 3: 'Low priority' };
export const stageLine = (t, verdict) => `<span class="jb-stage" data-stage="${stageOf(t, verdict)}">${LABEL[stageOf(t, verdict)]}</span>${t.state === 'open' && PRI[t.pri] ? `<span class="jb-pri${t.pri === 1 ? ' jb-high' : ''}">${PRI[t.pri]}</span>` : ''}`;

// The safety note, the checklist and what to bring. The ticks work on an open, approved job.
export function jobBlock(t) {
  const facts = [['Parts', t.parts], ['Tools', t.tools], ['Expected time', t.mins ? (t.mins < 90 ? `${t.mins} minutes` : `${+(t.mins / 60).toFixed(1)} hours`) : '']].filter(f => f[1]);
  const off = t.state !== 'open' || t.waits;
  const steps = t.steps?.length ? `<fieldset class="jb-steps"><legend>Checklist, ${t.steps.length - stepsLeft(t)} of ${t.steps.length} ticked${t.inOrder ? ', in this order' : ''}</legend>
${t.steps.map((s, k) => `<label class="jb-step"><input type="checkbox" data-step="${k}" data-job="${esc(t.id)}"${s.ok ? ' checked' : ''}${off ? ' disabled' : ''}> <span>${esc(s.t)}</span></label>`).join('')}</fieldset>` : '';
  return `${t.safety && t.state === 'open' ? `<p class="small jb-safety"><strong>Safety:</strong> ${esc(t.safety)}</p>` : ''}${steps}${facts.length ? `<dl class="jb-facts small">${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>` : ''}`;
}
// Start is optional, and no start time is made up for a job that goes straight to done.
export const startedLine = t => t.state !== 'open' || t.waits ? '' : t.started ? ` Started by ${esc(t.started.by || 'someone')}, ${esc(when(t.started.at * 1000))}.` : ' Start is optional.';

const priSelect = v => `<label>Priority <select name="pri">${[['1', 'High'], ['2', 'Normal'], ['3', 'Low']].map(([x, w]) => `<option value="${x}"${String(v || 2) === x ? ' selected' : ''}>${w}</option>`).join('')}</select></label>`;
const text = (name, label, v, n) => `<label>${label} <input name="${name}" maxlength="${n}" autocomplete="off" value="${esc(v || '')}"></label>`;
// The fields of a job's details, for a new task and for one being changed.
export const detailFields = (t = {}) => `${priSelect(t.pri)}
<label class="jb-wide">Checklist, one step to a line <textarea name="steps" rows="3" maxlength="980">${esc((t.steps || []).map(s => s.t).join('\n'))}</textarea></label>
<label class="jb-check jb-wide"><input type="checkbox" name="inOrder"${t.inOrder ? ' checked' : ''}> Each step waits for the one before it</label>
${text('parts', 'Parts', t.parts, 120)}${text('tools', 'Tools', t.tools, 120)}
<label>Expected time, minutes <input name="mins" type="number" min="1" max="100000" step="1" inputmode="numeric" value="${esc(t.mins || '')}"></label>
<label class="jb-wide">Safety note <input name="safety" maxlength="160" autocomplete="off" value="${esc(t.safety || '')}" placeholder="For example: isolate the air before opening"></label>
${byReadings(t) ? '' : `<label class="jb-check jb-wide"><input type="checkbox" name="check"${t.check ? ' checked' : ''}> Someone checks the work after it is done</label>`}`;
// What a form holds, with its boxes named whether ticked or not (engine/jobs.js setDetail leaves alone what is not named).
export function readDetail(form) {
  const f = new FormData(form), out = Object.fromEntries(['pri', 'steps', 'tools', 'parts', 'safety', 'mins'].map(k => [k, f.get(k) ?? '']));
  return { ...out, inOrder: f.has('inOrder'), check: f.has('check') };
}
// The filter. people: the names on tasks now. shown, of: how many rows it leaves and how many there are.
export function filterBar(chosen, people, shown, of) {
  const select = ([k, f]) => { const options = k === 'who' ? [...new Set([...people, ...(chosen.who && chosen.who !== '-' ? [chosen.who] : [])])].sort().map(n => [n, n]).concat(f.options) : f.options;
    return `<label>${f.label} <select data-filter="${k}"><option value="">${f.all}</option>${options.map(([v, w]) => `<option value="${esc(v)}"${chosen[k] === v ? ' selected' : ''}>${esc(w)}</option>`).join('')}</select></label>`; };
  const on = Object.keys(chosen).length > 0;
  return `<details class="jb-filterbox"${on ? ' open' : ''}><summary>Filter the list</summary><div class="jb-filter">${Object.entries(FILTERS).map(select).join('')}
${on ? `<p class="small muted" role="status">Showing ${shown} of ${of}. <button type="button" class="linkbtn" id="jbClear">Show everything</button></p>` : ''}</div></details>`;
}
