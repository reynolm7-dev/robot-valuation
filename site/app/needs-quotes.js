// The quotes that wait for approval, for the inbox (areas.js). On a real site only those who may open quotes get them: the
// database refuses the rest, and their inbox has no quotes in it.
import { state } from './app.js';
import { heldQuotes } from './quotes.js';
import { attention } from './engine/quote.js';

export const KINDS = [];
export const load = heldQuotes;
export const needs = () => attention(state.data.quotes);
