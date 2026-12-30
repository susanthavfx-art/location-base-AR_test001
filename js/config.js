// ============================================================
// DINO AR — සැකසුම් (config)  ★ Event එකකට හදන එකම තැන මේකයි
// ------------------------------------------------------------
// අලුත් event එකක් හදන හැටි: පහළ `models` list එකට stops එකතු
// කරන්න, GLB files `Models/` folder එකට, ඡායාරූප/හඬ `Media/`
// folder එකට දාලා ඒ paths මෙතන දාන්න. විස්තර: README.md
// හි "🎉 Event එකකට සකසන ආකාරය" කොටස බලන්න.
//
// location: ඩයිනොසර්වන් සිටවන මූල ස්ථානය. null නම්, දුරකථනයේ
// GPS එකෙන් ලැබෙන පළමු ස්ථානය lock කරලා ඒක පදනම් කරගන්නවා
// (ඊට පස්සේ GPS හැලුණාට anchor එක හෙලෙන්නේ නැහැ).
//
// ★ tour block: සංචාරය / event එකේ නම, ප්‍රගති පරීක්ෂණ දුර (m),
//   සිතියම් රූපයයි මායිම් (bounds)යි. Stops අනුපිළිවෙලින් 1,2,3…
//   පෙන්වනවා; stop එකකට ළඟට ගියාම (checkRadiusM ඇතුළේ) ඒක
//   "සම්පූර්ණයි" වෙලා ඊළඟ stop එක පෙන්වනවා.
//
// models[] එකේ එක් ඇතුළත් කිරීම = එක stop එකක්.
//   species: rex | trike | raptor | stego  (GLB නැත්නම් fallback)
//   bearingDeg: මූල ස්ථානයේ සිට compass දිශාව (0 = උතුර, 90 = නැගෙනහිර)
//   distanceM : මූල ස්ථානයේ සිට දුර (මීටර්)
//   yawDeg    : (optional) හිස දිශා ගන්න compass දිශාව — නොදුන්නොත්
//               මූලයේ සිට පැත්තෙන් (profile) පේන සේ තෝරනවා.
//               මේක එකවරක් lock වෙනවා; ඔබ වටේ ඇවිද්දට මොඩලය
//               ඔබ දිහා හැරෙන්නේ නැහැ.
//   glb: 'Models/xxx.glb' — GLB file එක repo එකේ Models/ folder
//        එකට ඒ නමින්ම upload කරන්න. Load fail නම් species අනුව
//        procedural මොඩලය තාවකාලිකව පෙන්වනවා.
//   targetLengthM / maxHeightM: ඇත්ත ප්‍රමාණයට auto-scale කරනවා.
//   glbYawDeg: GLB එකේ හිස වැරදි පැත්තට නම් 90 / -90 / 180 දාන්න.
//   title  (optional): කාඩ්/ලිස්ට් එකේ පෙන්වන නම (නැත්නම් name).
//   desc   (optional): විස්තර පෙළ (සිංහල).
//   image  (optional): 'Media/sata.jpg' වැනි ඡායාරූපයක්.
//   audio  (optional): 'Media/sata-call.mp3' — සතාගේ හඬ.
//   voice  (optional): 'Media/sata-voice.mp3' — විස්තර හඬ (voice).
//   link / linkLabel (optional): පිටත වෙබ් link එකක්.
//   checkRadiusM (optional): මේ stop එක "සම්පූර්ණ" වෙන දුර (m).
// ============================================================
window.DINO_CONFIG = {
  // Yakkaduwa Temple junction, Temple Rd, Ja-Ela
  location: { lat: 7.08839, lon: 79.92019 },

  radiusM: 80,          // මේ දුරින් එහාට ඩයිනොසර් පෙන්වන්නේ නැහැ
  yawOffsetDeg: 0,      // compass දිශාව වැරදි නම් මෙතනින් හදන්න
  mirror: false,        // සමහර Android වල compass අනිත් පැත්තට නම් true
  invertPitch: false,
  smooth: 0.22,         // GPS smoothing අධිෂ්ඨානය (accuracy අනුව හැඩගස්සනවා)

  // ---------- 🎉 Event / සංචාරය සැකසුම් ----------
  tour: {
    id: 'yakkaduwa-demo',          // ප්‍රගතිය මතක තබාගන්න key එක (එක් event එකට එකක්)
    title: 'ඔබේ වීදියේ ඩයිනොසර්',      // ආරම්භක තිරයේ + HUD එකේ නම
    // emoji: '🦖',                 // (optional) ආරම්භක තිරයේ emoji එක
    // subtitle: 'විස්තර පෙළ මෙතනට…', // (optional) ආරම්භක තිරයේ විස්තරය
    checkRadiusM: 10,              // stop එකකට මීටර් කීයකට ළඟට ආවොත් "සම්පූර්ණ" ද
    mapImage: '',                  // සිතියම් රූපය: 'Media/map.jpg' — හිස් නම් auto සිතියම
    mapBounds: null,               // { minLat, maxLat, minLng, maxLng } — null = stops වලින් auto
    mapOpen: true                  // යෙදුම විවෘත වෙනකොට සිතියම පෙන්වනවද
  },

  models: [
    // Temple junction එකෙන් බටහිරට (278°) මීටර් 14ක්, ඇත්ත ප්‍රමාණයෙන්
    // (දිග 9 m / උස ~3 m). Animations: Idle / Eat / Roar … බොත්තම් වලින්.
    {
      species: 'trike',
      name: 'Triceratops',
      color: 0xe0a458,
      bearingDeg: 278,
      distanceM: 14,
      yawDeg: 8,
      glb: 'Models/triceratop.glb',
      targetLengthM: 9.0,
      maxHeightM: 3.4,
      glbYawDeg: 90    // හිස +Z පැත්තට තියෙන නිසා +X වෙන්න +90° හරවනවා
      // අතිරේක උදාහරණ (අවශ්‍ය නම් uncomment කරන්න):
      // title: 'Triceratops',
      // desc: 'මූණේ අං තුනක් ඇති, ශාකභක්ෂක ඩයිනොසර් කෙනෙක්.',
      // image: 'Media/triceratop.jpg',
      // audio: 'Media/triceratop-call.mp3',
      // voice: 'Media/triceratop-voice.mp3',
      // link: 'https://en.wikipedia.org/wiki/Triceratops',
      // linkLabel: 'Wikipedia බලන්න',
      // checkRadiusM: 10
    }
    // දෙවැනි stop එකක් ඕනේ නම්: ඉහත block එක copy කරලා bearingDeg /
    // distanceM / glb වෙනස් කරලා list එකට තව එකක් දාන්න. අනුපිළිවෙලින්
    // 1, 2, 3… කියලා සිතියමේයි මාර්ගයෙයි පේනවා.
  ]
};
