/* The app's look. Venetian stone is the default since the redesign's phase 4 (December 2026). ?look=classic brings
   back the charcoal and brass look on this device for a while; ?look=venetian or ?look=off returns to the default. */
(function () {
  var FONTS = 'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500..700;1,500&family=Source+Sans+3:wght@400..700&display=swap';
  var look = 'venetian', nav = '';
  try {
    var q = new URLSearchParams(location.search).get('look');
    if (q === 'classic') localStorage.setItem('halberd-look', 'classic');
    else if (q === 'venetian' || q === 'off') localStorage.removeItem('halberd-look');
    if (localStorage.getItem('halberd-look') === 'classic') look = 'classic';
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
    root.dataset.look = 'venetian'; window.halberdFonts();
    var ic = document.querySelector('link[rel="icon"]'); if (ic) ic.href = '../brand/halberd-mark.svg';
  }
  if (nav !== 'narrow') root.classList.add('navwide');
})();
