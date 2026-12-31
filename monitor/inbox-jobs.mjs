// app engine
// Apart from inbox-groups.mjs, because the count in the header needs this at the start and none of the rest.
const askedOn = t => new Date(t.at * 1000).toLocaleDateString('en-IE', { weekday: 'short', day: 'numeric', month: 'short' });

// The inbox with the jobs that wait for approval among what waits for a yes, so every page counts them.
export function withJobs(B, work = []) {
  const waits = work.filter(t => t.state === 'open' && t.waits); if (!waits.length) return B;
  const ask = (t, i) => ({ sev: 'idea', name: '', title: t.title, href: t.href, ...i, id: i?.id || `task:${t.id}`, source: 'job', task: t, fact: `Asked by ${t.by || 'someone'}, ${askedOn(t)}.` });
  const hand = B.hand.filter(i => !i.task?.waits), held = B.hand.filter(i => i.task?.waits), taken = new Set([...held, ...B.review].map(i => i.task?.id));
  const approval = [...B.approval, ...held.map(i => ask(i.task, i)), ...waits.filter(t => !taken.has(t.id)).map(t => ask(t))];
  return { ...B, hand, approval, counts: { ...B.counts, hand: hand.length, approval: approval.length, total: B.action.length + B.review.length + approval.length } };
}
