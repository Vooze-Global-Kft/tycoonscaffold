/**
 * The Loyalty Card's drawings: the card itself (paper, two rows of marks, a lantern printed in its
 * corner), its paid companion the Moon Card (the same card in night blue and plum with a crescent
 * moon, one Moonstone and a fine gold edge), one mark (the red seal a paid ticket leaves on the
 * card) and the small padlock of a reward side that is locked.
 *
 * The two cards are centred on the origin of a 48 pt square (half size 24); the mark takes a radius
 * and the lock a side. The cards and the Moon Pack (shop.draw.ts) have a `small` form for the bars
 * (about 30 pt and under): thicker ink and fewer details. icons.ts picks it by the size asked for.
 * What a card is called comes from game.json and strings.ts: this file holds shapes only. Pure Skia.
 */
import { PathOp, Skia, type SkCanvas, type SkPath } from '@shopify/react-native-skia';
import { drawLantern } from './lantern.draw';
import { NIGHT, alpha } from './palette';
import { INK, arc, at, blob, builder, circle, clip, curve, fill, glow, line, linearPaint, lit, oval, rrect, sparkle, stroke } from './pen';
import { drawMoonstone } from './shop.draw';

/** `a` with `b` cut out of it (`a` itself if the path operation fails). */
function cut(a: SkPath, b: SkPath): SkPath {
  return Skia.Path.MakeFromOp(a, b, PathOp.Difference) ?? a;
}

// ---------------------------------------------------------------------------
// The two cards
// ---------------------------------------------------------------------------

/** Both cards: 38 x 28.5 pt with rounded corners, lying a little askew, a shadow under them. */
const CARD_W = 38;
const CARD_H = 28.5;
const CARD_R = 4.2;
const CARD_TILT = -7;

function cardPath(): SkPath {
  return rrect(-CARD_W / 2, -CARD_H / 2, CARD_W, CARD_H, CARD_R);
}

/** Draws `draw` in the card's own frame (centred, askew) over the card's shadow. */
function onCard(c: SkCanvas, draw: (q: SkCanvas, card: SkPath) => void): void {
  at(c, -0.4, -0.4, 1, CARD_TILT, (q) => {
    const card = cardPath();
    q.save();
    q.translate(1.1, 1.8);
    q.drawPath(card, fill(alpha(INK, 0.45)));
    q.restore();
    draw(q, card);
  });
}

/** How far each mark made on the card sits off its place: a hand presses them. */
const MARK_OFF: readonly (readonly [number, number])[] = [[0.2, -0.2], [-0.3, 0.2], [0.1, 0.3], [-0.2, -0.1], [0.3, 0.1]];

/**
 * `art:loyalty`: the Loyalty Card: a paper card with rounded corners, a tiny lantern printed in its
 * corner beside the lines of its name, and two rows of round marks: four in a row, of which five
 * are made (red seals) and three still empty rings.
 *
 * `small`: the form for a bar chip (about 30 pt and under): thicker ink, one line for the name, and
 * three larger marks in a row (four made, two empty), so it reads as "a card with marks" at 18 pt.
 */
export function drawLoyaltyCard(c: SkCanvas, o: { small?: boolean } = {}): void {
  const small = o.small === true;
  onCard(c, (q, card) => {
    q.drawPath(card, fill(NIGHT.paperLight));
    q.save();
    clip(q, card);
    q.drawRect({ x: -20, y: 10.4, width: 40, height: 5 }, fill(alpha(NIGHT.paperShade, 0.7)));
    q.restore();
    // Printed in its corner: a tiny lantern, and the card's name as lines.
    at(q, -13.2, -8.4, 1, 0, (z) => drawLantern(z, small ? 2.9 : 2.6, { look: 'lit', glow: 0, tassel: false }));
    if (small) {
      q.drawPath(rrect(-7.6, -9.8, 17, 2.6, 1.3), fill(alpha(NIGHT.paperEdge, 0.7)));
    } else {
      q.drawPath(rrect(-7.6, -11.2, 17.6, 1.9, 0.95), fill(alpha(NIGHT.paperEdge, 0.8)));
      q.drawPath(rrect(-7.6, -7.6, 10.4, 1.7, 0.85), fill(alpha(NIGHT.paperEdge, 0.55)));
    }
    // Two rows of marks; the first ones are made.
    const cols = small ? 3 : 4;
    const r = small ? 4 : 3.3;
    const pitch = small ? 11.4 : 8.7;
    const made = small ? 4 : 5;
    let i = 0;
    for (const y of small ? [-0.6, 8.2] : [-0.4, 8.1])
      for (let k = 0; k < cols; k++, i++) {
        const x = (k - (cols - 1) / 2) * pitch;
        if (i < made) {
          const [dx, dy] = MARK_OFF[i];
          lit(q, circle(x + dx, y + dy, r), NIGHT.redDeep, NIGHT.red, -0.5, -0.6, 0);
        } else {
          q.drawPath(circle(x, y, r - 0.5), stroke(alpha(NIGHT.paperEdge, 0.95), small ? 1.5 : 1.1));
        }
      }
    q.drawPath(card, stroke(INK, small ? 2.3 : 1.5));
  });
}

/** The Moon Card's plum, under its night blue (the palette's blue silk). */
const PLUM = '#6A3FB0';
const PLUM_DEEP = '#43237F';

/**
 * `art:mooncard`: the Moon Card, the Loyalty Card's paid companion: the same card in deep night
 * blue running to plum, a crescent moon and one Moonstone on it, a few stars, a fine gold edge
 * inside its ink outline.
 *
 * `small`: the form for 30 pt and under: thicker ink and gold, no stars, one glint.
 */
export function drawMoonCard(c: SkCanvas, o: { small?: boolean } = {}): void {
  const small = o.small === true;
  onCard(c, (q, card) => {
    q.drawPath(card, linearPaint(-19, -14, 19, 14, [NIGHT.silkDeep, NIGHT.silk, PLUM_DEEP, PLUM], [0, 0.42, 0.72, 1]));
    q.save();
    clip(q, card);
    if (!small) for (const [x, y, s] of [[4.6, -9.6, 0.8], [13.4, -6.4, 0.65], [-15.4, 8.6, 0.7], [0.6, 10.4, 0.6], [15.6, -11, 0.5]] as const) q.drawPath(circle(x, y, s), fill(alpha(NIGHT.white, 0.9)));
    glow(q, -7.2, -1.2, 13, NIGHT.moon, 0.32);
    q.restore();
    // The fine gold edge, a glint in its corner.
    q.drawPath(rrect(-CARD_W / 2 + 1.7, -CARD_H / 2 + 1.7, CARD_W - 3.4, CARD_H - 3.4, CARD_R - 1.3), stroke(NIGHT.gold, small ? 1.9 : 1.3));
    if (!small) q.drawPath(arc(-CARD_W / 2 + 6, -CARD_H / 2 + 6, 4.3, 180, 90), stroke(alpha(NIGHT.white, 0.8), 0.8));
    q.drawPath(card, stroke(INK, small ? 2.3 : 1.5));
    // The crescent.
    const moon = cut(circle(-7.4, -0.8, 8), circle(-3.6, -3.2, 6.9));
    q.drawPath(moon, fill(NIGHT.moon));
    q.drawPath(moon, stroke(INK, small ? 1.3 : 1));
    // One Moonstone.
    at(q, 9.4, 4.4, 1, 0, (z) => drawMoonstone(z, small ? 6 : 5.6, { glow: 0.6, glint: !small }));
    if (small) sparkle(q, 13, -7.6, 2.6, NIGHT.white);
  });
}

// ---------------------------------------------------------------------------
// One mark, and the lock
// ---------------------------------------------------------------------------

/** The seal's edge, as a hand presses it: twelve radii round the circle, none quite the same. */
const SEAL_EDGE = [1, 0.955, 1.02, 0.985, 1.035, 0.965, 1, 1.03, 0.97, 1.015, 0.95, 1.02] as const;

/**
 * `art:mark`: one mark, centred, radius r: the round red seal a paid ticket leaves on the Loyalty
 * Card, as a hand presses it: a little askew, its edge uneven and nicked where the paper did not
 * take the ink, the ink thicker along one side, and a lantern (body, caps, cord and tassel) cut
 * out of it in the paper's colour. No ink outline: it is an impression, not a button, and never
 * the badge dot (a red dot in a white rim). Made for 14 to 20 pt.
 */
export function drawMark(c: SkCanvas, r = 8): void {
  at(c, 0, 0, 1, -12, (q) => {
    const edge = SEAL_EDGE.map((k, i): [number, number] => {
      const a = (i / SEAL_EDGE.length) * Math.PI * 2;
      return [Math.cos(a) * r * k, Math.sin(a) * r * k];
    });
    const nicks = builder()
      .addCircle(r * 0.86, r * 0.6, r * 0.11)
      .addCircle(-r * 0.97, r * 0.36, r * 0.08)
      .build();
    const seal = cut(blob(edge, 1), nicks);
    q.drawPath(seal, fill(NIGHT.red));
    q.save();
    clip(q, seal);
    // The ink lies thicker along the side the seal came down on first.
    q.drawPath(circle(-r * 0.1, -r * 0.12, r), stroke(alpha(NIGHT.redDeep, 0.6), r * 0.16));
    q.restore();
    // The lantern cut into the seal: the paper shows through.
    const paper = NIGHT.paperLight;
    q.drawPath(oval(0, 0, r * 0.42, r * 0.37), fill(paper));
    for (const y of [-r * 0.5, r * 0.5]) q.drawPath(line(-r * 0.19, y, r * 0.19, y), stroke(paper, r * 0.14, false));
    q.drawPath(line(0, -r * 0.57, 0, -r * 0.74), stroke(paper, r * 0.09));
    q.drawPath(line(0, r * 0.57, 0, r * 0.76), stroke(paper, r * 0.11));
    for (const s of [-1, 1]) q.drawPath(curve([[s * r * 0.13, -r * 0.33], [s * r * 0.22, 0], [s * r * 0.13, r * 0.33]]), stroke(alpha(NIGHT.red, 0.85), r * 0.055));
  });
}

/**
 * `art:lock`: a small padlock, centred in a square of side s: a brass body with its keyhole under a
 * steel shackle, in a firm ink edge. Very simple: it is read at 12 to 16 pt on a reward's locked side.
 */
export function drawLock(c: SkCanvas, s = 24): void {
  at(c, 0, 0, s / 24, 0, (q) => {
    const shackle = builder().moveTo(-4.9, 0.4).lineTo(-4.9, -3.4).cubicTo(-4.9, -10, 4.9, -10, 4.9, -3.4).lineTo(4.9, 0.4).build();
    q.drawPath(shackle, stroke(INK, 5.2, false));
    q.drawPath(shackle, stroke(NIGHT.stone, 2.4, false));
    q.drawPath(builder().moveTo(-4.9, -3.4).cubicTo(-4.9, -8.6, 1, -9.4, 2.4, -7.6).build(), stroke(alpha(NIGHT.stoneLight, 0.95), 0.9));
    const body = rrect(-7.8, -1.4, 15.6, 11.8, 2.8);
    lit(q, body, NIGHT.brassDeep, NIGHT.brass, 0, -1.3, 0);
    q.save();
    clip(q, body);
    q.drawRect({ x: -8, y: -1.4, width: 16, height: 3.2 }, fill(NIGHT.brassLight));
    q.restore();
    q.drawPath(body, stroke(INK, 1.5));
    q.drawPath(circle(0, 3.6, 1.7), fill(INK));
    q.drawPath(line(0, 4, 0, 7), stroke(INK, 1.5));
  });
}
