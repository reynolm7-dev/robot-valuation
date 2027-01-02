// Saving what has rules in running the work: an instruction's revisions and a shift's handover. On a real site supabase/running.sql decides. In a demo the
// same rules (engine/methods.js, engine/handover.js) are kept in this browser. Loaded by records.js when needed.
import { methodRefusal, keepMethod } from './engine/methods.js';
import { handoverRefusal, keepHandover } from './engine/handover.js';
import { recordsOf } from './records.js';

export const refusalOf = (data, kind, was, now) => kind === 'method' ? methodRefusal(was, now, recordsOf(data, 'method')) : handoverRefusal(was, now);
export const asKept = (kind, was, now, me) => kind === 'method' ? keepMethod(was, now, me) : keepHandover(was, now, me);
