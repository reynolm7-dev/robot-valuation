// "Open fleet", "show the map": what the person typed, as the page to go to, or null when it is a question.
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
