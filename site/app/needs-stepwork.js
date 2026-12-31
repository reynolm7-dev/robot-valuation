// The steps of the released plan that people have reported as stopped, for the inbox (areas.js).
import { state } from './app.js';
import { loadPlan } from './plans.js';
import { attention } from './engine/stepwork.js';

export const KINDS = [];
export const load = loadPlan;
export const needs = () => attention({ jobs: state.data.settings.jobs || [], plans: state.data.plan?.plans || [], work: state.data.plan ? state.data.plan.work : null });
