"use client";

import { useEffect, useRef } from "react";

/**
 * A koi pond on a green halftone screen. The water is a height-field wave simulation that
 * refracts everything beneath it: a mottled floor, drifting caustic light, rocks and the koi.
 * Lotus pads and leaves float on top. The scene is worked out as brightness at a coarse grid,
 * ordered-dithered to a few greens, and every cell is shown as a square pixel.
 * Fish are snapped to that grid and redrawn in steps, so they move like pixel sprites.
 *
 * Tap the water to drop some fish food, with a gentle ripple that nudges the floating pads
 * around; the fish come straight over and gather there to eat. Tap a fish to scare it, or drag it through the water.
 */

const STEP = 1000 / 60; // fixed simulation step, so waves travel at the same speed on any display
const SPRITE_STEP = 1000 / 14; // pads and leaves redraw at this rate, like sprite animation
const DAMPING = 0.985;
const REFRACTION = 2;
const SPECULAR = 0.08;
const SEGMENTS = 16;
export const LEVELS = 9;
// The pond's outline: a rounded rectangle, fading out dot by dot at its rim. POND_ASPECT is its
// width over its height and POND_CORNER the corner radius as a share of the height: 0.5 gives
// fully round ends (and with an aspect of 1, a circle). POND_ROUND off brings back the original
// wide screen with its soft rectangular edges.
const POND_ROUND = true;
const POND_ASPECT = 1.4;
// const POND_CORNER = 0.4;
const POND_CORNER = 0.22; // a tighter corner radius
// How far in from the outline the picture starts to dissolve, as a share of the height.
// const POND_FADE = 0.26;
const POND_FADE = 0.22; // a slightly narrower fade at the rim
// STONE_RIM: a rim of flat stones round the pond, with plants spilling over it, after the round
// garden-pond inspo but kept rectangular. Off brings back the edge that dissolves dot by dot.
const STONE_RIM = false; // tried 2026-12-11 and taken off; set true to bring the stones and plants back
// As shares of the pond's height: the room left outside the stones for plants to spill into, how
// deep the stones are, and the rim's outer corner radius (tighter than the pond's, to read rectangular).
// const RIM = { margin: 0.07, width: 0.085, corner: 0.12 };
const RIM = { margin: 0.07, width: 0.1, corner: 0.12 }; // deeper stones, so their shapes read
// The rounded pond reuses the wide pond's layout of pads and rocks, drawn this far in towards
// the middle so they sit in the water rather than out in the faded rim.
const ROUND_PULL = POND_ASPECT >= 1.4 ? 0.93 : 0.74;
// Fish, pads, rocks and the honeycomb are sized from the pond's height. A pond taller for its
// width than the original 16:9 one scales them down to keep the same proportions.
const POND_SCALE = POND_ROUND ? Math.min(1, POND_ASPECT / (16 / 9)) : 1;

/**
 * Signed distance from (x, y) to the pond's rounded outline, in cells: negative inside. With the
 * outward direction at that point, for nudging things back in.
 */
function pondEdge(x: number, y: number, W: number, H: number) {
  const r = POND_CORNER * H;
  const dx = x - W / 2;
  const dy = y - H / 2;
  const qx = Math.abs(dx) - (W / 2 - r);
  const qy = Math.abs(dy) - (H / 2 - r);
  const ox = Math.max(qx, 0);
  const oy = Math.max(qy, 0);
  const outside = Math.hypot(ox, oy);
  const d = outside + Math.min(Math.max(qx, qy), 0) - r;
  let nx: number;
  let ny: number;
  if (outside > 0) {
    nx = (Math.sign(dx) * ox) / outside;
    ny = (Math.sign(dy) * oy) / outside;
  } else if (qx > qy) {
    nx = Math.sign(dx) || 1;
    ny = 0;
  } else {
    nx = 0;
    ny = Math.sign(dy) || 1;
  }
  return { d, nx, ny };
}
/** The stone rim's sizes in cells for a pond H cells tall. */
function rimSize(H: number) {
  return { m: RIM.margin * H, T: RIM.width * H, rc: RIM.corner * H };
}
/** Signed distance to a rounded rectangle centred in a W×H box, inset by `inset`. Negative inside. */
function insetBoxDist(x: number, y: number, W: number, H: number, inset: number, rc: number) {
  const qx = Math.abs(x - W / 2) - (W / 2 - inset - rc);
  const qy = Math.abs(y - H / 2) - (H / 2 - inset - rc);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - rc;
}
/** Walks a rounded rectangle's outline clockwise from its top edge: point and outward normal at arc length s. */
function roundedPath(cx: number, cy: number, hw: number, hh: number, r: number) {
  const sx = 2 * (hw - r),
    sy = 2 * (hh - r),
    arc = (Math.PI / 2) * r;
  const parts: ((t: number) => { x: number; y: number; nx: number; ny: number })[] = [];
  const lens: number[] = [];
  const line = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    nx: number,
    ny: number,
    len: number
  ) => {
    parts.push((t) => ({ x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t, nx, ny }));
    lens.push(len);
  };
  const corner = (ax: number, ay: number, a0: number) => {
    parts.push((t) => {
      const a = a0 + (t * Math.PI) / 2;
      return { x: ax + Math.cos(a) * r, y: ay + Math.sin(a) * r, nx: Math.cos(a), ny: Math.sin(a) };
    });
    lens.push(arc);
  };
  line(cx - hw + r, cy - hh, cx + hw - r, cy - hh, 0, -1, sx);
  corner(cx + hw - r, cy - hh + r, -Math.PI / 2);
  line(cx + hw, cy - hh + r, cx + hw, cy + hh - r, 1, 0, sy);
  corner(cx + hw - r, cy + hh - r, 0);
  line(cx + hw - r, cy + hh, cx - hw + r, cy + hh, 0, 1, sx);
  corner(cx - hw + r, cy + hh - r, Math.PI / 2);
  line(cx - hw, cy + hh - r, cx - hw, cy - hh + r, -1, 0, sy);
  corner(cx - hw + r, cy - hh + r, Math.PI);
  const length = lens.reduce((a, b) => a + b, 0);
  const at = (s: number) => {
    let d = ((s % length) + length) % length;
    for (let k = 0; k < parts.length; k++) {
      if (d <= lens[k] || k === parts.length - 1) return parts[k](Math.min(1, d / lens[k]));
      d -= lens[k];
    }
    return parts[0](0);
  };
  return { length, at };
}
/** The rim's centre line. */
function rimPath(W: number, H: number) {
  const { m, T, rc } = rimSize(H);
  return roundedPath(W / 2, H / 2, W / 2 - m - T / 2, H / 2 - m - T / 2, Math.max(1, rc - T / 2));
}
/** The stones: flat slabs of different lengths along the rim, lit from the top left, with gaps for mortar. */
function drawRim(ctx: CanvasRenderingContext2D, W: number, H: number) {
  const { T } = rimSize(H);
  const path = rimPath(W, H);
  const rnd = mulberry32(7);
  let s = rnd() * T;
  const end = s + path.length;
  ctx.lineJoin = "round";
  while (s < end - T * 0.9) {
    // let len = T * (1 + rnd() * 0.9); — read as even square tiles
    // let len = T * (1.15 + rnd() * 1.2); // longer and more varied, like laid stones — read as slabs
    let len = T * (0.95 + rnd() * 0.85); // chunkier stones
    if (end - (s + len) < T * 0.9) len = end - s - 1.3; // the last stone closes the ring
    // const th = (T / 2) * (0.8 + rnd() * 0.2);
    const th = (T / 2) * (0.78 + rnd() * 0.3); // some stones deeper than others, as in the inspo
    // const lum = 0.42 + rnd() * 0.3;
    // const lum = 0.3 + rnd() * 0.45; // a wider range of tones from stone to stone
    const lum = 0.24 + rnd() * 0.56; // wider still: each stone clearly its own tone, as in the inspo
    const steps = Math.max(2, Math.ceil(len / 2));
    const outer: Point[] = [];
    const inner: Point[] = [];
    for (let i = 0; i <= steps; i++) {
      const p = path.at(s + (len * i) / steps);
      // Narrower towards both ends, so each stone has rounded ends like a pebble, not square ones.
      const w = th * (0.62 + 0.38 * Math.sqrt(Math.sin((Math.PI * i) / steps)));
      outer.push({ x: p.x + p.nx * w, y: p.y + p.ny * w });
      inner.push({ x: p.x - p.nx * w, y: p.y - p.ny * w });
    }
    /* Before: a straight-sided slab, lit face shifted up-left over a shaded copy (read as tiles).
    // const slab = new Path2D();
    // slab.moveTo(outer[0].x, outer[0].y);
    // for (const q of outer.slice(1)) slab.lineTo(q.x, q.y);
    // for (const q of inner.reverse()) slab.lineTo(q.x, q.y);
    // slab.closePath();
    // // The shaded underside, then the lit face shifted up and left over it.
    // ctx.fillStyle = ctx.strokeStyle = grey(lum * 0.55);
    // ctx.lineWidth = 1.6; // (was 1) softer, rounder corners
    // ctx.fill(slab);
    // ctx.stroke(slab);
    // ctx.save();
    // ctx.clip(slab);
    // ctx.translate(-T * 0.12, -T * 0.12);
    // ctx.fillStyle = grey(lum);
    // ctx.fill(slab);
    // ctx.restore();
    */
    // An uneven, rounded stone: the slab's corners nudged at random, then smoothed through their
    // midpoints, as the pond's rocks are.
    const pts = [...outer, ...inner.reverse()].map((q) => ({
      x: q.x + (rnd() - 0.5) * T * 0.22,
      y: q.y + (rnd() - 0.5) * T * 0.22,
    }));
    const n = pts.length;
    const mid = (a: Point, b: Point) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    const stone = new Path2D();
    const m0 = mid(pts[n - 1], pts[0]);
    stone.moveTo(m0.x, m0.y);
    for (let k = 0; k < n; k++) {
      const m = mid(pts[k], pts[(k + 1) % n]);
      stone.quadraticCurveTo(pts[k].x, pts[k].y, m.x, m.y);
    }
    const d = T * 0.16; // how wide the lit and shaded edges are
    ctx.save();
    ctx.clip(stone);
    // Shaded edge (bottom right), then the face, then a lit edge along the top left.
    ctx.fillStyle = grey(lum * 0.4); // (was 0.5)
    ctx.fill(stone);
    ctx.translate(-d, -d);
    ctx.fillStyle = grey(Math.min(1, lum * 1.3)); // (was 1.12)
    ctx.fill(stone);
    ctx.clip(stone); // the face is what's left inside both the stone and its lit copy...
    ctx.translate(d * 1.7, d * 1.7);
    ctx.fillStyle = grey(lum * 0.82); // ...short of a strip along the top left, which stays lit
    ctx.fill(stone);
    ctx.restore();
    // A few pits and cracks in the face.
    ctx.fillStyle = grey(lum * 0.55);
    for (let k = 0; k < 2 + Math.floor(rnd() * 3); k++) {
      const q = path.at(s + len * (0.2 + rnd() * 0.6));
      const o = (rnd() - 0.5) * th;
      ctx.fillRect(Math.round(q.x - q.nx * o), Math.round(q.y - q.ny * o), 1, 1);
    }
    s += len + 1.3; // a mortar gap
  }
}
/** Leafy plants spilling over the stones, into the water and out past the rim. */
function drawPlants(ctx: CanvasRenderingContext2D, W: number, H: number) {
  const path = rimPath(W, H);
  const rnd = mulberry32(19);
  // Where along the rim (as a share of the way round, clockwise from the top left) and how big.
  const clusters: [number, number, boolean][] = [
    [0.86, 0.22, false], // the left side, the biggest
    [0.79, 0.14, false], // round the bottom-left corner
    [0.24, 0.16, false], // the top-right corner
    [0.6, 0.11, false], // bottom middle
    [0.42, 0.1, true], // a clump of grass on the right
  ];
  for (const [at, size, grass] of clusters) {
    const p = path.at(at * path.length);
    const R = size * H;
    const tx = -p.ny,
      ty = p.nx; // along the rim
    if (grass) {
      ctx.lineWidth = 1;
      for (let k = 0; k < 14; k++) {
        const a = Math.atan2(-p.ny, -p.nx) + (rnd() - 0.5) * 2.4;
        const l = R * (0.6 + rnd() * 0.6);
        ctx.strokeStyle = grey(0.5 + rnd() * 0.35);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.quadraticCurveTo(
          p.x + Math.cos(a) * l * 0.6 + tx * (rnd() - 0.5) * 3,
          p.y + Math.sin(a) * l * 0.6 + ty * (rnd() - 0.5) * 3,
          p.x + Math.cos(a) * l,
          p.y + Math.sin(a) * l
        );
        ctx.stroke();
      }
      continue;
    }
    // Two layers: darker leaves behind, brighter ones on top, so the clump has depth.
    const count = Math.round(34 * (size / 0.2));
    for (const front of [false, true]) {
      for (let k = 0; k < count; k++) {
        const u = (rnd() * 2 - 1) * R; // along the rim
        const v = (rnd() * 2 - 1) * R * 0.62; // across it, into the water and out
        const x = p.x + tx * u + p.nx * v;
        const y = p.y + ty * u + p.ny * v;
        if (Math.hypot(u, v / 0.62) > R) continue;
        const len = H * (0.016 + rnd() * 0.014);
        ctx.fillStyle = grey(front ? 0.58 + rnd() * 0.32 : 0.28 + rnd() * 0.16);
        ctx.beginPath();
        ctx.ellipse(x, y, len, len * 0.62, rnd() * Math.PI, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}
// const CELL = 4; // CSS pixels per cell
const CELL = 3; // CSS pixels per cell: smaller dots (K scales everything else to match)
// The scene was laid out on 4px cells. Sizes and counts measured in cells are scaled by K,
// so the pixels can shrink without moving or resizing anything in the pond.
const K = 4 / CELL;

// 4×4 Bayer matrix: ordered dithering, as on early monochrome displays.
export const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map(
  (v) => (v + 0.5) / 16
);

export type RGB = [number, number, number];

/**
 * Brightness to colour, one scheme per site theme.
 * Dark: a phosphor screen built around the site accent (--accent #6EA91A, --accent-deep #335404),
 * glowing brighter where the scene is lit.
 * Light: the same picture printed in green ink on the page's paper, so it runs the other way —
 * shadowed water is pale and the lit koi and pads take the deepest ink.
 * The background is the page colour, so switched-off dots vanish into it.
 */
export const SCHEMES: Record<"dark" | "light", { stops: [number, RGB][]; background: RGB }> = {
  dark: {
    stops: [
      [0, [5, 9, 3]],
      [0.25, [20, 36, 6]],
      [0.5, [51, 84, 4]],
      [0.75, [110, 169, 26]],
      [1, [196, 238, 128]],
    ],
    background: [9, 9, 9],
  },
  light: {
    stops: [
      [0, [229, 233, 212]],
      [0.25, [196, 218, 158]],
      [0.5, [134, 182, 70]],
      [0.75, [71, 138, 0]], // the light-mode accent, #478A00
      [1, [34, 70, 0]],
    ],
    background: [244, 243, 238],
  },
};

export type Scheme = { palette: RGB[]; background: RGB; light: boolean };

/**
 * COLOR: true paints the pond (and the vinyl player, which shares this switch) in colour: teal water,
 * leaf-green pads, pink lotus flowers, stone rocks and the koi in their own colours.
 * false is the monochrome greens the site used up to commit cdec22a, kept exactly as they were.
 */
// export const COLOR = false; // back to the greens (2026-12-11); the colour palettes below are kept
export const COLOR = true; // colour again (2026-12-11), dark water after the room pond
// GREEN_POND: with COLOR on, the water, pads and rocks go back to the original greens; only the
// koi keep their own colours and the lotuses stay pink (2026-12-12). Off: the coloured water.
export const GREEN_POND = true;
// How strongly the green pond's lotuses show over the water (1 = solid pink).
const FLOWER_OPACITY = 0.85;
// The pond in black and white, all but the koi (2026-12-12).
const GREY_WATER = true;
type Stops = [number, RGB][];
/** A LEVELS-long ramp through `stops`, dark to light on the dark page (pale to deep ink on paper). */
export function ramp(stops: Stops, length = LEVELS): RGB[] {
  return Array.from({ length }, (_, k) => {
    const v = k / (length - 1);
    let j = 0;
    while (j < stops.length - 2 && v > stops[j + 1][0]) j++;
    const [a, ca] = stops[j];
    const [b, cb] = stops[j + 1];
    const t = (v - a) / (b - a);
    return ca.map((c, i) => Math.round(c + (cb[i] - c) * t)) as RGB;
  });
}
const even = (...cols: RGB[]): Stops => cols.map((c, i) => [i / (cols.length - 1), c]);
// The colour palettes, in the same order as the water levels: each runs from the deepest shadow
// to the brightest light on the dark page, and from the palest wash to the deepest ink on paper.
// The dark pond's water is shown at this opacity over the page (1 = solid); pads, flowers, rocks and
// koi keep their full strength, so they stand out from it.
// const WATER_OPACITY_DARK = 1; // the room's slate water, already dimmed, was shown solid
// const WATER_OPACITY_DARK = 0.8;
// const WATER_OPACITY_DARK = 0.65;
// const WATER_OPACITY_DARK = 0.5; — read dull
// const WATER_OPACITY_DARK = 0.6;
// const WATER_OPACITY_DARK = 0.7; — too strong, the koi got lost in it
const WATER_OPACITY_DARK = 0.52;
// How bright the rippling light on the floor is on the coloured dark page (0.11 elsewhere).
// const CAUSTIC_DARK = 0.22; — too faint
const CAUSTIC_DARK = 0.34;
// The coloured dark water, with its own darker shadows; off for the green pond.
const DARK_WATER = COLOR && !GREEN_POND; // the room's water is already dimmed, so it's shown solid
export const COLOR_STOPS = {
  dark: {
    // water: even([4, 10, 12], [8, 32, 38], [14, 70, 78], [36, 132, 134], [150, 228, 214]), // teal: read dull
    // A clear blue, after the room pond's aqua: near black in the deeps for depth, a saturated
    // mid blue, and bright sky-blue where the light catches.
    // (First even([2, 7, 16], [8, 36, 70], [18, 96, 150], [64, 176, 226], [198, 240, 255]): a touch navy.)
    // (Then even([3, 10, 18], [10, 50, 84], [22, 122, 170], [76, 198, 236], [204, 246, 255]): still dark and too blue.)
    // A bright cyan-teal: lifted in the low and mid shades, where most of the water sits, so it reads lively.
    // (Then even([4, 16, 20], [10, 74, 86], [20, 150, 164], [80, 220, 220], [210, 255, 250]): too saturated, too cyan.)
    // A softer teal: greener and greyer than the cyan.
    // (Then even([4, 12, 12], [12, 50, 50], [30, 104, 100], [88, 166, 154], [198, 234, 222]): a touch too green.)
    // A soft cyan: the same gentle saturation, turned a little bluer.
    // (Then even([4, 12, 14], [12, 48, 56], [28, 102, 114], [84, 166, 178], [196, 234, 240]): cyan, but too deep.)
    // A light cyan: every shade lifted, so even the shaded water reads pale and airy.
    // (Then even([8, 22, 26], [28, 86, 98], [66, 156, 174], [136, 214, 228], [220, 248, 252]): light cyan.)
    // The room pond's water (branch room-homepage, Room.tsx WATER_STOPS): a muted slate blue with pale icy glints.
    // water: even([4, 8, 14], [12, 25, 40], [30, 55, 84], [76, 108, 142], [184, 204, 224]), // room's slate blue
    // Clear turquoise, sampled from the stone-rimmed koi pond inspo: deep teal, turquoise, pale aqua.
    // (Then even([4, 26, 32], [12, 89, 105], [40, 132, 146], [72, 167, 176], [176, 234, 236]): the stone-rimmed pond's turquoise.)
    // Sunlit jade teal, sampled from the koi photo: deep green-teal, jade, and mint-white where the light webs.
    // (First even([4, 40, 40], [11, 84, 76], [22, 104, 94], [52, 140, 124], [200, 245, 228]): too dark and muted.)
    // water: even([6, 58, 56], [14, 112, 102], [28, 146, 128], [90, 206, 180], [232, 255, 244]),
    // The deepest shade is the page's own black (#090909), so the rim dissolves into the page as
    // seamlessly as the light pond does into the paper. (It was a deep teal, which left a dark ring.)
    // (Then even([9, 9, 9], [14, 112, 102], [28, 146, 128], [90, 206, 180], [232, 255, 244]): dull at 50%.)
    // Brighter and clearer: a fresh aqua-turquoise, so it stays lively seen through the page.
    // (Then even([9, 9, 9], [16, 168, 168], [36, 214, 204], [130, 244, 228], [244, 255, 252]): still muted,
    // since most of the water sits in the two shades just above black.)
    // Those low shades are now a clear, bright aqua, so the open water itself reads fresh.
    // (Then [0, [9, 9, 9]], [0.1, [30, 196, 200]], ...: fresh, but a hard step up from black at the rim.)
    // An extra deep-teal step between the black and the aqua, so the rim fades gradually.
    water: [
      [0, [9, 9, 9]],
      [0.06, [12, 70, 76]],
      [0.14, [30, 196, 200]],
      [0.3, [64, 226, 222]],
      [0.6, [150, 248, 236]],
      [1, [246, 255, 252]],
    ],
    pad: even([5, 10, 3], [18, 42, 8], [42, 94, 20], [92, 162, 48], [192, 238, 142]), // leaf green
    flower: even([12, 5, 9], [56, 16, 34], [136, 44, 82], [228, 112, 152], [255, 208, 224]), // lotus pink
    rock: even([8, 8, 8], [34, 32, 30], [72, 68, 62], [132, 126, 116], [212, 206, 194]), // stone
  },
  light: {
    water: even([226, 237, 235], [176, 216, 214], [94, 172, 172], [24, 112, 118], [8, 58, 66]),
    pad: even([229, 233, 212], [196, 218, 158], [134, 182, 70], [71, 138, 0], [34, 70, 0]),
    // flower: even([246, 228, 234], [238, 188, 206], [222, 120, 160], [182, 54, 100], [112, 22, 56]), // read dark magenta
    // A light pink: even the deepest ink stays a soft rose rather than magenta.
    flower: even(
      [250, 238, 242],
      [248, 218, 228],
      [244, 192, 210],
      [236, 160, 188],
      [218, 122, 158]
    ),
    rock: even([238, 236, 232], [206, 200, 192], [152, 144, 134], [98, 92, 84], [50, 46, 42]),
  },
} satisfies Record<"dark" | "light", Record<string, Stops>>;

/**
 * Koi colours, in both schemes (the dark pond uses a dimmer set, see KOI_DARK). Each variety is a short ladder, darkest
 * (the shaded flank) to lightest (the sunlit back), and these are appended to the palette after
 * the LEVELS water tones: a cell's level is LEVELS + KOI_STEPS * kind + step.
 */
export const KOI_STEPS = 6;
// The koi in their own colours (white, red, sumi black, gold), used when COLOR is on:
const KOI_COLOR: RGB[][] = [
  [
    [118, 138, 182],
    [160, 177, 212],
    [204, 215, 236],
    [234, 240, 250],
    [250, 252, 255],
    [255, 255, 255],
  ], // showa: white patches, cool-shadowed
  [
    [140, 0, 16],
    [190, 0, 20],
    [232, 6, 26],
    [255, 24, 30],
    [255, 52, 38],
    [255, 88, 62],
  ], // showa: vivid red patches
  [
    [6, 6, 8],
    [14, 14, 18],
    [24, 24, 30],
    [36, 36, 44],
    [52, 52, 62],
    [74, 74, 86],
  ], // showa: sumi, lacquer black
  [
    [176, 60, 0],
    [222, 96, 0],
    [252, 132, 0],
    [255, 164, 0],
    [255, 190, 12],
    [255, 216, 64],
  ], // golden ogon: saturated orange-gold
];
// The same koi seen at night: a little dimmer, so they glow in the dark pond rather than glare,
// and the sumi lifted to a deep blue-grey, since true black would vanish into the dark water.
const KOI_COLOR_DARK: RGB[][] = [
  KOI_COLOR[0].map((c) => c.map((v) => Math.round(v * 0.86)) as RGB),
  KOI_COLOR[1].map((c) => c.map((v) => Math.round(v * 0.9)) as RGB),
  [
    [22, 24, 32],
    [32, 35, 46],
    [44, 48, 62],
    [58, 63, 80],
    [76, 82, 100],
    [98, 105, 124],
  ],
  KOI_COLOR[3].map((c) => c.map((v) => Math.round(v * 0.9)) as RGB),
];
// The koi in the pond's greens: the same fish and the same markings, each colour now a green of
// its own brightness (white the palest, red a mid green, sumi the deepest), so the spots still read.
const ladder = (a: RGB, b: RGB): RGB[] =>
  Array.from(
    { length: KOI_STEPS },
    (_, i) => a.map((v, k) => Math.round(v + ((b[k] - v) * i) / (KOI_STEPS - 1))) as RGB
  );
const KOI: RGB[][] = [
  // ladder([150, 186, 110], [250, 253, 238]), // white — too close to the pale water
  // ladder([104, 154, 44], [182, 214, 124]), // white — a mid green, the same as the water: the fish vanished
  ladder([58, 116, 8], [118, 168, 46]), // white: the accent green, deeper than the water around it
  // ladder([36, 84, 0], [70, 124, 8]), // red
  ladder([22, 54, 0], [40, 84, 0]), // red
  // ladder([14, 30, 0], [32, 58, 2]), // sumi
  ladder([8, 18, 0], [18, 34, 0]), // sumi
  ladder([104, 156, 26], [190, 222, 108]), // gold
];
// At night: dimmer, and the sumi lifted so it doesn't vanish into the dark water.
const KOI_DARK: RGB[][] = [
  ladder([92, 140, 40], [214, 245, 160]),
  ladder([38, 76, 4], [86, 140, 18]),
  ladder([24, 44, 8], [58, 92, 20]),
  ladder([76, 124, 10], [168, 216, 60]),
];

// Which koi colour a fish pixel is, carried in the blue channel of the fish canvas (whose red
// channel is brightness). Tags are 60
// apart so a blended edge still rounds to the right colour.
const KOI_WHITE = 40,
  KOI_RED = 100,
  KOI_SUMI = 160,
  KOI_GOLD = 220;
const koiKindOf = (tag: number) => Math.max(0, Math.min(3, Math.round((tag - KOI_WHITE) / 60)));
// The brightness each colour is painted at, in both themes. In the dark pond these are the only
// difference between them; in light mode the painted brightness over this is the flank shading.
const KOI_LUM = [1, 0.72, 0.5, 0.8];
const KOI_DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [-1, -1],
  [1, -1],
  [-1, 1],
] as const;

// In the light scheme, shadows pull the water towards this brightness instead of darkening it.
// Darkening would mean less ink, and the shadows would print as pale, almost white, patches.
const SHADOW_INK = 0.6;

// Where the colour ramps start in the palette (COLOR only): after the water levels and the koi.
export const PAD_BASE = LEVELS + 4 * KOI_STEPS;
export const FLOWER_BASE = PAD_BASE + LEVELS;
export const ROCK_BASE = FLOWER_BASE + LEVELS;
// BW: the pond in black and white: every shade of its palette turned to the grey of the same
// brightness, so the water, pads, koi and their markings keep their contrast. Off: the greens.
// export const BW = true;
export const BW = false; // colour instead (2026-12-11)
const toGrey = (c: RGB): RGB => {
  const l = Math.round(0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]);
  return [l, l, l];
};
export function makeScheme(theme: "dark" | "light"): Scheme {
  const scheme = makeColourScheme(theme);
  return BW ? { ...scheme, palette: scheme.palette.map(toGrey) } : scheme;
}
function makeColourScheme(theme: "dark" | "light"): Scheme {
  const { stops, background } = SCHEMES[theme];
  const palette = Array.from({ length: LEVELS }, (_, k) => {
    const v = k / (LEVELS - 1);
    let j = 0;
    while (j < stops.length - 2 && v > stops[j + 1][0]) j++;
    const [a, ca] = stops[j];
    const [b, cb] = stops[j + 1];
    const t = (v - a) / (b - a);
    return ca.map((c, i) => Math.round(c + (cb[i] - c) * t)) as RGB;
  });
  const light = theme === "light";
  if (!COLOR)
    return { palette: [...palette, ...(light ? KOI : KOI_DARK).flat()], background, light };
  // In colour: the water's own ramp, the koi, then a ramp each for pads, flowers and rocks
  // (at PAD_BASE, FLOWER_BASE and ROCK_BASE).
  const c = COLOR_STOPS[theme];
  // GREY_WATER: the whole pond in black and white (water, rocks, pads, leaves, lotuses); only the koi keep colour.
  const water = GREY_WATER ? palette.map(toGrey) : palette;
  if (GREEN_POND)
    return {
      palette: [
        // ...palette,
        ...water,
        ...(light ? KOI_COLOR : KOI_COLOR_DARK).flat(),
        // ...palette, // pads in the greens
        ...(GREY_WATER ? water : palette), // pads and leaves: black and white with the water
        // Lotuses: black and white with the water too; only the koi keep colour (2026-12-12).
        ...(GREY_WATER
          ? water
          : ramp(c.flower).map(
              (col, k) =>
                col.map((v, i) =>
                  Math.round(water[k][i] + (v - water[k][i]) * FLOWER_OPACITY)
                ) as RGB
            )),
        // ...palette, // rocks in the greens
        ...water, // rocks with the water
      ],
      background,
      light,
    };
  return {
    palette: [
      ...(light
        ? ramp(c.water)
        : ramp(c.water).map(
            (col) =>
              col.map((v, i) =>
                Math.round(background[i] + (v - background[i]) * WATER_OPACITY_DARK)
              ) as RGB
          )),
      ...(light ? KOI_COLOR : KOI_COLOR_DARK).flat(),
      ...ramp(c.pad),
      ...ramp(c.flower),
      ...ramp(c.rock),
    ],
    background,
    light,
  };
}

/** The theme the page is showing, from the class ThemeProvider puts on <html>. */
export function pageTheme(): "dark" | "light" {
  return document.documentElement.classList.contains("light") ? "light" : "dark";
}

type Point = { x: number; y: number };

type Patch = { at: number; side: number; r: number; kind?: number };

type Fish = {
  path: Point[]; // where the head has been, newest first; the body follows this exact path
  spine: Point[]; // the body as drawn: the path, with the swimming wave added
  heading: number;
  turn: number; // angular velocity, eased so turns start and finish gently
  speed: number; // cells per second
  cruise: number; // relaxed swimming speed, about a quarter of a body length per second
  beat: number; // phase of the swimming wave
  swim: number; // how hard it is swimming, 0.3 (gliding) to 1
  phase: number; // drives the tail and fin flicks in drawFish
  length: number;
  width: number;
  seed: number;
  goal: Point;
  goalUntil: number;
  fear: number;
  fleeAngle: number;
  target: Point | null; // something worth investigating, like a tap on the water
  patches: Patch[];
  variety: Variety;
};

// A rock on the pond floor: a lumpy outline (radius per angle step), squashed a little.
type Rock = {
  x: number;
  y: number;
  r: number;
  squash: number;
  angle: number;
  lumps: number[];
  lum: number;
};

// Where food was dropped. Never drawn: you see it through the fish gathering to eat.
type Feed = { x: number; y: number; until: number; nibbleAt: number };

type Leaf = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  spin: number;
  size: number;
  lum: number;
};

type Pad = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  spin: number;
  r: number;
  lum: number;
  flower: boolean;
  glow: number;
  fixed?: boolean;
  bare?: boolean;
};

// Showa: a white koi with big red blotches down its back, one on the head, and black (sumi)
// patches wrapping round them and the base of the front fins.
// Golden Ogon: orange-gold all over, no markings, with long flowing fins.
// The dark pond only has greens, so white reads as the brightest, gold and red as mid tones
// and sumi as the deepest.
// Tancho: all white with a single round red spot on its head (from the room, room-homepage branch).
type Variety = "showa" | "ogon" | "tancho";
const TANCHO: Patch[] = [{ at: 0.1, side: 0, r: 0.8, kind: 1 }];

// On the white body: red first, then sumi over it, as it lies on the real fish.
const SHOWA: Patch[] = [
  { at: 0.07, side: 0.05, r: 0.9, kind: 1 },
  { at: 0.3, side: 0.15, r: 1.35, kind: 1 },
  { at: 0.52, side: 0.25, r: 0.95, kind: 1 },
  { at: 0.68, side: -0.3, r: 0.6, kind: 1 },
  { at: 0.14, side: -0.5, r: 0.5, kind: 2 },
  { at: 0.24, side: -0.4, r: 0.75, kind: 2 },
  { at: 0.39, side: -0.1, r: 0.65, kind: 2 },
  { at: 0.45, side: 0.45, r: 0.55, kind: 2 },
  { at: 0.62, side: 0.3, r: 0.6, kind: 2 },
  { at: 0.8, side: 0, r: 0.5, kind: 2 },
];
const KOI_TAGS = [KOI_WHITE, KOI_RED, KOI_SUMI, KOI_GOLD];

// Dark speckles along each koi's back, placed along the body (0 = nose, 1 = tail) and across it.
function speckles(rand: () => number): Patch[] {
  return Array.from({ length: 10 }, () => ({
    at: 0.12 + rand() * 0.68,
    side: (rand() < 0.8 ? 1 : -1) * (0.3 + rand() * 0.5),
    r: 0.15 + rand() * 0.25,
  }));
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

function angleDiff(from: number, to: number) {
  let d = to - from;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/** Body half-width along the fish, 0 at the nose to 1 at the tail: round head, full shoulders, thin peduncle. */
function bodyWidth(t: number) {
  if (t < 0.22) return 0.62 + 0.38 * Math.sin((t / 0.22) * (Math.PI / 2));
  return 1 - 0.85 * Math.pow((t - 0.22) / 0.78, 1.2);
}

/** Like grey, but tagged as a flower: brightness in red, the blue channel full (see the render). */
function petal(l: number) {
  const v = Math.round(Math.max(0, Math.min(1, l)) * 200);
  return `rgba(${v},${v},255,1)`;
}
function grey(l: number, a = 1) {
  const v = Math.round(Math.max(0, Math.min(1, l)) * 255);
  return `rgba(${v},${v},${v},${a})`;
}

/** A steady pseudo-random value in [0, 1) for a grid square, for texture that doesn't move. */
function hash(a: number, b: number) {
  const h = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
  return h - Math.floor(h);
}

/**
 * The pond floor: dark and softly mottled, shelving down from the top bank, with a couple of
 * broad deep pools so the water reads as having depth.
 */
function buildFloor(W: number, H: number) {
  const floor = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const fx = x / K;
      const fy = y / K;
      const u = x / W;
      const v = y / H;
      const pool = 0.5 + 0.5 * Math.sin(u * 5.2 + 0.8) * Math.cos(v * 3.4 - 0.5);
      // Sand: faint ridges the current has combed across the floor, a fine grain, and the odd
      // pebble. All fixed to the floor, so they shimmer only where ripples bend the light.
      const ridges = Math.sin(fx * 0.23 + fy * 0.08 + Math.sin(fy * 0.06) * 2.5) * 0.014;
      const grain = (hash(Math.floor(fx), Math.floor(fy)) - 0.5) * 0.045;
      const cx = Math.floor(fx / 9);
      const cy = Math.floor(fy / 9);
      let pebble = 0;
      if (hash(cx, cy + 71) < 0.35) {
        const px = (cx + 0.2 + hash(cx + 13, cy) * 0.6) * 9;
        const py = (cy + 0.2 + hash(cx, cy + 29) * 0.6) * 9;
        const r = 1.4 + hash(cx + 5, cy + 5) * 1.4;
        pebble = Math.max(0, 1 - Math.hypot(fx - px, fy - py) / r) * 0.05;
      }
      floor[y * W + x] =
        0.28 -
        v * 0.08 -
        pool * 0.07 +
        Math.sin(fx * 0.037 + 1.3) * Math.cos(fy * 0.051) * 0.035 +
        Math.sin((fx - fy * 0.6) * 0.019) * 0.03 +
        ridges +
        grain +
        pebble;
    }
  }
  return floor;
}

/**
 * Rocks on the pond floor, grouped towards the corners so the middle stays open water.
 * x is a fraction of the width, y and r of the height.
 */
function buildRocks(W: number, H: number) {
  const rand = mulberry32(5);
  const spots = [
    { x: 0.72, y: 0.72, r: 0.1 },
    { x: 0.805, y: 0.8, r: 0.06 },
    { x: 0.65, y: 0.62, r: 0.045 },
    { x: 0.87, y: 0.72, r: 0.085 },
    { x: 0.3, y: 0.86, r: 0.045 },
    { x: 0.5, y: 0.15, r: 0.055 },
  ];
  return spots.map((s): Rock => ({
    x: s.x * W,
    y: s.y * H,
    r: s.r * H * POND_SCALE,
    squash: 0.7 + rand() * 0.15,
    angle: (rand() - 0.5) * 0.6,
    lumps: Array.from({ length: 9 }, () => 0.82 + rand() * 0.22),
    lum: 0.44 + rand() * 0.06,
  }));
}

/** Rounded, lumpy stones lit from the top left: dark underside, body, a soft highlight. */
function drawRocks(ctx: CanvasRenderingContext2D, rocks: Rock[]) {
  for (const k of rocks) {
    const n = k.lumps.length;
    const pts = k.lumps.map((m, i) => {
      const a = (i / n) * Math.PI * 2;
      const px = Math.cos(a) * k.r * m;
      const py = Math.sin(a) * k.r * m * k.squash;
      return {
        x: k.x + px * Math.cos(k.angle) - py * Math.sin(k.angle),
        y: k.y + px * Math.sin(k.angle) + py * Math.cos(k.angle),
      };
    });
    const outline = new Path2D();
    const mid = (p: Point, q: Point) => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
    const m0 = mid(pts[n - 1], pts[0]);
    outline.moveTo(m0.x, m0.y);
    for (let i = 0; i < n; i++) {
      const m = mid(pts[i], pts[(i + 1) % n]);
      outline.quadraticCurveTo(pts[i].x, pts[i].y, m.x, m.y);
    }
    ctx.fillStyle = grey(k.lum * 0.6);
    ctx.fill(outline);
    ctx.save();
    ctx.clip(outline);
    ctx.fillStyle = grey(k.lum);
    ctx.beginPath();
    ctx.ellipse(
      k.x - k.r * 0.14,
      k.y - k.r * 0.16 * k.squash,
      k.r * 0.9,
      k.r * 0.85 * k.squash,
      k.angle,
      0,
      Math.PI * 2
    );
    ctx.fill();
    ctx.fillStyle = grey(k.lum + 0.11);
    ctx.beginPath();
    ctx.ellipse(
      k.x - k.r * 0.38,
      k.y - k.r * 0.4 * k.squash,
      k.r * 0.38,
      k.r * 0.3 * k.squash,
      k.angle,
      0,
      Math.PI * 2
    );
    ctx.fill();
    ctx.restore();
  }
}

function makeLeaves(W: number, H: number, rand: () => number): Leaf[] {
  const make = (r: () => number): Leaf => ({
    x: r() * W,
    y: r() * H,
    vx: 0,
    vy: 0,
    angle: r() * Math.PI * 2,
    spin: (r() - 0.5) * 0.004,
    size: H * POND_SCALE * (0.035 + r() * 0.08),
    lum: 0.7 + r() * 0.25,
  });
  const leaves = Array.from({ length: Math.max(5, Math.round(W / K / 34)) }, () => make(rand));
  // One more, from its own random stream so everything placed after the first set stays put.
  leaves.push(make(mulberry32(31)));
  return leaves;
}

function drawLeaf(ctx: CanvasRenderingContext2D, l: Leaf) {
  const x = Math.round(l.x);
  const y = Math.round(l.y);
  const c = Math.cos(l.angle) * l.size;
  const s = Math.sin(l.angle) * l.size;
  // An angular, slightly lopsided fragment: tip, wide shoulder, stem, narrow shoulder.
  ctx.fillStyle = grey(l.lum);
  ctx.beginPath();
  ctx.moveTo(x + c, y + s);
  ctx.lineTo(x - s * 0.7 - c * 0.2, y + c * 0.7 - s * 0.2);
  ctx.lineTo(x - c * 0.9, y - s * 0.9);
  ctx.lineTo(x + s * 0.35 + c * 0.1, y - c * 0.35 + s * 0.1);
  ctx.closePath();
  ctx.fill();
}

/** Moves a point in towards the middle of the pond, for the rounded pond (see ROUND_PULL). */
function pullIn(p: Point, W: number, H: number): Point {
  return { x: W / 2 + (p.x - W / 2) * ROUND_PULL, y: H / 2 + (p.y - H / 2) * ROUND_PULL };
}

/** Two lotus beds, a few anchored flowers, and smaller pads and leaves round the edges. */
function makePads(W: number, H: number, rand: () => number): Pad[] {
  const pads: Pad[] = [];
  // glow scales the bed's brightness; the lower-left bed sits quieter so it doesn't pull the eye.
  for (const bed of [
    { x: 0.78, y: 0.36, n: 3, glow: 1 },
    { x: 0.16, y: 0.74, n: 2, glow: 0.6 },
  ]) {
    for (let i = 0; i < bed.n; i++) {
      const r = H * POND_SCALE * (0.075 + rand() * 0.04);
      pads.push({
        x: bed.x * W + (rand() - 0.5) * H * 0.34,
        y: bed.y * H + (rand() - 0.5) * H * 0.26,
        vx: 0,
        vy: 0,
        angle: rand() * Math.PI * 2,
        spin: (rand() - 0.5) * 0.0015,
        r,
        lum: (0.44 + rand() * 0.08) * bed.glow,
        flower: i === 0,
        glow: bed.glow,
      });
    }
  }
  // The lower-left bed is just its flowering pad, sitting where the leftmost of the two was.
  // Both are still generated above so the random stream, and everything after it, stays put.
  const [flowering, plain] = pads.splice(-2);
  if (plain.x < flowering.x) {
    flowering.x = plain.x;
    flowering.y = plain.y;
  }
  pads.push(flowering);
  // The leftmost pad of the upper-right bed moves down beside it, so the lower left has a pair.
  let left = 0;
  for (let k = 1; k < 3; k++) if (pads[k].x < pads[left].x) left = k;
  pads[left].x = flowering.x + H * POND_SCALE * 0.17;
  pads[left].y = flowering.y - H * POND_SCALE * 0.04;
  // The two left in the upper-right bed sit in the top-right corner and overlap: the plain pad
  // tucks in just below the flowering one, which is drawn on top.
  const rest = [0, 1, 2].filter((k) => k !== left).map((k) => pads[k]);
  const top = rest.find((p) => p.flower) ?? rest[0];
  const under = rest.find((p) => p !== top);
  // Up into the top-right corner, short of where the screen fades out.
  top.x = 0.8 * W;
  top.y = 0.25 * H;
  if (under) {
    under.x = top.x + H * POND_SCALE * 0.04;
    under.y = top.y + H * POND_SCALE * 0.11;
  }
  // Three anchored flowers in the top left, no pads, fading out with the screen's edge.
  // Their own random stream, so the beds above don't move.
  const frand = mulberry32(11);
  for (const [ox, oy, size] of [
    [0, 0, 1],
    [0.09, 0.07, 0.8],
    [-0.055, 0.11, 0.7],
  ]) {
    pads.push({
      x: 0.13 * W + ox * H * POND_SCALE,
      y: 0.18 * H + oy * H * POND_SCALE,
      vx: 0,
      vy: 0,
      angle: frand() * Math.PI * 2,
      spin: 0,
      r: H * POND_SCALE * 0.085 * size,
      lum: 0.46 + frand() * 0.06,
      flower: true,
      glow: 0.72, // a step below the koi, so the fish stay the brightest thing in the pond
      fixed: true,
      bare: true,
    });
  }

  // Scattered round leaves, a few lily pads and small flowers, filling the edges around the
  // rocks so each side carries some weight and the middle stays open for the fish.
  // x is a fraction of the width, y and r of the height. Own random stream again.
  const drand = mulberry32(23);
  // soft dims the small pieces along the top and bottom, so they sit back behind the corners.
  const add = (x: number, y: number, r: number, kind: "leaf" | "pad" | "flower", soft = false) =>
    pads.push({
      x: x * W,
      y: y * H,
      vx: 0,
      vy: 0,
      angle: drand() * Math.PI * 2,
      spin: kind === "flower" ? 0 : (drand() - 0.5) * 0.001,
      r: r * H * POND_SCALE,
      lum: (kind === "leaf" ? 0.5 + drand() * 0.1 : 0.46 + drand() * 0.08) * (soft ? 0.75 : 1),
      flower: kind === "flower",
      glow: 0.62 * (soft ? 0.75 : 1),
      fixed: kind === "flower",
      bare: kind === "flower",
    });
  for (const c of [
    { x: 0.11, y: 0.44, n: 5, soft: false },
    { x: 0.34, y: 0.76, n: 3, soft: true },
    { x: 0.63, y: 0.16, n: 3, soft: true },
    { x: 0.91, y: 0.56, n: 3, soft: false },
  ]) {
    for (let i = 0; i < c.n; i++) {
      add(
        c.x + (drand() - 0.5) * 0.08,
        c.y + (drand() - 0.5) * 0.14,
        0.022 + drand() * 0.016,
        "leaf",
        c.soft
      );
    }
  }
  add(0.37, 0.12, 0.06, "pad", true);
  add(0.32, 0.2, 0.042, "pad", true);
  add(0.55, 0.84, 0.055, "pad", true);
  add(0.41, 0.18, 0.045, "flower", true);
  add(0.3, 0.7, 0.04, "flower");
  // add(0.14, 0.52, 0.035, "flower"); // the middle of the left side: removed (2026-12-12)
  // The loose drifting flower, mid-left: removed (2026-12-12).
  // // A loose flower in the lower left with no pad, drifting and turning on the ripples.
  // pads.push({
  //   x: 0.19 * W,
  //   y: 0.64 * H,
  //   vx: 0,
  //   vy: 0,
  //   angle: drand() * Math.PI * 2,
  //   spin: 0.0008,
  //   r: 0.05 * H * POND_SCALE,
  //   lum: 0.5,
  //   flower: true,
  //   glow: 0.72,
  //   bare: true,
  // });
  // One lotus in the bottom right, past the rocks.
  add(0.82, 0.8, 0.05, "flower");
  return pads;
}

function drawPad(ctx: CanvasRenderingContext2D, p: Pad) {
  const x = Math.round(p.x);
  const y = Math.round(p.y);
  if (!p.bare) drawPadDisc(ctx, p, x, y);
  if (!p.flower) return;
  // A lotus flower: pointed petals round a bright centre.
  const fr = p.r * 0.6;
  ctx.fillStyle = petal(p.glow);
  for (let k = 0; k < 6; k++) {
    const a = p.angle * 0.5 + (k / 6) * Math.PI * 2;
    ctx.beginPath();
    ctx.ellipse(
      x + Math.cos(a) * fr * 0.5,
      y + Math.sin(a) * fr * 0.5,
      fr * 0.55,
      fr * 0.24,
      a,
      0,
      Math.PI * 2
    );
    ctx.fill();
  }
  ctx.fillStyle = petal(0.78 * p.glow);
  ctx.beginPath();
  ctx.arc(x, y, fr * 0.28, 0, Math.PI * 2);
  ctx.fill();
}

function drawPadDisc(ctx: CanvasRenderingContext2D, p: Pad, x: number, y: number) {
  // Too small for a notch and veins to read: a plain round leaf with a dark rim.
  if (p.r < 5 * K) {
    ctx.fillStyle = grey(p.lum);
    ctx.beginPath();
    ctx.arc(x, y, p.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = grey(p.lum * 0.45);
    ctx.lineWidth = K;
    ctx.stroke();
    return;
  }
  // The pad: a disc with a wedge cut to the centre.
  ctx.fillStyle = grey(p.lum);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.arc(x, y, p.r, p.angle + 0.22, p.angle + Math.PI * 2 - 0.22);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = grey(p.lum * 0.45); // dark rim, so pads read against the water
  ctx.lineWidth = 1.2 * K;
  ctx.stroke();
  // Veins.
  ctx.strokeStyle = grey(p.lum * 0.6);
  ctx.lineWidth = K;
  ctx.beginPath();
  for (let k = 1; k < 6; k++) {
    const a = p.angle + (k / 6) * Math.PI * 2;
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * p.r * 0.85, y + Math.sin(a) * p.r * 0.85);
  }
  ctx.stroke();
}

/**
 * One pixel per brightness level, S×S device pixels: a square with a thin dark gap around it,
 * like the cells of an old monochrome screen. Brightness shows only as colour.
 * Level 0 is a switched-off cell: plain page background.
 */
export function buildSprites(S: number, { palette, background }: Scheme) {
  return palette.map((col, k) => {
    const sprite = new Uint32Array(S * S);
    if (k === 0)
      return sprite.fill(
        ((255 << 24) | (background[2] << 16) | (background[1] << 8) | background[0]) >>> 0
      );
    const gapCol = col.map((c, i) => background[i] + (c - background[i]) * 0.12);
    const half = S * 0.45; // a gap of 0.1 cell around each square
    const SS = 4;
    for (let py = 0; py < S; py++) {
      for (let px = 0; px < S; px++) {
        let cover = 0;
        for (let sy = 0; sy < SS; sy++) {
          for (let sx = 0; sx < SS; sx++) {
            const dx = Math.abs(px + (sx + 0.5) / SS - S / 2);
            const dy = Math.abs(py + (sy + 0.5) / SS - S / 2);
            if (dx <= half && dy <= half) cover++;
          }
        }
        cover /= SS * SS;
        const r = Math.round(gapCol[0] + (col[0] - gapCol[0]) * cover);
        const g = Math.round(gapCol[1] + (col[1] - gapCol[1]) * cover);
        const b = Math.round(gapCol[2] + (col[2] - gapCol[2]) * cover);
        sprite[py * S + px] = ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
      }
    }
    return sprite;
  });
}

function makeFish(W: number, H: number, rand: () => number, variety: Variety): Fish {
  const length = H * POND_SCALE * (0.37 + rand() * 0.065);
  const heading = rand() * Math.PI * 2;
  const x = W * (0.2 + rand() * 0.6);
  const y = H * (0.3 + rand() * 0.4);
  const seed = rand();
  const cruise = length * (0.2 + 0.1 * seed);
  const path = Array.from({ length: 24 }, (_, i) => ({
    x: x - Math.cos(heading) * length * 0.06 * i,
    y: y - Math.sin(heading) * length * 0.06 * i,
  }));
  return {
    path,
    spine: path.slice(0, SEGMENTS).map((p) => ({ ...p })),
    heading,
    turn: 0,
    speed: cruise,
    cruise,
    beat: seed * 10,
    swim: 0.4,
    phase: 0,
    length,
    width: length * 0.1,
    seed,
    goal: { x, y },
    goalUntil: 0,
    fear: 0,
    fleeAngle: 0,
    target: null,
    patches:
      variety === "showa"
        ? SHOWA
        : variety === "tancho"
          ? (speckles(rand), TANCHO)
          : (speckles(rand), []), // still draw the speckles, so the random stream is unchanged
    variety,
  };
}

/**
 * A long, soft fin trailing from (x, y) at `angle`: a tapering ribbon whose centre line bends
 * further the further out it gets, with the bend running down it a little late, like fabric
 * following a wave. Used for the koi's tails and the ogon's long fins.
 */
function ribbon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  length: number,
  width: number,
  phase: number,
  amp: number,
  paint: (alpha: number) => string,
  veil = false
) {
  const SEGS = 12;
  const mid: Point[] = [{ x, y }];
  const dirs: number[] = [angle];
  let a = angle;
  for (let j = 1; j <= SEGS; j++) {
    const t = j / SEGS;
    a = angle + Math.sin(phase - t * 2.4) * amp * t;
    const prev = mid[j - 1];
    mid.push({
      x: prev.x + Math.cos(a) * (length / SEGS),
      y: prev.y + Math.sin(a) * (length / SEGS),
    });
    dirs.push(a);
  }
  const left: Point[] = [];
  const right: Point[] = [];
  for (let j = 0; j <= SEGS; j++) {
    const t = j / SEGS;
    // A fin is widest a third of the way out, then tapers to a soft point. A veil (the tail)
    // starts at the body's width and opens out, staying broad to its trailing edge.
    const w = veil
      ? width * (0.5 + 0.7 * Math.sin(Math.PI * Math.min(1, t * 0.8))) * (1 - t * 0.25)
      : width * Math.sin(Math.PI * Math.min(1, 0.25 + t * 0.95)) * (1 - t * 0.55);
    const n = dirs[j] + Math.PI / 2;
    left.push({ x: mid[j].x + Math.cos(n) * w, y: mid[j].y + Math.sin(n) * w });
    right.push({ x: mid[j].x - Math.cos(n) * w, y: mid[j].y - Math.sin(n) * w });
  }
  const pts = [...left, ...right.reverse()];
  // Solid at the root, fading out to the tip. The pond turns this fade into scattered pixels.
  const g = ctx.createLinearGradient(x, y, mid[SEGS].x, mid[SEGS].y);
  g.addColorStop(0, paint(0.97));
  g.addColorStop(0.35, paint(0.75));
  g.addColorStop(0.75, paint(0.3));
  g.addColorStop(1, paint(0.02));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length - 1; i++) {
    const m = { x: (pts[i].x + pts[i + 1].x) / 2, y: (pts[i].y + pts[i + 1].y) / 2 };
    ctx.quadraticCurveTo(pts[i].x, pts[i].y, m.x, m.y);
  }
  ctx.closePath();
  ctx.fill();
}

/** Draws a fish as brightness (red channel) and coverage (alpha). */
function drawFish(ctx: CanvasRenderingContext2D, f: Fish) {
  // Brightness in red/green, koi colour tag in blue (see KOI_WHITE).
  const ogon = f.variety === "ogon";
  const kind = ogon ? KOI_GOLD : KOI_WHITE;
  const shade = (l: number, a = 1, tag = kind) => {
    const v = Math.round(Math.max(0, Math.min(1, l)) * 255);
    return `rgba(${v},${v},${tag},${a})`;
  };
  const s = f.spine;
  const n = s.length;
  const dirAt = (i: number) =>
    i === 0
      ? Math.atan2(s[0].y - s[1].y, s[0].x - s[1].x)
      : Math.atan2(s[i - 1].y - s[i].y, s[i - 1].x - s[i].x);

  const tail = s[n - 1];
  const ta = dirAt(n - 1) + Math.PI;
  const swing = Math.sin(f.phase * 1.2) * 0.32;
  const tl = f.length * 0.36;
  const tone = ogon ? KOI_LUM[3] : KOI_LUM[0];
  // A flowing tail: one veil that carries on the body's swimming wave, so it trails behind and
  // ripples a beat late, softly split into two lobes towards the end.
  const tailTone = (ogon ? 0.85 : 0.95) * tone;
  const tailDir = ta + swing * 0.35;
  ribbon(
    ctx,
    tail.x,
    tail.y,
    tailDir,
    tl * 0.95,
    f.width * 0.6,
    f.phase - 0.9,
    0.5,
    (a) => shade(tailTone, a),
    true
  );
  for (const side of [-1, 1]) {
    ribbon(
      ctx,
      tail.x,
      tail.y,
      tailDir + side * 0.16,
      tl * 1.1,
      f.width * 0.35,
      f.phase - 1.1 - side * 0.15,
      0.55,
      (a) => shade(tailTone, a * 0.9)
    );
  }

  // Pectoral and pelvic fins, sweeping back as they paddle.
  const flap = Math.sin(f.phase * 0.7) * 0.3;
  const finScale = ogon ? 1.25 : 1;
  // The ogon's long fins are a shade greyer than its body, so they read as fins, not more fish.
  const finTone = ogon ? 0.72 : 0.95;
  for (const [idx, size] of [
    [3, 1.05 * finScale],
    [8, 0.6 * finScale],
  ] as const) {
    const a = dirAt(idx);
    for (const side of [-1, 1]) {
      const fa = a + side * (2.45 + flap * side);
      ctx.fillStyle = shade(finTone * tone, 0.8);
      if (ogon) {
        // Long, trailing fins that ripple out behind the paddle stroke.
        const rx = s[idx].x + Math.cos(fa) * f.width * 0.55;
        const ry = s[idx].y + Math.sin(fa) * f.width * 0.55;
        ribbon(
          ctx,
          rx,
          ry,
          fa - side * 0.25,
          f.width * size * 2.3,
          f.width * size * 0.55,
          f.phase * 0.7 + side,
          0.4 * side,
          (al) => shade(0.85 * tone, al)
        );
        continue;
      }
      ctx.beginPath();
      ctx.ellipse(
        s[idx].x + Math.cos(fa) * f.width * (0.3 + size * 0.75),
        s[idx].y + Math.sin(fa) * f.width * (0.3 + size * 0.75),
        f.width * size,
        f.width * size * (ogon ? 0.5 : 0.42),
        fa,
        0,
        Math.PI * 2
      );
      ctx.fill();
      if (!ogon && idx === 3) {
        // Showa's black fin bases (motoguro).
        ctx.fillStyle = shade(KOI_LUM[2], 0.8, KOI_SUMI);
        ctx.beginPath();
        ctx.ellipse(
          s[idx].x + Math.cos(fa) * f.width * 0.8,
          s[idx].y + Math.sin(fa) * f.width * 0.8,
          f.width * size * 0.45,
          f.width * size * 0.3,
          fa,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
    }
  }

  // Body outline: nose, down one flank, round the tail, back up the other.
  const left: Point[] = [];
  const right: Point[] = [];
  for (let i = 0; i < n; i++) {
    const a = dirAt(i) + Math.PI / 2;
    const w = f.width * bodyWidth(i / (n - 1));
    left.push({ x: s[i].x + Math.cos(a) * w, y: s[i].y + Math.sin(a) * w });
    right.push({ x: s[i].x - Math.cos(a) * w, y: s[i].y - Math.sin(a) * w });
  }
  const ha = dirAt(0);
  const nose = {
    x: s[0].x + Math.cos(ha) * f.width * 0.75,
    y: s[0].y + Math.sin(ha) * f.width * 0.75,
  };
  const pts = [nose, ...left, ...right.reverse()];
  const body = new Path2D();
  const mid = (p: Point, q: Point) => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
  const m0 = mid(pts[pts.length - 1], pts[0]);
  body.moveTo(m0.x, m0.y);
  for (let i = 0; i < pts.length; i++) {
    const m = mid(pts[i], pts[(i + 1) % pts.length]);
    body.quadraticCurveTo(pts[i].x, pts[i].y, m.x, m.y);
  }

  ctx.fillStyle = shade(tone);
  ctx.fill(body);
  ctx.save();
  ctx.clip(body);
  // One flank in shade.
  ctx.strokeStyle = shade(0.76 * tone);
  ctx.lineWidth = f.width * 0.7;
  ctx.beginPath();
  ctx.moveTo(right[right.length - 1].x, right[right.length - 1].y);
  for (let i = right.length - 2; i >= 0; i--) ctx.lineTo(right[i].x, right[i].y);
  ctx.stroke();
  if (ogon) {
    // Metallic sheen along the back.
    ctx.strokeStyle = shade(1);
    ctx.lineWidth = f.width * 0.45;
    ctx.beginPath();
    ctx.moveTo(s[1].x, s[1].y);
    for (let i = 2; i < n - 3; i++) ctx.lineTo(s[i].x, s[i].y);
    ctx.stroke();
  }
  for (const p of f.patches) {
    const pk = p.kind ?? 1;
    ctx.fillStyle = shade(KOI_LUM[pk], 1, KOI_TAGS[pk]);
    const i = Math.round(p.at * (n - 1));
    const a = dirAt(i) + Math.PI / 2;
    const w = f.width * bodyWidth(p.at);
    ctx.beginPath();
    ctx.ellipse(
      s[i].x + Math.cos(a) * w * p.side,
      s[i].y + Math.sin(a) * w * p.side,
      f.width * p.r * 0.65,
      f.width * p.r * 0.45,
      dirAt(i) + p.side * 2,
      0,
      Math.PI * 2
    );
    ctx.fill();
  }
  ctx.restore();
}

/** The point and heading a distance s back along the trail the head has swum. */
function alongPath(path: Point[], s: number) {
  for (let k = 1; k < path.length; k++) {
    const a = path[k - 1];
    const b = path[k];
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    if (d > 0 && s <= d)
      return {
        x: a.x + ((b.x - a.x) / d) * s,
        y: a.y + ((b.y - a.y) / d) * s,
        dir: Math.atan2(a.y - b.y, a.x - b.x),
      };
    s -= d;
  }
  return null;
}

/**
 * A bow wave: two faint lines peeling off the nose and spreading back in a V, like the wake
 * lines off a jet's nose. They follow the trail the head swam, so they curve through turns,
 * and fade along their length. Stronger the faster the fish goes.
 */
function drawWake(ctx: CanvasRenderingContext2D, f: Fish) {
  const strength = Math.min(1, f.speed / f.cruise);
  if (strength < 0.05) return;
  const reach = f.length * 0.9;
  const step = 1.5 * K;
  ctx.lineWidth = K;
  for (const side of [-1, 1]) {
    let prev: Point | null = null;
    for (let s = 0; s <= reach; s += step) {
      const p = alongPath(f.path, s);
      if (!p) break;
      const off = side * (f.width * 0.55 + s * 0.42);
      const q = { x: p.x - Math.sin(p.dir) * off, y: p.y + Math.cos(p.dir) * off };
      if (prev) {
        ctx.strokeStyle = grey(1, strength * (1 - s / reach));
        ctx.beginPath();
        ctx.moveTo(prev.x, prev.y);
        ctx.lineTo(q.x, q.y);
        ctx.stroke();
      }
      prev = q;
    }
  }
}

export default function Pond() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const bloomRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    const bloom = bloomRef.current;
    if (!wrap || !canvas || !bloom) return;
    const ctx = canvas.getContext("2d");
    const bctx = bloom.getContext("2d");
    const fishCanvas = document.createElement("canvas");
    const rockCanvas = document.createElement("canvas");
    const leafCanvas = document.createElement("canvas");
    const wakeCanvas = document.createElement("canvas");
    const stoneCanvas = document.createElement("canvas");
    const plantCanvas = document.createElement("canvas");
    const fctx = fishCanvas.getContext("2d", { willReadFrequently: true });
    const rctx = rockCanvas.getContext("2d", { willReadFrequently: true });
    const lctx = leafCanvas.getContext("2d", { willReadFrequently: true });
    const wctx = wakeCanvas.getContext("2d", { willReadFrequently: true });
    const sctx = stoneCanvas.getContext("2d", { willReadFrequently: true });
    const pctx = plantCanvas.getContext("2d", { willReadFrequently: true });
    if (!ctx || !bctx || !fctx || !rctx || !lctx || !wctx || !sctx || !pctx) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const rand = mulberry32(42);

    let PX = CELL;
    let W = 0;
    let H = 0;
    let cur = new Float32Array(0);
    let prev = new Float32Array(0);
    let floor = new Float32Array(0);
    let vignette = new Float32Array(0);
    let leaves: Leaf[] = [];
    let feed: Feed | null = null;
    let pads: Pad[] = [];
    let image: ImageData | null = null; // one pixel per cell, for the bloom
    let screen: ImageData | null = null; // the dots, at device resolution
    let screen32 = new Uint32Array(0);
    let levels = new Uint8Array(0);
    let S = 3; // device pixels per cell
    let sprites: Uint32Array[] = [];
    let scheme = makeScheme(pageTheme());
    let fish: Fish[] = [];
    let fishPx = new Uint8ClampedArray(0);
    let rockPx = new Uint8ClampedArray(0);
    let stonePx = new Uint8ClampedArray(0);
    let plantPx = new Uint8ClampedArray(0);
    let rimDist = new Float32Array(0); // distance to the stone rim's outer edge, negative inside
    let rimT = 0; // how deep the stones are, in cells
    let leafPx = new Uint8ClampedArray(0);
    let wakePx = new Uint8ClampedArray(0);
    let lastSprite = -Infinity;

    // Caustic cells: one drifting light point per cell, padded by a cell on every side.
    let cell = 40;
    let gw = 0;
    let gh = 0;
    let cpx = new Float32Array(0);
    let cpy = new Float32Array(0);
    let cph = new Float32Array(0);

    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      const nextPX = CELL;
      const nextS = Math.max(2, Math.round(nextPX * Math.min(2, window.devicePixelRatio || 1)));
      const nextW = Math.max(60, Math.ceil(rect.width / nextPX));
      const nextH = Math.max(40, Math.ceil(rect.height / nextPX));
      if (nextW === W && nextH === H && nextPX === PX && nextS === S) return;
      const sx = W ? nextW / W : 1;
      const sy = H ? nextH / H : 1;
      PX = nextPX;
      W = nextW;
      H = nextH;
      S = nextS;
      for (const c of [
        bloom,
        fishCanvas,
        rockCanvas,
        leafCanvas,
        wakeCanvas,
        stoneCanvas,
        plantCanvas,
      ]) {
        c.width = W;
        c.height = H;
      }
      canvas.width = W * S;
      canvas.height = H * S;
      for (const c of [canvas, bloom]) {
        c.style.width = `${W * PX}px`;
        c.style.height = `${H * PX}px`;
      }
      screen = ctx.createImageData(W * S, H * S);
      screen32 = new Uint32Array(screen.data.buffer);
      levels = new Uint8Array(W * H);
      sprites = buildSprites(S, scheme);
      cur = new Float32Array(W * H);
      prev = new Float32Array(W * H);
      floor = buildFloor(W, H);
      // Rocks never move, so they're drawn once per resize.
      rctx.clearRect(0, 0, W, H);
      drawRocks(
        rctx,
        buildRocks(W, H).map((k) => (POND_ROUND ? { ...k, ...pullIn(k, W, H) } : k))
      );
      rockPx = rctx.getImageData(0, 0, W, H).data;
      // The stone rim and its plants never move either.
      sctx.clearRect(0, 0, W, H);
      pctx.clearRect(0, 0, W, H);
      if (STONE_RIM) {
        drawRim(sctx, W, H);
        drawPlants(pctx, W, H);
        const { m, T, rc } = rimSize(H);
        rimT = T;
        rimDist = new Float32Array(W * H);
        for (let y = 0; y < H; y++)
          for (let x = 0; x < W; x++)
            rimDist[y * W + x] = insetBoxDist(x + 0.5, y + 0.5, W, H, m, rc);
      }
      stonePx = sctx.getImageData(0, 0, W, H).data;
      plantPx = pctx.getImageData(0, 0, W, H).data;
      image = bctx.createImageData(W, H);
      lastSprite = -Infinity;

      // How "on" the screen is at each cell: full in the middle, falling to nothing at the edges.
      // The render loop switches cells off against a dither threshold, so the edges dissolve dot by dot.
      vignette = new Float32Array(W * H);
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          let e: number;
          if (STONE_RIM) {
            // Solid up to the stones' outer edge, and wherever a plant spills past it.
            const i = y * W + x;
            e = rimDist[i] < 0 || plantPx[i * 4 + 3] > 128 ? 1 : 0;
          } else if (POND_ROUND) {
            // Full inside, dissolving over a band just inside the outline.
            e = Math.max(0, Math.min(1, -pondEdge(x + 0.5, y + 0.5, W, H).d / (POND_FADE * H)));
          } else {
            const ex = Math.min(1, Math.min(x, W - 1 - x) / (W * 0.22));
            const ey = Math.min(1, Math.min(y, H - 1 - y) / (H * 0.27));
            e = ex * ey;
          }
          vignette[y * W + x] = e * e * (3 - 2 * e);
        }
      }

      cell = Math.max(20 * K, Math.round((H * POND_SCALE) / 4.2)); // smaller cells: a finer honeycomb of light
      gw = Math.ceil(W / cell) + 2;
      gh = Math.ceil(H / cell) + 2;
      cpx = new Float32Array(gw * gh);
      cpy = new Float32Array(gw * gh);
      const crand = mulberry32(3);
      cph = new Float32Array(gw * gh * 4).map(() => crand() * Math.PI * 2);

      for (const f of fish) {
        for (const p of [...f.path, ...f.spine, f.goal]) {
          p.x *= sx;
          p.y *= sy;
        }
      }
      const count = 2;
      fish = fish.slice(0, count);
      for (let k = fish.length; k < count; k++)
        fish.push(makeFish(W, H, rand, k === 0 ? "showa" : "tancho")); // was "ogon", the orange-gold koi
      if (leaves.length === 0) leaves = makeLeaves(W, H, rand);
      else
        for (const l of leaves) {
          l.x *= sx;
          l.y *= sy;
        }
      if (pads.length === 0) {
        pads = makePads(W, H, rand);
        if (POND_ROUND) for (const p of pads) Object.assign(p, pullIn(p, W, H));
      } else
        for (const p of pads) {
          p.x *= sx;
          p.y *= sy;
        }
    };

    const disturb = (cx: number, cy: number, radius: number, amount: number) => {
      const r = Math.ceil(radius);
      for (let y = Math.max(1, Math.floor(cy) - r); y <= Math.min(H - 2, Math.floor(cy) + r); y++) {
        for (
          let x = Math.max(1, Math.floor(cx) - r);
          x <= Math.min(W - 2, Math.floor(cx) + r);
          x++
        ) {
          const d = Math.hypot(x - cx, y - cy) / radius;
          if (d < 1) cur[y * W + x] += amount * (0.5 + 0.5 * Math.cos(d * Math.PI));
        }
      }
    };

    const stepWater = () => {
      for (let y = 1; y < H - 1; y++) {
        const row = y * W;
        for (let x = 1; x < W - 1; x++) {
          const i = row + x;
          prev[i] = ((cur[i - 1] + cur[i + 1] + cur[i - W] + cur[i + W]) * 0.5 - prev[i]) * DAMPING;
        }
      }
      const t = cur;
      cur = prev;
      prev = t;
    };

    // Move the head and record where it went. The body is laid along that trail, so every part
    // of the fish passes through the same water the head did, the way a real fish swims.
    const moveHead = (f: Fish, x: number, y: number) => {
      const path = f.path;
      if (Math.hypot(path[0].x - path[1].x, path[0].y - path[1].y) >= f.length * 0.02)
        path.unshift({ x, y });
      else path[0] = { x, y };
      // Forget the trail beyond the tail.
      let total = 0;
      for (let k = 1; k < path.length; k++) {
        total += Math.hypot(path[k].x - path[k - 1].x, path[k].y - path[k - 1].y);
        if (total > f.length * 1.3 && k > 2) {
          path.length = k + 1;
          break;
        }
      }
    };

    // Lay the body along the trail, then add the swimming wave: barely there at the head,
    // growing towards the tail, and travelling backwards along the body.
    const layBody = (f: Fish) => {
      const spacing = f.length / (SEGMENTS - 1);
      const line: Point[] = [{ ...f.path[0] }];
      let prevPt = f.path[0];
      let k = 1;
      let need = spacing;
      while (line.length < SEGMENTS) {
        if (k < f.path.length) {
          const next = f.path[k];
          const d = Math.hypot(next.x - prevPt.x, next.y - prevPt.y);
          if (d >= need && d > 0) {
            const t = need / d;
            prevPt = {
              x: prevPt.x + (next.x - prevPt.x) * t,
              y: prevPt.y + (next.y - prevPt.y) * t,
            };
            line.push(prevPt);
            need = spacing;
          } else {
            need -= d;
            prevPt = next;
            k++;
          }
        } else {
          // Trail ran out (just spawned or just dropped): carry straight on behind.
          const a = line[line.length - 2] ?? {
            x: prevPt.x + Math.cos(f.heading),
            y: prevPt.y + Math.sin(f.heading),
          };
          const b = line[line.length - 1];
          const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
          prevPt = { x: b.x + ((b.x - a.x) / d) * need, y: b.y + ((b.y - a.y) / d) * need };
          line.push(prevPt);
          need = spacing;
        }
      }
      // A koi's head and shoulders are stiff; only the back half really bends. Pull the front of
      // the body towards a straight line out behind the head, fading out just past halfway,
      // so it curves like a fish rather than winding through the trail like a snake.
      const hx = line[0].x - line[2].x;
      const hy = line[0].y - line[2].y;
      const hd = Math.hypot(hx, hy) || 1;
      for (let i = 1; i < SEGMENTS; i++) {
        const t = i / (SEGMENTS - 1);
        const w = 0.65 * Math.pow(Math.max(0, 1 - t / 0.58), 1.2);
        line[i] = {
          x: line[i].x + (line[0].x - (hx / hd) * spacing * i - line[i].x) * w,
          y: line[i].y + (line[0].y - (hy / hd) * spacing * i - line[i].y) * w,
        };
      }
      // And no joint bends further than a koi's body can: in a sharp turn the tail swings
      // wide behind instead of tracing every coil of the trail.
      for (let i = 2; i < SEGMENTS; i++) {
        const prevA = Math.atan2(line[i - 1].y - line[i - 2].y, line[i - 1].x - line[i - 2].x);
        const a = Math.atan2(line[i].y - line[i - 1].y, line[i].x - line[i - 1].x);
        const bend = angleDiff(prevA, a);
        const max = 0.19;
        if (Math.abs(bend) > max) {
          const na = prevA + Math.sign(bend) * max;
          line[i] = {
            x: line[i - 1].x + Math.cos(na) * spacing,
            y: line[i - 1].y + Math.sin(na) * spacing,
          };
        }
      }
      f.spine = line.map((p, i) => {
        const t = i / (SEGMENTS - 1);
        const a = line[Math.max(0, i - 1)];
        const b = line[Math.min(SEGMENTS - 1, i + 1)];
        const d = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const nx = -(b.y - a.y) / d;
        const ny = (b.x - a.x) / d;
        const ramp = Math.min(1, Math.max(0, (t - 0.15) / 0.85));
        const amp =
          f.length * (0.007 + 0.048 * Math.pow(ramp * ramp * (3 - 2 * ramp), 1.5)) * f.swim;
        const off = amp * Math.sin(f.beat - 4.6 * t); // under one wave along the body: a tail sweep, not a slither
        return { x: p.x + nx * off, y: p.y + ny * off };
      });
      f.phase = f.beat;
    };

    const translateFish = (f: Fish, dx: number, dy: number) => {
      for (const q of f.path) {
        q.x += dx;
        q.y += dy;
      }
      for (const q of f.spine) {
        q.x += dx;
        q.y += dy;
      }
    };

    // Keep a whole fish inside the pond by sliding it, never by moving its head alone (that pivots the body).
    const shiftInside = (f: Fish) => {
      if (POND_ROUND) {
        // Nudge the whole fish back in by its furthest-out point, so none of it reaches the rim.
        const margin = 0.17 * H;
        let over = 0;
        let ux = 0;
        let uy = 0;
        for (const q of f.spine) {
          const e = pondEdge(q.x, q.y, W, H);
          if (e.d + margin > over) {
            over = e.d + margin;
            ux = e.nx;
            uy = e.ny;
          }
        }
        if (over > 0) translateFish(f, -ux * over, -uy * over);
        return;
      }
      let dx = 0;
      let dy = 0;
      for (const q of f.spine) {
        dx = Math.max(dx, 2 - q.x);
        dx = Math.min(dx, W - 3 - q.x);
        dy = Math.max(dy, 2 - q.y);
        dy = Math.min(dy, H - 3 - q.y);
      }
      if (dx || dy) translateFish(f, dx, dy);
    };

    // Hard rule: fish never touch. Any part of two bodies that comes too close pushes the
    // whole fish apart (shared between them, unless one is being held by the pointer).
    const separate = () => {
      for (let pass = 0; pass < 3; pass++) {
        for (let a = 0; a < fish.length; a++) {
          for (let b = a + 1; b < fish.length; b++) {
            const A = fish[a];
            const B = fish[b];
            let px = 0;
            let py = 0;
            for (let i = 0; i < SEGMENTS; i++) {
              const ra = A.width * bodyWidth(i / (SEGMENTS - 1));
              for (let j = 0; j < SEGMENTS; j++) {
                const clear = ra + B.width * bodyWidth(j / (SEGMENTS - 1)) + 3 * K;
                const ddx = A.spine[i].x - B.spine[j].x;
                const ddy = A.spine[i].y - B.spine[j].y;
                const d = Math.hypot(ddx, ddy) || 0.01;
                const push = clear - d;
                if (push > Math.hypot(px, py)) {
                  // keep the deepest overlap
                  px = (ddx / d) * push;
                  py = (ddy / d) * push;
                }
              }
            }
            if (px === 0 && py === 0) continue;
            const aHeld = drag?.fish === A;
            const bHeld = drag?.fish === B;
            if (aHeld || bHeld) {
              // Bumped by a fish being carried: a small nudge each step, never a jump. By now it is
              // usually already swimming off (see stepFish), so the nudge just keeps them apart.
              const free = aHeld ? B : A;
              const sign = aHeld ? -1 : 1;
              const m = Math.hypot(px, py);
              const step = Math.min(m * 0.2, 0.35 * K);
              translateFish(free, (px / m) * step * sign, (py / m) * step * sign);
              shiftInside(free);
              continue;
            }
            const shareA = aHeld ? 0 : bHeld ? 1 : 0.5;
            const shareB = 1 - shareA;
            translateFish(A, px * shareA, py * shareA);
            translateFish(B, -px * shareB, -py * shareB);
            // A fish pushed against the edge slides back in; the next pass moves the other one instead.
            if (!aHeld) shiftInside(A);
            if (!bHeld) shiftInside(B);
          }
        }
      }
    };

    let simTime = 0;

    const stepFish = () => {
      const dt = STEP / 1000;
      simTime += dt;
      const calm = reduceMotion ? 0.45 : 1;
      for (const f of fish) {
        const head = f.path[0];

        // Held by the pointer: the spot it was grabbed by stays under the pointer, the head
        // turns gradually towards where it's being pulled, and the body trails along its path.
        if (drag && drag.fish === f) {
          const ddx = drag.to.x + drag.offset.x - head.x;
          const ddy = drag.to.y + drag.offset.y - head.y;
          const dist = Math.hypot(ddx, ddy);
          if (dist > 1.5 * K) {
            const swing = angleDiff(f.heading, Math.atan2(ddy, ddx));
            f.heading = angleDiff(0, f.heading + Math.max(-dt * 4, Math.min(dt * 4, swing)));
          }
          f.turn = 0;
          f.speed = Math.min(f.length * 3, (dist * 0.2) / dt);
          f.swim = 0.3 + 0.7 * Math.min(1, f.speed / (f.cruise * 1.2));
          f.beat += dt * Math.PI * 2 * (0.9 + (1.6 * f.speed) / f.length);
          moveHead(f, head.x + ddx * 0.2, head.y + ddy * 0.2);
          layBody(f);
          continue;
        }

        // Food beats everything but fright: each fish heads for its own side of the spot, so
        // they gather round it nose to nose instead of piling into each other.
        let chase = Infinity; // how far its nose is from where it wants to feed
        if (feed && f.fear < 0.3) {
          const side = fish.indexOf(f) === 0 ? -1 : 1;
          const spot = { x: feed.x + side * f.length * 0.12, y: feed.y + side * f.length * 0.05 };
          const nx = head.x + Math.cos(f.heading) * f.width * 0.75;
          const ny = head.y + Math.sin(f.heading) * f.width * 0.75;
          chase = Math.hypot(spot.x - nx, spot.y - ny);
          f.goal = spot;
          f.goalUntil = simTime + 1;
          if (chase < f.width * 3 && simTime >= feed.nibbleAt) {
            disturb(nx, ny, 1.8 * K, -1); // a little gulp at the surface
            feed.nibbleAt = simTime + 0.35 + rand() * 0.4;
          }
        }

        // Where it wants to go: a slowly changing goal inside the pond, or something worth a look.
        if (chase < Infinity) {
          // already set by the food
        } else if (f.target) {
          f.goal = f.target;
          f.goalUntil = simTime + 4;
          f.target = null;
        }
        if (
          chase === Infinity &&
          (simTime > f.goalUntil ||
            Math.hypot(f.goal.x - head.x, f.goal.y - head.y) < f.length * 0.3)
        ) {
          if (POND_ROUND) {
            // Somewhere well inside the water, across the pond from where it is now, so it makes
            // long sweeps round it.
            const a = Math.atan2(head.y - H / 2, head.x - W / 2) + Math.PI + (rand() - 0.5) * 1.6;
            let goal = { x: W / 2, y: H / 2 };
            for (let tries = 0; tries < 12; tries++) {
              const r = 0.15 + rand() * 0.85;
              const g = {
                x: W / 2 + Math.cos(a) * r * W * 0.4,
                y: H / 2 + Math.sin(a) * r * H * 0.4,
              };
              if (pondEdge(g.x, g.y, W, H).d < -0.3 * H) {
                goal = g;
                break;
              }
            }
            f.goal = goal;
          } else {
            // Goals sit towards the far side, so the fish make long runs along the wide pond.
            const side = head.x < W / 2 ? 1 : -1;
            f.goal = {
              x: W / 2 + side * W * (0.12 + rand() * 0.18),
              y: H * (0.36 + rand() * 0.28),
            };
          }
          f.goalUntil = simTime + 4 + rand() * 5;
        }
        let bx = f.goal.x - head.x;
        let by = f.goal.y - head.y;
        const gd = Math.hypot(bx, by) || 1;
        bx /= gd;
        by /= gd;

        // Keep inside the visible pond: look a body length ahead and start a wide turn early.
        // Going for food it only looks a little ahead and turns away gently, or food near
        // the edge would push it back before it got there.
        const feeding = chase < Infinity;
        const ahead = f.length * (feeding ? 0.35 : 1.1);
        const lx = head.x + Math.cos(f.heading) * ahead;
        const ly = head.y + Math.sin(f.heading) * ahead;
        const mx = W * 0.16;
        const my = H * 0.2;
        const out = POND_ROUND
          ? Math.max(0, pondEdge(lx, ly, W, H).d + 0.3 * H)
          : Math.max(mx - lx, lx - (W - mx), my - ly, ly - (H - my), 0);
        if (out > 0) {
          const cx = W / 2 - head.x;
          const cy = H / 2 - head.y;
          const cd = Math.hypot(cx, cy) || 1;
          const pull =
            Math.min(3, 0.8 + out / (f.length * 0.25)) * (1 + f.fear * 5) * (feeding ? 0.3 : 1); // even a bolting fish turns away from the edge
          bx += (cx / cd) * pull;
          by += (cy / cd) * pull;
        }

        // Look ahead for other fish and steer away early; the closer they are, the stronger.
        const reach = f.length * 0.7;
        const probe = {
          x: head.x + Math.cos(f.heading) * reach,
          y: head.y + Math.sin(f.heading) * reach,
        };
        let ax = 0;
        let ay = 0;
        let crowd = 0;
        for (const o of fish) {
          if (o === f) continue;
          for (const m of o.spine) {
            for (const q of [head, probe]) {
              const ddx = q.x - m.x;
              const ddy = q.y - m.y;
              const d = Math.hypot(ddx, ddy) || 0.01;
              const range = f.length * 1.05;
              if (d < range) {
                const w = (1 - d / range) ** 2;
                ax += (ddx / d) * w;
                ay += (ddy / d) * w;
                crowd += w;
              }
            }
          }
        }
        const urgency = Math.min(1, crowd * 0.6) * (feeding ? 0.4 : 1); // jostling for food, they put up with each other
        if (urgency > 0) {
          const ad = Math.hypot(ax, ay) || 1;
          bx = bx * (1 - urgency) + (ax / ad) * 3 * urgency;
          by = by * (1 - urgency) + (ay / ad) * 3 * urgency;
          if (urgency > 0.6) f.goalUntil = Math.min(f.goalUntil, simTime + 1.2); // pick somewhere else soon
        }

        // A fish being carried about is a disturbance in the water. Like a real koi it senses it
        // coming through the pressure wave before contact and slips away: the closer it gets,
        // the more it hurries, always swimming off from the nearest part of it.
        if (drag && drag.fish !== f) {
          const held = drag.fish;
          const range = f.length * 1.3;
          let best = range;
          let awayX = 0;
          let awayY = 0;
          for (const q of [head, f.spine[Math.floor(SEGMENTS * 0.4)]]) {
            for (const m of held.spine) {
              const ddx = q.x - m.x;
              const ddy = q.y - m.y;
              const d = Math.hypot(ddx, ddy) || 0.01;
              if (d < best) {
                best = d;
                awayX = ddx / d;
                awayY = ddy / d;
              }
            }
          }
          if (best < range) {
            // Felt sooner and more sharply when the carried fish is moving fast.
            const rush = Math.min(1, held.speed / held.cruise / 3);
            const threat = (1 - best / range) ** 1.4 * (0.55 + 0.45 * rush);
            const away = Math.atan2(awayY, awayX);
            // Steer off to the side it's already facing rather than turning back into it.
            f.fleeAngle = f.heading + Math.max(-1.3, Math.min(1.3, angleDiff(f.heading, away)));
            f.fear = Math.max(f.fear, threat * 0.7);
            f.goalUntil = Math.min(f.goalUntil, simTime + 0.5); // and settle somewhere new after
          }
        }

        // Fear pulls hard in the escape direction.
        if (f.fear > 0.02) {
          bx += Math.cos(f.fleeAngle) * f.fear * 6;
          by += Math.sin(f.fleeAngle) * f.fear * 6;
        }

        // Turn smoothly: angular speed eases towards what's needed, and is capped by how fast
        // the fish is moving, so it sweeps round in an arc and never spins on the spot.
        const err = angleDiff(f.heading, Math.atan2(by, bx));
        // The turning circle never gets tighter than about 0.6 body lengths (0.4 when dodging), so
        // the body, which follows the head's path, bends into a gentle arc instead of curling up.
        // Going for food it swings round tightly, so it heads straight there instead of
        // sweeping off in a wide arc, and doesn't circle the spot once it arrives.
        const cap = feeding
          ? Math.min(6, Math.max(1.9, f.speed / (f.length * 0.32)))
          : Math.min(6, f.speed / (f.length * (0.6 - 0.2 * urgency)));
        const gain = 1.2 + 2 * urgency + 3.5 * f.fear + (feeding ? 3 : 0);
        const want = Math.max(-cap, Math.min(cap, err * gain));
        f.turn += (want - f.turn) * (1 - Math.exp(-dt * gain * 4.5));
        f.heading = angleDiff(0, f.heading + f.turn * dt); // kept within ±π

        // Cruise with a slow ebb and flow, ease off into turns and near other fish, bolt when scared.
        const ebb = 1 + 0.15 * Math.sin(0.37 * simTime + 23 * f.seed);
        const goalSpeed =
          f.cruise * calm * ebb * (1 - 0.35 * Math.min(Math.abs(err), 1)) * (1 - 0.4 * urgency) +
          f.fear * f.length * 0.75;
        // Food: well over cruising speed on the way, then slow right down to nibble.
        const target = feeding
          ? f.cruise *
            Math.max(0.35, Math.min(2.4, (2.2 * chase) / f.length)) *
            (1 - 0.45 * Math.min(Math.abs(err), 1))
          : goalSpeed;
        f.speed +=
          (target - f.speed) * (1 - Math.exp(-dt * (f.fear > 0.15 ? 2.5 : feeding ? 4 : 1.1)));
        f.fear *= Math.exp(-dt * 1.1);

        // Tail beats faster the faster it swims; the wave is strongest when it's working hard.
        f.swim = 0.3 + 0.7 * Math.min(1, f.speed / (f.cruise * 1.2));
        f.beat += dt * Math.PI * 2 * (0.9 + (1.6 * f.speed) / f.length);

        moveHead(
          f,
          head.x + Math.cos(f.heading) * f.speed * dt,
          head.y + Math.sin(f.heading) * f.speed * dt
        );
        layBody(f);
        shiftInside(f);
      }
      separate();
    };

    // Lotus pads barely drift; ripples rock them gently and they settle back.
    const stepPads = () => {
      for (const p of pads) {
        if (p.fixed) continue;
        const ix = Math.max(1, Math.min(W - 2, Math.round(p.x)));
        const iy = Math.max(1, Math.min(H - 2, Math.round(p.y)));
        const i = iy * W + ix;
        p.vx = p.vx * 0.9 + (cur[i + 1] - cur[i - 1]) * 0.004;
        p.vy = p.vy * 0.9 + (cur[i + W] - cur[i - W]) * 0.004;
        p.x = Math.max(p.r, Math.min(W - p.r, p.x + p.vx));
        p.y = Math.max(p.r, Math.min(H - p.r, p.y + p.vy));
        p.angle += p.spin;
      }
    };

    // Leaves drift slowly and get pushed along by passing ripples.
    const stepLeaves = () => {
      const drift = (reduceMotion ? 0.002 : 0.006) * K;
      for (const l of leaves) {
        const ix = Math.max(1, Math.min(W - 2, Math.round(l.x)));
        const iy = Math.max(1, Math.min(H - 2, Math.round(l.y)));
        const i = iy * W + ix;
        l.vx = l.vx * 0.94 + (cur[i + 1] - cur[i - 1]) * 0.012 + drift;
        l.vy = l.vy * 0.94 + (cur[i + W] - cur[i - W]) * 0.012;
        l.x += l.vx;
        l.y += l.vy;
        l.angle += l.spin + l.vx * 0.02;
        const pad = l.size * 2;
        if (l.x > W + pad) l.x = -pad;
        if (l.x < -pad) l.x = W + pad;
        if (l.y > H + pad) l.y = -pad;
        if (l.y < -pad) l.y = H + pad;
      }
    };

    const render = (time: number) => {
      if (!image) return;
      const t = (time / 1000) * (reduceMotion ? 0.25 : 1);

      // Koi redraw every frame so they glide smoothly; the drifting pads and leaves step.
      fctx.clearRect(0, 0, W, H);
      for (const f of fish) drawFish(fctx, f);
      fishPx = fctx.getImageData(0, 0, W, H).data;
      wctx.clearRect(0, 0, W, H);
      for (const f of fish) drawWake(wctx, f);
      wakePx = wctx.getImageData(0, 0, W, H).data;
      if (time - lastSprite >= SPRITE_STEP) {
        lastSprite = time;
        lctx.clearRect(0, 0, W, H);
        // Flowering pads go on top, so a plain pad never covers a flower where they overlap.
        for (const p of pads) if (!p.flower) drawPad(lctx, p);
        for (const p of pads) if (p.flower) drawPad(lctx, p);
        for (const l of leaves) drawLeaf(lctx, l);
        leafPx = lctx.getImageData(0, 0, W, H).data;
      }

      for (let cy = 0; cy < gh; cy++) {
        for (let cx = 0; cx < gw; cx++) {
          const k = cy * gw + cx;
          cpx[k] =
            (cx -
              1 +
              0.5 +
              0.34 * Math.sin(t * 0.3 + cph[k * 4]) +
              0.07 * Math.sin(t * 0.8 + cph[k * 4 + 1])) *
            cell;
          cpy[k] =
            (cy -
              1 +
              0.5 +
              0.34 * Math.cos(t * 0.26 + cph[k * 4 + 2]) +
              0.07 * Math.cos(t * 0.7 + cph[k * 4 + 3])) *
            cell;
        }
      }

      const out = image.data;
      const last = LEVELS - 1;
      const lineWidth = cell * 0.075;
      const warp = cell * 0.22;
      const warpFreq = (Math.PI * 2) / (cell * 1.6);
      const shadowX = Math.max(2, Math.round(H * POND_SCALE * 0.04));
      const shadowY = Math.max(2, Math.round(H * POND_SCALE * 0.05));
      const glintTick = Math.floor(t * 6); // glints re-roll six times a second

      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          const i = y * W + x;
          const dx = (x < W - 1 ? cur[i + 1] : cur[i]) - (x > 0 ? cur[i - 1] : cur[i]);
          const dy = (y < H - 1 ? cur[i + W] : cur[i]) - (y > 0 ? cur[i - W] : cur[i]);
          const fx = Math.max(0, Math.min(W - 1, x + dx * REFRACTION));
          const fy = Math.max(0, Math.min(H - 1, y + dy * REFRACTION));
          const sx = fx | 0;
          const sy = fy | 0;
          const si = sy * W + sx;

          // Caustics: bright along the walls between drifting cells, bent into curves by a warp.
          const wx = Math.max(0, Math.min(W - 1, fx + Math.sin(fy * warpFreq + t * 0.4) * warp));
          const wy = Math.max(0, Math.min(H - 1, fy + Math.sin(fx * warpFreq - t * 0.35) * warp));
          const gx = Math.floor(wx / cell) + 1;
          const gy = Math.floor(wy / cell) + 1;
          let f1 = 1e9;
          let f2 = 1e9;
          for (let oy = -1; oy <= 1; oy++) {
            const row = (gy + oy) * gw;
            for (let ox = -1; ox <= 1; ox++) {
              const k = row + gx + ox;
              const ddx = cpx[k] - wx;
              const ddy = cpy[k] - wy;
              const d = ddx * ddx + ddy * ddy;
              if (d < f1) {
                f2 = f1;
                f1 = d;
              } else if (d < f2) f2 = d;
            }
          }
          const e = (Math.sqrt(f2) - Math.sqrt(f1)) / lineWidth;
          const caustic = Math.exp(-e * e * 1.4) * 0.85 + Math.exp(-e * 0.7) * 0.15;

          // let L = floor[si] + caustic * 0.11;
          // The light rippling on the floor: brighter on the coloured dark page, like sun on clear water.
          let L =
            floor[si] + caustic * (COLOR && !GREEN_POND && !scheme.light ? CAUSTIC_DARK : 0.11);

          // Shadows on the floor, cast down and to the right. `shade` is how much light gets through.
          let shade = 1;
          const shx = sx - shadowX;
          const shy = sy - shadowY;
          if (shx >= 0 && shy >= 0) {
            const k = (shy * W + shx) * 4;
            // (Dark mode was 0.62 for fish and 0.21 for rocks; darkened.)
            shade *= 1 - (fishPx[k + 3] / 255) * (scheme.light ? 0.78 : DARK_WATER ? 0.8 : 0.62);
            shade *= 1 - (rockPx[k + 3] / 255) * (scheme.light || !DARK_WATER ? 0.21 : 0.4);
          }
          const lsx = x - shadowX;
          const lsy = y - shadowY;
          if (lsx >= 0 && lsy >= 0 && leafPx[(lsy * W + lsx) * 4 + 3] > 128)
            shade *= scheme.light || !DARK_WATER ? 0.55 : 0.32; // (dark mode was 0.55; darkened)
          if (shade < 1) L = scheme.light ? L + (SHADOW_INK - L) * (1 - shade) : L * shade;

          let part = 0; // what the cell shows, for the colour ramps: 0 water, 1 pad, 2 flower, 3 rock
          const ra = rockPx[si * 4 + 3] / 255;
          if (ra > 0.5) part = 3;
          if (ra > 0.3) {
            L += ((rockPx[si * 4] / 255) * (0.8 + caustic * 0.5) - L) * Math.min(1, ra * 1.4);
            if (scheme.light) L = Math.min(1, L + 0.16 * Math.min(1, ra * 1.4)); // more ink on paper, so rocks read
          }

          // Koi swim just under the surface, so ripples bend them far less than the floor;
          // otherwise their own wake shreds their outline.
          const qx = Math.max(0, Math.min(W - 1, Math.round(x + dx * REFRACTION * 0.2)));
          const qy = Math.max(0, Math.min(H - 1, Math.round(y + dy * REFRACTION * 0.2)));
          const qi = (qy * W + qx) * 4;
          let fa = fishPx[qi + 3];
          // The koi's flowing tails (and the ogon's long fins) fade towards their tips. Rather than a see-through wash,
          // that fade becomes fewer and fewer solid pixels, dithered like the rest of the pond.
          let finPixel = false;
          if (fa > 8 && fa < 200) {
            finPixel = Math.pow(fa / 255, 0.8) > BAYER[(y & 3) * 4 + (x & 3)];
            fa = finPixel ? 255 : 0;
          }
          let koiKind = -1;
          let koiT = 0;
          let koiEdge = 0; // light mode: how far this koi pixel gives way to the water's green
          if (fa > 50) {
            const cover = fa > 140 ? 1 : 0.6; // solid body, see-through fins
            // On paper a bright fish means dark ink, so the see-through fringe is kept pale there.
            const edgeInk = scheme.light && fa <= 140 ? 0.5 : 1;
            L += ((fishPx[qi] / 255) * (0.92 + caustic * 0.18) * edgeInk - L) * cover;
            if (fa > 140) {
              const tag = fishPx[qi + 2];
              koiKind = koiKindOf(tag);
              // Shade each koi as a rounded body lit from the top left (the same light as the ripple
              // glints). Sampling the fish canvas a few cells out in eight directions gives both how
              // deep inside the body this pixel is and which way its surface faces: more fish to the
              // lower right means this pixel is on the upper-left flank, turned towards the light.
              let inside = 0,
                samples = 0,
                nx = 0,
                ny = 0;
              for (let r = 1; r <= 3; r++) {
                for (const [ox2, oy2] of KOI_DIRS) {
                  const sx2 = qx + ox2 * r,
                    sy2 = qy + oy2 * r;
                  samples++;
                  const hit =
                    sx2 >= 0 &&
                    sy2 >= 0 &&
                    sx2 < W &&
                    sy2 < H &&
                    fishPx[(sy2 * W + sx2) * 4 + 3] > 140;
                  if (hit) inside++;
                  else {
                    nx += ox2;
                    ny += oy2;
                  }
                }
              }
              const depth = inside / samples; // 1 deep in the body, lower towards the rim
              const nl = Math.hypot(nx, ny) || 1;
              // How much the surface faces the light, -1 (turned away) to 1 (facing it); flat on the spine.
              const facing = ((-nx - ny) / nl) * Math.SQRT1_2 * Math.min(1, (1 - depth) * 2.2);
              // The painted flank shade (red channel below full brightness) darkens one side further.
              const lum = fishPx[qi] / 255;
              const flank = Math.min(1, lum / KOI_LUM[koiKind]);
              // Kept gentle: a soft turn from the lit side to the shaded one, not a hard split.
              let shadeT = 0.7 + facing * 0.17 + (depth - 0.6) * 0.3 - (1 - flank) * 0.45;
              if (depth > 0.8 && facing > -0.1) shadeT += 0.12; // highlight running down the back
              koiT = shadeT + (caustic - 0.4) * 0.12;
              // Towards the rim the koi dissolves into the water's green, like the fins already do.
              koiEdge = finPixel ? 0 : Math.max(0, Math.min(1, (0.55 - depth) / 0.4));
            }
          }

          L += (dx + dy) * SPECULAR; // ripple glints, lit from the top left
          // Sun glints blinking on and off along the bright lines of the honeycomb.
          if (caustic > 0.55 && hash(x + glintTick * 31, y - glintTick * 17) > 0.965) L += 0.2;
          if (wakePx.length) L += (wakePx[i * 4 + 3] / 255) * 0.16; // bow wave, on the surface

          // Leaves float on the surface, so they are not refracted.
          if (leafPx[i * 4 + 3] > 128) {
            const flower = leafPx[i * 4 + 2] - leafPx[i * 4] > 40;
            part = flower ? 2 : 1;
            // (Petals carry their brightness at 200/255, to leave room for the tag.)
            L = (leafPx[i * 4] / (flower ? 200 : 255)) * (0.9 + caustic * 0.1);
            if (scheme.light) L = Math.min(1, L * 1.2 + 0.16); // pads and leaves: more ink on paper, so they read
            koiKind = -1;
          }

          if (STONE_RIM) {
            const rd = rimDist[i];
            if (plantPx[i * 4 + 3] > 128) {
              L = (plantPx[i * 4] / 255) * (0.92 + caustic * 0.08);
              if (scheme.light) L = Math.min(1, L * 1.15 + 0.12);
              part = 1;
              koiKind = -1;
            } else if (rd > -rimT) {
              // On the rim: a stone, with a little grain, or the dark mortar between stones.
              L =
                stonePx[i * 4 + 3] > 128
                  ? (stonePx[i * 4] / 255) * (0.94 + 0.12 * (hash(x * 1.7, y * 2.3) - 0.5))
                  : 0.1;
              // if (scheme.light) L = Math.min(1, L + 0.12); — on paper that inked the lit edges darkest
              // On paper, more brightness means more ink, so the stones are flipped: lit edges stay
              // pale, the shaded edges and the mortar take the ink.
              if (scheme.light) L = 0.12 + (1 - L) * 0.82;
              part = 3;
              koiKind = -1;
            } else {
              // The water just inside the stones lies in their shade, which gives the pond its depth.
              const t = Math.min(1, (-rd - rimT) / (0.07 * H));
              L = scheme.light ? L + (SHADOW_INK - L) * (1 - t) * 0.5 : L * (0.5 + 0.5 * t);
            }
          }
          const on = vignette[i];
          // L *= 0.45 + 0.55 * on;
          // On the coloured dark page the water dims all the way to the page's black at the rim
          // (its deepest shade), so it melts away as seamlessly as the light pond does into paper.
          // L *= COLOR && !scheme.light ? on : 0.45 + 0.55 * on;
          // (Squared, so the last dots before the rim are already near black: a softer fade.)
          L *= COLOR && !GREEN_POND && !scheme.light ? on * on : 0.45 + 0.55 * on;

          const n = BAYER[(y & 3) * 4 + (x & 3)];
          let k = on <= n ? 0 : Math.max(0, Math.min(last, Math.floor(L * last + n)));
          if (k > 0 && koiKind >= 0 && koiEdge * 0.85 > n) {
            k = Math.max(
              1,
              Math.min(last, Math.floor(L * (scheme.light ? 0.45 : 0.75) * last + n))
            );
          } else if (k > 0 && koiKind >= 0) {
            // Gentler dither than the water, so the shading reads as form rather than speckle.
            const step = Math.max(
              0,
              Math.min(KOI_STEPS - 1, Math.floor(koiT * (KOI_STEPS - 1) + 0.5 + (n - 0.5) * 0.5))
            );
            k = LEVELS + koiKind * KOI_STEPS + step;
          } else if (COLOR && k > 0 && part) {
            k += [0, PAD_BASE, FLOWER_BASE, ROCK_BASE][part];
          }
          levels[i] = k;
          const col = scheme.palette[k];
          const o = i * 4;
          out[o] = col[0];
          out[o + 1] = col[1];
          out[o + 2] = col[2];
          // Off cells are left clear in the bloom. Any colour there, even the page's own,
          // blends with the page and shows the glow layer's edge as a faint box.
          out[o + 3] = k === 0 ? 0 : 255;
        }
      }
      bctx.putImageData(image, 0, 0);

      // Stamp a dot sprite for every cell.
      if (screen) {
        const FW = W * S;
        for (let y = 0; y < H; y++) {
          for (let x = 0; x < W; x++) {
            const sp = sprites[levels[y * W + x]];
            let o = y * S * FW + x * S;
            for (let r = 0, q = 0; r < S; r++, o += FW) {
              for (let c = 0; c < S; c++, q++) screen32[o + c] = sp[q];
            }
          }
        }
        ctx.putImageData(screen, 0, 0);
      }
    };

    // --- Pointer ---
    const toSim = (e: PointerEvent): Point => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: ((e.clientX - rect.left) / rect.width) * W,
        y: ((e.clientY - rect.top) / rect.height) * H,
      };
    };
    let lastMove: Point | null = null;
    let drag: { fish: Fish; to: Point; start: Point; moved: boolean; offset: Point } | null = null;

    const fishAt = (p: Point) =>
      fish.find((f) =>
        f.spine.some(
          (s, i) =>
            Math.hypot(s.x - p.x, s.y - p.y) < f.width * bodyWidth(i / (SEGMENTS - 1)) + 4 * K
        )
      );

    const onDown = (e: PointerEvent) => {
      const p = toSim(e);

      // Grab a fish. Whether it gets dragged or just tapped is decided on release.
      const f = fishAt(p);
      if (f) {
        drag = {
          fish: f,
          to: p,
          start: p,
          moved: false,
          offset: { x: f.path[0].x - p.x, y: f.path[0].y - p.y },
        };
        f.target = null;
        f.fear = 0;
        canvas.setPointerCapture(e.pointerId);
        canvas.style.cursor = "grabbing";
        return;
      }

      disturb(p.x, p.y, 3 * K, -5);
      // Drop food here: the fish turn and come straight over to feed.
      // Food lands in the water the fish can reach, never out in the faded rim.
      let fx = Math.max(W * 0.14, Math.min(W * 0.86, p.x));
      let fy = Math.max(H * 0.18, Math.min(H * 0.82, p.y));
      if (POND_ROUND) {
        // Slide it in towards the middle until it's comfortably inside the water.
        let k = 1;
        while (
          k > 0 &&
          pondEdge(W / 2 + (p.x - W / 2) * k, H / 2 + (p.y - H / 2) * k, W, H).d > -0.28 * H
        )
          k -= 0.05;
        k = Math.max(0, k);
        fx = W / 2 + (p.x - W / 2) * k;
        fy = H / 2 + (p.y - H / 2) * k;
      }
      feed = {
        x: fx,
        y: fy,
        until: simTime + 10,
        nibbleAt: 0,
      };
      for (const o of fish) {
        o.fear = 0;
        o.speed = Math.max(o.speed, o.cruise * 1.5);
      }
    };

    const onUp = (e: PointerEvent) => {
      if (!drag) return;
      const f = drag.fish;
      if (!drag.moved) {
        // A tap: the fish darts away.
        const head = f.spine[0];
        // Dart away from the tap, but lean towards open water rather than into the edge.
        const away =
          Math.atan2(head.y - drag.start.y, head.x - drag.start.x) + (rand() - 0.5) * 0.8;
        const toCentre = Math.atan2(H / 2 - head.y, W / 2 - head.x);
        const edgeness = Math.max(Math.abs(head.x / W - 0.5) * 2, Math.abs(head.y / H - 0.5) * 2);
        const flee = away + angleDiff(away, toCentre) * Math.min(0.8, edgeness * edgeness);
        // It veers off, never flips round: a tap on the nose sends it off at an angle, not into a U-turn.
        f.fleeAngle = f.heading + Math.max(-0.9, Math.min(0.9, angleDiff(f.heading, flee)));
        f.fear = 1;
        f.speed = Math.max(f.speed, f.length * 0.45);
        disturb(head.x, head.y, 2.5 * K, -2);
      } else {
        f.fear = 0; // let go: it eases back to cruising from wherever it was dropped
      }
      drag = null;
      if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
      canvas.style.cursor = fishAt(toSim(e)) ? "grab" : "";
    };

    const onMove = (e: PointerEvent) => {
      const p = toSim(e);
      if (drag) {
        drag.to = p;
        if (Math.hypot(p.x - drag.start.x, p.y - drag.start.y) > 2 * K) drag.moved = true;
        return;
      }
      canvas.style.cursor = fishAt(p) ? "grab" : "";
      if (!lastMove) {
        lastMove = p;
      } else if (Math.hypot(p.x - lastMove.x, p.y - lastMove.y) > 3 * K) {
        disturb(p.x, p.y, 2 * K, e.buttons ? -1.5 : -0.5);
        lastMove = p;
      }
    };

    const onLeave = () => {
      lastMove = null;
    };

    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointercancel", onUp);
    canvas.addEventListener("pointerleave", onLeave);

    // --- Loop, paused when off screen or in a background tab ---
    let raf = 0;
    let running = false;
    let visible = true;
    let lastTime = 0;
    let acc = 0;
    let nextDrop = 0;

    const frame = (time: number) => {
      if (!running) return;
      acc += Math.min(100, time - (lastTime || time));
      lastTime = time;
      while (acc >= STEP) {
        stepWater();
        stepFish();
        stepLeaves();
        stepPads();
        if (feed && feed.until <= simTime) feed = null; // eaten up
        acc -= STEP;
      }
      if (!reduceMotion && time > nextDrop) {
        disturb(W * (0.2 + rand() * 0.6), H * (0.2 + rand() * 0.6), 2.5 * K, -3);
        nextDrop = time + 1400 + rand() * 2400;
      }
      render(time);
      raf = requestAnimationFrame(frame);
    };

    const start = () => {
      if (running || !visible || document.hidden) return;
      running = true;
      lastTime = 0;
      raf = requestAnimationFrame(frame);
    };
    const stop = () => {
      running = false;
      cancelAnimationFrame(raf);
    };

    resize();
    render(0);

    const ro = new ResizeObserver(() => {
      resize();
      render(performance.now());
    });
    ro.observe(wrap);
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) start();
      else stop();
    });
    io.observe(wrap);
    // Repaint in the other palette when the site theme is switched.
    const themeWatch = new MutationObserver(() => {
      scheme = makeScheme(pageTheme());
      sprites = buildSprites(S, scheme);
      render(performance.now());
    });
    themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    const onVisibility = () => (document.hidden ? stop() : start());
    document.addEventListener("visibilitychange", onVisibility);
    start();

    return () => {
      stop();
      ro.disconnect();
      io.disconnect();
      themeWatch.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  const layer = "absolute left-0 top-0";

  return (
    <div
      ref={wrapRef}
      className={`pond relative overflow-hidden${POND_ROUND ? " pond-round" : ""}`}
      style={POND_ROUND ? { aspectRatio: POND_ASPECT } : undefined}
    >
      <canvas
        ref={canvasRef}
        role="img"
        aria-label="Koi swimming in a glowing green pond with floating lotus pads. Tap the water to make ripples, tap a fish to scare it, or drag a fish to move it."
        className={`touch-none ${layer}`}
      />
      {/* Phosphor bloom: a blurred copy of the frame, screened over the top. */}
      <canvas ref={bloomRef} aria-hidden className={`pond-bloom pointer-events-none ${layer}`} />
    </div>
  );
}
