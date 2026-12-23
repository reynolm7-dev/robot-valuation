// Files made in the browser, from what it already holds: nothing is sent anywhere.
export function downloadFile(name, body, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([body], { type }));
  a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
// Rows as CSV text. Words that a spreadsheet would run as a formula ("=…", "+…") are kept as words; numbers stay numbers.
const cell = v => { const t = String(v ?? ''), run = typeof v !== 'number' && /^[=+\-@\t\r]/.test(t);
  return run || /[",\r\n]/.test(t) ? `"${run ? "'" : ''}${t.replace(/"/g, '""')}"` : t; };
export const csvText = rows => rows.map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
