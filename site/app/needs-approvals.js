// What Approvals sent back for changes and still needs someone, for the inbox (areas.js), and which suggestions still stand.
import { state } from './app.js';
import { recordsOf } from './records.js';
import { siteFindings } from './findings.js';
import { attention } from './engine/approvals.js';

export const KINDS = ['approval', 'purchase'];
// The keys of the suggestions Halberd makes now. B: the inbox. A request about one it no longer makes has nothing left to decide.
export const offered = B => new Set([...B.action, ...B.review, ...B.approval, ...B.hand].flatMap(i => i.source === 'george' ? [i.id] : i.suggestion ? [i.suggestion.key] : []));
// base: the inbox without the areas, as the areas' items are what is being worked out.
export const needs = base => attention({ records: recordsOf(state.data, 'approval'), work: state.data.settings.work || [], findings: siteFindings().list, purchases: recordsOf(state.data, 'purchase'), suggested: offered(base()) });
