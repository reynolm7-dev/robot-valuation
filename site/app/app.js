// The online view (F12) and share links (F16). Everything shown comes from Supabase, limited by its security rules
// to the sites the signed-in user is a member of.
import { session, signIn, signOut, signUp, resetPassword, takeSessionFromUrl, setPassword, rest, rpc, esc, when } from './api.js';

const $ = id => document.getElementById(id);
const here = location.origin + location.pathname;
const views = ['signInView', 'setPasswordView', 'homeView', 'reportView'];
const show = v => { views.forEach(x => { $(x).hidden = x !== v; }); };
function say(text, bad = false) { const m = $('msg'); m.hidden = !text; m.textContent = text || ''; m.classList.toggle('bad', bad); }
const busy = async (btn, fn) => { btn.disabled = true; try { await fn(); } catch (e) { say(e.message, true); } finally { btn.disabled = false; } };

const LEVEL = { act: 'Act now', watch: 'Watch' };

async function home() {
  const s = session();
  if (!s) { show('signInView'); $('signOut').hidden = true; $('who').textContent = ''; return; }
  $('who').textContent = s.email || ''; $('signOut').hidden = false;
  show('homeView');
  const sites = await rest('monitor_sites?select=id,name,active&order=name');
  if (!sites.length) {
    $('sites').innerHTML = '<p>No robots are linked to your account yet. Once your trial starts, Assay links your factory\'s robots to this account and they appear here.</p>';
    return;
  }
  const parts = await Promise.all(sites.map(async site => {
    const [hours, reports, stops, alerts] = await Promise.all([
      rest(`monitor_uploads?site_id=eq.${site.id}&kind=eq.summary&select=received_at,robot:body->robot,findings:body->findings,periodFrom:body->>periodFrom,producing:body->summary->>productiveShare,powered:body->summary->>poweredMinutes,cycles:body->summary->cycles&order=id.desc&limit=24`),
      rest(`monitor_reports?site_id=eq.${site.id}&select=id,title,week_ending&order=week_ending.desc&limit=12`),
      rest(`monitor_uploads?site_id=eq.${site.id}&kind=eq.event&select=id,at:body->at,kind:body->>kind,robot:body->robot&order=id.desc&limit=15`),
      rest(`monitor_alerts?site_id=eq.${site.id}&select=subject,sent_at&order=sent_at.desc&limit=10`),
    ]);
    return siteHtml(site, hours, reports, stops, alerts);
  }));
  $('sites').innerHTML = parts.join('');
}

function siteHtml(site, hours, reports, stops, alerts) {
  const robots = new Map();
  for (const h of hours) { const key = h.robot?.serial || 'robot'; if (!robots.has(key)) robots.set(key, []); robots.get(key).push(h); }
  const cards = [...robots.values()].map(hs => {
    const last = hs[0], r = last.robot || {};
    const flags = (last.findings || []).filter(f => f.level !== 'ok');
    const producing = hs.reduce((t, h) => t + (+h.producing || 0) * (+h.powered || 0), 0) / 60;
    const cycles = hs.reduce((t, h) => t + (h.cycles?.length || 0), 0);
    const quiet = Date.now() - Date.parse(last.received_at) > 2 * 3600e3;
    return `<div class="card"><h3>${esc([r.model, r.serial].filter(Boolean).join(' ') || 'Robot')}</h3>
<p class="muted">Last data ${esc(when(last.received_at))}${quiet ? ', <b>nothing since: check the monitor PC is on</b>' : ''}</p>
${flags.length ? flags.map(f => `<p><span class="lvl ${f.level}">${LEVEL[f.level] || f.level}:</span> ${esc(f.check)}. <span class="muted">${esc(f.detail)}</span></p>`).join('') : '<p><span class="lvl">OK.</span> Nothing needs attention in the last hour.</p>'}
<p class="muted">Last ${hs.length} hours: producing ${producing.toFixed(1)} hours, ${cycles} cycles.</p></div>`;
  }).join('');
  return `<h2>${esc(site.name)}${site.active ? '' : ' (paused)'}</h2>
<div class="grid">${cards || '<p>No hourly data yet. It appears within an hour of the monitor starting.</p>'}</div>
<h3 style="margin-top:24px">Weekly reports</h3>
${reports.length ? `<div class="tablewrap"><table><tr><th>Week to</th><th>Report</th></tr>${reports.map(r => `<tr><td class="num">${esc(r.week_ending)}</td><td><button class="link" data-report="${r.id}">${esc(r.title)}</button></td></tr>`).join('')}</table></div>` : '<p class="muted">The first weekly report arrives after the first full week.</p>'}
<h3 style="margin-top:24px">Recent stops</h3>
${stops.length ? `<div class="tablewrap"><table><tr><th>When</th><th>What</th><th>Replay</th></tr>${stops.map(e => `<tr><td class="num">${esc(when(e.at * 1000))}</td><td>${esc(e.kind)}</td><td><a href="replay.html?stop=${e.id}">Watch the stop in 3D</a></td></tr>`).join('')}</table></div>` : '<p class="muted">No stops recorded.</p>'}
<h3 style="margin-top:24px">Alerts sent</h3>
${alerts.length ? `<div class="tablewrap"><table><tr><th>Sent</th><th>Alert</th></tr>${alerts.map(a => `<tr><td class="num">${esc(when(a.sent_at))}</td><td>${esc(a.subject)}</td></tr>`).join('')}</table></div>` : '<p class="muted">None yet.</p>'}`;
}

let reportId = null;
async function openReport(id) {
  const [r] = await rest(`monitor_reports?id=eq.${+id}&select=id,title,week_ending,html`);
  if (!r) throw new Error('That report is no longer available.');
  reportId = r.id;
  $('reportTitle').textContent = `${r.title}, week to ${r.week_ending}`;
  $('reportFrame').srcdoc = r.html;
  $('shareOut').hidden = true;
  show('reportView'); scrollTo(0, 0);
}

$('sites').addEventListener('click', e => { const b = e.target.closest('[data-report]'); if (b) busy(b, () => openReport(b.dataset.report)); });
$('back').onclick = () => { say(''); home().catch(e => say(e.message, true)); };
$('shareBtn').onclick = e => busy(e.target, async () => {
  const token = await rpc('monitor_share_report', { p_report: reportId, p_days: +$('shareDays').value });
  const link = new URL('shared.html', here).href + '#t=' + token;
  const out = $('shareOut');
  out.hidden = false;
  out.textContent = link;
  try { await navigator.clipboard.writeText(link); say('Link copied. Send it to your integrator; it works without signing in.'); }
  catch { say('Copy the link below and send it to your integrator; it works without signing in.'); }
});
$('unshareBtn').onclick = e => busy(e.target, async () => {
  const n = await rpc('monitor_unshare_report', { p_report: reportId });
  $('shareOut').hidden = true;
  say(n ? `Ended ${n} link${n === 1 ? '' : 's'} to this report.` : 'There were no links to this report.');
});

$('signInForm').onsubmit = e => { e.preventDefault(); const f = new FormData(e.target);
  busy(e.submitter, async () => { await signIn(f.get('email'), f.get('password')); say(''); await home(); }); };
$('signUpForm').onsubmit = e => { e.preventDefault(); const f = new FormData(e.target);
  busy(e.submitter, async () => {
    await signUp(f.get('email'), f.get('password'), { full_name: f.get('full_name'), company: f.get('company'), role: f.get('role') }, here);
    say('Check your email and click the link to confirm your account. Then tell Assay, and we\'ll link your robots to it.');
    e.target.reset();
  }); };
$('forgot').onclick = e => { const email = $('signInForm').email.value;
  if (!email) { say('Type your email above first, then press "Forgot your password?" again.', true); return; }
  busy(e.target, async () => { await resetPassword(email, here); say('If that email has an account, a link to set a new password is on its way.'); }); };
$('setPasswordForm').onsubmit = e => { e.preventDefault();
  busy(e.submitter, async () => { await setPassword(new FormData(e.target).get('password')); say('Password saved.'); await home(); }); };
$('signOut').onclick = () => { signOut(); say('Signed out.'); home(); };
$('deleteAccount').onclick = e => {
  if (!confirm('Delete your Assay account? This removes your sign-in and profile and cannot be undone.')) return;
  busy(e.target, async () => { await rpc('delete_my_account'); signOut(); say('Your account has been deleted.'); home(); });
};

const back = takeSessionFromUrl();
if (back?.type === 'recovery') show('setPasswordView');
else home().catch(e => { say(e.message, true); if (!session()) show('signInView'); });
