// A machine's level, its short note and its address. Apart from the tables and the page in machines-ui.js, as every page needs these at the start.
export const pc = v => v == null ? 'n/a' : `${Math.round(v * 100)}%`;
export const machineLevel = a => !a?.now ? 'learning' : a.findings.some(f => f.level === 'act') ? 'act' : a.findings.some(f => f.level === 'watch') ? 'watch' : 'ok';
export const machineNote = a => {
  if (!a?.now) return 'Learning its normal';
  const f = a.findings.filter(x => x.level !== 'ok');
  const say = c => c === 'Blocked' ? 'blocked by the next machine' : c.toLowerCase();
  return f.length ? f.map(x => say(x.check)).slice(0, 2).join(', ') : `running ${pc(a.now.share('running'))} of the time it was on`;
};
export const machineHref = id => `#/machine/${encodeURIComponent(id)}`;
