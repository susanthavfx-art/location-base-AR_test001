# Media folder එක

Event එකේ ඡායාරූප, හඬ සහ සිතියම් රූප මෙතනට දාන්න. Paths
`js/config.js` එකේ stops වලින් (`image:`, `audio:`, `voice:`) සහ
`tour.mapImage:` එකෙන් දෙන්න.

| දේ | උදාහරණය | පාවිච්චි කරන තැන |
|---|---|---|
| සතාගේ ඡායාරූපය | `triceratop.jpg` | `image:` — focus කාඩ් එකේ උඩ පේනවා |
| සතාගේ හඬ (mp3) | `triceratop-call.mp3` | `audio:` — 🔊 බොත්තම |
| විස්තර හඬ (mp3) | `triceratop-voice.mp3` | `voice:` — 🎙️ බොත්තම |
| සිතියම් රූපය | `map.jpg` | `tour.mapImage:` — පැත්තේ සිතියම (GPS marker එක්ක) |

- හඬ files වලට **MP3** හැම තැනම වැඩ කරනවා.
- ඡායාරූපවලට JPG හෝ PNG.
- සිතියම් රූපයට `tour.mapBounds` එකේ GPS මායිම් දෙන්න අමතක කරන්න එපා.
