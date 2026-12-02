// Which set of drawings a city uses.
//
// The save stores a city name ("Denver", "Austin", "Tokyo", "Flagstaff",
// or "Boston"). This file turns that name into the object paintScene draws
// with. The rules, the database, and the city code do not know about
// pixels. Adding a city is a new file in this folder, one line in THEMES,
// and one name in names.js. Tokyo is the worked example. Flagstaff followed
// it, and Boston followed Flagstaff. See docs/NOTES.md.
//
// Austin's library, gallery, and bakery are the exception to "art only".
// Their thresholds live in rules.js under cities.Austin, and simulate.js
// places them only when the save's city is Austin. A city that only
// changes drawings still does not need a simulator change.
//
// A theme has this shape:
//   id            string, the save's city name
//   labels        optional map of slot key or quest name to a display name
//   ground        { far, mid, near, farUntil, midUntil } prairie colors.
//                 keepFar, optional, leaves the far strip to drawHorizon.
//                 Only Boston sets it, for the Charles. Omit it and the
//                 prairie still starts on the horizon row.
//   mountains     colors plus how tall the ridges are, in picture pixels
//   grass         three lawn colors
//   road          { day, night }
//   sidewalk      { day, night }
//   curb          { day, night }
//   lane          { day, night } center-line dashes
//   crosswalk     one color
//   skirt         [frontFace, sideFace] the lip under the diamond
//   sky           optional. { day: [top, mid, horizon], night: same, cloud }
//                 replaces the clock sky. Omit it and the keyframe sky is used.
//   There is no lake field. Austin used to pass one, and pixelScene painted
//   a ribbon from it. The ribbon left gaps. The gaps showed the pinned
//   prairie, which does not zoom, and a turn did not keep the ribbon on
//   the shore. A new city draws a shore inside a lot if it needs one.
//   drawBuilding(pen, building, ambient, night)
//   drawLandmark(pen, landmark, ambient, night)
//   drawPark(pen, park)
//   drawQuest(pen, quest, ambient)
//   drawStreets   optional. Omit it and the shared sidewalk painter runs.
//   drawHorizon   optional. (pen, horizonY, light) paints the distance
//                 behind the city instead of the shared seven-peak ridge.
//                 Tokyo uses it for a faded architectural skyline.
//                 Flagstaff uses it for the San Francisco Peaks.
//                 Boston uses it for the Charles, the steeples, and the
//                 harbor. The water is the far-ground strip, not a band
//                 in the sky. That painter does not see the view quarter,
//                 so the backdrop does not flip when the city turns.
//   extendHorizon optional. (pen, horizonY, light, originX) keeps painting
//                 that horizon into the columns past the 1280 picture.
//                 Boston uses it so the river reaches both edges of a wide
//                 window. Flagstaff uses it so the pines and the meadow do.
//                 Tokyo uses it so the far houses and the blossoms do.
//                 The peaks, the pagoda, the gate, and the temple are not
//                 tiled. Omit it and those columns repeat the edge pixel.
//                 Omit drawHorizon and the ridge runs.
//
// night is true at dusk and night. Denver's landmark painter ignores it.
// Austin uses it for the tower's orange crown.
//
// An unknown name paints Denver. A typo should not draw an empty picture.
// The list of names a new save may use lives in names.js, not here.

import { austinTheme } from "./austin";
import { bostonTheme } from "./boston";
import { denverTheme } from "./denver";
import { flagstaffTheme } from "./flagstaff";
import { tokyoTheme } from "./tokyo";

export { OPEN_THEMES, PICKER_CITIES, resolveTheme, themeClass } from "./names";

const THEMES = {
  Denver: denverTheme,
  Austin: austinTheme,
  Tokyo: tokyoTheme,
  Flagstaff: flagstaffTheme,
  Boston: bostonTheme,
};

export function themeFor(name) {
  if (name && THEMES[name]) return THEMES[name];
  return denverTheme;
}

export function themeNames() {
  return Object.keys(THEMES);
}
