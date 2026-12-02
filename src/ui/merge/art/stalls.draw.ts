/**
 * The six stall fronts (spec 4.2, 4.5): awning, posts, a sign with the chain's glyph, the counter and
 * the gear on it, in three awning states (the stall's levels 5, 10 and 20 redraw the awning, 2.2:
 * 0 = plain cloth, 1 = scalloped with a lantern, 2 = double scallops, tassels, brass finials and two
 * lanterns), and the blue silk variant with moon lanterns that the cosmetic purchase switches on
 * (M13). A closed stall (not open yet) is the same front with its shutter down and the awning furled.
 *
 * Design box: 60 x 40 pt, origin at its centre (`STALL_W`, `STALL_H`), drawn 52 to 60 pt wide on
 * the street. The right part of the counter (x 6 to 28) is left free for the minder and the till,
 * which the play canvas draws on top (`STALL_MINDER`, `STALL_TILL`, `STALL_BADGE`, `STALL_PIP`).
 * Silk (M13): a deep night-blue silk with a moon crest and a string of moon lanterns in every awning
 * state; the valance keeps the stall's own colour so the six fronts stay told apart.
 *
 * The TALL front (`tall: true`): the same booth in a 60 x 66 pt box (`STALL_TALL_H`), for phones
 * with room for a taller street: a deep awning, the chain's glyph on a round paper crest hung on the
 * awning's front, the gear large on the counter's left, room on the right for the minder's bust, and
 * a counter 16 pt tall whose front panel is the stall's colour. `STALL_KITS` says where the play
 * canvas draws the rest on each front (minder, counter strip over the minder, till, shelf badge,
 * waiting pip, the "an upgrade is affordable" badge).
 */
import type { SkCanvas } from '@shopify/react-native-skia';
import { GEAR_FIT, GEAR_FOOT, drawFinial, drawGear } from './gear.draw';
import { drawGlyph } from './goods.draw';
import { drawLantern } from './lantern.draw';
import { CHAIN, CHAIN_IDS, NIGHT, alpha, mix, shade, type ChainId } from './palette';
import { INK, builder, circle, clip, fill, glow, line, lit, poly, rrect, scallops, shape, stroke } from './pen';

export const STALL_W = 60;
export const STALL_H = 40;
export type Awning = 0 | 1 | 2;
export const AWNINGS: readonly Awning[] = [0, 1, 2];

/** Anchor points inside the front (origin at its centre): where the play canvas draws the rest. */
/** The minder: the fx atlas's `minder-head-<chain>` (a head only, `size` pt square) centred here. */
export const STALL_MINDER = { x: 13.5, y: 3.6, size: 20 };
export const STALL_TILL = { x: 24.5, y: 11.5 };
export const STALL_BADGE = { x: -21, y: -1 };
export const STALL_PIP = { x: -24.5, y: -9 };

/** The tall front's height (60 wide, like the classic one). */
export const STALL_TALL_H = 66;
/** Where the tall front's counter top is (y from the front's centre): the minder's bust is cut off under it. */
const TALL_COUNTER_Y = 15.6;
/** The tall front's lowest ink (the counter panel's foot). */
const TALL_FOOT_Y = 31.6;

/**
 * What the play canvas draws on a front, as offsets from the front's centre in design points:
 * - `minder`: the minder, in a `size` pt square centred here (classic: the fx sprite
 *   `minder-head-<chain>`, a head; tall: `minder-bust-<chain>`, head and shoulders);
 * - `counter`: the centre of the fx sprite `stall-counter-<chain>`, drawn OVER the minder so the
 *   bust's cut edge never shows (null: none, the classic front);
 * - `till`: the fx sprite `till-<0..4>` at `scale`;
 * - `badge`: the "+n" shelf badge; `pip`: the waiting pip; `up`: the "an upgrade is affordable"
 *   badge (fx sprite `badge-up`) at the front's top right.
 */
export interface StallKit {
  w: number;
  h: number;
  minder: { x: number; y: number; size: number };
  counter: { x: number; y: number } | null;
  till: { x: number; y: number; scale: number };
  badge: { x: number; y: number };
  pip: { x: number; y: number };
  up: { x: number; y: number };
}

export const STALL_KITS: Record<'classic' | 'tall', StallKit> = {
  classic: { w: STALL_W, h: STALL_H, minder: { ...STALL_MINDER }, counter: null, till: { ...STALL_TILL, scale: 0.8 }, badge: { ...STALL_BADGE }, pip: { ...STALL_PIP }, up: { x: 22, y: -12.5 } },
  tall: {
    w: STALL_W,
    h: STALL_TALL_H,
    minder: { x: 13.5, y: 4, size: 30 },
    counter: { x: 0, y: (TALL_COUNTER_Y + TALL_FOOT_Y) / 2 },
    till: { x: 23, y: TALL_COUNTER_Y - 5.9, scale: 1 },
    // The "+n" badge sits on the counter's front panel (goods waiting on the shelf under it), clear of the gear and the lanterns.
    badge: { x: -16.5, y: TALL_COUNTER_Y + 9.4 },
    pip: { x: -24, y: -15 },
    up: { x: 22, y: -25 },
  },
};
/** Half extents of the fx sprite `stall-counter-<chain>` round `STALL_KITS.tall.counter`. */
export const STALL_COUNTER_BOX = { hw: STALL_W / 2, hh: (TALL_FOOT_Y - TALL_COUNTER_Y) / 2 + 1 };

/**
 * Which awning a stall level shows. Spec 2.2 names three redraws (levels 5, 10, 20) but 4.5 bakes
 * three awning states; until the lead settles it: levels 1 to 4 plain, 5 to 9 scalloped, 10 and up
 * double (level 20 draws the same as 10). See the art handover notes.
 */
export function awningFor(stallLevel: number): Awning {
  return stallLevel >= 10 ? 2 : stallLevel >= 5 ? 1 : 0;
}

export interface StallOptions {
  awning?: Awning;
  /** The cosmetic purchase: blue silk awnings and moon lanterns (M13). */
  silk?: boolean;
  /** Not open yet: shutter down, awning furled, no gear. */
  closed?: boolean;
  /** The 60 x 66 pt front (`STALL_TALL_H`) instead of the 60 x 40 one. */
  tall?: boolean;
}

function stripes(c: SkCanvas, x0: number, x1: number, y0: number, y1: number, a: string, b: string, n: number): void {
  const w = (x1 - x0) / n;
  for (let i = 0; i < n; i++) c.drawPath(poly([x0 + i * w, y0, x0 + (i + 1) * w, y0, x0 + (i + 1) * w + 1.2, y1, x0 + i * w + 1.2, y1]), fill(i % 2 ? b : a));
}

const SILK_SHEEN = '#9DB0EA';

export function drawStallFront(c: SkCanvas, chain: ChainId | number, o: StallOptions = {}): void {
  const id = typeof chain === 'number' ? CHAIN_IDS[chain] : chain;
  if (o.tall) {
    drawTallFront(c, id, o);
    return;
  }
  const col = CHAIN[id];
  const awn = o.awning ?? 0;
  const silk = !!o.silk && !o.closed;
  const cloth = silk ? NIGHT.silk : col.awning;
  const clothShade = silk ? NIGHT.silkDeep : col.awningShade;
  const clothLight = silk ? NIGHT.silkLight : NIGHT.paperLight;
  // The valance (the awning's lower edge) keeps the chain's colour, silk or not.
  const valance = col.awning;
  const valanceShade = col.awningShade;

  // Back wall: a dark indigo booth lit warm from the counter.
  const wall = rrect(-27, -12, 54, 31, 2);
  c.drawPath(wall, fill(mix(NIGHT.indigoLift, NIGHT.wood, 0.25)));
  c.save();
  clip(c, wall);
  c.drawPath(rrect(-27, 2, 54, 20, 0), fill(alpha(NIGHT.amber, 0.14)));
  for (let x = -20; x < 27; x += 9) c.drawPath(line(x, -12, x, 20), stroke(alpha(INK, 0.35), 0.7));
  c.restore();
  // Posts.
  for (const x of [-27, 27]) {
    const post = rrect(x - 2, -14, 4, 33, 1.2);
    lit(c, post, NIGHT.woodDeep, NIGHT.wood, -0.6, 0, 0.9);
  }

  // Sign: a paper plaque with the chain's glyph.
  if (!o.closed) {
    c.drawPath(line(-6, -10, -6, -7.5), stroke(INK, 0.7));
    c.drawPath(line(6, -10, 6, -7.5), stroke(INK, 0.7));
    shape(c, rrect(-9, -7.6, 18, 11, 2), NIGHT.paperLight, 0.9);
    c.save();
    c.translate(0, -2.1);
    drawGlyph(c, id, 0.42);
    c.restore();
  }

  // Counter.
  const top = rrect(-29, 10, 58, 4, 1.4);
  lit(c, top, NIGHT.woodDeep, NIGHT.woodLight, 0, -1, 0.9);
  c.drawPath(rrect(-27, 14, 54, 5.2, 0), fill(NIGHT.woodDeep));
  c.drawPath(line(-27, 19.2, 27, 19.2), stroke(INK, 0.9));
  c.drawPath(rrect(-26, 15.2, 52, 3, 1), fill(alpha(valance, 0.9)));

  if (o.closed) {
    // A cloth curtain down over the booth, in folds, in a dark shade of the stall's own colour.
    const curtain = rrect(-25, -12, 50, 22, 1);
    const base = mix(valanceShade, NIGHT.indigo, 0.45);
    c.drawPath(curtain, fill(base));
    c.save();
    clip(c, curtain);
    for (let x = -25; x < 25; x += 6.25) {
      c.drawPath(rrect(x + 0.6, -12, 3.2, 22, 1.6), fill(alpha(mix(valance, NIGHT.indigo, 0.25), 0.7)));
      c.drawPath(line(x + 5.4, -12, x + 5.4, 10), stroke(alpha(NIGHT.indigoDeep, 0.6), 0.8));
    }
    c.restore();
    c.drawPath(curtain, stroke(INK, 0.9));
    // A paper tag with the chain's glyph hangs on the curtain: which stall will open here.
    shape(c, rrect(-5.4, -3.6, 10.8, 8.4, 1.6), NIGHT.paper, 0.8);
    c.save();
    c.translate(0, 0.6);
    drawGlyph(c, id, 0.3);
    c.restore();
  } else {
    // The gear on the counter, left of centre.
    c.save();
    c.translate(-12.5, 3.4);
    drawGear(c, id, 0.42);
    c.restore();
  }

  // Awning (everything within x -29.5..29.5, y -20..20: the atlas cell's edge stays clear).
  const yTop = -17.6;
  if (o.closed) {
    // Furled: the cloth rolled up tight on its rod, tied in two places.
    const roll = rrect(-29, yTop - 0.6, 58, 6.4, 3.2);
    lit(c, roll, valanceShade, valance, 0, -1.2, 0.9);
    for (let x = -24; x < 28; x += 8) c.drawPath(line(x, yTop, x - 1.4, yTop + 5), stroke(alpha(NIGHT.paperLight, 0.45), 1.2));
    for (const x of [-15, 15]) shape(c, rrect(x - 1.1, yTop - 1.2, 2.2, 7.6, 1), NIGHT.brass, 0.6);
    return;
  }
  const W = 28.8;
  const depth = awn === 0 ? 8 : 7;
  const body = builder().moveTo(-W + 0.8, yTop + 2).lineTo(W - 0.8, yTop + 2).lineTo(W, yTop + 2 + depth).lineTo(-W, yTop + 2 + depth).close().build();
  c.save();
  clip(c, body);
  if (silk) {
    // Silk: one deep night-blue cloth with soft diagonal sheen and a crescent moon crest.
    c.drawPath(body, fill(cloth));
    for (let x = -36; x < 36; x += 9) c.drawPath(poly([x, yTop + 2, x + 3.4, yTop + 2, x + 7.4, yTop + 2 + depth, x + 4, yTop + 2 + depth]), fill(alpha(SILK_SHEEN, 0.28)));
  } else stripes(c, -W - 1, W + 1, yTop + 2, yTop + 2 + depth, cloth, clothLight, 8);
  c.drawPath(rrect(-W - 1, yTop + 1, 2 * W + 2, 2.4, 0), fill(alpha(INK, 0.25)));
  c.restore();
  c.drawPath(body, stroke(INK, 0.9));
  if (silk) {
    const my = yTop + 2 + depth / 2 + 0.4;
    c.drawPath(circle(0, my, 2.6), fill(NIGHT.moon));
    c.drawPath(circle(1.2, my - 0.8, 2.2), fill(cloth));
  }
  const yEdge = yTop + 2 + depth;
  if (awn === 0) {
    const vh = silk ? 3.8 : 2.4;
    c.drawPath(rrect(-W, yEdge - 0.6, 2 * W, vh, 1), fill(valance));
    c.drawPath(rrect(-W, yEdge - 0.6, 2 * W, vh, 1), stroke(INK, 0.7));
  } else {
    const n = 8;
    const sc = builder();
    const w = (2 * W) / n;
    sc.moveTo(-W, yEdge);
    for (let i = 0; i < n; i++) sc.quadTo(-W + w * (i + 0.5), yEdge + 6.4, -W + w * (i + 1), yEdge);
    sc.close();
    const scal = sc.build();
    c.drawPath(scal, fill(valance));
    c.drawPath(scal, stroke(INK, 0.8));
    c.drawPath(scallops(-W, W, yEdge + 0.8, n, 1.6), stroke(alpha(silk ? NIGHT.moon : clothLight, 0.7), 0.8));
  }
  // Brass rod.
  c.drawPath(line(-W + 1.4, yTop + 2, W - 1.4, yTop + 2), stroke(INK, 2.6));
  c.drawPath(line(-W + 1.4, yTop + 2, W - 1.4, yTop + 2), stroke(NIGHT.brass, 1.3));
  if (awn === 2) {
    // A second, shorter layer of scallops in the shade colour, tassels and finials.
    const n = 6;
    const w = 48 / n;
    const sc = builder();
    sc.moveTo(-24, yTop + 2);
    for (let i = 0; i < n; i++) sc.quadTo(-24 + w * (i + 0.5), yTop + 8.6, -24 + w * (i + 1), yTop + 2);
    sc.close();
    c.drawPath(sc.build(), fill(silk ? valanceShade : clothShade));
    c.drawPath(sc.build(), stroke(INK, 0.7));
    for (let i = 0; i <= 8; i += 2) {
      const x = -W + 1 + ((2 * W - 2) / 8) * i;
      c.drawPath(line(x, yEdge, x, yEdge + 4), stroke(NIGHT.brass, 0.9));
      c.drawPath(rrect(x - 0.9, yEdge + 3.6, 1.8, 2.4, 0.8), fill(NIGHT.brassLight));
    }
    drawFinial(c, -W + 2, yTop + 3.6);
    drawFinial(c, W - 2, yTop + 3.6);
  }
  if (silk) {
    // Moon lanterns on a string under the awning, in every state: the purchase's own sign.
    const y = yEdge + (awn === 0 ? 3.6 : 6.2);
    c.drawPath(builder().moveTo(-W + 2, y).quadTo(0, y + 4, W - 2, y).build(), stroke(alpha(NIGHT.moon, 0.7), 0.6));
    for (const x of [-18, 0, 18]) {
      c.save();
      c.translate(x, y + (1 - (x / 18) ** 2) * 2 + 3.4);
      drawLantern(c, 2.4, { look: 'moon', cord: 1, glow: 0.8, tassel: false });
      c.restore();
    }
  } else if (awn >= 1) {
    const spots = awn === 1 ? [22] : [-22, 22];
    for (const x of spots) {
      c.save();
      c.translate(x, yEdge + 9);
      drawLantern(c, 2.9, { look: 'lit', cord: 1.6, glow: 0.8 });
      c.restore();
    }
  }
  void shade;
}

// ---------------------------------------------------------------------------
// The tall front (60 x 66)
// ---------------------------------------------------------------------------

/** Stripes that fan out with the awning: `n` bands from the top edge (half width w0) to the lower edge (half width w1). */
function fanStripes(c: SkCanvas, w0: number, w1: number, y0: number, y1: number, a: string, b: string, n: number): void {
  for (let i = 0; i < n; i++) {
    const t0 = i / n;
    const t1 = (i + 1) / n;
    c.drawPath(poly([-w0 + 2 * w0 * t0, y0, -w0 + 2 * w0 * t1, y0, -w1 + 2 * w1 * t1, y1, -w1 + 2 * w1 * t0, y1]), fill(i % 2 ? b : a));
  }
}

/**
 * The tall front's counter alone, in the front's own coordinates (its top at y = 15.6): a wooden
 * slab over a front panel in the stall's colour with plank seams and two brass studs. The tall
 * front draws it, and so does the fx sprite `stall-counter-<chain>` (centred on
 * `STALL_KITS.tall.counter`), which the play canvas lays over the minder's bust.
 */
export function drawStallCounter(c: SkCanvas, chain: ChainId | number, o: { closed?: boolean } = {}): void {
  const id = typeof chain === 'number' ? CHAIN_IDS[chain] : chain;
  const col = CHAIN[id];
  const face = o.closed ? mix(col.awningShade, NIGHT.indigo, 0.3) : col.awning;
  const foot = o.closed ? mix(col.awningShade, NIGHT.indigoDeep, 0.55) : col.awningShade;
  const y = TALL_COUNTER_Y + 3.4;
  const h = TALL_FOOT_Y - y - 0.6;
  const panel = rrect(-27.2, y, 54.4, h, 1.6);
  c.drawPath(panel, fill(foot));
  c.save();
  clip(c, panel);
  c.drawPath(rrect(-27.2, y, 54.4, h - 2.6, 0), fill(face));
  c.drawPath(rrect(-27.2, y + 1, 54.4, 1.7, 0), fill(alpha(NIGHT.white, o.closed ? 0.1 : 0.24)));
  for (const x of [-13.6, 0, 13.6]) c.drawPath(line(x, y, x, y + h), stroke(alpha(INK, 0.3), 0.8));
  c.restore();
  c.drawPath(panel, stroke(INK, 1.2));
  // A recessed frame on the panel's face: a light line above and left, a dark one below and right.
  c.drawPath(rrect(-24.6, y + 2.5, 49.2, h - 6.4, 1.2), stroke(alpha(INK, 0.28), 0.9));
  c.drawPath(builder().moveTo(-24.6, y + h - 4.4).lineTo(-24.6, y + 3).lineTo(24.4, y + 3).build(), stroke(alpha(NIGHT.white, 0.22), 0.7));
  const slab = rrect(-29.2, TALL_COUNTER_Y, 58.4, 4.4, 1.8);
  lit(c, slab, NIGHT.woodDeep, NIGHT.woodLight, 0, -1.4, 1.2);
}

/** The chain's glyph on a round paper crest (the tall front's sign), centred, radius r. */
function crest(c: SkCanvas, id: ChainId, r: number, silk: boolean): void {
  c.drawPath(circle(0.5, 0.9, r), fill(alpha(INK, 0.4)));
  c.drawPath(circle(0, 0, r), fill(silk ? NIGHT.moon : NIGHT.paperLight));
  c.drawPath(circle(0, 0, r - 1.5), stroke(alpha(silk ? NIGHT.silkLight : NIGHT.brass, 0.9), 0.9));
  c.drawPath(circle(0, 0, r), stroke(INK, 1.25));
  drawGlyph(c, id, (r / 7.6) * 0.6);
}

function drawTallFront(c: SkCanvas, id: ChainId, o: StallOptions): void {
  const col = CHAIN[id];
  const awn = o.awning ?? 0;
  const silk = !!o.silk && !o.closed;
  const cloth = silk ? NIGHT.silk : col.awning;
  const clothShade = silk ? NIGHT.silkDeep : col.awningShade;
  const clothLight = silk ? NIGHT.silkLight : NIGHT.paperLight;
  const valance = col.awning;
  const valanceShade = col.awningShade;
  const yRod = -29.4;
  const depth = awn === 0 ? 13.4 : 12.2;
  const yEdge = yRod + depth;
  const W0 = 26.4;
  const W = 29;

  // The booth: a dark back wall lit warm from the counter, shaded under the awning.
  const wall = rrect(-27, -27, 54, TALL_FOOT_Y + 26, 2);
  c.drawPath(wall, fill(mix(NIGHT.indigoLift, NIGHT.wood, 0.3)));
  c.save();
  clip(c, wall);
  for (let x = -18; x < 27; x += 9) c.drawPath(line(x, -27, x, TALL_COUNTER_Y), stroke(alpha(INK, 0.32), 0.8));
  glow(c, 0, TALL_COUNTER_Y - 2, 30, NIGHT.amber, 0.36);
  c.drawPath(rrect(-27, -27, 54, yEdge + 27 + 7, 0), fill(alpha(INK, 0.3)));
  c.restore();
  c.drawPath(wall, stroke(INK, 1.1));
  for (const x of [-27, 27]) lit(c, rrect(x - 2.3, -28, 4.6, TALL_FOOT_Y + 27.4, 1.4), NIGHT.woodDeep, NIGHT.wood, -0.7, 0, 1.1);

  if (o.closed) {
    // A cloth curtain down over the booth, in folds, in a dark shade of the stall's own colour.
    const curtain = rrect(-25, -24, 50, TALL_COUNTER_Y + 24.4, 1.2);
    c.drawPath(curtain, fill(mix(valanceShade, NIGHT.indigo, 0.45)));
    c.save();
    clip(c, curtain);
    for (let x = -25; x < 25; x += 6.25) {
      c.drawPath(rrect(x + 0.6, -24, 3.4, 42, 1.7), fill(alpha(mix(valance, NIGHT.indigo, 0.25), 0.7)));
      c.drawPath(line(x + 5.5, -24, x + 5.5, TALL_COUNTER_Y), stroke(alpha(NIGHT.indigoDeep, 0.6), 0.9));
    }
    c.drawPath(scallops(-25, 25, TALL_COUNTER_Y - 4, 8, 1.3), stroke(alpha(NIGHT.brass, 0.6), 0.9));
    c.restore();
    c.drawPath(curtain, stroke(INK, 1.1));
    // A paper tag with the chain's glyph hangs on the curtain: which stall will open here.
    c.drawPath(line(0, -20, 0, -10.6), stroke(alpha(NIGHT.brassDeep, 0.95), 0.9));
    c.drawPath(rrect(-8.2 + 0.6, -10.8 + 0.9, 16.4, 13.8, 2.4), fill(alpha(INK, 0.4)));
    shape(c, rrect(-8.2, -10.8, 16.4, 13.8, 2.4), NIGHT.paper, 1.15);
    c.drawPath(circle(0, -8.6, 0.95), fill(NIGHT.brassDeep));
    c.save();
    c.translate(0, -2.6);
    drawGlyph(c, id, 0.5);
    c.restore();
  } else {
    // The gear, large, standing on the counter's left.
    const s = 0.62;
    c.save();
    c.translate(-13.8, TALL_COUNTER_Y + 0.5 - GEAR_FOOT[id] * GEAR_FIT * s);
    drawGear(c, id, s);
    c.restore();
  }

  drawStallCounter(c, id, { closed: o.closed });

  if (o.closed) {
    // Furled: the cloth rolled up tight on its rod, tied in two places.
    const roll = rrect(-29, yRod - 1.4, 58, 8.6, 4.3);
    lit(c, roll, valanceShade, valance, 0, -1.5, 0);
    c.save();
    clip(c, roll);
    for (let x = -26; x < 32; x += 7.4) c.drawPath(line(x, yRod - 1.4, x - 2.2, yRod + 7.2), stroke(alpha(NIGHT.paperLight, 0.45), 1.4));
    c.restore();
    c.drawPath(roll, stroke(INK, 1.15));
    for (const x of [-16, 16]) shape(c, rrect(x - 1.5, yRod - 2.2, 3, 10.2, 1.3), NIGHT.brass, 0.8);
    return;
  }

  // The awning: a deep cloth that flares out towards the street.
  const body = builder().moveTo(-W0, yRod).lineTo(W0, yRod).lineTo(W, yEdge).lineTo(-W, yEdge).close().build();
  c.save();
  clip(c, body);
  if (silk) {
    // Silk: one deep night-blue cloth with soft diagonal sheen and two crescent moons.
    c.drawPath(body, fill(cloth));
    for (let x = -40; x < 40; x += 10) c.drawPath(poly([x, yRod, x + 4, yRod, x + 10, yEdge, x + 6, yEdge]), fill(alpha(SILK_SHEEN, 0.28)));
    for (const x of [-17.5, 17.5]) {
      const my = yRod + depth * 0.46;
      c.drawPath(circle(x, my, 2.8), fill(NIGHT.moon));
      c.drawPath(circle(x + 1.3, my - 0.9, 2.4), fill(cloth));
    }
  } else fanStripes(c, W0, W, yRod, yEdge, cloth, clothLight, 7);
  c.drawPath(rrect(-W - 1, yRod, 2 * W + 2, 3, 0), fill(alpha(INK, 0.26)));
  c.drawPath(rrect(-W - 1, yEdge - 1.5, 2 * W + 2, 1.5, 0), fill(alpha(NIGHT.white, 0.16)));
  c.restore();
  c.drawPath(body, stroke(INK, 1.2));
  if (awn === 0) {
    const vh = silk ? 4.6 : 3.4;
    const band = rrect(-W, yEdge - 0.8, 2 * W, vh, 1.3);
    lit(c, band, valanceShade, valance, 0, -0.9, 1.1);
  } else {
    const n = 8;
    const sc = builder();
    const w = (2 * W) / n;
    sc.moveTo(-W, yEdge);
    for (let i = 0; i < n; i++) sc.quadTo(-W + w * (i + 0.5), yEdge + 9.2, -W + w * (i + 1), yEdge);
    sc.close();
    const scal = sc.build();
    c.drawPath(scal, fill(valance));
    c.save();
    clip(c, scal);
    c.drawPath(rrect(-W, yEdge, 2 * W, 1.5, 0), fill(alpha(INK, 0.22)));
    c.restore();
    c.drawPath(scal, stroke(INK, 1.05));
    c.drawPath(scallops(-W + 0.8, W - 0.8, yEdge + 1.2, n, 2.2), stroke(alpha(silk ? NIGHT.moon : clothLight, 0.75), 0.9));
  }
  if (awn === 2) {
    // A second, shorter layer of scallops in the shade colour over the top, tassels below, finials on the rod.
    const n = 6;
    const half = 23;
    const w = (2 * half) / n;
    const sc = builder();
    sc.moveTo(-half, yRod);
    for (let i = 0; i < n; i++) sc.quadTo(-half + w * (i + 0.5), yRod + 9.6, -half + w * (i + 1), yRod);
    sc.close();
    c.drawPath(sc.build(), fill(silk ? valanceShade : clothShade));
    c.drawPath(sc.build(), stroke(INK, 0.9));
    for (let i = 0; i <= 8; i += 2) {
      const x = -W + 1.2 + ((2 * W - 2.4) / 8) * i;
      if (Math.abs(x) < 9) continue;
      c.drawPath(line(x, yEdge, x, yEdge + 5.6), stroke(INK, 1.9));
      c.drawPath(line(x, yEdge, x, yEdge + 5.6), stroke(NIGHT.brass, 0.9));
      shape(c, rrect(x - 1.2, yEdge + 4.8, 2.4, 3.2, 1), NIGHT.brassLight, 0.7);
    }
  }
  // The brass rod.
  c.drawPath(line(-W0 + 1, yRod, W0 - 1, yRod), stroke(INK, 3.2));
  c.drawPath(line(-W0 + 1, yRod, W0 - 1, yRod), stroke(NIGHT.brass, 1.7));
  c.drawPath(line(-W0 + 3, yRod - 0.5, W0 - 3, yRod - 0.5), stroke(alpha(NIGHT.brassLight, 0.9), 0.6));
  if (awn === 2) {
    drawFinial(c, -W0 + 1.4, yRod + 1.8);
    drawFinial(c, W0 - 1.4, yRod + 1.8);
  }
  // Lanterns under the awning's corners: moon lanterns on a string for silk, one lit lantern from the scalloped awning, two from the double one.
  const hang = yEdge + (awn === 0 ? 2.8 : 4.6);
  if (silk) {
    c.drawPath(builder().moveTo(-W + 3, hang - 0.6).quadTo(0, hang + 4.4, W - 3, hang - 0.6).build(), stroke(alpha(NIGHT.moon, 0.7), 0.7));
    for (const x of [-21.2, 21.2]) {
      c.save();
      c.translate(x, hang + 5.4);
      drawLantern(c, 2.9, { look: 'moon', cord: 1.2, glow: 0.8, tassel: false });
      c.restore();
    }
  } else if (awn >= 1) {
    // One on the left (the minder stands on the right and would hide it); the double awning hangs a second, shorter one in the right corner.
    for (const x of awn === 1 ? [-21.2] : [-21.2, 22]) {
      c.save();
      c.translate(x, hang + (x > 0 ? 4.4 : 6));
      drawLantern(c, x > 0 ? 2.8 : 3.1, { look: 'lit', cord: x > 0 ? 0.9 : 1.8, glow: x > 0 ? 0.6 : 0.8, tassel: x < 0 });
      c.restore();
    }
  }
  // The sign: the chain's glyph on a round paper crest hung on the awning's front.
  c.save();
  c.translate(0, yEdge + (awn === 0 ? 3.2 : 3.8));
  crest(c, id, 7.6, silk);
  c.restore();
}

