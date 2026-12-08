/**
 * Contact sheets of Lantern Row's art kit (src/ui/merge/art), drawn in Node, plus the two
 * measurements the kit is judged on (spec 4.6, 10.1 item 11).
 *
 *   npx tsx scripts/art/merge-sheets.ts [outDir] [only...]
 *
 * Writes (outDir default $MERGE_ART_OUT or ./scripts/art/out-merge; keep PNGs out of the repository):
 * - goods-47.png, goods-51.png and their -grey twins: each chain's eight tiers in a row on the real
 *   board at 47 and 51 pt cells (3 px a point), and goods-47-nopip-grey.png (tiers told apart
 *   without the pip);
 * - one PNG per gallery section, colour and -grey;
 * - mock-375.png (375 x 667) and mock-390.png (390 x 844): the main screen from the kit, with -grey;
 * - atlas-items.png, atlas-animals.png, atlas-stalls.png, atlas-stallsTall.png, atlas-fx.png;
 * - real-street.png (the tall street as a 390 pt phone shows it: six tall fronts at 60 pt with their
 *   minders, four customers at 1.35 times their box holding tickets of one to three rows),
 *   real-busts.png (each customer calm and happy at 72 and 58 pt) and real-icons.png (the shop's
 *   icons at 18, 24, 30 and 48 pt on the bar's dark and on a panel's lighter indigo): true size,
 *   3 px a point, what a phone shows;
 * - round2-96.png, round2-small.png and round2-places.png (`round2`): the icons of the second round
 *   (the wagonload, the Moon Pack at its four steps, the Loyalty Card, the Moon Card, one mark, the
 *   lock): each at 96 pt on the Shop's dark blue; each at its small size, 3 px a point (the Moon
 *   Pack's four steps on the gold and the plum of its square, at the 13 and 17 pt it is drawn at in
 *   the top bar and at 18 and 22 pt; the others beside art:moonstone and art:stones-5 at their own
 *   size on the bar's dark and the Shop's blue); and in their places (the Moonstones' pill of both
 *   top bars with its plus and, for sale, with the Moon Pack on gold at 13 pt in the 18 pt square
 *   and at 17 pt in the 22 pt one, those two squares enlarged, and what is never done: the picture
 *   at the square's own size; the Moon Pack's four steps in squares of 18, 22 and 26 pt, plum and
 *   gold, the picture 5 pt under the square's side; at 100 pt on the Shop's card faces and at 46 pt
 *   on its row; the Loyalty Card in its chip, marking on the night face and with rewards waiting
 *   on jade under the kit's badge; the mark on paper, the bar, the chip's two faces and the Shop
 *   tile's gold; the lock on a reward's row; the wagon on the card faces beside the cart);
 * - measure.json and the console: the red share of both mock screens (must be under 10 %), and for
 *   each chain the greyscale distance between neighbouring tiers at 47 pt (with and without pips).
 */
import fs from 'node:fs';
import path from 'node:path';
import type { SkCanvas } from '@shopify/react-native-skia';
import { headless } from './headless';

headless(async (H) => {
  /* eslint-disable @typescript-eslint/no-require-imports */
  const G = require('../../src/ui/merge/art/gallery.draw') as typeof import('../../src/ui/merge/art/gallery.draw');
  const M = require('../../src/ui/merge/art/mock.draw') as typeof import('../../src/ui/merge/art/mock.draw');
  const A = require('../../src/ui/merge/art/atlas') as typeof import('../../src/ui/merge/art/atlas');
  const goods = require('../../src/ui/merge/art/goods.draw') as typeof import('../../src/ui/merge/art/goods.draw');
  const pen = require('../../src/ui/merge/art/pen') as typeof import('../../src/ui/merge/art/pen');
  const street = require('../../src/ui/merge/art/street.draw') as typeof import('../../src/ui/merge/art/street.draw');
  const meas = require('../../src/ui/merge/art/measure') as typeof import('../../src/ui/merge/art/measure');
  const { NIGHT, CHAIN_IDS, CUSTOMER_SPECIES, alpha } = require('../../src/ui/merge/art/palette') as typeof import('../../src/ui/merge/art/palette');
  const pop = require('../../src/ui/merge/pop/tokens') as typeof import('../../src/ui/merge/pop/tokens');
  const animals = require('../../src/ui/merge/art/animals.draw') as typeof import('../../src/ui/merge/art/animals.draw');
  const gear = require('../../src/ui/merge/art/gear.draw') as typeof import('../../src/ui/merge/art/gear.draw');
  const icons = require('../../src/ui/merge/art/icons') as typeof import('../../src/ui/merge/art/icons');
  const letters = require('../../src/ui/merge/art/letters') as typeof import('../../src/ui/merge/art/letters');
  /* eslint-enable @typescript-eslint/no-require-imports */
  const out = process.argv[2] ?? process.env.MERGE_ART_OUT ?? path.join(__dirname, 'out-merge');
  const only = process.argv.slice(3);
  const want = (id: string) => !only.length || only.includes(id);
  fs.mkdirSync(out, { recursive: true });
  const t0 = Date.now();
  const report: Record<string, unknown> = {};
  /** The Moon Pack's four pictures, by the rules' step. */
  const MOON_PACK = [0, 1, 2, 3].map((k) => icons.moonPackIcon(k));
  /** The icons of the second round (market-round2.md). */
  const ROUND2 = ['art:stones-6', ...MOON_PACK, 'art:loyalty', 'art:mooncard', 'art:mark', 'art:lock'];
  /**
   * What the sheet of small sizes shows, a cell each: a caption, the size in points, the icons side
   * by side (the Moon Pack's four steps; any other icon beside the Moonstone and the cart at that
   * size), and whether the cell's two grounds are the squares' gold and plum (the Moon Pack's, in
   * the top bar) instead of the bar's dark and the Shop's dark blue. The Moon Pack is in the top
   * bar at 13 pt (the 18 pt square) and at 17 pt (the 22 pt square): icons.ts `moonPackBarSize`;
   * 18 and 22 pt show the same form larger.
   */
  const ROUND2_SMALL: [string, number, string[], boolean?][] = [
    ['stones-6 48 pt, moonstone, stones-5', 48, ['art:stones-6', 'art:moonstone', 'art:stones-5']],
    ['loyalty 20 pt, moonstone, stones-5', 20, ['art:loyalty', 'art:moonstone', 'art:stones-5']],
    ['moon pack 13 pt (in the 18 pt square): steps 0 to 3', 13, MOON_PACK, true],
    ['moon pack 17 pt (in the 22 pt square): steps 0 to 3', 17, MOON_PACK, true],
    ['moon pack 18 pt on gold and on plum: steps 0 to 3', 18, MOON_PACK, true],
    ['moon pack 22 pt on gold and on plum: steps 0 to 3', 22, MOON_PACK, true],
    ['mooncard 24 pt, moonstone, stones-5', 24, ['art:mooncard', 'art:moonstone', 'art:stones-5']],
    ['mark 16 pt, moonstone, stones-5', 16, ['art:mark', 'art:moonstone', 'art:stones-5']],
    ['lock 14 pt, moonstone, stones-5', 14, ['art:lock', 'art:moonstone', 'art:stones-5']],
  ];

  if (want('goods')) {
    for (const cell of [47, 51]) {
      const size = { w: 40 + 8 * cell + 12, h: 18 + 6 * cell + 12 };
      for (const greyscale of [false, true]) {
        const f = path.join(out, `goods-${cell}${greyscale ? '-grey' : ''}.png`);
        await H.sheet(f, { width: size.w, height: size.h, scale: 3, background: NIGHT.indigo }, (c) => G.drawGoodsBoard(c, cell, { greyscale }));
        console.log('wrote', f);
      }
    }
    const f = path.join(out, 'goods-47-nopip-grey.png');
    await H.sheet(f, { width: 40 + 8 * 47 + 12, height: 18 + 6 * 47 + 12, scale: 3, background: NIGHT.indigo }, (c) => G.drawGoodsBoard(c, 47, { greyscale: true, pip: false }));
    console.log('wrote', f);
  }

  if (want('sections')) {
    const width = 720;
    for (const s of G.gallerySections()) {
      const id = s.title.split(':')[0].toLowerCase().replace(/[^a-z0-9]+/g, '-');
      for (const greyscale of [false, true]) {
        const { pic, height } = G.sectionPicture(s, width, { greyscale });
        const f = path.join(out, `${id}${greyscale ? '-grey' : ''}.png`);
        await H.sheet(f, { width, height, scale: 2, background: NIGHT.indigo }, (c) => c.drawPicture(pic));
        console.log('wrote', f);
      }
    }
  }

  if (want('mock')) {
    const shares: Record<string, number> = {};
    for (const [w, h] of [
      [375, 667],
      [390, 844],
    ] as const) {
      for (const greyscale of [false, true]) {
        const f = path.join(out, `mock-${w}${greyscale ? '-grey' : ''}.png`);
        await H.sheet(f, { width: w, height: h, scale: 3, background: NIGHT.indigo }, (c) => (greyscale ? pen.grey(c, (q) => M.drawMainMock(q, w, h)) : M.drawMainMock(c, w, h)));
        console.log('wrote', f);
      }
      // The red share at 2 px a point over the whole screen.
      const im = H.image({ width: w, height: h, scale: 2, background: NIGHT.indigo }, (c) => M.drawMainMock(c, w, h));
      const px = im.readPixels(0, 0, { width: w * 2, height: h * 2, colorType: 4, alphaType: 3 }) as Uint8Array;
      shares[`${w}x${h}`] = meas.redShare(px);
    }
    report.redShare = shares;
    for (const [k, v] of Object.entries(shares)) console.log(`red share ${k}: ${(v * 100).toFixed(2)} % (limit 10 %) ${v < 0.1 ? 'OK' : 'OVER'}`);
  }

  if (want('grey')) {
    // Each tier at 47 pt on a cell tile, 3 px a point, in luminance; distance to the next tier.
    const cell = 47;
    const scale = 3;
    const px = cell * scale;
    const lumaFor = (ch: number, k: number, pip: boolean) => {
      const im = H.image({ width: cell, height: cell, scale, background: NIGHT.teal }, (c) =>
        pen.at(c, cell / 2, cell / 2, 1, 0, (q) => {
          street.drawCellTile(q, cell);
          pen.at(q, 0, 0, cell / 48, 0, (z) => goods.drawGood(z, ch, k, { pip }));
        }),
      );
      return meas.lumaOf(im.readPixels(0, 0, { width: px, height: px, colorType: 4, alphaType: 3 }) as Uint8Array);
    };
    const table: Record<string, { withPip: number[]; noPip: number[]; meanNoPip: number[] }> = {};
    let worst = { chain: '', tiers: '', changed: 1 };
    for (let ch = 0; ch < 6; ch++) {
      const withPip: number[] = [];
      const noPip: number[] = [];
      const meanNoPip: number[] = [];
      for (let k = 1; k < 8; k++) {
        const a = meas.greyDistance(lumaFor(ch, k, true), lumaFor(ch, k + 1, true));
        const b = meas.greyDistance(lumaFor(ch, k, false), lumaFor(ch, k + 1, false));
        withPip.push(+a.changed.toFixed(3));
        noPip.push(+b.changed.toFixed(3));
        meanNoPip.push(+b.mean.toFixed(1));
        if (b.changed < worst.changed) worst = { chain: CHAIN_IDS[ch], tiers: `${k}-${k + 1}`, changed: b.changed };
      }
      table[CHAIN_IDS[ch]] = { withPip, noPip, meanNoPip };
      console.log(`${CHAIN_IDS[ch].padEnd(8)} share of pixels changed > 24 levels between tiers 1-2 ... 7-8, no pips: ${noPip.map((v) => (v * 100).toFixed(0).padStart(3)).join(' ')} %`);
    }
    report.greyNeighbours = table;
    report.greyWorst = worst;
    // The same tier of two different chains (no pips): tiers 1 to 8, every pair of chains.
    const cross: Record<string, { pair: string; changed: number }> = {};
    let crossWorst = { tier: 0, pair: '', changed: 1 };
    for (let k = 1; k <= 8; k++) {
      const L = [0, 1, 2, 3, 4, 5].map((ch) => lumaFor(ch, k, false));
      let w = { pair: '', changed: 1 };
      for (let a = 0; a < 6; a++)
        for (let b = a + 1; b < 6; b++) {
          const d = meas.greyDistance(L[a], L[b]).changed;
          if (d < w.changed) w = { pair: `${CHAIN_IDS[a]}/${CHAIN_IDS[b]}`, changed: +d.toFixed(3) };
        }
      cross[`tier${k}`] = w;
      if (w.changed < crossWorst.changed) crossWorst = { tier: k, ...w };
    }
    report.greyCross = cross;
    console.log(`grey cross-chain, closest pair per tier 1..8: ${Object.values(cross).map((v) => `${v.pair} ${(v.changed * 100).toFixed(0)}%`).join(', ')}`);
    console.log(`grey: worst neighbours ${worst.chain} ${worst.tiers}: ${(worst.changed * 100).toFixed(1)} % of pixels changed (bar ${meas.GREY_MIN_CHANGED * 100} %) ${worst.changed >= meas.GREY_MIN_CHANGED ? 'OK' : 'LOW'}`);
  }

  if (want('real')) {
    // The tall street at a 390 pt phone's width, twice: as drawn, and in greyscale.
    for (const greyscale of [false, true]) {
      const f = path.join(out, `real-street${greyscale ? '-grey' : ''}.png`);
      await H.sheet(f, { width: 390, height: 236, scale: 3, background: NIGHT.indigo }, (c) => (greyscale ? pen.grey(c, (q) => G.drawTallStreetPreview(q, 390, 236)) : G.drawTallStreetPreview(c, 390, 236)));
      console.log('wrote', f);
    }
    // Every customer calm and happy at 72 pt (a roomy street) and 58 pt (a small phone), and the dragon.
    const fb = path.join(out, 'real-busts.png');
    await H.sheet(fb, { width: 7 * 150, height: 2 * 84 + 2 * 68 + 12, scale: 3, background: NIGHT.indigo }, (c) => {
      CUSTOMER_SPECIES.forEach((sp, i) => {
        for (const [row, size, coat] of [[0, 72, 0], [1, 72, 1], [2, 58, 2], [3, 58, 0]] as const) {
          const y = row < 2 ? 42 + row * 84 : 2 * 84 + 34 + (row - 2) * 68;
          pen.at(c, 40 + i * 150, y, size / 53.33, 0, (q) => animals.drawCustomer(q, sp, coat, 'calm'));
          pen.at(c, 112 + i * 150, y, size / 53.33, 0, (q) => animals.drawCustomer(q, sp, coat, 'happy'));
        }
      });
      pen.at(c, 40 + 6 * 150, 42, 72 / 53.33, 0, (q) => animals.drawDragon(q));
      pen.at(c, 112 + 6 * 150, 42, 72 / 53.33, 0, (q) => animals.drawDragon(q, 'happy'));
    });
    console.log('wrote', fb);
    // The shop's icons at the sizes the bars and cards use, on the bar's dark and on a panel's lighter indigo.
    const names = ['art:coin', 'art:moonstone', 'art:stones-1', 'art:stones-2', 'art:stones-3', 'art:stones-4', 'art:stones-5', 'art:stones-6', 'art:pouch-1', 'art:pouch-2', 'art:pouch-3', 'art:welcome', 'art:seal', 'art:bundle', 'art:daily', 'art:video', 'art:cog', 'art:coin-big', 'art:badge-up', 'art:badge-dot', 'art:heart', 'art:stamp-gold', 'art:basket', 'art:spark', ...ROUND2.filter((n) => n !== 'art:stones-6')];
    const all = icons.mergeIcons();
    const fi = path.join(out, 'real-icons.png');
    const sizesPt = [18, 24, 30, 48];
    const colW = 150;
    const cols = 6;
    await H.sheet(fi, { width: cols * colW, height: Math.ceil(names.length / cols) * 112, scale: 3, background: NIGHT.indigoDeep }, (c) => {
      names.forEach((n, i) => {
        const x0 = (i % cols) * colW + 6;
        const y0 = Math.floor(i / cols) * 112 + 4;
        c.drawRect({ x: x0, y: y0 + 52, width: colW - 12, height: 52 }, pen.fill('#343C6E'));
        for (const dy of [0, 52]) {
          let x = x0 + 4;
          for (const s of sizesPt) {
            pen.at(c, x + s / 2, y0 + dy + 26, 1, 0, (q) => all[n](q, s));
            x += s + 6;
          }
        }
      });
    });
    console.log('wrote', fi);
  }

  if (want('round2')) {
    const all = icons.mergeIcons();
    const icon = (c: SkCanvas, name: string, size: number, cx: number, cy: number) => pen.at(c, cx, cy, 1, 0, (q) => all[name](q, size));
    const label = (c: SkCanvas, text: string, cx: number, y: number, color: string = NIGHT.paperShade) => letters.drawLetters(c, text.toUpperCase(), cx, y, { size: 6, color, weight: 0.18, align: 'center' });
    const SHOP_BLUE = '#1F2360';
    // (a) Each at 96 pt on the Shop's dark blue, its square drawn faintly round it.
    const fa = path.join(out, 'round2-96.png');
    const colsA = 5;
    await H.sheet(fa, { width: colsA * 112 + 8, height: Math.ceil(ROUND2.length / colsA) * 122 + 8, scale: 3, background: SHOP_BLUE }, (c) => {
      ROUND2.forEach((n, i) => {
        const cx = 4 + (i % colsA) * 112 + 56;
        const y = 8 + Math.floor(i / colsA) * 122;
        c.drawRect({ x: cx - 48, y, width: 96, height: 96 }, pen.stroke(alpha(NIGHT.paperShade, 0.14), 0.5));
        icon(c, n, 96, cx, y + 48);
        label(c, n.slice(4), cx, y + 102);
      });
    });
    console.log('wrote', fa);
    // (b) Each at its small size, 3 px a point: on the bar's dark (left) and on the Shop's dark blue (right); the Moon
    // Pack on the gold and on the plum of its square in the top bar.
    const fb = path.join(out, 'round2-small.png');
    const colsB = 2;
    const cellW = 2 * 152 + 8;
    await H.sheet(fb, { width: colsB * cellW + 4, height: Math.ceil(ROUND2_SMALL.length / colsB) * 74 + 4, scale: 3, background: NIGHT.indigoDeep }, (c) => {
      ROUND2_SMALL.forEach(([text, s, names, squares], i) => {
        const x0 = 4 + (i % colsB) * cellW;
        const y0 = 4 + Math.floor(i / colsB) * 74;
        if (squares) c.drawRect({ x: x0, y: y0, width: 152, height: 56 }, pen.fill(pop.TONES.gold.face));
        c.drawRect({ x: x0 + 152, y: y0, width: 152, height: 56 }, pen.fill(squares ? pop.TONES.plum.face : SHOP_BLUE));
        const pitch = 152 / names.length;
        for (const dx of [0, 152]) names.forEach((name, j) => icon(c, name, s, x0 + dx + pitch * (j + 0.5), y0 + 28));
        label(c, text, x0 + 152, y0 + 61);
      });
    });
    console.log('wrote', fb);
    // (c) In their places, from the kit's tokens alone (the screens are another package's).
    const fc = path.join(out, 'round2-places.png');
    /**
     * The top bar's square of side s as TopBar.tsx builds the one at the Moonstones' right end: an ink edge of 1.5 round
     * the tone's face and, as its bottom edge, a lip of 3 in the tone's dark; `band`: with the light band a kit button
     * wears across its top. The face is s - 3 wide and s - 4.5 tall: what a picture in it has for room.
     */
    const square = (c: SkCanvas, x: number, y: number, s: number, tone: 'plum' | 'gold', band = false) => {
      const t = pop.TONES[tone];
      const r = s * 0.32;
      const whole = pen.rrect(x, y, s, s, r);
      c.drawPath(whole, pen.fill(pop.POP.ink));
      c.save();
      pen.clip(c, whole);
      c.drawRect({ x, y: y + s - 3, width: s, height: 3 }, pen.fill(t.lip));
      c.restore();
      const face = pen.rrect(x + 1.5, y + 1.5, s - 3, s - 4.5, r - 1.5);
      c.drawPath(face, pen.fill(t.face));
      if (!band) return;
      c.save();
      pen.clip(c, face);
      c.drawRect({ x, y, width: s, height: 1.5 + (s - 4.5) * 0.42 }, pen.fill(alpha(t.lift, 0.7)));
      c.restore();
    };
    /** A phone lays an image out on whole pixels: on this sheet (3 px a point) the nearest third of a point. */
    const snap = (v: number) => Math.round(v * 3) / 3;
    /**
     * The picture `name` at `size` points in the square of side `side` whose top left corner is (x, y): centred on the
     * square's FACE (the lip lies under the face, so that is 0.75 pt above the square's own middle), on whole pixels.
     */
    const inSquare = (c: SkCanvas, name: string, size: number, x: number, y: number, side: number) =>
      icon(c, name, size, snap(x + (side - size) / 2) + size / 2, snap(y + 1.5 + (side - 4.5 - size) / 2) + size / 2);
    /**
     * The Moonstones' pill of a top bar `barH` tall, as hud/barMetrics.ts lays it out (the icon over the well's left
     * end, the figure, the square at its right end: 18 pt on the 40 pt bar, 22 pt on the 46 pt one), its left end at x
     * and the bar's top at y. `shows`: the plus on plum (the Moon Pack is not for sale), or one of the Moon Pack's
     * pictures at `size` points on gold (it is), centred on the square's face. Returns the pill's width.
     */
    const stonesPill = (c: SkCanvas, x: number, y: number, barH: number, shows: 'plus' | { name: string; size: number }): number => {
      const pillH = barH >= 44 ? barH - 14 : barH - 12;
      const top = y + Math.floor((barH - pillH) / 2);
      const big = Math.min(barH - 6, pillH + 4);
      const side = pillH - 10;
      const font = 13;
      const textW = letters.lettersWidth('24', font, 0.2) + 2;
      const wellX = x + Math.round(big * 0.42);
      const textX = x + big + 1;
      const sqX = snap(textX + textW + 3);
      const wellW = sqX + side + 4 - wellX;
      const well = pen.rrect(wellX, top, wellW, pillH, pillH / 2);
      c.drawPath(well, pen.fill(pop.POP.ink));
      c.drawPath(pen.rrect(wellX + 2, top + 2, wellW - 4, pillH - 4, pillH / 2 - 2), pen.fill(pop.POP.well));
      letters.drawLetters(c, '24', textX, top + (pillH - font) / 2, { size: font, color: pop.POP.moon, weight: 0.2 });
      const sqY = top + Math.floor((pillH - side) / 2);
      square(c, sqX, sqY, side, shows === 'plus' ? 'plum' : 'gold');
      const cx = sqX + side / 2;
      const cy = sqY + 1.5 + (side - 4.5) / 2;
      if (shows === 'plus') {
        const t = Math.max(2.5, side * 0.16);
        c.drawPath(pen.rrect(cx - side * 0.25, cy - t / 2, side * 0.5, t, 1.5), pen.fill(pop.POP.white));
        c.drawPath(pen.rrect(cx - t / 2, cy - side * 0.25, t, side * 0.5, 1.5), pen.fill(pop.POP.white));
      } else inSquare(c, shows.name, shows.size, sqX, sqY, side);
      icon(c, 'art:moonstone', big, x + big / 2, y + barH / 2);
      return wellX + wellW - x;
    };
    /**
     * A figure as the kit's display text draws it: the word laid round itself in the edge colour with one hard drop
     * below, the fill on top. Its cap top at y; `align` as the kit's letters take it.
     */
    const figure = (c: SkCanvas, text: string, x: number, y: number, size: number, color: string, edge: string, align: 'left' | 'center' = 'left') => {
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7], [0, 2]]) letters.drawLetters(c, text, x + dx * 0.9, y + dy * 0.9, { size, color: edge, weight: 0.2, align });
      letters.drawLetters(c, text, x, y, { size, color, weight: 0.2, align });
    };
    /**
     * The kit's Badge (pop/PopPanel.tsx): a round count of side `size` on the ember face in an ink edge of 1.5, its left
     * end at x and its top at y.
     */
    const badge = (c: SkCanvas, x: number, y: number, size: number, text: string) => {
      const t = pop.TONES.ember;
      c.drawPath(pen.rrect(x, y, size, size, size / 2), pen.fill(pop.POP.ink));
      c.drawPath(pen.rrect(x + 1.5, y + 1.5, size - 3, size - 3, size / 2 - 1.5), pen.fill(t.face));
      const cap = Math.round(size * 0.62) * 0.7;
      figure(c, text, x + size / 2, y + (size - cap) / 2, cap, t.text, t.textEdge, 'center');
    };
    /**
     * The Loyalty Card's chip as section 5.1 has it, its left end at x and its top at y: a pill 28 pt tall in a tone's
     * face inside the kit's ink edge of 2, the card's picture at `size` points and, in the full form, a figure beside it
     * (`text`; null: the short form, 32 pt wide, the picture alone). `waits` (what its badge shows): rewards wait, so the
     * face is jade and the chip wears the kit's badge on its upper right corner as the gift bag wears its count (16 pt,
     * 3 pt out). Without it the card is being marked, on the night face. The chip is never gold (5.0). Returns its width.
     */
    const chip = (c: SkCanvas, x: number, y: number, size: number, text: string | null, waits: string | null = null): number => {
      const t = pop.TONES[waits === null ? 'night' : 'jade'];
      const h = 28;
      const w = text === null ? 32 : size + 54;
      c.drawPath(pen.rrect(x, y, w, h, h / 2), pen.fill(pop.POP.ink));
      c.drawPath(pen.rrect(x + 2, y + 2, w - 4, h - 4, h / 2 - 2), pen.fill(t.face));
      icon(c, 'art:loyalty', size, text === null ? x + w / 2 : x + 5 + size / 2, y + h / 2);
      if (text !== null) figure(c, text, x + 7 + size, y + h / 2 - 4.25, 8.5, t.text, t.textEdge);
      if (waits !== null) badge(c, x + w + 3 - 16, y - 3, 16, waits);
      return w;
    };
    // The Shop's card faces (shop/parts.tsx LOOKS: gold, rose, violet, indigo, teal, night), kept in step by hand.
    const FACES = ['#E89A1C', '#C8447E', '#6A3FD8', '#3B48C4', '#1F8F9A', pop.POP.card];
    /**
     * The top bar's two heights (layout.ts TOP_BAR, TOP_BAR_ROOMY), each with the side of the square at its Moonstones'
     * right end. The Moon Pack's picture is drawn in that square at `icons.moonPackBarSize(side)` points: 13 and 17.
     */
    const BARS: [number, number][] = [
      [40, 18],
      [46, 22],
    ];
    /**
     * The squares the Moon Pack's four steps are shown in, plum and gold: the bar's two, and a 26 pt one should a bar
     * ever have it. The picture is 5 pt under each square's side (`icons.moonPackBarSize`: 13, 17 and 21 pt).
     */
    const SQUARES = [18, 22, 26];
    const barsH = BARS.reduce((sum, [h]) => sum + h + 6, 0);
    const squaresH = SQUARES.reduce((sum, side) => sum + side + 10, 0);
    await H.sheet(fc, { width: 640, height: 694 + barsH + squaresH, scale: 3, background: NIGHT.indigoDeep }, (c) => {
      // The Moonstones' pill as section 5.1 has it: the plus on plum while the Moon Pack is not for sale; once it is, the
      // same square in gold with the picture of step 2 (for sale) or step 3 (full), 5 pt under the square's side. Then,
      // apart, what is never done: the picture at the square's own size, where the case hides the gold.
      const NEVER_X = 322;
      let by = 6;
      for (const [barH, side] of BARS) {
        let x = 6;
        x += stonesPill(c, x, by, barH, 'plus') + 12;
        for (const k of [2, 3]) x += stonesPill(c, x, by, barH, { name: MOON_PACK[k], size: icons.moonPackBarSize(side) }) + 12;
        stonesPill(c, NEVER_X, by, barH, { name: MOON_PACK[3], size: side });
        by += barH + 6;
      }
      // The two squares four times larger (step 2 in the small bar's, step 3 in the tall bar's): gold on all four sides.
      let zx = 430;
      BARS.forEach(([, side], j) => {
        pen.at(c, zx, 6 + (by - 12 - side * 4) / 2, 4, 0, (q) => {
          square(q, 0, 0, side, 'gold');
          icon(q, MOON_PACK[2 + j], icons.moonPackBarSize(side), side / 2, 1.5 + (side - 4.5) / 2);
        });
        zx += side * 4 + 14;
      });
      label(c, 'THE PLUS ON PLUM, THEN FOR SALE: STEPS 2 AND 3 ON GOLD', 156, by);
      label(c, 'AT 13 PT IN THE 18 PT SQUARE (BELOW: 17 PT IN 22)', 156, by + 10);
      label(c, 'NEVER: AT THE', NEVER_X + 44, by, pop.POP.ember);
      label(c, 'SQUARE\'S OWN SIZE', NEVER_X + 44, by + 10, pop.POP.ember);
      label(c, 'THE TWO SQUARES 4 TIMES LARGER:', 517, by);
      label(c, 'GOLD ON ALL FOUR SIDES', 517, by + 10);
      // The Moon Pack's four steps in a square, plum and gold, then the same squares with a kit button's light band: the
      // bar's two squares and a larger one, the picture 5 pt under the square's side. Beside them, at the picture's size,
      // what it must never be taken for.
      let ry = by + 24;
      for (const side of SQUARES) {
        const s = icons.moonPackBarSize(side);
        ([['plum', false], ['gold', false], ['plum', true], ['gold', true]] as const).forEach(([tone, band], t) =>
          MOON_PACK.forEach((name, k) => {
            const x = 6 + t * 127 + k * 31;
            square(c, x, ry, side, tone, band);
            inSquare(c, name, s, x, ry, side);
          }),
        );
        const cy = ry + side / 2;
        icon(c, 'art:moonstone', s, 530, cy);
        icon(c, 'art:stones-3', s, 554, cy);
        icon(c, 'art:stones-2', s, 578, cy);
        pen.at(c, 602, cy + 1, s / 20, 0, (q) => gear.drawTill(q, 3));
        icon(c, 'art:giftbag-3', s, 625, cy);
        ry += side + 10;
      }
      // Everything under the squares, from here down.
      const y0 = ry;
      label(c, `MOON PACK AT ${SQUARES.map((side) => icons.moonPackBarSize(side)).join(', ')} PT IN SQUARES OF ${SQUARES.join(', ')} PT: PLUM, GOLD, THEN WITH A LIGHT BAND`, 258, y0);
      label(c, 'NEVER THESE', 578, y0);
      // The Loyalty Card in its chip (5.1), the picture at 18, 20 and 22 pt, in the full form and in the short one: being
      // marked, on the night face with its count; under it, with rewards waiting: on jade, wearing the kit's badge with 1
      // (the badge counts the card, not its rewards, as the Shop tile's does: 5.6), the full form saying how many wait
      // (here three; how it words that is the screens'). Then the Moon Card at 22, 24 and 26 pt over the card bare on the
      // bar's dark, and the card at 40 and 60 pt.
      [18, 20, 22].forEach((s, i) => {
        chip(c, 8 + i * 86, y0 + 18, s, '34/60');
        chip(c, 8 + i * 86, y0 + 54, s, '3', '1');
        chip(c, 276 + i * 42, y0 + 18, s, null);
        chip(c, 276 + i * 42, y0 + 54, s, null, '1');
        icon(c, 'art:mooncard', s + 4, 426 + i * 36, y0 + 32);
        icon(c, 'art:loyalty', s, 426 + i * 36, y0 + 68);
      });
      icon(c, 'art:loyalty', 40, 548, y0 + 34);
      icon(c, 'art:loyalty', 60, 602, y0 + 52);
      label(c, 'THE LOYALTY CARD IN ITS CHIP AT 18, 20, 22 PT, FULL AND SHORT (5.1): MARKING ON THE NIGHT FACE, THEN REWARDS', 320, y0 + 90);
      label(c, 'WAITING ON JADE UNDER THE KIT\'S BADGE. THEN THE MOON CARD AT 22, 24, 26, THE CARD ON BARE DARK, AT 40 AND AT 60', 320, y0 + 100);
      // One mark at 14, 16 and 20 pt on what it crosses and lands on: paper (a ticket, the card), the bar, the chip's night
      // face and its jade, and the gold of the Shop's tile (where a mark that reaches a reward flies when the bar has no
      // room for the chip); beside the badge dot, the coin and the Moonstone.
      [NIGHT.paper, NIGHT.indigoDeep, pop.TONES.night.face, pop.TONES.jade.face, pop.TONES.gold.face].forEach((g, j) => {
        c.drawRect({ x: 8 + j * 68, y: y0 + 116, width: 64, height: 30 }, pen.fill(g));
        [14, 16, 20].forEach((s, i) => icon(c, 'art:mark', s, 8 + j * 68 + 12 + i * 19 + (i === 2 ? 2 : 0), y0 + 131));
      });
      icon(c, 'art:badge-dot', 12, 360, y0 + 131);
      icon(c, 'art:coin', 16, 379, y0 + 131);
      icon(c, 'art:moonstone', 16, 401, y0 + 131);
      // The lock at 12, 14 and 16 pt on a reward's row (a card's face, a dim one, paper).
      [pop.POP.card, pop.POP.cardDeep, pop.TONES.plum.lip, NIGHT.paper].forEach((g, j) => {
        c.drawRect({ x: 424 + j * 52, y: y0 + 116, width: 48, height: 30 }, pen.fill(g));
        [12, 14, 16].forEach((s, i) => icon(c, 'art:lock', s, 424 + j * 52 + 9 + i * 15, y0 + 131));
      });
      label(c, 'ONE MARK AT 14, 16, 20 (PAPER, THE BAR, NIGHT, JADE, GOLD), THE BADGE DOT, COIN, MOONSTONE, THE LOCK AT 12, 14, 16', 320, y0 + 152);
      // The Moon Pack at 100 pt on the Shop's card faces: steps 0 to 3, then 2 and 3 again.
      FACES.forEach((f, j) => {
        c.drawPath(pen.rrect(5 + j * 106, y0 + 168, 100, 112, 14), pen.fill(f));
        icon(c, MOON_PACK[j < 4 ? j : j - 2], 100, 5 + j * 106 + 50, y0 + 224);
      });
      label(c, 'THE MOON PACK AT 100 PT ON THE CARD FACES: STEPS 0, 1, 2, 3, THEN 2 AND 3 ON TEAL AND NIGHT', 320, y0 + 286);
      // The cards at 40 and 60 pt on a panel, and the Moon Pack at 90 and 110 pt there.
      c.drawRect({ x: 8, y: y0 + 302, width: 624, height: 128 }, pen.fill(SHOP_BLUE));
      icon(c, 'art:loyalty', 40, 34, y0 + 330);
      icon(c, 'art:mooncard', 40, 80, y0 + 330);
      icon(c, 'art:loyalty', 60, 44, y0 + 390);
      icon(c, 'art:mooncard', 60, 110, y0 + 390);
      MOON_PACK.forEach((name, k) => icon(c, name, k === 3 ? 110 : 90, 200 + k * 104 + (k === 3 ? 8 : 0), y0 + 367));
      label(c, 'THE CARDS AT 40 AND 60, THE MOON PACK AT 90, 90, 90 AND 110', 320, y0 + 436);
      // The Moon Pack at 46 pt, as its row in the Shop shows it while it is not for sale: on a card of the kit, on a panel and on paper.
      [pop.POP.card, pop.POP.panel, pop.POP.cardDeep, NIGHT.paper].forEach((g, j) => {
        c.drawPath(pen.rrect(8 + j * 158, y0 + 450, 150, 58, 12), pen.fill(g));
        MOON_PACK.slice(0, 3).forEach((name, k) => icon(c, name, 46, 8 + j * 158 + 27 + k * 48, y0 + 479));
      });
      label(c, 'THE MOON PACK AT 46 PT ON A ROW OF THE SHOP: STEPS 0, 1, 2 ON A CARD, A PANEL, A DIM CARD AND PAPER', 320, y0 + 514);
      // The wagon at 80 and 100 pt on the card faces, beside the cart at 78.
      FACES.slice(0, 5).forEach((f, j) => {
        c.drawPath(pen.rrect(8 + j * 106, y0 + 528, 100, 112, 14), pen.fill(f));
        icon(c, 'art:stones-6', j % 2 ? 80 : 100, 8 + j * 106 + 50, y0 + 584);
      });
      c.drawPath(pen.rrect(8 + 5 * 106, y0 + 528, 86, 112, 14), pen.fill(FACES[1]));
      icon(c, 'art:stones-5', 78, 8 + 5 * 106 + 43, y0 + 584);
      label(c, 'THE WAGON AT 100 AND 80 PT ON THE CARD FACES, THE CART AT 78', 320, y0 + 648);
    });
    console.log('wrote', fc);
  }

  if (want('atlas')) {
    const sizes: Record<string, unknown> = {};
    for (const kind of A.BAKE_KINDS) {
      const t1 = Date.now();
      const a = A.bakeAtlas(kind);
      if (!a) throw new Error(`atlas ${kind}: no surface`);
      const f = path.join(out, `atlas-${kind}.png`);
      fs.writeFileSync(f, Buffer.from(a.image.encodeToBytes()));
      sizes[kind] = { sprites: Object.keys(a.sprites).length, width: a.width, height: a.height, density: a.density, ms: Date.now() - t1 };
      console.log(`wrote ${f}: ${Object.keys(a.sprites).length} sprites, ${a.width} x ${a.height} px at ${a.density} px/pt, ${Date.now() - t1} ms`);
    }
    report.atlases = sizes;
  }

  if (only.length === 0 || only.includes('json')) fs.writeFileSync(path.join(out, 'measure.json'), JSON.stringify(report, null, 2));
  console.log(`done in ${Date.now() - t0} ms`);
});
