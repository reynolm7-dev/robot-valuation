// Sends a queued work-order webhook for supabase/alerts.sql. The database queues the request in monitor_hook_outbox
// and posts its id here; this claims the row once, checks the address and sends it.
//
// Why a relay: pg_net, which sends the database's requests, follows redirects and can't see where a name resolves,
// so a public address could pass the request on to an internal one. Here a name must resolve only to public
// addresses, redirects are never followed and nothing is read back but the status.
//
// Deploy with JWT checks off (the database calls it without one): anyone can post an id, but only a row the
// database queued in the last 10 minutes is sent, and only once.

import { createClient } from 'npm:@supabase/supabase-js@2.49.4';
import { hookHost, publicIp } from './address.js';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
  auth: { persistSession: false },
});

// Every address the name resolves to, from the runtime's resolver, or from DNS over HTTPS where that isn't offered.
async function resolve(host: string): Promise<string[]> {
  try {
    const got = await Promise.allSettled([Deno.resolveDns(host, 'A'), Deno.resolveDns(host, 'AAAA')]);
    const ips = got.flatMap(r => (r.status === 'fulfilled' ? r.value : []));
    if (ips.length || got.some(r => r.status === 'fulfilled')) return ips;
  } catch { /* not offered here */ }
  const ips: string[] = [];
  for (const type of ['A', 'AAAA']) {
    const r = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=${type}`,
      { headers: { accept: 'application/dns-json' }, signal: AbortSignal.timeout(4000) });
    const j = await r.json();
    for (const a of j.Answer || []) if (a.type === 1 || a.type === 28) ips.push(a.data);
  }
  return ips;
}

async function deliver(url: string, body: unknown): Promise<{ status?: number; error?: string }> {
  const host = hookHost(url);
  if (!host) return { error: 'address not allowed' };
  let ips: string[];
  try { ips = await resolve(host); } catch { return { error: 'name did not resolve' }; }
  if (!ips.length) return { error: 'name did not resolve' };
  if (!ips.every(publicIp)) return { error: 'name resolves to a private address' };
  try {
    const res = await fetch(url, {
      method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(8000),
      headers: { 'Content-Type': 'application/json', 'User-Agent': 'Halberd-webhook' }, body: JSON.stringify(body),
    });
    await res.body?.cancel();
    return res.status >= 300 && res.status < 400 ? { status: res.status, error: 'redirect not followed' } : { status: res.status };
  } catch (e) {
    return { error: e instanceof Error && e.name === 'TimeoutError' ? 'timed out' : 'could not connect' };
  }
}

Deno.serve(async req => {
  if (req.method !== 'POST') return new Response(null, { status: 405 });
  let id: unknown;
  try { ({ id } = await req.json()); } catch { /* bad body */ }
  if (!Number.isSafeInteger(id) || (id as number) < 1) return new Response(null, { status: 400 });
  const { data: row, error } = await db.rpc('monitor_hook_claim', { p_id: id });
  if (error || !row) return new Response(null, { status: 404 });
  const out = await deliver(row.url, row.body);
  await db.rpc('monitor_hook_done', { p_id: id, p_status: out.status ?? null, p_error: out.error ?? null });
  return new Response(null, { status: 204 });
});
