"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { drawFish, KOI, KOI_DARK, KOI_STEPS, koiKindOf, layBody, moveHead, SHOWA, TANCHO, type Fish, type Variety } from "./Pond";

/**
 * Looking straight down into a room through a wide lens, late in the afternoon. The walls splay
 * out towards the edges and tall furniture leans away from the middle, the way a box looks from
 * just above. Sun comes in through half-open blinds at the top and lies across the floor and
 * the bed in stripes, with dust drifting in the beam. Seen through a slightly wide lens, so straight
 * lines bow outwards towards the edges. Shown on the pond's dot screen, and its
 * rim dissolves into the page dot by dot, just as the pond's does.
 *
 * How it's drawn: every frame the room is painted onto a small offscreen canvas, one pixel per
 * cell. Red is how pale a surface is, green is the height of the surface that pixel shows
 * (0 for walls and the sides of things, which the sun can't reach), and blue marks things that
 * give off their own light (the sky, the lamp, the monitor, dust in the sun). Knowing each
 * pixel's height, the second pass traces it back towards the window to see whether the sun
 * gets there, adds that light, and dithers the result to the pond's greens. Each dot
 * samples that picture through a gentle barrel warp, which gives the fisheye curve.
 */

// --- Screen ---

const LEVELS = 20; // shades of green: more of them give the light and shadow more depth
const FPS = 12;
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);

type RGB = [number, number, number];

// The pond's phosphor greens, built around the site accent (--accent #6EA91A, --accent-deep #335404).
// The pond's own phosphor greens (Pond.tsx, dark scheme), built around the site accent
// (--accent #6EA91A, --accent-deep #335404). The room just slices them into more levels.
const STOPS: [number, RGB][] = [
  [0, [5, 9, 3]],
  [0.25, [20, 36, 6]],
  [0.5, [51, 84, 4]],
  [0.75, [110, 169, 26]],
  [1, [196, 238, 128]],
];

// The water's greenish blue: the same steps of brightness as the greens, turned towards teal, so
// it sits in the same glow without matching it.
// (Was a bright teal: [0, [4, 10, 9]], [0.25, [12, 37, 36]], [0.5, [14, 86, 82]], [0.75, [44, 168, 150]], [1, [164, 238, 212]].)
// A soft sage, greyed and only a little green (the room read all green):
// [0, [4, 9, 8]], [0.25, [18, 34, 31]], [0.5, [44, 78, 70]], [0.75, [104, 146, 130]], [1, [204, 230, 216]]
// Now a clear aqua, bluer than the old teal, so it stands apart from the sage furniture.
// (Then a deeper aqua: [0, [3, 8, 11]], [0.25, [12, 34, 46]], [0.5, [24, 84, 110]], [0.75, [70, 162, 196]], [1, [184, 232, 250]].)
// (Then lighter and airier: [0, [4, 10, 13]], [0.25, [20, 52, 66]], [0.5, [50, 128, 158]], [0.75, [120, 204, 228]], [1, [214, 244, 255]].)
// Now a vivid turquoise, after the night inspo.
const WATER_STOPS: [number, RGB][] = [
  // (First [0, [2, 12, 20]], [0.25, [6, 64, 96]], [0.5, [14, 146, 184]], [0.75, [70, 214, 236]], [1, [196, 250, 255]]: too royal blue.)
  // (Then a turquoise, after the night inspo: [0, [2, 13, 16]], [0.25, [4, 70, 82]], [0.5, [10, 156, 164]], [0.75, [64, 222, 216]], [1, [196, 255, 246]]: dull.)
  // Back to the site's clear aqua:
  // (the site's aqua, before the painting palette: [0, [4, 10, 13]], [0.25, [20, 52, 66]], [0.5, [50, 128, 158]], [0.75, [120, 204, 228]], [1, [214, 244, 255]])
  // Now a luminous jade aqua, the painting's brightest note.
  // (the jade, before image 5: [0, [3, 12, 14]], [0.25, [12, 64, 72]], [0.5, [34, 146, 150]], [0.75, [110, 218, 206]], [1, [226, 255, 244]])
  // Now image 5's emerald green.
  // (first try: [0, [3, 14, 7]], [0.25, [12, 48, 26]], [0.5, [36, 104, 58]], [0.75, [120, 184, 120]], [1, [236, 255, 226]]: too dark)
  // (image 5's emerald: [0, [5, 18, 10]], [0.25, [22, 64, 40]], [0.5, [68, 118, 80]], [0.75, [150, 200, 148]], [1, [244, 255, 232]])
  // Now a muted slate blue with pale icy glints, after the Figma frame.
  // (first: [0, [6, 11, 20]], [0.25, [18, 36, 58]], [0.5, [44, 80, 120]], [0.75, [112, 152, 194]], [1, [222, 238, 252]]; dimmed a bit)
  // (then: [0, [5, 9, 17]], [0.25, [15, 30, 48]], [0.5, [36, 66, 100]], [0.75, [92, 128, 166]], [1, [204, 222, 240]]; dimmed again)
  [0, [4, 8, 14]],
  [0.25, [12, 25, 40]],
  [0.5, [30, 55, 84]],
  [0.75, [76, 108, 142]],
  [1, [184, 204, 224]],
];
const ramp = (stops: [number, RGB][]) =>
  Array.from({ length: LEVELS }, (_, k) => {
    const v = k / (LEVELS - 1);
    let j = 0;
    while (j < stops.length - 2 && v > stops[j + 1][0]) j++;
    const [a, ca] = stops[j];
    const [b, cb] = stops[j + 1];
    const t = (v - a) / (b - a);
    return ca.map((c, i) => Math.round(c + (cb[i] - c) * t)) as RGB;
  });
// Light mode: the room drawn the right way round in ink on the page's paper. Shadows take the
// deepest ink and sunlit things stay pale. The greens are the pond's; the water runs from pale
// aqua through cyan to deep teal.
// The pond's own light-mode greens (Pond.tsx, light scheme), exactly.
const LIGHT_STOPS: [number, RGB][] = [
  [0, [229, 233, 212]],
  [0.25, [196, 218, 158]],
  [0.5, [134, 182, 70]],
  [0.75, [71, 138, 0]], // the light-mode accent, #478A00
  [1, [34, 70, 0]],
];
const LIGHT_WATER_STOPS: [number, RGB][] = [
  // Clear aqua: fresh and bright in its light shades, deepening to a clean teal, never grey.
  [0, [240, 248, 245]],
  [0.14, [214, 242, 240]],
  [0.28, [178, 232, 232]],
  [0.42, [136, 216, 220]],
  [0.56, [92, 196, 206]],
  [0.7, [52, 166, 186]],
  [0.84, [26, 130, 158]],
  [1, [12, 96, 128]],
];
// How light mode turns the room's brightness into ink: the brightness that prints as bare paper
// and the one that takes the deepest ink (everything between is stretched across the ramp, so the
// shades spread out instead of bunching), and a curve on top (over 1 keeps more of it light).
const INK = { paper: 0.8, deep: 0.04, gamma: 1.05 };
// Light mode's see-through water: how much of the floor's detail survives under it (1 all of it;
// the night keeps 0.62), how much it's blurred (1 as at night), the share of dots under the water
// that print in the floor's greens instead of the water's cyan, and how much ink the water gets
// against the rest of the room (lower is clearer), and how strongly the floor's edges show through.
// Light mode's furniture: the brightness that prints as bare paper and the one that takes the
// deepest ink (a wider spread than the room's, so the pieces have more shading), and how strong
// the ink outlines are (1 none; the night's are 0.62).
const FURN_INK = { paper: 1.3, deep: 0.1 }; // (paper was 1.08: more ink now, so the pieces print deeper)
const LIGHT_OUTLINE = 0.5; // (was 0.82, then 0.66: stronger now, so the small things' edges print)
// Light mode's furniture contrast: its ink is stretched round the middle by this much, and darkened
// a little overall (lift), so each piece runs through more of the greens instead of a few pale ones.
const FURN_CONTRAST = { gain: 1.5, lift: 0.16 }; // (was 1.7, 0.12, then 1.35, 0.08, which washed everything out)
// Monochrome light mode: extra ink (or less, below 0) for each material, by id, so they read apart.
// wood 1, linen 2, terra 3, ginger 4, warm 5, rose 6, slate 7, cream 8, mustard 9, walls 10, floor 11.
// Coloured things print deeper than the wood, the lamp's glow and cream paler, so a book or a record stands out.
const MONO_TONE: Record<number, number> = { 0: 0.04, 2: 0.42, 3: 0.46, 4: 0.34, 5: -0.2, 6: 0.4, 7: 0.04, 8: -0.18, 9: 0.3 };
// (Was 0: 0.36, which printed the plant too dark, and 7: 0.38, then 0.16, which sank the record
// player's grey body into its black record.)
const MONO_ON_WALL = 0.32; // the extra depth for what hangs on the walls
const LIGHT_GLINT = 1.6; // how strongly a glint shows on paper, against the glitter's strength
// (Then away from the wood's shade, paler on deep sides, which washed them out:
// { 0: 0.3, 2: 0.34, 3: 0.38, 4: 0.26, 5: 0.22, 6: 0.32, 7: 0.3, 8: 0.24, 9: 0.26 }.)
// (First a plain shift, deeper for most: { 2: 0.28, 3: 0.32, 4: 0.16, 6: 0.24, 7: 0.22, 8: -0.12, 9: 0.08 }.)
const LIGHT_WATERLINE = 0.2; // light mode's line where the water meets the furniture: how much ink it adds
const LIGHT_SEE = { keep: 1, blur: 0.2, through: 0, ink: 0.82, /* ink was 0.75, then 0.6, 0.68 */ edges: 0.75, edge: 1.12, middle: 0.72 };
const LIGHT_BORDER = 0.97; // light mode's dot border: how far it's washed from the dot's colour to the paper (1 is paper)
const LIGHT_WALL_SHADE = { foot: 0.9, top: 0.4 }; // (foot was 1.7, which ran a dark band round the room at the foot of the walls) // the walls' ink at their foot and top, against the rest
const LIGHT_WALL_MAX = 0.32;
// Light mode's walls: a pale base ink, a subtle ombré deepening down to the floor, the side walls a
// touch deeper than the end walls, how much of the room's own shading shows on them, and the fine
// lines along their corners, tops and feet (with how wide those are, as a share of the wall's height).
const WALL_INK = { base: 0.06, /* base was 0.02 */ ombre: 0.16, side: 0.03, shade: 0.1, line: 0.055, seamW: 0.02, lineW: 0.025 };
// (first base 0.1, ombre 0.1, side 0.035, shade 0.35: too deep; then base 0.04, ombre 0.09, shade 0.15,
// line 0.15: the ombré hardly showed on the walls and the edges printed too dark) // and the most ink any bit of wall gets
const LIGHT_WALL = 0.5; // how much ink light mode gives the walls, against the rest of the room
const LIGHT_RIM = 1.8; // (was 2.6) // how steeply light mode fades into the paper at its rim (1 as dark mode)
const LIGHT_EDGE = 16; // in room units: how long light mode takes to fade out round the walls (was 14)
const LIGHT_EDGE_IN = 0; // and how far inside the wall tops that fade starts (was 9, which faded the walls away too low, then 3)
// "paint": the light page's room, drawn as the night room is (in colour, in dots) but in pastels on
// the paper, after the second inspo. "light" is the older green ink drawing, kept for LIGHT_PAINT = false.
type Theme = "dark" | "light" | "paint";
// Each theme's dots: the greens, then the koi colours as in the pond (level LEVELS +
// KOI_STEPS * kind + step), then the water's shades (level WATER_BASE + k); and the page colour.
// In light mode the koi's white (the showa's patches, the tancho's body) is orange instead, since
// white vanished on the pale water. The rest of each fish keeps its pond colours.
// (Before, light mode used the pond's colours as they are: ...KOI.flat())
// Then, to be true to a real koi, the showa became a hi utsuri: black with orange-red (hi) patches
// and no white. Its white and its red patches are painted the same hi colour, so the fish reads as
// two colours, hi and sumi. (The tancho, which also used these, is drawn as a pink sakura in light mode.)
const LIGHT_HI: RGB[] = [[168, 40, 6], [212, 64, 12], [240, 92, 22], [252, 116, 38], [255, 142, 66], [255, 172, 106]];
const LIGHT_KOI: RGB[][] = [
  LIGHT_HI, // was orange: [[184, 70, 6], [222, 100, 14], [246, 128, 28], [255, 150, 48], [255, 172, 80], [255, 196, 120]]
  LIGHT_HI, // was the pond's red: KOI[1]
  ...KOI.slice(2),
];
const THEMES: Record<Theme, { palette: RGB[]; background: RGB }> = {
  dark: { palette: [...ramp(STOPS), ...KOI_DARK.flat(), ...ramp(WATER_STOPS)], background: [9, 9, 9] }, // the site's dark (#090909); it was navy [11, 18, 32] for a while, which read blue
  light: { palette: [...ramp(LIGHT_STOPS), ...LIGHT_KOI.flat(), ...ramp(LIGHT_WATER_STOPS)], background: [244, 243, 238] },
  paint: { palette: [], background: [244, 243, 238] }, // filled in from the night palette, below PASTEL
};
const WATER_BASE = LEVELS + KOI_DARK.flat().length;

// Colour: each thing in the room is painted in a material, and each material has its own ramp of
// LEVELS shades, built like the greens (near black, deep, mid, bright, pale) so the light falls on
// them the same way. Material 0 is the site's green (the plant, the monitor's screen).
const MATERIALS: Record<string, [number, [number, RGB][]]> = {
  // A dark umber with a green-black undertone, to sit against the ochre walls. Earlier tries:
  // reddish brown [[0, [5, 3, 2]], [0.25, [27, 13, 10]], [0.5, [68, 34, 26]], [0.75, [132, 72, 54]], [1, [210, 156, 134]]]
  // golden wood   [[0, [6, 4, 2]], [0.25, [30, 18, 8]], [0.5, [80, 48, 20]], [0.75, [168, 110, 52]], [1, [240, 206, 150]]]
  // dark walnut   [[0, [5, 3, 2]], [0.25, [24, 15, 10]], [0.5, [58, 37, 24]], [0.75, [112, 76, 52]], [1, [190, 156, 126]]]
  // green-black umber [[0, [4, 4, 2]], [0.25, [23, 20, 12]], [0.5, [56, 49, 31]], [0.75, [112, 99, 67]], [1, [192, 180, 142]]]
  // warm red-umber [[0, [5, 4, 2]], [0.25, [26, 18, 11]], [0.5, [64, 43, 29]], [0.75, [124, 88, 62]], [1, [202, 168, 138]]]
  // A greyish brown (taupe), muted to sit with the sage walls:
  // WOOD: [1, [[0, [5, 4, 4]], [0.25, [26, 22, 19]], [0.5, [64, 56, 49]], [0.75, [124, 111, 100]], [1, [204, 192, 180]]]],
  // Painted a warm coral, livelier, and the teal water's opposite (read burnt):
  // WOOD: [1, [[0, [6, 3, 3]], [0.25, [38, 18, 14]], [0.5, [104, 50, 38]], [0.75, [200, 110, 86]], [1, [255, 208, 188]]]],
  // A softer, dustier coral (read burnt and earthy):
  // WOOD: [1, [[0, [6, 4, 4]], [0.25, [34, 21, 19]], [0.5, [88, 56, 49]], [0.75, [170, 116, 102]], [1, [240, 210, 200]]]],
  // Painted a fresh jade green (too bright, too viridian):
  // WOOD: [1, [[0, [3, 6, 5]], [0.25, [16, 38, 30]], [0.5, [44, 100, 80]], [0.75, [104, 180, 150]], [1, [206, 246, 228]]]],
  // A soft sage olive, after the logo's green (--accent-muted #6B894A), washed the desk out evenly:
  // WOOD: [1, [[0, [5, 6, 3]], [0.25, [26, 32, 18]], [0.5, [68, 84, 48]], [0.75, [132, 154, 102]], [1, [222, 232, 200]]]],
  // Now a step deeper, so the lamp's pool and the shadows show on the tops.
  // WOOD: [1, [[0, [4, 5, 3]], [0.25, [20, 25, 14]], [0.5, [52, 64, 36]], [0.75, [104, 122, 80]], [1, [196, 210, 170]]]], // a deeper sage olive
  // WOOD: [1, [[0, [4, 6, 3]], [0.25, [24, 34, 16]], [0.5, [66, 92, 46]], [0.75, [132, 170, 92]], [1, [218, 240, 176]]]], // a lighter, greener sage (too lime for the warm inspo)
  // (before the painting palette) WOOD: [1, [[0, [4, 5, 3]], [0.25, [20, 25, 14]], [0.5, [52, 64, 36]], [0.75, [104, 122, 80]], [1, [196, 210, 170]]]], // the site's sage olive again // (was a muted sage, as the warm night inspo's desk
  // (the painting palette) WOOD: [1, [[0, [5, 6, 3]], [0.25, [26, 32, 16]], [0.5, [72, 88, 44]], [0.75, [146, 168, 96]], [1, [236, 242, 192]]]], // moss sage, a touch golden
  WOOD: [1, [[0, [4, 3, 2]], [0.25, [20, 13, 8]], [0.5, [46, 34, 23]], [0.75, [90, 78, 62]], [1, [164, 152, 130]]]], // dark walnut, greige tops (image 5) // (first try: [1, [[0, [6, 4, 2]], [0.25, [30, 22, 13]], [0.5, [58, 48, 34]], [0.75, [100, 90, 72]], [1, [180, 170, 148]]]],)
  LINEN: [2, [[0, [4, 5, 9]], [0.25, [18, 22, 38]], [0.5, [46, 58, 100]], [0.75, [102, 124, 186]], [1, [200, 214, 250]]]],
  // (before the painting palette) TERRA: [3, [[0, [8, 4, 2]], [0.25, [38, 14, 8]], [0.5, [100, 38, 20]], [0.75, [192, 90, 52]], [1, [250, 186, 146]]]],
  TERRA: [3, [[0, [9, 4, 3]], [0.25, [44, 18, 12]], [0.5, [124, 52, 34]], [0.75, [226, 118, 84]], [1, [255, 204, 178]]]], // soft coral
  GINGER: [4, [[0, [8, 5, 1]], [0.25, [40, 20, 4]], [0.5, [110, 56, 8]], [0.75, [214, 124, 36]], [1, [255, 214, 150]]]],
  // WARM: [5, [[0, [10, 8, 2]], [0.25, [42, 32, 4]], [0.5, [112, 86, 12]], [0.75, [220, 176, 52]], [1, [255, 240, 170]]]], // lamplight and sun (a pale yellow)
  // (before the painting palette) WARM: [5, [[0, [10, 8, 2]], [0.25, [42, 32, 4]], [0.5, [112, 86, 12]], [0.75, [220, 176, 52]], [1, [255, 240, 170]]]], // the site's pale yellow again // (was amber: lamplight and sun: amber, after the night inspo
  // (the painting palette) WARM: [5, [[0, [12, 8, 2]], [0.25, [58, 36, 8]], [0.5, [156, 104, 28]], [0.75, [246, 196, 96]], [1, [255, 246, 204]]]], // honey gold
  WARM: [5, [[0, [10, 6, 2]], [0.25, [52, 28, 6]], [0.5, [132, 76, 22]], [0.75, [222, 150, 66]], [1, [255, 212, 136]]]], // amber, glowing a little more (image 5) // (first try: [5, [[0, [12, 7, 2]], [0.25, [58, 32, 10]], [0.5, [152, 94, 36]], [0.75, [242, 182, 100]], [1, [255, 238, 192]]]],)
  ROSE: [6, [[0, [8, 3, 5]], [0.25, [36, 12, 20]], [0.5, [90, 32, 50]], [0.75, [176, 84, 104]], [1, [246, 190, 200]]]],
  // SLATE: [7, [[0, [5, 6, 7]], [0.25, [20, 23, 26]], [0.5, [52, 58, 64]], [0.75, [110, 120, 128]], [1, [208, 216, 222]]]], // dark grey
  // SLATE: [7, [[0, [6, 4, 10]], [0.25, [30, 22, 52]], [0.5, [80, 60, 140]], [0.75, [150, 124, 220]], [1, [230, 218, 255]]]], // lavender (the duvet, curtains, shoes), after the inspo
  // (before the painting palette) SLATE: [7, [[0, [5, 6, 7]], [0.25, [20, 23, 26]], [0.5, [52, 58, 64]], [0.75, [110, 120, 128]], [1, [208, 216, 222]]]], // dark grey again, as the warm inspo's duvet
  // (the painting palette) SLATE: [7, [[0, [5, 6, 12]], [0.25, [22, 28, 50]], [0.5, [58, 72, 120]], [0.75, [120, 140, 200]], [1, [222, 230, 255]]]], // dusky periwinkle
  SLATE: [7, [[0, [10, 5, 1]], [0.25, [64, 32, 4]], [0.5, [168, 92, 18]], [0.75, [236, 160, 64]], [1, [255, 226, 160]]]], // orange duvet (richer) (image 5) // (first try: [7, [[0, [10, 6, 2]], [0.25, [54, 38, 12]], [0.5, [138, 100, 40]], [0.75, [212, 172, 104]], [1, [250, 236, 200]]]],)
  // (before the painting palette) CREAM: [8, [[0, [8, 7, 5]], [0.25, [32, 30, 24]], [0.5, [84, 78, 62]], [0.75, [170, 160, 130]], [1, [244, 236, 212]]]],
  // (the painting palette) CREAM: [8, [[0, [9, 8, 5]], [0.25, [38, 34, 24]], [0.5, [100, 90, 64]], [0.75, [196, 182, 140]], [1, [255, 246, 222]]]], // warm ivory
  CREAM: [8, [[0, [6, 6, 5]], [0.25, [26, 24, 20]], [0.5, [66, 60, 50]], [0.75, [130, 120, 100]], [1, [220, 210, 186]]]], // dim greige (image 5) // (first try: [8, [[0, [8, 7, 5]], [0.25, [34, 30, 22]], [0.5, [88, 78, 60]], [0.75, [166, 150, 120]], [1, [238, 228, 202]]]],)
  // The walls: a soft ochre yellow. Earlier tries:
  // warm cream [[0, [8, 7, 4]], [0.25, [44, 39, 27]], [0.5, [112, 100, 72]], [0.75, [190, 174, 134]], [1, [248, 238, 208]]]
  // soft grey  [[0, [6, 6, 6]], [0.25, [38, 38, 37]], [0.5, [100, 100, 98]], [0.75, [176, 176, 172]], [1, [238, 238, 234]]]
  // soft ochre [[0, [8, 6, 2]], [0.25, [46, 35, 12]], [0.5, [122, 92, 30]], [0.75, [200, 158, 66]], [1, [248, 226, 160]]]
  // bright yellow [[0, [9, 7, 1]], [0.25, [58, 46, 6]], [0.5, [152, 120, 12]], [0.75, [238, 200, 38]], [1, [255, 242, 150]]]
  // A muted sage: calm and modern, quiet beside the brown furniture (still seen at WALL_OPACITY):
  // PLASTER: [10, [[0, [5, 7, 6]], [0.25, [30, 38, 34]], [0.5, [80, 98, 88]], [0.75, [150, 172, 158]], [1, [222, 236, 226]]]],
  // A dusty rose, to go with the coral furniture (read purple):
  // PLASTER: [10, [[0, [7, 5, 5]], [0.25, [36, 27, 27]], [0.5, [94, 72, 72]], [0.75, [168, 138, 136]], [1, [236, 216, 214]]]],
  // A deeper, quieter green, to go with the jade furniture:
  // PLASTER: [10, [[0, [4, 7, 5]], [0.25, [22, 38, 30]], [0.5, [58, 94, 76]], [0.75, [120, 164, 140]], [1, [214, 238, 224]]]],
  // A greyer olive, the sage furniture's family (read dull):
  // PLASTER: [10, [[0, [5, 6, 4]], [0.25, [24, 28, 20]], [0.5, [60, 68, 52]], [0.75, [118, 130, 104]], [1, [214, 222, 200]]]],
  // A livelier, fresher olive (the room read all green):
  // PLASTER: [10, [[0, [5, 7, 3]], [0.25, [28, 36, 18]], [0.5, [74, 92, 46]], [0.75, [146, 170, 100]], [1, [230, 240, 196]]]],
  // A warm butter cream (printed mustard and muddy at the walls' low opacity):
  // PLASTER: [10, [[0, [8, 7, 3]], [0.25, [46, 38, 16]], [0.5, [124, 104, 48]], [0.75, [216, 186, 104]], [1, [255, 244, 200]]]],
  // A clean cool white (printed a flat grey in the dark room):
  // PLASTER: [10, [[0, [7, 8, 9]], [0.25, [40, 44, 48]], [0.5, [112, 120, 128]], [0.75, [198, 208, 216]], [1, [250, 253, 255]]]],
  // A soft sky blue (printed a deep denim in the dark room):
  // PLASTER: [10, [[0, [5, 7, 10]], [0.25, [30, 44, 62]], [0.5, [84, 120, 164]], [0.75, [156, 196, 236]], [1, [232, 244, 255]]]],
  // Back to the livelier olive green:
  // PLASTER: [10, [[0, [5, 7, 3]], [0.25, [28, 36, 18]], [0.5, [74, 92, 46]], [0.75, [146, 170, 100]], [1, [230, 240, 196]]]],
  // Now a lighter, brighter lime green, shown softly (WALL_OPACITY).
  // PLASTER: [10, [[0, [5, 8, 2]], [0.25, [34, 52, 10]], [0.5, [96, 146, 28]], [0.75, [170, 220, 80]], [1, [238, 255, 190]]]], // lime
  // PLASTER: [10, [[0, [3, 7, 7]], [0.25, [16, 40, 36]], [0.5, [40, 96, 82]], [0.75, [96, 170, 140]], [1, [200, 245, 225]]]], // a deep teal green, after the night inspo
  // PLASTER: [10, [[0, [4, 8, 3]], [0.25, [24, 46, 18]], [0.5, [58, 102, 44]], [0.75, [122, 172, 80]], [1, [222, 242, 172]]]], // forest green (read lime under the warm grade)
  // (before the painting palette) PLASTER: [10, [[0, [5, 8, 2]], [0.25, [34, 52, 10]], [0.5, [96, 146, 28]], [0.75, [170, 220, 80]], [1, [238, 255, 190]]]], // the site's lime again // (was a deeper, bluer forest green, after the warm night inspo
  // (the painting palette) PLASTER: [10, [[0, [3, 8, 6]], [0.25, [16, 46, 36]], [0.5, [40, 108, 84]], [0.75, [96, 180, 140]], [1, [210, 250, 224]]]], // deep viridian
  PLASTER: [10, [[0, [4, 5, 6]], [0.25, [16, 18, 20]], [0.5, [40, 44, 48]], [0.75, [88, 94, 100]], [1, [192, 200, 206]]]], // dark slate (image 5)
  // (before the painting palette) BOARDS: [11, [[0, [4, 4, 4]], [0.25, [20, 19, 18]], [0.5, [50, 46, 43]], [0.75, [100, 93, 87]], [1, [182, 172, 162]]]], // the floor: dark ash, apart from the walls and furniture
  // (the painting palette) BOARDS: [11, [[0, [5, 4, 3]], [0.25, [26, 22, 16]], [0.5, [66, 56, 40]], [0.75, [130, 114, 86]], [1, [214, 200, 170]]]], // warm umber
  BOARDS: [11, [[0, [2, 2, 2]], [0.25, [8, 8, 7]], [0.5, [20, 19, 17]], [0.75, [44, 41, 36]], [1, [100, 94, 86]]]], // near-black floor (image 5) // (first try: [11, [[0, [3, 3, 3]], [0.25, [12, 11, 10]], [0.5, [30, 28, 24]], [0.75, [64, 58, 50]], [1, [132, 124, 112]]]],)
  MUSTARD: [9, [[0, [8, 6, 1]], [0.25, [36, 28, 4]], [0.5, [96, 74, 8]], [0.75, [196, 154, 30]], [1, [250, 226, 140]]]],
};
const M = Object.fromEntries(Object.entries(MATERIALS).map(([k, [id]]) => [k, id])) as Record<keyof typeof MATERIALS, number>;
// The walls' opacity over the dark page: their dots keep the same shade (same ramp, same steps
// from dark to light) but are mixed towards the background, like lowering their opacity.
const WALL_OPACITY = 0.5; // viridian walls, visible but quiet (was 0.3: they vanished) // the site's darker walls, a little lifted for depth // (was 0.65: the lime walls glared) (then 0.75) // (then 1: too bright and even once the lamps glow) // (was 0.12, then 0.45: the warm inspo's walls are a clear forest green, about (45, 70, 35))
// const WALL_OPACITY = 0.12; // (was 0.3, then 0.2, 0.38, 0.5, 0.7, 0.38, 0.26, 0.18) softer still
// How blotchy the fade round the room's edge is: 1 broke it into uneven clumps; 0 fades evenly all
// the way round (the dots still dissolve one by one, so it stays soft).
const RIM_WOBBLE = 0;
const MAT_RAMPS = Object.values(MATERIALS)
  .sort((a, b) => a[0] - b[0])
  .map(([id, stops]) =>
    id === 10 // PLASTER
      ? ramp(stops).map((c) => c.map((v) => Math.round(9 + (v - 9) * WALL_OPACITY)) as RGB)
      : ramp(stops),
  );
const MAT_BASE = WATER_BASE + LEVELS; // material m's shades start at MAT_BASE + (m - 1) * LEVELS
THEMES.dark.palette.push(...MAT_RAMPS.flat());
// Light mode (trial): the same colours, printed as ink on paper. A level is how much ink, so each
// ramp runs the other way: palest (its own light shade washed towards the paper) at no ink, its
// deep colour at full ink, never quite reaching black.
// (While light mode was off, its material shades were just its greens again:
// THEMES.light.palette.push(...MAT_RAMPS.flatMap(() => ramp(LIGHT_STOPS)));)
const LIGHT_MAT = { pale: 0.2, deep: 0.12 }; // how far the no-ink end is washed to paper; how deep the full-ink end goes on the dark ramp (0 its black) (were 0.35, 0.18)
const PAPER: RGB = [244, 243, 238];
// Colours light mode paints differently from the night (by material id): the walls a soft grey
// (the sage read grey-green on paper), and the wood a richer, warmer brown (the taupe printed pale and dull).
const LIGHT_ONLY: Record<number, [number, RGB][]> = {
  // walls, soft grey: [[0, [6, 6, 6]], [0.25, [40, 40, 39]], [0.5, [104, 104, 102]], [0.75, [170, 170, 167]], [1, [226, 226, 223]]]
  // walls, pale yellow: [[0, [8, 7, 3]], [0.25, [52, 46, 22]], [0.5, [138, 122, 62]], [0.75, [214, 196, 128]], [1, [250, 240, 196]]]
  // walls, very light green-yellow: [[0, [8, 8, 4]], [0.25, [60, 64, 34]], [0.5, [162, 170, 108]], [0.75, [222, 230, 172]], [1, [248, 251, 224]]]
  // walls, soft pale peach: [[0, [9, 6, 5]], [0.25, [66, 44, 34]], [0.5, [176, 128, 104]], [0.75, [236, 196, 172]], [1, [252, 236, 224]]]
  // walls, soft lavender: [[0, [7, 6, 9]], [0.25, [50, 44, 66]], [0.5, [138, 126, 170]], [0.75, [208, 198, 232]], [1, [244, 240, 252]]]
  10: [[0, [5, 8, 7]], [0.25, [36, 62, 52]], [0.5, [104, 168, 144]], [0.75, [184, 228, 210]], [1, [236, 250, 244]]], // walls: a pale mint
  1: [[0, [6, 3, 2]], [0.25, [34, 19, 11]], [0.5, [86, 52, 31]], [0.75, [152, 102, 66]], [1, [222, 186, 150]]], // wood: warm walnut
};
const LIGHT_MAT_RAMPS = Object.values(MATERIALS)
  .sort((a, b) => a[0] - b[0])
  .map(([id, base]) => {
    const stops = LIGHT_ONLY[id] ?? base;
    const r = ramp(stops);
    return r.map((_, k) => {
      const t = k / (LEVELS - 1); // ink
      const at = (1 - t) * (1 - LIGHT_MAT.deep) + LIGHT_MAT.deep; // where on the dark ramp
      const c = r[Math.round(at * (LEVELS - 1))];
      const wash = LIGHT_MAT.pale * (1 - t) * (1 - t);
      return c.map((v, i) => Math.round(v + (PAPER[i] - v) * wash)) as RGB;
    });
  });
// Monochrome light mode: the whole room in the pond's greens, the water too, on paper (only the
// koi keep their colours, as in the pond). false prints each thing in its own colour.
const LIGHT_MONO = true;
if (LIGHT_MONO) THEMES.light.palette.splice(WATER_BASE, LEVELS, ...ramp(LIGHT_STOPS)); // the water's shades
THEMES.light.palette.push(...(LIGHT_MONO ? MAT_RAMPS.flatMap(() => ramp(LIGHT_STOPS)) : LIGHT_MAT_RAMPS.flat()));

// See-through water: what lies under the surface keeps its own colour, tinted towards the water's
// teal, its detail only a little softened, and its outlines still showing, so furniture carries on
// below the waterline instead of being cut off there.
// tint: how far each colour is pulled towards the water's (0 clear, 1 all water); keep: how much of
// the floor's light and shade survives (it was 0.62); blur: how soft it goes (1 as before);
// edges: how dark the outlines under the water print (1 none).
const WATER_SEE = { tint: 0.65, /* the emerald shows through (was 0.45, 0.3) */ /* the site's again (0.65, for the inspo's turquoise, read dull) */ keep: 0.7, blur: 0.45, edges: 0.75 }; // (keep was 0.8: the water a little dimmer now; tint was 0.68, then 0.45: the water now more see-through)
// Where the surface meets a piece of furniture: the part of its side below the surface is seen
// through the water too, and a bright line of water runs round it at the surface, so you can tell
// how deep it stands. light: how much brighter that line is.
// width: how many dots of water, out from the furniture and walls, that line takes.
// sides: also tint the part of each furniture side below the surface (off: its edge is worked out
// dot by dot from the sides' heights and comes out stepped rather than straight).
const WATERLINE = { light: 0.16, width: 1.2, sides: false };
const WET_BASE = MAT_BASE + MAT_RAMPS.length * LEVELS; // material m under the water: WET_BASE + m * LEVELS
{
  const water = ramp(WATER_STOPS);
  const mix = (r: RGB[]) => r.map((c, k) => c.map((v, i) => Math.round(v + (water[k][i] - v) * WATER_SEE.tint)) as RGB);
  THEMES.dark.palette.push(...mix(ramp(STOPS)), ...MAT_RAMPS.flatMap(mix));
  // Light mode (trial): under the water each colour is tinted towards the water's aqua.
  // (It was all aqua: THEMES.light.palette.push(...[ramp(STOPS), ...MAT_RAMPS].flatMap(() => ramp(LIGHT_WATER_STOPS)));)
  const aqua = ramp(LIGHT_WATER_STOPS);
  const mixL = (r: RGB[]) => r.map((c, k) => c.map((v, i) => Math.round(v + (aqua[k][i] - v) * WATER_SEE.tint)) as RGB);
  if (LIGHT_MONO) THEMES.light.palette.push(...[ramp(STOPS), ...MAT_RAMPS].flatMap(() => ramp(LIGHT_STOPS)));
  else THEMES.light.palette.push(...mixL(ramp(LIGHT_STOPS)), ...LIGHT_MAT_RAMPS.flatMap(mixL));
}
// The clickable pieces' glow (see HALO): an off-white of its own, warm rather than the colour of
// whatever it falls on. Its shades start at GLOW_BASE.
const GLOW_STOPS: [number, RGB][] = [
  [0, [6, 6, 5]],
  [0.25, [44, 43, 40]],
  [0.5, [118, 115, 108]],
  [0.75, [190, 186, 176]],
  [1, [240, 236, 224]],
];
const GLOW_BASE = WET_BASE + (1 + MAT_RAMPS.length) * LEVELS;
THEMES.dark.palette.push(...ramp(GLOW_STOPS));
THEMES.light.palette.push(...ramp(GLOW_STOPS));

// ===== A softer, dreamier look for the night room: pastel stipple with a soft edge =====
// STIPPLE: round dots that each lean a little warm or cool and shimmer slowly, like pointillist
// paint, instead of an even square grid in one ramp. SOFT_EDGE: the room fades out under a soft
// mask (globals.css) rather than breaking up into scattered dots. Both are night-only.
// const STIPPLE = { on: true, tint: 0.3, tick: 0.45 }; // tint (was 0.16): how far a dot leans warm or cool; tick: seconds between shimmers
// Now each dot takes on one of the inspo's bright pastels (pink, lavender, peach, mint, sky),
// as bright as the shade under it, so the dark stays dark and the lit parts sparkle in colour.
// mix: how far a dot goes to its pastel; size: dot radius in cells (was 0.32).
const STIPPLE = {
  on: true,
  mix: 0.8, // was 0.5
  lift: 1.8, // how much brighter than its shade a dot's pastel shines (was 1.25)
  tick: 0.45,
  size: 0.5, // was 0.42
  gap: 0.72, // how much of a dot's colour fills the space round it (was 0.12, a dark border)
  scatter: 0.35, // how much dots stray into the next patch's colour
  // In order round the patches: pink, lavender, sky, mint, peach. (Was pink, lavender, peach, mint, sky.)
  hues: [[255, 140, 200], [185, 150, 255], [130, 195, 255], [140, 240, 200], [255, 185, 135]] as RGB[],
};
const SOFT_EDGE = true;
// PASTEL: the night palette lifted towards pastel, a little lighter and more coloured in its
// light half, so the room reads soft and hazy. (0 leaves the palette as it was.)
// const PASTEL = { lift: 0.22, sat: 1.25 };
// const PASTEL = { lift: 0.34, sat: 1.5 };
// const PASTEL = { lift: 0.45, sat: 1.6 };
// const PASTEL = { lift: 0.25, sat: 2 };
// const PASTEL = { lift: 0.32, sat: 2 };
// const PASTEL = { lift: 0.32, sat: 2 }; // the site's again (was lift 0.14, sat 1.7: dull)
// The ramps are now sampled straight from image 5, so they're used almost as they are: lifting
// towards white faded them and doubling the colour shifted their hues.
const PASTEL = { lift: 0, sat: 1.1 };
// const PASTEL = { lift: 0.14, sat: 1.7 }; // less lift: deep darks and bright lights, for contrast, as in the night inspo // bright and saturated, each thing in its own colour and more coloured, after the inspo
{
  const pastel = ([r, g, b]: RGB): RGB => {
    const mx = Math.max(r, g, b);
    const mn = Math.min(r, g, b);
    const l = (mx + mn) / 510;
    const mean = (r + g + b) / 3;
    // More colour: push each channel away from the grey, then lift the lighter colours towards a pale tint.
    return [r, g, b].map((c) => {
      const sat = mean + (c - mean) * PASTEL.sat;
      return Math.round(Math.max(0, Math.min(255, sat + (255 - sat) * PASTEL.lift * l)));
    }) as RGB;
  };
  THEMES.dark.palette = THEMES.dark.palette.map((c, k) => (k === 0 ? c : pastel(c)));
}
// LIGHT_PAINT: on the light page the room is the night room's colours washed onto the paper, like
// soft pastel crayon: the shadows lift to a dusty lilac instead of black, and everything pales a little.
const LIGHT_PAINT = true;
// const PAINT = { shadow: [96, 84, 112] as RGB, wash: 0.22 }; // first try: too grey and lilac
// shadow: what black becomes; wash: how far every colour pales towards the paper; sat: more colour;
// walls: the walls' opacity on paper (the night's WALL_OPACITY undone, then this instead).
// gamma: below 1 lifts the shadows and middles (the water was a dark navy), so the room reads light and airy.
// (Was { shadow: [62, 70, 58], wash: 0.08, sat: 1.35, walls: 0.6 } with no gamma: the water and shadows too dark.)
// water: everything under the water leans to a bright turquoise, by mix (it read slate blue).
// (Was shadow [52, 58, 56], wash 0.06, sat 1.25, gamma 0.68: too muted.)
// The flat, hazy try lifted the shadows to the inspo's averages and lost all depth:
// shadow [96, 104, 84], wash 0.02, sat 1.05, gamma 0.82, water [172, 216, 186] at mix 0.8, olive walls from [88, 102, 66] to [204, 214, 160].
// Now the night palette (already matched to the night inspo) almost as it is, lifted only a little:
// the light inspo is the same room with the same colours, on paper.
// const PAINT = { shadow: [30, 36, 28] as RGB, wash: 0, sat: 1.1, walls: 0.85, gamma: 0.88, water: [70, 205, 215] as RGB, mix: 0, bed: [226, 172, 184] as RGB, olive: [[0, [30, 40, 22]], [0.35, [66, 84, 46]], [0.65, [112, 134, 80]], [1, [200, 216, 156]]] as [number, RGB][] };
// Now the night's painting palette on paper: soft viridian walls, a periwinkle duvet, shadows a deep green.
// const PAINT = { shadow: [28, 44, 40] as RGB, wash: 0, sat: 1.1, walls: 0.85, gamma: 0.85, water: [70, 205, 215] as RGB, mix: 0, bed: [168, 182, 236] as RGB, olive: [[0, [40, 72, 60]], [0.35, [82, 128, 106]], [0.65, [136, 182, 154]], [1, [214, 238, 222]]] as [number, RGB][] }; // (read faded: the same colours as night, lifted)
// Now a daylight palette of its own, saturated: sage-olive walls (the logo's green), vivid turquoise
// water, a coral-rose duvet, and shadows kept deep so nothing washes out.
const PAINT = { shadow: [18, 30, 22] as RGB, wash: 0, sat: 1.6, walls: 0.9, gamma: 0.95, water: [30, 196, 206] as RGB, mix: 0.35, bed: [240, 132, 140] as RGB, olive: [[0, [48, 68, 26]], [0.35, [94, 124, 52]], [0.65, [150, 180, 92]], [1, [230, 240, 186]]] as [number, RGB][] };
{
  const paper = THEMES.paint.background;
  const walls = MAT_BASE + (M.PLASTER - 1) * LEVELS;
  THEMES.paint.palette = THEMES.dark.palette.map((c, k) => {
    if (k === 0) return c;
    const wall = k >= walls && k < walls + LEVELS;
    const wet = (k >= WATER_BASE && k < WATER_BASE + LEVELS) || (k >= WET_BASE && k < GLOW_BASE);
    if (wet) {
      const l = Math.max(...c) / 255;
      c = c.map((v, i) => v + (PAINT.water[i] * Math.min(1, l * 1.3) - v) * PAINT.mix) as RGB;
    }
    if (wall) {
      // The night wall's brightness, read off the paper walls' own olive ramp.
      const l = Math.min(1, ((Math.max(...c) - 9) / WALL_OPACITY) * 0.6 / 255); // 0.6: kept deep, as the inspo's walls
      const o = PAINT.olive;
      const n = o.findIndex(([at]) => at >= l);
      const [a0, c0] = o[Math.max(0, n - 1)];
      const [a1, c1] = o[Math.max(0, n)];
      const f = a1 > a0 ? (l - a0) / (a1 - a0) : 0;
      return c0.map((v, i) => Math.round(v + (c1[i] - v) * f)) as RGB; // as it is: no lift or wash, so they stay deep
    }
    const slate = k >= MAT_BASE + (M.SLATE - 1) * LEVELS && k < MAT_BASE + M.SLATE * LEVELS;
    if (slate) {
      const l = Math.max(...c) / 255;
      c = c.map((v, i) => v + (PAINT.bed[i] * Math.min(1, l * 1.2) - v) * 0.75) as RGB; // (was 0.5)
    }
    const mean = (c[0] + c[1] + c[2]) / 3;
    return c.map((v, i) => {
      v = Math.max(0, Math.min(255, mean + (v - mean) * (wet ? 1 : PAINT.sat))); // the water keeps its soft teal
      v = 255 * Math.pow(v / 255, PAINT.gamma);
      const lifted = PAINT.shadow[i] + v * (1 - PAINT.shadow[i] / 255);
      return Math.round(lifted + (paper[i] - lifted) * PAINT.wash);
    }) as RGB;
  });
}
// The colours books, notes and records come in.
const SPINES = [M.ROSE, M.LINEN, M.MUSTARD, M.CREAM, 0, M.TERRA];
const spine = (n: number) => SPINES[Math.floor(hash(n, 15) * SPINES.length) % SPINES.length];
/** The theme the page is showing, from the class ThemeProvider puts on <html>. */
// const pageTheme = (): Theme => (document.documentElement.classList.contains("light") ? "light" : "dark");
const pageTheme = (): Theme => (document.documentElement.classList.contains("light") ? (LIGHT_PAINT ? "paint" : "light") : "dark");

/** One square dot per level, S×S device pixels, with a thin gap around it. Level 0 is off. */
function buildSprites(S: number, theme: Theme) {
  const { palette: base, background: BACKGROUND } = THEMES[theme];
  // With the stipple (night only), each shade comes as it is and in each
  // STIPPLE pastel; sprite k + v * base.length is variant v of shade k.
  const lean = (d: RGB) => (c: RGB) => c.map((v, i) => Math.round(Math.max(0, Math.min(255, v + d[i] * 0.3 * (0.3 + v / 255))))) as RGB; // the old warm/cool lean
  const stipple = STIPPLE.on && theme !== "light";
  // const palette = stipple ? [...base, ...base.map(lean([60, 18, -40])), ...base.map(lean([-36, 10, 60]))] : base;
  void lean;
  // Each pastel, scaled to the shade's brightness and a little brighter, mixed into the shade.
  const tintTo = (h: RGB) => (c: RGB) => {
    const l = Math.min(1, (Math.max(...c) / 255) * STIPPLE.lift);
    return c.map((v, i) => Math.round(v + (h[i] * l - v) * STIPPLE.mix)) as RGB;
  };
  // const palette = stipple ? [...base, ...STIPPLE.hues.flatMap((h) => base.map(tintTo(h)))] : base;
  void tintTo;
  const palette = base; // each thing keeps its own colour (the pastel patches were removed)
  return palette.map((col, k) => {
    const sprite = new Uint32Array(S * S);
    const pack = (r: number, g: number, b: number) => ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
    // if (k % base.length === 0) return sprite.fill(pack(...BACKGROUND));
    // Off dots: see-through at night, so the haze behind the room shows where the fade thins it
    // (an opaque dark here drew a black outline round the room); the page colour on paper.
    if (k % base.length === 0) return theme !== "light" ? sprite.fill(0) : sprite.fill(pack(...BACKGROUND));
    // The border round each dot: at night a faint tint of the dot over the dark page, as in the
    // pond; on paper the dot washed most of the way to the paper, so the grid reads as a fine pale mesh.
    const gap =
      theme === "light"
        ? col.map((c, i) => Math.round(c + (BACKGROUND[i] - c) * LIGHT_BORDER))
        : stipple
          ? col.map((c, i) => BACKGROUND[i] + (c - BACKGROUND[i]) * (theme === "paint" ? 1 : STIPPLE.gap)) /* on paper no gap: the paper showing between dots washed the whole room out */ // no dark border: the dots run into each other, as in the inspo
          : col.map((c, i) => BACKGROUND[i] + (c - BACKGROUND[i]) * 0.12); // the border: a faint tint of the dot's green, as in the pond
    // A gap of 0.36 cell round each dot, heavier than the pond's 0.1.
    // On paper the gaps show the paper, so a wide one washes the colour out like lowered opacity:
    // light mode uses the pond's thin gap (0.1 cell) and prints solid.
    const half = S * (theme === "light" ? 0.45 : STIPPLE.size); // night was 0.32
    const SS = 4;
    for (let py = 0; py < S; py++) {
      for (let px = 0; px < S; px++) {
        let cover = 0;
        for (let sy = 0; sy < SS; sy++) {
          for (let sx = 0; sx < SS; sx++) {
            const ox = px + (sx + 0.5) / SS - S / 2;
            const oy = py + (sy + 0.5) / SS - S / 2;
            // Round dots for the stipple; square ones otherwise.
            if (stipple ? ox * ox + oy * oy <= half * half * 1.3 : Math.abs(ox) <= half && Math.abs(oy) <= half) cover++;
          }
        }
        cover /= SS * SS;
        sprite[py * S + px] = pack(
          Math.round(gap[0] + (col[0] - gap[0]) * cover),
          Math.round(gap[1] + (col[1] - gap[1]) * cover),
          Math.round(gap[2] + (col[2] - gap[2]) * cover),
        );
      }
    }
    return sprite;
  });
}

function hash(a: number, b: number) {
  const h = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return h - Math.floor(h);
}

/** Smooth random hills, one per `size` cells, for blotchy, uneven patterns. */
function valueNoise(x: number, y: number, size: number, seed: number) {
  const gx = x / size;
  const gy = y / size;
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const fx = gx - x0;
  const fy = gy - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const h = (a: number, b: number) => hash(a + seed * 17.3, b - seed * 9.1);
  const top = h(x0, y0) + (h(x0 + 1, y0) - h(x0, y0)) * sx;
  const bottom = h(x0, y0 + 1) + (h(x0 + 1, y0 + 1) - h(x0, y0 + 1)) * sx;
  return top + (bottom - top) * sy;
}

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// --- The rim: a rounded rectangle that dissolves, as on the pond ---

const CORNER = 0.28; // corner radius, as a share of the shorter side (was 0.36, rounder)
const FADE = 0.25; // how far in from the outline the picture starts to dissolve, as a share of the shorter side

// --- The lens: a gentle barrel bulge, so straight walls bow outwards towards the edges ---

// Each dot looks this far out from the middle, as a share of where it sits: under 1 in the
// middle (things there swell a little) and over 1 towards the edges (things there are squeezed).
// LENS_MID + LENS_EDGE is the factor halfway out to the sides.
// On phones (narrower than PHONE_W CSS px) the screen shows PHONE_SPAN room units across: the floor
// (62 wide) and the furniture along both walls, with the walls cut. The rim dissolves over a
// narrower band there (FADE_PHONE), so it doesn't eat into the furniture at the sides.
const PHONE_W = 640;
const PHONE_SPAN = 92; // (was 80, which clipped the furniture standing against the walls)
const FADE_PHONE = 0.1;
const LENS_MID = 1.05; // a slight zoom out, so the room fills the page with just its rim dissolving (was 1.2, which left wide margins above and below)
const LENS_EDGE = 0; // none: straight walls and edges stay straight and crisp
// The room is drawn offscreen at this many pixels per dot, so the warp has detail to sample.
const DETAIL = 2; // a whole number, so every dot samples the same spacing and lines keep an even width
// Outside ground drawn beyond the room's edges, as a share of its width, for the zoomed-out lens to see.
const MARGIN = 0.25;

function edgeDistance(x: number, y: number, W: number, H: number) {
  const r = CORNER * Math.min(W, H);
  const qx = Math.abs(x - W / 2) - (W / 2 - r);
  const qy = Math.abs(y - H / 2) - (H / 2 - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

// --- The room, in its own units: 114 across, 152 down, heights 0 (floor) to 1 (top of the walls).
// A long room, the window in the short wall at the top and the door at the bottom. ---

const VW = 114;
const VH = 152;
const ASPECT = VW / VH;
const C = { x: 57, y: 76 }; // straight below the eye
// How tall the walls stand, in the furniture's height units. Everything hung on the walls (window,
// curtains, posters, fairy lights) is placed as a share of this, so it rises with them.
const WALL_H = 1.75;
// The night walls' depth: their light at the foot and at the top rim, and how dark the corner seams go.
const WALL_DEPTH = { foot: 0.32, top: 1.25, seam: 0.55 };
// The room is flooded: still water a little below the top of the bed frame, with five koi in it.
const WATER_H = 0.14;
const WATER_EDGE = 1.3; // in room units: how wide the band is where the water's edge breaks up into dots
/** How soft the floor looks through the water: the blur reach, in room units. */
// The caustic honeycomb, as in the pond: cell size and warp in room units.
const CAUSTIC_CELL = 12;
const CAUSTIC_WARP = CAUSTIC_CELL * 0.22;
const CAUSTIC_WARP_F = (Math.PI * 2) / (CAUSTIC_CELL * 1.6);
const CGW = Math.ceil(VW / CAUSTIC_CELL) + 3;
const CGH = Math.ceil(220 / CAUSTIC_CELL) + 3;
const BLUR = 2.6;
const FISH_H = 0.07; // the depth the koi swim at
const KOI_LEN = 15;
// The koi's shadows: how far they fall from the fish (in room units, down and to the right, as in
// the pond), and how dark they are at night and on paper (0 none, 1 black / full ink).
const KOI_SHADOW = { x: 0, y: 3.4, dark: 0.92, light: 0.65 }; // straight below each fish, with the sun (was x 3, y 4.4)
// Where the koi can't go: everything standing on the floor that comes up out of the water.
const BED_DY = 0; // how far the bed has moved down the east wall (29 swaps it with the record cabinet)
// Each with how high it stands: seen from above, a taller piece's top leans out over the floor
// around it, and the koi mustn't swim into that shadowed space either, so it walls them off too.
const OBSTACLE_PIECES: [x0: number, y0: number, x1: number, y1: number, h: number][] = [
  [70, 34 + BED_DY, 88, 72 + BED_DY, 0.24], // bed
  [26, 73, 34, 81, 0.44], // nightstand and lamp
  [26, 84, 32, 108, 0.74], // bookshelf
  [46, 113, 53, 120, 0.55], // plant
  [26, 33, 44, 62, 0.62], // desk, its shelf and monitor
  [46.5, 45.5, 55.5, 52.5, 0.47], // desk chair
  [80, 78, 88, 102, 0.3], // record cabinet
];
// The footprints the waterline runs round: every piece standing in the water except the chair,
// whose seat is clear of it (only its thin legs go in).
const WATERLINE_PIECES = OBSTACLE_PIECES.filter((_, k) => k !== 5);
let OBSTACLES: [number, number, number, number][] | null = null;
/** The ground each piece takes up for the koi: its footprint, out to where its top leans over. */
function obstacles() {
  if (OBSTACLES) return OBSTACLES;
  const m0 = 1 + FISH_H * LENS;
  OBSTACLES = OBSTACLE_PIECES.map(([x0, y0, x1, y1, h]) => {
    const k = (1 + h * LENS) / m0;
    const tx0 = C.x + (x0 - C.x) * k;
    const tx1 = C.x + (x1 - C.x) * k;
    const ty0 = C.y + (y0 - C.y) * k;
    const ty1 = C.y + (y1 - C.y) * k;
    return [Math.min(x0, tx0) - KOI_MARGIN, Math.min(y0, ty0) - KOI_MARGIN, Math.max(x1, tx1) + KOI_MARGIN, Math.max(y1, ty1) + KOI_MARGIN];
  });
  return OBSTACLES;
}
const KOI_MARGIN = 1; // a little clear water kept round every piece
/** How far (x, y) is from the nearest wall or piece of furniture; negative inside one. */
function clearance(x: number, y: number) {
  let d = Math.min(x - FLOOR.x0, FLOOR.x1 - x, y - FLOOR.y0, FLOOR.y1 - y);
  for (const [x0, y0, x1, y1] of obstacles()) {
    const dx = Math.max(x0 - x, x - x1);
    const dy = Math.max(y0 - y, y - y1);
    const out = dx > 0 && dy > 0 ? Math.hypot(dx, dy) : Math.max(dx, dy);
    d = Math.min(d, out);
  }
  return d;
}
// The parts of the room that open onto the site. Each has the area that lights up on hover (in
// room units, for surfaces above `minH`) and the boxes the pointer is tested against, each at the
// height it sits at, since the lens shifts taller things outwards.
export type SpotId = "work" | "music" | "visitors" | "theme" | "about";
// const CELL_PX = 2; // CSS pixels per dot (the pond's are 4; was 2.4)
const CELL_PX = 3; // CSS pixels per dot: bigger dots (was 2)
// Glitter: the share of dots that twinkle at once along a hoverable piece's edges, inside it, and
// on the rest of the furniture; how bright a glint is; and how many times a second they move on.
// const GLITTER = { edge: 0.07, inside: 0.004, other: 0.0015, desk: 0.65, strength: 0.42, rate: 5 };
const GLITTER = { edge: 0.03, inside: 0.0015, other: 0.0006, desk: 0.65, strength: 0.25, rate: 5 }; // less glitter: fewer glints, and fainter // desk: its share, since its many edges glint more
const HOVER_WALL = { light: 0.12, reach: 4 }; // the light on the wall round a hovered piece: how bright, how far (room units)
const HOVER_LEVEL = 0.16; // the brightness every hovered piece settles to, so its label stands out the same way
// How bright the night room is overall: a gain on everything, and a small lift for the shadows.
const EXPOSURE = 1.16;
const EXPOSURE_LIFT = 0.025;
const WALL_BRIGHT = 1; // (tried 1.15 and 1.3; opacity is WALL_OPACITY now) the walls' brightness overall: scales every shade of them alike, so their dark-to-light run keeps its shape
const SUN_BRIGHT = 1.6; // how bright the window's light falls on the floor and water (1 as it was, then 1.3, 1.6, 1.9)
const CLICK_LIFT = 0.28; // how much brighter the pieces you can click sit at rest, against the rest of the furniture
const DOOR_REST = 0.36; // how much the door is lifted out of the dark rim at rest, at night
const IDLE_GLOW = 0.55; // how much a clickable part glows when not hovered (1 when it is)
// (Tried and taken out: a pulse going round the clickable parts, and a tour lighting each in turn on load.)
// // The slow pulse that goes round the clickable parts at rest: one full round every `period`
// // seconds, each part brightening for `share` of it, by up to `lift` of its resting glow.
// const PULSE = { period: 8, share: 0.22, lift: 0.7 };
// // The tour when the room first shows: each part that opens something lights up in turn with its
// // label, starting after `delay` ms and holding each for `each` ms. Moving the pointer ends it.
// const INTRO = { delay: 1600, each: 1300 }; // (delay was 900, which lit the desk while the page was still fading in)
// A soft light spilling round each part you can click, onto the floor, the water and the wall
// behind it, so they stand out as lit at rest: `light` at its edge, falling off over `reach` room units.
const HALO = { on: false, light: 0.2, reach: 1.6, white: 0.5, up: 30, floor: 0.4 }; // off: tried and taken out // (then light 0.35, reach 2, white 0.8) // (was light 0.6, reach 3, white 1.3 then 0.9, floor 0.55 then 0.4: too strong once the water was dimmed) // floor: the dimmest the glow's off-white dots go // white: how many of the glow's dots are off-white, at its edge; up: how fast it fades up the wall above the piece // (light 0.16, reach 2.2 barely showed)
type HitBox = [h: number, x0: number, y0: number, x1: number, y1: number];
const SPOTS: { id: SpotId; zone: { x0: number; y0: number; x1: number; y1: number }; minH: number; hit: HitBox[] }[] = [
  // The desk corner: desk top, the monitor on it and the chair pulled up to it.
  { id: "work", zone: { x0: 26, y0: 33, x1: 56, y1: 62 }, minH: 0.15, hit: [[0.5, 26, 38, 31.5, 56], [0.34, 26, 33, 44, 62], [0.2, 46.5, 45.5, 55.5, 52.5]] },
  // The bookshelf: opens the about page (tested at a ladder of heights up its tall front).
  { id: "about", zone: { x0: 26, y0: 84, x1: 33, y1: 108 }, minH: 0.03, hit: Array.from({ length: 6 }, (_, k) => [0.04 + k * 0.14, 26, 84, 32.6, 108] as HitBox) },
  // The low cabinet with the record player and the records.
  { id: "music", zone: { x0: 80, y0: 78, x1: 88, y1: 102 }, minH: 0.15, hit: [[0.3, 80, 78, 88, 102]] },
  // The bedside lamp on the nightstand: switches the site between dark and light.
  { id: "theme", zone: { x0: 26, y0: 73, x1: 34, y1: 81 }, minH: 0.15, hit: [[0.44, 26.6, 73.4, 31.4, 78.2], [0.3, 26, 73, 34, 81]] },
  // The door, closed in the south wall.
  // (Tested at a ladder of heights, so the whole door answers, from its foot to the top of its frame.)
  { id: "visitors", zone: { x0: 60, y0: 118, x1: 80, y1: 122 }, minH: 0.15, hit: Array.from({ length: 13 }, (_, k) => [k * 0.14, 60.5, 117.5, 79.5, 122.5] as HitBox) },
];
const LENS = 0.4; // how much a point grows away from the middle per unit of height
const FLOOR = { x0: 26, y0: 32, x1: 88, y1: 120 };
const WIN = { x0: 39, x1: 75, h0: 0.3, h1: 0.88 };
const SLAT = 0.05; // blind slat spacing, in height
// Where a ray of sun moves, across the floor, for each unit it drops. The sun stands straight out
// in front of the window and a little higher, so shadows fall straight back from it, evenly to both
// sides, and a bit shorter. (Was { dx: 7, dy: 64 }, slanting right; then dx -7, slanting left.)
// spread: the light fans out as it comes in, so the sunlit patch on the floor widens away from
// the window into a trapezium (0 keeps it a rectangle), and shadows fan out from the window too.
const SUN = { dx: 0, dy: 50, spread: 0.7 };
const WIN_MID = (WIN.x0 + WIN.x1) / 2;
/** Where a ray leaving the window at x = xw lands across the room after dropping `drop` (a share of the wall). */
const sunOut = (xw: number, drop: number) => xw + drop * SUN.dx + drop * SUN.spread * (xw - WIN_MID);
/** And back: which point of the window a ray landing at x = fx after dropping `drop` came from. */
const sunBack = (fx: number, drop: number) => WIN_MID + (fx - drop * SUN.dx - WIN_MID) / (1 + drop * SUN.spread);
const DOOR = { x0: 62, x1: 78 };
// The desk and bed swapped walls: everything is drawn where it was first laid out and moved
// into place (mirrored across the room).
const SWAP = { mirror: true, y0: 0, k: 1 };
const BED_MOVE = { mirror: true, y0: 34, k: 1, dy: BED_DY };
// The record cabinet (and the backpack by it) moved down the east wall, leaving a gap below the bed.
const CABINET_MOVE = { mirror: false, y0: 0, k: 1, dy: 12 };
const POSTER_MOVE = { mirror: true, y0: 0, k: 1, dy: BED_DY }; // the posters stay over the bed
const FRAME = { depth: 0.9, width: 1 }; // the door frame: how far it stands out from the wall, and how wide its posts are
const JAMB = 1.4; // how thick the south wall is at the doorway
const HALL = 6; // how far the dark hall runs back beyond it
// In light mode the door fades out down the page, between these heights in the picture (room units).
const DOOR_FADE = { from: 116, to: 162, ragged: 5 };

const project = (x: number, y: number, h: number): [number, number] => {
  const m = 1 + h * LENS;
  return [C.x + (x - C.x) * m, C.y + (y - C.y) * m];
};

/** How far each curtain is drawn across the window at time t, as they stir in the draught. */
function curtains(t: number) {
  return { left: 3.2 + Math.sin(t * 0.45) * 0.9, right: 2.6 + Math.sin(t * 0.37 + 2) * 0.9 };
}

/** Convex hull of some points, for the outline of a shadow. */
function hull(pts: [number, number][]) {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: [number, number][] = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper: [number, number][] = [];
  for (const q of p.reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

type Box = {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  h0?: number;
  h1: number;
  top: number;
  side?: number;
  shadow?: boolean;
  detail?: () => void; // drawn on the top face, in floor units
};

// Dust in the beam: each mote drifts down a ray from somewhere in the window.
const MOTES = (() => {
  const r = mulberry32(9);
  return Array.from({ length: 70 }, () => ({
    xw: WIN.x0 + 4 + r() * (WIN.x1 - WIN.x0 - 8),
    hw: WIN.h0 + r() * (WIN.h1 - WIN.h0),
    at: r(),
    speed: 0.006 + r() * 0.012,
    wob: r() * Math.PI * 2,
  }));
})();

/** s: pixels per room unit; pad: pixels of outside ground drawn beyond the room's edges. */
function drawRoom(
  ctx: CanvasRenderingContext2D,
  sh: CanvasRenderingContext2D,
  hm: CanvasRenderingContext2D,
  s: number,
  pad: number,
  t: number,
) {
  // --- paint helpers ---
  const code = (h: number) => Math.round(1 + Math.max(0, h) * 200);
  // The material being painted (see MATERIALS), carried in the blue channel: 8 per material below
  // 128, and 128 + 8 per material for things that glow (255 is a green glow).
  let mat = 0;
  /** lum: how pale; h: the height the sun sees, or null where it can't reach; glow: gives off light. */
  const paint = (lum: number, h: number | null, glow = false) =>
    `rgb(${Math.round(Math.max(0, Math.min(1, lum)) * 255)},${h === null ? 0 : code(h)},${glow ? (mat ? 128 + mat * 8 : 255) : mat * 8})`;
  // const INK = paint(0.05, null); // outlines now take the colour of the piece (see quad)
  /** Ink on whatever horizontal plane is being drawn, so it keeps that plane's height. */
  const ink = () => paint(0.05, planeH);
  /** The height map (hm): walls and the sides of things record their height there, red = h / 2,
   * and furniture marks itself in green, so it can be told from the walls. */
  let marking = false;
  const hpaint = (h: number) => `rgb(${Math.round(Math.max(0, Math.min(1, h / 2)) * 255)},${marking ? 255 : 0},0)`;

  const flat = () => ctx.setTransform(s, 0, 0, s, pad, pad);
  let planeH = 0;
  // Some pieces are drawn where they were first laid out and moved into place on the way:
  // mirrored across the room (east wall to west) and/or squashed along y about y0 by k.
  let XF: { mirror: boolean; y0: number; k: number; dy?: number } | null = null;
  const mapX = (x: number) => (XF?.mirror ? FLOOR.x0 + FLOOR.x1 - x : x);
  const mapY = (y: number) => (XF ? XF.y0 + (y - XF.y0) * XF.k + (XF.dy ?? 0) : y);
  /** Draw in floor units on the horizontal plane at height h. */
  const plane = (h: number) => {
    planeH = h;
    const m = 1 + h * LENS;
    const sx = XF?.mirror ? -1 : 1;
    const ax = XF?.mirror ? FLOOR.x0 + FLOOR.x1 : 0;
    const k = XF?.k ?? 1;
    const ay = XF ? XF.y0 * (1 - k) + (XF.dy ?? 0) : 0;
    ctx.setTransform(s * m * sx, 0, 0, s * m * k, pad + s * (C.x + (ax - C.x) * m), pad + s * (C.y + (ay - C.y) * m));
  };

  const quad = (raw: [number, number, number][], fill: string, outline = true, lw = 0.22) => {
    const pts = raw.map(([x, y, h]) => [mapX(x), mapY(y), h] as [number, number, number]);
    flat();
    ctx.beginPath();
    pts.forEach(([x, y, h], i) => {
      const [px, py] = project(x, y, h);
      if (i) ctx.lineTo(px, py);
      else ctx.moveTo(px, py);
    });
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    if (outline) {
      ctx.strokeStyle = paint(0.05, null); // ink in the piece's own colour
      ctx.lineWidth = lw;
      ctx.stroke();
    }
    // The same shape in the height map, graded from its bottom edge to its top.
    hm.setTransform(s, 0, 0, s, pad, pad);
    hm.beginPath();
    const proj = pts.map(([x, y, h]) => project(x, y, h));
    proj.forEach(([px, py], i) => (i ? hm.lineTo(px, py) : hm.moveTo(px, py)));
    hm.closePath();
    const hs = pts.map((q) => q[2]);
    const lo = Math.min(...hs);
    const hi = Math.max(...hs);
    let style: string | CanvasGradient = hpaint(lo);
    if (hi - lo > 1e-4) {
      const mean = (want: number) => {
        const sel = proj.filter((_, i) => Math.abs(hs[i] - want) < 1e-4);
        return [sel.reduce((a, q) => a + q[0], 0) / sel.length, sel.reduce((a, q) => a + q[1], 0) / sel.length];
      };
      const [ax, ay] = mean(lo);
      const [bx, by] = mean(hi);
      const g = hm.createLinearGradient(ax, ay, bx, by);
      g.addColorStop(0, hpaint(lo));
      g.addColorStop(1, hpaint(hi));
      style = g;
    }
    hm.fillStyle = style;
    hm.fill();
    if (outline) {
      hm.strokeStyle = style;
      hm.lineWidth = lw;
      hm.stroke();
    }
  };
  /** A flat rectangle on a wall: along x at y (north/south walls) or along y at x (east/west). */
  const wallRect = (wall: "n" | "s" | "e" | "w", a0: number, a1: number, h0: number, h1: number, fill: string, outline = true) => {
    const at = { n: FLOOR.y0, s: FLOOR.y1, w: FLOOR.x0, e: FLOOR.x1 }[wall];
    const pt = (a: number, h: number): [number, number, number] =>
      wall === "n" || wall === "s" ? [a, at, h * WALL_H] : [at, a, h * WALL_H];
    quad([pt(a0, h0), pt(a1, h0), pt(a1, h1), pt(a0, h1)], fill, outline);
  };

  const rect = (x: number, y: number, w: number, h: number, lum: number, glow = false) => {
    ctx.fillStyle = paint(lum, planeH, glow);
    ctx.fillRect(x, y, w, h);
  };
  const oval = (x: number, y: number, rx: number, ry: number, a: number, lum: number, glow = false) => {
    ctx.fillStyle = paint(lum, planeH, glow);
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, a, 0, Math.PI * 2);
    ctx.fill();
  };
  const line = (x0: number, y0: number, x1: number, y1: number, w: number, lum: number | null) => {
    ctx.strokeStyle = lum === null ? ink() : paint(lum, planeH);
    ctx.lineWidth = w;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  };
  const outline = (x: number, y: number, w: number, h: number, lw = 0.25) => {
    ctx.strokeStyle = ink();
    ctx.lineWidth = lw;
    ctx.strokeRect(x, y, w, h);
  };

  /** A shadow on the floor from something standing at (x0..x1, y0..y1) up to height h. */
  const castShadow = (ax0: number, ay0: number, ax1: number, ay1: number, h: number) => {
    const [x0, x1] = [mapX(ax0), mapX(ax1)].sort((a, b) => a - b);
    const [y0, y1] = [mapY(ay0), mapY(ay1)].sort((a, b) => a - b);
    const corners: [number, number][] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    // Each corner's shadow runs on along the ray that reaches it, fanning out from the window.
    const along = (x: number, y: number) => {
      const xw = sunBack(x, Math.max(0, y - FLOOR.y0) / SUN.dy);
      return SUN.dx + SUN.spread * (xw - WIN_MID); // sideways, per unit of drop
    };
    const pts = hull([...corners, ...corners.map(([x, y]) => [x + (h / WALL_H) * along(x, y), y + (h / WALL_H) * SUN.dy] as [number, number])]);
    sh.setTransform(s, 0, 0, s, pad, pad);
    sh.fillStyle = "#fff";
    sh.beginPath();
    pts.forEach(([x, y], i) => (i ? sh.lineTo(x, y) : sh.moveTo(x, y)));
    sh.fill();
  };

  /** A block of furniture: four sides, then the top face with whatever sits on it. */
  const box = (b: Box) => {
    const h0 = b.h0 ?? 0;
    const side = b.side ?? b.top * 0.62;
    const { x0, y0, x1, y1, h1 } = b;
    // The sides facing the middle show; the others end up under the top face. A side pressed flat
    // against a wall can't be seen at all, so it isn't drawn (the lens would throw it out across
    // the wall).
    // Pieces that stand up out of the water mark themselves, so the water never laps over their
    // sides; low things lying under the surface don't, and the water covers them.
    marking = h1 > WATER_H;
    if (y0 > FLOOR.y0) quad([[x0, y0, h0], [x1, y0, h0], [x1, y0, h1], [x0, y0, h1]], paint(side * 0.82, null));
    if (x1 < FLOOR.x1) quad([[x1, y0, h0], [x1, y1, h0], [x1, y1, h1], [x1, y0, h1]], paint(side * 0.9, null));
    if (y1 < FLOOR.y1) quad([[x0, y1, h0], [x1, y1, h0], [x1, y1, h1], [x0, y1, h1]], paint(side * 0.72, null));
    if (x0 > FLOOR.x0) quad([[x0, y0, h0], [x0, y1, h0], [x0, y1, h1], [x0, y0, h1]], paint(side, null));
    marking = false;
    plane(h1);
    rect(x0, y0, x1 - x0, y1 - y0, b.top);
    b.detail?.();
    outline(x0, y0, x1 - x0, y1 - y0, 0.28);
    flat();
    if (b.shadow !== false) castShadow(x0, y0, x1, y1, h1);
  };

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  sh.setTransform(1, 0, 0, 1, 0, 0);
  sh.clearRect(0, 0, sh.canvas.width, sh.canvas.height);
  hm.setTransform(1, 0, 0, 1, 0, 0);
  hm.clearRect(0, 0, hm.canvas.width, hm.canvas.height);
  ctx.lineJoin = "round";

  // ===== Outside: the walls' colour carries on past them and fades away into the dark =====
  // Rings drawn at the height of the wall tops, widest and darkest first, each a little paler,
  // ending just outside the walls at their own colour. The dithering smooths the steps away.
  plane(WALL_H);
  mat = M.PLASTER;
  const RINGS = 34;
  for (let k = RINGS; k >= 0; k--) {
    const d = k * 1.3;
    ctx.fillStyle = paint(0.5 * Math.exp(-k * 0.09), null);
    ctx.beginPath();
    ctx.roundRect(FLOOR.x0 - d, FLOOR.y0 - d, FLOOR.x1 - FLOOR.x0 + 2 * d, FLOOR.y1 - FLOOR.y0 + 2 * d, d * 0.9);
    ctx.fill();
  }
  flat();

  // ===== Walls =====
  const WALL = 0.92; // the walls' paleness (0.6 when they were green, 0.78 for the cream and grey)
  const MID = (WIN.x0 + WIN.x1) / 2;
  // North wall, with the window.
  mat = M.PLASTER;
  wallRect("n", FLOOR.x0, FLOOR.x1, 0, 1, paint(WALL * 0.78, null));
  mat = M.WOOD; // skirting boards
  for (const w of ["n", "e", "w"] as const) {
    const [a0, a1] = w === "n" ? [FLOOR.x0, FLOOR.x1] : [FLOOR.y0, FLOOR.y1];
    wallRect(w, a0, a1, 0, 0.05, paint(0.38, null), false);
  }
  // Sky through the glass, then the blinds: slats tilted open, a bright gap between each.
  mat = M.WOOD;
  wallRect("n", WIN.x0 - 1.2, WIN.x1 + 1.2, WIN.h0 - 0.04, WIN.h1 + 0.04, paint(0.6, null));
  mat = M.WARM; // late-afternoon sun through the glass
  wallRect("n", WIN.x0, WIN.x1, WIN.h0, WIN.h1, paint(1, null, true));
  for (let h = WIN.h0; h < WIN.h1 - 0.001; h += SLAT) {
    wallRect("n", WIN.x0, WIN.x1, h, h + SLAT * 0.34, paint(0.62, null, true), false);
  }
  mat = M.WOOD;
  wallRect("n", MID - 0.6, MID + 0.6, WIN.h0, WIN.h1, paint(0.3, null));
  wallRect("n", WIN.x0 - 2, WIN.x1 + 2, WIN.h0 - 0.06, WIN.h0 - 0.03, paint(0.7, null)); // sill
  mat = 0;
  // Curtains, gathered to either side and stirring.
  const cur = curtains(t);
  const drape = (a0: number, a1: number, seed: number) => {
    mat = M.SLATE; // dark grey, like the duvet (they were rose: M.ROSE, 0.62 with folds 0.4)
    wallRect("n", a0, a1, 0.06, 0.97, paint(0.4, null));
    for (let k = 1; k < 5; k++) {
      const a = a0 + ((a1 - a0) * k) / 5 + Math.sin(t * 0.5 + k + seed) * 0.25;
      wallRect("n", a - 0.25, a + 0.25, 0.08, 0.95, paint(0.26, null), false);
    }
    mat = 0;
  };
  drape(WIN.x0 - 6, WIN.x0 + cur.left, 0);
  drape(WIN.x1 - cur.right, WIN.x1 + 6, 3);
  mat = M.SLATE;
  wallRect("n", WIN.x0 - 8, WIN.x1 + 8, 0.97, 0.995, paint(0.55, null)); // curtain rail
  mat = M.WARM;
  // Fairy lights looped along the top of the walls, each bulb glowing.
  for (const w of ["n", "w", "e"] as const) {
    const [a0, a1] = w === "n" ? [FLOOR.x0 + 1, FLOOR.x1 - 1] : [FLOOR.y0 + 1, FLOOR.y1 - 1];
    for (let a = a0; a < a1; a += 2.6) {
      const sag = 0.93 - Math.abs(Math.sin(((a - a0) / 13) * Math.PI)) * 0.05;
      const twinkle = 0.75 + 0.25 * Math.sin(t * 1.5 + a * 1.7);
      wallRect(w, a - 0.35, a + 0.35, sag - 0.012, sag + 0.012, paint(twinkle, null, true), false);
    }
  }
  mat = 0;

  // West wall: a calendar over the desk (the posters over the bed are drawn on it, then mirrored to the east wall, where the
  // bed is).
  mat = M.PLASTER;
  wallRect("w", FLOOR.y0, FLOOR.y1, 0, 1, paint(WALL, null));
  XF = POSTER_MOVE;
  mat = M.WOOD;
  wallRect("w", 40, 54, 0.42, 0.8, paint(0.5, null));
  for (let k = 0; k < 6; k++) {
    const y = 41.2 + (k % 3) * 4.3 + hash(k, 1) * 0.8;
    const h = 0.47 + Math.floor(k / 3) * 0.16 + hash(k, 2) * 0.03;
    mat = spine(k + 3);
    wallRect("w", y, y + 3, h, h + 0.11, paint(0.72 + hash(k, 3) * 0.22, null));
  }
  mat = M.WOOD;
  wallRect("w", 58, 66, 0.5, 0.78, paint(0.7, null));
  mat = M.LINEN;
  wallRect("w", 59, 65, 0.54, 0.74, paint(0.32, null), false);
  mat = 0;
  XF = null;

  // East wall: posters over the bed, and a frame over the record cabinet.
  mat = M.PLASTER;
  wallRect("e", FLOOR.y0, FLOOR.y1, 0, 1, paint(WALL * 0.92, null));
  XF = SWAP; // the calendar goes with the desk, onto the west wall
  mat = M.CREAM;
  wallRect("e", 40, 50, 0.6, 0.86, paint(0.74, null));
  mat = M.ROSE;
  for (let r = 0; r < 4; r++) for (let c = 0; c < 5; c++) wallRect("e", 41 + c * 1.8, 41.9 + c * 1.8, 0.62 + r * 0.05, 0.645 + r * 0.05, paint(0.45, null), false);
  XF = null;
  mat = M.WOOD;
  wallRect("e", 84, 90, 0.55, 0.75, paint(0.66, null)); // a frame over the record cabinet
  mat = 0;

  // South wall, with the doorway into a dark hall.
  mat = M.PLASTER;
  wallRect("s", FLOOR.x0, DOOR.x0, 0, 1, paint(WALL * 0.85, null));
  wallRect("s", DOOR.x1, FLOOR.x1, 0, 1, paint(WALL * 0.85, null));
  wallRect("s", DOOR.x0, DOOR.x1, 0.9, 1, paint(WALL * 0.85, null)); // over the door
  mat = M.WOOD; // skirting boards
  wallRect("s", FLOOR.x0, DOOR.x0, 0, 0.05, paint(0.38, null), false);
  wallRect("s", DOOR.x1, FLOOR.x1, 0, 0.05, paint(0.38, null), false);
  mat = M.WOOD;
  wallRect("s", 28, 38, 0.55, 0.85, paint(0.7, null));
  mat = M.SLATE;
  wallRect("s", 29, 37, 0.6, 0.78, paint(0.36, null), false);
  mat = M.MUSTARD;
  wallRect("s", 46, 54, 0.5, 0.74, paint(0.76, null));
  mat = 0;
  // The door, closed, set flush in the south wall so the wall runs in one straight line like
  // the window wall opposite: two pairs of panels, a handle, and a pale line at the waterline.
  {
    const dh = 0.9; // as a share of the wall
    mat = M.WOOD;
    wallRect("s", DOOR.x0, DOOR.x1, 0, dh, paint(0.6, null));
    const pw = (DOOR.x1 - DOOR.x0 - 3) / 2;
    for (const [a, b0, b1] of [[DOOR.x0 + 1, 0.52, 0.85], [DOOR.x0 + 1, 0.06, 0.45], [DOOR.x0 + 2 + pw, 0.52, 0.85], [DOOR.x0 + 2 + pw, 0.06, 0.45]]) {
      wallRect("s", a, a + pw, b0, b1, paint(0.46, null));
    }
    mat = M.MUSTARD; // brass
    wallRect("s", DOOR.x1 - 2.2, DOOR.x1 - 1.2, 0.47, 0.5, paint(0.9, null), false); // handle
    mat = 0;
    wallRect("s", DOOR.x0, DOOR.x1, WATER_H / WALL_H - 0.003, WATER_H / WALL_H + 0.005, paint(0.85, null), false);
  }

  // ===== Floor: boards running down the room =====
  plane(0);
  mat = M.BOARDS;
  rect(FLOOR.x0, FLOOR.y0, FLOOR.x1 - FLOOR.x0, FLOOR.y1 - FLOOR.y0, 0.5);
  for (let k = 0, x = FLOOR.x0; x < FLOOR.x1; k++, x += 4.5) {
    rect(x, FLOOR.y0, 4.5, FLOOR.y1 - FLOOR.y0, 0.45 + hash(k, 7) * 0.09);
    line(x, FLOOR.y0, x, FLOOR.y1, 0.2, 0.28);
    for (let y = FLOOR.y0 + ((k * 17) % 31); y < FLOOR.y1; y += 31) line(x, y, x + 4.5, y, 0.2, 0.3);
  }
  rect(DOOR.x0, FLOOR.y1 - 0.6, DOOR.x1 - DOOR.x0, 0.6, 0.4); // threshold, up to the wall

  // Rug, woven in bands, with a fringe at each end.
  plane(0.004);
  // mat = M.ROSE; // (showed purple through the clearer water)
  mat = M.CREAM; // a pale cream rug, which reads as soft aqua under the water
  const RUG = { x0: 40, y0: 76, x1: 74, y1: 106 };
  rect(RUG.x0, RUG.y0, RUG.x1 - RUG.x0, RUG.y1 - RUG.y0, 0.62);
  rect(RUG.x0 + 1.5, RUG.y0 + 1.5, RUG.x1 - RUG.x0 - 3, RUG.y1 - RUG.y0 - 3, 0.42);
  rect(RUG.x0 + 3, RUG.y0 + 3, RUG.x1 - RUG.x0 - 6, RUG.y1 - RUG.y0 - 6, 0.56);
  for (let k = 0; k < 10; k++) {
    const y = RUG.y0 + 5 + k * 2.6;
    for (let x = RUG.x0 + 5; x < RUG.x1 - 5; x += 2.4) {
      if ((k + Math.round(x / 2.4)) % 2) rect(x, y, 1.2, 1.2, 0.36);
    }
  }
  for (let y = RUG.y0 + 0.6; y < RUG.y1; y += 1.1) {
    line(RUG.x0 - 1.6, y, RUG.x0, y, 0.25, 0.55);
    line(RUG.x1, y, RUG.x1 + 1.6, y, 0.25, 0.55);
  }
  outline(RUG.x0, RUG.y0, RUG.x1 - RUG.x0, RUG.y1 - RUG.y0, 0.25);
  mat = 0;

  // Things dropped on the floor: books, a sock, a bag, a mug.
  plane(0.01);
  mat = M.MUSTARD;
  rect(46, 62, 4, 5.4, 0.72);
  outline(46, 62, 4, 5.4, 0.2);
  ctx.save();
  ctx.translate(51.5, 65);
  ctx.rotate(0.4);
  mat = M.LINEN;
  rect(-2, -2.8, 4, 5.6, 0.36);
  outline(-2, -2.8, 4, 5.6, 0.2);
  ctx.restore();
  mat = M.CREAM;
  oval(76, 116, 1.4, 0.7, 0.6, 0.66);
  mat = M.TERRA;
  oval(36, 72, 1.1, 1.1, 0, 0.82);
  oval(36, 72, 0.7, 0.7, 0, 0.2);
  mat = 0;

  // ===== Clutter on the floor =====
  // A guitar lying under the window, between the bed and the chair.
  XF = SWAP;
  plane(0.04);
  mat = M.WOOD;
  line(61, 34.5, 55.6, 41.5, 0.9, 0.42); // neck
  rect(60.2, 33.2, 2, 1.6, 0.3); // head
  oval(53.6, 44, 2.6, 3.4, -0.65, 0.5); // body
  oval(55.2, 42, 2, 2.4, -0.65, 0.5);
  oval(54.2, 43.2, 0.8, 0.8, 0, 0.12); // sound hole
  mat = M.CREAM;
  for (const o of [-0.25, 0, 0.25]) line(61 + o, 34.5, 53.4 + o, 44.6, 0.08, 0.8); // strings
  mat = 0;
  castShadow(51, 34, 62, 47, 0.04);
  XF = null;
  // Shoes kicked off inside the door.
  plane(0.03);
  mat = M.SLATE;
  for (const [x, y, a] of [[66, 113, 0.3], [68.6, 114.2, -0.2], [71.6, 112.6, 0.9]]) {
    oval(x, y, 1, 2.1, a, 0.3);
    oval(x + Math.sin(a) * 0.6, y - Math.cos(a) * 0.6, 0.6, 1, a, 0.62);
  }
  mat = 0;


  // ===== Furniture, lowest first so taller things lean over it =====

  // The desk and the bed have swapped walls: both are drawn where they were first laid out and
  // moved on the way (see XF). The desk, its chair, lamp and shelf are mirrored to the west wall;
  // the bed is mirrored to the east wall and shortened to fit before the record cabinet.
  // Office chair at the desk: five legs, seat, then the back.
  XF = SWAP;
  plane(0.03);
  mat = M.SLATE;
  for (let k = 0; k < 5; k++) {
    const a = (k / 5) * Math.PI * 2 + 0.4;
    line(64, 49, 64 + Math.cos(a) * 5, 49 + Math.sin(a) * 5, 0.8, 0.24);
    oval(64 + Math.cos(a) * 5, 49 + Math.sin(a) * 5, 0.6, 0.6, 0, 0.2);
  }
  box({
    x0: 60.5, y0: 45.5, x1: 67.5, y1: 52.5, h0: 0.16, h1: 0.21, top: 0.4,
    detail: () => rect(61.2, 46.2, 5.6, 5.6, 0.46),
  });
  // (Taken out: a mustard hoodie thrown over the chair.)
  // plane(0.22);
  // mat = M.MUSTARD;
  // oval(62.5, 50, 2.6, 3.4, 0.3, 0.3);
  mat = 0;

  XF = null;
  // Bed under the posters: sheet, pillow, rumpled duvet, a phone.
  XF = BED_MOVE;
  mat = M.CREAM; // the sheet, and the pillow
  box({
    x0: FLOOR.x0, y0: 34, x1: 44, y1: 72, h1: 0.17, top: 0.72, side: 0.32,
    detail: () => line(FLOOR.x0 + 0.6, 34, FLOOR.x0 + 0.6, 72, 0.5, 0.5),
  });
  // One pillow, across the head of the bed.
  box({
    x0: 28.5, y0: 35.5, x1: 41.5, y1: 41.5, h0: 0.17, h1: 0.23, top: 0.9, shadow: false,
    detail: () => line(35, 36.5, 35, 40.5, 0.2, 0.7),
  });
  // The duvet, dark grey. (It was dusty blue: M.LINEN, top 0.64, folds 0.46, turn-back 0.8, corner 0.6.)
  mat = M.SLATE;
  box({
    x0: 26.6, y0: 48, x1: 43.6, y1: 71.6, h0: 0.17, h1: 0.215, top: 0.4, shadow: false,
    detail: () => {
      for (let k = 0; k < 5; k++) {
        const y = 51 + k * 4.2 + Math.sin(k * 2.1) * 0.8;
        line(27.5, y, 42.5, y + Math.sin(k) * 1.6, 0.3, 0.28);
      }
      rect(26.6, 48, 17, 2.4, 0.54); // the top of the duvet turned back
      line(26.6, 50.4, 43.6, 50.4, 0.25, null);
      // A corner of the duvet slipping off the side.
      rect(36, 58, 7.6, 6, 0.36);
    },
  });
  mat = M.SLATE; // a phone
  box({
    x0: 36, y0: 43.5, x1: 41, y1: 46.5, h0: 0.17, h1: 0.19, top: 0.9, shadow: false,
    detail: () => rect(36.6, 44, 3.8, 2, 0.5),
  });
  mat = M.GINGER;
  plane(0.24);
  oval(30.6, 46, 1.8, 1.6, 0, 0.7); // a plush bear, propped by the pillows
  oval(30.6, 43.8, 1.2, 1.1, 0, 0.74);
  oval(29.8, 43, 0.4, 0.4, 0, 0.6);
  oval(31.4, 43, 0.4, 0.4, 0, 0.6);
  plane(0.22);
  mat = M.ROSE;
  ctx.save(); // a T-shirt flung across the duvet
  ctx.translate(36, 62);
  ctx.rotate(0.5);
  rect(-2.6, -2, 5.2, 5, 0.34);
  rect(-4, -2, 1.6, 2, 0.34);
  rect(2.4, -2, 1.6, 2, 0.34);
  ctx.restore();
  mat = M.CREAM;
  box({ x0: 30, y0: 66, x1: 33.6, y1: 70.6, h0: 0.215, h1: 0.24, top: 0.86, shadow: false });
  mat = M.GINGER;
  // The cat has moved up onto the bed, out of the water, its tail twitching now and then.
  {
    const cx = 39;
    const cy = 66;
    plane(0.3);
    const breath = 1 + Math.sin(t * 1.4) * 0.03;
    oval(cx, cy, 2.8 * breath, 3.3 * breath, 0.2, 0.22);
    plane(0.33);
    oval(cx - 1, cy - 2.4, 1.5, 1.4, 0, 0.26);
    for (const sgn of [-1, 1]) {
      ctx.fillStyle = paint(0.24, planeH);
      ctx.beginPath();
      ctx.moveTo(cx - 1 + sgn * 0.9, cy - 3);
      ctx.lineTo(cx - 1 + sgn * 1.7, cy - 4.4);
      ctx.lineTo(cx - 1 + sgn * 0.2, cy - 3.6);
      ctx.fill();
    }
    plane(0.23);
    const flick = Math.pow(Math.max(0, Math.sin(t * 0.6)), 8) * 0.6;
    ctx.strokeStyle = paint(0.24, planeH);
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.arc(cx, cy, 3.7, 0.2 + flick, 2.2 + flick);
    ctx.stroke();
  }
  mat = 0;

  XF = null;
  // Nightstand on the west wall with a lamp (now beside the desk).
  mat = M.WOOD;
  box({
    x0: FLOOR.x0, y0: 73, x1: 34, y1: 81, h1: 0.3, top: 0.52,
    detail: () => rect(27, 78.4, 3, 1.6, 0.8),
  });
  mat = M.MUSTARD; // the lamp's shade
  box({ x0: 27.2, y0: 74, x1: 30.8, y1: 77.6, h0: 0.3, h1: 0.44, top: 0.95, side: 0.7, shadow: false });
  mat = 0;

  // Desk, just under the window's corner.
  XF = SWAP;
  mat = M.WOOD;
  box({
    x0: 70, y0: 33, x1: FLOOR.x1, y1: 62, h1: 0.34, top: 0.58, side: 0.36,
    detail: () => {
      for (let k = 1; k < 6; k++) line(70.5, 33 + k * 4.8, FLOOR.x1, 33 + k * 4.8, 0.15, 0.53);
      // Keyboard, side on to us, keys in rows.
      mat = M.SLATE;
      rect(73, 42, 3.8, 12, 0.78);
      for (let r = 0; r < 4; r++) for (let c = 0; c < 11; c++) rect(73.4 + r * 0.85, 42.5 + c * 1.03, 0.55, 0.7, 0.62);
      outline(73, 42, 3.8, 12, 0.2);
      oval(74.8, 57, 0.9, 1.3, 0, 0.82);
      mat = M.CREAM;
      // Loose sheets, a sketchbook and a pen.
      ctx.save();
      ctx.translate(74, 37);
      ctx.rotate(-0.25);
      rect(-3, -2.2, 6, 4.4, 0.95);
      outline(-3, -2.2, 6, 4.4, 0.18);
      ctx.rotate(0.4);
      rect(-1.6, -1.6, 6, 4.4, 0.9);
      outline(-1.6, -1.6, 6, 4.4, 0.18);
      ctx.restore();
      mat = M.ROSE; // the sketchbook
      rect(78.5, 56, 5, 4.4, 0.34);
      mat = M.MUSTARD;
      line(79, 55.2, 83, 54.4, 0.35, 0.85);
      mat = M.TERRA;
      oval(72.4, 59.6, 1.4, 1.4, 0, 0.88); // mug
      oval(72.4, 59.6, 0.9, 0.9, 0, 0.2);
      line(73.7, 59.6, 74.5, 59.6, 0.5, 0.88);
      // Headphones.
      mat = M.SLATE;
      ctx.strokeStyle = paint(0.3, planeH);
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.arc(84, 58, 2, Math.PI * 0.9, Math.PI * 2.1);
      ctx.stroke();
      oval(82, 58.4, 0.9, 1.1, 0, 0.26);
      oval(86, 58.4, 0.9, 1.1, 0, 0.26);
      mat = M.WOOD;
    },
  });
  mat = M.SLATE;
  // The monitor: a thin slab on a stand, its screen lit.
  box({ x0: 84.5, y0: 45, x1: 87.5, y1: 49, h0: 0.34, h1: 0.4, top: 0.4, shadow: false });
  box({ x0: 82.5, y0: 38, x1: 84.5, y1: 56, h0: 0.38, h1: 0.62, top: 0.3, side: 0.26 });
  mat = 0; // the screen keeps the green phosphor glow
  quad([[82.5, 38.6, 0.41], [82.5, 55.4, 0.41], [82.5, 55.4, 0.6], [82.5, 38.6, 0.6]], paint(0.5, null, true), false);
  mat = M.SLATE;
  // Desk lamp, bent over the papers.
  box({ x0: 85, y0: 34, x1: 88, y1: 37, h0: 0.34, h1: 0.36, top: 0.4, shadow: false });
  plane(0.58);
  line(86.5, 35.5, 78, 36, 0.6, 0.5);
  oval(77, 36, 2, 1.7, 0, 0.62);
  mat = M.WARM;
  oval(77, 36, 1.1, 0.9, 0, 0.95, true);
  mat = M.SLATE;
  flat();
  // Chair back, high enough to lean out over the seat.
  box({ x0: 58.6, y0: 45.6, x1: 60.4, y1: 52.4, h0: 0.21, h1: 0.47, top: 0.36 });
  // A shelf on the wall over the desk: books, a jar of pens, a little plant, a photo.
  mat = M.WOOD;
  box({
    x0: 84.6, y0: 36, x1: FLOOR.x1, y1: 60, h0: 0.68, h1: 0.7, top: 0.52, side: 0.4, shadow: false,
    detail: () => {
      for (let k = 0; k < 9; k++) {
        mat = spine(k + 20);
        rect(85, 37 + k * 1.15, 2.6, 1, 0.36 + hash(k, 41) * 0.5);
      }
      mat = M.CREAM;
      oval(86.3, 50, 1, 1, 0, 0.6);
      for (const [dx, dy] of [[-0.6, -1.2], [0.5, -1.4], [0.2, 1.2]]) line(86.3, 50, 86.3 + dx, 50 + dy, 0.2, 0.85);
      mat = M.TERRA;
      oval(86.3, 54.5, 1.3, 1.3, 0, 0.18);
      mat = 0;
      for (let k = 0; k < 5; k++) { const a = k * 1.25; oval(86.3 + Math.cos(a), 54.5 + Math.sin(a), 0.9, 0.35, a, 0.56); }
      mat = M.CREAM;
      rect(85.2, 57.2, 2.2, 1.8, 0.88);
      mat = M.WOOD;
    },
  });
  mat = 0;

  XF = CABINET_MOVE;
  // Low cabinet with a record player, on the east wall, a little way past the foot of the bed.
  mat = M.WOOD;
  box({
    x0: 80, y0: 66, x1: FLOOR.x1, y1: 90, h1: 0.3, top: 0.5, side: 0.36,
    detail: () => {
      mat = M.SLATE;
      rect(81.2, 68, 6, 7, 0.4);
      oval(84.2, 71.5, 2.6, 2.6, 0, 0.14);
      mat = M.ROSE; // the record's label
      oval(84.2, 71.5, 0.8, 0.8, 0, 0.66);
      mat = M.CREAM;
      line(86.4, 68.6, 85.4, 72.6, 0.3, 0.8);
      for (let k = 0; k < 6; k++) {
        mat = spine(k + 40);
        rect(81.4 + k * 1, 77, 0.7, 5.5, 0.3 + hash(k, 31) * 0.5); // records
      }
      mat = M.WOOD;
    },
  });
  mat = 0;

  XF = null;

  // Tall bookshelf on the west wall below the nightstand, shelves facing the room.
  mat = M.WOOD;
  box({
    x0: FLOOR.x0, y0: 84, x1: 32, y1: 108, h1: 0.74, top: 0.64, side: 0.48, // a little lighter, so it holds up in the dark
    detail: () => {
      mat = M.CREAM;
      rect(27, 86, 4, 5, 0.75);
      mat = M.TERRA;
      oval(29, 104, 1.5, 1.5, 0, 0.6);
      mat = M.WOOD;
    },
  });
  {
    let n = 0;
    marking = true; // the books on the shelves belong to the bookshelf
    for (const base of [0.04, 0.27, 0.5]) {
      quad([[32, 84.6, base], [32, 107.4, base], [32, 107.4, base + 0.21], [32, 84.6, base + 0.21]], paint(0.26, null), false);
      let y = 85;
      while (y < 107) {
        const w = 0.9 + hash(n, 11) * 1.1;
        const ht = 0.12 + hash(n, 12) * 0.08;
        if (hash(n, 13) > 0.1) {
          const y1 = Math.min(107.2, y + w - 0.15);
          mat = spine(n);
          quad([[32, y, base], [32, y1, base], [32, y1, base + ht], [32, y, base + ht]], paint(0.5 + hash(n, 14) * 0.45, null), false);
          mat = M.WOOD;
        }
        y += w;
        n++;
      }
    }
    marking = false;
  }
  mat = 0;

  // A plant in the south-west, by the door wall: pot, then a spray of long leaves.
  mat = M.TERRA;
  box({ x0: 46, y0: 113, x1: 53, y1: FLOOR.y1, h1: 0.22, top: 0.16, side: 0.42 });
  mat = 0;
  plane(0.55);
  for (let k = 0; k < 11; k++) {
    const a = (k / 11) * Math.PI * 2 + hash(k, 9) + Math.sin(t * 0.6 + k * 1.3) * 0.04;
    const len = 4 + hash(k, 8) * 3;
    oval(49.5 + Math.cos(a) * len * 0.55, 116.5 + Math.sin(a) * len * 0.55, len * 0.55, len * 0.16, a, 0.46 + hash(k, 5) * 0.2);
    line(49.5, 116.5, 49.5 + Math.cos(a) * len, 116.5 + Math.sin(a) * len, 0.15, 0.32);
  }
  flat();
  castShadow(46, 113, 53, FLOOR.y1, 0.55);

  // The frame round the door, standing proud of the wall: two posts and a head, each a block
  // with a lit face and shaded sides, so it reads in depth rather than as paint on the wall.
  {
    const d = FRAME.depth;
    const w = FRAME.width;
    const y0 = FLOOR.y1 - d;
    const top = 0.9 * WALL_H;
    mat = M.WOOD;
    // The posts, as their upright faces (their tops are too high for a flat top to record): the
    // lit front, and the sides in shade, the one facing the door opening a little lighter.
    marking = true;
    for (const [x0, x1] of [[DOOR.x0 - w, DOOR.x0], [DOOR.x1, DOOR.x1 + w]]) {
      const h1 = top + 0.16;
      quad([[x0, y0, 0], [x1, y0, 0], [x1, y0, h1], [x0, y0, h1]], paint(0.78, null));
      quad([[x0, y0, 0], [x0, FLOOR.y1, 0], [x0, FLOOR.y1, h1], [x0, y0, h1]], paint(x0 < DOOR.x0 ? 0.36 : 0.5, null));
      quad([[x1, y0, 0], [x1, FLOOR.y1, 0], [x1, FLOOR.y1, h1], [x1, y0, h1]], paint(x1 > DOOR.x1 ? 0.36 : 0.5, null));
    }
    marking = false;
    // The head is above the heights a flat top can record, so it's drawn as its upright faces: the
    // front (lit), and its underside edge in shade.
    marking = true;
    quad([[DOOR.x0 - w, y0, top + 0.02], [DOOR.x1 + w, y0, top + 0.02], [DOOR.x1 + w, y0, top + 0.16], [DOOR.x0 - w, y0, top + 0.16]], paint(0.78, null));
    quad([[DOOR.x0, y0, top], [DOOR.x1, y0, top], [DOOR.x1, FLOOR.y1, top], [DOOR.x0, FLOOR.y1, top + 0.001]], paint(0.4, null), false);
    marking = false;
    mat = 0;
  }

  // Dust drifting down the beam, lit as it goes.
  flat();
  for (const m of MOTES) {
    const p = (m.at + t * m.speed) % 1;
    const h = m.hw * (1 - p);
    const drop = m.hw - h;
    const x = sunOut(m.xw, drop) + Math.sin(t * 0.8 + m.wob) * 0.8;
    const y = FLOOR.y0 + drop * SUN.dy + Math.cos(t * 0.6 + m.wob) * 0.5;
    if (h * WALL_H < WATER_H) continue; // they settle on the water
    const [px, py] = project(x, y, h * WALL_H);
    const twinkle = 0.5 + 0.5 * Math.sin(t * 2 + m.wob * 3);
    ctx.globalAlpha = Math.sin(p * Math.PI) * twinkle;
    ctx.fillStyle = paint(0.9, null, true);
    ctx.fillRect(px - 0.25, py - 0.25, 0.5, 0.5);
  }
  ctx.globalAlpha = 1;
}


// ===== Drawing the room off the page's main thread =====
// A frame of the room is heavy (every dot is coloured afresh), so it's drawn in a background
// worker (room.worker.ts) on canvases handed over to it: the page itself stays free for scrolling,
// hovering and clicking however long a frame takes. The page keeps the koi, the pointer and the
// koi's own layer, and sends the renderer what it needs for each frame. Where a browser can't hand
// a canvas to a worker, the same renderer runs on the page instead.
// (Before, all of this lived inside Room's effect and ran on the main thread.)

type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;
/** What a koi looks like at one moment: enough to draw it, and the rings off its nose. */
export type KoiPose = Pick<Fish, "spine" | "phase" | "length" | "width" | "variety" | "patches"> & { speed: number; cruise: number };
/** Everything the renderer needs from the page for one frame. */
export type FrameState = {
  time: number;
  theme: Theme;
  hot: SpotId | null;
  clickable: SpotId[]; // the parts that open something, in the order they take turns to pulse
  koi: KoiPose[];
  splashes: { x: number; y: number; t0: number; amp: number }[];
};

/** Where each dot looks through the lens, and how far it has dissolved at the rim. */
export function roomLayout(W: number, H: number, phone = false) {
  // On a phone the box is the whole screen, taller and narrower than the room, so the room is zoomed
  // in to fill its height and the walls are cut at the sides. Elsewhere the box has the room's own
  // shape, so this is LENS_MID as it was.
  // (phone: the window is narrower than PHONE_W; the room's own box can be narrower on a desktop too.)
  // (A first try zoomed to fill the height, LENS_PHONE 0.9 of it, and cut off the bookshelf and record
  // player at the sides; now the width is fitted to the furniture instead.)
  const zoom = phone ? PHONE_SPAN / VW : LENS_MID * (W / H / ASPECT);
  const fade = phone ? FADE_PHONE : FADE;
  const PAD = Math.round(W * MARGIN * DETAIL);
  const PW = Math.round(W * DETAIL) + 2 * PAD;
  const PH = Math.round(H * DETAIL) + 2 * PAD;
  const warp = new Int32Array(W * H);
  const warpU = new Float32Array(W * H);
  const warpV = new Float32Array(W * H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const dx = x + 0.5 - W / 2;
        const dy = y + 0.5 - H / 2;
        const r2 = (dx * dx + dy * dy) / (Math.max(W, H) / 2) ** 2;
        const f = zoom + LENS_EDGE * r2;
        const sx = W / 2 + dx * f;
        const sy = W / ASPECT / 2 + dy * f; // about the room's own middle, however tall the box is (was H / 2)
        const i = y * W + x;
        const px = Math.floor(sx * DETAIL) + PAD;
        const py = Math.floor(sy * DETAIL) + PAD;
        warp[i] = px >= 0 && py >= 0 && px < PW && py < PH ? py * PW + px : -1;
        warpU[i] = (sx / W) * VW;
        warpV[i] = (sy / W) * VW;
      }
    }
  const rim = new Float32Array(W * H);
  const rimCut = new Float32Array(W * H);
    // How "on" the screen is at each cell: full inside, dissolving over a band inside the outline.
        for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        // The dissolve is pushed in and out by blotchy noise at two sizes, so the rim breaks up
        // into uneven clumps and stray pixels rather than an even gradient.
        const base = -edgeDistance(x + 0.5, y + 0.5, W, H) / (fade * Math.min(W, H));
        const q = 3 / CELL_PX; // noise sizes were set for 3px dots; keep the blotches the same size on screen
        const wobble = (valueNoise(x, y, 14 * q, 1) - 0.5) * 1.1 + (valueNoise(x, y, 5 * q, 2) - 0.5) * 0.55 + (valueNoise(x, y, 2 * q, 3) - 0.5) * 0.25;
        const e = Math.max(0, Math.min(1, base + RIM_WOBBLE * wobble * Math.min(1, Math.max(0, 1.3 - base))));
        rim[y * W + x] = e * e * (3 - 2 * e);
        // Whether a dot survives is decided against its own random threshold, blended with the
        // ordered pattern, so the edge is scattered rather than a regular screen.
        rimCut[y * W + x] = 0.35 * BAYER[(y & 3) * 4 + (x & 3)] + 0.65 * hash(x * 1.7, y * 2.3);
      }
    }
  return { PAD, PW, PH, warp, warpU, warpV, rim, rimCut };
}

/** The sun through the blinds onto a point (u, v) in the picture at height h, at time t: 0 to 1. */
export function sunFor(t: number) {
  const cur = curtains(t);
  const wx0 = WIN.x0 + cur.left;
  const wx1 = WIN.x1 - cur.right;
  return (u: number, v: number, h: number) => {
    const m = 1 + h * LENS;
    const fx = C.x + (u - C.x) / m;
    const fy = C.y + (v - C.y) / m;
    const d = fy - FLOOR.y0;
    const hw = h / WALL_H + d / SUN.dy;
    if (d <= 0 || hw <= WIN.h0 || hw >= WIN.h1) return 0;
    const xw = sunBack(fx, hw - h / WALL_H);
    if (xw <= wx0 || xw >= wx1 || Math.abs(xw - (WIN.x0 + WIN.x1) / 2) <= 0.7) return 0;
    const side = Math.min(1, (xw - wx0) / 1.2, (wx1 - xw) / 1.2);
    const slat = ((hw - WIN.h0) / SLAT) % 1;
    return side * (slat < 0.36 ? 0.08 : 1);
  };
}

/** Draw the koi into the fish picture (brightness and colour tag), at their depth. */
export function drawKoiPicture(fctx: CanvasRenderingContext2D, koi: KoiPose[], theme: Theme, W: number, PAD: number, PW: number, PH: number) {
  const sP = (W * DETAIL) / VW;
  fctx.setTransform(1, 0, 0, 1, 0, 0);
  fctx.clearRect(0, 0, PW, PH);
  const fm = 1 + FISH_H * LENS;
  fctx.setTransform(sP * fm, 0, 0, sP * fm, PAD + sP * C.x * (1 - fm), PAD + sP * C.y * (1 - fm));
  // In light mode the tancho is a sakura ogon instead: a real pink koi, all one colour with a
  // metallic sheen and the ogon's long fins. (Before, every koi was drawn as it is: drawFish(fctx, f))
  for (const f of koi) drawFish(fctx, theme === "light" && f.variety === "tancho" ? { ...f, variety: "sakura", patches: [] } : f);
}

/** The room's renderer: give it the two canvases it paints (the dots and the bloom) and a way to make offscreen ones. */
export function createRoomRenderer(canvas: AnyCanvas, bloom: AnyCanvas, makeCanvas: () => AnyCanvas) {
  const ctx2d = (c: AnyCanvas, read = false) => c.getContext("2d", read ? { willReadFrequently: true } : undefined) as unknown as CanvasRenderingContext2D;
  const ctx = ctx2d(canvas);
  const bctx = ctx2d(bloom);
  const paper = makeCanvas();
  const shade = makeCanvas();
  const heights = makeCanvas(); // the height of walls and the sides of things
  const fishCanvas = makeCanvas(); // the koi, as brightness and colour tag
  const pctx = ctx2d(paper, true);
  const sctx = ctx2d(shade, true);
  const hctx = ctx2d(heights, true);
  const fctx = ctx2d(fishCanvas, true);
  const sprites: Record<string, Uint32Array[]> = {};
  let theme: Theme = "dark";
  let PALETTE = THEMES[theme].palette;

  let W = 0;
  let H = 0;
  let S = 3;
  let screen: ImageData | null = null;
  let screen32 = new Uint32Array(0);
  let image: ImageData | null = null;
  let levels = new Uint16Array(0); // 16-bit: with the colour ramps there are more than 256 shades
  let hgt = new Float32Array(0); // each dot's surface height: -1 nothing, -0.5 a vertical side
  let alb = new Float32Array(0); // and its painted lightness, for finding edges
  let rim = new Float32Array(0);
  let rimCut = new Float32Array(0); // each dot's threshold for surviving at the rim
  let PW = 0; // size of the offscreen room picture, in pixels
  let PH = 0;
  let PAD = 0; // pixels of outside ground round the room in that picture
  let warp = new Int32Array(0); // for each dot, the offscreen pixel it shows, or -1
  let warpU = new Float32Array(0); // and where that is in the room, in room units
  let warpV = new Float32Array(0);
  // For each dot, where a koi there would be seen (the fish picture's pixel), or -1: sent back to
  // the page, whose koi layer paints just those dots.
  let koiAt = new Int32Array(0);
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  let fishSun: (u: number, v: number, h: number) => number = () => 0;
  // From the page, each frame.
  let koi: KoiPose[] = [];
  let splashes: FrameState["splashes"] = [];
  let hot: SpotId | null = null;
  let clickable: SpotId[] = [];
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  let nowT = 0;
  const glow: Record<SpotId, number> = { work: 0, music: 0, visitors: 0, theme: 0, about: 0 }; // eased towards it, so things brighten and dim smoothly
  const cpx = new Float32Array(CGW * CGH);
  const cpy = new Float32Array(CGW * CGH);
  const crand = mulberry32(3);
  const cph = new Float32Array(CGW * CGH * 4).map(() => crand() * Math.PI * 2);
  const DESK_LAMP = project(37, 38, 0.34);
  // The tops of the walls, in the picture: light mode fades out beyond them.
  const [tx0, ty0] = project(FLOOR.x0, FLOOR.y0, WALL_H);
  const [tx1, ty1] = project(FLOOR.x1, FLOOR.y1, WALL_H);
  const TOP = { x0: tx0, y0: ty0, x1: tx1, y1: ty1 };
  const BED_LAMP = project(29, 76, 0.3);

  let phone = false;
  const resize = (nextW: number, nextH: number, nextS: number, nextPhone = false) => {
    if (nextW === W && nextH === H && nextS === S && nextPhone === phone) return;
    phone = nextPhone;
    W = nextW;
    H = nextH;
    S = nextS;
    ({ PAD, PW, PH, warp, warpU, warpV, rim, rimCut } = roomLayout(W, H, phone));
    for (const c of [paper, shade, heights, fishCanvas]) {
      c.width = PW;
      c.height = PH;
    }
    bloom.width = W;
    bloom.height = H;
    canvas.width = W * S;
    canvas.height = H * S;
    screen = ctx.createImageData(W * S, H * S);
    screen32 = new Uint32Array(screen.data.buffer);
    koiAt = new Int32Array(W * H).fill(-1);
    image = bctx.createImageData(W, H);
    levels = new Uint16Array(W * H);
    hgt = new Float32Array(W * H);
    alb = new Float32Array(W * H);
    sprites[theme + S] ??= buildSprites(S, theme);
  };

  const render = (time: number) => {
    if (!screen || !image) return;
    const t = time / 1000;
    nowT = t;
    let anyGlow = false;
    const hotZone = hot && hot !== "theme" ? SPOTS.find((sp) => sp.id === hot)?.zone ?? null : null;
    // The parts that glow round their edges (see HALO).
    // Each with how tall the piece stands, so the glow doesn't climb the wall above it.
    const haloZones = !HALO.on ? [] : SPOTS.filter((sp) => clickable.includes(sp.id)).map((sp) => ({ ...sp.zone, top: Math.max(...sp.hit.map((b) => b[0])) }));
    for (const sp of SPOTS) {
      // Full when hovered; the parts you can click keep a faint glow at rest, so they hint
      // that they open something without shouting about it.
      const rest = Math.min(0.8, IDLE_GLOW * (sp.id === "music" ? 1.4 : 1)); // every part you can hover; the record player sits in shadow, so a little more
      // (Tried and taken out: a slow pulse going round the clickable parts.)
      // // The parts you can click take turns to brighten slowly and settle back, one after another,
      // // so there's always a quiet hint of what opens something.
      // const k = clickable.indexOf(sp.id);
      // if (k >= 0) {
        // const phase = (((t / PULSE.period - k / clickable.length) % 1) + 1) % 1;
        // const bump = phase < PULSE.share ? Math.sin((phase / PULSE.share) * Math.PI) ** 2 : 0;
        // rest = Math.min(0.95, rest * (1 + PULSE.lift * bump));
      // }
      // Lights up almost at once on hover, and fades back gently. (Both were 0.4 a frame, which
      // took a few of the room's frames to show the hover.)
      const to = hot === sp.id ? 1 : rest;
      glow[sp.id] += (to - glow[sp.id]) * (to > glow[sp.id] ? 0.85 : 0.4);
      if (glow[sp.id] < 0.01) glow[sp.id] = 0;
      else anyGlow = true;
    }
    // Drift the honeycomb's cell centres.
    for (let cy = 0; cy < CGH; cy++) {
      for (let cx = 0; cx < CGW; cx++) {
        const k = cy * CGW + cx;
        cpx[k] = (cx - 1 + 0.5 + 0.34 * Math.sin(t * 0.3 + cph[k * 4]) + 0.07 * Math.sin(t * 0.8 + cph[k * 4 + 1])) * CAUSTIC_CELL;
        cpy[k] = (cy - 1 + 0.5 + 0.34 * Math.cos(t * 0.26 + cph[k * 4 + 2]) + 0.07 * Math.cos(t * 0.7 + cph[k * 4 + 3])) * CAUSTIC_CELL;
      }
    }
    const glintTick = Math.floor(t * 6); // glints re-roll six times a second
    while (splashes.length && t - splashes[0].t0 > 3.5) splashes.shift();
    const sP = (W * DETAIL) / VW; // offscreen pixels per room unit
    drawRoom(pctx, sctx, hctx, sP, PAD, t);
    // The koi are moved and drawn by stepKoi now (on their own, smoother clock); the room only
    // reads their picture, for their shadows on the floor.
    // (Before, they were moved and drawn here, once per room frame:
    // const dtAll = lastSwim < 0 ? 0 : Math.min(0.25, t - lastSwim); lastSwim = t;
    // for (let k = 0; k < 4; k++) swimKoi(dtAll / 4); then cleared fctx and drew each fish.)
    koiAt.fill(-1);
    const src = pctx.getImageData(0, 0, PW, PH).data;
    const shadow = sctx.getImageData(0, 0, PW, PH).data;
    const hmap = hctx.getImageData(0, 0, PW, PH).data;
    const fishPx = fctx.getImageData(0, 0, PW, PH).data;
    /** The height of the surface an offscreen pixel shows (99 where it can't be told: above water). */
    const known = (q: number) => {
      if (q < 0 || q >= PW * PH) return 99;
      const g = src[q * 4 + 1];
      if (g > 0) return (g - 1) / 200;
      return hmap[q * 4 + 3] > 0 ? (hmap[q * 4] / 255) * 2 : 99;
    };
    const heightAt = (q: number) => {
      const h = known(q);
      if (h !== 99) return h;
      // Thin ink lines (board seams, the rug's weave) carry no height of their own: they lie
      // on whatever surface is beside them.
      let best = 99;
      for (const d of [2, -2, 2 * PW, -2 * PW, 4, -4, 4 * PW, -4 * PW]) best = Math.min(best, known(q + d));
      return best;
    };
    /** Sun through the blinds onto a point at (u, v) in the picture, at height h: 0 to 1. */
    const sunAt = (u: number, v: number, h: number) => {
      const m = 1 + h * LENS;
      const fx = C.x + (u - C.x) / m;
      const fy = C.y + (v - C.y) / m;
      const d = fy - FLOOR.y0;
      const hw = h / WALL_H + d / SUN.dy;
      if (d <= 0 || hw <= WIN.h0 || hw >= WIN.h1) return 0;
      const xw = sunBack(fx, hw - h / WALL_H);
      if (xw <= wx0 || xw >= wx1 || Math.abs(xw - (WIN.x0 + WIN.x1) / 2) <= 0.7) return 0;
      const side = Math.min(1, (xw - wx0) / 1.2, (wx1 - xw) / 1.2);
      const slat = ((hw - WIN.h0) / SLAT) % 1;
      return side * (slat < 0.36 ? 0.08 : 1);
    };
    fishSun = sunAt;
    // Each koi's head, for the rings it pushes out across the surface.
    const heads = koi.map((f) => {
      const [hx, hy] = project(f.spine[0].x, f.spine[0].y, WATER_H);
      return { x: hx, y: hy, s: Math.min(1, f.speed / f.cruise) };
    });
    const out = image.data;
    const last = LEVELS - 1;
    const cur = curtains(t);
    const wx0 = WIN.x0 + cur.left;
    const wx1 = WIN.x1 - cur.right;
    const sprite = (sprites[theme + S] ??= buildSprites(S, theme));
    const stippleTick = STIPPLE.on && theme !== "light" ? Math.floor(t / STIPPLE.tick) : -1;
    const P = THEMES[theme].palette.length;

    // First pass: what surface each dot lands on, so edges and drop shadows can be found.
    for (let i = 0; i < W * H; i++) {
      const j = warp[i];
      const p = j * 4;
      if (j < 0 || src[p + 3] < 13) {
        hgt[i] = -1;
        alb[i] = 0;
        continue;
      }
      alb[i] = src[p] / 255;
      const g = src[p + 1];
      if (src[p + 2] > 128) hgt[i] = 0.5;
      else if (g > 0) hgt[i] = (g - 1) / 200;
      else if (hmap[p + 3] === 0 && heightAt(j) !== 99) hgt[i] = heightAt(j); // an ink line, lying flat
      else hgt[i] = -0.5;
    }
    // How far each wet dot is from the nearest dry one (walls, furniture above the water), in
    // dots, capped: two sweeps of a chamfer distance. It draws the lapping shoreline.
    /**
     * Whether a point in the picture lies under the water's surface: the floor's rectangle seen at
     * the water's height, so the water ends in straight edges along every wall (anything lower
     * than the surface but outside it, like the foot of a wall, stays dry).
     */
    const mW = 1 + WATER_H * LENS;
    const inWater = (u: number, v: number) => {
      const wx = C.x + (u - C.x) / mW;
      const wy = C.y + (v - C.y) / mW;
      // How far inside the edge, in room units; across a narrow band either side of it the
      // water breaks up dot by dot, so its edge reads as pixelated rather than ruled.
      const d = Math.min(wx - FLOOR.x0, FLOOR.x1 - wx, wy - FLOOR.y0, FLOOR.y1 - wy);
      if (d >= WATER_EDGE) return true;
      if (d <= -WATER_EDGE) return false;
      return hash(Math.round(u * 1.7), Math.round(v * 1.7)) < 0.5 + (0.5 * d) / WATER_EDGE;
    };
    /**
     * Under water: below the surface, or the foot of a wall between the floor's edge and the
     * surface's edge (furniture, marked in the height map, never counts as wall).
     */
    const wetAt = (u: number, v: number, h: number, j: number) => {
      if (!inWater(u, v)) return false;
      // Anywhere a standing piece of furniture covers is dry, whatever else was drawn over it.
      if (hmap[j * 4 + 1] >= 128 && hmap[j * 4 + 3] > 0) return false;
      const upright = src[j * 4 + 1] === 0;
      const insideFloor = u > FLOOR.x0 && u < FLOOR.x1 && v > FLOOR.y0 && v < FLOOR.y1;
      // Flat things lower than the surface: the floor and whatever lies on it (and the ink lines
      // drawn on them, which carry no height of their own and take their surroundings').
      if (!upright) return h < WATER_H;
      if (hmap[j * 4 + 3] === 0) return true; // an ink line: it lies on whatever is around it
      // Upright: never the sides of furniture that rises out of the water (marked as it's drawn),
      // nor a glowing screen; otherwise below the surface, or the foot of a bare wall.
      if (hmap[j * 4 + 1] >= 128 || src[j * 4 + 2] > 128) return false;
      return h < WATER_H || (!insideFloor && h < 99);
    };
    const SHORE = Math.round(6 * (3 / CELL_PX)); // about 18 CSS px
    const SHORE_FAR = SHORE * 4; // how far the water's shading from its edges reaches
    const shore = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) {
      const j = warp[i];
      // Ink lines carry no height (99); they lie on whatever is around them, so count them wet.
      const hj = j < 0 || src[j * 4 + 3] < 13 ? 0 : heightAt(j);
      shore[i] = (hj === 99 ? inWater(warpU[i], warpV[i]) : j >= 0 && wetAt(warpU[i], warpV[i], hj, j)) ? SHORE_FAR : 0;
    }
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        let d = shore[i];
        if (d === 0) continue;
        if (x > 0) d = Math.min(d, shore[i - 1] + 1);
        if (y > 0) d = Math.min(d, shore[i - W] + 1);
        if (x > 0 && y > 0) d = Math.min(d, shore[i - W - 1] + 1.41);
        if (x + 1 < W && y > 0) d = Math.min(d, shore[i - W + 1] + 1.41);
        shore[i] = d;
      }
    }
    for (let y = H - 1; y >= 0; y--) {
      for (let x = W - 1; x >= 0; x--) {
        const i = y * W + x;
        let d = shore[i];
        if (d === 0) continue;
        if (x + 1 < W) d = Math.min(d, shore[i + 1] + 1);
        if (y + 1 < H) d = Math.min(d, shore[i + W] + 1);
        if (x + 1 < W && y + 1 < H) d = Math.min(d, shore[i + W + 1] + 1.41);
        if (x > 0 && y + 1 < H) d = Math.min(d, shore[i + W - 1] + 1.41);
        shore[i] = d;
      }
    }
    const hAt = (x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= H ? -1 : hgt[y * W + x]);
    /**
     * Light mode keeps furniture and the doorway whole: they never fade or dissolve at the rim.
     * The doorway is the opening the door stands in and the hall seen through it.
     */
    /** Whether a dot shows a piece of furniture: a raised top, or a side marked as it was drawn. */
    const hmapFurn = (i: number, j: number) =>
      hgt[i] > 0.03 ? hgt[i] < 0.5 || hgt[i] > 0.5 : hgt[i] === -0.5 && hmap[j * 4 + 1] >= 128 && hmap[j * 4 + 3] > 0;
    /** The height of a furniture side at this dot (from the height map), or -1 if it isn't one. */
    const sideH = (ii: number) => {
      const jj = warp[ii];
      if (jj < 0 || hgt[ii] !== -0.5 || hmap[jj * 4 + 1] < 128 || hmap[jj * 4 + 3] === 0) return -1;
      return (hmap[jj * 4] / 255) * 2;
    };
    /** Whether a dot shows the door, its frame or the hall behind it. */
    const doorAt = (i: number, j: number, u: number, v: number) => {
      const hd = hgt[i] > 0.03 ? hgt[i] : heightAt(j);
      if (!(hd >= 0 && hd < 99)) return false;
      const md = 1 + hd * LENS;
      const rx = C.x + (u - C.x) / md;
      const ry = C.y + (v - C.y) / md;
      // (Generous, since the tall frame's height is only known roughly.)
      return rx > DOOR.x0 - FRAME.width - 1.5 && rx < DOOR.x1 + FRAME.width + 1.5 && ry > FLOOR.y1 - FRAME.depth - 1.5 && ry < FLOOR.y1 + 4;
    };
    const keptAt = (i: number, j: number, u: number, v: number, wet: boolean) => {
      const hd = hgt[i] > 0.03 ? hgt[i] : hgt[i] === -0.5 || wet ? heightAt(j) : -1;
      if (!(hd >= 0 && hd < 99)) return false;
      const md = 1 + hd * LENS;
      const rx = C.x + (u - C.x) / md;
      const ry = C.y + (v - C.y) / md;
      // Upright surfaces: furniture marked itself in the height map as it was drawn. Flat ones:
      // a top standing inside the floor.
      const furniture = !wet && (hgt[i] === -0.5 ? hmap[j * 4 + 1] > 128 : hd > 0.03 && rx > FLOOR.x0 + 0.4 && rx < FLOOR.x1 - 0.4 && ry > FLOOR.y0 + 0.4 && ry < FLOOR.y1 - 0.4);
      // The door and its doorway are handled on their own (see doorAt).
      return furniture && !doorAt(i, j, u, v);
    };

    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        const o = i * 4; // this dot, in the bloom image
        const j0 = warp[i];
        let j = j0;
        let p = j * 4; // the offscreen pixel it shows
        const on = SOFT_EDGE && theme !== "light" ? 1 : rim[i]; // no rim on paper either now: the CSS dissolves the painted room's edge (it scattered dots there: theme === "dark") // at night no rounded rim: the CSS mask fades the edges (was rim[i])
        // With the stipple, the dither is half ordered and half a noise that re-rolls every tick, so
        // the dots shimmer like paint rather than sitting in a regular screen.
        const n = stippleTick >= 0 ? 0.5 * BAYER[(y & 3) * 4 + (x & 3)] + 0.5 * hash(x * 1.13 + stippleTick * 7.1, y * 0.79 - stippleTick * 3.7) : BAYER[(y & 3) * 4 + (x & 3)];
        const a = j < 0 ? 0 : src[p + 3] / 255;
        if (a < 0.05 || (on <= (SOFT_EDGE && theme !== "light" ? 0.004 : rimCut[i]) && !(theme === "light" && (keptAt(i, j, warpU[i], warpV[i], wetAt(warpU[i], warpV[i], heightAt(j), j)) || doorAt(i, j, warpU[i], warpV[i]))))) {
          levels[i] = 0;
          out[o + 3] = 0;
          continue;
        }
        const u = warpU[i];
        const v = warpV[i];

        // ===== Under the water? =====
        let hs = heightAt(j);
        let koiShadow = 0; // how much a koi shades this bit of floor, 0 to 1
        let waterline = false; // a dot on the line where the water meets furniture or a wall
        const wet = j >= 0 && wetAt(u, v, hs, j);
        // The foot of a wall under the water's edge: as deep as the floor beside it, so it shades
        // like the rest of the water (its own height would read as above the surface).
        if (wet && hs >= WATER_H) hs = 0;
        let gx = 0;
        let gy = 0;
        if (wet) {
          // The surface: a few slow swells crossing the room, plus rings off each koi's nose.
          const a1 = u * 0.9 + v * 0.35 + t * 1.3;
          const a2 = -u * 0.4 + v * 0.8 - t * 1.1 + 1.7;
          const a3 = u * 0.25 - v * 1.3 + t * 0.9 + 4.1;
          gx = 0.9 * Math.cos(a1) - 0.4 * Math.cos(a2) + 0.25 * Math.cos(a3);
          gy = 0.35 * Math.cos(a1) + 0.8 * Math.cos(a2) - 1.3 * Math.cos(a3);
          for (const hd of heads) {
            const dx = u - hd.x;
            const dy = v - hd.y;
            const d = Math.hypot(dx, dy) || 0.01;
            if (d < 14) {
              const w = Math.cos(d * 1.4 - t * 6) * Math.exp(-d / 4.5) * hd.s * 2.2;
              gx += (dx / d) * w;
              gy += (dy / d) * w;
            }
          }
          // Rings from taps and gulps, spreading out and dying away.
          for (const sp of splashes) {
            const age = t - sp.t0;
            const dx = u - sp.x;
            const dy = v - sp.y;
            const d = Math.hypot(dx, dy) || 0.01;
            const front = age * 9;
            if (d < front + 3) {
              const w = Math.cos((d - front) * 1.3) * Math.exp(-((d - front) ** 2) / 10) * Math.exp(-age * 1.1) * sp.amp * 2.6;
              gx += (dx / d) * w;
              gy += (dy / d) * w;
            }
          }
          // Refraction: what lies below seems to shift with the slope of the surface above it,
          // more the deeper it is.
          const ref = 0.12 + 0.22 * Math.min(1, (WATER_H - Math.max(0, hs)) / WATER_H); // gentle, so edges below don't break up
          const ox = Math.round(gx * ref * sP);
          const oy = Math.round(gy * ref * sP);
          const jx = (j % PW) + ox;
          const jy = Math.floor(j / PW) + oy;
          if (jx >= 0 && jy >= 0 && jx < PW && jy < PH) {
            const j2 = jy * PW + jx;
            const h2 = heightAt(j2);
            if (h2 < WATER_H && src[j2 * 4 + 3] > 12) {
              j = j2;
              p = j * 4;
              hs = h2;
            }
          }
        }

        // ===== Where a koi would show, if one is swimming between here and the surface =====
        // (The koi layer paints them; the room draws the water underneath.)
        if (wet && hs < FISH_H) {
          // Barely bent by the water, so the fish keep their shape.
          const fj = j0 + Math.round(gx * 0.12 * sP) + Math.round(gy * 0.12 * sP) * PW;
          if (fj >= 0 && fj < PW * PH) koiAt[i] = fj;
        }
        // Before, the koi were painted straight into the room's dots here:
        if (false as boolean) {
          const fq = (j0 + Math.round(gx * 0.12 * sP) + Math.round(gy * 0.12 * sP) * PW) * 4;
          const fa = fq >= 0 && fq < fishPx.length ? fishPx[fq + 3] / 255 : 0;
          if (fa > 0.4) {
            const lum = fishPx[fq] / 255;
            const kind = koiKindOf(fishPx[fq + 2]);
            // The blinds' stripes, softened by the water above, so they wash over the fish
            // instead of lining it.
            const sunF = (sunAt(u, v - 1.4, FISH_H) + sunAt(u, v, FISH_H) + sunAt(u, v + 1.4, FISH_H) + sunAt(u, v - 0.7, FISH_H) + sunAt(u, v + 0.7, FISH_H)) / 5;
            const ripple = Math.max(0, Math.sin(u * 1.7 + t * 1.2 + Math.sin(v * 1.3 - t)) * Math.sin(v * 1.5 - t * 0.9 + Math.sin(u * 1.1 + t * 0.7)));
            let fl = lum * (0.66 + 0.3 * sunF + 0.12 * ripple) * (0.5 + 0.5 * on);
            fl = Math.max(0, Math.min(1, fl));
            const step = Math.max(0, Math.min(KOI_STEPS - 1, Math.floor(fl * (KOI_STEPS - 1) + n)));
            const lvl = LEVELS + KOI_STEPS * kind + step;
            levels[i] = lvl;
            const col = PALETTE[lvl];
            out[o] = col[0];
            out[o + 1] = col[1];
            out[o + 2] = col[2];
            out[o + 3] = 255;
            continue;
          }
        }

        let albedo = (src[p] / 255) * a;
        if (wet) {
          // Seen through the water, the floor goes soft: average the paper around this point,
          // wider the deeper it lies, taking only what is underwater too so furniture above
          // the surface doesn't bleed into it.
          const reach = sP * BLUR * (theme === "light" ? LIGHT_SEE.blur : WATER_SEE.blur) * (0.6 + 0.6 * Math.min(1, (WATER_H - Math.max(0, hs)) / WATER_H));
          const jx = j % PW;
          const jy = (j - jx) / PW;
          let sum = albedo;
          let wsum = 1;
          // Two rings of taps, each turned a little from the other so they fill in between.
          for (let ring = 1; ring <= 2; ring++) {
            const rr = (reach * ring) / 2;
            const w = ring === 1 ? 1 : 0.7;
            for (let k = 0; k < 8; k++) {
              const ang = (k + (ring === 2 ? 0.5 : 0)) * (Math.PI / 4);
              const qx = Math.round(jx + Math.cos(ang) * rr);
              const qy = Math.round(jy + Math.sin(ang) * rr);
              if (qx < 0 || qy < 0 || qx >= PW || qy >= PH) continue;
              const q = qy * PW + qx;
              if (src[q * 4 + 3] < 13 || heightAt(q) >= WATER_H) continue;
              sum += (src[q * 4] / 255) * (src[q * 4 + 3] / 255) * w;
              wsum += w;
            }
          }
          albedo = sum / wsum;
        }
        let L: number;
        let sunHere = 0;
        if (src[p + 2] > 128) {
          L = albedo; // gives off its own light
        } else {
          // Sun: trace this point back up towards the window.
          let sun = 0;
          let occlusion = 1; // how much of the room's soft ambient light reaches here
          const g = src[p + 1];
          if (g > 0) {
            const h = (g - 1) / 200;
            const m = 1 + h * LENS;
            const fx = C.x + (u - C.x) / m;
            const fy = C.y + (v - C.y) / m;
            if (h < 0.03) {
              // The floor darkens into the corners and along the foot of each wall, and under
              // and around furniture.
              const wall = Math.min(fx - FLOOR.x0, FLOOR.x1 - fx, fy - FLOOR.y0, FLOOR.y1 - fy);
              const ao = Math.max(0, Math.min(1, wall / 10));
              occlusion = (0.5 + 0.5 * ao * ao * (3 - 2 * ao)) * (shadow[p + 3] > 120 ? 0.72 : 1);
              // On paper the water keeps one even tint right up to the walls, so its edge there is
              // crisp instead of fading in as the floor darkens along their foot.
              if (theme === "light" && wet) occlusion = shadow[p + 3] > 120 ? 0.72 : 1;
            }
            const d = fy - FLOOR.y0;
            const hw = h / WALL_H + d / SUN.dy; // where on the window the ray comes from, as a share of the wall
            if (d > 0 && hw > WIN.h0 && hw < WIN.h1) {
              const xw = sunBack(fx, hw - h / WALL_H);
              if (xw > wx0 && xw < wx1 && Math.abs(xw - (WIN.x0 + WIN.x1) / 2) > 0.7) {
                // Soft at the sides, broken into stripes by the slats.
                const side = Math.min(1, (xw - wx0) / 1.2, (wx1 - xw) / 1.2);
                const slat = ((hw - WIN.h0) / SLAT) % 1;
                sun = side * (slat < 0.36 ? 0.08 : 1);
                if (h < 0.03 && shadow[p + 3] > 120) sun = 0;
              }
            }
            if (wet) {
              // Underwater the blinds' stripes and the shadows go soft too: gather the sun from a
              // little patch around this point instead of one exact ray.
              const R = 1.6;
              const pxR = Math.round(R * sP);
              const jx = j % PW;
              const jy = (j - jx) / PW;
              let acc = 0;
              for (let a2 = -1; a2 <= 1; a2++) {
                for (let b2 = -1; b2 <= 1; b2++) {
                  let s2 = sunAt(u + a2 * R, v + b2 * R, h);
                  const qx = jx + a2 * pxR;
                  const qy = jy + b2 * pxR;
                  if (h < 0.03 && qx >= 0 && qy >= 0 && qx < PW && qy < PH && shadow[(qy * PW + qx) * 4 + 3] > 120) s2 = 0;
                  acc += s2;
                }
              }
              sun = acc / 9;
            }
          }
          // Sunlight bounced off the floor warms the whole room a little, most near the patch.
          const bounce = Math.exp(-((u - 60) ** 2 + (v - 72) ** 2) / 1500);
          // The two lamps: the desk lamp over the papers and the bedside one.
          const desk = ((u - DESK_LAMP[0]) ** 2 + (v - DESK_LAMP[1]) ** 2) / 22; // a small pool round the lamp, so the rest of the desk falls into shade (was / 70, which lit the whole desk evenly)
          const bed = ((u - BED_LAMP[0]) ** 2 + (v - BED_LAMP[1]) ** 2) / 55;
          const lamps = 0.45 * Math.exp(-desk) + 0.4 * Math.exp(-bed); // desk lamp: 0.55, then 0.3; brighter again now its pool is small
          sunHere = sun;
          L = albedo * ((0.45 + 0.42 * bounce) * occlusion + 1.1 * lamps + 1.3 * SUN_BRIGHT * sun);

          // Depth: tops of furniture catch more of the room's light than the floor, their edges
          // facing the window shine, their sides fall into shade, and they drop a shadow south.
          const hh = hgt[i];
          if (hh > 0.03) {
            L *= 1.18;
            const north = hAt(x, y - 1);
            if (north < hh - 0.02) L += 0.1 * albedo + 0.03;
          } else if (hh === -0.5) {
            // A wall (or a furniture side). Walls brighten from their dark foot up to their top,
            // so their height reads; how far a point sits outside the floor says how high it is.
            const ox = Math.max(FLOOR.x0 - u, u - FLOOR.x1) / ((C.x - FLOOR.x0) * LENS * WALL_H);
            const oy = Math.max(FLOOR.y0 - v, v - FLOOR.y1) / ((C.y - FLOOR.y0) * LENS * WALL_H);
            const up = Math.max(0, Math.min(1, Math.max(ox, oy)));
            // Near the top they sink back into shadow, so the rim fades gently and the eye stays
            // on the floor and furniture.
            const top = Math.max(0, Math.min(1, (up - 0.55) / 0.45));
            // L *= ox > 0 || oy > 0 ? WALL_BRIGHT * (0.55 + 0.6 * up) * (1 - 0.35 * top * top * (3 - 2 * top)) : 0.72; // (still so in light mode)
            // At night, after the warm inspo: a deep foot where wall meets floor, rising to a lit top
            // rim with no sinking back, and a dark seam down each corner where two walls meet.
            const seam = ox > 0 && oy > 0 ? 1 - WALL_DEPTH.seam * Math.exp(-Math.abs(ox - oy) / 0.03) : 1;
            L *=
              ox > 0 || oy > 0
                ? theme !== "light"
                  ? WALL_BRIGHT * (WALL_DEPTH.foot + (WALL_DEPTH.top - WALL_DEPTH.foot) * up) * seam
                  : WALL_BRIGHT * (0.55 + 0.6 * up) * (1 - 0.35 * top * top * (3 - 2 * top))
                : 0.72;
          } else {
            let cast = 0;
            for (let k = 1; k <= 3; k++) {
              if (hAt(x, y - k) > hh + 0.06 || hAt(x - k, y - k) > hh + 0.06) cast = Math.max(cast, 1 - (k - 1) * 0.28);
            }
            L *= 1 - 0.45 * cast;
          }
        }
        // Ink outlines wherever the painted surface changes, so pieces read against each other.
        const ar = x + 1 < W ? alb[i + 1] : alb[i];
        const ad = y + 1 < H ? alb[i + W] : alb[i];
        const al = x > 0 ? alb[i - 1] : alb[i];
        const au = y > 0 ? alb[i - W] : alb[i];
        const edge = Math.max(Math.abs(alb[i] - ar), Math.abs(alb[i] - ad), Math.abs(alb[i] - al), Math.abs(alb[i] - au));
        if (edge > 0.12 && alb[i] < Math.max(ar, ad, al, au) && (!wet || theme === "light" || WATER_SEE.edges < 1)) L *= wet ? (theme === "light" ? LIGHT_SEE.edges : WATER_SEE.edges) : theme === "light" ? LIGHT_OUTLINE : 0.62; // on paper the floor's edges show faintly through the water

        if (wet) {
          const depth = WATER_H - Math.max(0, hs);
          // Water swallows light the deeper it goes, and flattens what lies below, so the floor
          // reads as seen through something rather than as the floor itself.
          L = L * (0.5 + 0.5 * Math.exp(-depth * 8));
          L = 0.07 + (L - 0.07) * (theme === "light" ? LIGHT_SEE.keep : WATER_SEE.keep);
          // Caustics: the rippling surface gathers the light into a moving net on the floor,
          // brightest where the sun comes through.
          // Two sets of wavy ridges, each bent by the other, cross into a net of thin bright lines.
          // The pond's honeycomb: bright along the walls between drifting cells, bent into curves.
          const wx = u + Math.sin(v * CAUSTIC_WARP_F + t * 0.4) * CAUSTIC_WARP;
          const wy = v + Math.sin(u * CAUSTIC_WARP_F - t * 0.35) * CAUSTIC_WARP;
          const cgx = Math.floor(wx / CAUSTIC_CELL) + 1;
          const cgy = Math.floor(wy / CAUSTIC_CELL) + 1;
          let f1 = 1e9;
          let f2 = 1e9;
          for (let oy = -1; oy <= 1; oy++) {
            const gy2 = cgy + oy;
            if (gy2 < 0 || gy2 >= CGH) continue;
            for (let ox = -1; ox <= 1; ox++) {
              const gx2 = cgx + ox;
              if (gx2 < 0 || gx2 >= CGW) continue;
              const k = gy2 * CGW + gx2;
              const ddx = cpx[k] - wx;
              const ddy = cpy[k] - wy;
              const d = ddx * ddx + ddy * ddy;
              if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
            }
          }
          const ce = (Math.sqrt(f2) - Math.sqrt(f1)) / (CAUSTIC_CELL * 0.075);
          const caustic = Math.exp(-ce * ce * 1.4) * 0.85 + Math.exp(-ce * 0.7) * 0.15;
          // Sun glints blinking on and off along the bright lines, as in the pond.
          // (On paper they sparkle across all the open water, as on the pond, not only in the sun.)
          // (Light mode's are off now; they were:
          // if (caustic > 0.55 && (sunHere > 0.3 || theme === "light") && hash(x + glintTick * 31, y - glintTick * 17) > (theme === "light" ? 0.9 : 0.95)) L += theme === "light" ? 0.45 : 0.2;)
          if (theme !== "light" && caustic > 0.55 && sunHere > 0.3 && hash(x + glintTick * 31, y - glintTick * 17) > 0.95) L += 0.2;
          L += caustic * (0.07 + 0.12 * albedo + 0.5 * sunHere * albedo);
          // The koi's shadows on the floor, as in the pond: thrown down and to the right, a clear
          // way from each fish, soft-edged, and darker where the sun comes through. A point is in
          // shadow if a fish is up and to the left of it, so look back that way.
          if (hs < FISH_H) {
            const depthK = (FISH_H - Math.max(0, hs)) / FISH_H; // shallower floor, shorter shadow
            const bx = (p >> 2) % PW - Math.round(KOI_SHADOW.x * depthK * sP);
            const by = Math.floor((p >> 2) / PW) - Math.round(KOI_SHADOW.y * depthK * sP);
            let fs = 0;
            for (const [ox, oy, w] of [[0, 0, 0.4], [1, 0, 0.15], [-1, 0, 0.15], [0, 1, 0.15], [0, -1, 0.15]] as const) {
              const qx = bx + ox;
              const qy = by + oy;
              if (qx >= 0 && qy >= 0 && qx < PW && qy < PH) fs += (fishPx[(qy * PW + qx) * 4 + 3] / 255) * w;
            }
            koiShadow = Math.min(1, fs * (1 + 0.4 * sunHere)); // laid on last, below
          }
          // The surface: sun on the water, broken by the blinds into stripes that glint as the
          // water moves, and a faint sheen everywhere else.
          const sunW = (sunAt(u, v - 0.6, WATER_H) + sunAt(u, v, WATER_H) + sunAt(u, v + 0.6, WATER_H)) / 3;
          const glint = Math.max(0, Math.min(1, (gx * 0.45 - gy * 0.75) * 0.5)) ** 3;
          L += SUN_BRIGHT * sunW * (0.15 + 1.1 * glint) + 0.025;
          // Crests of the swell catch the room's light everywhere: long soft bands drifting
          // across the whole surface, and the troughs between them dip a little darker.
          const slope = -(gx * 0.6 + gy * 0.8) / 2.2;
          L += Math.max(0, Math.min(1, slope)) ** 2 * 0.2 - Math.max(0, Math.min(1, -slope)) ** 2 * 0.05;
          // The shoreline: a bright lapping edge where the water meets the walls and furniture,
          // with a ripple or two travelling out from it.
          const sd = shore[i];
          if (sd < SHORE && theme !== "light") { // (on paper it softened the water's edge at the walls)
            const fall = 1 - sd / SHORE;
            const lap = 0.5 + 0.5 * Math.sin(sd * 1.6 - t * 2.4 + (u + v) * 0.15);
            L += fall * fall * fall * (0.015 + 0.045 * lap); // just a faint lapping glow, no hard line
          }
          // The waterline: where the surface meets a piece of furniture or a wall, a thin bright
          // line of water, so you can see how deep everything stands.
          // Measured on the surface itself, against each piece's footprint, so the line runs
          // dead straight along every side rather than following the dots. (Night only: on paper it
          // was tried as a fine deeper line, if (theme === "light" || theme !== "light") {.)
          if (theme !== "light") {
            const wx = C.x + (u - C.x) / mW;
            const wy = C.y + (v - C.y) / mW;
            const reach = WATERLINE.width * (VW / W);
            for (const [x0, y0, x1, y1] of WATERLINE_PIECES) {
              const dd = Math.hypot(Math.max(x0 - wx, 0, wx - x1), Math.max(y0 - wy, 0, wy - y1));
              if (dd < reach) {
                waterline = true;
                break;
              }
            }
          }
          // Shallower water near its edges lets more light through, so it shades off softly.
          if (theme !== "light") L *= 1 + 0.35 * (1 - Math.min(1, sd / SHORE_FAR));
        }
        // The parts you can hover glow faintly, with a slow breath, and light up when hovered.
        // At night that's more light; on paper it's more ink (below), so it reads the same way.
        let spotGlow = 0;
        let doorLift = 0;
        let hoverPiece = false; // this dot is part of the piece being hovered
        let sparkle = 0; // a glint of glitter on a piece of furniture
        let halo = 0; // the glow round a clickable piece here, 0 to 1
        let clickable = false; // this dot is part of a piece you can hover
        let glitterScale = 1; // the desk, full of edges, glints a little less
        if (anyGlow && !wet) {
          const hd = hgt[i] > 0.03 ? hgt[i] : hgt[i] === -0.5 ? heightAt(j) : -1;
          if (hd > 0 && hd < 99) {
            const md = 1 + hd * LENS;
            const dxr = C.x + (u - C.x) / md;
            const dyr = C.y + (v - C.y) / md;
            for (const sp of SPOTS) {
              const g = glow[sp.id];
              const z = sp.zone;
              if (g > 0 && hd > sp.minH && dxr > z.x0 && dxr < z.x1 && dyr > z.y0 && dyr < z.y1) {
                const breath = 1; // steady: no pulsing
                spotGlow = g * breath;
                // While hovered, the piece itself dims a little so the label reads over it, and the
                // light stays on everything round it (the wall, the floor beside it).
                const dim = hot === sp.id && (hmapFurn(i, j) || sp.id === "visitors");
                if (dim) hoverPiece = true; // settled to one common level once the rim is applied
                if (hmapFurn(i, j) || sp.id === "visitors") {
                  clickable = true;
                  if (theme !== "light") L *= 1 + CLICK_LIFT; // the pieces you can open sit a little brighter
                  glitterScale = sp.id === "work" ? GLITTER.desk : 1;
                }
                else if (theme !== "light") L = L * (1 + 0.45 * spotGlow) + 0.06 * spotGlow;
                // The door sits down in the dark rim, so it gets its own lift after the rim (below).
                if (sp.id === "visitors") doorLift = 1;
                break;
              }
            }
          }
        }
        // Glitter: dots that catch the light and twinkle off, scattered differently each moment.
        // The pieces you can hover glint mostly along their edges, with the odd glint inside;
        // the rest of the furniture only now and then, so the clickable ones stand apart.
        if (clickable || (!wet && hmapFurn(i, j))) {
          const hc = hgt[i];
          const edgeHere =
            Math.abs(hAt(x + 1, y) - hc) > 0.02 || Math.abs(hAt(x - 1, y) - hc) > 0.02 || Math.abs(hAt(x, y + 1) - hc) > 0.02 || Math.abs(hAt(x, y - 1) - hc) > 0.02;
          const chance = clickable ? (edgeHere ? GLITTER.edge : GLITTER.inside) * glitterScale : GLITTER.other;
          const tw = Math.floor(t * GLITTER.rate);
          if (hash(x * 1.3 + tw * 37.1, y * 0.7 - tw * 19.7) > 1 - chance) sparkle = clickable ? GLITTER.strength : GLITTER.strength * 0.6;
        }
        if (theme !== "light") L = L * EXPOSURE + EXPOSURE_LIFT; // the whole room a touch brighter
        // A gentle S-curve: deeper darks, brighter lights, livelier middle.
        L = Math.max(0, L);
        L = Math.min(1.2, L);
        const c = Math.min(1, L);
        L = c * c * (3 - 2 * c) * 0.45 + L * 0.55;
        L += (hash(x, y) - 0.5) * 0.035; // paper grain
        // The koi's shadows go on last, so the water's sparkle doesn't wash them out.
        if (koiShadow > 0 && theme !== "light") L *= 1 - KOI_SHADOW.dark * koiShadow;
        if (theme === "light") {
          // Ink instead of light: stretch the room's brightness across the ink ramp, the
          // brightest spots on bare paper and the darkest in the deepest ink, then let the rim
          // fade back to paper.
          let ink = Math.min(1, Math.max(0, (INK.paper - L) / (INK.paper - INK.deep)));
          // Furniture gets its own, wider range: tops pale where the light falls and deeper away
          // from it, sides clearly in shade, so each piece reads as a solid with form.
          const furn = !wet && hmapFurn(i, j);
          if (furn) {
            ink = Math.min(1, Math.max(0, (FURN_INK.paper - L) / (FURN_INK.paper - FURN_INK.deep)));
            // The same treatment wherever a piece stands: tops a touch lighter, sides a touch deeper,
            // and the far, shadowed end of the room lifted, so nothing lower down prints heavier.
            const far = Math.min(1, Math.max(0, (v - FLOOR.y0) / (FLOOR.y1 - FLOOR.y0)));
            ink *= 1 - 0.35 * far;
            ink = hgt[i] > 0.03 ? ink * 0.85 : Math.min(1, ink * 1.08 + 0.03);
            ink = Math.min(1, Math.max(0, 0.5 + (ink - 0.5) * FURN_CONTRAST.gain + FURN_CONTRAST.lift));
          }
          if (wet) {
            ink *= LIGHT_SEE.ink; // clear water: a light tint over the floor
            // Deeper where it meets the walls and furniture, clearing towards the open middle, so
            // the water has shape and its edges read without a hard line.
            // (Off now: the water is one even tint, its edges crisp against the walls and furniture.
            // const sdN = Math.min(1, shore[i] / SHORE_FAR);
            // ink *= LIGHT_SEE.middle + (LIGHT_SEE.edge - LIGHT_SEE.middle) * (1 - sdN * sdN * (3 - 2 * sdN));)
            ink *= LIGHT_SEE.middle;
            ink += koiShadow * KOI_SHADOW.light * (1 - ink); // the koi's shadows, inked in
          }
          const kept = keptAt(i, j, u, v, wet);
          // The walls recede at night because they're dim; in ink, dim would mean the most
          // colour, so the walls (upright surfaces outside the floor) print much lighter.
          let walled = false; // a dot on the walls (or on something hung there)
          if (!wet && !kept && hgt[i] === -0.5 && !doorAt(i, j, u, v) && (u < FLOOR.x0 || u > FLOOR.x1 || v < FLOOR.y0 || v > FLOOR.y1))
          {
            walled = true;
            // Capped, so the corner seams don't print as dark bars; then shaded from a deeper
            // ink at the foot of the wall to a pale one at its top.
            const ox = Math.max(FLOOR.x0 - u, u - FLOOR.x1) / ((C.x - FLOOR.x0) * LENS * WALL_H);
            const oy = Math.max(FLOOR.y0 - v, v - FLOOR.y1) / ((C.y - FLOOR.y0) * LENS * WALL_H);
            const up = Math.max(0, Math.min(1, Math.max(ox, oy)));
            // (It was the room's own ink, capped and shaded, which came out flat with no edges:
            // ink = Math.min(ink * LIGHT_WALL, LIGHT_WALL_MAX) * (LIGHT_WALL_SHADE.top + (LIGHT_WALL_SHADE.foot - LIGHT_WALL_SHADE.top) * (1 - up));)
            // Now a pale wash of their own: a soft ombré from the foot up, the side walls a shade
            // apart from the end walls, and fine lines where they meet each other, the floor and the top.
            const shared = Math.min(ink * LIGHT_WALL, LIGHT_WALL_MAX); // the room's light and shade on them, kept faintly
            const sideWall = ox > oy; // east and west, against north and south
            const seam = Math.abs(ox - oy) < WALL_INK.seamW && up > 0.02; // the corner where two walls meet
            const rim = up > 1 - WALL_INK.lineW || up < WALL_INK.lineW; // their top and their foot
            ink =
              WALL_INK.base +
              WALL_INK.ombre * (1 - up) * (1 - up * 0.35) + // the ombré: deepest at the foot, easing out towards the top
              (sideWall ? WALL_INK.side : 0) +
              shared * WALL_INK.shade +
              (seam || rim ? WALL_INK.line : 0) +
              (edge > 0.12 ? WALL_INK.line * 0.6 : 0);
          }
          // Fade towards the paper at the rim, and beyond the tops of the walls, where the dark
          // room sinks into black; otherwise the dark ground round the room prints as a heavy band.
          const beyond = Math.max(TOP.x0 - u, u - TOP.x1, TOP.y0 - v, v - TOP.y1);
          // Past the wall tops the dark ground would print deeper than the pale walls beside it,
          // a speckled border round the fade; it gets no more ink than the tops of the walls.
          if (!kept && beyond > 0) ink = Math.min(ink, LIGHT_WALL_MAX * LIGHT_WALL_SHADE.top);
          const away = Math.min(1, Math.max(0, 1 - (beyond + LIGHT_EDGE_IN) / LIGHT_EDGE));
          // The same fade as at night: the rim's dots thin out, and what's left pales towards the paper
          // as the night's darkens towards black. (It faded steeper, and away beyond the wall tops:
          // kept ? 1 : Math.pow(on, LIGHT_RIM) * (0.08 + 0.92 * away * away))
          // (Then exactly the night's, kept ? 1 : 0.45 + 0.55 * on, but on paper that left the dark
          // ground beyond the walls printing as a dark border.) Now the night's shape, fading all
          // the way to the paper, and beyond the wall tops too.
          let fade = kept ? 1 : on * (0.08 + 0.92 * away * away);
          // The door and its frame run from their own full colour where they meet the water to
          // exactly the faded walls' colour at the bottom, a smooth light-to-dark ramp between.
          if (!wet && doorAt(i, j, u, v)) {
            // Pushed up and down a little by blotchy noise, so the ramp's end is ragged like the rim.
            const vv = v + (valueNoise(x, y, 7 * (3 / CELL_PX), 4) - 0.5) * DOOR_FADE.ragged;
            const d0 = Math.min(1, Math.max(0, (vv - DOOR_FADE.from) / (DOOR_FADE.to - DOOR_FADE.from)));
            const d = d0 * d0 * (3 - 2 * d0);
            const wallInk = Math.min(ink * LIGHT_WALL, LIGHT_WALL_MAX); // what a wall here would get
            ink = ink + (wallInk - ink) * d;
            fade = 1 + (fade - 1) * d; // and the walls' fade at the bottom
          }
          // In one ink the colours would all print alike, so each colour gets its own depth of
          // green instead: the books, notes, records and bedding stand apart from the wood.
          if (LIGHT_MONO && !wet) {
            const b = src[p + 2];
            const m = b > 128 ? (b >= 252 ? 0 : Math.round((b - 128) / 8)) : Math.round(b / 8);
            // Things hung on the walls (the curtains, the posters) get more, since the walls print so pale.
            const tone = (MONO_TONE[m] ?? 0) + (walled && m !== M.PLASTER && m !== M.WARM ? MONO_ON_WALL : 0);
            ink = Math.min(1, Math.max(0, ink + tone));
          }
          // Glitter on paper: a glint knocks the ink back towards the paper where it's deep, and
          // inks a dot where it's pale, so it twinkles on any shade. (It only showed at night.)
          if (sparkle > 0) ink = ink > 0.35 ? ink * (1 - LIGHT_GLINT * sparkle) : Math.min(1, ink + LIGHT_GLINT * sparkle);
          // On paper the highlight lifts towards the light rather than adding ink, so a hovered
          // piece brightens instead of going dark and dull.
          // Only while hovered: the faint glow at rest paled the pieces you can click (the desk, the
          // bookshelf, the record player, the door) until their details washed out.
          // (It was: if (spotGlow > 0) ink *= 1 - 0.5 * spotGlow;)
          if (hoverPiece) ink *= 1 - 0.5 * spotGlow;
          L = Math.pow(ink, INK.gamma) * fade;
        } else {
          L *= 0.45 + 0.55 * on;
          // The door sits in the dark rim, so it's lifted steadily at rest to read like the desk and
          // record player; hovering adds only the gentle lift it always had.
          if (doorLift && !hoverPiece) L += DOOR_REST;
          // A hovered piece (the door too) settles to the same dim level as every other, keeping a
          // little of its own shading, so its label reads the same way over each.
          if (hoverPiece) L = HOVER_LEVEL + (Math.min(L, 1) - HOVER_LEVEL) * 0.25;
          // And a soft light on the wall round the hovered piece, as if it lit up behind.
          else if (hotZone && hgt[i] === -0.5 && !hmapFurn(i, j)) {
            const hw = heightAt(j);
            if (hw < 99) {
              const mw = 1 + hw * LENS;
              const rx = C.x + (u - C.x) / mw;
              const ry = C.y + (v - C.y) / mw;
              const dx = Math.max(hotZone.x0 - rx, 0, rx - hotZone.x1);
              const dy = Math.max(hotZone.y0 - ry, 0, ry - hotZone.y1);
              L += HOVER_WALL.light * Math.exp(-Math.hypot(dx, dy) / HOVER_WALL.reach) * (1 - 0.4 * Math.min(1, hw / WALL_H));
            }
          }
          // The soft light round each part you can click, at rest too, on whatever lies round it.
          if (haloZones.length && !clickable && !hoverPiece && j >= 0) {
            const hh = wet ? WATER_H : hgt[i] > 0.03 ? hgt[i] : heightAt(j);
            if (hh >= 0 && hh < 99) {
              const mh = 1 + hh * LENS;
              const rx = C.x + (u - C.x) / mh;
              const ry = C.y + (v - C.y) / mh;
              for (const z of haloZones) {
                // Above the piece's own height, the wall counts as further away.
                const d = Math.hypot(Math.max(z.x0 - rx, 0, rx - z.x1), Math.max(z.y0 - ry, 0, ry - z.y1), Math.max(0, hh - z.top) * HALO.up);
                if (d > 0 && d < HALO.reach * 4) {
                  const g = Math.exp(-d / HALO.reach) * on;
                  L += HALO.light * g;
                  halo = Math.max(halo, g);
                }
              }
            }
          }
          L += sparkle;
        }
        // A piece of furniture's side below the surface: seen through the water.
        let submerged = false;
        if (waterline) L += theme === "light" ? LIGHT_WATERLINE : WATERLINE.light; // on paper, more ink: a deeper line
        if (WATERLINE.sides && theme !== "light" && !wet && sideH(i) >= 0 && sideH(i) < WATER_H) {
          submerged = true;
          L = 0.07 + (L - 0.07) * WATER_SEE.keep;
          // (A line here too, where the side leaves the water, came out jagged: the sides'
          // heights step from dot to dot. The straight line on the surface does the job.)
        }
        const k0 = Math.max(0, Math.min(last, Math.floor(L * last + n)));
        let k = k0;
        // Seen through the water: its greenish blue. On paper the water is see-through: a share of
        // the dots under it print in the floor's own greens, so the floor reads through the cyan
        // like a second ink (dithered on a pattern of its own, so it doesn't line up with the shading).
        const throughWater = theme === "light" && hash(x * 0.71 + 3.1, y * 1.37 + 7.3) < LIGHT_SEE.through;
        if (waterline && k0 > 0) k = WATER_BASE + k0; // the waterline, in the water's own colour
        else if ((wet || submerged) && k0 > 0 && !throughWater) { // (dark mode only, before the light mode trial)
          // Under the water: whatever lies there, in its own colour tinted with the water's.
          const b = src[p + 2];
          const m = b > 128 ? (b >= 252 ? 0 : Math.round((b - 128) / 8)) : Math.round(b / 8);
          k = WET_BASE + (m <= MAT_RAMPS.length ? m : 0) * LEVELS + k0;
        } else if (wet && k0 > 0 && !throughWater) k += WATER_BASE;
        else if (k0 > 0) { // (dark mode only, before the light mode trial)
          // Out of the water: the shade in the colour of whatever was painted here.
          const b = src[p + 2];
          const m = b > 128 ? (b >= 252 ? 0 : Math.round((b - 128) / 8)) : Math.round(b / 8);
          if (m > 0 && m <= MAT_RAMPS.length) k = MAT_BASE + (m - 1) * LEVELS + k0;
        }
        // In the glow, a share of the dots (more near the piece) print in its off-white, scattered.
        // (Before, the glow only brightened each dot in its own colour.)
        // They're never darker than a soft mid tone, so the glow shows on the dark water too.
        if (halo > 0 && (k0 > 0 || wet) && hash(x * 1.31 + 5.7, y * 0.87 + 2.9) < halo * HALO.white) k = GLOW_BASE + Math.min(last, Math.max(k0, Math.floor((HALO.floor + 0.35 * halo) * last + n)));
        levels[i] = k;
        const col = PALETTE[k];
        out[o] = col[0];
        out[o + 1] = col[1];
        out[o + 2] = col[2];
        out[o + 3] = k === 0 ? 0 : 255;
      }
    }
    bctx.putImageData(image, 0, 0);

    const FW = W * S;
    // const NH = STIPPLE.hues.length; // for the pastel patches
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        // Each dot leans warm, cool or neither, re-rolled with the shimmer.
        // const v = stippleTick >= 0 ? Math.floor(hash(x * 0.93 - stippleTick * 2.9, y * 1.21 + stippleTick * 5.3) * (STIPPLE.hues.length + 1)) : 0;
        // A pastel per dot from slow drifting patches (pink into lavender into sky...), with a
        // shimmering scatter at their borders; a random pastel per dot averaged out to grey.
        const v = 0; // each thing in its own colour
        /* (The pastel patches, removed:)
        if (stippleTick >= 0) {
          const u = 0.5 + 0.25 * (Math.sin(x * 0.035 + y * 0.012 + t * 0.15) + Math.sin(y * 0.03 - x * 0.017 - t * 0.11));
          const j = u + (hash(x * 0.93 - stippleTick * 2.9, y * 1.21 + stippleTick * 5.3) - 0.5) * STIPPLE.scatter;
          v = 1 + Math.min(NH - 1, Math.max(0, Math.floor(j * NH)));
        }
        */
        const sp = sprite[levels[y * W + x] + v * P];
        let o = y * S * FW + x * S;
        for (let r = 0, q = 0; r < S; r++, o += FW) {
          for (let c = 0; c < S; c++, q++) screen32[o + c] = sp[q];
        }
      }
    }
    ctx.putImageData(screen, 0, 0);
  };

  return {
    resize,
    /** Draw one frame; returns where the koi show, for the page's koi layer. */
    draw(state: FrameState) {
      if (state.theme !== theme) {
        theme = state.theme;
        PALETTE = THEMES[theme].palette;
      }
      hot = state.hot;
      clickable = state.clickable;
      koi = state.koi;
      splashes = state.splashes;
      drawKoiPicture(fctx, koi, theme, W, PAD, PW, PH);
      render(state.time);
      return koiAt;
    },
  };
}

export type Spots = Record<SpotId, { label: string; icon?: ReactNode; onOpen?: () => void }>;

export default function Room({ spots }: { spots: Spots }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLDivElement>(null);
  const spotsRef = useRef(spots);
  spotsRef.current = spots;
  // The canvas in the markup is the koi's layer, and takes the pointer; the room's own canvases
  // (its dots, and the bloom over everything) are made in the effect, since once handed to the
  // worker a canvas can't be handed over again (React mounts the effect twice in development).
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    const koiLayer = canvas;
    const kctx = koiLayer.getContext("2d");
    const fishCanvas = document.createElement("canvas"); // the koi, as brightness and colour tag
    const fctx = fishCanvas.getContext("2d", { willReadFrequently: true });
    if (!kctx || !fctx) return;
    // The room's dots, under the koi, and the bloom, over them.
    const roomCanvas = document.createElement("canvas");
    roomCanvas.setAttribute("aria-hidden", "true");
    roomCanvas.className = "pointer-events-none absolute inset-0 h-full w-full";
    const bloom = document.createElement("canvas");
    bloom.setAttribute("aria-hidden", "true");
    bloom.className = "room-bloom pointer-events-none absolute inset-0 h-full w-full";
    wrap.insertBefore(roomCanvas, canvas);
    canvas.after(bloom);

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const sprites: Record<string, Uint32Array[]> = {};
    let theme = pageTheme();

    // The page's own copy of the layout: for the pointer (where it is in the room) and the koi layer.
    let W = 0;
    let H = 0;
    let S = 3;
    let PW = 0;
    let PH = 0;
    let PAD = 0;
    let phone = false; // the window is phone-sized (see PHONE_W)
    let warpU = new Float32Array(0);
    let warpV = new Float32Array(0);
    let rim = new Float32Array(0);
    // The koi have a layer of their own over the room, redrawn far more often than the room, so
    // they swim smoothly even when the room itself is drawn only a few times a second. The renderer
    // sends back, for each dot, where a koi there would be seen (the fish picture's pixel, or -1
    // where none can show: above the water, under furniture); the layer paints just those dots.
    let koiAt = new Int32Array(0);
    let koiImage: ImageData | null = null;
    let koi32 = new Uint32Array(0);
    let koiDirty: [number, number, number, number] | null = null; // the dots painted last time
    let fishSun: (u: number, v: number, h: number) => number = () => 0; // the room's sun, as last drawn

    // The renderer: in a worker where the browser can hand a canvas over, or else right here.
    type Renderer = { resize: (W: number, H: number, S: number, phone: boolean) => void; draw: (state: FrameState) => void; dispose: () => void };
    let busy = false; // a frame is being drawn
    let queued: number | null = null; // a frame asked for meanwhile
    let cost = 0; // a running average of how long a frame takes, in ms
    let lastPaintTime = 0;
    const drawn = (at: Int32Array, time: number, took: number) => {
      busy = false;
      cost = cost === 0 ? took : cost * 0.8 + took * 0.2;
      if (at.length === W * H) {
        koiAt = at as Int32Array<ArrayBuffer>;
        fishSun = sunFor(time / 1000);
        paintKoi(Math.max(time, lastPaintTime));
      }
      if (queued !== null) {
        const q = queued;
        queued = null;
        requestDraw(q);
      }
    };
    let renderer: Renderer;
    const offscreen = typeof roomCanvas.transferControlToOffscreen === "function" && typeof Worker !== "undefined";
    if (offscreen) {
      const worker = new Worker(new URL("./room.worker.ts", import.meta.url));
      const canvasOff = roomCanvas.transferControlToOffscreen();
      const bloomOff = bloom.transferControlToOffscreen();
      worker.postMessage({ type: "init", canvas: canvasOff, bloom: bloomOff }, [canvasOff, bloomOff]);
      worker.onmessage = (e: MessageEvent<{ type: "drawn"; koiAt: Int32Array; time: number; took: number }>) => {
        if (e.data.type === "drawn") drawn(e.data.koiAt, e.data.time, e.data.took);
      };
      renderer = {
        resize: (w, h, sc, ph) => worker.postMessage({ type: "resize", W: w, H: h, S: sc, phone: ph }),
        draw: (state) => worker.postMessage({ type: "draw", state }),
        dispose: () => worker.terminate(),
      };
    } else {
      const local = createRoomRenderer(roomCanvas, bloom, () => document.createElement("canvas"));
      renderer = {
        resize: local.resize,
        draw: (state) => {
          const t0 = performance.now();
          const at = local.draw(state);
          drawn(at.slice(), state.time, performance.now() - t0);
        },
        dispose: () => {},
      };
    }

    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      const cellPx = CELL_PX;
      const nextW = Math.max(80, Math.round(rect.width / cellPx));
      // As tall as the box (the room's shape, except on a phone, where it's the whole screen).
      // (Was always the room's shape: Math.round(nextW / ASPECT).)
      const nextH = Math.max(40, Math.round(rect.height / cellPx));
      const nextS = Math.max(2, Math.round(cellPx * Math.min(2, window.devicePixelRatio || 1)));
      const nextPhone = window.innerWidth < PHONE_W;
      if (nextW === W && nextH === H && nextS === S && nextPhone === phone) return;
      W = nextW;
      H = nextH;
      S = nextS;
      phone = nextPhone;
      ({ PAD, PW, PH, warpU, warpV, rim } = roomLayout(W, H, phone));
      fishCanvas.width = PW;
      fishCanvas.height = PH;
      koiLayer.width = W * S;
      koiLayer.height = H * S;
      koiImage = kctx.createImageData(W * S, H * S);
      koi32 = new Uint32Array(koiImage.data.buffer);
      koiDirty = null;
      koiAt = new Int32Array(W * H).fill(-1);
      sprites[theme + S] ??= buildSprites(S, theme);
      renderer.resize(W, H, S, phone);
    };

    // ===== The koi: a showa and a golden ogon, swimming the open water between the furniture =====
    type Koi = Pick<Fish, "path" | "spine" | "heading" | "length" | "width" | "swim" | "beat" | "phase" | "variety" | "patches"> & {
      turn: number;
      speed: number;
      cruise: number;
      goal: { x: number; y: number };
      goalUntil: number;
      fear: number; // 0 to 1: how hard it's bolting after a tap
      fleeAngle: number;
    };
    const rand = mulberry32(7);
    const angleDiff = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
    // As in the pond: food dropped on the water, a fish held by the pointer, and rings spreading
    // out on the surface from taps, gulps and the pointer passing over (in picture units).
    let feed: { x: number; y: number; until: number; nibbleAt: number } | null = null;
    let drag: { fish: Koi; to: { x: number; y: number }; start: { x: number; y: number }; moved: boolean; offset: { x: number; y: number } } | null = null;
    const splashes: { x: number; y: number; t0: number; amp: number }[] = [];
    let nowT = 0;
    let hot: SpotId | null = null; // the part of the room the pointer is over
    // (The glow of the parts you can open, and the caustics' drifting cells, live in the renderer.)
    const splash = (x: number, y: number, amp: number) => {
      const [u, v] = project(x, y, WATER_H);
      splashes.push({ x: u, y: v, t0: nowT, amp });
      if (splashes.length > 12) splashes.shift();
    };
    /** Nudge a point out of walls and furniture until it has at least `room` of open water round it. */
    const intoWater = (p: { x: number; y: number }, room: number) => {
      let { x, y } = p;
      for (let k = 0; k < 8; k++) {
        const c = clearance(x, y);
        if (c >= room) break;
        const gx = clearance(x + 0.5, y) - clearance(x - 0.5, y);
        const gy = clearance(x, y + 0.5) - clearance(x, y - 0.5);
        const g = Math.hypot(gx, gy) || 1;
        x += (gx / g) * (room - c + 0.2);
        y += (gy / g) * (room - c + 0.2);
      }
      return { x, y };
    };
    const openSpot = (awayFrom?: { x: number; y: number }) => {
      let best = { x: 60, y: 95 };
      let bestScore = -Infinity;
      for (let k = 0; k < 40; k++) {
        const q = { x: FLOOR.x0 + rand() * (FLOOR.x1 - FLOOR.x0), y: FLOOR.y0 + rand() * (FLOOR.y1 - FLOOR.y0) };
        const c = clearance(q.x, q.y);
        if (c < 6) continue;
        const score = awayFrom ? Math.hypot(q.x - awayFrom.x, q.y - awayFrom.y) + rand() * 20 : rand();
        if (score > bestScore) {
          bestScore = score;
          best = q;
        }
      }
      return best;
    };
    const makeKoi = (variety: Variety, x: number, y: number, heading: number, len: number): Koi => {
      const path = Array.from({ length: 24 }, (_, i) => ({ x: x - Math.cos(heading) * len * 0.06 * i, y: y - Math.sin(heading) * len * 0.06 * i }));
      const cruise = len * 0.32;
      const k: Koi = {
        path,
        spine: path.slice(0, 16).map((q) => ({ ...q })),
        heading,
        length: len,
        width: len * 0.125, // a touch plumper than the pond's, so they hold their shape at this size
        swim: 0.4,
        beat: rand() * 10,
        phase: 0,
        variety,
        patches: { showa: SHOWA, tancho: TANCHO, kigoi: [], ogon: [], sakura: [] }[variety],
        turn: 0,
        speed: cruise,
        cruise,
        goal: { x, y },
        goalUntil: 0,
        fear: 0,
        fleeAngle: 0,
      };
      layBody(k);
      return k;
    };
    // Two koi now, the showa and the tancho; the other three are kept here, switched off.
    const koi: Koi[] = [
      makeKoi("showa", 60, 100, -1.9, KOI_LEN),
      // makeKoi("ogon", 58, 70, 1.2, KOI_LEN * 0.92),
      // makeKoi("kigoi", 64, 108, 2.6, KOI_LEN * 0.95),
      makeKoi("tancho", 48, 80, -0.6, KOI_LEN),
      // makeKoi("sakura", 56, 104, 0.4, KOI_LEN * 0.88),
    ];
    let swimTime = 0;
    /**
     * The whole body, not just the nose, stays out of the furniture: if any part has slipped in
     * (a tail swinging round a corner, or a fish dragged against a piece), shift it back out. A few
     * passes, since getting clear of one side can touch another.
     */
    const keepClear = (f: Koi) => {
      for (let pass = 0; pass < 4; pass++) {
        let worst = 0;
        let px = 0;
        let py = 0;
        for (const q of f.spine) {
          const cq = clearance(q.x, q.y) - f.width * 0.8;
          if (cq < worst) {
            worst = cq;
            const gx = clearance(q.x + 0.5, q.y) - clearance(q.x - 0.5, q.y);
            const gy = clearance(q.x, q.y + 0.5) - clearance(q.x, q.y - 0.5);
            const g = Math.hypot(gx, gy) || 1;
            px = (gx / g) * -cq;
            py = (gy / g) * -cq;
          }
        }
        if (worst >= 0) return;
        for (const q of f.path) { q.x += px; q.y += py; }
        for (const q of f.spine) { q.x += px; q.y += py; }
      }
    };
    const swimKoi = (dt: number) => {
      swimTime += dt;
      if (feed && feed.until <= swimTime) feed = null; // eaten up
      for (const f of koi) {
        const head = f.path[0];

        // Held by the pointer: the spot it was grabbed by follows the pointer through the water,
        // the head swinging round towards where it's pulled and the body trailing behind.
        if (drag && drag.fish === f) {
          const to = intoWater({ x: drag.to.x + drag.offset.x, y: drag.to.y + drag.offset.y }, 2);
          const ddx = to.x - head.x;
          const ddy = to.y - head.y;
          const dist = Math.hypot(ddx, ddy);
          if (dist > 0.6) f.heading += Math.max(-dt * 4, Math.min(dt * 4, angleDiff(f.heading, Math.atan2(ddy, ddx))));
          f.turn = 0;
          f.speed = Math.min(f.length * 3, (dist * 0.2) / Math.max(dt, 1e-3));
          f.swim = 0.3 + 0.7 * Math.min(1, f.speed / (f.cruise * 1.2));
          f.beat += dt * Math.PI * 2 * (0.9 + (1.6 * f.speed) / f.length);
          if (dt > 0) moveHead(f, head.x + ddx * 0.2, head.y + ddy * 0.2);
          layBody(f);
          keepClear(f); // even when dragged, no part of it goes under the furniture
          continue;
        }

        // Food beats everything but fright: each fish makes for its own side of the spot, so
        // they gather round it nose to nose.
        let chase = Infinity;
        if (feed && f.fear < 0.3) {
          // Each takes its own place round the food, like spokes, so they meet nose to nose.
          const a = (koi.indexOf(f) / koi.length) * Math.PI * 2 + 0.4;
          const spot = { x: feed.x + Math.cos(a) * f.length * 0.16, y: feed.y + Math.sin(a) * f.length * 0.16 };
          const nx = head.x + Math.cos(f.heading) * f.width * 0.75;
          const ny = head.y + Math.sin(f.heading) * f.width * 0.75;
          chase = Math.hypot(spot.x - nx, spot.y - ny);
          f.goal = spot;
          f.goalUntil = swimTime + 1;
          if (chase < f.width * 3 && swimTime >= feed.nibbleAt) {
            splash(nx, ny, 0.5); // a little gulp at the surface
            feed.nibbleAt = swimTime + 0.35 + rand() * 0.4;
          }
        }
        const feeding = chase < Infinity;
        if (!feeding && (swimTime > f.goalUntil || Math.hypot(f.goal.x - head.x, f.goal.y - head.y) < f.length * 0.4)) {
          f.goal = openSpot(head);
          f.goalUntil = swimTime + 5 + rand() * 5;
        }
        let bx = f.goal.x - head.x;
        let by = f.goal.y - head.y;
        const gd = Math.hypot(bx, by) || 1;
        bx /= gd;
        by /= gd;
        // Look ahead, and turn away early from walls and furniture (only a little ahead when
        // food is waiting, or food near a wall would turn it back before it got there).
        for (const reach of feeding ? [0.3] : [0.4, 0.9]) {
          const lx = head.x + Math.cos(f.heading) * f.length * reach;
          const ly = head.y + Math.sin(f.heading) * f.length * reach;
          const c = clearance(lx, ly);
          const near = 5.5;
          if (c < near) {
            const gx = clearance(lx + 0.5, ly) - clearance(lx - 0.5, ly);
            const gy = clearance(lx, ly + 0.5) - clearance(lx, ly - 0.5);
            const g = Math.hypot(gx, gy) || 1;
            const push = ((near - c) / near) * 3.2 * (feeding ? 0.5 : 1 + f.fear);
            bx += (gx / g) * push;
            by += (gy / g) * push;
          }
        }
        // And from the other fish.
        for (const o of koi) {
          if (o === f) continue;
          for (const m of o.spine) {
            const dx = head.x - m.x;
            const dy = head.y - m.y;
            const d = Math.hypot(dx, dy) || 0.01;
            if (d < f.length * 0.45) {
              const w = (1 - d / (f.length * 0.45)) ** 2;
              bx += (dx / d) * w * (feeding ? 0.3 : 0.8);
              by += (dy / d) * w * (feeding ? 0.3 : 0.8);
            }
          }
        }
        // A fish being carried about is felt coming through the water: the other slips away
        // from the nearest part of it, faster the closer it gets.
        if (drag && drag.fish !== f) {
          const range = f.length * 1.3;
          let best = range;
          let away = 0;
          for (const m of drag.fish.spine) {
            const d = Math.hypot(head.x - m.x, head.y - m.y);
            if (d < best) {
              best = d;
              away = Math.atan2(head.y - m.y, head.x - m.x);
            }
          }
          if (best < range) {
            f.fleeAngle = f.heading + Math.max(-1.3, Math.min(1.3, angleDiff(f.heading, away)));
            f.fear = Math.max(f.fear, (1 - best / range) ** 1.4 * 0.6);
            f.goalUntil = Math.min(f.goalUntil, swimTime + 0.5);
          }
        }
        // Fright pulls hard in the escape direction.
        if (f.fear > 0.02) {
          bx += Math.cos(f.fleeAngle) * f.fear * 6;
          by += Math.sin(f.fleeAngle) * f.fear * 6;
        }
        const err = Math.atan2(by, bx) - f.heading;
        let errW = Math.atan2(Math.sin(err), Math.cos(err));
        // Facing almost straight away: commit to turning one way instead of dithering.
        if (Math.abs(errW) > 2.4 && Math.abs(f.turn) > 0.05) errW = Math.sign(f.turn) * Math.abs(errW);
        const cap = feeding
          ? Math.min(4.5, Math.max(1.9, f.speed / (f.length * 0.3)))
          : Math.min(3 + 2 * f.fear, Math.max(0.9, f.speed / (f.length * 0.25)));
        const gain = 2.2 + 3.5 * f.fear + (feeding ? 2.5 : 0);
        const want = Math.max(-cap, Math.min(cap, errW * gain));
        f.turn += (want - f.turn) * (1 - Math.exp(-dt * 6));
        f.heading += f.turn * dt;
        const ebb = 1 + 0.2 * Math.sin(swimTime * 0.4 + f.length);
        // Food: well over cruising speed on the way, then slow right down to nibble. Scared: bolt.
        const target = feeding
          ? f.cruise * Math.max(0.35, Math.min(2.4, (2.2 * chase) / f.length)) * (1 - 0.45 * Math.min(1, Math.abs(errW)))
          : f.cruise * ebb * (1 - 0.25 * Math.min(1, Math.abs(errW))) + f.fear * f.length * 0.75;
        f.speed += (target - f.speed) * (1 - Math.exp(-dt * (f.fear > 0.15 ? 2.5 : feeding ? 4 : 1.2)));
        f.fear *= Math.exp(-dt * 1.1);
        f.swim = 0.3 + 0.7 * Math.min(1, f.speed / (f.cruise * 1.2));
        f.beat += dt * Math.PI * 2 * (0.9 + 1.6 * f.speed / f.length);
        let nx = head.x + Math.cos(f.heading) * f.speed * dt;
        let ny = head.y + Math.sin(f.heading) * f.speed * dt;
        // Never into anything: slide back out along the way out.
        const c = clearance(nx, ny);
        if (c < 2) {
          const gx = clearance(nx + 0.5, ny) - clearance(nx - 0.5, ny);
          const gy = clearance(nx, ny + 0.5) - clearance(nx, ny - 0.5);
          const g = Math.hypot(gx, gy) || 1;
          nx += (gx / g) * (2 - c);
          ny += (gy / g) * (2 - c);
        }
        moveHead(f, nx, ny);
        layBody(f);
        keepClear(f);
      }
      // As in the pond, the fish never touch: wherever two come too close, they're pushed apart
      // (a fish held by the pointer stays put, and the other takes all of the push).
      for (let ia = 0; ia < koi.length; ia++) {
        for (let ib = ia + 1; ib < koi.length; ib++) {
          const A = koi[ia];
          const B = koi[ib];
          let px = 0;
          let py = 0;
          for (const qa of A.spine) {
            for (const qb of B.spine) {
              const dx = qa.x - qb.x;
              const dy = qa.y - qb.y;
              const d = Math.hypot(dx, dy) || 0.01;
              const push = (A.width + B.width) * 1.1 - d;
              if (push > Math.hypot(px, py)) {
                px = (dx / d) * push;
                py = (dy / d) * push;
              }
            }
          }
          if (!px && !py) continue;
          const held = drag?.fish;
          const shares = held === A ? [0, -1] : held === B ? [1, 0] : [0.5, -0.5];
          for (const [f, sgn] of [[A, shares[0]], [B, shares[1]]] as const) {
            for (const q of f.path) { q.x += px * sgn; q.y += py * sgn; }
            for (const q of f.spine) { q.x += px * sgn; q.y += py * sgn; }
          }
        }
      }
      // Pushing two fish apart mustn't shove either into the furniture.
      for (const f of koi) keepClear(f);
    };
    let lastSwim = -1;



    /** Move the koi on by however long it's been, in small steps, and draw them into their picture. */
    const stepKoi = (time: number) => {
      const t = time / 1000;
      const dtAll = lastSwim < 0 ? 0 : Math.min(0.25, t - lastSwim);
      lastSwim = t;
      const steps = Math.max(1, Math.ceil(dtAll / 0.02));
      for (let k = 0; k < steps; k++) swimKoi(dtAll / steps);
      drawKoiPicture(fctx, koi, theme, W, PAD, PW, PH);
    };

    /** Paint the koi's dots onto their layer, as the room used to paint them into its own. */
    const paintKoi = (time: number) => {
      if (!koiImage) return;
      lastPaintTime = time;
      const t = time / 1000;
      const fm = 1 + FISH_H * LENS;
      // Where the fish are, in the picture's units, with room for the fins.
      let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
      for (const f of koi) {
        const m = f.length * 0.45;
        for (const q of f.spine) {
          const su = C.x + (q.x - C.x) * fm;
          const sv = C.y + (q.y - C.y) * fm;
          if (su - m < u0) u0 = su - m;
          if (su + m > u1) u1 = su + m;
          if (sv - m < v0) v0 = sv - m;
          if (sv + m > v1) v1 = sv + m;
        }
      }
      // The dots that look there, and the part of the fish picture they read.
      let x0 = W, y0 = H, x1 = -1, y1 = -1;
      let jx0 = PW, jy0 = PH, jx1 = -1, jy1 = -1;
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const i = y * W + x;
          const fj = koiAt[i];
          if (fj < 0) continue;
          const u = warpU[i];
          const v = warpV[i];
          if (u < u0 || u > u1 || v < v0 || v > v1) continue;
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
          const jx = fj % PW;
          const jy = (fj - jx) / PW;
          if (jx < jx0) jx0 = jx;
          if (jx > jx1) jx1 = jx;
          if (jy < jy0) jy0 = jy;
          if (jy > jy1) jy1 = jy;
        }
      }
      // Wipe what was painted last time.
      const FW = W * S;
      if (koiDirty) {
        const [a0, b0, a1, b1] = koiDirty;
        for (let r = b0 * S; r < (b1 + 1) * S; r++) koi32.fill(0, r * FW + a0 * S, r * FW + (a1 + 1) * S);
      }
      const had = koiDirty;
      koiDirty = null;
      if (x1 >= 0 && jx1 >= 0) {
        const jw = jx1 - jx0 + 1;
        const fishPx = fctx.getImageData(jx0, jy0, jw, jy1 - jy0 + 1).data;
        const sprite = (sprites[theme + S] ??= buildSprites(S, theme));
        for (let y = y0; y <= y1; y++) {
          for (let x = x0; x <= x1; x++) {
            const i = y * W + x;
            const fj = koiAt[i];
            if (fj < 0) continue;
            const jx = fj % PW;
            const jy = (fj - jx) / PW;
            if (jx < jx0 || jx > jx1 || jy < jy0 || jy > jy1) continue;
            const fq = ((jy - jy0) * jw + (jx - jx0)) * 4;
            if (fishPx[fq + 3] / 255 <= 0.4) continue;
            const u = warpU[i];
            const v = warpV[i];
            const lum = fishPx[fq] / 255;
            const kind = koiKindOf(fishPx[fq + 2]);
            // The blinds' stripes, softened by the water above, so they wash over the fish
            // instead of lining it.
            const sunF = (fishSun(u, v - 1.4, FISH_H) + fishSun(u, v, FISH_H) + fishSun(u, v + 1.4, FISH_H) + fishSun(u, v - 0.7, FISH_H) + fishSun(u, v + 0.7, FISH_H)) / 5;
            const ripple = Math.max(0, Math.sin(u * 1.7 + t * 1.2 + Math.sin(v * 1.3 - t)) * Math.sin(v * 1.5 - t * 0.9 + Math.sin(u * 1.1 + t * 0.7)));
            let fl = lum * (0.66 + 0.3 * sunF + 0.12 * ripple) * (0.5 + 0.5 * rim[i]);
            fl = Math.max(0, Math.min(1, fl));
            const n = BAYER[(y & 3) * 4 + (x & 3)];
            const step = Math.max(0, Math.min(KOI_STEPS - 1, Math.floor(fl * (KOI_STEPS - 1) + n)));
            const sp = sprite[LEVELS + KOI_STEPS * kind + step];
            let o = y * S * FW + x * S;
            for (let r = 0, q = 0; r < S; r++, o += FW) {
              for (let c = 0; c < S; c++, q++) koi32[o + c] = sp[q];
            }
          }
        }
        koiDirty = [x0, y0, x1, y1];
      }
      // Put back only the part that changed: last time's dots and this time's.
      const box = had && koiDirty ? [Math.min(had[0], koiDirty[0]), Math.min(had[1], koiDirty[1]), Math.max(had[2], koiDirty[2]), Math.max(had[3], koiDirty[3])] : had ?? koiDirty;
      if (box) kctx.putImageData(koiImage, 0, 0, box[0] * S, box[1] * S, (box[2] - box[0] + 1) * S, (box[3] - box[1] + 1) * S);
    };

    /** Ask the renderer for a frame of the room at this moment (queued if it's still busy). */
    const requestDraw = (time: number) => {
      if (busy) {
        queued = time;
        return;
      }
      busy = true;
      while (splashes.length && time / 1000 - splashes[0].t0 > 3.5) splashes.shift();
      renderer.draw({
        time,
        theme,
        hot,
        clickable: SPOTS.map((sp) => sp.id).filter((id) => spotsRef.current[id].onOpen),
        koi: koi.map((f) => ({ spine: f.spine, phase: f.phase, length: f.length, width: f.width, variety: f.variety, patches: f.patches, speed: f.speed, cruise: f.cruise })),
        splashes,
      });
    };
    /** The whole picture at one moment: the koi, the room, then (when it's drawn) the koi's dots over it. */
    const drawAll = (time: number) => {
      nowT = time / 1000;
      stepKoi(time);
      requestDraw(time);
    };

    let raf = 0;
    let running = false;
    let visible = true;
    let lastDraw = -Infinity;
    const STILL = 6000; // with reduced motion, the room is drawn at one moment and holds still

    // Keeping the page light: a frame of the room is a lot of work (colouring every dot), so the
    // loop measures what each frame costs and spaces them out. In the worker the room can take most
    // of its own thread; drawn on the page (no worker), it keeps to about a third of it, leaving
    // the rest for scrolling, hovering and clicking. A fast machine still gets the full FPS.
    // (Before, a frame was drawn every 1000 / FPS ms whatever it cost.)
    const BUSY = offscreen ? 0.75 : 0.33; // the share of its thread the room may take
    const MIN_FPS = 4; // but never slower than this while it's on screen
    // In the worker the room can run a little faster than FPS, since it no longer holds up the page.
    const ROOM_FPS = offscreen ? 18 : FPS;
    // While the page is scrolling, the room holds still (only when it's drawn on the page), so the scroll stays smooth.
    let scrollingUntil = 0;
    // The koi move and are painted up to KOI_FPS times a second, between the room's frames: only
    // their few hundred dots, so it costs little.
    const KOI_FPS = 30;
    let lastKoi = -Infinity;
    const frame = (time: number) => {
      if (!running) return;
      nowT = time / 1000;
      const gap = Math.min(1000 / MIN_FPS, Math.max(1000 / ROOM_FPS, cost / BUSY));
      const koiDue = time - lastKoi >= 1000 / KOI_FPS - 2;
      if (koiDue) {
        lastKoi = time;
        stepKoi(time);
      }
      if (!busy && time - lastDraw >= gap && (offscreen || time >= scrollingUntil)) {
        lastDraw = time;
        requestDraw(time);
        // (Before, the room was drawn right here: render(time), timed for the gap.)
      }
      if (koiDue) paintKoi(time);
      raf = requestAnimationFrame(frame);
    };
    const onScroll = () => {
      scrollingUntil = performance.now() + 180;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    const start = () => {
      if (reduceMotion || running || !visible || document.hidden) return;
      running = true;
      raf = requestAnimationFrame(frame);
    };
    const stop = () => {
      running = false;
      cancelAnimationFrame(raf);
    };

    resize();
    drawAll(reduceMotion ? STILL : performance.now());
    const ro = new ResizeObserver(() => {
      resize();
      drawAll(reduceMotion ? STILL : performance.now());
    });
    ro.observe(wrap);
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) start();
      else stop();
    });
    io.observe(wrap);
    const onVisibility = () => (document.hidden ? stop() : start());
    document.addEventListener("visibilitychange", onVisibility);
    start();

    // Follow the page between dark and light: swap the dots' colours and redraw.
    const themeWatch = new MutationObserver(() => {
      const next = pageTheme();
      if (next === theme) return;
      theme = next;
      sprites[theme + S] ??= buildSprites(S, theme);
      if (!running) drawAll(reduceMotion ? STILL : performance.now());
    });
    themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

    // ===== Pointer, as in the pond =====
    // Tap the water to drop food and the koi come over to feed; tap a fish to scare it off;
    // drag one through the water; and the pointer leaves faint rings as it passes over.
    /** Where the pointer is in the room, at height h, through the lens and the barrel warp. */
    const toRoom = (e: PointerEvent, h: number) => {
      const rect = canvas.getBoundingClientRect();
      const dx = Math.max(0, Math.min(W - 1, Math.floor(((e.clientX - rect.left) / rect.width) * W)));
      const dy = Math.max(0, Math.min(H - 1, Math.floor(((e.clientY - rect.top) / rect.height) * H)));
      const i = dy * W + dx;
      const m = 1 + h * LENS;
      return { x: C.x + (warpU[i] - C.x) / m, y: C.y + (warpV[i] - C.y) / m };
    };
    const fishAt = (p: { x: number; y: number }) =>
      koi.find((f) => f.spine.some((q, i) => Math.hypot(q.x - p.x, q.y - p.y) < f.width * (i < 10 ? 1.2 : 0.7) + 1.6));
    let lastMove: { x: number; y: number } | null = null;

    /** Which part of the room that opens onto the site the pointer is over, if any. */
    const spotAt = (e: PointerEvent): SpotId | null => {
      for (const sp of SPOTS) {
        for (const [h, x0, y0, x1, y1] of sp.hit) {
          const p = toRoom(e, h);
          if (p.x > x0 && p.x < x1 && p.y > y0 && p.y < y1) return sp.id;
        }
      }
      return null;
    };
    const label = labelRef.current;
    const setHot = (id: SpotId | null, e?: PointerEvent, at?: { x: number; y: number }) => {
      if (label && e && id) {
        const r = wrap.getBoundingClientRect();
        // Centred just above the cursor.
        label.style.transform = `translate(${e.clientX - r.left}px, ${e.clientY - r.top}px) translate(-50%, calc(-100% - 6px))`;
      } else if (label && at && id) {
        label.style.transform = `translate(${at.x}px, ${at.y}px) translate(-50%, calc(-100% - 6px))`;
      }
      if (id === hot) return;
      hot = id;
      if (label) {
        // Show the chip for this part of the room (each is rendered below, with its icon).
        if (id) for (const el of label.querySelectorAll<HTMLElement>("[data-spot]")) el.hidden = el.dataset.spot !== id;
        label.style.opacity = id ? "1" : "0";
      }
      if (!running) drawAll(reduceMotion ? STILL : performance.now()); // still frame: show the glow anyway
      else {
        // Draw the room straight away rather than waiting for its next turn, so the glow follows
        // the pointer as closely as the label does (queued if a frame is already being drawn).
        lastDraw = performance.now();
        requestDraw(lastDraw);
      }
    };

    // (Tried and taken out: the tour on load.)
    // // ===== The tour: each part that opens something lights up in turn, with its label =====
    // /** Where the top middle of a part shows on the page, relative to the room's box. */
    // const spotOnPage = (id: SpotId) => {
      // const sp = SPOTS.find((q) => q.id === id)!;
      // const h = Math.max(...sp.hit.map((b) => b[0]));
      // const [u, v] = project((sp.zone.x0 + sp.zone.x1) / 2, sp.zone.y0, h);
      // // Back through the lens (an even zoom, LENS_MID), from the picture to dots, then to CSS pixels.
      // const x = W / 2 + ((u * W) / VW - W / 2) / LENS_MID;
      // const y = H / 2 + ((v * W) / VW - H / 2) / LENS_MID;
      // const r = wrap.getBoundingClientRect();
      // return { x: (x / W) * r.width, y: (y / H) * r.height };
    // };
    // let introTimer = 0;
    // let introOn = true;
    // const endIntro = () => {
      // if (!introOn) return;
      // introOn = false;
      // window.clearTimeout(introTimer);
    // };
    // {
      // let k = 0;
      // const next = () => {
        // if (!introOn) return;
        // const ids = SPOTS.map((sp) => sp.id).filter((id) => spotsRef.current[id].onOpen);
        // if (k >= ids.length) {
          // introOn = false;
          // setHot(null);
          // return;
        // }
        // const id = ids[k++];
        // setHot(id, undefined, spotOnPage(id));
        // introTimer = window.setTimeout(next, INTRO.each);
      // };
      // introTimer = window.setTimeout(next, INTRO.delay);
    // }
    const introOn = false; // the tour is off
    const endIntro = () => {};

    const onDown = (e: PointerEvent) => {
      if (introOn) {
        endIntro();
        setHot(null);
      }
      const opens = drag ? null : spotAt(e);
      if (opens && spotsRef.current[opens].onOpen) {
        setHot(null);
        spotsRef.current[opens].onOpen?.();
        return;
      }
      if (reduceMotion) return;
      const p = toRoom(e, FISH_H);
      const f = fishAt(p);
      if (f) {
        // Grab it. Whether it gets dragged or just tapped is decided on release.
        drag = { fish: f, to: p, start: p, moved: false, offset: { x: f.path[0].x - p.x, y: f.path[0].y - p.y } };
        f.fear = 0;
        canvas.setPointerCapture(e.pointerId);
        canvas.style.cursor = "grabbing";
        return;
      }
      const w = toRoom(e, WATER_H);
      if (clearance(w.x, w.y) < 0.5) return; // a tap on the furniture or a wall, not the water
      splash(w.x, w.y, 1.4);
      // Food lands where the fish can reach it, a little clear of the furniture.
      const spot = intoWater(w, 4);
      feed = { x: spot.x, y: spot.y, until: swimTime + 10, nibbleAt: 0 };
      for (const o of koi) {
        o.fear = 0;
        o.speed = Math.max(o.speed, o.cruise * 1.5);
      }
    };

    const onUp = (e: PointerEvent) => {
      if (!drag) return;
      const f = drag.fish;
      if (!drag.moved) {
        // A tap: it darts away, veering off rather than flipping round, towards open water.
        const head = f.spine[0];
        let flee = Math.atan2(head.y - drag.start.y, head.x - drag.start.x) + (rand() - 0.5) * 0.8;
        const open = openSpot(head);
        if (clearance(head.x, head.y) < 8) flee += angleDiff(flee, Math.atan2(open.y - head.y, open.x - head.x)) * 0.6;
        f.fleeAngle = f.heading + Math.max(-0.9, Math.min(0.9, angleDiff(f.heading, flee)));
        f.fear = 1;
        f.speed = Math.max(f.speed, f.length * 0.45);
        f.goal = open;
        f.goalUntil = swimTime + 4;
        splash(head.x, head.y, 1);
      } else {
        f.fear = 0; // let go: it eases back to cruising from wherever it was dropped
      }
      drag = null;
      if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
      const over = spotAt(e);
      canvas.style.cursor = over && spotsRef.current[over].onOpen ? "pointer" : fishAt(toRoom(e, FISH_H)) ? "grab" : "";
    };

    const onMove = (e: PointerEvent) => {
      const p = toRoom(e, FISH_H);
      if (drag) {
        drag.to = p;
        if (Math.hypot(p.x - drag.start.x, p.y - drag.start.y) > 1.5) drag.moved = true;
        return;
      }
      const over = e.pointerType === "mouse" ? spotAt(e) : null;
      // The pointer takes over from the tour once it's over a part; until then the tour carries on.
      if (introOn && over) endIntro();
      if (!introOn || over) setHot(over, e);
      if (over) {
        canvas.style.cursor = spotsRef.current[over].onOpen ? "pointer" : "";
        lastMove = null;
        return;
      }
      if (reduceMotion) {
        canvas.style.cursor = "";
        return;
      }
      canvas.style.cursor = fishAt(p) ? "grab" : "";
      const w = toRoom(e, WATER_H);
      if (clearance(w.x, w.y) < 0.5) {
        lastMove = null;
        return;
      }
      if (!lastMove) lastMove = w;
      else if (Math.hypot(w.x - lastMove.x, w.y - lastMove.y) > 3) {
        splash(w.x, w.y, e.buttons ? 0.5 : 0.22);
        lastMove = w;
      }
    };
    const onLeave = () => {
      lastMove = null;
      setHot(null);
    };
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    canvas.addEventListener("pointerleave", onLeave);

    return () => {
      stop();
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("scroll", onScroll);
      themeWatch.disconnect();
      endIntro();
      renderer.dispose();
      roomCanvas.remove();
      bloom.remove();
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  return (
    <div ref={wrapRef} className="room relative" style={{ aspectRatio: ASPECT, height: "min(var(--room-h, 100svh), calc(var(--room-w, 100vw) / " + ASPECT + "))" }}>
      {/* The dim green haze behind the room at night (globals.css), so the fade doesn't end in hard black. */}
      <div aria-hidden className="room-haze" />
      <canvas
        ref={canvasRef}
        role="img"
        aria-label="Looking down into a small, lived-in room in the late afternoon, flooded to just below the top of the bed. Sun through half-open blinds falls in stripes across the water, where two koi swim (a showa and a tancho) between an unmade bed with a cat curled up on it, a desk with a monitor and lamp (it opens the work), a record player (your last played track), a bookshelf (it opens about me), a plant, a bedside lamp (light mode, in progress) and an open door (the visitor count). Tap the water to drop food for the koi, tap a fish to scare it, or drag a fish to move it."
        className="absolute inset-0 h-full w-full touch-none"
      />
      {/* The rim blur, taken off (it made the fade worse):
      <div aria-hidden className="room-edge-blur" /> */}
      {/* That canvas shows the koi (see paintKoi); the room's dots go under it and the bloom over it, both added by the effect.
          (Before: the room canvas here, then <canvas ref={koiRef} className="room-koi …" />, then <canvas ref={bloomRef} className="room-bloom …" />.) */}
      {/* Follows the pointer over the desk, the record player or the door: what it is or opens. */}
      {/* The painted look on paper (globals.css): the room is pushed about by noise so its cells break
          into soft, wobbly dabs, then each dab's colour is nudged a little, like impressionist paint. */}
      <svg aria-hidden width="0" height="0" className="absolute">
        <filter id="room-paint" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency="0.38" numOctaves="2" seed="3" result="warp" />
          <feDisplacementMap in="SourceGraphic" in2="warp" scale="4.5" xChannelSelector="R" yChannelSelector="G" result="dabs" />
          <feGaussianBlur in="dabs" stdDeviation="0.9" result="soft" />
          <feTurbulence type="fractalNoise" baseFrequency="0.3" numOctaves="1" seed="9" result="tint" />
          <feComposite in="soft" in2="tint" operator="arithmetic" k2="1" k3="0.16" k4="-0.08" />
        </filter>
        {/* (Smaller dabs since 2026-12-07: streaks 0.55 0.14, smear 7, dabs 1.2, ridges 0.22 0.5 read too big.) */}
        {/* The night room as a painting rather than a blur: the picture is smeared along short
            streaky noise (brush strokes), opened into flat patches of colour (dabs, as oil paint
            sits), and lit through a ridged noise so each stroke has a little relief. */}
        <filter id="room-brush" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency="0.95 0.28" numOctaves="2" seed="5" result="streaks" />
          <feDisplacementMap in="SourceGraphic" in2="streaks" scale="4" xChannelSelector="R" yChannelSelector="G" result="smear" />
          <feMorphology in="smear" operator="erode" radius="0.6" result="e" />
          <feMorphology in="e" operator="dilate" radius="0.6" result="dabs" />
          <feGaussianBlur in="dabs" stdDeviation="0.35" result="paint" />
          <feTurbulence type="fractalNoise" baseFrequency="0.45 0.95" numOctaves="3" seed="8" result="ridges" />
          <feDiffuseLighting in="ridges" surfaceScale="2.2" lightingColor="#fff" result="relief">
            <feDistantLight azimuth="235" elevation="58" />
          </feDiffuseLighting>
          <feComposite in="paint" in2="relief" operator="arithmetic" k1="0.95" k2="0.22" result="lit" />
          <feComposite in="lit" in2="SourceGraphic" operator="in" />
        </filter>
      </svg>
      <div ref={labelRef} aria-hidden className="room-label pointer-events-none absolute left-0 top-0 opacity-0">
        {SPOTS.map(({ id }) => (
          <span key={id} data-spot={id} hidden className="room-label-row">
            {spots[id].icon}
            <span>{spots[id].label}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
