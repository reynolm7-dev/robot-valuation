// Dashboards: not built yet. modules.js opens it.
import { page, pageHead } from './app.js';
export function modulePage() { page(pageHead({ title: 'Dashboards' }), 'dashboards'); }
