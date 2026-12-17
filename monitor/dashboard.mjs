// Reads identity and status from the Universal Robots Dashboard Server (port 29999). Read-only by construction: only
// the commands in READ_COMMANDS can be sent, and anything else (power on, play, load, stop, brake release, ...) is
// refused before a connection is opened. The simulator demo (tools/ursim-demo.mjs) has its own client and is not
// part of the monitor folder.
import net from 'node:net';

export const READ_COMMANDS = Object.freeze(['PolyscopeVersion', 'get serial number', 'get robot model', 'get loaded program',
  'robotmode', 'safetystatus', 'safetymode', 'programState', 'running', 'is in remote control', 'get operational mode', 'version']);

export function dashboard(host, cmd, { port = 29999, timeoutMs = 5000 } = {}) {
  return new Promise((resolve, reject) => {
    if (!READ_COMMANDS.includes(cmd)) return reject(new Error(`dashboard: "${cmd}" is not a read command, so Halberd will not send it`));
    const s = net.createConnection({ host, port });
    let buf = '', greeted = false;
    const t = setTimeout(() => { s.destroy(); reject(new Error(`dashboard: no reply to "${cmd}"`)); }, timeoutMs);
    s.on('data', d => {
      buf += d.toString('latin1');
      if (!buf.includes('\n')) return;
      if (!greeted) { greeted = true; buf = ''; s.write(cmd + '\n'); return; }
      clearTimeout(t); s.end(); resolve(buf.trim());
    });
    s.on('error', e => { clearTimeout(t); reject(e); });
  });
}

// Robot identity for the report. Missing commands (older software) come back as null.
export async function identify(host) {
  const ask = async c => { try { return await dashboard(host, c); } catch { return null; } };
  return {
    software: await ask('PolyscopeVersion'),
    serial: await ask('get serial number'),
    model: await ask('get robot model'),
    loadedProgram: await ask('get loaded program'),
  };
}

// "Loaded program: /programs/cell3.urp" -> "cell3.urp"; "No program loaded" -> null; no reply -> undefined.
export function programName(reply) {
  if (reply == null) return undefined;
  const m = /^Loaded program:\s*(.+)$/i.exec(String(reply).trim());
  if (!m) return /no program loaded/i.test(reply) ? null : undefined;
  return m[1].trim().split(/[\\/]/).pop().slice(0, 120) || null;
}
