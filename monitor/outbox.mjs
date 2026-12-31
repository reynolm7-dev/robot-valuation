// A folder of files waiting to be sent to Halberd. The agent writes summaries and stop windows here first, so nothing
// is lost while the network or Halberd is down; each file moves to sent/ once Halberd has it.
// With no ingest address (offline mode) files just collect here, and the factory sends the folder each week.
import fs from 'node:fs';
import path from 'node:path';

// readings-: batches of normalised readings from the gateway's OPC UA and MQTT connectors (connectors/buffer.mjs).
const NAME = /^(summary|event|status|readings)-[A-Za-z0-9._-]{1,100}\.json$/;

export class Outbox {
  constructor(dir) {
    this.dir = dir;
    for (const d of ['outbox', 'sent', 'rejected']) fs.mkdirSync(path.join(dir, d), { recursive: true });
  }

  // name: e.g. "summary-20261207T100000Z-20245300511.json" (hour, then the robot). Written to a temporary file first so a power cut can't leave half a file.
  put(name, body) {
    if (!NAME.test(name)) throw new Error(`outbox: bad file name ${name}`);
    const file = path.join(this.dir, 'outbox', name), tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(body));
    fs.renameSync(tmp, file);
    return name;
  }

  // kinds: only files of these kinds (e.g. ['readings']); all by default.
  pending(kinds) {
    return fs.readdirSync(path.join(this.dir, 'outbox')).filter(n => NAME.test(n) && (!kinds || kinds.includes(n.split('-')[0]))).sort();
  }

  read(name) {
    if (!NAME.test(name)) throw new Error(`outbox: bad file name ${name}`);
    return JSON.parse(fs.readFileSync(path.join(this.dir, 'outbox', name), 'utf8'));
  }

  // Removes a waiting file without sending it (the readings buffer's cap). Returns false if it was already gone.
  drop(name) {
    if (!NAME.test(name)) throw new Error(`outbox: bad file name ${name}`);
    try { fs.rmSync(path.join(this.dir, 'outbox', name)); return true; } catch { return false; }
  }

  // Keeps at most max files of one kind waiting by dropping the oldest, so weeks offline during a stop storm can't fill
  // the disk. Only for kinds that can be lost (stop windows); summaries are small and are never capped. Returns how many
  // were dropped.
  cap(kind, max) {
    const waiting = this.pending([kind]);
    let dropped = 0;
    for (const name of waiting.slice(0, Math.max(0, waiting.length - max))) if (this.drop(name)) dropped++;
    return dropped;
  }

  // Sends files oldest first with post(kind, name, body), which resolves 'ok', 'reject' (Halberd will never accept
  // this file: set it aside) or throws (try again later). Stops at the first failure so files arrive in order.
  // kinds: send only files of these kinds and leave the rest waiting. refused: told the name of each file set aside.
  async flush(post, { kinds, refused = () => {} } = {}) {
    let sent = 0;
    for (const name of this.pending(kinds)) {
      const file = path.join(this.dir, 'outbox', name);
      let body;
      try { body = JSON.parse(fs.readFileSync(file, 'utf8')); }
      catch { fs.renameSync(file, path.join(this.dir, 'rejected', name)); continue; }   // unreadable: set aside, don't block the rest
      const r = await post(name.split('-')[0], name, body);
      fs.renameSync(file, path.join(this.dir, r === 'reject' ? 'rejected' : 'sent', name));
      if (r === 'reject') refused(name); else sent++;
    }
    return sent;
  }

  // Sent files are a local copy only; keep 60 days of them.
  prune(days = 60) {
    const cutoff = Date.now() - days * 86400_000, d = path.join(this.dir, 'sent');
    for (const n of fs.readdirSync(d)) if (fs.statSync(path.join(d, n)).mtimeMs < cutoff) fs.rmSync(path.join(d, n));
  }
}

export const setAside = name => `Halberd could not use ${name}: it is in the rejected folder, and the Readers page says why`;

// Supabase's newer keys (sb_publishable_..., sb_secret_...) go in the apikey header only; older JWT keys (eyJ...) also
// go in Authorization, or Supabase treats the request as anonymous.
export function keyHeaders(key, extra = {}) {
  return { ...extra, apikey: key, ...(key.startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {}) };
}

// Posts one file to the Supabase function in supabase/monitor.sql. Uses the project's public anon key; the site
// token is what identifies the factory.
export function supabasePoster({ ingestUrl, anonKey, siteToken, timeoutMs = 30_000 }) {
  const url = `${ingestUrl.replace(/\/$/, '')}/rest/v1/rpc/monitor_ingest`;
  return async (kind, name, body) => {
    const res = await fetch(url, {
      method: 'POST', signal: AbortSignal.timeout(timeoutMs),
      headers: keyHeaders(anonKey, { 'Content-Type': 'application/json', 'User-Agent': 'halberd-monitor' }),
      body: JSON.stringify({ p_token: siteToken, p_kind: kind, p_name: name, p_body: body }),
    });
    const text = (await res.text()).slice(0, 300);
    // 'refused': Halberd has it down with the reason (supabase/monitor.sql, shown on the Readers page) but can't use it.
    if (res.ok) return text.trim() === '"refused"' ? 'reject' : 'ok';
    // A bad name, kind or size won't get better by retrying. A bad token or a server problem might (once fixed).
    if (res.status === 400 && /too large|check constraint|violates/.test(text)) return 'reject';
    throw new Error(`upload failed: HTTP ${res.status} ${text}`);
  };
}
