// What Flow works from, for its page and the inbox (areas.js): the stations' counts and what waits between them.
import { state, dataEnd, nameOf, ppc } from './app.js';
import { recordsOf } from './records.js';
import { robotSeries, machineSeries, waiting, lineRoute, attention } from './engine/flow.js';

export const KINDS = ['part', 'instruction', 'item'];
export const parts = () => recordsOf(state.data, 'part');
export const series = () => [...state.robots.map(r => robotSeries(r.serial, nameOf(r), r.hours, ppc())),
  ...state.machines.map(({ m }) => machineSeries(m.id, m.machine.name, m.hours))];
export function waitingList(now, stations) {
  const route = parts().length ? parts() : lineRoute(state.data.settings);
  return waiting({ parts: route, stations, now, cfg: state.site, flow: state.data.settings.flow || null });
}
export function needs() {
  if (!state.robots.length) return [];
  const stations = series();
  return attention({ waiting: waitingList(dataEnd(), stations), parts: parts(), stations });
}
