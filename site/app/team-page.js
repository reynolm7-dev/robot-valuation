// Team (#/team): who signs in to this site and what each may do. An owner adds people with a code, changes roles and removes people;
// everyone else reads it, and may leave. #/team/join: a signed-in person types the code they were given, with or without a site of their own.
// The database decides all of it (supabase/team.sql); this page only keeps from offering what it would refuse. A demo has an example team.
import { page, pageHead, state, say, ask, busy, num, words } from './app.js';
import { mark } from './marks.js';
import { esc, rpc, session } from './api.js';
import { saved } from './data.js';

const $ = id => document.getElementById(id), pl = (n, one, many = `${one}s`) => n === 1 ? one : many;
const ROLES = { owner: ['Owner', 'Everything, including who is on the site, their roles and invites'], manager: ['Manager', 'Works the site, says a problem is not one or leaves it, approves repairs (up to a limit if the owner set one), makes API keys'],
  technician: ['Technician', 'Works the site: records, settings and comments. Says whether a finding is real and takes repairs on. Cannot approve them for someone else'], viewer: ['Viewer', 'Reads only'] };
const CODE_RIGHTS = { owner: 'can do everything, including removing you', manager: 'can work the site and approve repairs', technician: 'can work the site, but not approve repairs for someone else', viewer: 'can read the site and change nothing' };
const a = role => `${role === 'owner' ? 'an' : 'a'} ${role}`;
const day = t => new Date(t * 1000).toLocaleDateString('en-IE', { day: 'numeric', month: 'long', year: 'numeric' });
const upTo = x => x.role !== 'manager' ? '' : x.approve_limit == null ? ', approves any amount' : `, approves up to €${num(x.approve_limit)}`;
const list = names => names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} or ${names.at(-1)}`;

// open: whose form is open. made: a code just made. Both last until the page is loaded again or the site is changed; the code is kept nowhere else.
const view = { site: null, open: null, made: null, demo: null };
async function call(fn, args = {}) {
  const data = state.data;
  if (data?.demo && fn !== 'monitor_redeem_invite') {
    if (!view.demo) { const { demoTeam } = await import('./engine/team-demo.js'); view.demo = demoTeam(Math.floor(Date.now() / 1000)); }
    return view.demo.ask(fn, args);
  }
  return rpc(fn, fn === 'monitor_redeem_invite' ? args : { p_site: data.id, ...args });
}
// The database's refusals, in the page's words. What it says that isn't here is shown as it came.
const SAID = [[/only an owner can do that/, 'Only an owner can do that, and your role has changed.'], [/they are not on this site/, 'They are no longer on this site.'], [/no such site/, 'You are no longer on this site. Reload the page.'],
  [/the only owner of/, 'A site needs an owner. Make someone else an owner first.'], [/20 codes waiting/, 'There are 20 codes waiting. Cancel one first.'],
  [/that code is not valid/, 'That code does not work. It may have been used or cancelled, or have run out. Ask for a new one.'], [/you are already on this site/, 'You are already on that site. Choose it from the list of sites at the top.']];
const inWords = e => SAID.find(([re]) => re.test(e.message))?.[1] || e.message;

// ---- Joining --------------------------------------------------------------------------------------------------------
function joinPage() {
  if (!session()) return page(`${pageHead({ title: 'Join a site' })}<p>Joining a site needs an account. <a href="./#/team/join">Sign in or create one</a> first.</p>`, 'team');
  page(`${pageHead({ title: 'Join a site', lead: 'Type the code an owner of the site gave you.', sub: 'A code works once, for 14 days at most. It decides your role on the site.' })}
<div class="tm"><form id="tmJoin" class="rd-form" novalidate><label>Code <input name="code" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="40" class="tm-code"></label>
<div class="rd-acts"><button type="submit">Join the site</button>${state.data ? '<a class="btn secondary" href="#/team">Back to Team</a>' : ''}</div><p class="fderr tm-err" role="alert"></p></form></div>`, 'team');
  onForm('tmJoin', async f => {
    const code = f.code.value.trim(); if (!code) throw new Error('Type the code you were given.');
    const r = await call('monitor_redeem_invite', { p_code: code });
    location.href = `./?site=${encodeURIComponent(r.site)}#/team`;   // opens the site just joined
  });
}

// What went wrong is said in the form, beside its button, and what was typed stays.
function onForm(id, go) {
  const f = $(id); if (!f) return;
  const err = f.querySelector('.tm-err'), tell = text => { err.textContent = text; };
  f.onsubmit = e => { e.preventDefault(); tell(''); busy(e.submitter, async () => { try { await go(f); } catch (x) { tell(inWords(x)); } }); };
}
// A change to who is on the site. Refused because someone else changed it first: the list is read again, and says so.
async function change(fn, args) {
  try { await call(fn, args); return true; }
  catch (e) { if (!/only an owner can do that|they are not on this site/.test(e.message)) throw e; view.open = null; await draw(); say(inWords(e), true); return false; }
}
// As it is typed: 1500 or 1500.50. "1,500" could be read as one and a half, so it is asked about.
function limitOf(f) {
  const v = f.role.value === 'manager' ? f.limit.value.trim().replace(/^€\s*/, '') : ''; if (!v) return null;
  if (!/^\d{1,9}([.,]\d{1,2})?$/.test(v)) throw new Error('Write the limit as a number, such as 1500, or leave it empty for no limit.');
  return Number(v.replace(',', '.'));
}
const roleFields = (role, limit) => `<label>Role <select name="role">${Object.entries(ROLES).map(([k, [t]]) => `<option value="${k}"${k === role ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
<label data-limit${role === 'manager' ? '' : ' hidden'}>May approve up to, € <input name="limit" type="text" inputmode="decimal" autocomplete="off" maxlength="12" value="${limit ?? ''}" placeholder="No limit"></label>`;
function onRole(f) { const says = f.querySelector('[data-says]'), show = () => { f.querySelector('[data-limit]').hidden = f.role.value !== 'manager'; says.textContent = `${ROLES[f.role.value][0]}: ${CODE_RIGHTS[f.role.value]}.${f.role.value === 'manager' ? ' Leave the limit empty for no limit.' : ''}`; }; f.role.onchange = show; show(); }

// ---- The page -------------------------------------------------------------------------------------------------------
export async function teamPage(arg) {
  if (arg === 'join') return joinPage();
  if (view.site !== state.data.id) Object.assign(view, { site: state.data.id, open: null, made: null });
  return draw();
}
const sec = (id, title, body) => `<div class="rd-sec"><h2 id="${id}">${title}</h2>${body}</div>`;
const rolesTable = () => `<div class="tablewrap"><table class="ftable stack-sm rd-roles"><thead><tr><th scope="col">Role</th><th scope="col">Can</th></tr></thead><tbody>${Object.values(ROLES).map(([r, c]) => `<tr><td><b>${r}</b></td><td>${c}</td></tr>`).join('')}</tbody></table></div>
<p class="small muted">Every member of the site can read the webhook addresses in Settings, viewers too.</p>
<p class="small muted">Saying a finding is real is not an approval, and nor is a repair task you give yourself, under your own name as its owner. A manager with a limit gives the cost when approving a repair for someone else; without a cost, an owner approves it.</p>`;

async function draw(focus) {
  const data = state.data, hash = location.hash, head = o => pageHead({ title: 'Team', status: data.demo ? '<span class="prov simulated">Simulated</span>' : '', ...o });
  let people = null, waiting = [], failed = null;
  try {
    people = await call('monitor_list_members');
    // Whoever is asking is always on the list, so an empty answer is not one.
    if (!people?.some(m => m.you)) failed = 'the answer was empty'; else if (people.find(m => m.you).role === 'owner') waiting = await call('monitor_list_invites');
  } catch (e) { if (/could not find the function/i.test(e.message)) people = null; else failed = inWords(e); }
  if (location.hash !== hash || state.data !== data) return;
  if (failed) {
    page(`${head({ lead: 'The team list could not be loaded.' })}<p class="banner">${mark('watch')} Who is on this site and what they may do is not known just now: ${esc(failed.replace(/\.$/, ''))}.</p><p><button type="button" class="secondary" id="tmAgain">Try again</button></p>`, 'team', 'wide');
    $('tmAgain').onclick = e => busy(e.currentTarget, () => draw()); return;
  }
  if (!people) return page(`${head({ lead: 'Roles aren\'t available yet.' })}<p>Everyone you add can do everything, so add only people you'd trust with all of it. Ask Halberd to add or remove someone.</p>`, 'team', 'wide');

  const me = people.find(m => m.you), owners = people.filter(m => m.role === 'owner'), boss = me.role === 'owner', only = boss && owners.length === 1, n = people.length;
  const nameOf = m => `<b>${esc(m.name)}</b>${m.you && m.name !== 'You' ? ' (you)' : ''}`;
  const member = m => { const open = boss && view.open === m.user_id, can = boss && !(m.you && only);
    return `<li><span>${nameOf(m)}</span><span>${ROLES[m.role]?.[0] || esc(m.role)}${upTo(m)}<span class="small muted tm-since">Since ${day(m.added_at)}</span></span>
<span class="tm-do">${can ? `<button type="button" class="small secondary" data-who="${esc(m.user_id)}" aria-expanded="${open}" aria-label="${open ? 'Close' : 'Change'} ${esc(m.name)}">${open ? 'Close' : 'Change'}</button>` : ''}${m.you && !only ? '<button type="button" class="small secondary" id="tmLeave">Leave this site</button>' : ''}</span>
${open ? `<form id="tmEdit" class="rd-form" novalidate>${roleFields(m.role, m.approve_limit)}<p class="small muted tm-says" data-says role="status"></p>
<div class="rd-acts"><button type="submit" class="secondary">Save role</button>${m.you ? '' : `<button type="button" class="secondary" id="tmRemove">Remove ${esc(m.name)}</button>`}</div><p class="fderr tm-err" role="alert"></p></form>` : ''}</li>`; };
  const made = view.made, url = `${location.origin}${location.pathname}#/team/join`;
  const invite = !boss ? '' : sec('tmAdd', 'Add someone', `${made ? `<div class="tm-made"><p>A code for ${a(made.role)}${upTo(made)}. It works once, until ${day(made.expires_at)}.</p><p class="tm-code" id="tmCode">${esc(made.code)}</p>
<p class="small muted">${data.demo ? 'This is a demo code. It opens nothing.' : 'Copy it now. Halberd keeps no copy, so it can\'t be shown again.'}</p><div class="rd-acts"><button type="button" class="secondary" id="tmCopy">Copy invite</button><button type="button" class="linkbtn" id="tmHide">Hide the code</button></div></div>` : ''}
<p>Make a code and give it to them yourself. They sign in to Halberd, or make an account, and type it in. Halberd sends no email.</p>
<form id="tmInvite" class="rd-form" novalidate>${roleFields('technician')}<label>The code works for <select name="days"><option value="1">1 day</option><option value="7" selected>7 days</option><option value="14">14 days</option></select></label>
<p class="small muted tm-says" data-says role="status"></p><div class="rd-acts"><button type="submit">Make ${made ? 'another' : 'a'} code</button></div><p class="fderr tm-err" role="alert"></p></form>
<h3 id="tmWaitH">Codes waiting to be used</h3>${waiting.length ? `<ul class="rd-list rg-wait" id="tmWaiting">${waiting.map(x => `<li><span><b>${ROLES[x.role]?.[0] || esc(x.role)}</b>${upTo(x)}</span><span>Made ${day(x.created_at)}, works until ${day(x.expires_at)}</span><span class="tm-do"><button type="button" class="small secondary" data-drop="${x.id}" aria-label="Cancel the code for ${a(x.role)} made on ${day(x.created_at)}">Cancel</button></span></li>`).join('')}</ul>` : '<p class="muted">No code is waiting.</p>'}`);
  page(`${head({ lead: `You are ${only ? 'the only owner' : a(me.role)}. ${words(n, true)} ${pl(n, 'person is', 'people are')} on this site.`, sub: `The people who sign in to this site.${data.demo || data.keeps ? ' Training and skills are on <a href="#/people">People</a>.' : ''}` })}
<div class="tm rd">${data.demo ? '<p class="small muted">An example team. Nobody here is real, and changes last until you reload the page.</p>' : ''}
${sec('tmWho', 'Who is on the site', `<ul class="rd-list rg-wait">${people.map(member).join('')}</ul>${only ? '<p class="small muted">A site needs an owner. To leave or change your own role, make someone else an owner first.</p>' : ''}${boss ? '' : `<p class="small muted">An owner adds and removes people: ${esc(list(owners.map(m => m.name)))}.</p>`}`)}
${invite}
${sec('tmRoles', 'What each role can do', rolesTable())}
${data.demo ? '' : `<p class="small"><a href="#/team/join">Join another site with a code</a></p>${boss ? '<p class="small"><a href="#/site-data">Copy or delete this site\'s data</a></p>' : ''}`}</div>`, 'team', 'wide', focus && '#tmWho');
  if (focus) queueMicrotask(() => document.querySelector(focus)?.focus({ preventScroll: true }));

  document.querySelectorAll('[data-who]').forEach(b => b.onclick = () => { const id = b.dataset.who, open = view.open !== id; view.open = open ? id : null; busy(b, () => draw(open ? '#tmEdit select' : `[data-who="${CSS.escape(id)}"]`)); });
  const who = people.find(m => m.user_id === view.open);
  if ($('tmEdit')) {
    onRole($('tmEdit'));
    onForm('tmEdit', async f => {
      const role = f.role.value, p_limit = limitOf(f);
      if (role === who.role && p_limit === (who.approve_limit ?? null)) { view.open = null; return draw(`[data-who="${CSS.escape(who.user_id)}"]`); }
      if (who.you && !await ask(`Change your own role to ${role}? You will no longer be able to add or remove people, or change this back yourself.`, `Become ${a(role)}`)) return;
      if (!who.you && role === 'owner' && who.role !== 'owner' && !await ask(`Make ${who.name} an owner? They will be able to do everything here, including remove you.`, `Make ${who.name} an owner`, { danger: false })) return;
      if (!await change('monitor_set_role', { p_user: who.user_id, p_role: role, p_limit })) return;
      view.open = null;
      if (who.you && !data.demo) return location.reload();   // every page follows the role it was opened with
      await draw(`[data-who="${CSS.escape(who.user_id)}"]`); say(`${who.name} is ${a(role)} now.`);
    });
    if ($('tmRemove')) $('tmRemove').onclick = e => busy(e.currentTarget, async () => {
      if (!await ask(`Remove ${who.name} from this site? They can no longer open it, and the report links they shared stop working. What they wrote down stays.`, `Remove ${who.name}`)) return;
      if (!await change('monitor_remove_member', { p_user: who.user_id })) return;
      view.open = null; await draw('#tmInvite select'); say(`${who.name} is no longer on this site.`);
    });
  }
  if ($('tmLeave')) $('tmLeave').onclick = e => busy(e.currentTarget, async () => {
    if (!await ask('Leave this site? You can no longer open it, and the report links you shared stop working. To come back you need a new code from an owner.', 'Leave this site')) return;
    if (!data.demo && !await saved()) throw new Error('A change was not saved, so you are still on this site. Save it again first.');
    try { await call('monitor_remove_member', { p_user: me.user_id }); } catch (x) { throw new Error(inWords(x)); }
    try { localStorage.removeItem('assay-site'); } catch { /* private window */ }
    location.hash = '#/'; location.reload();
  });
  if (!boss) return;
  onRole($('tmInvite'));
  onForm('tmInvite', async f => {
    const p_role = f.role.value, p_limit = limitOf(f); let r;
    if (p_role === 'owner' && !await ask('Make a code for an owner? Whoever uses it can do everything here, including remove you.', 'Make an owner code', { danger: false })) return;
    try { r = await call('monitor_create_invite', { p_role, p_limit, p_days: +f.days.value }); } catch (e) { if (!/only an owner/.test(e.message)) throw e; await draw(); return say(inWords(e), true); }
    view.made = { ...r, role: p_role, approve_limit: p_limit }; await draw('#tmCopy');
  });
  if (made) {
    $('tmCopy').onclick = () => navigator.clipboard.writeText(`Join ${data.name} on Halberd as ${a(made.role)}.\n\n1. Open ${url} and sign in, or create an account with your work email and sign in.\n2. Type this code: ${made.code}\n\nIt works once, until ${day(made.expires_at)}.`).then(() => say('Copied. Paste it into a message to them.'), () => say('The browser would not copy it. Select the code and copy it.', true));
    $('tmHide').onclick = () => { view.made = null; draw('#tmInvite select'); };
  }
  document.querySelectorAll('[data-drop]').forEach(b => b.onclick = () => busy(b, async () => {
    const x = waiting.find(w => String(w.id) === b.dataset.drop);
    if (!await ask(`Cancel the code for ${a(x.role)} made on ${day(x.created_at)}? Whoever has it can no longer join with it.`, 'Cancel the code')) return;
    if (!await change('monitor_cancel_invite', { p_id: x.id })) return;
    if (made?.id === x.id) view.made = null; await draw('#tmInvite select'); say('The code is cancelled.');
  }));
}
