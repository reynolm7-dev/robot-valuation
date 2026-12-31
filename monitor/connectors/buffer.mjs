// Buffering for connector readings, on the same outbox the UR monitor uses (../outbox.mjs). Readings collect in
// memory and go to disk as readings-<connector>-<time>-<n>.json every few seconds or every few hundred readings, so a
// network outage loses nothing: the files wait in the outbox and are sent oldest first, outgoing only, once the
// network is back. A file is moved to sent/ only after Halberd has it, so nothing is sent twice from the buffer
// (Halberd also ignores a file name it already has, which covers a reply lost on the way back).
// The buffer has a cap (maxFiles readings files waiting). Past it the oldest readings files are dropped and counted,
// like the raw data cap: summaries, stop windows and status files are never dropped.
import { Outbox, setAside } from '../outbox.mjs';

const stamp = ms => new Date(ms).toISOString().replace(/[-:.]/g, '');   // 20261216T101500123Z
const slug = s => String(s).replace(/[^A-Za-z0-9.-]+/g, '_').slice(0, 40);

export class ReadingBuffer {
  // outbox: an Outbox or its folder. site: the site name. maxPerFile readings per file, maxFiles readings files waiting.
  constructor(outbox, { site, maxPerFile = 500, maxFiles = 2000, now = Date.now } = {}) {
    this.outbox = typeof outbox === 'string' ? new Outbox(outbox) : outbox;
    Object.assign(this, { site, maxPerFile, maxFiles, now, pending: new Map(), seq: 0, written: 0, dropped: 0, droppedFiles: 0 });
  }

  // One normalised reading from connector (an object with id and kind).
  add(connector, r) {
    let p = this.pending.get(connector.id);
    if (!p) this.pending.set(connector.id, p = { kind: connector.kind, readings: [] });
    p.readings.push(r);
    if (p.readings.length >= this.maxPerFile) this.#write(connector.id, p);
  }

  get buffered() { let n = 0; for (const p of this.pending.values()) n += p.readings.length; return n; }

  // Writes every connector's waiting readings to the outbox. Called every few seconds and at shutdown.
  writeAll() {
    const names = [];
    for (const [id, p] of this.pending) if (p.readings.length) names.push(this.#write(id, p));
    return names;
  }

  #write(id, p) {
    const readings = p.readings;
    p.readings = [];
    const ts = readings.map(r => r.t);
    const name = `readings-${slug(id)}-${stamp(this.now())}-${String(++this.seq).padStart(6, '0')}.json`;
    this.outbox.put(name, { v: 1, site: this.site, connector: { id, kind: p.kind }, from: new Date(Math.min(...ts)).toISOString(),
      to: new Date(Math.max(...ts)).toISOString(), count: readings.length, readings });
    this.written += readings.length;
    this.#cap();
    return name;
  }

  #cap() {
    const files = this.outbox.pending(['readings']);
    for (const name of files.slice(0, Math.max(0, files.length - this.maxFiles))) {
      let n = 0;
      try { n = this.outbox.read(name).count ?? 0; } catch { /* already sent or unreadable */ }
      if (this.outbox.drop(name)) { this.dropped += n; this.droppedFiles++; }
    }
  }

  stats() {
    return { buffered: this.buffered, waitingFiles: this.outbox.pending(['readings']).length, written: this.written, dropped: this.dropped, droppedFiles: this.droppedFiles, maxFiles: this.maxFiles };
  }
}

// Sends the outbox with the monitor's back-off: after a failure, waits 1, 2, 4 ... up to 30 minutes before trying again.
export class Uploader {
  constructor(outbox, post, { kinds, log = () => {} } = {}) {
    Object.assign(this, { outbox, post, kinds, log, retryAt: 0, retryMs: 60_000, flushing: false, failures: 0, lastError: null });
  }
  async flush(now = Date.now()) {
    if (!this.post || now < this.retryAt || this.flushing) return 0;
    this.flushing = true;
    try {
      const n = await this.outbox.flush(this.post, { kinds: this.kinds, refused: name => this.log(setAside(name)) });
      this.retryMs = 60_000; this.retryAt = 0;
      this.outbox.prune();
      return n;
    } catch (e) {
      this.failures++; this.lastError = String(e.message).slice(0, 200);
      this.retryAt = now + this.retryMs;
      this.log(`upload failed, ${this.outbox.pending(this.kinds).length} files waiting, next try in ${this.retryMs / 60_000} min: ${e.message}`);
      this.retryMs = Math.min(this.retryMs * 2, 30 * 60_000);
      return 0;
    } finally { this.flushing = false; }
  }
}
