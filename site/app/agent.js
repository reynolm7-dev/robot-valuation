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
    worklog: ['work log', 'task queue', 'robot tasks', 'robot work'],
    jobs: ['jobs', 'customer orders'],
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

// Jump to: the entries that hold every word typed. Those that name it come first, so "cell 2" finds Cell 2 before a robot
// with a 2 in its serial number.
export function findIn(typed, items) {
  const words = String(typed || '').trim().toLowerCase().split(/\s+/).filter(Boolean); if (!words.length) return items;
  const starts = words.map(w => new RegExp(`(?:^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`)), said = words.join(' ');
  const rank = l => l.startsWith(said) ? 2 : starts.every(re => re.test(l)) ? 1 : 0;
  return items.filter(x => words.every(w => x.key.toLowerCase().includes(w))).map((x, i) => ({ x, i, r: rank(x.label.toLowerCase()) })).sort((a, b) => b.r - a.r || a.i - b.i).map(o => o.x);
}
