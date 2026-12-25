// app engine
// The demo's examples, from the factory's own robots and orders, dated back from the end of its data.
const EXAMPLES = {
  shop: [['purchase', 'Buy a spare air regulator for the gripper on {a}', 0, 'yes', 3, 165, 'the price of the one fitted last time', 'Plant manager', ''],
    ['schedule', 'Run a Saturday shift to finish {job}', 1, 'no', 6, 640, 'eight hours of two people at the shop\'s rate', 'Plant manager', 'The weekday shifts can still make the date.'],
    ['time', 'Stop {b} for half a day to look at its shoulder joint', 1, 'changes', 1, null, '', 'Cell lead', 'Do it on Friday after the late shift.', 'Its shoulder draws more current than in its first days.']],
  packing: [['purchase', 'Buy a set of vacuum cups for {a}', 0, 'yes', 4, 90, 'the supplier\'s list price', 'Line A lead', ''],
    ['schedule', 'Move {job} to the night shift', 2, 'no', 8, null, '', 'Shift manager', 'Nobody is trained to clear a jam on nights.'],
    ['time', 'Train two more people to restart {b}', 1, 'changes', 2, 300, 'half a day of two people', 'Shift manager', 'Start with one person from each shift.', 'Only one person on each line can restart it.']],
  welding: [['purchase', 'Buy contact tips and a torch liner for {a}', 0, 'yes', 5, 120, 'the supplier\'s quote', 'Weld lead', ''],
    ['schedule', 'Run {job} on the night shift', 2, 'no', 9, null, '', 'Shop manager', 'Night shift has no one to change the torch tips.'],
    ['time', 'Stop {b} for a day to move its fixture', 1, 'changes', 2, null, '', 'Shop manager', 'Wait until the frames order has gone out.', 'The fixture is hard to reach, and people step into the guard.']],
  mixed: [['purchase', 'Buy a spare battery for a mobile robot', null, 'yes', 4, 1400, 'the maker\'s quote', 'Dispatch lead', ''],
    ['schedule', 'Charge the mobile robots between runs', null, 'no', 7, null, '', 'Plant manager', 'It left assembly waiting for parts.'],
    ['time', 'Stop {b} for half a day to look at its shoulder joint', 1, 'changes', 1, null, '', 'Maintenance', 'Do it in the Monday upkeep slot.', 'A planned look at the joint before the busy season.']],
};
export function demoApprovals({ factory, robots = [], jobs = [], end }) {
  if (!robots.length) return [];
  const short = r => String(r?.name || '').split(':')[0];
  return (EXAMPLES[factory] || []).map(([kind, text, k, answer, daysAgo, eur, basis, by, why, asked = ''], n) => {
    const robot = k == null ? null : robots[k % robots.length], job = jobs[0];
    const title = text.replace('{a}', short(robots[0])).replace('{b}', short(robots[1 % robots.length])).replace('{job}', job?.name || 'this week\'s orders');
    return { id: `demo-approval-${factory}-${n}`, kind, title, subject: text.includes('{job}') && job ? `job:${job.id}` : robot ? `robot:${robot.serial}` : 'site', answer, why, asked, eur, basis, by, at: Math.floor(end - daysAgo * 86400 - 3 * 3600), rev: 1, demo: true };
  });
}
