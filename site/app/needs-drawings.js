// The drawing revisions that wait for approval, for the inbox (areas.js).
import { state } from './app.js';
import { heldDrawings } from './drawings.js';
import { attention } from './engine/drawing.js';

export const KINDS = [];
export const load = heldDrawings;
export const needs = () => attention(state.data.drawings);
