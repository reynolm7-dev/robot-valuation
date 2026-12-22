/* Loaded in <head>, before anything paints: the menu opens wide unless this device chose the narrow one. */
try { if (localStorage.getItem('halberd-nav') !== 'narrow') document.documentElement.classList.add('navwide'); }
catch (e) { document.documentElement.classList.add('navwide'); }
