/**
 * The shop's drawings: the Moonstone (the game's second currency: a pale blue-white faceted stone
 * with a crescent glint, never amber, never round like the coin), the six Moonstone packs (a
 * handful, a bowl, a jar, a lantern-shaped vessel, a cart, a covered wagon),
 * the Moon Pack at its four steps (a display case with a price tag),
 * the three coin pouches, the one-time Opening Night Pack, the Master's Seal, the Night Owl Bundle,
 * the daily gift, the mark of a rewarded video and the settings cog.
 *
 * Every piece is centred on the origin of a 48 pt square (half size 24) unless it takes a radius;
 * icons.ts fits them to any size from 20 to 96 pt. Names of things (what a pack is called) come
 * from game.json and strings.ts: this file holds shapes only. Pure Skia.
 */
import { PathOp, Skia, type SkCanvas, type SkPath } from '@shopify/react-native-skia';
import { drawLantern } from './lantern.draw';
import { NIGHT, alpha, shade } from './palette';
import { INK, arc, at, blob, builder, circle, clip, curve, fill, glow, line, lit, oval, poly, rrect, seeded, shape, sparkle, stroke } from './pen';
import { drawCoin, drawLuckySpark } from './street.draw';

// ---------------------------------------------------------------------------
// The Moonstone
// ---------------------------------------------------------------------------

/** The Moonstone's own colours: the palette's moon and silk blues, lighter than anything amber. */
export const MOONSTONE = { light: '#FAFCFF', pale: '#DCE9FF', mid: '#A9C5F5', deep: '#6C8EDA', glow: '#C4D9FF' } as const;

/**
 * A Moonstone, centred, radius r (its corners; the fx sprite `moonstone` draws r = 6.4 in a 9 pt half
 * box, the icon `art:moonstone` r = 9 in a 12 pt one): an eight-sided cut stone seen from above,
 * its facets lit from the top left, a crescent glint on its table, a soft cool glow round it
 * (`glow` 0..1, default 1) and a firm ink edge. Its outline has corners: a coin is a circle.
 */
export function drawMoonstone(c: SkCanvas, r = 7.5, o: { glow?: number; glint?: boolean } = {}): void {
  const g = o.glow ?? 1;
  if (g > 0) glow(c, 0, 0, r * 1.33, MOONSTONE.glow, 0.75 * g);
  const pt = (i: number, q: number): [number, number] => {
    const a = (Math.PI / 8) * (2 * i + 1);
    return [Math.cos(a) * q, Math.sin(a) * q];
  };
  const outer: number[] = [];
  for (let i = 0; i < 8; i++) outer.push(...pt(i, r));
  const body = poly(outer);
  c.drawPath(body, fill(MOONSTONE.mid));
  // The crown's eight facets, each a flat tone by how it faces the light (up and to the left).
  const t = r * 0.52;
  for (let i = 0; i < 8; i++) {
    const [x0, y0] = pt(i, r);
    const [x1, y1] = pt(i + 1, r);
    const [u1, v1] = pt(i + 1, t);
    const [u0, v0] = pt(i, t);
    const mid = (Math.PI / 4) * (i + 1);
    const facing = Math.cos(mid) * -0.707 + Math.sin(mid) * -0.707;
    const tone = facing > 0.6 ? MOONSTONE.light : facing > 0 ? MOONSTONE.pale : facing > -0.6 ? MOONSTONE.mid : MOONSTONE.deep;
    c.drawPath(poly([x0, y0, x1, y1, u1, v1, u0, v0]), fill(tone));
  }
  for (let i = 0; i < 8; i++) {
    const [x0, y0] = pt(i, r);
    const [u0, v0] = pt(i, t);
    c.drawPath(line(x0, y0, u0, v0), stroke(alpha(MOONSTONE.deep, 0.55), Math.max(0.35, r * 0.05)));
  }
  // The table, with the crescent the stone is named for.
  const table: number[] = [];
  for (let i = 0; i < 8; i++) table.push(...pt(i, t));
  const top = poly(table);
  c.drawPath(top, fill(MOONSTONE.pale));
  c.drawPath(top, stroke(alpha(MOONSTONE.deep, 0.7), Math.max(0.4, r * 0.06)));
  if (o.glint !== false) {
    c.save();
    clip(c, top);
    c.drawPath(circle(-r * 0.06, -r * 0.02, r * 0.3), fill(NIGHT.white));
    c.drawPath(circle(r * 0.08, -r * 0.1, r * 0.26), fill(MOONSTONE.pale));
    c.restore();
  }
  c.drawPath(body, stroke(INK, Math.max(0.85, r * 0.15)));
  if (o.glint !== false) sparkle(c, r * 0.72, -r * 0.74, r * 0.3, NIGHT.white);
}

/**
 * A few stones of a heap: [x, y, r] each, back ones first; no glow of their own. A stone of 5.5 pt
 * or more wears its crescent glint; a fourth entry says so for a smaller (or larger) one.
 */
function stones(c: SkCanvas, list: readonly (readonly [number, number, number, boolean?])[]): void {
  for (const [x, y, r, g] of list) at(c, x, y, 1, 0, (q) => drawMoonstone(q, r, { glow: 0, glint: g ?? r >= 5.5 }));
}

/** `a` with `b` cut out of it (`a` itself if the path operation fails). */
function cut(a: SkPath, b: SkPath): SkPath {
  return Skia.Path.MakeFromOp(a, b, PathOp.Difference) ?? a;
}

/** `art:stones-1`: a handful, three loose stones. */
export function drawStonesHandful(c: SkCanvas): void {
  glow(c, 0, 2, 24, MOONSTONE.glow, 0.55);
  stones(c, [[-11.4, -7.6, 8.8], [11.6, -6.4, 7.6], [1, 7, 12.4]]);
  sparkle(c, -18.6, 12, 2.8, NIGHT.white);
  sparkle(c, 19.6, -17.6, 3.2, NIGHT.white);
}

/** `art:stones-2`: a bowl of them: a lacquer bowl with a brass rim, the stones heaped over its edge. */
export function drawStonesBowl(c: SkCanvas): void {
  glow(c, 0, -4, 23, MOONSTONE.glow, 0.5);
  stones(c, [[-6.5, -12, 5.6], [5.5, -13, 5.8], [-13, -5.5, 5.8], [12.5, -6, 5.8], [-1, -6, 7.4]]);
  const foot = rrect(-7, 14.5, 14, 4.4, 1.6);
  lit(c, foot, NIGHT.indigoDeep, NIGHT.indigoMid, 0, -1, 1.2);
  const bowl = builder().moveTo(-19, -1).lineTo(19, -1).quadTo(17.4, 15.4, 0, 15.4).quadTo(-17.4, 15.4, -19, -1).close().build();
  lit(c, bowl, NIGHT.indigoDeep, NIGHT.indigoMid, -1.6, -1.4, 0);
  c.save();
  clip(c, bowl);
  c.drawPath(curve([[-13, 4], [0, 8], [13, 4]]), stroke(alpha(NIGHT.brass, 0.85), 1.1));
  c.restore();
  c.drawPath(bowl, stroke(INK, 1.5));
  const rim = rrect(-20.4, -3.4, 40.8, 4.6, 2.3);
  lit(c, rim, NIGHT.brassDeep, NIGHT.brassLight, 0, -1.4, 1.3);
  sparkle(c, 17, -16, 3, NIGHT.white);
}

/** `art:stones-3`: a jar of them: a glass jar under a brass lid, full to the shoulder. */
export function drawStonesJar(c: SkCanvas): void {
  glow(c, 0, 4, 23.5, MOONSTONE.glow, 0.55);
  const jar = builder().moveTo(-9, -12).lineTo(9, -12).cubicTo(15.6, -9, 16, -3, 16, 2).lineTo(16, 13).quadTo(16, 20, 9, 20).lineTo(-9, 20).quadTo(-16, 20, -16, 13).lineTo(-16, 2).cubicTo(-16, -3, -15.6, -9, -9, -12).close().build();
  c.drawPath(jar, fill(alpha(MOONSTONE.pale, 0.28)));
  c.save();
  clip(c, jar);
  stones(c, [[-9, -4, 5.4], [1, -5.5, 5.6], [10.5, -3, 5.2], [-11, 5, 5.6], [-1, 4, 6], [9.5, 6, 5.6], [-8, 14.5, 6], [3, 14, 6.4], [12, 15.5, 5.4]]);
  // The glass: a bright streak down its left shoulder, a shade down its right.
  c.drawPath(curve([[-12.4, -5], [-13.2, 4], [-12.6, 14]]), stroke(alpha(NIGHT.white, 0.75), 1.6));
  c.drawPath(curve([[13.4, -3], [13.6, 8], [12.6, 16]]), stroke(alpha(INK, 0.18), 1.6));
  c.restore();
  c.drawPath(jar, stroke(INK, 1.5));
  const lid = rrect(-10.6, -18.6, 21.2, 7.4, 2.4);
  lit(c, lid, NIGHT.brassDeep, NIGHT.brassLight, 0, -1.8, 1.4);
  for (const x of [-5.4, 0, 5.4]) c.drawPath(line(x, -17, x, -12.6), stroke(alpha(INK, 0.35), 0.8));
  sparkle(c, 19, -13, 2.8, NIGHT.white);
}

/** `art:stones-4`: a lantern-shaped vessel of them: a glass lantern in a brass frame, glowing with what it holds. */
export function drawStonesLantern(c: SkCanvas): void {
  glow(c, 0, 2, 24, MOONSTONE.glow, 0.85);
  // The carrying ring and the cap.
  c.drawPath(circle(0, -19.4, 3), stroke(INK, 2.9));
  c.drawPath(circle(0, -19.4, 3), stroke(NIGHT.brassLight, 1.3));
  const body = builder().addOval({ x: -16.5, y: -14.5, width: 33, height: 33 }).build();
  c.drawPath(body, fill(alpha(MOONSTONE.pale, 0.34)));
  c.save();
  clip(c, body);
  stones(c, [[-7, -8.5, 5.4], [5, -9.5, 5.6], [-12, -1, 5.6], [0, -1.5, 6.4], [11.5, -1.5, 5.6], [-8.5, 8, 6], [3.5, 8, 6.6], [13, 8.5, 5], [-2, 15.5, 5.6]]);
  c.drawPath(arc(0, 2, 13.4, 198, 62), stroke(alpha(NIGHT.white, 0.8), 1.7));
  // The frame's ribs, as on every lantern of the street.
  for (const k of [-0.56, 0.56]) c.drawPath(curve([[k * 8, -14.5], [k * 17.6, 2], [k * 8, 18.5]]), stroke(INK, 2.5));
  for (const k of [-0.56, 0.56]) c.drawPath(curve([[k * 8, -14.5], [k * 17.6, 2], [k * 8, 18.5]]), stroke(NIGHT.brass, 1.2));
  c.restore();
  c.drawPath(body, stroke(INK, 1.5));
  lit(c, rrect(-8.4, -17.4, 16.8, 5, 1.8), NIGHT.brassDeep, NIGHT.brassLight, 0, -1.3, 1.3);
  lit(c, rrect(-8.4, 16.4, 16.8, 5, 1.8), NIGHT.brassDeep, NIGHT.brassLight, 0, -1.3, 1.3);
  sparkle(c, 18.5, -14.5, 3.2, NIGHT.white);
  sparkle(c, -19, 12, 2.2, NIGHT.white);
}

/** `art:stones-5`: a cartful: a wooden hand cart heaped high. */
export function drawStonesCart(c: SkCanvas): void {
  glow(c, -1, -4, 24, MOONSTONE.glow, 0.7);
  // The shafts and the prop leg, behind the box.
  for (const [x0, y0, x1, y1] of [[10, 6, 22.6, -3.6], [9, 15, 15.6, 21.6]] as const) {
    c.drawPath(line(x0, y0, x1, y1), stroke(INK, 4.2));
    c.drawPath(line(x0, y0, x1, y1), stroke(NIGHT.woodLight, 2));
  }
  stones(c, [[-8, -15.5, 5.2], [3, -17, 5.4], [-14, -8, 5.6], [-3.5, -9.5, 6.2], [8, -9.5, 5.8], [-17, 0.4, 5.2], [-8.5, -1, 6.2], [2.5, -1.6, 6.4], [12.4, -1.4, 5.4]]);
  const box = builder().moveTo(-21.6, 2).lineTo(16.6, 2).lineTo(13.6, 15).lineTo(-18.6, 15).close().build();
  lit(c, box, NIGHT.woodDeep, NIGHT.wood, 0, -1.6, 0);
  c.save();
  clip(c, box);
  for (const x of [-12, -3, 6]) c.drawPath(line(x, 2, x - 0.6, 15), stroke(alpha(INK, 0.4), 0.9));
  c.restore();
  c.drawPath(box, stroke(INK, 1.5));
  lit(c, rrect(-22.8, -0.6, 40.6, 4.2, 1.8), NIGHT.woodDeep, NIGHT.woodLight, 0, -1.3, 1.3);
  // The wheel.
  c.drawPath(circle(-4.6, 15.4, 7), fill(NIGHT.woodDeep));
  c.drawPath(circle(-4.6, 15.4, 7), stroke(INK, 1.5));
  c.drawPath(circle(-4.6, 15.4, 4.6), stroke(NIGHT.woodLight, 1.5));
  for (let i = 0; i < 4; i++) at(c, -4.6, 15.4, 1, i * 45, (q) => q.drawPath(line(-4.4, 0, 4.4, 0), stroke(alpha(NIGHT.woodLight, 0.9), 1)));
  shape(c, circle(-4.6, 15.4, 1.9), NIGHT.brassLight, 0.9);
  sparkle(c, 14.5, -17.5, 3.4, NIGHT.white);
  sparkle(c, -20.5, -15, 2.2, NIGHT.white);
}

/** A half oval standing on y0: from (cx - rx, y0) over its top (cx, y0 - ry) to (cx + rx, y0), closed along the chord. */
function halfOval(cx: number, y0: number, rx: number, ry: number): SkPath {
  const k = 0.5523;
  return builder()
    .moveTo(cx - rx, y0)
    .cubicTo(cx - rx, y0 - ry * k, cx - rx * k, y0 - ry, cx, y0 - ry)
    .cubicTo(cx + rx * k, y0 - ry, cx + rx, y0 - ry * k, cx + rx, y0)
    .close()
    .build();
}

/** A wagon wheel: a wooden rim in a brass tyre, eight spokes, a brass hub. */
function wagonWheel(c: SkCanvas, x: number, y: number, r: number): void {
  c.drawPath(circle(x, y, r), fill(NIGHT.woodDeep));
  c.drawPath(circle(x, y, r), stroke(INK, 1.5));
  c.drawPath(circle(x, y, r - 1.35), stroke(NIGHT.brass, 1));
  c.drawPath(circle(x, y, r * 0.6), stroke(NIGHT.woodLight, 1.4));
  for (let i = 0; i < 4; i++) at(c, x, y, 1, i * 45 + 12, (q) => q.drawPath(line(-r * 0.58, 0, r * 0.58, 0), stroke(alpha(NIGHT.woodLight, 0.9), 1)));
  shape(c, circle(x, y, r * 0.28), NIGHT.brassLight, 0.9);
}

/** Inside the wagon's tilt: the far cloth, in shade. */
const TILT_SHADE = '#141936';

/**
 * `art:stones-6`: a wagonload: a covered market wagon on two spoked wheels, larger and grander than
 * the hand cart. Its load is heaped wider than the cart's and up to the lantern that hangs under
 * the tilt: moon-white cloth striped in blue silk over hoops, rolled open behind the heap, its
 * inside plain and in shade. A blue silk panel with a brass moon on its side. Made for 80 to 100 pt.
 */
export function drawStonesWagon(c: SkCanvas): void {
  const cx = -0.9;
  const y0 = 1;
  glow(c, cx, -2, 21.6, MOONSTONE.glow, 0.75);
  // The pole it is drawn by.
  c.drawPath(line(14, 14, 20.2, 7.2), stroke(INK, 4.2));
  c.drawPath(line(14, 14, 20.2, 7.2), stroke(NIGHT.woodLight, 2));
  // The tilt, behind the load: inside it the far cloth in shade, lit by the lantern and otherwise
  // plain (the heap hides all of it but a patch on either side of the lantern: any trim there would
  // show as two specks beside a round thing, which is a face).
  const outer = halfOval(cx, y0, 20.3, 22.8);
  const inner = halfOval(cx, y0, 16.4, 18.6);
  c.drawPath(inner, fill(TILT_SHADE));
  c.save();
  clip(c, inner);
  glow(c, cx, -12.6, 13, NIGHT.amber, 0.38);
  c.restore();
  // The cloth: moon-white, striped in blue silk.
  const tilt = cut(outer, inner);
  c.drawPath(tilt, fill(NIGHT.paperLight));
  c.save();
  clip(c, tilt);
  for (let i = 0; i < 9; i++) {
    const a = Math.PI * (1 + (i + 0.5) / 9);
    const [a0, a1] = [a - 0.078, a + 0.078];
    c.drawPath(poly([cx + Math.cos(a0) * 12, y0 + Math.sin(a0) * 13, cx + Math.cos(a1) * 12, y0 + Math.sin(a1) * 13, cx + Math.cos(a1) * 24, y0 + Math.sin(a1) * 27, cx + Math.cos(a0) * 24, y0 + Math.sin(a0) * 27]), fill(alpha(NIGHT.silkLight, 0.92)));
  }
  // Its far side turns from the light.
  c.drawRect({ x: cx + 8.6, y: -24, width: 14, height: 26 }, fill(alpha(INK, 0.13)));
  c.restore();
  c.drawPath(tilt, stroke(INK, 1.5));
  c.drawPath(arc(cx, y0 - 1.6, 18.4, 205, 38), stroke(alpha(NIGHT.white, 0.75), 1.1));
  // The load, heaped before the tilt from rail to rail: back rows first.
  stones(c, [
    [-8.8, -10.4, 5.2], [7, -10.6, 5.2],
    [-12.2, -6, 5.6], [-4.8, -6.6, 5.8], [2.8, -6.6, 5.8], [10.2, -6, 5.6],
    [-15.8, -1.2, 5.4], [-8.4, -1.8, 5.8], [-0.9, -2.2, 6], [6.6, -1.8, 5.8], [14, -1.2, 5.4],
  ]);
  // The lantern that hangs under the tilt, over the top of the heap.
  c.drawPath(line(cx, -17.4, cx, -16), stroke(INK, 0.9));
  at(c, cx, -12.6, 1, 0, (q) => drawLantern(q, 3, { look: 'lit', glow: 0, tassel: false }));
  // The bed: planks, a blue silk panel with a brass moon and two stars, a rail with brass ends.
  const bed = builder().moveTo(-20.6, 1.8).lineTo(18.9, 1.8).lineTo(16.8, 13.2).lineTo(-18.5, 13.2).close().build();
  lit(c, bed, NIGHT.woodDeep, NIGHT.wood, 0, -1.6, 0);
  c.save();
  clip(c, bed);
  for (const x of [-14.4, 12.4]) c.drawPath(line(x, 1.8, x - 0.3, 13.4), stroke(alpha(INK, 0.4), 0.9));
  c.restore();
  c.drawPath(bed, stroke(INK, 1.5));
  const panel = rrect(-10.6, 4.9, 19.6, 6.4, 1.6);
  c.drawPath(panel, fill(NIGHT.silk));
  c.drawPath(panel, stroke(NIGHT.brassLight, 0.9));
  c.drawPath(cut(circle(cx, 8.1, 2.3), circle(cx + 1.2, 7.4, 1.95)), fill(NIGHT.brassLight));
  for (const x of [-6.8, 5]) c.drawPath(circle(x, 8.1, 0.7), fill(alpha(NIGHT.moon, 0.9)));
  lit(c, rrect(-21.9, -0.4, 42.2, 4.2, 1.8), NIGHT.woodDeep, NIGHT.woodLight, 0, -1.3, 1.3);
  for (const x of [-21.9, 17.5]) lit(c, rrect(x, -0.4, 2.8, 4.2, 1.2), NIGHT.brassDeep, NIGHT.brassLight, 0, -1, 1);
  // The wheels: the hind one larger.
  wagonWheel(c, -11.2, 14.6, 7.2);
  wagonWheel(c, 10.2, 15.8, 6);
  sparkle(c, 18.8, -19.2, 3, NIGHT.white);
  sparkle(c, -19.8, -17.8, 2.3, NIGHT.white);
}

// ---------------------------------------------------------------------------
// The Moon Pack
// ---------------------------------------------------------------------------

/**
 * The Moon Pack's lacquer: a deep violet-night under a bright gold frame. No pack's vessel wears it
 * (`art:stones-2` is indigo lacquer under brass, the others glass or plain wood); it is far from the
 * jade of free things, from the ember of the close button and from the pale paper of the gift bag;
 * and it is darker than the gold square it sits on in the top bar while it is for sale, and than
 * the plum one of the plus: it reads on both.
 */
const CASE = { deep: '#2E1C6C', base: '#5032A8', top: '#7052CE' } as const;
/** Behind its glass: the dark inside of the case, and its floor. */
const CASE_INSIDE = '#0E1030';
const CASE_FLOOR = '#1C1F4C';
/** Its price tag: cream paper (the lightest thing in the picture), and the string it hangs by. */
const PRICE_TAG = { paper: '#FBF0D6', shade: '#DCC797', string: '#F6E7BE' } as const;

/** The steps `drawMoonPack` knows, as the rules name them: 0 nearly empty, 1 some, 2 for sale, 3 full. */
export const MOON_PACK_STEPS = 4;

/** One stone of the heap behind the glass: [x, y, r]. */
type HeapStone = readonly [number, number, number];

/**
 * The glass front and what stands behind it, for the two forms of the case. `cx` is the case's
 * centre line (on a card the price tag hangs at its right, so the case stands a little left of the
 * middle; in a bar the case is centred and the tag lies over its corner), `x` the pane's half
 * width, `top` and `bottom` its edges; `level` the y at which the stones' level stands at each
 * step; `stones` the stones at each step, back ones first. On a card the pane holds many small
 * stones; in a bar a few large ones: at a bar's size (13 to 18 pt) the level is what is read.
 */
interface MoonPackGlass {
  cx: number;
  x: number;
  top: number;
  bottom: number;
  level: readonly number[];
  stones: readonly (readonly HeapStone[])[];
}

/**
 * `rows` rows of stones of radius r heaped from `floor` up, back rows first: rows of `across` and of
 * `across` + 1 in turn (the pane cuts the outer two of the wider row), `px` apart in a row and `py`
 * from row to row. `jitter`: how far a stone may lie off its place, in points (seeded: the same heap
 * every time).
 */
function heap(cx: number, floor: number, r: number, across: number, rows: number, px: number, py: number, jitter = 0, seed = 1): HeapStone[] {
  const rnd = seeded(seed);
  const out: HeapStone[] = [];
  for (let k = rows - 1; k >= 0; k--) {
    const n = k % 2 === 0 ? across : across + 1;
    for (let i = 0; i < n; i++) out.push([cx + (i - (n - 1) / 2) * px + (rnd() - 0.5) * jitter * 2, floor - r - 0.1 - k * py + (rnd() - 0.5) * jitter * 1.4, r - rnd() * jitter * 0.6]);
  }
  return out;
}

const CARD_CX = -2.2;
const BAR_CX = 0;
const MOON_PACK_GLASS: Record<'card' | 'bar', MoonPackGlass> = {
  card: {
    cx: CARD_CX,
    x: 12,
    top: -13,
    bottom: 11.6,
    level: [11.6, 6.4, -2.6, -13],
    stones: [
      [[CARD_CX - 7.4, 8.5, 3], [CARD_CX - 1.7, 9, 2.5]],
      [[CARD_CX - 6.1, 3.6, 3.1], [CARD_CX + 0.2, 3.3, 3.3], ...heap(CARD_CX, 11.6, 3.3, 4, 1, 6, 4.75, 0.3, 3)],
      heap(CARD_CX, 11.6, 3.3, 4, 3, 6, 4.75, 0.3, 5),
      heap(CARD_CX, 11.6, 3.3, 4, 5, 6, 4.75, 0.3, 8),
    ],
  },
  bar: {
    cx: BAR_CX,
    x: 14.9,
    top: -11.8,
    bottom: 12.2,
    level: [12.2, 6, -1.2, -11.8],
    stones: [
      [[BAR_CX - 9.6, 8.7, 3.4], [BAR_CX - 3.2, 9.3, 2.8]],
      heap(BAR_CX, 12.2, 4.6, 3, 1, 9.4, 7.2),
      heap(BAR_CX, 12.2, 4.6, 3, 2, 9.4, 7.2),
      heap(BAR_CX, 12.2, 4.6, 3, 4, 9.4, 7.2),
    ],
  },
};

/**
 * The paper price tag on its string: cream paper with two cut corners, hanging by its punched hole
 * at (hx, hy), `deg` askew. The string is tied round the end of the case's top (at x = sx, from y0
 * down to y1) and runs on to the hole. The tag is blank but for a tiny dash on a card: never a
 * letter, never a digit (the price is the store's, in text beside the picture).
 */
function priceTag(c: SkCanvas, small: boolean, hx: number, hy: number, deg: number, sx: number, y0: number, y1: number): void {
  // The string: round the top (its ends flush with the top's edges: it goes on behind), then down to the tag.
  const cord = (p: SkPath, round: boolean) => {
    c.drawPath(p, stroke(INK, small ? 2.6 : 2.1, round));
    c.drawPath(p, stroke(PRICE_TAG.string, small ? 1.1 : 0.9, round));
  };
  cord(line(sx, y0, sx + 0.5, y1), false);
  cord(curve([[sx + 0.5, y1], [sx + (hx - sx) * 0.62, y1 + (hy - y1) * 0.42], [hx, hy]]), true);
  at(c, hx, hy, 1, deg, (q) => {
    const w = small ? 5.3 : 4.2;
    const h = small ? 12.2 : 11;
    const cutX = small ? 2.5 : 2;
    const top = small ? -2.7 : -2.3;
    const tag = poly([-w, top + cutX * 1.1, -cutX, top, cutX, top, w, top + cutX * 1.1, w, top + h, -w, top + h]);
    lit(q, tag, PRICE_TAG.shade, PRICE_TAG.paper, -0.7, -0.8, small ? 1.9 : 1.2);
    q.drawPath(circle(0, 0, small ? 1.25 : 0.95), fill(INK));
    if (!small) q.drawPath(line(-1.9, top + h - 3.4, 1.9, top + h - 3.4), stroke(alpha(INK, 0.55), 1));
  });
}

/**
 * `art:moonpack-0` to `-3`: the Moon Pack at its four steps (`step` 0 nearly empty: a couple of
 * stones on the floor; 1 some: a row and a little more, well under the middle; 2 for sale: about
 * two thirds; 3 full to the top of the glass). Goods on a shelf: a small display case of
 * violet-night lacquer standing on its base, its glass front in a bright gold frame so the
 * Moonstones in it are seen, and a paper price tag on a string at every step. What is in it is the
 * Shop's until it is bought, so the case has no slot, no lock, no clasp, no keyhole and no lid: its
 * top is a flat, plain slab like its base (on a card one thin light runs along its whole upper
 * edge; nothing short lies on it, light or dark). Full is a full case and nothing else: every step
 * has the same outline, and nothing glows, sparkles or lies outside the glass at any of them.
 *
 * `small`: the form for a bar (about 30 pt and under): the same case in thicker ink, filling the
 * picture from edge to edge, with a larger pane, a few large stones and no fine fittings, so the
 * four steps are told apart at 13 pt (and up to 26): two small stones; one row; two rows; the pane
 * full. The tag is larger and lies over the case's upper right corner, cream on the dark lacquer:
 * a speck of paper that shows on the plum square and on the gold one alike. Because the case
 * fills its picture, the picture is drawn smaller than the top bar's square it sits in (icons.ts
 * `moonPackBarSize`: 13 pt in the 18 pt square, 17 pt in the 22 pt one), so the square's face
 * shows round it. A step that is no number draws step 0; one outside 0..3 the nearest.
 */
export function drawMoonPack(c: SkCanvas, step: number, o: { small?: boolean } = {}): void {
  const k = Math.max(0, Math.min(MOON_PACK_STEPS - 1, Math.round(Number.isFinite(step) ? step : 0)));
  const small = o.small === true;
  const w = small ? 2.2 : 1.5;
  const g = MOON_PACK_GLASS[small ? 'bar' : 'card'];
  const cx = g.cx;
  // Two low gold feet (a card's form only).
  if (!small) for (const x of [cx - 14.8, cx + 9.8]) lit(c, rrect(x, 19, 5, 2.8, 1.2), NIGHT.goldDeep, NIGHT.gold, 0, -0.9, 1.2);
  // The case: lacquer round the glass.
  const hw = small ? 18.8 : 16.2;
  lit(c, rrect(cx - hw, -17, hw * 2, 33.4, 1.2), CASE.deep, CASE.base, -1.3, -1.3, w);
  if (!small) c.drawPath(line(cx - hw + 1.6, -12.4, cx - hw + 1.6, 11), stroke(alpha(NIGHT.white, 0.3), 0.9));
  // The glass front in its gold frame.
  const b = small ? 1.9 : 2;
  lit(c, rrect(cx - g.x - b, g.top - b, g.x * 2 + b * 2, g.bottom - g.top + b * 2, 2.8), NIGHT.goldDeep, NIGHT.gold, 0, -1.1, small ? 0 : 1);
  if (!small) c.drawPath(line(cx - g.x + 0.4, g.top - b + 0.8, cx + g.x - 5, g.top - b + 0.8), stroke(alpha(NIGHT.goldLight, 0.95), 0.75));
  const pane = rrect(cx - g.x, g.top, g.x * 2, g.bottom - g.top, 1.4);
  c.drawPath(pane, fill(CASE_INSIDE));
  c.save();
  clip(c, pane);
  if (!small) c.drawPath(poly([cx - g.x, g.bottom, cx + g.x, g.bottom, cx + g.x - 3, g.bottom - 3.4, cx - g.x + 3, g.bottom - 3.4]), fill(CASE_FLOOR));
  // A couple of stones lie on the floor; from the second step they stand as a level: those further back fill it, the front ones stand before them.
  if (g.level[k] < g.bottom) c.drawRect({ x: cx - g.x, y: g.level[k], width: g.x * 2, height: g.bottom - g.level[k] + 1 }, fill(small ? alpha(MOONSTONE.mid, 0.8) : alpha(MOONSTONE.deep, 0.62)));
  // Plain stones: none wears a glint behind the glass, at any step.
  for (const [x, y, r] of g.stones[k]) at(c, x, y, 1, 0, (q) => drawMoonstone(q, r, { glow: 0, glint: false }));
  // The glass: the shade of the case's top along its upper edge, and slanted streaks of light, the same at every step.
  if (!small) c.drawRect({ x: cx - g.x, y: g.top, width: g.x * 2, height: 1.5 }, fill(alpha(INK, 0.35)));
  c.drawPath(poly([cx - g.x, g.top + 6, cx - g.x + 6.6, g.top, cx - g.x + 10.2, g.top, cx - g.x, g.top + 9.4]), fill(alpha(NIGHT.white, 0.2)));
  if (!small) c.drawPath(poly([cx - g.x, g.top + 11.8, cx - g.x + 13.2, g.top, cx - g.x + 14.6, g.top, cx - g.x, g.top + 13.2]), fill(alpha(NIGHT.white, 0.12)));
  c.restore();
  c.drawPath(pane, stroke(INK, small ? 1.5 : 1.1));
  // Its top and its base: two flat slabs a little wider than the case (a top that is one with the case: nothing to lift).
  const sw = small ? 20.7 : 18.4;
  const capTop = small ? -20.9 : -21;
  const capH = small ? 5.2 : 4.4;
  lit(c, rrect(cx - sw, capTop, sw * 2, capH, small ? 1.8 : 1.5), CASE.base, CASE.top, 0, -1.4, w);
  // The top is plain. On a card one thin light runs along its WHOLE upper edge, as down the left wall; a bar's
  // form has none. Never a short bar on it, light or dark: that is the shape of a slot.
  if (!small) c.drawPath(line(cx - sw + 2.4, capTop + w / 2 + 0.6, cx + sw - 2.4, capTop + w / 2 + 0.6), stroke(alpha(NIGHT.white, 0.3), 0.75));
  const baseTop = small ? 15.5 : 14.8;
  const baseH = small ? 5.4 : 4.8;
  lit(c, rrect(cx - sw - 0.2, baseTop, sw * 2 + 0.4, baseH, small ? 1.9 : 1.6), CASE.deep, CASE.base, 0, -1.5, w);
  if (!small) c.drawPath(line(cx - sw + 2.6, baseTop + baseH / 2 + 0.1, cx + sw - 2.6, baseTop + baseH / 2 + 0.1), stroke(NIGHT.gold, 0.9));
  // The price tag, tied round the end of the top: there at every step.
  if (small) priceTag(c, true, 15.8, -13.2, 11, cx + sw - 4.1, capTop, capTop + capH);
  else priceTag(c, false, 17.6, -10.2, 10, cx + sw - 2.6, capTop, capTop + capH);
}

// ---------------------------------------------------------------------------
// Coin pouches
// ---------------------------------------------------------------------------

const CLOTH = '#5A86C4';
const CLOTH_DEEP = NIGHT.silkDeep;
const CLOTH_LIGHT = '#86A9DE';

/** A coin lying flat (seen from the side, a little above): an ellipse with a rim. */
function flatCoin(c: SkCanvas, x: number, y: number, rx = 5.4): void {
  const ry = rx * 0.42;
  c.drawPath(oval(x, y + 1.4, rx, ry), fill(NIGHT.goldDeep));
  c.drawPath(oval(x, y + 1.4, rx, ry), stroke(INK, 1.1));
  c.drawPath(oval(x, y, rx, ry), fill(NIGHT.gold));
  c.drawPath(oval(x, y - 0.3, rx * 0.62, ry * 0.56), fill(NIGHT.goldLight));
  c.drawPath(oval(x, y, rx, ry), stroke(INK, 1.1));
}

/** The pouch's cloth body: a tied sack of half width `w`, its neck at (0, top), standing on y = base. */
function sack(c: SkCanvas, w: number, top: number, base: number): void {
  const m = (top + base) / 2;
  const body = blob([[-w * 0.3, top], [w * 0.3, top], [w * 0.92, m - 1], [w, base - 5], [w * 0.5, base], [-w * 0.5, base], [-w, base - 5], [-w * 0.92, m - 1]], 1);
  lit(c, body, CLOTH_DEEP, CLOTH, -1.6, -1.4, 0);
  c.save();
  clip(c, body);
  c.drawPath(oval(-w * 0.36, m - 2, w * 0.26, (base - top) * 0.2), fill(alpha(CLOTH_LIGHT, 0.8)));
  // A lantern stamped on the cloth, as on the coins.
  c.drawPath(oval(0, m + 3, w * 0.2, w * 0.25), stroke(alpha(NIGHT.silkLight, 0.9), 1.3));
  c.restore();
  c.drawPath(body, stroke(INK, 1.5));
}

/** The gathered neck and its brass cord with two ends. */
function neckTie(c: SkCanvas, y: number, w: number): void {
  const ruff = blob([[-w, y - 4.6], [-w * 0.3, y - 6.4], [w * 0.3, y - 6.4], [w, y - 4.6], [w * 0.8, y], [-w * 0.8, y]], 1);
  lit(c, ruff, CLOTH_DEEP, CLOTH_LIGHT, 0, -1.2, 1.3);
  c.drawPath(line(-w * 0.86, y + 0.4, w * 0.86, y + 0.4), stroke(INK, 3.2));
  c.drawPath(line(-w * 0.86, y + 0.4, w * 0.86, y + 0.4), stroke(NIGHT.brassLight, 1.6));
  for (const s of [-1, 1]) {
    c.drawPath(curve([[s * w * 0.5, y + 0.6], [s * (w + 2.4), y + 3.4], [s * (w + 1.4), y + 8]]), stroke(INK, 2.6));
    c.drawPath(curve([[s * w * 0.5, y + 0.6], [s * (w + 2.4), y + 3.4], [s * (w + 1.4), y + 8]]), stroke(NIGHT.brassLight, 1.2));
  }
}

/** `art:pouch-1`: a small tied pouch, one coin beside it. */
export function drawPouchSmall(c: SkCanvas): void {
  sack(c, 12.5, -6, 17.5);
  neckTie(c, -5.4, 5.6);
  at(c, 15, 12.5, 1, 0, (q) => drawCoin(q, 6.2));
}

/** `art:pouch-2`: a full pouch, its mouth open on a heap of coins, two more at its foot. */
export function drawPouchFull(c: SkCanvas): void {
  glow(c, 0, -10, 15, NIGHT.amber, 0.4);
  for (const [x, y] of [[-6, -13.5], [6.4, -14], [0, -17.5]] as const) at(c, x, y, 1, 0, (q) => drawCoin(q, 5.8));
  sack(c, 16, -9.5, 19);
  // The open mouth: a rolled rim of cloth over the coins' feet.
  const rim = blob([[-9.4, -11], [0, -8], [9.4, -11], [8.6, -6.4], [0, -3.8], [-8.6, -6.4]], 1);
  lit(c, rim, CLOTH_DEEP, CLOTH_LIGHT, 0, -1.2, 1.4);
  flatCoin(c, -15.5, 18.6, 5.6);
  at(c, 16.5, 14.5, 1, 0, (q) => drawCoin(q, 6));
}

/** `art:pouch-3`: an overflowing sack: coins pouring over its rim, a stack and loose ones beside it. */
export function drawPouchHeap(c: SkCanvas): void {
  glow(c, -2, -8, 21, NIGHT.amber, 0.5);
  for (const [x, y, r] of [[-12, -11.5, 5.6], [-1, -17, 6.2], [9, -13.5, 5.8], [-5.6, -10.5, 6], [4, -9, 6]] as const) at(c, x, y, 1, 0, (q) => drawCoin(q, r));
  sack(c, 17.5, -7.5, 19.5);
  const rim = blob([[-11.4, -9], [0, -5.6], [11.4, -9], [10.4, -3.8], [0, -0.8], [-10.4, -3.8]], 1);
  lit(c, rim, CLOTH_DEEP, CLOTH_LIGHT, 0, -1.2, 1.4);
  // The spill: one coin tipping over the rim, a stack of three, two loose.
  at(c, 13.6, -3.4, 1, 0, (q) => drawCoin(q, 5.6));
  for (const dy of [0, -3.2, -6.4]) flatCoin(c, 17.6, 18.4 + dy, 5.6);
  flatCoin(c, -17, 18.8, 5.4);
  at(c, -15.6, 9.6, 1, 0, (q) => drawCoin(q, 5.4));
  sparkle(c, 19.5, -18.5, 3.2, NIGHT.white);
  sparkle(c, -20, -6, 2.2, NIGHT.amberPale);
}

// ---------------------------------------------------------------------------
// The one-time pack, the Master's Seal, the bundle
// ---------------------------------------------------------------------------

/** A paper cord's bow at (x, y): two loops and two ends in `color`. */
function bow(c: SkCanvas, x: number, y: number, s: number, color: string): void {
  at(c, x, y, s, 0, (q) => {
    for (const sg of [-1, 1]) {
      const loop = blob([[0, 0], [sg * 5.6, -4.4], [sg * 8.4, -0.6], [sg * 5, 2.6]], 1);
      lit(q, loop, shade(color, -0.25), color, 0, -0.8, 1.2);
      q.drawPath(curve([[sg * 1, 1], [sg * 3.6, 5.4], [sg * 5.6, 8]]), stroke(INK, 3));
      q.drawPath(curve([[sg * 1, 1], [sg * 3.6, 5.4], [sg * 5.6, 8]]), stroke(color, 1.6));
    }
    shape(q, circle(0, 0, 2.3), shade(color, 0.2), 1.1);
  });
}

/** `art:welcome`: the Opening Night Pack: a paper parcel tied with cord, a lit lantern behind it, Moonstones at its foot, a Lucky Spark over it. */
export function drawWelcomePack(c: SkCanvas): void {
  glow(c, -13, -11, 17, NIGHT.amber, 0.55);
  at(c, -13.4, -12, 1, 0, (q) => drawLantern(q, 6.6, { look: 'lit', cord: 2.4, glow: 0.7, tassel: false }));
  // The parcel: a box and its lid in rice paper, a cord both ways, a bow.
  const box = rrect(-12.6, 0.6, 28, 18.6, 2.2);
  lit(c, box, NIGHT.paperShade, NIGHT.paper, -1.4, 0, 0);
  c.drawPath(rrect(-0.6, 0.6, 4.4, 18.6, 0), fill(NIGHT.amber));
  for (const x of [-0.6, 3.8]) c.drawPath(line(x, 1, x, 19), stroke(alpha(INK, 0.55), 0.8));
  c.drawPath(box, stroke(INK, 1.5));
  const lid = rrect(-14.4, -5.4, 31.6, 7.4, 2.2);
  lit(c, lid, NIGHT.paper, NIGHT.paperLight, 0, -1.6, 0);
  c.drawPath(rrect(-0.6, -5.4, 4.4, 7.4, 0), fill(NIGHT.amberSoft));
  for (const x of [-0.6, 3.8]) c.drawPath(line(x, -5, x, 1.6), stroke(alpha(INK, 0.55), 0.8));
  c.drawPath(lid, stroke(INK, 1.5));
  bow(c, 1.6, -6.4, 1, NIGHT.amber);
  // What is inside, shown outside: Moonstones at its foot, a Lucky Spark above.
  at(c, -14.6, 14.4, 1, 0, (q) => drawMoonstone(q, 6.2, { glow: 0.7 }));
  at(c, -6.4, 18.2, 1, 0, (q) => drawMoonstone(q, 4.4, { glow: 0, glint: false }));
  at(c, 16, -14.6, 1, 0, (q) => drawLuckySpark(q, 7.6));
}

/** A gold seal: a rosette of `n` scallops with a lantern pressed in its middle, radius r, centred. */
function rosette(c: SkCanvas, r: number, n = 12): void {
  const b = builder();
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2;
    const a1 = ((i + 1) / n) * Math.PI * 2;
    const am = (a0 + a1) / 2;
    if (i === 0) b.moveTo(Math.cos(a0) * r * 0.86, Math.sin(a0) * r * 0.86);
    b.quadTo(Math.cos(am) * r * 1.14, Math.sin(am) * r * 1.14, Math.cos(a1) * r * 0.86, Math.sin(a1) * r * 0.86);
  }
  b.close();
  const p = b.build();
  c.drawPath(p, fill(NIGHT.gold));
  c.save();
  clip(c, p);
  c.drawPath(circle(r * 0.2, r * 0.3, r), fill(alpha(NIGHT.goldDeep, 0.55)));
  c.restore();
  c.drawPath(p, stroke(INK, Math.max(1, r * 0.16)));
  c.drawPath(circle(0, 0, r * 0.62), fill(NIGHT.goldLight));
  c.drawPath(circle(0, 0, r * 0.62), stroke(NIGHT.goldDeep, Math.max(0.6, r * 0.09)));
  c.drawPath(oval(0, 0, r * 0.22, r * 0.28), fill(NIGHT.goldDeep));
  for (const y of [-r * 0.38, r * 0.38]) c.drawPath(line(-r * 0.15, y, r * 0.15, y), stroke(NIGHT.goldDeep, r * 0.1));
  c.drawPath(arc(0, 0, r * 0.76, 205, 55), stroke(alpha(NIGHT.white, 0.85), Math.max(0.5, r * 0.1)));
}

/** The two ribbon tails under a seal at (0, 0), in the kit's red (a small accent). */
function tails(c: SkCanvas, r: number): void {
  for (const sg of [-1, 1]) {
    const t = poly([sg * r * 0.1, r * 0.3, sg * r * 0.95, r * 0.5, sg * r * 1.2, r * 1.75, sg * r * 0.72, r * 1.45, sg * r * 0.4, r * 1.85]);
    lit(c, t, NIGHT.redDeep, NIGHT.red, sg * -0.6, -0.6, Math.max(1, r * 0.14));
  }
}

/** `art:seal`: the Master's Seal: the seal stamp by its wooden handle, and the gold seal it leaves, with its ribbon. */
export function drawSeal(c: SkCanvas): void {
  // The stamp, leaning: a turned handle, a brass collar, the die.
  at(c, -7.6, -5.4, 1, -16, (q) => {
    const handle = builder().moveTo(-2.6, -3).lineTo(-3.4, -9).cubicTo(-8, -11.4, -7.4, -19.4, 0, -19.4).cubicTo(7.4, -19.4, 8, -11.4, 3.4, -9).lineTo(2.6, -3).close().build();
    lit(q, handle, NIGHT.woodDeep, NIGHT.woodLight, -1.4, -1.2, 1.5);
    q.drawPath(arc(0, -14, 4.4, 205, 60), stroke(alpha(NIGHT.white, 0.5), 1.2));
    lit(q, rrect(-4.6, -4.4, 9.2, 3.6, 1.4), NIGHT.brassDeep, NIGHT.brassLight, 0, -1, 1.3);
    const die = builder().moveTo(-6, -1.2).lineTo(6, -1.2).lineTo(9.6, 8).lineTo(-9.6, 8).close().build();
    lit(q, die, NIGHT.brassDeep, NIGHT.brass, -1.4, -1, 1.5);
    lit(q, rrect(-10.8, 7, 21.6, 4.2, 1.6), '#8E2C28', NIGHT.red, 0, -1.2, 1.3);
  });
  // The seal it leaves.
  glow(c, 8.4, 6.4, 15, NIGHT.amber, 0.45);
  at(c, 8.4, 6.4, 1, 0, (q) => {
    tails(q, 8.6);
    rosette(q, 9.6);
  });
  sparkle(c, 19, -8.6, 3, NIGHT.white);
}

/** `art:bundle`: the Night Owl Bundle: a blue silk awning over a crescent moon, the quiet-evening disc and the gold seal, all on one cord. */
export function drawBundle(c: SkCanvas): void {
  glow(c, 0, 4, 22, NIGHT.moon, 0.35);
  // Late Hours: the crescent moon with its small lit lantern.
  c.drawPath(circle(-10.4, 1, 8.6), fill(NIGHT.moon));
  c.drawPath(circle(-10.4, 1, 8.6), stroke(INK, 1.5));
  c.drawPath(circle(-6.4, -1.8, 7.4), fill(NIGHT.indigo));
  c.drawPath(arc(-6.4, -1.8, 7.4, 118, 148), stroke(INK, 1.3));
  at(c, -4.6, 3.4, 1, 0, (q) => drawLantern(q, 3.2, { look: 'lit', glow: 0.5, tassel: false }));
  // Quiet Evening: the night disc, its moon and stars.
  c.drawPath(circle(11.4, 1.6, 8.8), fill(NIGHT.indigoMid));
  c.drawPath(circle(11.4, 1.6, 8.8), stroke(NIGHT.brassLight, 1.3));
  c.drawPath(circle(11.4, 1.6, 9.6), stroke(INK, 1.4));
  c.drawPath(circle(9.8, 0, 3.8), fill(NIGHT.moon));
  c.drawPath(circle(11.6, -1.2, 3.3), fill(NIGHT.indigoMid));
  for (const [x, y] of [[15.4, -2.6], [16, 4.2], [7.6, 6.2]] as const) c.drawPath(circle(x, y, 0.8), fill(NIGHT.white));
  // The cord that ties them, the Master's Seal as its clasp.
  c.drawPath(curve([[-19.6, 9.4], [-8, 13.4], [0, 13.8], [8, 13.4], [20.6, 9.8]]), stroke(INK, 3.4));
  c.drawPath(curve([[-19.6, 9.4], [-8, 13.4], [0, 13.8], [8, 13.4], [20.6, 9.8]]), stroke(NIGHT.amber, 1.8));
  at(c, 0.4, 13, 1, 0, (q) => {
    tails(q, 5.4);
    rosette(q, 6.8, 10);
  });
  // Blue Silk Awnings: the awning over them all, moon-white scallops along its edge.
  const top = -21;
  const edge = -11.6;
  const cloth = builder().moveTo(-17.6, top).lineTo(17.6, top).lineTo(21.6, edge).lineTo(-21.6, edge).close().build();
  c.drawPath(cloth, fill(NIGHT.silk));
  c.save();
  clip(c, cloth);
  for (let x = -30; x < 30; x += 9) c.drawPath(poly([x, top, x + 3.6, top, x + 9, edge, x + 5.4, edge]), fill(alpha('#9DB0EA', 0.32)));
  c.drawPath(circle(0, top + 4.8, 2.6), fill(NIGHT.moon));
  c.drawPath(circle(1.2, top + 4, 2.2), fill(NIGHT.silk));
  c.restore();
  c.drawPath(cloth, stroke(INK, 1.5));
  const sc = builder().moveTo(-21.6, edge);
  for (let i = 0; i < 6; i++) sc.quadTo(-21.6 + 7.2 * (i + 0.5), edge + 7.4, -21.6 + 7.2 * (i + 1), edge);
  sc.close();
  c.drawPath(sc.build(), fill(NIGHT.moon));
  c.drawPath(sc.build(), stroke(INK, 1.3));
  c.drawPath(line(-16.6, top, 16.6, top), stroke(INK, 3.4));
  c.drawPath(line(-16.6, top, 16.6, top), stroke(NIGHT.brassLight, 1.7));
}

// ---------------------------------------------------------------------------
// The daily gift, the video mark, the cog
// ---------------------------------------------------------------------------

/** `art:daily`: the daily gift: a small wrapped box under a paper calendar leaf with a lantern on it. */
export function drawDailyGift(c: SkCanvas): void {
  // The calendar leaf, hung on two rings, a little askew.
  at(c, -3.6, -6.6, 1, -7, (q) => {
    q.drawPath(rrect(-13 + 1, -13 + 1.6, 26, 27, 2.6), fill(alpha(INK, 0.45)));
    const leaf = rrect(-13, -13, 26, 27, 2.6);
    q.drawPath(leaf, fill(NIGHT.paperLight));
    q.save();
    clip(q, leaf);
    q.drawRect({ x: -13, y: -13, width: 26, height: 7.4 }, fill(NIGHT.amber));
    q.drawRect({ x: -13, y: 10, width: 26, height: 4 }, fill(alpha(NIGHT.paperShade, 0.8)));
    q.restore();
    q.drawPath(line(-13, -5.6, 13, -5.6), stroke(INK, 1.1));
    q.drawPath(leaf, stroke(INK, 1.5));
    for (const x of [-6.6, 6.6]) {
      q.drawPath(line(x, -16.4, x, -9.6), stroke(INK, 3.2));
      q.drawPath(line(x, -16.4, x, -9.6), stroke(NIGHT.brassLight, 1.5));
    }
    at(q, 0, 2.6, 1, 0, (z) => drawLantern(z, 4.4, { look: 'lit', glow: 0, tassel: false }));
  });
  // The gift: a small box in the street's teal, an amber cord and bow.
  const box = rrect(-1.6, 5.6, 21.6, 14.6, 2.2);
  lit(c, box, NIGHT.tealDeep, NIGHT.tealLift, -1.2, 0, 0);
  c.drawPath(rrect(7.4, 5.6, 3.8, 14.6, 0), fill(NIGHT.amber));
  c.drawPath(box, stroke(INK, 1.5));
  const lid = rrect(-3.2, 1.4, 24.8, 6, 2);
  lit(c, lid, NIGHT.teal, '#2A6E76', 0, -1.4, 0);
  c.drawPath(rrect(7.4, 1.4, 3.8, 6, 0), fill(NIGHT.amberSoft));
  c.drawPath(lid, stroke(INK, 1.5));
  bow(c, 9.3, 0.6, 0.86, NIGHT.amber);
  sparkle(c, 20.4, -6.6, 2.8, NIGHT.white);
}

/** `art:video`: a rewarded video: a lit paper screen on its wooden rails with a play triangle. */
export function drawVideoMark(c: SkCanvas): void {
  glow(c, 0, 0, 23, NIGHT.amber, 0.3);
  const screen = rrect(-18, -12.4, 36, 24.8, 3);
  c.drawPath(screen, fill(NIGHT.paperLight));
  c.save();
  clip(c, screen);
  glow(c, 0, 0, 20, NIGHT.amberPale, 0.9);
  for (const x of [-9, 9]) c.drawPath(line(x, -13, x, 13), stroke(alpha(NIGHT.paperEdge, 0.5), 0.8));
  c.restore();
  c.drawPath(screen, stroke(INK, 1.5));
  for (const y of [-15.4, 11.2]) lit(c, rrect(-20.6, y, 41.2, 4.4, 2), NIGHT.woodDeep, NIGHT.woodLight, 0, -1.3, 1.4);
  for (const x of [-20.6, 20.6]) for (const y of [-13.2, 13.4]) shape(c, circle(x, y, 1.9), NIGHT.brassLight, 1);
  const play = builder().moveTo(-5, -7.4).lineTo(8.2, 0).lineTo(-5, 7.4).close().build();
  c.drawPath(play, stroke(INK, 4));
  c.drawPath(play, fill(NIGHT.indigo));
  c.drawPath(play, stroke(NIGHT.indigo, 1.6));
}

/** `art:cog`: settings: a paper-pale cog of eight teeth in an ink edge. */
export function drawCog(c: SkCanvas): void {
  const b = builder();
  const n = 8;
  const R = 19;
  const r = 14.4;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const w = (Math.PI * 2) / n;
    const pts: [number, number][] = [
      [a - w * 0.28, r],
      [a - w * 0.18, R],
      [a + w * 0.18, R],
      [a + w * 0.28, r],
    ];
    pts.forEach(([ang, q], j) => {
      const x = Math.cos(ang) * q;
      const y = Math.sin(ang) * q;
      if (i === 0 && j === 0) b.moveTo(x, y);
      else b.lineTo(x, y);
    });
  }
  b.close();
  const gear = b.build();
  c.save();
  c.translate(0.9, 1.5);
  c.drawPath(gear, fill(alpha(INK, 0.45)));
  c.restore();
  c.drawPath(gear, fill(NIGHT.paperLight));
  c.save();
  clip(c, gear);
  c.drawPath(circle(3, 6, 17), fill(alpha(NIGHT.paperShade, 0.85)));
  c.drawPath(circle(-2, -3, 12.6), fill(NIGHT.paperLight));
  c.restore();
  c.drawPath(gear, stroke(INK, 1.9));
  c.drawPath(circle(0, 0, 5.8), fill(NIGHT.indigoDeep));
  c.drawPath(circle(0, 0, 5.8), stroke(INK, 1.7));
  c.drawPath(circle(0, 0, 9.6), stroke(alpha(NIGHT.paperEdge, 0.7), 0.9));
}
