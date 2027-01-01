// Connect a robot (#/connect/<step>): one question a screen, from the factory's name to its first reading. What is typed is kept in this
// page only. The settings file holds a key Halberd shows once, so it is never written to storage, the address or the log.
import { $, page, pageHead, state, say, busy, fillPicker } from './app.js';
import { esc, session, when, SUPABASE_URL, SUPABASE_KEY } from './api.js';
import { createSite, listSites, setupStatus } from './data.js';
import { mark } from './marks.js';
import { chainHtml } from './connect-art.js';

const STEPS = [['site', 'Your factory', 'Give it a name.'], ['robot', 'The robot', 'Say where it is on the factory network.'], ['pc', 'The factory PC', 'Put the monitor and its settings file on a PC that stays on.'],
  ['check', 'The setup check', 'Ten seconds, to see that the PC can read the robot.'], ['start', 'The first reading', 'Start the monitor. The first figures arrive within the hour.']];
const MON = 'C:\\halberd\\monitor', CFG = 'C:\\halberd\\agent.json', EVERY = 15000;
const RUN = { check: `node ${MON}\\check.mjs --config ${CFG}`, start: `node ${MON}\\agent.mjs --config ${CFG}`,
  always: `schtasks /Create /TN "Halberd monitor" /SC ONSTART /RU SYSTEM /RL HIGHEST /TR "\\"C:\\Program Files\\nodejs\\node.exe\\" ${MON}\\agent.mjs --config ${CFG}"` };
const made = { site: null, token: '', host: '', kept: false };   // this visit's answers
let timer = null;
addEventListener('beforeunload', e => { if (made.token && !made.kept) e.preventDefault(); });

const go = key => { location.hash = `#/connect/${key}`; };
const copyable = (id, text) => `<div class="cncopy"><pre class="code" id="${id}">${esc(text)}</pre><button type="button" class="secondary small" data-copy="${id}">Copy</button></div>`;
const config = () => JSON.stringify({ host: made.host, site: made.site.name, dir: 'C:\\halberd\\data', ingestUrl: SUPABASE_URL, anonKey: SUPABASE_KEY, siteToken: made.token }, null, 2);
// Where you are: every step named, what is behind you ticked and open to go back to.
const trail = at => { const now = STEPS.findIndex(([k]) => k === at);
  return `<nav aria-label="Steps"><p class="cnat small muted">Step ${now + 1} of ${STEPS.length}<span class="cnnow">: ${STEPS[now][1][0].toLowerCase() + STEPS[now][1].slice(1)}</span></p><ol class="cnsteps">${STEPS.map(([k, name], i) => `<li${i < now ? ' class="done"' : ''}${i === now ? ' aria-current="step"' : ''}>${i < now && k !== 'site' ? `<a href="#/connect/${k}">${name}</a>` : `<span>${name}</span>`}</li>`).join('')}</ol></nav>`; };
const draw = (at, title, lead, body) => page(`<div class="cn">${trail(at)}${pageHead({ title, lead })}${body}</div>`, 'settings');

function bindCopies() {
  document.querySelectorAll('[data-copy]').forEach(b => b.onclick = () => navigator.clipboard.writeText($(b.dataset.copy).textContent)
    .then(() => { if (b.dataset.copy === 'cfg') made.kept = true; say('Copied.'); }, () => say('Select the text and copy it.', true)));
}

// ---- The steps ------------------------------------------------------------------------------------------------------
function siteStep() {
  const mine = made.site ? [] : state.sites || [];
  draw('site', 'What is your factory called?', 'Your team sees this name at the top of every page.', `
<form id="cnSite" class="cnform"><label>Factory name <input name="name" minlength="2" maxlength="80" autocomplete="organization" required></label><button>Continue</button></form>
${made.site ? `<p class="small muted">${esc(made.site.name)} is already added. <a href="#/connect/robot">Carry on with it</a></p>` : ''}
${mine.length ? `<h2>Or carry on with one you have added</h2><ul class="cnmine">${mine.map(s => `<li><span>${esc(s.name)}</span><button type="button" class="secondary small" data-site="${esc(s.id)}" aria-label="See how ${esc(s.name)} is doing">See how it is doing</button></li>`).join('')}</ul>` : ''}`);
  document.querySelectorAll('[data-site]').forEach(b => b.onclick = () => { Object.assign(made, { site: mine.find(s => s.id === b.dataset.site), token: '', kept: false }); go('check'); });
  $('cnSite').onsubmit = e => { e.preventDefault(); const name = new FormData(e.target).get('name').trim();
    busy(e.submitter, async () => { const r = await createSite(name); Object.assign(made, { site: { id: r.id, name }, token: r.token, kept: false }); go('robot');
      try { state.sites = await listSites(); fillPicker(state.data?.id || r.id); } catch { /* the picker is filled again on the next visit */ } }); };
}
function robotStep() {
  draw('robot', 'Where is the robot?', 'Halberd reads it over the factory network. Nothing is installed on the robot and its program isn\'t changed.', `
<form id="cnRobot" class="cnform"><label>The robot's IP address <input name="host" inputmode="decimal" placeholder="192.168.0.10" value="${esc(made.host)}" pattern="\\s*(25[0-5]|2[0-4]\\d|1?\\d?\\d)(\\.(25[0-5]|2[0-4]\\d|1?\\d?\\d)){3}\\s*" autocomplete="off" spellcheck="false" aria-describedby="cnWhere" required></label>
<p class="small muted" id="cnWhere">On an e-Series robot's tablet: the menu, then Settings, System, Network.</p><button>Continue</button></form>
<h2>What works today</h2><ul class="steps"><li>A Universal Robots <span class="nb">e-Series</span> or CB3 arm.</li><li>Ports 30004 and 29999 open from the PC to the robot. They usually are.</li></ul>`);
  const box = $('cnRobot').elements.host; box.oninput = () => box.setCustomValidity(''); box.oninvalid = () => box.setCustomValidity(box.value ? 'An address is four numbers with dots between, such as 192.168.0.10.' : 'Type the robot\'s address.');
  $('cnRobot').onsubmit = e => { e.preventDefault(); const host = box.value.trim(); if (host !== made.host) made.kept = false; made.host = host; go('pc'); };
}
function pcStep() {
  if (!made.token) return draw('pc', 'Set up the factory PC', 'The settings file holds a key that is shown only once, so it can\'t be made again here.', `
<p>If the file is on the factory PC, go on to the setup check. If it is lost, <a href="#/connect/site">add the factory again</a> under a new name.</p><p class="row"><a class="btn" href="#/connect/check">Go to the setup check</a></p>`);
  draw('pc', 'Set up the factory PC', 'Any Windows PC on the robot\'s network that stays on. An old office PC is fine.', `
<ol class="cndo"><li><h2>Save the settings file</h2><p>It has your robot's address and your factory's key in it. The key is shown only now. Anyone with it can send data to your site, but can't read anything.</p>
<p class="row"><a class="btn" id="cnFile" download="agent.json">Download agent.json</a></p><details><summary>See what is in it</summary>${copyable('cfg', config())}</details></li>
<li><h2>Put it on the PC</h2><p>Save it as <code>${CFG}</code>. Copy the <code>monitor</code> folder from Halberd to <code>${MON}</code>.</p></li>
<li><h2>Install Node.js</h2><p>The monitor runs on it. Take the LTS version from <a href="https://nodejs.org" target="_blank" rel="noopener">nodejs.org</a> and keep the choices it offers.</p></li></ol>
<p class="row"><button type="button" class="secondary" id="cnNext">The PC is ready</button></p>`);
  const url = URL.createObjectURL(new Blob([config()], { type: 'application/json' })); $('cnFile').href = url; $('cnFile').onclick = () => { made.kept = true; };
  $('cnNext').onclick = () => { if (!made.kept) return say('Download the settings file first. Its key is not shown again.', true); go('check'); };
  bindCopies();
}
function checkStep() {
  draw('check', 'Run the setup check', 'It tests the robot\'s two ports, reads one second of live data and sends the result here.', `
<p>On the factory PC, open Command Prompt, paste this and press Enter.</p>${copyable('cnRun', RUN.check)}
<div id="cnLive" class="cnlive" role="status"></div><p class="row"><a class="btn secondary" id="cnNext" href="#/connect/start">Go on without it</a></p>`);
  bindCopies(); watch(checkLive);
}
function startStep() {
  draw('start', 'Start the monitor', 'It reads the robot all day and sends one summary an hour.', `
<div id="cnHow"><p>On the factory PC, paste this and press Enter. It says when it has connected.</p>${copyable('cnRun', RUN.start)}
<details><summary>Keep it running after a restart</summary><p>Open Command Prompt as an administrator and run this once. Then set the PC never to sleep.</p>${copyable('cnAlways', RUN.always)}</details></div>
<div id="cnLive" class="cnlive" role="status"></div>`);
  bindCopies(); watch(startLive);
}

// ---- What has arrived, looked at every 15 seconds while the step is open ----------------------------------------------
const row = (level, title, text = '') => `<li>${mark(level)}<span><b>${title}</b>${text ? `<br><span class="muted">${text}</span>` : ''}</span></li>`;
const ago = iso => esc(when(Date.parse(iso)));
function watch(show) {
  clearTimeout(timer); const box = $('cnLive'); if (!box) return;
  if (!box.innerHTML) box.innerHTML = `<ul class="checklist">${row('todo', 'Looking for what has arrived')}</ul>`;
  setupStatus(made.site.id).then(st => show(st), () => `<ul class="checklist">${row('todo', 'Cannot reach Halberd just now', 'Trying again in 15 seconds.')}</ul>`)
    // Said again only when it changes, so a screen reader isn't told the same thing every 15 seconds.
    .then(html => { if ($('cnLive') === box && box.dataset.said !== html) { box.dataset.said = html; box.innerHTML = html; } })
    .finally(() => { if ($('cnLive') === box) timer = setTimeout(() => watch(show), EVERY); });
}
function checkLive({ check: c, started, first }) {
  const next = $('cnNext'), on = c?.ok || started || first; if (next && on) { next.textContent = 'Continue'; next.classList.remove('secondary'); }
  return `<ul class="checklist">${!c ? (on ? row('ok', 'The monitor is already running') : row('todo', 'Waiting for the result', 'It appears here a few seconds after the check has run.'))
    : c.ok ? row('ok', 'The PC can read the robot', `${ago(c.at)}${c.robot?.model ? `. ${esc(c.robot.model)}${c.robot.serial ? `, serial ${esc(c.robot.serial)}` : ''}` : ''}`)
    : row('act', 'The check found a problem', `${ago(c.at)}. The check also prints this on the PC. Put it right and run it again.`) + (c.steps || []).filter(s => !s.ok).map(s => row('todo', esc(s.text || ''), esc(s.fix || ''))).join('')}</ul>`;
}
function startLive({ started, first }) {
  if (first) { const h = $('page').querySelector('h1'); if (h) h.textContent = 'Your first reading is in'; $('cnHow')?.remove(); document.querySelector('.cn .plead')?.remove(); }
  return first ? `<ul class="checklist">${row('ok', `${esc(made.site.name)} is connected`, `First summary ${ago(first.at)}${first.robot?.model ? `, from ${esc(first.robot.model)}` : ''}.`)}</ul>
<p>Halberd now learns what is normal for this robot. Findings start after 3 days.</p><p class="row"><a class="btn" href="./?site=${encodeURIComponent(made.site.id)}#/overview">Open your factory</a></p>`
    : `<ul class="checklist">${started ? row('ok', 'The monitor is running', `Since ${ago(started.at)}.`) : row('todo', 'Waiting for the monitor to start')}${row('todo', 'Waiting for the first summary', 'It arrives within the hour. You can close this page and come back.')}</ul>`;
}

// Someone with no account yet sees what it takes, and where to begin.
const outside = () => page(`<div class="cn">${pageHead({ title: 'Connect a robot', lead: 'A small program on a PC in the factory reads the robot and sends one summary an hour. Nothing is installed on the robot and its program isn\'t changed.' })}${chainHtml('')}
<h2>Five steps</h2><ol class="steps">${STEPS.map(([, name, what]) => `<li><b>${name}.</b> ${what}</li>`).join('')}</ol>
<p class="row"><a class="btn" href="./">Sign in or create an account</a><a class="btn secondary" href="?demo=1#/overview">Open the demo factory</a></p></div>`, 'settings');

const SHOW = { site: siteStep, robot: robotStep, pc: pcStep, check: checkStep, start: startStep };
export function connectPage(at = 'site') {
  clearTimeout(timer);
  if (!session()) return outside();
  if (!SHOW[at] || (at !== 'site' && !made.site)) { if (at !== 'site') history.replaceState(null, '', '#/connect'); at = 'site'; }
  if (at === 'pc' && made.token && !made.host) { history.replaceState(null, '', '#/connect/robot'); at = 'robot'; }
  SHOW[at]();
}
