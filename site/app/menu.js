/* Loaded in <head>, before anything paints: the menu opens wide unless this device chose the narrow one. */
try { if (localStorage.getItem('halberd-nav') !== 'narrow') document.documentElement.classList.add('navwide'); }
catch (e) { document.documentElement.classList.add('navwide'); }
/* A demo's notice has its place from the first paint, so the page doesn't move down when the app starts. */
if (/[?&]demo\b/.test(location.search)) document.documentElement.classList.add('demo');
