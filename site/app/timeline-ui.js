// The timeline: a record's history, newest first, grouped by day, with comments in the same stream (engine/timeline.js
// builds the entries). Used on each robot, each job and the whole site.
import { esc } from './api.js';
import { byDay, KINDS } from './engine/timeline.js';
import { mark } from './marks.js';

const hm = (t, tz) => new Date(t * 1000).toLocaleTimeString('en-IE', { timeZone: tz, hour: '2-digit', minute: '2-digit' });
const dayLabel = (day, today) => day === today ? 'Today'
  : new Date(`${day}T12:00:00Z`).toLocaleDateString('en-IE', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });
const TONE = { good: 'Win', watch: 'Worth a look', act: 'Act now', note: '' };
const MARK = { good: 'ok', watch: 'watch', act: 'act' };

// entries: from eventLog. subject: the record comments go on (null: no comment box). kind: a KINDS key.
// where: show which robot or job each entry is about (the site timeline). shown: how many entries to show.
export function timelineHtml(entries, { subject = null, tz = 'UTC', where = false, kind = 'all', shown = 40, demo = false, today = null } = {}) {
  const pick = (KINDS.find(k => k[0] === kind) || KINDS[0])[2], list = entries.filter(pick), page = list.slice(0, shown);
  const post = subject ? `<form class="tlpost" id="tlPost"><label for="tlText">Add a comment</label>
<textarea id="tlText" name="text" rows="2" maxlength="500" required placeholder="${subject.startsWith('job:') ? 'Customer moved the due date to Friday' : subject.startsWith('robot:') ? 'Changed the gripper pads after the 14:00 stop' : 'Audit on Friday: keep the cells tidy'}"></textarea>
<div class="tlpostrow"><span class="small muted">${demo ? 'In the demo, comments stay in this browser.' : 'Everyone on this site sees it.'}</span><button type="submit"${subject.startsWith('job:') ? ' class="secondary"' : ''}>Post comment</button></div></form>` : '';
  const filter = where ? `<div class="seg tlfilter" role="group" aria-label="Show">${KINDS.map(([k, label]) => `<button type="button" data-tlkind="${k}" aria-pressed="${k === kind}">${label}</button>`).join('')}</div>` : '';
  const item = e => `<li class="tl">${mark(MARK[e.tone] || (e.kind === 'comment' ? 'info' : 'none'))}
<div class="tlbody">${e.kind === 'comment' ? `<blockquote class="tlnote">${esc(e.title)}</blockquote>` : `<p class="tltitle">${esc(e.title)}${TONE[e.tone] ? `<span class="vh">, ${TONE[e.tone]}</span>` : ''}</p>`}
${e.detail ? `<p class="small muted">${esc(e.detail)}</p>` : ''}
<p class="tlmeta small muted">${[where && e.where ? `<a href="${e.subject.startsWith('job:') ? `#/job/${encodeURIComponent(e.subject.slice(4))}` : `#/robot/${encodeURIComponent(e.subject.slice(6))}/timeline`}">${esc(e.where)}</a>` : '',
    e.who ? esc(e.kind === 'comment' ? e.who : `by ${e.who}`) : ''].filter(Boolean).join(', ')}${e.kind === 'comment' && e.mine && e.id != null ? ` <button type="button" class="linkbtn" data-tldel="${esc(String(e.id))}">Delete</button>` : ''}</p></div>
<time class="tltime" datetime="${new Date(e.at * 1000).toISOString()}">${hm(e.at, tz)}</time></li>`;
  const days = byDay(page, tz).map(d => `<h3 class="tlday"${where ? ' aria-level="2"' : ''}>${esc(dayLabel(d.day, today))}</h3><ol class="tlist">${d.entries.map(item).join('')}</ol>`).join('');
  const empty = `<p class="muted">${kind === 'comment' ? 'No comments yet.' : 'Nothing here yet. Stops, causes found, jobs, sign-offs, service and comments show here as they happen.'}</p>`;
  return `<section class="tline" aria-label="Timeline">${post}${filter}<div id="tlList">${days || empty}</div>
${list.length > shown ? `<p><button type="button" class="secondary" id="tlMore">Show older (${list.length - shown} more)</button></p>` : ''}</section>`;
}
