// Where a work-order webhook may go. Used by the hook-relay Edge Function and tested by monitor/hook-address.test.mjs.
// The same name rules as monitor_hook_host in supabase/alerts.sql and hookHost in site/app/data.js.

const NAME = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const LOCAL = /(^|\.)(localhost|local|internal|localdomain|lan|home|corp|intranet|arpa|test|invalid|onion|nip\.io|sslip\.io|xip\.io|localtest\.me|lvh\.me|traefik\.me|vcap\.me)$/;

// The host of an https address on the standard port, if it is a public-looking name; else null.
export function hookHost(url) {
  if (typeof url !== 'string' || url.length > 500) return null;
  const m = /^https:\/\/([A-Za-z0-9.-]+)(:443)?([/?#]|$)/.exec(url);
  const host = m && m[1].toLowerCase();
  return host && NAME.test(host) && !LOCAL.test(host) ? host : null;
}

// True for an IPv4 address on the public internet: not private, loopback, link-local (cloud metadata), shared,
// benchmarking, documentation, multicast or reserved.
export function publicV4(ip) {
  const p = String(ip).split('.');
  if (p.length !== 4 || p.some(x => !/^\d{1,3}$/.test(x) || +x > 255)) return false;
  const [a, b, c] = p.map(Number);
  return !(a === 0 || a === 10 || a === 127 || a >= 224
    || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168) || (a === 192 && b === 0 && (c === 0 || c === 2)) || (a === 192 && b === 88 && c === 99)
    || (a === 198 && (b === 18 || b === 19)) || (a === 198 && b === 51 && c === 100) || (a === 203 && b === 0 && c === 113));
}

// True for a global unicast IPv6 address (2000::/3), less 6to4, Teredo and documentation, which can stand for other
// addresses. Forms with an IPv4 part (::ffff:10.0.0.1) are refused.
export function publicV6(ip) {
  const s = String(ip).toLowerCase();
  if (!/^[0-9a-f:]+$/.test(s) || (s.match(/::/g) || []).length > 1) return false;
  const [head, tail] = s.includes('::') ? s.split('::') : [s, null];
  const h = head ? head.split(':') : [], t = tail ? tail.split(':') : [];
  if (tail === null && h.length !== 8) return false;
  const g = [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t];
  if (g.length !== 8 || g.some(x => !/^[0-9a-f]{1,4}$/.test(x))) return false;
  const [g0, g1] = g.map(x => parseInt(x, 16));
  return (g0 & 0xe000) === 0x2000 && g0 !== 0x2002 && !(g0 === 0x2001 && (g1 === 0 || g1 === 0x0db8));
}

export const publicIp = ip => (String(ip).includes(':') ? publicV6(ip) : publicV4(ip));
