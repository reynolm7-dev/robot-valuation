/* Redesign preview (phase 3): ?look=venetian turns on the Venetian stone look for this browser, ?look=off turns it
   off. Until the redesign is rolled out the charcoal and brass look stays the default. */
(function () {
  var FONTS = 'https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@500..700&family=Source+Sans+3:wght@400..700&display=swap';
  var look = '';
  try {
    var q = new URLSearchParams(location.search).get('look');
    if (q === 'venetian') localStorage.setItem('halberd-look', 'venetian');
    else if (q === 'off') localStorage.removeItem('halberd-look');
    look = localStorage.getItem('halberd-look') || '';
  } catch (e) {}
  window.halberdFonts = function () {
    if (document.getElementById('vFonts')) return;
    var l = document.createElement('link');
    l.id = 'vFonts'; l.rel = 'stylesheet'; l.href = FONTS;
    document.head.appendChild(l);
  };
  if (look === 'venetian') { document.documentElement.dataset.look = 'venetian'; window.halberdFonts(); }
})();
