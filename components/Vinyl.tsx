"use client";

import { useEffect, useRef, useState } from "react";
import { BAYER, buildSprites, LEVELS, makeScheme, pageTheme, ramp, type RGB } from "./Pond";

/**
 * A record cabinet seen from above, drawn in the pond's halftone: the same dots, dither and glow.
 * A wooden top as wide as the page's content, with a turntable (no lid) and a stack of
 * magazines on it, after the inspo photo. Clicking it plays the 30-second preview of the last
 * played track (from the iTunes Search API, which needs no key and allows browser requests);
 * the tonearm swings in and the record spins.
 */

// const CELL = 4;
const CELL = 3; // CSS pixels per dot, as in the pond
const DEPTH = 0.38; // the top's depth, as a share of its width (was 0.4, then 0.3: the deck looked too small)
// The magazines and the sunflower: switched off, the table felt too full with them.
const EXTRAS = false;
// The wooden table and the record sleeves: switched off, the turntable stands on its own now.
const TABLE = false;
const DECK = Math.round(176 / CELL); // the turntable's depth in dots: 176px whatever the dot size (was 44 dots), less on narrow screens
// The whole table, dimmed to sit at the pond's brightness (it read brighter than the pond at 1).
const BRIGHT = 0.84; // (was 0.72: a touch too dark)
// The ends dissolve dot by dot, as the pond's rim does but over a much narrower band.
const FADE = { x: 0.07, y: 0.12 }; // band widths, as shares of the width and depth
const LAMP_OFF = true; // the stylus lamp (it lit while playing; read as a stray spot)
const SPIN = (2 * Math.PI * 33.3) / 60; // 33⅓ rpm, in radians per second
// const STEPS = 6; // shades per material (for the colour ladders)

// Each material is a ladder of shades, darkest to lightest, like the koi's colours.
// Dimmed a little for the dark page, as the koi are, so they glow rather than glare.
/* The colour ladders, from before the table went monochrome:
const dim = (rows: RGB[], f = 0.9) => rows.map((c) => c.map((v) => Math.round(v * f)) as RGB);
const MATERIALS = {
  wood: dim([[34, 13, 5], [62, 25, 10], [94, 41, 17], [126, 60, 27], [158, 82, 40], [190, 110, 60]]), // walnut, warm rust
  plinth: dim([[58, 52, 42], [92, 84, 70], [128, 118, 100], [164, 152, 132], [196, 186, 166], [224, 216, 198]]), // pale oak
  record: [[5, 5, 7], [12, 12, 16], [21, 21, 27], [34, 34, 42], [54, 54, 64], [84, 84, 96]] as RGB[], // the koi's sumi
  label: dim([[140, 0, 16], [190, 0, 20], [232, 6, 26], [255, 24, 30], [255, 52, 38], [255, 88, 62]]), // the koi's red
  metal: dim([[84, 88, 94], [122, 126, 132], [160, 164, 170], [196, 200, 204], [224, 226, 230], [246, 247, 250]]),
  cream: dim([[90, 82, 64], [124, 114, 90], [160, 148, 120], [196, 184, 154], [222, 212, 186], [242, 236, 218]]),
  teal: dim([[8, 36, 40], [16, 56, 62], [26, 80, 86], [42, 108, 112], [66, 138, 140], [100, 170, 168]]),
  mustard: dim([[84, 56, 6], [124, 88, 12], [164, 120, 22], [200, 154, 38], [228, 186, 66], [248, 214, 106]]),
};
*/
type Mat = "wood" | "plinth" | "record" | "label" | "metal" | "cream" | "teal" | "mustard";
// const MAT_LIST = Object.keys(MATERIALS) as Mat[];
// const BASE = Object.fromEntries(MAT_LIST.map((m, i) => [m, 1 + i * STEPS])) as Record<Mat, number>;
// Monochrome now, in the pond's greens: a material only sets how bright it reads.
// (The colour ladders above are kept for reference, unused.)
const TONE: Record<Mat, number> = {
  wood: 0.8,
  plinth: 1.05,
  record: 0.42,
  label: 1.35,
  metal: 1.15,
  cream: 1.2,
  teal: 0.75,
  mustard: 0.95,
};

// In colour (the pond's COLOR switch): a ramp per group of parts, appended after the pond's palette.
// Each runs dark to light on the dark page, pale to deep ink on paper, like the pond's.
const even = (...cols: RGB[]): [number, RGB][] => cols.map((c, i) => [i / (cols.length - 1), c]);
const VINYL_STOPS = {
  dark: [
    even([8, 8, 9], [30, 30, 32], [66, 66, 70], [124, 124, 128], [206, 206, 210]), // plinth: brushed aluminium
    even([3, 3, 5], [10, 10, 14], [22, 22, 30], [48, 48, 60], [120, 120, 138]), // record: black vinyl
    // even([18, 2, 4], [80, 8, 14], [170, 22, 30], [232, 64, 56], [255, 176, 150]), // label: red
    even([8, 8, 8], [44, 44, 44], [120, 120, 120], [206, 206, 206], [255, 255, 255]), // label: black and white
    even([10, 10, 12], [44, 46, 50], [100, 104, 110], [170, 174, 180], [246, 247, 250]), // metal: silver
  ],
  light: [
    even([240, 239, 235], [214, 212, 206], [160, 158, 152], [100, 98, 94], [48, 48, 46]),
    even([232, 232, 236], [170, 170, 178], [90, 90, 100], [34, 34, 40], [8, 8, 12]),
    // even([250, 230, 226], [242, 172, 164], [222, 82, 74], [170, 22, 30], [92, 8, 14]), // red label
    even([250, 250, 248], [212, 212, 210], [140, 140, 138], [70, 70, 70], [16, 16, 16]),
    even([244, 244, 246], [206, 208, 212], [150, 154, 160], [92, 96, 102], [40, 42, 46]),
  ],
};
// The player's own colour switch: in colour while the pond stays in its greens.
const VINYL_COLOR = true;
// const VINYL_BASE = ROCK_BASE + LEVELS; — assumed the pond's colour ramps were there
const VINYL_BASE = makeScheme("dark").palette.length; // where the player's ramps start: after the pond's palette
const GROUP: Record<Mat, number> = {
  wood: 0,
  plinth: 0,
  cream: 0,
  teal: 0,
  mustard: 0,
  record: 1,
  label: 2,
  metal: 3,
};
/** The pond's scheme, plus the player's own ramps when in colour. */
function vinylScheme() {
  const theme = pageTheme();
  const scheme = makeScheme(theme);
  if (VINYL_COLOR)
    scheme.palette = [...scheme.palette, ...VINYL_STOPS[theme].flatMap((st) => ramp(st))];
  return scheme;
}

// function palette(background: RGB): RGB[] {
//   return [background, ...MAT_LIST.flatMap((m) => MATERIALS[m])];
// }

/** Cheap hash noise in 0..1, for grain. */
function hash(a: number, b: number) {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
}
/** Smooth value noise, for the wood's figure. */
function noise(x: number, y: number) {
  const xi = Math.floor(x),
    yi = Math.floor(y);
  const xf = x - xi,
    yf = y - yi;
  const u = xf * xf * (3 - 2 * xf),
    v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi),
    b = hash(xi + 1, yi),
    c = hash(xi, yi + 1),
    d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
/** Signed distance to a rounded rectangle centred at (cx, cy), turned by `rot`. Negative inside. */
function boxDist(
  x: number,
  y: number,
  cx: number,
  cy: number,
  hw: number,
  hh: number,
  rot: number,
  round: number
) {
  const c = Math.cos(rot),
    s = Math.sin(rot);
  const dx = (x - cx) * c + (y - cy) * s;
  const dy = -(x - cx) * s + (y - cy) * c;
  const qx = Math.abs(dx) - hw + round,
    qy = Math.abs(dy) - hh + round;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - round;
}
function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax,
    dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - ax - dx * t, py - ay - dy * t);
}

type Layout = ReturnType<typeof layout>;
/** Where everything sits on a top N cells wide and M deep. */
function layout(N: number, M: number) {
  // A Technics-style deck: a wide plinth, the platter left of centre with its strobe dots,
  // the tonearm base top right, the pitch slider down the right, start/stop bottom left.
  // (With the table: ph = M * 0.68, was 0.84; pw = Math.min(ph * 1.27, N * 0.52).)
  // On its own, the deck fills the canvas but for a dot of room round it.
  const ph = TABLE ? M * 0.68 : M - 2; // the turntable's depth
  const pw = TABLE ? Math.min(ph * 1.27, N * 0.52) : ph * 1.27;
  // (Was N * 0.06 + pw / 2, at the left end.) Now the deck and the sleeves sit as a pair in the
  // middle of the top, with a generous gap between them.
  const sw = M * 0.54; // the sleeves' size (was 0.66)
  const gap = M * 0.55;
  const group = pw + gap + sw;
  const px = TABLE ? (N - group) / 2 + pw / 2 : N / 2, // (alone it was 1 + pw / 2: a dot from the left, more from the right)
    py = M * 0.5; // its centre
  const R = ph * 0.4; // platter radius
  const cx = px - pw / 2 + pw * 0.4,
    cy = py + ph * 0.01; // platter centre
  const pivot = { x: px + pw * 0.33, y: py - ph * 0.24 };
  // The S-shaped arm, at rest: points below the pivot, ending in the headshell.
  const armPts = [
    { x: 0, y: 0 },
    { x: ph * 0.025, y: ph * 0.3 },
    { x: -ph * 0.01, y: ph * 0.52 },
    { x: -ph * 0.07, y: ph * 0.63 },
  ];
  // The play angle: the arm turns in until the stylus is about four fifths of the way out.
  let play = 0;
  for (let a = 0; a < 1; a += 0.005) {
    const h = armPts[armPts.length - 1];
    const hx = pivot.x + h.x * Math.cos(a) - h.y * Math.sin(a);
    const hy = pivot.y + h.x * Math.sin(a) + h.y * Math.cos(a);
    if (Math.hypot(hx - cx, hy - cy) < R * 0.82) break;
    play = a;
  }
  const rest = 0;
  // The magazines, stacked a little askew, to the right.
  const bw = M * 0.62,
    bh = M * 0.46;
  // (Was at N * 0.76; moved right to make room for the record sleeves.)
  const bx = N * 0.74,
    by = M * 0.55;
  const books = [
    { mat: "teal" as Mat, x: bx + 1.4, y: by + 1.2, rot: 0.09 },
    { mat: "cream" as Mat, x: bx - 0.8, y: by + 0.4, rot: -0.05 },
    { mat: "mustard" as Mat, x: bx, y: by - 0.6, rot: -0.14 },
  ];
  // A stack of record sleeves in the middle, the top one with its record sliding out.
  // const sw = M * 0.66; (now set above)
  // const sx0 = (px + pw / 2 + bx - bw / 2) / 2 - M * 0.04;
  const sx0 = px + pw / 2 + gap + sw / 2;
  const sleeves = [
    { mat: "teal" as Mat, x: sx0 + 1.2, y: M * 0.52, rot: 0.07 },
    { mat: "cream" as Mat, x: sx0 - 0.6, y: M * 0.48, rot: -0.04 },
  ];
  const sleeveTop = { x: sx0, y: M * 0.46, rot: -0.1 };
  // A potted sunflower at the far end, after the photo.
  const plant = { x: N - M * 0.36, y: M * 0.42, pot: M * 0.17, reach: M * 0.36 };
  return {
    N,
    M,
    ph,
    pw,
    px,
    py,
    R,
    cx,
    cy,
    pivot,
    armPts,
    play,
    rest,
    bw,
    bh,
    books,
    sw,
    sleeves,
    sleeveTop,
    plant,
  };
}

/** The level of each cell for a record turned to `rot`, an arm at `arm`, lifted by `lift` on hover. */
function drawLevels(
  levels: Uint8Array,
  L0: Layout,
  rot: number,
  arm: number,
  lift: number,
  light: boolean,
  on = false, // playing: lights the LED
  prog = -1, // how far through the snippet (0..1), shown round the strobe ring; -1 when idle
  raise = 0 // how far the arm is lifted (0..1): it brightens and its shadow falls further away
) {
  const {
    N,
    M,
    ph,
    pw,
    px,
    py,
    R,
    cx,
    cy,
    pivot,
    armPts,
    bw,
    bh,
    books,
    sw,
    sleeves,
    sleeveTop,
    plant,
  } = L0;
  const tb = books[books.length - 1];
  const tc = Math.cos(tb.rot),
    ts = Math.sin(tb.rot);
  // The arm, placed once per frame. Light falls from the top left, so everything raised casts a
  // shadow a little down and to the right (SHADOW), which is what gives the deck its depth.
  const c = Math.cos(arm),
    sn = Math.sin(arm);
  const P = armPts.map((p) => ({
    x: pivot.x + p.x * c - p.y * sn,
    y: pivot.y + p.x * sn + p.y * c,
  }));
  const armW = Math.max(0.7, ph * 0.016); // (was ph * 0.02: read as a thick blob)
  const armDist = (X: number, Y: number) => {
    let d = Infinity;
    for (let k = 0; k < P.length - 2; k++)
      d = Math.min(d, segDist(X, Y, P[k].x, P[k].y, P[k + 1].x, P[k + 1].y));
    return d;
  };
  const SHADOW = { x: 0.9, y: 1.3 };
  const armShift = 1 + raise * 0.9; // a lifted arm throws its shadow further
  // How much a point on a round part faces the light: 1 towards the top left, -1 away.
  const facing = (ax: number, ay: number, X: number, Y: number) =>
    Math.cos(Math.atan2(Y - ay, X - ax) + (3 * Math.PI) / 4);
  for (let y = 0; y < M; y++) {
    for (let x = 0; x < N; x++) {
      const n = BAYER[(y & 3) * 4 + (x & 3)];
      const X = x + 0.5,
        Y = y + 0.5;
      // Fine grain on everything, as the pond's water has, so flat shades don't dither into a checkerboard.
      const grain = (hash(x * 1.31, y * 0.77) - 0.5) * 0.12;
      let mat: Mat | null = null;
      let L = 0;
      let armShadow = false; // under the tonearm's shadow

      // The wooden top: long grain along its width, lit from the top left, a pale front lip.
      const top = boxDist(X, Y, N / 2, M / 2, N / 2, M / 2, 0, Math.max(5, M * 0.3)); // rounded corners (was 1.6, then M * 0.12)
      if (TABLE && top < 0) {
        mat = "wood";
        // (Was flat noise: const figure = noise(x * 0.04, y * 0.55 + noise(x * 0.015, y * 0.1) * 3);
        // L = 0.36 + 0.22 * figure + 0.04 * Math.sin(y * 1.9 + figure * 6) - 0.12 * (x / N) + 0.06 * (1 - y / M);)
        // Three planks running the length of the top, each with its own grain: wavy lines that
        // drift and bunch, a knot, a dark seam between planks, and a soft pool of light on it.
        const plankH = M / 3;
        const pi = Math.min(2, Math.floor(Y / plankH));
        const yy = Y - pi * plankH;
        const off = pi * 37.1;
        const warp = noise(x * 0.018 + off, yy * 0.15) * 2.2 + noise(x * 0.006 + off, 3.3) * 3;
        // A knot somewhere along each plank; the grain swirls round it.
        const kx = N * (0.25 + 0.55 * hash(pi, 9.1));
        const ky = pi * plankH + plankH * (0.35 + 0.3 * hash(pi, 4.7));
        const dk = Math.hypot((X - kx) / 2.4, Y - ky);
        const swirl = Math.max(0, 1 - dk / 6) * 2.5;
        const ring = yy * 0.5 + warp * 2.4 + swirl;
        const line = Math.pow(Math.abs(Math.sin(ring * Math.PI)), 5); // thin pale grain lines
        L = 0.3 + 0.12 * noise(x * 0.06 + off, yy * 0.5) + 0.2 * line;
        if (dk < 1.6) L = 0.12 + 0.1 * dk; // the knot's dark heart
        if (yy < 0.8 && pi > 0) L *= 0.35; // the seam
        const lx = (X - N * 0.32) / (N * 0.55);
        const ly = (Y - M * 0.25) / M;
        L *= 0.78 + 0.4 * Math.exp(-(lx * lx + ly * ly) * 2.2); // light from the top left
        if (top > -1.1) L += 0.1; // the rounded edge catches the light
        if (Y > M - 2.2) L += 0.16; // the front edge catches the light
        if (Y < 1.6) L -= 0.12; // the back edge, against the wall
        // Shadows of what stands on it, thrown down and to the right.
        let sh = boxDist(X - 1.2, Y - 1.6, px, py, pw / 2, ph / 2, 0, 1.2);
        if (EXTRAS)
          for (const b of books)
            sh = Math.min(sh, boxDist(X - 0.8, Y - 1.0, b.x, b.y, bw / 2, bh / 2, b.rot, 0.4));
        for (const b of [...sleeves, sleeveTop])
          sh = Math.min(sh, boxDist(X - 0.8, Y - 1.0, b.x, b.y, sw / 2, sw / 2, b.rot, 0.4));
        if (EXTRAS)
          sh = Math.min(sh, Math.hypot(X - 1.5 - plant.x, Y - 2 - plant.y) - plant.reach * 0.75);
        if (sh < 1.5) L *= 0.45 + 0.55 * Math.max(0, Math.min(1, sh / 1.5));
      }

      // The turntable's plinth: brushed, a bevelled edge catching the light.
      const pl = boxDist(X, Y, px, py, pw / 2, ph / 2, 0, Math.max(2.5, ph * 0.075)); // (radius was 1.6)
      if (pl < 0) {
        mat = "plinth";
        // (Was 0.56 + 0.1 … - 0.08 … + 0.05 noise: as bright and busy as the record, so nothing led.)
        // Darker and calmer now: a soft fall-off from the top left and a faint brushed line.
        L =
          0.44 +
          0.07 * (1 - (Y - (py - ph / 2)) / ph) -
          0.05 * ((X - (px - pw / 2)) / pw) +
          0.02 * (noise(x * 0.3, y * 4) - 0.5) +
          lift;
        // if (pl > -0.9) L += 0.16;
        // The bevel: lit along the top and left edges, in shade along the bottom and right.
        if (pl > -1.4) {
          const t = -(X - px) / pw - (Y - py) / ph; // > 0 towards the top left
          L += 0.24 * Math.max(-1, Math.min(1, t * 3));
        }
        const r = Math.hypot(X - cx, Y - cy);
        const th = Math.atan2(Y - cy, X - cx);
        // Shadows on the plinth: the raised platter's, and the arm's.
        if (r >= R * 1.1 && Math.hypot(X - SHADOW.x - cx, Y - SHADOW.y - cy) < R * 1.1) L *= 0.55;
        // Small parts round the platter.
        const dot = (ax: number, ay: number, rad: number) =>
          Math.hypot(X - (px + ax * pw), Y - (py + ay * ph)) < Math.max(0.9, rad * ph);
        if (dot(-0.4, -0.36, 0.07)) {
          mat = "record"; // the 45 adapter, a dark disc
          L = Math.hypot(X - (px - 0.4 * pw), Y - (py - 0.36 * ph)) < 0.7 ? 0.9 : 0.35;
        }
        if (dot(-0.42, 0.24, 0.05)) {
          mat = "metal";
          L = 0.4;
          // The stylus light: its lamp glows while a snippet plays.
          // (Switched off: read as a stray light spot.)
          if (
            !LAMP_OFF &&
            on &&
            Math.hypot(X - (px - 0.42 * pw), Y - (py + 0.24 * ph)) < Math.max(0.9, ph * 0.03)
          ) {
            mat = "label";
            L = 1;
          }
        } // the stylus light's knob
        if (dot(0.08, 0.44, 0.025)) {
          mat = "metal";
          L = 0.7;
        } // the speed selector
        // Start/stop: a dark key with a pale line of text.
        const ss = boxDist(X, Y, px - pw * 0.39, py + ph * 0.38, ph * 0.08, ph * 0.055, 0, 0.4);
        if (ss < 0) {
          mat = "record";
          L =
            Math.abs(Y - (py + ph * 0.38)) < 0.5 && Math.abs(X - (px - pw * 0.39)) < ph * 0.05
              ? 0.85
              : ss > -0.7 && Y < py + ph * 0.38
                ? 0.6 // the key's top edge catches the light
                : 0.3;
        }
        // (A power LED here sat under the platter's rim, so it never showed.)
        // // The power LED beside it: lit while playing.
        // if (Math.hypot(X - (px - pw * 0.39 + ph * 0.13), Y - (py + ph * 0.38)) < 0.9) {
        // mat = "label";
        // L = on ? 1 : 0.22;
        // }
        // The 33 / 45 buttons beside it.
        if (Math.abs(Y - (py + ph * 0.44)) < 0.6 && X > px - pw * 0.28 && X < px - pw * 0.16) {
          mat = "metal";
          L = 0.5 + 0.3 * (x & 1);
        }
        // The pitch slider down the right: a dark slot, a bright fader, tick marks.
        const sx = px + pw * 0.44,
          sTop = py - ph * 0.02,
          sBot = py + ph * 0.38;
        if (Y > sTop && Y < sBot) {
          if (Math.abs(X - sx) < Math.max(0.8, ph * 0.025)) {
            mat = "record";
            L = 0.2;
          }
          if (Math.abs(X - sx + ph * 0.06) < 0.5 && Math.floor(Y) % 3 === 0) {
            mat = "metal";
            L = 0.6;
          }
        }
        if (
          Math.abs(X - sx) < ph * 0.03 && // (was ph * 0.045: the fader touched the deck's edge)
          Math.abs(Y - (sTop + sBot) / 2) < Math.max(0.9, ph * 0.03)
        ) {
          mat = "metal";
          L = Math.abs(Y - (sTop + sBot) / 2) < 0.5 ? 0.45 : 0.95; // with a dark grip line across it
        }
        // The arm rest: a small post the arm lies on when it's off the record.
        {
          const restX = pivot.x - ph * 0.01,
            restY = pivot.y + ph * 0.46;
          const rd = boxDist(X, Y, restX, restY, ph * 0.035, ph * 0.02, 0, 0.3);
          if (rd < 0) {
            mat = "record";
            L = Y < restY ? 0.55 : 0.25;
          }
        }
        // The tonearm's base: a dark round seat with a pale ring.
        const pr = Math.hypot(X - pivot.x, Y - pivot.y);
        if (pr < ph * 0.17) {
          mat = "record";
          L =
            pr > ph * 0.15
              ? 0.55 + 0.25 * facing(pivot.x, pivot.y, X, Y)
              : Math.abs(pr - ph * 0.085) < 0.55
                ? 0.5 + 0.2 * facing(pivot.x, pivot.y, X, Y) // the bearing collar
                : 0.18 - 0.06 * facing(pivot.x, pivot.y, X, Y);
          // (Was 0.2 + 0.08 * cos(6θ) ribs: at this size they read as noise.)
        }
        // The platter: a pale rim, then the strobe dots, then the record.
        if (r < R * 1.1) {
          mat = "metal";
          L = 0.62;
          if (r > R * 1.035)
            L = 0.6 + 0.3 * facing(cx, cy, X, Y); // the rim, lit at the top left
          else if (r > R * 0.99) {
            // The strobe dots. While a snippet plays they double as its timer: lit from the top,
            // clockwise, as far as it has got; the rest dim.
            const f = (((th + Math.PI / 2) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
            const lit = prog < 0 || f / (2 * Math.PI) <= prog;
            L = Math.sin(th * 46) > 0.2 ? (lit ? 0.92 : 0.42) : 0.2;
          }
        }
        if (r < R * 0.99) {
          if (r < 0.8) {
            mat = "metal";
            L = 0.95; // the spindle
          } else if (r < R * 0.36) {
            // The label, the brightest thing on the deck, with a line of text that turns with it.
            const lx = (X - cx) * Math.cos(-rot) - (Y - cy) * Math.sin(-rot);
            // const ly = (X - cx) * Math.sin(-rot) + (Y - cy) * Math.cos(-rot); — only the bar used it
            // const text = Math.abs(ly) < 0.6 && lx < -R * 0.06 && lx > -R * 0.28; — one dot, too thin to see turn
            // A bold printed bar across one side of the label, so the turn is easy to follow.
            // (Was lx from -R * 0.05 to -R * 0.33, with no ring.) Now inside a thin printed ring.
            // const text = Math.abs(ly) < 1.1 && lx < -R * 0.07 && lx > -R * 0.22;
            const text = false; // the printed bar, removed: the two-tone half shows the turn now
            const ring = Math.abs(r - R * 0.27) < 0.5;
            mat = "label";
            // Half the label a darker shade, like a two-tone print, so its turn is easy to follow.
            // Stronger on paper, where the pale label squeezes shades together (-0.24 there barely showed).
            const half = lx > 0 && !ring ? (light ? -0.7 : -0.24) : 0;
            L =
              half +
              (text
                ? 0.35
                : ring
                  ? 0.45
                  : 0.66 +
                    0.1 * (1 - r / (R * 0.36)) +
                    0.1 * facing(cx, cy, X, Y) * (r / (R * 0.36)) +
                    lift);
          } else {
            // Grooves, with the light's sheen across them (it stays put as the record turns) and the
            // gaps between tracks.
            mat = "record";
            const groove = 0.06 * Math.sin(r * 3.1);
            // Faint wear in the vinyl, fixed to the record so it turns with it. The sheen stays put,
            // as a reflection of the room's light would; this grain is what shows the record spinning.
            const tr = th - rot;
            // const wear = 0.09 * (noise(30 + Math.cos(tr) * r * 0.45, 30 + Math.sin(tr) * r * 0.45) - 0.5);
            // (That was under a single shade step, so nothing visibly moved.) Now: broad patches of wear
            // and one pale streak across the record, like a warped bit of vinyl catching the light.
            const wear =
              // (Was 0.3 noise and a 0.7 streak: the record looked blotchy. Softer now; the streak still shows the turn.)
              0.12 * (noise(30 + Math.cos(tr) * r * 0.22, 30 + Math.sin(tr) * r * 0.22) - 0.5) +
              // 0.32 * Math.pow(Math.max(0, Math.cos(tr - 0.4)), 30); — too faint to see turn
              // 0.4 * Math.pow(Math.max(0, Math.cos(tr - 0.4)), 14) * Math.min(1, (r - R * 0.36) / 2); — the
              // streak read as a single dot going round.
              // Half the record a shade lighter, like a two-tone pressing, so the turn reads clearly.
              // (Math.cos(tr - 0.4) > 0 ? 0.36 : 0); — half the record lighter; wanted on the label instead
              // The pale streak is back: it's the shine you see go round while playing.
              0.4 * Math.pow(Math.max(0, Math.cos(tr - 0.4)), 14) * Math.min(1, (r - R * 0.36) / 2);
            const sheen =
              Math.pow(Math.max(0, Math.cos(2 * (th + 0.75))), 10) *
              0.55 *
              Math.min(1, (r - R * 0.36) / 3);
            const gaps = [0.52, 0.66, 0.8].some((g) => Math.abs(r - R * g) < 0.45) ? -0.18 : 0; // (was -0.12)
            L =
              r > R * 0.95
                ? 0.36 + 0.14 * facing(cx, cy, X, Y)
                : 0.3 + groove + wear + sheen + gaps + lift;
          }
        }
      }

      // The arm's shadow, on whatever is under it.
      if (mat && armDist(X - SHADOW.x * armShift, Y - SHADOW.y * armShift) < armW + 0.3) {
        L *= 0.6;
        armShadow = true;
      }

      // The tonearm: the S-shaped arm and its headshell, turned in by `arm`.
      {
        const d = armDist(X, Y);
        /* Before: a fat round headshell, and a counterweight stub that merged into the base.
        // const hs = segDist(
        // X,
        // Y,
        // P[P.length - 2].x,
        // P[P.length - 2].y,
        // P[P.length - 1].x,
        // P[P.length - 1].y
        // );
        // let armL = 0;
        // if (d < armW) armL = 0.88 + lift;
        // if (hs < Math.max(1.1, ph * 0.035)) armL = 0.7 + lift; // the headshell, a little darker
        // // The counterweight behind the pivot.
        // const cwx = pivot.x - ph * 0.06 * sn,
        // cwy = pivot.y - ph * 0.06 * c;
        // if (segDist(X, Y, pivot.x, pivot.y, cwx, cwy) < Math.max(1, ph * 0.045)) armL = 0.8;
        */
        let armL = 0;
        if (d < armW) armL = 0.88 + lift + 0.1 * raise;
        // The headshell: a squared-off block along the arm's last stretch, pale round its edge.
        const a = P[P.length - 2],
          b = P[P.length - 1];
        const hd = boxDist(
          X,
          Y,
          (a.x + b.x) / 2,
          (a.y + b.y) / 2,
          Math.hypot(b.x - a.x, b.y - a.y) / 2,
          Math.max(1.1, ph * 0.03),
          Math.atan2(b.y - a.y, b.x - a.x),
          0.3
        );
        if (hd < 0) armL = (hd > -0.6 ? 0.8 : 0.58) + lift + 0.1 * raise;
        // The counterweight: a pale weight on a thin shaft, straight back from the pivot.
        const bx = sn,
          by = -c;
        const at = (k: number) => [pivot.x + bx * ph * k, pivot.y + by * ph * k] as const;
        if (segDist(X, Y, pivot.x, pivot.y, ...at(0.16)) < 0.55) armL = 0.7;
        const cwR = Math.max(1.2, ph * 0.045);
        const cw = segDist(X, Y, ...at(0.1), ...at(0.16));
        if (cw < cwR) armL = cw > cwR - 0.6 ? 0.95 : 0.72;
        if (Math.hypot(X - pivot.x, Y - pivot.y) < Math.max(0.8, ph * 0.03)) armL = 0.98;
        if (armL) {
          mat = "metal";
          L = armL;
        }
      }

      // The magazines, bottom first; their page edges show as pale stripes.
      if (EXTRAS)
        for (const b of books) {
          const d = boxDist(X, Y, b.x, b.y, bw / 2, bh / 2, b.rot, 0.4);
          if (d < 0) {
            mat = d > -0.8 ? "cream" : b.mat;
            L = d > -0.8 ? 0.5 + 0.2 * ((x + y) & 1) : 0.55 + 0.1 * noise(x * 0.3, y * 0.3);
          }
        }
      // The top magazine's cover: a pale band and a dark block of title.
      const lx = (X - tb.x) * tc + (Y - tb.y) * ts,
        ly = -(X - tb.x) * ts + (Y - tb.y) * tc;
      if (EXTRAS && Math.abs(lx) < bw / 2 - 0.8 && Math.abs(ly) < bh / 2 - 0.8) {
        if (ly > bh * 0.1 && ly < bh * 0.28) {
          mat = "cream";
          L = 0.78;
        }
        if (ly < -bh * 0.2 && ly > -bh * 0.3 && lx > -bw * 0.36 && lx < bw * 0.1) {
          mat = "record";
          L = 0.5; // a thin line of title
        }
      }

      // The record sleeves: the lower ones peek out askew; the top one has a simple square-in-square
      // cover, and its record slides out of the right side.
      if (TABLE)
        for (const b of sleeves) {
          const d = boxDist(X, Y, b.x, b.y, sw / 2, sw / 2, b.rot, 0.3);
          if (d < 0) {
            mat = b.mat;
            L = d > -0.7 ? 0.75 : 0.5 + 0.08 * noise(x * 0.4, y * 0.4);
          }
        }
      if (TABLE) {
        const c = Math.cos(sleeveTop.rot),
          sn = Math.sin(sleeveTop.rot);
        const ox = sleeveTop.x + c * sw * 0.32,
          oy = sleeveTop.y + sn * sw * 0.32; // the record, half out
        const rr = Math.hypot(X - ox, Y - oy);
        if (rr < sw * 0.46) {
          mat = "record";
          L = rr < sw * 0.14 ? 0.85 : 0.3 + 0.06 * Math.sin(rr * 3.1) + (rr > sw * 0.44 ? 0.12 : 0);
          if (rr < 0.6) L = 0.1;
        }
        const d = boxDist(X, Y, sleeveTop.x, sleeveTop.y, sw / 2, sw / 2, sleeveTop.rot, 0.3);
        if (d < 0) {
          const lx = (X - sleeveTop.x) * c + (Y - sleeveTop.y) * sn;
          const ly = -(X - sleeveTop.x) * sn + (Y - sleeveTop.y) * c;
          const sq = Math.max(Math.abs(lx), Math.abs(ly)) / (sw / 2); // 0 at the centre, 1 at the edge
          mat = "mustard";
          L = 0.62 + 0.05 * noise(x * 0.4, y * 0.4);
          if (sq > 0.3 && sq < 0.42) L = 0.32; // a dark square
          if (sq < 0.18) L = 0.9; // a bright square in it
          if (d > -0.7) L = 0.82;
        }
      }

      // The sunflower: a round pot, leaves fanning out, three flower heads.
      if (EXTRAS) {
        const dxp = X - plant.x,
          dyp = Y - plant.y;
        const rp = Math.hypot(dxp, dyp);
        const th = Math.atan2(dyp, dxp);
        // Leaves: seven pointed blades, each with a pale vein.
        const k = Math.round((th / (Math.PI * 2)) * 7);
        const la = (k / 7) * Math.PI * 2 + 0.3 * Math.sin(k * 2.3);
        const len = plant.reach * (0.8 + 0.25 * hash(k, 3.1));
        const along = dxp * Math.cos(la) + dyp * Math.sin(la);
        const across = -dxp * Math.sin(la) + dyp * Math.cos(la);
        const t = along / len;
        if (t > 0.25 && t < 1 && Math.abs(across) < Math.sin(Math.PI * t) * plant.pot * 0.55) {
          mat = "teal";
          L = Math.abs(across) < 0.5 ? 0.75 : 0.45 + 0.15 * t + 0.1 * Math.sign(across);
        }
        if (rp < plant.pot) {
          mat = "plinth";
          L = rp > plant.pot - 0.9 ? 0.7 : 0.18 + 0.05 * hash(x, y); // the rim, then soil
        }
        // Flower heads: a ring of bright petals round a dark seed centre.
        const heads = [
          { x: plant.x - plant.reach * 0.2, y: plant.y - plant.reach * 0.25, r: plant.pot * 0.85 },
          { x: plant.x + plant.reach * 0.32, y: plant.y + plant.reach * 0.05, r: plant.pot * 0.7 },
          { x: plant.x - plant.reach * 0.05, y: plant.y + plant.reach * 0.35, r: plant.pot * 0.75 },
        ];
        for (const h of heads) {
          const rh = Math.hypot(X - h.x, Y - h.y);
          const petal = h.r * (0.8 + 0.2 * Math.cos(Math.atan2(Y - h.y, X - h.x) * 9));
          if (rh < petal) {
            mat = "label";
            L = rh < h.r * 0.42 ? 0.22 + 0.08 * ((x + y) & 1) : 0.62 + 0.12 * (1 - rh / petal);
          }
        }
      }

      // The subtle fade at the edges: a smooth 0..1, compared against the dither like the pond's rim.
      const ex = Math.min(1, Math.min(X, N - X) / (FADE.x * N));
      // const ey = Math.min(1, Math.min(Y, M - Y) / (FADE.y * M));
      // Measured from the rounded outline, so the fade follows the corners' curve.
      const ey = Math.min(1, Math.max(0, -top) / (FADE.y * M));
      const edge = Math.min(ex, ey);
      if (TABLE && edge < 1 && edge * edge * (3 - 2 * edge) <= n) mat = null;

      if (!mat) {
        levels[y * N + x] = 0;
        continue;
      }
      // L = Math.max(0, Math.min(1, L + grain));
      // The plinth is left flat (no grain, no dither below): speckled, it fought the record for attention.
      // const flat = mat === "plinth";
      // Speckled again, like the pond's water: flat, it read as a finer, different kind of pixel.
      const flat = false;
      L = Math.max(0, Math.min(1, L + (flat ? 0 : grain)));
      // const step = Math.max(0, Math.min(STEPS - 1, Math.floor(L * (STEPS - 1) + n)));
      // levels[y * N + x] = BASE[mat] + step;
      // The pond's water ramp, dithered the same way; never fully off, so the table keeps its shape.
      const last = LEVELS - 1;
      // On paper the deck prints the right way round: dark record, pale plinth, pale highlights.
      // (Without this the pond's paper scheme, which inks the brightest parts darkest, showed a negative.)
      // (Tried 1.1× then 1.25× BRIGHT in dark mode; back to the original colours. "Lighter" is the
      // button's 90% opacity instead.)
      let v = Math.min(1, L * TONE[mat] * BRIGHT);
      // if (light) v = 0.1 + (1 - v) * 0.8; — too flat: deck and record too close in tone
      // Pale deck like the pond's water, a near-black record, so the record stands out on paper.
      // Metal (the arm, the platter's rim) in a mid green so it still reads on the pale deck.
      if (light)
        v =
          mat === "record"
            ? Math.min(1, 0.3 + (1 - v) * 0.75)
            : mat === "metal"
              ? Math.min(1, 0.15 + (1 - v) * 1.2)
              : 0.04 + (1 - v) * 0.5;
      // On the pale deck the arm barely shows, so its shadow is inked a step darker there.
      if (light && armShadow && mat !== "metal") v = Math.min(1, v + 0.4); // (was + 0.22: too faint)
      const lvl = Math.max(1, Math.min(last, Math.floor(v * last + (flat ? 0.5 : n))));
      levels[y * N + x] = VINYL_COLOR ? VINYL_BASE + GROUP[mat] * LEVELS + lvl : lvl;
    }
  }
}

type Preview = { url: string } | null | "none";

// The 30-second preview, from where the hook comes in to the end of the clip. Pop is mastered evenly
// loud, so "loudest stretch" picked an arbitrary spot; the hook is better found as the moment the
// music suddenly gets much louder (the drop after a build). With no clear jump, play from the start
// of Apple's clip, which Apple already picks to be recognisable.
const SNIPPET_S = 30; // the whole iTunes preview (was 5, then 10, then 20)
const JUMP_RATIO = 2; // the next 4s at least this much louder than the 4s before counts as the hook
const LEAD_IN_S = 0.25; // start just before the jump so its first beat isn't clipped
const MIN_SNIPPET_S = 10; // a jump later than this close to the end is ignored
const FADE_IN_S = 0.3;
const FADE_OUT_S = 0.6;
const VOLUME = 0.6;

/** Time (s) of the biggest jump in loudness, by energy in quarter-second blocks, or null if none clears JUMP_RATIO. */
function biggestJump(samples: Float32Array, rate: number): number | null {
  const block = Math.floor(rate / 4);
  const energy: number[] = [];
  for (let i = 0; i + block <= samples.length; i += block) {
    let e = 0;
    for (let j = i; j < i + block; j++) e += samples[j] * samples[j];
    energy.push(e);
  }
  const W = 16; // 4 seconds of blocks on each side
  const mean = (from: number, to: number) => {
    let sum = 0;
    for (let i = from; i < to; i++) sum += energy[i];
    return sum / (to - from);
  };
  let best = JUMP_RATIO,
    bestAt: number | null = null;
  for (let k = W; k + W <= energy.length; k++) {
    const ratio = mean(k, k + W) / (mean(k - W, k) + 1e-9);
    if (ratio >= best) {
      best = ratio;
      bestAt = k / 4;
    }
  }
  return bestAt;
}

/** Where the snippet starts in this preview: just before the hook, or 0 with no clear one or if the audio can't be analysed. */
async function snippetStart(url: string): Promise<number> {
  try {
    const bytes = await (await fetch(url)).arrayBuffer();
    const ctx = new OfflineAudioContext(1, 1, 44100);
    const audio = await ctx.decodeAudioData(bytes);
    const jump = biggestJump(audio.getChannelData(0), audio.sampleRate);
    return jump !== null && jump <= audio.duration - MIN_SNIPPET_S ? Math.max(0, jump - LEAD_IN_S) : 0;
  } catch {
    return 0;
  }
}

async function findPreview(title: string, artist: string, signal: AbortSignal): Promise<Preview> {
  const term = encodeURIComponent(`${title} ${artist}`.trim());
  const res = await fetch(`https://itunes.apple.com/search?term=${term}&entity=song&limit=1`, {
    signal,
  });
  if (!res.ok) return "none";
  const data = (await res.json()) as { results?: { previewUrl?: string }[] };
  const url = data.results?.[0]?.previewUrl;
  return url ? { url } : "none";
}

export default function Vinyl({ title, artist }: { title: string; artist: string }) {
  const wrapRef = useRef<HTMLButtonElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const bloomRef = useRef<HTMLCanvasElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const startRef = useRef<Promise<number> | null>(null); // the snippet's start, worked out once per song
  const fadeRef = useRef(0); // the fade/stop timer for the playing snippet
  const stopTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined); // backstop: animation frames slow down in background tabs
  const playIdRef = useRef(0); // bumped on every stop, so a click that's still loading can tell it was cancelled
  const [playing, setPlaying] = useState(false);
  const [preview, setPreview] = useState<Preview>(null);
  const playingRef = useRef(false);
  const progRef = useRef(-1); // how far through the snippet, 0..1, or -1 when not playing
  const canPlayRef = useRef(false); // a preview was found, so hovering can invite a click
  const hoverRef = useRef(false);
  const redrawRef = useRef<() => void>(() => {});

  // Look the preview up when the track changes; stop anything still playing.
  useEffect(() => {
    const controller = new AbortController();
    setPreview(null);
    findPreview(title, artist, controller.signal)
      .then(setPreview)
      .catch(() => !controller.signal.aborted && setPreview("none"));
    return () => {
      controller.abort();
      audioRef.current?.pause();
      audioRef.current = null;
      startRef.current = null;
      progRef.current = -1;
      cancelAnimationFrame(fadeRef.current);
      setPlaying(false);
    };
  }, [title, artist]);

  useEffect(() => {
    canPlayRef.current = !!preview && preview !== "none";
  }, [preview]);

  useEffect(() => {
    playingRef.current = playing;
    redrawRef.current();
  }, [playing]);

  // Drawing: one frame when idle; animated while the record spins or the arm moves.
  useEffect(() => {
    const wrap = wrapRef.current!;
    const canvas = canvasRef.current!;
    const bloom = bloomRef.current!;
    const ctx = canvas.getContext("2d")!;
    const bctx = bloom.getContext("2d")!;

    let N = 0;
    let M = 0;
    let S = 0;
    let L0 = layout(1, 1);
    let screen: ImageData | null = null;
    let screen32 = new Uint32Array(0);
    let small: ImageData | null = null;
    let levels = new Uint8Array(0);
    let scheme = vinylScheme();
    let pal = scheme.palette;
    let sprites: Uint32Array[] = [];
    let rot = 0;
    let arm = 0;
    let armV = 0; // the arm's swing speed
    let spin = 0; // the platter's speed: it spins up and slows down rather than jumping
    let raise = 0;
    let lift = 0;
    let raf = 0;
    let lastT = 0;

    const paint = () => {
      if (!screen || !small) return;
      // (The strobe-ring timer is off: in light mode its dimmed dots made the record look bigger.)
      // drawLevels(levels, L0, rot, arm, lift, scheme.light, playingRef.current, progRef.current);
      drawLevels(levels, L0, rot, arm, lift, scheme.light, playingRef.current, -1, raise);
      const FW = N * S;
      for (let y = 0; y < M; y++) {
        for (let x = 0; x < N; x++) {
          const k = levels[y * N + x];
          const sp = sprites[k];
          let o = y * S * FW + x * S;
          for (let r = 0, q = 0; r < S; r++, o += FW)
            for (let c = 0; c < S; c++, q++) screen32[o + c] = sp[q];
          const col = pal[k];
          const p = (y * N + x) * 4;
          small.data[p] = col[0];
          small.data[p + 1] = col[1];
          small.data[p + 2] = col[2];
          small.data[p + 3] = k === 0 ? 0 : 255;
        }
      }
      ctx.putImageData(screen, 0, 0);
      bctx.putImageData(small, 0, 0);
    };

    const resize = () => {
      // The width there is room for: the column, measured from the parent, since the deck's own
      // box is sized to fit the deck.
      const w = (TABLE ? wrap : wrap.parentElement!).getBoundingClientRect().width;
      if (w < CELL * 8) return; // hidden or mid-navigation (0 wide): nothing to draw yet
      const room = Math.floor(w / CELL);
      const nextN = TABLE
        ? Math.max(40, room)
        : Math.ceil(Math.min(DECK, (room - 3) / 1.27) * 1.27) + 3;
      const nextS = Math.max(2, Math.round(CELL * Math.min(2, window.devicePixelRatio || 1)));
      if (nextN === N && nextS === S) return;
      N = nextN;
      M = TABLE ? Math.round(N * DEPTH) : Math.round((N - 3) / 1.27) + 2;
      S = nextS;
      L0 = layout(N, M);
      if (!arm) arm = L0.rest;
      canvas.width = N * S;
      canvas.height = M * S;
      bloom.width = N;
      bloom.height = M;
      for (const c of [canvas, bloom]) {
        c.style.width = `${N * CELL}px`;
        c.style.height = `${M * CELL}px`;
      }
      wrap.style.height = `${M * CELL}px`;
      if (!TABLE) {
        wrap.style.width = `${N * CELL}px`;
        // The deck sits a dot or two in from the canvas's edge; pull it back so it lines up with the text.
        wrap.style.marginLeft = `${-(L0.px - L0.pw / 2) * CELL}px`;
      }
      screen = ctx.createImageData(N * S, M * S);
      screen32 = new Uint32Array(screen.data.buffer);
      small = bctx.createImageData(N, M);
      levels = new Uint8Array(N * M);
      sprites = buildSprites(S, scheme);
      paint();
    };

    /* Before: the arm eased straight in, and the record spun at full speed at once.
    const frame = (t: number) => {
      const dt = lastT ? Math.min(0.05, (t - lastT) / 1000) : 0;
      lastT = t;
      const on = playingRef.current;
      if (on) rot += SPIN * dt;
      // const armTo = on ? L0.play : L0.rest;
      // On hover the arm lifts a touch towards the record, as an invitation to play.
      const armTo = on
        ? L0.play
        : hoverRef.current && canPlayRef.current
          ? L0.rest + 0.07
          : L0.rest;
      arm += (armTo - arm) * Math.min(1, dt * 5);
      const liftTo = hoverRef.current ? 0.07 : 0;
      lift += (liftTo - lift) * Math.min(1, dt * 10);
      paint();
      const settled = Math.abs(armTo - arm) < 0.002 && Math.abs(liftTo - lift) < 0.002;
      if (on || !settled) {
        raf = requestAnimationFrame(frame);
      } else {
        raf = 0;
        lastT = 0;
      }
    };
*/
    const frame = (t: number) => {
      const dt = lastT ? Math.min(0.05, (t - lastT) / 1000) : 0;
      lastT = t;
      const on = playingRef.current;
      const hover = hoverRef.current && canPlayRef.current;
      // const armTo = on ? L0.play : L0.rest;
      // On hover the arm lifts a little off its rest, towards the record, as an invitation to play.
      const armTo = on ? L0.play : hover ? L0.rest + 0.12 : L0.rest; // (hover was + 0.07)
      // The arm swings on a damped spring: it eases out, then settles without overshooting.
      armV += ((armTo - arm) * 38 - armV * 12.3) * dt;
      arm += armV * dt;
      const landed = on && Math.abs(L0.play - arm) < 0.01 && Math.abs(armV) < 0.05;
      // Lifted while it travels or is cued; set down once it's over the record (or back on its rest).
      const raiseTo = (on && !landed) || (!on && (hover || Math.abs(armV) > 0.02)) ? 1 : 0;
      raise += (raiseTo - raise) * Math.min(1, dt * 6);
      // The platter spins up once the stylus is down, and coasts to a stop after.
      spin += ((landed ? SPIN : 0) - spin) * Math.min(1, dt * (landed ? 2.2 : 1.4));
      rot += spin * dt;
      const liftTo = hoverRef.current ? 0.12 : 0; // (was 0.07)
      lift += (liftTo - lift) * Math.min(1, dt * 10);
      paint();
      const settled =
        Math.abs(armTo - arm) < 0.002 &&
        Math.abs(armV) < 0.002 &&
        Math.abs(liftTo - lift) < 0.002 &&
        Math.abs(raiseTo - raise) < 0.01 &&
        spin < 0.01;
      if (on || !settled) {
        raf = requestAnimationFrame(frame);
      } else {
        spin = 0;
        raf = 0;
        lastT = 0;
      }
    };
    const kick = () => {
      if (!raf) raf = requestAnimationFrame(frame);
    };
    redrawRef.current = kick;

    const onEnter = () => {
      hoverRef.current = true;
      kick();
    };
    const onLeave = () => {
      hoverRef.current = false;
      kick();
    };
    wrap.addEventListener("pointerenter", onEnter);
    wrap.addEventListener("pointerleave", onLeave);

    const ro = new ResizeObserver(resize);
    ro.observe(TABLE ? wrap : wrap.parentElement!);
    // Follow the site theme, as the pond does: only the page colour behind it changes.
    const themeWatch = new MutationObserver(() => {
      scheme = vinylScheme();
      pal = scheme.palette;
      sprites = buildSprites(S, scheme);
      paint();
    });
    themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    resize();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      themeWatch.disconnect();
      wrap.removeEventListener("pointerenter", onEnter);
      wrap.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  // (Before: the whole 30-second preview played from the start.)
  const stop = () => {
    playIdRef.current++;
    cancelAnimationFrame(fadeRef.current);
    clearTimeout(stopTimerRef.current);
    progRef.current = -1;
    audioRef.current?.pause();
    setPlaying(false);
  };

  const toggle = async () => {
    if (!preview || preview === "none") return;
    if (playing) return stop();
    if (!audioRef.current) {
      audioRef.current = new Audio(preview.url);
      audioRef.current.addEventListener("ended", stop);
    }
    const audio = audioRef.current;
    const id = ++playIdRef.current;
    startRef.current ??= snippetStart(preview.url);
    setPlaying(true); // the arm swings over while the snippet is found
    const start = await startRef.current;
    if (audioRef.current !== audio || playIdRef.current !== id) return; // stopped or changed meanwhile
    audio.currentTime = start;
    audio.volume = 0;
    try {
      await audio.play();
    } catch {
      if (playIdRef.current === id) stop();
      return;
    }
    if (playIdRef.current !== id) return audio.pause();
    const length = Math.min(SNIPPET_S, (audio.duration || 30) - start);
    // Fade in, play the snippet, fade out, stop.
    const tick = () => {
      const t = audio.currentTime - start;
      if (audio.paused || t >= length) return stop();
      const fade = Math.min(1, t / FADE_IN_S, (length - t) / FADE_OUT_S);
      audio.volume = VOLUME * Math.max(0, fade);
      progRef.current = t / length;
      fadeRef.current = requestAnimationFrame(tick);
    };
    tick();
    stopTimerRef.current = setTimeout(() => playIdRef.current === id && stop(), length * 1000);
  };

  const name = artist ? `${title} by ${artist}` : title;
  const label =
    preview === "none"
      ? `No preview available for ${name}`
      : playing
        ? `Pause the preview of ${name}`
        : `Play a preview of ${name}`;

  return (
    <button
      ref={wrapRef}
      type="button"
      onClick={toggle}
      aria-label={label}
      aria-pressed={playing}
      title={preview === "none" ? "no preview for this one" : playing ? "pause" : "play a preview"}
      disabled={preview === null}
      // opacity-70 (was 80, and 90 before that): the whole player fainter
      className={`vinyl relative block opacity-70 w-full ${preview === "none" ? "cursor-default" : "cursor-pointer"}`}
    >
      <canvas ref={canvasRef} aria-hidden className="absolute left-0 top-0" />
      {/* The pond's phosphor glow. */}
      <canvas
        ref={bloomRef}
        aria-hidden
        className="pond-bloom pointer-events-none absolute left-0 top-0"
      />
    </button>
  );
}
