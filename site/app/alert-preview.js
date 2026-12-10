// What the Act now alert email says, written the same way as monitor_alert_on_upload in supabase/alerts.sql, so a site
// can see exactly what its team will get. monitor/alert-preview.test.mjs checks the fixed wording against the SQL.
export const ALERT_CHECKS = f => f.level === 'act' && (/ joint current$/.test(f.check) || ['Joint temperature', 'Safety stops'].includes(f.check));

// hour: one hourly summary upload ({ robot, periodFrom, findings }). Returns null when nothing in it sends an email.
export function alertEmail(hour, siteName) {
  const hits = (hour.findings || []).filter(ALERT_CHECKS);
  if (!hits.length) return null;
  const robot = [hour.robot?.model, hour.robot?.serial].filter(Boolean).join(' ').trim() || 'Robot';
  const checks = hits.map(f => String(f.check).slice(0, 60));
  const more = checks.length === 1 ? '' : checks.length === 2 ? ' and 1 more' : ` and ${checks.length - 1} more`;
  return {
    subject: `Act now: ${checks[0]}${more}, ${robot} (${siteName})`.slice(0, 150),
    text: [
      `${robot} at ${siteName} needs action. In the hour starting ${String(hour.periodFrom || '').replace('T', ' ').slice(0, 16)} (UTC):`,
      '',
      ...hits.map((f, i) => `- ${checks[i]}: ${String(f.detail ?? '').slice(0, 300)}`),
      '',
      'Check it at the next safe stop. If it\'s expected (for example a heavier part was introduced on purpose), reply',
      'to this email and we\'ll take it into account. You\'ll get at most one email a day for each check on this robot.',
      '',
      'Halberd only reads the robot\'s data. It never sends the robot a command.',
    ].join('\n'),
  };
}
