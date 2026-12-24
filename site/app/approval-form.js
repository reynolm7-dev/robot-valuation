// The one form that asks a person to approve something. Every page that needs a yes calls askApproval and nothing else.
//   request: { kind, title, why, affects, eur, basis, effect, evidence: [{ text, href }], subject }
//   returns { answer: 'yes' | 'no' | 'changes', why } once it is saved, or null when nobody answered.
// This is the simple version the other pages are built against; the Approvals area replaces the inside.
import { ask } from './app.js';
export const askApproval = async r => await ask(`${r.title}. ${r.why || ''}`, 'Approve', { danger: false }) ? { answer: 'yes', why: '' } : null;
