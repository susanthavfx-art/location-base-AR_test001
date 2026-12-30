// ============================================================
// Supabase සම්බන්ධතාවය (Tour Studio publish වලට + player එකෙන්
// ?t=TOUR_ID tour එකක් load කරන්න)
// ------------------------------------------------------------
// මේ key එක publishable (anon) key එකක් — browser එකේ public
// වෙන්න හදලා තියෙන එක. ආරක්ෂාව තියෙන්නේ database RLS policies
// වලින් (tours table එක + tour-assets bucket එක public read,
// Studio එකෙන් publish කරන්න public write — demo මට්ටම).
// 🔒 service_role / secret key එකක් මෙතනට කවදාවත් දාන්න එපා.
// ============================================================
window.SUPABASE_CONFIG = {
  url: 'https://zptfctcsjauobncvenne.supabase.co',
  anonKey: 'sb_publishable_5tjCfFHYLizsoUrgKCqLAw_FZeYRfnC'
};
