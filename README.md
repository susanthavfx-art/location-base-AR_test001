# 🦖 ඔබේ වීදියේ ඩයිනොසර් — Location-based AR

▶️ **Player (user UI):** <https://susanthavfx-art.github.io/location-base-AR_test001/>  
🎬 **Tour Studio (creator app):** <https://susanthavfx-art.github.io/location-base-AR_test001/studio.html>

දුරකථනයේ කැමරාව හරහා ඔබේ අවට ඩයිනොසර්වන් පෙන්වන WebXR/AR + Three.js demo එකක්.
වෙනස: ඩයිනොසර්වන් **එක තැනකටම අලවූ (anchored)** නිසා GPS හැලුණාට ඒවා මෙහෙට
මෙහෙට ඇවිදින්නේ නැහැ.

දැනට එක **Triceratops** කෙනෙක් **Yakkaduwa Temple junction, Ja-Ela** (Temple Rd) හි
config location එකෙන් බටහිරට 278°, මීටර් 14ක් දුරින්, **ඇත්ත ප්‍රමාණයෙන්**
(දිග ≈ 9 m, උස ≈ 3 m) සිටුවලා තියෙනවා. 👤 බොත්තමෙන් 6ft (1.83 m)
මනුස්සයෙක් ඩයිනොසර් ළඟ පෙන්වලා උස සසඳන්න පුළුවන්.

ඇත්ත (real) මොඩලය GLB file එකකින් එනවා: **`Models/triceratop.glb`**
(GLB එක upload කරපු ගමන් ඒකම පෙන්වනවා, animations එක්ක). File එක
නැත්නම් procedural Triceratops එක තාවකාලිකව පෙන්වනවා.

## ක්‍රියා කරන්නේ කොහොමද? (drift fix එක)

මුලින් තිබ්බ ගැටලුව: GPS coordinate එක වෙනස් වෙන හැමවිටම මොඩලය අලුතින්
ස්ථානගත කළා. GPS ±මීටර් කිහිපයක් හැළෙන නිසා මොඩලයත් එක්ක ඇවිදින්න පටන්
ගත්තා.

ඒකට විසඳුම:

1. **Absolute anchor** — හැම ඩයිනොසර් කෙනෙකුටම එක ස්ථාවර GPS ලක්ෂ්‍යයක්
   තියෙනවා:
   ```
   anchor = offsetPos(baseLat, baseLon, bearingDeg, distanceM)
   ```
   මේක හදපු මොහොතේ සිට කවදාවත් වෙනස් වෙන්නේ නැහැ.
2. **සෑම frame එකකම නැවත ගණනය** — පරිශීලකයාගේ (smooth කළ) තැන ඉඳන්
   anchor එකට දුරයි දිශාවයි ගණනය කරලා ENU අවකාශයේ ස්ථානගත කරනවා:
   ```
   d = haversine(smoothPos, anchor)
   brg = bearingTo(smoothPos, anchor)
   group.position.set(d·sin(brg), 0, −d·cos(brg))
   ```
3. **මොඩලය camera එකේ child නොවෙයි.** ඒ නිසා දුරකථනය ගියත්/හැරුණත්
   අලවූ තැන වෙනස් වෙන්නේ නැහැ — වෙනස් වෙන්නේ දුරයි දිශාවයි විතරයි.
   මොඩලයේ **දිශාවත් lock** වෙලා තියෙනවා: ඔබ ඩයිනොසර් වටේ ඇවිදද්දී
   ඒක ඔබ දිහා හැරෙන්නේ නැහැ, ඉදිරිය/පැත්ත/පිටුපස දැකන්න පුළුවන්.
4. **GPS smoothing** — accuracy එකට ගැලපෙන්න හැඩගස්සනවා: හොඳ fix
   එකක් නම් ඉක්මනට අනුගමනය කරනවා (ඇවිදීමේ lag අඩුයි), දුර්වල නම්
   ස්ථාවරව තියෙනවා.
5. **Roll නැති කැමරාව** — `camera.rotation.set(pitch, yaw, 0)`
   (order `YXZ`), ඉතින් compass එකේ කුඩා දොලනය screen එක
   ඇල කරන්නේ නැහැ. Pitch එක හැම platform එකේම එකම quaternion
   ක්‍රමයෙන් ගන්නවා — iPhone එක අහසට උස්සද්දී සතා උඩට යන්නේ නැහැ.
6. **Proximity cap** — `radiusM` (80 m) අගය ඉක්මවූ ඩයිනොසර් සැඟවෙනවා.
7. **Portrait FOV clamp** — දුරකථනයේ සිරස් තිරය සඳහා පළල් දැක්මක්.

## Location key (ස්ථානය තෝරන තැන)

🧭 බොත්තම ඔබුවාම panel එකක් එනවා:

| බොත්තම | කරන දේ |
|---|---|
| **Use my current location** | දැන් ඉන්න තැන මූලය කරලා, ඒ තැන browser එකේ `localStorage['dino.location']` එකේ සේව් කරනවා. ඊළඟට ඇරියත් ඒ තැනම පාවිච්චි කරනවා. |
| **Use config location** | `js/config.js` එකේ තියෙන ස්ථානයට ආපසු යනවා (සේව් කළ තැන මකනවා). |
| **Clear saved location** | සේව් කළ තැන මකා දානවා. |

සැලකිය යුතුයි: **මූලය lock වුණාම GPS එක හෙල්ලුණාට ඩයිනොසර්වන් හෙල්ලෙන්නේ
නැහැ.** අලුත් තැනක් ඕනේ නම් නැවත “Use my current location” ඔබන්න.

## ඩයිනොසර් එකතු කිරීම

`js/config.js` එකේ `models` list එකට ඇතුළු කරන්න:

```js
{ species: 'trike', name: 'Triceratops', color: 0xe0a458, bearingDeg: 278,
  distanceM: 14, glb: 'Models/triceratop.glb', targetLengthM: 9.0, maxHeightM: 3.8 }
```

GLB එක දාන හැටි: file එක repo එකේ **`Models/triceratop.glb`** කියන
නමින්ම (අකුරු case එකත් එක්කම) upload කරන්න. GLB එකේ animations
(Idle / Eat / Roar / …) තියෙනවා නම්, පහළ කාඩ් එකේ 🎬 බොත්තම් වලින්
ඒවා තේරන්න පුළුවන්. Draco compressed GLB එකක් නම් decoder ඕනේ —
එහෙම එකක් නම් කියන්න, නැත්නම් uncompressed .glb එකක් දාන්න.

GLB එකේ හිස වැරදි පැත්තට හැරිලා නම් config එකේ `glbYawDeg: 90`
(හරි අගය 90 / -90 / 180 / 270 වලින් එකක්) දාන්න.

- `species`: `rex` | `trike` | `raptor` | `stego`
- `bearingDeg`: මූලයේ සිට දිශාව (0 = උතුර, 90 = නැගෙනහිර, 180 = දකුණ)
- `distanceM`: මූලයේ සිට දුර (මීටර්)
- `yawDeg` (optional): හිස දිශා ගන්න compass දිශාව

ඇත්ත ප්‍රමාණයන් (GLB auto-scale): Triceratops දිග 9 m / උස ~3 m ·
T-Rex උස ≈ 3.8 m (procedural) · Stegosaurus ≈ 3.7 m (පිට කටු) ·
Raptor ≈ 1.7 m. පාද පොළොවෙහි (y=0)ම තියෙනවා.

App එක ඇතුළෙත් **➕** බොත්තම ඔබලා දැන ඉන්න තැනින් අලුත් ඩයිනොසර්
කෙනෙක් එකතු කරන්න පුළුවන්.

## 🎉 Event එකකට සකසන ආකාරය (Tour mode)

මේ app එක ඕනෑම event එකකට හදන්න පුළුවන් විදිහට තියෙන්නේ — code වලට
අත තියන්නේ නැතුව, **`js/config.js`** එක විතරක් හදලා අලුත් event එකක්
publish කරන්න පුළුවන්.

### 1. Stops එකතු කරන්න

`models` list එකේ **එක් ඇතුළත් කිරීම = එක stop එකක්**. අනුපිළිවෙලින්
1, 2, 3… කියලා සිතියමේ marker වල, මාර්ගයේ, ලිස්ට් එකේ පේනවා:

```js
{
  species: 'trike', name: 'Triceratops',
  bearingDeg: 278, distanceM: 14,       // මූලයේ සිට දිශාව (°)යි දුරයි (m)
  yawDeg: 8,                            // හිස දිශාව (optional)
  glb: 'Models/triceratop.glb',         // real මොඩලය — Models/ එකට දාන්න
  targetLengthM: 9.0, maxHeightM: 3.4, glbYawDeg: 90,
  title: 'Triceratops',                 // කාඩ් එකේ පෙන්වන නම
  desc: 'මූණේ අං තුනක් ඇති…',            // විස්තර පෙළ
  image: 'Media/triceratop.jpg',        // ඡායාරූපය
  audio: 'Media/triceratop-call.mp3',   // 🔊 සතාගේ හඬ
  voice: 'Media/triceratop-voice.mp3',  // 🎙️ විස්තර හඬ
  link: 'https://…', linkLabel: 'වැඩි විස්තර'  // 🔗 පිටත link එක
}
```

> හැම stop එකම මූලයේ සිට bearing/distance එකෙන් දානවා. තැන් කිහිපයකට
> යන සංචාරයක් නම් ඒ තැන්වලට ගැලපෙන විදිහට අංක දාන්න.

### 2. Files දාන්න

- **GLB මොඩල** → `Models/` folder එක. Animations තියෙනවා නම් 🎬
  බොත්තම් වලින් තේරන්න පුළුවන්.
- **ඡායාරූප / හඬ (MP3) / සිතියම් රූපය** → `Media/` folder එක.

### 3. සිතියමයි මාර්ගයයි

`tour` block එකේ:

- `mapImage: 'Media/map.jpg'` — පැත්තේ සිතියමට දාන රූපය. හිස් නම්
  stops වලින් auto හැදෙන grid සිතියමක් පේනවා.
- `mapBounds: { minLat, maxLat, minLng, maxLng }` — රූපය නියෝජනය කරන
  ප්‍රදේශයේ GPS මායිම්. මේකෙන් තමයි හැම stop marker එකමයි ඔබේ තැනයි
  (🔵 තිත) රූපය උඩ හරියටම වැටෙන්නේ. `null` නම් stops වලින් auto-fit.
- 🗺️ බොත්තමෙන් සිතියම on/off කරන්න පුළුවන්. Marker එකක් හෝ ලිස්ට්
  පේළියක් tap කළාම ඒ stop එක තේරෙනවා.

Google Map එකෙන් මායිම් හදන්න: ප්‍රදේශය zoom කරලා, screen එකේ
උතුරු-බටහිරයි දකුණු-නැගෙනහිරයි කොන් දෙකේ coordinates (right-click →
coordinates) අරගෙන min/max දාන්න.

### 4. ප්‍රගතිය (1 → 2 → 3…)

පරිශීලකයා stop එකකට `checkRadiusM` (default 10 m) ඇතුළට ආවම ඒක
"සම්පූර්ණයි" ✅ වෙනවා, toast එකක් පේනවා, ඊළඟ stop එක ඉහළ chip එකේ
දුරයි දිශා arrow එකයි එක්ක පේනවා. හැමදේම සම්පූර්ණ වුණාම 🎉 පේනවා.

ප්‍රගතිය දුරකථනයේම මතක තියාගන්නවා (`tour.id` key එකෙන්). 🧭 panel
එකේ **"සංචාරක ප්‍රගතිය reset කරන්න"** බොත්තමෙන් නැවත පටන් ගන්න පුළුවන්.

### 5. Publish කරන්න

වෙනස්කම් commit කරලා `main` එකට merge කරන්න — GitHub Pages එකෙන්
ස්වයංවම live වෙනවා. අලුත් event එකට **අලුත් `tour.id` එකක්** දෙන්න,
එතකොට පැරණි ප්‍රගතිය අලුත් event එකට මිශ්‍ර වෙන්නේ නැහැ.

## දුරකථනයේ පරීක්ෂා කිරීම

GPS සහ කැමරාව වැඩ කරන්න **HTTPS** අනිවාර්යයි (හෝ localhost).

1. GitHub Pages URL එක දුරකථනයෙන් අරන්න:
   <https://susanthavfx-art.github.io/location-base-AR_test001/>
2. **“ආරම්භ කරන්න”** ඔබන්න.
3. කැමරා + ස්ථාන අවසර දෙකම දෙන්න. (iPhone එකේ compass අවසරයත් එන්න පුළුවන්.)
4. ඩයිනොසර්වන් නොපෙනුණොත් 🧭 ඔබලා **Use my current location** ඔබන්න.
5. ඩයිනොසර් කෙනෙක් තට්ටු කරන්න (tap) — දුරයි දිශාවයි පහළ කාඩ් එකේ පේනවා.
6. තට්ටු නොවෙලා නම් 🦖 බොත්තම ඔබලා මාරු කරන්න.
7. **වටේ ඇවිදින්න:** එළියට ගිහින් ඩයිනොසර් වටේ ඇවිදන්න — ඔබ ගමන්
   කරද්දී දුරයි දිශාවයි වෙනස් වෙනවා, මොඩලය තැනමයි දිශාත්මකවයි
   ස්ථාවරව තියෙනවා. 👤 ඔබලා 6ft මනුස්සයා එක්ක උස සසඳන්න.

> 📱 **iPhone:** “GPS නැහැ (User denied)” නම් Safari ලිපිනය තීරුවේ
> “aA” → Website Settings → Location **Allow**, Precise Location **ON**
> කරන්න. GPS නැතුව වටේ ඇවිදීම track වෙන්නේ නැහැ — දුර ගණනය වෙන්නේ
> config තැන ඉඳන් විතරයි.

**ඇලවීම පරීක්ෂා කරන්න:** 🧭 panel එකේ “මීටර් 10ක් ළඟට යන්න” ඔබන්න.
දුර වෙනස් වෙනවා හැබැයි ඩයිනොසර් තැන (anchor එක) වෙනස් නොවෙන්න ඕනේ —
panel එකේ anchor coordinates වෙනස් නොවෙන බව බලන්න.

## 🎬 Tour Studio (Creator app)

**`studio.html`** — event එක හදන creator app එක. Player එක (user UI) වෙනමයි,
මේක organizer ට. කරන්නේ මෙච්චරයි:

1. **Tour සැකසුම්** — නම/id, මූල ස්ථානය (📍 GPS බොත්තමෙන්), සිතියම් රූපය +
   GPS bounds (හෝ auto).
2. **Stops** — හැම stop එකකටම 📍 GPS pin (lat/lon), GLB model, ඡායාරූපය,
   🔊 සතාගේ හඬ, 🎙️ විස්තර හඬ, විස්තර පෙළ, 🔗 link. GLB preview එකෙන්
   ඇත්ත ප්‍රමාණයයි හිස දිශාවයි (0/90/-90/180°) බලන්න පුළුවන්.
3. **🚀 Publish** — files Supabase Storage එකේ `tour-assets` bucket එකට,
   config එක `tours` table එකට save වෙනවා.
4. **Printable QR** — print කරලා තැන් වල තියන්න. Scan කළාම player එක
   `?t=TOUR_ID` එකෙන් ඇරෙනවා, ඒ tour එකේ config එක Supabase එකෙන්
   load වෙනවා (`js/tour-remote.js`).

GitHub විදිහත් තියෙනවා: Studio එකෙන් **`config.js` download** කරලා, GLB
files `Models/` වලටයි media `Media/` වලටයි upload කරන්න.

> Supabase project එක: `wonderlab.app` (organization එකේ free limit එක
> නිසා අලුත් project එකක් වෙනුවට මේකේ වෙනම `tours` table එකයි
> `tour-assets` bucket එකයි හැදුවා). සම්බන්ධතාවය `js/supabase-config.js`
> එකේ (publishable key එක — browser එකේ public වෙන්න හදපු එක; RLS
> policies වලින් ආරක්ෂාව). වෙනම project එකකට ගන්න ඕනේ නම් පැරණි
> project එකක් pause කරලා අලුත් එක හදලා, එතනත් මේ schema එක run කරලා
> `supabase-config.js` එකේ url/key එක අලුත් කරන්න විතරයි ඕනේ.

> 🔒 Studio එකට **login** වෙලා ඉන්න organizer ට විතරයි publish කරන්න පුළුවන්
> (organizer account එක විතරයි තියෙන්නේ — අලුත් accounts හැදීම වැහිලා තියෙනවා). QR එකෙන් එන visitors ලට tour එක
> බලන්න විතරයි — හදන්න/වෙනස් කරන්න බැහැ, Studio link එකත් පෙන්වන්නේ නැහැ.

## ගොනු ව්‍යුහය

```
index.html          — UI එක (video, canvas, HUD, compass, toolbar, panel)
css/style.css       — screen layout එක, mobile safe-area
js/config.js        — ස්ථානය, models, සැකසුම්
js/dino.js          — procedural ඩයිනොසර් මොඩල් 4ක් + 6ft මනුස්ස reference එක
Models/triceratop.glb — real GLB මොඩලය (animations එක්ක)
Media/                  — ඡායාරූප, හඬ, සිතියම් රූප (event එකේ stops වලට)
js/app.js           — GPS, compass, anchoring ගණනයන් සියල්ල
studio.html           — Tour Studio creator app එක (stops/publish/QR)
js/studio.js          — Studio logic එක (Supabase publish, QR, preview)
js/supabase-config.js — Supabase url + publishable key එක
js/tour-remote.js     — ?t=TOUR_ID එකෙන් remote tour config එක load කරනවා
js/vendor/qrcode.min.js — QR සදහා
js/vendor/three.min.js — Three.js r128
js/vendor/GLTFLoader.js — GLB loader එක
```

## WebXR

Android Chrome එකේ 🥽 බොත්තමෙන් `immersive-ar` session එකක් පටන් ගන්න
පුළුවන් (උපාංගය සහාය දෙනවා නම්). නැත්නම් සාමාන්‍ය කැමරා + compass
මාදිලිය හැම තැනම වැඩ කරනවා.

## දෝෂ නිවැරදි කිරීම

| ලක්ෂණය | හේතුව / විසඳුම |
|---|---|
| කළු තිරීය විතරයි | කැමරා අවසරය දීලා නැහැ. 📷 බොත්තම ඔබලා නැවත උත්සාහ කරන්න. |
| ඩයිනොසර් පේන්නේ නැහැ | ඔබ සිටින තැන config තැනින් 80 m ට එහා. 🧭 → **Use my current location**. |
| ඩයිනොසර් වැරදි දිශාවට | Compass calibration: panel එකේ yaw offset slider එකෙන් සකසන්න. |
| ඩයිනොසර් හැළෙනවා වගේ | GPS accuracy එක පහළ කාඩ් එකෙන් බලන්න; එළියට ගිහින් සුළු වෙලාවක් ඉන්න. |
| iPhone එකේ compass වැඩ නැහැ | DeviceOrientation අවසරය “Allow” දෙන්න; නැත්නම් අඟලෙන් ඇදලා (drag) බලන්න. |
| Phone අහසට උස්සද්දී සතා උඩට යනවා වගේ | Pitch sign එක හදපු නිසා දැන් එහෙම වෙන්න බැහැ. තවම එහෙම නම් page එක refresh කරලා අලුත්ම version එක ගන්න. |
| ඩයිනොසර් පොළොවෙන් උඩ පාවුනා වගේ | පාද දැන් y=0 තට්ටුවෙහිම තියෙනවා; refresh කරලා බලන්න. |
| HTTPS නැති නිසා GPS වැඩ නැහැ | GitHub Pages වගේ HTTPS host එකකින් විවෘත කරන්න (`http://` LAN IP එකෙන් GPS බ්ලොක් වෙනවා). |

## පෞද්ගලිකත්වය

ස්ථානය ඔබේම browser එකේ `localStorage` එකේ විතරක් තියෙනවා. කිසිම
server එකකට යවන්නේ නැහැ.
