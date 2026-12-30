// ============================================================
// Remote tour loader — QR එකෙන් ආවම (?t=TOUR_ID) Supabase එකෙන්
// tour config එක අරගෙන app එකට දෙනවා. ?t= නැත්නම් / fetch fail
// නම්, js/config.js එකේ තියෙන local config එකම පාවිච්චි කරනවා.
// app.js එක boot වෙන්නේ මේ promise එක resolve වුණාට පස්සේ.
// ============================================================
(function () {
  try {
    if (!window.SUPABASE_CONFIG || !window.SUPABASE_CONFIG.url) return;
    var m = /[?&]t=([^&]+)/.exec(window.location.search || '');
    if (!m) return;
    var tourId = decodeURIComponent(m[1]);
    var sc = window.SUPABASE_CONFIG;
    var url = sc.url + '/rest/v1/tours?id=eq.' + encodeURIComponent(tourId) + '&select=config';
    window.__TOUR_CONFIG_PROMISE__ = window.fetch(url, {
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
  } catch (e) {
    if (window.console) console.warn('remote tour load failed:', e);
  }
})();
