const MODULES = [
  ['overview', 'Overview'], ['map', 'Map'], ['fleet', 'Fleet'], ['safety', 'Safety'],
  ['tasks', 'Tasks'], ['worklog', 'Work log'], ['production', 'Production'], ['maintenance', 'Maintenance'],
  ['intelligence', 'Intelligence'], ['rules', 'Routines'], ['reports', 'Reports'], ['financials', 'Financials'], ['connections', 'Connections'], ['settings', 'Settings']
];

const PROMPTS = [
  'What changed against last week?',
  'Why is output down?',
  'How much output did we lose to downtime?',
  'Which robot costs us the most?',
  'What maintenance comes first?'
];

export function navigationIntent(value) {
  const match = String(value || '').trim().match(/^(?:open|show|go to|take me to|navigate to|switch to)\s+(?:the\s+)?(.+?)\s*$/i);
  if (!match) return null;
  const target = match[1].toLowerCase().replace(/[.!?]+$/, '').trim();
  const aliases = {
    overview: ['overview', 'home', 'command centre', 'command center'],
    map: ['map', 'floor map', 'floor plan'],
    fleet: ['fleet', 'robots', 'machines', 'assets'],
    safety: ['safety', 'incidents'],
    tasks: ['tasks', 'my tasks', 'to do', 'todo', 'approvals'],
    worklog: ['work log', 'task queue', 'robot tasks', 'robot work', 'jobs'],
    rules: ['routines', 'routine', 'rules', 'automations'],
    reports: ['reports', 'report'],
    production: ['production', 'orders', 'output'],
    maintenance: ['maintenance', 'service', 'repairs'],
    intelligence: ['intelligence', 'insights', 'analytics', 'analysis'],
    financials: ['financials', 'finance', 'money', 'costs'],
    connections: ['connections', 'connection', 'connectors', 'integrations', 'data sources', 'equipment list', 'data quality'],
    settings: ['settings', 'configuration', 'configure']
  };
  for (const [route, names] of Object.entries(aliases)) if (names.includes(target)) return route;
  return null;
}

export function mountAgentDock({ root, siteName = 'Your factory', demo = false, onAsk, onNavigate }) {
  if (!root) return;
  root.hidden = false;
  if (root.dataset.mounted !== 'true') {
    root.innerHTML = `
      <section class="agent-frame" aria-labelledby="agentTitle">
        <div class="agent-heading">
          <div class="agent-identity">
            <span class="agent-mark" aria-hidden="true">H</span>
            <div>
              <h2 id="agentTitle">Ask Halberd</h2>
              <p class="agent-context" data-agent-context>Factory data assistant</p>
            </div>
          </div>
          <span class="agent-mode"><span class="agent-live-dot"></span> Evidence-backed preview</span>
        </div>
        <form class="agent-form" id="agentForm">
          <label class="sr" for="agentInput">Ask a question about this factory</label>
          <input id="agentInput" name="question" type="text" maxlength="240" autocomplete="off"
            placeholder="Ask about production, downtime, assets, maintenance or cost…">
          <button class="btn" type="submit">Ask Halberd</button>
        </form>
        <div class="agent-prompts" aria-label="Suggested questions">
          ${PROMPTS.map((p, i) => `<button type="button" class="agent-prompt" data-agent-prompt="${i}">${p}</button>`).join('')}
        </div>
        <nav class="agent-modules" aria-label="Open a factory module">
          <span>Open</span>
          ${MODULES.map(([id, label]) => `<button type="button" data-agent-nav="${id}">${label}</button>`).join('')}
        </nav>
        <section class="agent-response" id="agentResponse" aria-live="polite" aria-label="Halberd answer" hidden></section>
        <p class="agent-footnote">Answers use the current site's recorded and calculated data. This preview uses Halberd's deterministic analysis engine; generative AI and machine-control actions are not connected.</p>
      </section>`;
    const form = root.querySelector('#agentForm');
    const input = root.querySelector('#agentInput');
    const response = root.querySelector('#agentResponse');
    const ask = async value => {
      const question = String(value || '').trim();
      if (!question) { input.focus(); return; }
      const destination = navigationIntent(question);
      if (destination) {
        response.hidden = false;
        response.innerHTML = `<p class="agent-nav-result">Opening ${MODULES.find(x => x[0] === destination)?.[1] || destination}.</p>`;
        onNavigate?.(destination);
        return;
      }
      const button = form.querySelector('button[type="submit"]');
      button.disabled = true;
      response.hidden = false;
      response.innerHTML = '<p class="agent-working">Checking the current factory data…</p>';
      try {
        const result = await onAsk?.(question);
        response.innerHTML = result?.html || '<p>The data assistant returned no answer.</p>';
      } catch (error) {
        response.textContent = 'The answer could not be calculated. Try again or open Intelligence.';
      } finally {
        button.disabled = false;
      }
    };
    form.addEventListener('submit', event => { event.preventDefault(); ask(input.value); });
    root.querySelectorAll('[data-agent-prompt]').forEach(button => button.addEventListener('click', () => {
      const prompt = PROMPTS[Number(button.dataset.agentPrompt)];
      input.value = prompt;
      ask(prompt);
    }));
    root.querySelectorAll('[data-agent-nav]').forEach(button => button.addEventListener('click', () => onNavigate?.(button.dataset.agentNav)));
    root.dataset.mounted = 'true';
  }
  const context = `${siteName} · ${demo ? 'Simulated demo data' : 'Connected site data'}`;
  const contextNode = root.querySelector('[data-agent-context]');
  if (contextNode && root.dataset.context !== context) {
    contextNode.textContent = context;
    root.dataset.context = context;
    const response = root.querySelector('#agentResponse');
    if (response) { response.hidden = true; response.textContent = ''; }
    const input = root.querySelector('#agentInput');
    if (input) input.value = '';
  }
}
