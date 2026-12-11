// boot-theme.js - Synchronous pre-paint theme & accent bootstrap (CSP-safe external script).
// Applies saved Dark/Light mode and Metro accent variables to <html> BEFORE first paint
// to prevent white/accent flash (FOUC) on load.
(function () {
  var ACCENTS = {
    cobalt:  { hex: '#1BA1E2', alt: '#147DB0', soft: 'rgba(27, 161, 226, 0.16)',  tint: 'rgba(27, 161, 226, 0.62)' },
    emerald: { hex: '#008A00', alt: '#006800', soft: 'rgba(0, 138, 0, 0.16)',     tint: 'rgba(0, 138, 0, 0.62)' },
    crimson: { hex: '#A20025', alt: '#7D001C', soft: 'rgba(162, 0, 37, 0.16)',    tint: 'rgba(162, 0, 37, 0.62)' },
    amber:   { hex: '#F0A30A', alt: '#BD7E06', soft: 'rgba(240, 163, 10, 0.18)',  tint: 'rgba(210, 138, 0, 0.64)' },
    teal:    { hex: '#00ABA9', alt: '#008280', soft: 'rgba(0, 171, 169, 0.16)',   tint: 'rgba(0, 171, 169, 0.62)' },
    indigo:  { hex: '#6A00FF', alt: '#5100C4', soft: 'rgba(106, 0, 255, 0.16)',   tint: 'rgba(106, 0, 255, 0.60)' },
    sienna:  { hex: '#A0522D', alt: '#7C3E21', soft: 'rgba(160, 82, 45, 0.16)',   tint: 'rgba(160, 82, 45, 0.64)' },
    steel:   { hex: '#647687', alt: '#4C5B69', soft: 'rgba(100, 118, 135, 0.18)', tint: 'rgba(100, 118, 135, 0.64)' }
  };
  var root = document.documentElement;
  root.dataset.booting = '1';
  try {
    var raw = localStorage.getItem('kjvtruth_web_settings_v1');
    if (raw) {
      var s = JSON.parse(raw);
      if (s && s.darkMode) {
        root.classList.add('dark');
        var tc = document.querySelector('meta[name="theme-color"]');
        if (tc) tc.setAttribute('content', '#000000');
      }
      var acc = (s && ACCENTS[s.metroAccent]) || ACCENTS.cobalt;
      root.style.setProperty('--metro-accent', acc.hex);
      root.style.setProperty('--metro-accent-alt', acc.alt);
      root.style.setProperty('--metro-accent-soft', acc.soft);
      root.style.setProperty('--metro-accent-tint', acc.tint);
      if (s && s.fontSize) {
        var fs = Number(s.fontSize);
        if (isFinite(fs)) {
          fs = Math.max(11, Math.min(28, Math.round(fs)));
          root.style.setProperty('--reader-font', fs + 'px');
        }
      }
    }
  } catch (e) {
    // Ignore private-mode storage errors; default Light Cobalt tokens apply
  }
  // Failsafe: never allow the boot overlay to block the page if script loading stalls
  setTimeout(function () {
    if (root.dataset.booting === '1') {
      root.dataset.booting = '0';
      var el = document.getElementById('bootSplash');
      if (el) el.classList.add('done');
    }
  }, 3000);
})();
