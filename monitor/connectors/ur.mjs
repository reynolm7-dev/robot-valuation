// The Universal Robots connector: a thin adapter around the existing all-day monitor (../agent.mjs), so the gateway
// can run a UR arm next to OPC UA and MQTT machines. The Agent does all the reading (RTDE port 30004 and Dashboard
// Server port 29999, read-only) and writes its hourly summaries and stop windows to the outbox exactly as before:
// nothing here changes what it reads or what it sends. The adapter only watches what passes through, for health and a
// common operating state.
import { Agent } from '../agent.mjs';
import { Connector, stateTable } from './connector.mjs';

// RTDE codes (Universal Robots' RTDE guide). safety_mode: 1 normal, 2 reduced, 3 protective stop, 4 recovery,
// 5 safeguard stop, 6 system emergency stop, 7 robot emergency stop, 8 violation, 9 fault, 11 safety stop.
// runtime_state: 0 stopping, 1 stopped, 2 playing, 3 pausing, 4 paused, 5 resuming.
// robot_mode: -1 no controller, 0 disconnected, 1 confirm safety, 2 booting, 3 power off, 4 power on, 5 idle,
// 6 backdrive, 7 running (brakes released).
export const UR_STATE_TABLES = {
  safety: stateTable({ map: { 1: 'unknown', 2: 'unknown', 3: 'fault', 4: 'fault', 5: 'fault', 6: 'fault', 7: 'fault', 8: 'fault', 9: 'fault', 10: 'fault', 11: 'fault' }, default: 'unknown' }, 'UR safety_mode'),
  runtime: stateTable({ map: { 2: 'running', 5: 'running', 3: 'idle', 4: 'idle' }, default: 'unknown' }, 'UR runtime_state'),
  robot: stateTable({ map: { '-1': 'offline', 0: 'offline', 1: 'stopped', 2: 'stopped', 3: 'stopped', 4: 'stopped', 5: 'idle', 6: 'idle', 7: 'idle' }, default: 'unknown' }, 'UR robot_mode'),
};

// A safety stop wins, then a running program, then what the arm's power and brakes say.
export function urState(s) {
  const raw = { robot_mode: s.robot_mode ?? null, safety_mode: s.safety_mode ?? null, runtime_state: s.runtime_state ?? null };
  const T = UR_STATE_TABLES, look = (t, v) => (v == null ? 'unknown' : t.map[String(v)] ?? t.default);
  for (const st of [look(T.safety, raw.safety_mode), look(T.runtime, raw.runtime_state), look(T.robot, raw.robot_mode)]) {
    if (st !== 'unknown') return { state: st, raw };
  }
  return { state: 'unknown', raw };
}

export class UrConnector extends Connector {
  // cfg: the agent's config (host, site, dir, ...) plus optional id, assetId, staleAfterS. opts go to the Agent; pass
  // `agent` to wrap one that already exists (tests).
  constructor(cfg, { log = console.log, post, agent } = {}) {
    super({ kind: 'ur', id: cfg.id ?? 'ur', staleAfterS: cfg.staleAfterS ?? 30, selfBuffered: true });
    this.cfg = cfg;
    if (!cfg.host) this.tracker.needsSetup('no robot address: set "host"');
    // Counts the Agent's problems from its own log lines, without changing them.
    const counted = m => {
      const s = String(m);
      if (s.startsWith('cannot read the robot')) { this.tracker.error('connect', s); this.tracker.disconnected(); }
      else if (s.startsWith('robot connection closed')) this.tracker.disconnected();
      else if (s.startsWith('upload failed')) this.tracker.error('upload', s);
      else if (s.startsWith('connected to')) this.tracker.live();
    };
    this.agent = agent ?? new Agent(cfg, { log, ...(post !== undefined ? { post } : {}) });
    const own = this.agent.log;
    this.agent.log = m => { counted(m); own(m); };
    // Every sample still goes to the Agent first, unchanged; then the adapter notes the time and any state change.
    const ingest = this.agent.ingest.bind(this.agent);
    this.agent.ingest = s => {
      ingest(s);
      const t = s.timestamp * 1000;
      this.tracker.data(Date.now());
      if (this.tracker.state === 'disconnected') this.tracker.live();
      const { state, raw } = urState(s);
      const key = JSON.stringify(raw);
      if (key !== this.lastStateKey) {
        this.lastStateKey = key;
        this.emitAt(t, state, raw);
      }
    };
  }

  get assetId() { return this.cfg.assetId ?? this.agent.robot?.serial ?? this.id; }

  emitAt(t, state, raw) {
    return this.emit({ assetId: this.assetId, t, signal: 'state', value: state, raw });
  }

  async connect() {
    if (this.tracker.state === 'needs-setup') return;
    this.running = this.agent.run().catch(e => { this.tracker.error('run', e); });
  }

  async close() {
    await this.agent.stop();
    await this.running;
    this.tracker.disconnected();
  }
}
