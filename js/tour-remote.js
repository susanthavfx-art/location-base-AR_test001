// ============================================================
// Remote tour loader — QR එකෙන් ආවම (?t=TOUR_ID) Supabase එකෙන්
// tour config එක අරගෙන app එකට දෙනවා. ?t= නැත්නම් / fetch fail
// නම් / network එක හෙමින් නම්, js/config.js එකේ තියෙන local
// config එකම පාවිච්චි කරනවා (timeout එකෙන් පස්සේ).
// app.js එක boot වෙන්නේ මේ promise එක resolve වුණාට පස්සේ —
// ඒ නිසා මේකට timeout එකක් අනිවාර්යයි (නැත්නම් හෙමින් network
// එකකදී app එකම හිර වෙනවා).
// QR එකෙන් (?t=) ආව visitors ලට start screen එකේ Studio link
// එක පෙන්වන්නේ නැහැ — tours හදන්නේ organizer විතරයි.
// ============================================================
(function () {
  try {
    var m = /[?&]t=([^&]+)/.exec(window.location.search || '');
    if (m) {
      try {
        if (document.querySelector) {
          var sl = document.querySelector('.start-studio');
          if (sl) sl.style.display = 'none';
        }
      } catch (e2) {}
    }
    if (!window.SUPABASE_CONFIG || !window.SUPABASE_CONFIG.url) return;
    if (!m) return;
    var tourId = decodeURIComponent(m[1]);
    var sc = window.SUPABASE_CONFIG;
    var url = sc.url + '/rest/v1/tours?id=eq.' + encodeURIComponent(tourId) + '&select=config';

    // ආරම්භක බොත්තමේ loading පණිවිඩය (boot වෙනකම්)
    var startBtn = document.getElementById('btnStart');
    var origLabel = startBtn ? startBtn.textContent : '';
    if (startBtn) startBtn.textContent = '⏳ Tour එක load වෙනවා…';

    var fetchPromise = window.fetch(url, {
      headers: {
        apikey: sc.anonKey,
        Authorization: 'Bearer ' + sc.anonKey
      }
    }).then(function (r) {
      if (!r.ok) return null;
      return r.json();
    }).then(function (rows) {
      if (rows && rows[0] && rows[0].config) return rows[0].config;
      return null;
    }).catch(function () { return null; });

    var TIMEOUT_MS = window.__TOUR_TIMEOUT_MS__ || 6000;
    var timeoutPromise = new Promise(function (resolve) {
      setTimeout(function () { resolve(null); }, TIMEOUT_MS);
    });

    window.__TOUR_CONFIG_PROMISE__ = Promise.race([fetchPromise, timeoutPromise])
      .then(function (cfg) {
        if (startBtn) startBtn.textContent = origLabel;
        return cfg;
      });
  } catch (e) {
    if (window.console) console.warn('remote tour load failed:', e);
  }
})();
