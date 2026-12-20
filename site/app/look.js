/* The app's look. The Venetian components with Uccello's tempera palette are the default (design direction, doc 25).
   ?look=stone keeps the Venetian stone palette on this device; ?look=classic brings back the charcoal and brass look;
   ?look=venetian or ?look=off returns to the default. */
(function () {
  var FONTS = 'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500..700;1,500&family=Source+Sans+3:wght@400..700&display=swap';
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
  window.halberdFonts = function () {
    if (document.getElementById('vFonts')) return;
    var l = document.createElement('link');
    l.id = 'vFonts'; l.rel = 'stylesheet'; l.href = FONTS;
    document.head.appendChild(l);
  };
  var root = document.documentElement;
  if (look === 'venetian') {
    root.dataset.look = 'venetian'; root.dataset.palette = palette; window.halberdFonts();
    var ic = document.querySelector('link[rel="icon"]'); if (ic) ic.href = '../brand/halberd-mark.svg';
  }
  if (nav !== 'narrow') root.classList.add('navwide');
})();
