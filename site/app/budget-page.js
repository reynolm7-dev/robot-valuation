// Budgets, a part of Profit (#/profit/budgets and /<id>): what an owner or a manager agreed a job or a month may cost, beside what it has cost. An approved
// one never changes: a change is a new version, with its reason and its own yes. A budget warns and stops nobody. The rules are in engine/budget.js and
// supabase/money.sql.
import { state, say, ask, busy, words, num } from './app.js';
import { freshRecords, recordsOf, saveRecord, removeRecord } from './records.js';
import { KINDS, load, nameFor, jobText, budgetHref, spentOn, quotedFor, plannedFor } from './needs-money.js';
import { figures } from './needs-profit.js';
import { myLimit } from './limit.js';
import { todayOn } from './buying-rules.js';
import { kindsOf, totalOf } from './engine/budget.js';
import { counts } from './engine/quote.js';
import { mark } from './marks.js';
import { esc } from './api.js';

const s = (n, one, many = `${one}s`) => n === 1 ? one : many, money = c => `${c < 0 ? '−' : ''}€${(Math.abs(c) / 100).toLocaleString('en-IE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const on = t => new Date(t * 1000).toLocaleDateString('en-IE', { timeZone: state.site.timezone, day: 'numeric', month: 'short', year: 'numeric' }), none = t => `<span class="muted">${t}</span>`;
const all = () => recordsOf(state.data, 'budget'), jobs = () => state.data.settings.jobs || [], off = id => { const k = id.indexOf('.'); return { about: id.slice(0, k), ref: id.slice(k + 1) }; };
const overText = (b, x) => `<span class="status watch">${mark('watch')}${x.kind ? `${esc(kindsOf(b.about)[x.kind])} ` : ''}${money(x.by)} over</span>`;
let K = null, asking = '';   // asking: the budget whose form for a new version is open

export async function budgetPage(sub, kit) {
  K = kit; const here = location.hash;
  try { await Promise.all([freshRecords(state.data, KINDS), load(state.data)]); } catch { return K.show(`${K.head('budgets', 'Budgets could not be read just now. Reload to try again.', '')}`); }
  if (location.hash !== here) return;
  const id = sub ? decodeURIComponent(sub) : ''; if (!id) return listView();
  const b = all().find(x => x.id === id), { about, ref } = off(id); if (b) return oneView(b);
  if (about === 'month' ? /^\d{4}-(0[1-9]|1[0-2])$/.test(ref) : about === 'job' && jobs().some(j => j.id === ref)) return newView(id, about, ref);
  K.show(`${K.head('budgets', 'That budget is not on this site.', '')}<p><a href="#/profit/budgets">All budgets</a></p>`);
}
function listView() {
  const W = figures(), list = [...all()].sort((a, b) => a.about.localeCompare(b.about) || (a.about === 'month' ? b.ref.localeCompare(a.ref) : b.at - a.at)), seen = new Map(list.map(b => [b.id, spentOn(b, W)]));
  const over = list.filter(b => b.state === 'approved' && seen.get(b.id).over?.length), wait = list.filter(b => b.state === 'draft' || b.next);
  const lead = !list.length ? 'No budget yet. Agree what a job or a month may cost, and Halberd says when it goes over.'
    : over.length ? `${words(over.length, true)} ${s(over.length, 'budget is', 'budgets are')} over. Start with ${nameFor(over[0])}.` : wait.length ? `${words(wait.length, true)} ${s(wait.length, 'budget waits', 'budgets wait')} for a yes.` : 'Nothing known is over its budget.';
  const row = b => { const x = seen.get(b.id), total = totalOf(b.lines), top = b.state === 'approved' && x.over?.length ? x.over.find(o => !o.kind) || x.over[0] : null;
    return `<tr><td data-label="Budget"><a href="${budgetHref(b.id)}"><b>${esc(nameFor(b))}</b></a><span class="small muted pf-sub">${b.about === 'job' ? 'Job' : 'Month'}, ${b.state === 'draft' ? 'waits for a yes' : `version ${b.n}, approved by ${esc(b.approvedBy)}`}${b.next ? '. A new version waits for a yes' : ''}</span></td>
<td class="n" data-label="Agreed">${b.state === 'draft' ? none(`${money(total)} asked for`) : money(total)}</td><td class="n" data-label="Spent so far">${x.why ? none('Not known') : `${money(Math.round(x.spent * 100))}${x.gaps.length ? '<span class="small muted pf-sub">Not all costs counted</span>' : ''}`}</td>
<td data-label="How it stands">${b.state === 'draft' ? none('Not agreed yet') : top ? overText(b, top) : x.why ? none('Not known yet') : x.gaps.length ? 'Nothing known is over' : 'Within it'}</td></tr>`; };
  const free = jobs().filter(j => !all().some(b => b.id === `job.${j.id}`)), month = todayOn(state.data).slice(0, 7);
  K.show(`${K.head('budgets', esc(lead), 'What a job or a month may cost, as an owner or a manager agreed it, beside what it has cost. Going over warns you and stops nobody.')}
${list.length ? K.table(['Budget', '#Agreed', '#Spent so far', 'How it stands'], list.map(row)) : ''}
<h2>Write a budget</h2><form id="bgNew" class="st-inline" novalidate><label>For <select name="about">${free.length ? '<option value="job">A job</option>' : ''}<option value="month">A month</option></select></label>
<label data-for="job"${free.length ? '' : ' hidden'}>Job <select name="job">${free.map(j => `<option value="${esc(j.id)}">${esc(jobText(j))}</option>`).join('')}</select></label><label data-for="month"${free.length ? ' hidden' : ''}>Month <input type="month" name="month" value="${month}"></label><button type="submit">Write it</button></form>
<p class="small muted cardfoot">What a month has cost is what was typed on <a href="#/profit/costs">Costs and leases</a>. What a job has cost is worked out from readings and records, as on <a href="#/profit">Orders</a>.</p>`);
  const f = document.getElementById('bgNew'), show = () => f.querySelectorAll('[data-for]').forEach(l => { l.hidden = l.dataset.for !== f.about.value; }); f.about.onchange = show;
  f.onsubmit = e => { e.preventDefault(); if (f.about.value === 'month' && !/^\d{4}-\d{2}$/.test(f.month.value)) return say('Give the month as year and month, like 2027-01.', true); location.hash = budgetHref(`${f.about.value}.${f.about.value === 'job' ? f.job.value : f.month.value}`); };
}
// The amounts: one field for each kind. Empty: not budgeted, so any cost of that kind counts as over it.
const fields = (about, lines) => `<div class="formgrid">${Object.entries(kindsOf(about)).map(([k, t]) => { const c = lines.find(l => l.kind === k)?.cents; return `<label>${esc(t)}, € <input name="${k}" type="number" min="0" step="0.01" inputmode="decimal" value="${c == null ? '' : (c / 100).toFixed(2)}"></label>`; }).join('')}</div>`;
const typed = (about, f) => Object.keys(kindsOf(about)).filter(k => f.elements[k].value.trim() !== '').map(k => ({ kind: k, cents: Math.round(+f.elements[k].value * 100) }));
const tell = f => { const out = f.querySelector('[data-sum]'), show = () => { const t = [...f.querySelectorAll('.formgrid input')].reduce((n, i) => n + (+i.value > 0 ? Math.round(+i.value * 100) : 0), 0); out.textContent = `${money(t)} in all.`; }; f.addEventListener('input', show); show(); };
const byKind = lines => { const m = new Map(); for (const l of lines) if (l.cents != null) m.set(l.kind, (m.get(l.kind) || 0) + l.cents); return [...m].map(([kind, cents]) => ({ kind, cents })); };
// Where a new job's amounts start from: its quote, or else the plan. Always said, and always the person's to change.
function startFrom(ref) {
  const job = jobs().find(j => j.id === ref), body = quotedFor(job); if (body) return { lines: byKind(body.lines.filter(l => counts(body, l))), from: `The amounts start from quote ${num(job.quote.number)}, version ${num(job.quote.version)}.` };
  const plan = (state.data.plan?.plans || []).reduce((a, p) => !a || p.version > a.version ? p : a, null), order = plan?.orders.find(o => o.job === ref), lines = order && plannedFor(job, order, figures());
  return lines ? { lines: byKind(lines), from: `The amounts start from version ${plan.version} of the released plan, at your own rates. What is not known is left empty.` } : { lines: [], from: 'It came from no quote and is in no released plan, so the amounts are yours to type.' };
}
const save = (rec, note) => saveRecord(state.data, 'budget', rec, { note, subject: rec.about === 'job' ? `job:${rec.ref}` : 'site' });
const open = async (id, what) => { const to = budgetHref(id); if (location.hash === to) await budgetPage(encodeURIComponent(id), K); else location.hash = to; say(what); document.querySelector('#page h1')?.focus({ preventScroll: true }); };
function newView(id, about, ref) {
  const at = about === 'job' ? startFrom(ref) : { lines: [], from: 'Type what the month may cost, by kind, beside the robots’ own costs.' }, name = nameFor({ about, ref });
  K.show(`${K.head('budgets', esc(`Write a budget for ${name}.`), '')}<p class="pback"><a href="#/profit/budgets">All budgets</a></p>
<form id="bgForm" novalidate><p class="small">${esc(at.from)}</p>${fields(about, at.lines)}<p data-sum role="status"></p><p class="small muted">A kind left empty is not budgeted: anything spent on it counts as over. It holds once an owner or a manager has approved it.</p><p class="row"><button type="submit">Save the budget</button></p></form>`);
  const f = document.getElementById('bgForm'); tell(f);
  f.onsubmit = e => { e.preventDefault(); busy(f.querySelector('[type=submit]'), async () => { try { await save({ id, about, ref, n: 1, state: 'draft', lines: typed(about, f) }, `Wrote a budget for ${name}`); } catch (x) { return say(`Not saved: ${x.message.replace(/\.$/, '')}.`, true); } await open(id, 'Saved. It waits for a yes.'); }); };
}
async function oneView(b) {
  const here = location.hash, limit = await myLimit(state.data).catch(() => null); if (location.hash !== here) return;
  const x = spentOn(b), name = nameFor(b), kinds = kindsOf(b.about), draft = b.state === 'draft', total = totalOf(b.lines), at = k => x.rows?.find(r => r.kind === k), part = k => at(k)?.actual == null && at(k)?.known != null, cost = k => at(k)?.actual ?? at(k)?.known ?? null, of = (lines, k) => lines.find(l => l.kind === k)?.cents ?? null;
  const mixed = b.about === 'job' && cost('labour') == null && cost('overhead') != null, shown = Object.keys(kinds).filter(k => of(b.lines, k) != null || cost(k) != null || b.next && of(b.next.lines, k) != null), over = draft ? [] : x.over || [], all_ = over.find(o => !o.kind);
  const asked = b.next ? totalOf(b.next.lines) : total, waits = draft || b.next, high = waits && limit != null && asked > limit * 100;
  const lead = draft ? `${name} may cost ${money(total)}, once an owner or a manager has approved it.` : b.next ? `A new version waits for a yes: ${money(asked)} in place of ${money(total)}.` : all_ ? `${name} is ${money(all_.by)} over its budget of ${money(total)}.` : over.length ? `${kinds[over[0].kind]} is ${money(over[0].by)} over what was agreed${over.length > 1 ? `, and ${words(over.length - 1)} other ${s(over.length - 1, 'kind', 'kinds')} of cost ${s(over.length - 1, 'is', 'are')} over too` : ''}.` : x.why ? `${name} may cost ${money(total)}. ${x.why}` : x.gaps.length ? `Nothing known is over the ${money(total)} agreed for ${name}, though not every cost is counted.` : `${name} has cost ${money(Math.round(x.spent * 100))} of the ${money(total)} agreed.`;
  const row = k => { const c = cost(k), sumOf = l => k === 'overhead' && mixed ? (of(l, 'labour') || 0) + (of(l, 'overhead') || 0) : of(l, k) || 0, left = c == null ? null : sumOf(b.lines) - Math.round(c * 100), inOver = k === 'labour' && mixed;
    return `<tr><td data-label="Cost"><b>${esc(kinds[k])}</b></td><td class="n" data-label="${draft ? 'Asked for' : 'Agreed'}">${of(b.lines, k) == null ? none('Not budgeted') : money(of(b.lines, k))}</td>${b.next ? `<td class="n" data-label="New version">${of(b.next.lines, k) == null ? none('Not budgeted') : money(of(b.next.lines, k))}</td>` : ''}
<td class="n" data-label="Spent so far">${c == null ? none(inOver ? 'In overhead' : 'Not known') : `${part(k) ? 'At least ' : ''}${money(Math.round(c * 100))}`}</td><td class="n" data-label="Left">${left == null ? none(inOver ? 'In overhead' : 'Not known') : left < 0 ? `<span class="status watch">${mark('watch')}${money(-left)} over</span>` : `${part(k) ? 'At most ' : ''}${money(left)}`}${k === 'overhead' && mixed && of(b.lines, 'labour') ? '<span class="small muted pf-sub">Labour and overhead as one</span>' : ''}</td></tr>`; };
  const was = [...b.versions].reverse(), form = asking === b.id && !draft && !b.next;
  K.show(`${K.head('budgets', esc(lead), '')}<p class="pback"><a href="#/profit/budgets">All budgets</a></p><h2>${esc(name)}</h2>
<p class="small muted">${draft ? `Written by ${esc(b.madeBy)}, ${on(b.madeAt)}` : `Version ${b.n}, approved by ${esc(b.approvedBy)}, ${on(b.approvedAt)}${b.approvedBy === b.madeBy ? ', who also wrote it' : `. Written by ${esc(b.madeBy)}`}`}.${b.about === 'job' ? ` <a href="#/job/${encodeURIComponent(b.ref)}/costs">Every cost of this job</a>` : ' <a href="#/profit/costs">The costs of each month</a>'}</p>
${b.next ? `<p><b>Why it changes:</b> ${esc(b.next.why)}<span class="small muted pf-sub">Asked for by ${esc(b.next.by)}, ${on(b.next.at)}. The version before it holds until this one is approved.</span></p>` : ''}
${K.table(['Cost', `#${draft ? 'Asked for' : 'Agreed'}`, ...(b.next ? ['#New version'] : []), '#Spent so far', '#Left'], [...shown.map(row), `<tr class="pf-total"><td data-label="Cost"><b>All of it</b></td><td class="n" data-label="${draft ? 'Asked for' : 'Agreed'}"><b>${money(total)}</b></td>${b.next ? `<td class="n" data-label="New version"><b>${money(asked)}</b></td>` : ''}<td class="n" data-label="Spent so far"><b>${x.why ? none('Not known') : money(Math.round(x.spent * 100))}</b>${!x.why && x.gaps.length ? '<span class="small muted pf-sub">The part that is known</span>' : ''}</td><td class="n" data-label="Left">${x.why ? none('Not known') : all_ ? `<span class="status watch">${mark('watch')}${money(all_.by)} over</span>` : x.gaps.length ? none('At most ' + money(total - Math.round(x.spent * 100))) : money(total - Math.round(x.spent * 100))}</td></tr>`])}
${x.why && !draft ? '' : x.why ? `<p class="small">${esc(x.why)}</p>` : x.gaps.length ? `<p class="fsec">Not counted</p><ul class="pf-missing small">${x.gaps.map(g => `<li>${esc(g)}</li>`).join('')}</ul>` : ''}
${waits ? `<p class="row">${high ? `<span class="small">This is over your limit of €${num(limit)}, so an owner approves it.</span>` : `<button type="button" id="bgYes">Approve ${money(asked)}</button>`}${draft ? '<button type="button" class="secondary" id="bgGone">Remove it</button>' : '<button type="button" class="secondary" id="bgBack">Take the change back</button>'}</p>` : form ? '' : '<p class="row"><button type="button" class="secondary" id="bgAsk">Ask for a new version</button></p>'}
${draft ? `<details class="pf-add"><summary>Change the amounts</summary><form id="bgForm" novalidate>${fields(b.about, b.lines)}<p data-sum role="status"></p><p class="row"><button type="submit" class="secondary">Save the amounts</button></p></form></details>` : ''}
${form ? `<h2>A new version</h2><form id="bgForm" novalidate>${fields(b.about, b.lines)}<p data-sum role="status"></p><label>Why it changes <input name="why" maxlength="300" autocomplete="off"></label><p class="row"><button type="submit">Ask for a yes</button> <button type="button" class="secondary" id="bgStop">Cancel</button></p></form>` : ''}
${was.length ? `<details class="pf-add"><summary>Earlier versions (${was.length})</summary>${was.map(v => `<p><b>Version ${v.n}, ${money(totalOf(v.lines))}</b><span class="small muted pf-sub">Approved by ${esc(v.by)}, ${on(v.at)}${v.why ? `. ${esc(v.why)}` : ''}</span><span class="small pf-sub">${v.lines.map(l => `${esc(kinds[l.kind])} ${money(l.cents)}`).join(', ')}</span></p>`).join('')}</details>` : ''}`);
  const $ = i => document.getElementById(i), redraw = f => { oneView(b).then(() => document.querySelector(f)?.focus({ preventScroll: true })); }, f = $('bgForm'); if (f) tell(f);
  const put = (btn, rec, note, done) => busy(btn, async () => { try { await save(rec, note); } catch (e) { return say(`Not saved: ${e.message.replace(/\.$/, '')}.`, true); } asking = ''; await open(b.id, done); });
  if ($('bgAsk')) $('bgAsk').onclick = () => { asking = b.id; redraw('#bgForm input'); };
  if ($('bgStop')) $('bgStop').onclick = () => { asking = ''; redraw('#bgAsk'); };
  if ($('bgYes')) $('bgYes').onclick = async () => { if (await ask(`Approve ${money(asked)} for ${name}? What you approve stays as it is: a change needs a new version.`, 'Approve it')) put($('bgYes'), b.next ? { ...b, n: b.n + 1, lines: b.next.lines, next: null } : { ...b, state: 'approved' }, `Approved ${b.next ? `version ${b.n + 1} of ` : ''}the budget for ${name}`, 'Approved.'); };
  if ($('bgBack')) $('bgBack').onclick = () => put($('bgBack'), { ...b, next: null }, `Took back a change to the budget for ${name}`, 'Taken back. The version before it holds.');
  if ($('bgGone')) $('bgGone').onclick = async () => { if (await ask(`Remove the budget for ${name}? Nobody has approved it.`, 'Remove it')) busy($('bgGone'), async () => { try { await removeRecord(state.data, 'budget', b.id, { note: `Removed a budget for ${name}`, subject: 'site' }); } catch (e) { return say(e.message, true); } location.hash = '#/profit/budgets'; say('Removed.'); }); };
  if (f) f.onsubmit = e => { e.preventDefault(); const lines = typed(b.about, f); put(f.querySelector('[type=submit]'), draft ? { ...b, lines } : { ...b, next: { lines, why: f.why.value } }, draft ? `Changed the budget for ${name}` : `Asked for a new budget for ${name}`, draft ? 'Saved.' : 'Saved. It waits for a yes.'); };
}
