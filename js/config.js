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
// ============================================================
window.DINO_CONFIG = {
  // Colombo කොටුව අවට සාමාන්‍ය ලක්ෂ්‍යයක් — තමන්ගේ තැනට මාරු කරන්න
  // (හෝ calibration panel එකේ "Use my current location" ඔබන්න).
  location: { lat: 6.9344, lon: 79.8428 },

  radiusM: 80,          // මේ දුරින් එහාට ඩයිනොසර් පෙන්වන්නේ නැහැ
  yawOffsetDeg: 0,      // compass දිශාව වැරදි නම් මෙතනින් හදන්න
  mirror: false,        // සමහර Android වල compass අනිත් පැත්තට නම් true
  invertPitch: false,
  smooth: 0.18,         // GPS smoothing ශක්තිය (වැඩි තරමට ස්ථාවරයි)

  models: [
    { species: 'rex',    name: 'T-Rex',      color: 0x7fb069, bearingDeg: 25,  distanceM: 14 },
    { species: 'trike',  name: 'Triceratops', color: 0xe0a458, bearingDeg: 95,  distanceM: 22 },
    { species: 'raptor', name: 'Raptor',     color: 0x5aa9e6, bearingDeg: 200, distanceM: 30 },
    { species: 'stego',  name: 'Stegosaurus', color: 0xc1666b, bearingDeg: 310, distanceM: 42 }
  ]
};
