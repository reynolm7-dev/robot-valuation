// What Quality needs a person for, worked out once for its page and the inbox (areas.js).
import { state } from './app.js';
import { recordsOf } from './records.js';
import { attention } from './engine/quality.js';

export const KINDS = ['inspection', 'hold', 'certificate', 'inspection-plan', 'measure', 'item'];
export const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: state.site.timezone });
export const needs = () => { const of = kind => recordsOf(state.data, kind);
  return attention({ plans: of('inspection-plan'), measures: of('measure'), certificates: of('certificate'), holds: of('hold'), jobs: state.data.settings.jobs || [], items: of('item'), today: today() }); };
