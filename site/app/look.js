/* The app's look. The Venetian components with Uccello's tempera palette are the default (design direction, doc 25).
   ?look=stone keeps the Venetian stone palette on this device; ?look=classic brings back the charcoal and brass look;
   ?look=venetian or ?look=off returns to the default. */
(function () {
  var look = 'venetian', palette = 'tempera', nav = '';
  try {
    var q = new URLSearchParams(location.search).get('look');
    if (q === 'classic' || q === 'stone') localStorage.setItem('halberd-look', q);
    else if (q === 'venetian' || q === 'off') localStorage.removeItem('halberd-look');
    var kept = localStorage.getItem('halberd-look');
    if (kept === 'classic') look = 'classic';
    if (kept === 'stone') palette = 'stone';
    nav = localStorage.getItem('halberd-nav') || '';
  } catch (e) {}
  var root = document.documentElement;
  if (look === 'venetian') {
    root.dataset.look = 'venetian'; root.dataset.palette = palette;
  }
  if (nav !== 'narrow') root.classList.add('navwide');
})();
