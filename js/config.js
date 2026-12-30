// ============================================================
// DINO AR — සැකසුම් (config)
// ------------------------------------------------------------
// location: ඩයිනොසර්වන් සිටවන මූල ස්ථානය. null නම්, දුරකථනයේ
// GPS එකෙන් ලැබෙන පළමු ස්ථානය lock කරලා ඒක පදනම් කරගන්නවා
// (ඊට පස්සේ GPS හැලුණාට anchor එක හෙලෙන්නේ නැහැ).
//
// models[] එකට එකතු කිරීමෙන් ඕනෑම ඩයිනොසර් කෙනෙක් තව එකතු
// කරන්න පුළුවන්. species: rex | trike | raptor | stego
// bearingDeg: මූල ස්ථානයේ සිට compass දිශාව (0 = උතුර, 90 = නැගෙනහිර)
// distanceM : මූල ස්ථානයේ සිට දුර (මීටර්)
// yawDeg    : (optional) හිස දිශා ගන්න compass දිශාව — නොදුන්නොත්
//             මූලයේ සිට පැත්තෙන් (profile) පේන සේ තෝරනවා.
//             මේක එකවරක් lock වෙනවා; ඔබ වටේ ඇවිද්දට මොඩලය
//             ඔබ දිහා හැරෙන්නේ නැහැ — ඇත්තටම වටේ බලන්න පුළුවන්.
//
// ★ GLB මොඩලය (real model):
//   glb: 'Models/triceratops_-_dinosaur_-_low_poly.glb' — GLB file එක repo එකේ Models/
//   folder එකට ඒ නමින්ම upload කරන්න. File එක නැත්නම් / load
//   fail නම්, species අනුව procedural මොඩලය තාවකාලිකව පෙන්වනවා.
//   targetLengthM / maxHeightM: ඇත්ත ප්‍රමාණයට auto-scale කරනවා
//   (Triceratops: දිග ≈ 9 m, උස ≈ 3 m — chart එකේ විදිහට).
//   glbYawDeg: GLB එකේ හිස වැරදි පැත්තට නම් 90 / -90 / 180 දාන්න.
// ============================================================
window.DINO_CONFIG = {
  // Yakkaduwa Temple junction, Temple Rd, Ja-Ela
  location: { lat: 7.08839, lon: 79.92019 },

  radiusM: 80,          // මේ දුරින් එහාට ඩයිනොසර් පෙන්වන්නේ නැහැ
  yawOffsetDeg: 0,      // compass දිශාව වැරදි නම් මෙතනින් හදන්න
  mirror: false,        // සමහර Android වල compass අනිත් පැත්තට නම් true
  invertPitch: false,
  smooth: 0.22,         // GPS smoothing අධිෂ්ඨානය (accuracy අනුව හැඩගස්සනවා)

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
      glb: 'Models/triceratops_-_dinosaur_-_low_poly.glb',
      targetLengthM: 9.0,
      maxHeightM: 3.4,   // bind pose හිස පහත් නිසා animation එකේ peak ~3.8m,
      glbYawDeg: 90    // හිස +Z පැත්තට තියෙන නිසා +X වෙන්න +90° හරවනවා
    }
  ]
};
