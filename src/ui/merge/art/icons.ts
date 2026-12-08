/**
 * The merge mode's named icons for list rows, sheets and shared screens (spec 7.2: "beast:" names;
 * plus "art:" names for the kit's props), as `(canvas, size) => void` drawing centred on the origin
 * in a square of `size` points. MergeIcon.tsx turns them into cached images (never one canvas per
 * row). Pure Skia.
 *
 * beast:  <species>-<coat>     a CUSTOMER (coat 0..2): build it with `customerIcon(species, coat)`;
 *                              a customer is never a bare species name
 *         minder-<chain id>    a minder by stall: `minderIcon(chain)`; also <minder id> (oldbrindle,
 *                              pim, nettle, juniper, tansy, marlo)
 *         <species>            kept ONLY for game.json's minder portraits (`characters[].portrait`,
 *                              chains' `minder.beast`): badger, owl, hedgehog, otter, hare and bat
 *                              draw that species' MINDER; `beast:fox` draws the coat-0 fox customer;
 *                              `beast:raccoon` (an old game.json's Tansy, decision M38) draws the
 *                              hare (palette.ts BEAST_ALIASES)
 *         minder-<chain id>    a minder by stall; <minder id> (oldbrindle, pim, nettle, juniper, tansy, marlo)
 *         dragon, firefly
 * art:    good-<chain id>-<1..8>, gear-<chain id>, stall-<chain id>, coin, purse, basket, spark,
 *         giftbag-3, giftbag-4, new, stamp, lantern-lit, lantern-unlit, lantern-moon, ticket, shutter, season-<0..3>,
 *         book, gate, scroll, shop, awnings (the Blue Silk Awnings product), late-hours, quiet-evening, undo,
 *         moonstone (the second currency), stones-1..6 (a handful, a bowl, a jar, a lantern-shaped
 *         vessel, a cart and a covered wagon of Moonstones), pouch-1..3 (a small, a full and an
 *         overflowing pouch of coins), welcome (the Opening Night Pack), seal (the Master's Seal),
 *         bundle (the Night Owl Bundle), daily (the daily gift), video (a rewarded video), cog
 *         (settings), coin-big, badge-up, badge-dot, heart, stamp-gold,
 *         moonpack-0..3 (the Moon Pack at its four steps: nearly empty, some, for sale, full),
 *         loyalty (the Loyalty Card), mooncard (the Moon Card), mark (one mark of the card), lock
 *         (a locked reward side)
 *
 * The Moon Pack and the two cards have a bar form (thicker ink, fewer details) that is drawn when
 * the size asked for is under `BAR_FORM_UNDER` points: the same name serves the top bar and a
 * 100 pt card. In the top bar's square the Moon Pack is drawn at `moonPackBarSize(square)` points
 * (13 in the 18 pt square, 17 in the 22 pt one), never at the square's own size.
 */
import type { SkCanvas } from '@shopify/react-native-skia';
import { BEAST_BOX, MINDERS, drawCustomer, drawDragon, drawFirefly, drawMinder } from './animals.draw';
import { drawLock, drawLoyaltyCard, drawMark, drawMoonCard } from './card.draw';
import { drawGear } from './gear.draw';
import { GOOD_BOX, drawGood } from './goods.draw';
import { drawLantern } from './lantern.draw';
import { BEAST_ALIASES, CHAIN_IDS, COATS, CUSTOMER_SPECIES, NIGHT, alpha } from './palette';
import { at, circle, fill, glow, rrect, stroke, INK } from './pen';
import { drawBambooPole, drawRung, drawSeasonPiece } from './spokes.draw';
import { STALL_W, drawStallFront } from './stalls.draw';
import {
  MOON_PACK_STEPS,
  drawBundle,
  drawCog,
  drawDailyGift,
  drawMoonPack,
  drawMoonstone,
  drawPouchFull,
  drawPouchHeap,
  drawPouchSmall,
  drawSeal,
  drawStonesBowl,
  drawStonesCart,
  drawStonesHandful,
  drawStonesJar,
  drawStonesLantern,
  drawStonesWagon,
  drawVideoMark,
  drawWelcomePack,
} from './shop.draw';
import { drawBadgeDot, drawBadgeUp, drawBasket, drawCoin, drawCoinBig, drawFilledStamp, drawGiftBag, drawHeart, drawLuckySpark, drawNewTag, drawPurse, drawShutter, drawTicket, drawUndoChip } from './street.draw';

export type IconDraw = (c: SkCanvas, size: number) => void;

/** The icon name of a customer on a ticket: species from `merge.tickets.customers`, coat 0..2. */
export function customerIcon(species: string, coat: number): string {
  return `beast:${species}-${((coat % COATS) + COATS) % COATS}`;
}

/** The icon name of a stall's minder (chain index 0..5). */
export function minderIcon(chain: number): string {
  return `beast:minder-${CHAIN_IDS[((chain % 6) + 6) % 6]}`;
}

/**
 * The icon name of the Moon Pack at `step`, as the rules name it (0 nearly empty, 1 some, 2 for
 * sale, 3 full). A step outside 0..3 names the nearest picture, never an icon that does not exist.
 */
export function moonPackIcon(step: number): string {
  return `art:moonpack-${Math.max(0, Math.min(MOON_PACK_STEPS - 1, Math.round(Number.isFinite(step) ? step : 0)))}`;
}

/**
 * The size, in points, the Moon Pack's picture is drawn at in the top bar's square of side `square`
 * (the square at the Moonstones' right end: 18 pt on the small bar, 22 pt on the tall one): 13 and
 * 17 (market-round2.md 5.1), 5 pt under the square's side, centred on the square's FACE. The face
 * is 3 pt narrower and 4.5 pt lower than the square (an ink edge of 1.5 round it, a lip of 3 as its
 * bottom edge), and in the bar form the case reaches to within a 24th of the picture's edge on
 * every side; so at this size the gold that says "for sale" shows on all four sides of the case.
 * NEVER the square's own size: there the case covers the face (art.test.ts holds both).
 */
export function moonPackBarSize(square: number): number {
  return Math.max(1, Math.floor(Number.isFinite(square) ? square : 0) - 5);
}

/** Fits a drawing made in a square of half size `half` into `size`. */
function fit(half: number, draw: (c: SkCanvas) => void, zoom = 1): IconDraw {
  return (c, size) => at(c, 0, 0, (size / (half * 2)) * zoom, 0, draw);
}

/**
 * Under this size (points) an icon that has a bar form draws it: a top-bar icon is 13 to 26 pt, a
 * card's or a sheet's 40 pt and more.
 */
export const BAR_FORM_UNDER = 32;

/** As `fit`, for a drawing with a bar form: `draw` is told whether the size asked for is a bar's. */
function fitForm(half: number, draw: (c: SkCanvas, small: boolean) => void): IconDraw {
  return (c, size) => at(c, 0, 0, size / (half * 2), 0, (q) => draw(q, size < BAR_FORM_UNDER));
}

function build(): Record<string, IconDraw> {
  const I: Record<string, IconDraw> = {};
  const B = BEAST_BOX;
  // Animals.
  for (const sp of CUSTOMER_SPECIES) for (let k = 0; k < COATS; k++) I[`beast:${sp}-${k}`] = fit(B, (c) => drawCustomer(c, sp, k));
  for (const m of MINDERS) {
    const d = fit(B, (c) => drawMinder(c, m.chain));
    I[`beast:minder-${CHAIN_IDS[m.chain]}`] = d;
    I[`beast:${m.id}`] = d;
    I[`beast:${m.species}`] = d;
  }
  for (const [old, sp] of Object.entries(BEAST_ALIASES)) if (!I[`beast:${old}`] && I[`beast:${sp}`]) I[`beast:${old}`] = I[`beast:${sp}`];
  if (!I['beast:fox']) I['beast:fox'] = I['beast:fox-0'];
  I['beast:dragon'] = fit(B, drawDragon);
  I['beast:firefly'] = fit(17, (c) => drawFirefly(c));
  // Goods and gear.
  for (let c = 0; c < CHAIN_IDS.length; c++) {
    const id = CHAIN_IDS[c];
    for (let k = 1; k <= 8; k++) I[`art:good-${id}-${k}`] = fit(GOOD_BOX, (q) => drawGood(q, c, k));
    I[`art:gear-${id}`] = fit(GOOD_BOX, (q) => drawGear(q, c));
    I[`art:stall-${id}`] = fit(STALL_W / 2, (q) => drawStallFront(q, c, { awning: 1 }));
  }
  // Props.
  I['art:coin'] = fit(7, (c) => drawCoin(c, 6));
  I['art:purse'] = fit(13, (c) => drawPurse(c, 24));
  I['art:basket'] = fit(GOOD_BOX, (c) => drawBasket(c), 1.15);
  I['art:spark'] = fit(GOOD_BOX, (c) => drawLuckySpark(c, 14), 1.3);
  I['art:giftbag-3'] = fit(GOOD_BOX, (c) => drawGiftBag(c, 3), 1.1);
  I['art:giftbag-4'] = fit(GOOD_BOX, (c) => drawGiftBag(c, 4), 1.1);
  I['art:lantern-lit'] = fit(14, (c) => drawLantern(c, 7, { look: 'lit' }));
  I['art:lantern-unlit'] = fit(14, (c) => drawLantern(c, 7, { look: 'unlit' }));
  I['art:lantern-moon'] = fit(14, (c) => drawLantern(c, 7, { look: 'moon' }));
  I['art:ticket'] = fit(26, (c) => at(c, -17, -25.5, 0.53, 0, (q) => drawTicket(q, 64, 96)));
  I['art:shutter'] = fit(GOOD_BOX, (c) => drawShutter(c, 48));
  for (let s = 0; s < 4; s++) I[`art:season-${s}`] = fit(GOOD_BOX, (c) => drawSeasonPiece(c, s));
  I['art:undo'] = fit(30, (c) => drawUndoChip(c, 56, 22));
  I['art:new'] = fit(12, (c) => drawNewTag(c));
  I['art:stamp'] = fit(22, (c) => drawFilledStamp(c, 18));
  // Bottom row and shop.
  I['art:book'] = fit(24, (c) => {
    for (const x of [-12, 12]) at(c, x, -21, 1, 0, (q) => drawBambooPole(q, 42, 5, 14));
    for (const y of [-12, 1, 14]) at(c, 0, y, 1, 0, (q) => drawRung(q, 30, y === 14 ? 'found' : y === 1 ? 'next' : 'unknown', { r: 5.2 }));
  });
  I['art:gate'] = fit(24, (c) => {
    c.drawPath(circle(0, 6, 18), stroke(INK, 6));
    c.drawPath(circle(0, 6, 18), stroke(NIGHT.wood, 4));
    for (const [x, y, on] of [[-12, -3, true], [0, -8, true], [12, -3, false]] as const) at(c, x, y, 1, 0, (q) => drawLantern(q, 4.4, { look: on ? 'lit' : 'unlit', cord: 2 }));
  });
  I['art:scroll'] = fit(24, (c) => {
    c.drawPath(rrect(-14, -16, 28, 32, 2), fill(NIGHT.paper));
    c.drawPath(rrect(-14, -16, 28, 32, 2), stroke(INK, 1.2));
    for (const y of [-6, 0, 6]) c.drawPath(rrect(-9, y - 1, 18, 2, 1), fill(alpha(NIGHT.paperEdge, 0.7)));
    for (const y of [-17, 17]) {
      c.drawPath(rrect(-18, y - 3, 36, 6, 3), fill(NIGHT.wood));
      c.drawPath(rrect(-18, y - 3, 36, 6, 3), stroke(INK, 1));
    }
  });
  I['art:shop'] = fit(STALL_W / 2, (c) => drawStallFront(c, 4, { awning: 2, silk: true }), 1.05);
  I['art:awnings'] = fit(STALL_W / 2, (c) => drawStallFront(c, 1, { awning: 1, silk: true }), 1.05);
  I['art:late-hours'] = fit(20, (c) => {
    glow(c, 0, 0, 20, NIGHT.moon, 0.35);
    c.drawPath(circle(-2, -4, 11), fill(NIGHT.moon));
    c.drawPath(circle(3, -8, 10), fill(NIGHT.indigo));
    at(c, 8, 6, 1, 0, (q) => drawLantern(q, 5, { look: 'lit', cord: 2 }));
  });
  I['art:quiet-evening'] = fit(20, (c) => {
    c.drawPath(circle(0, 0, 18), fill(NIGHT.indigoMid));
    c.drawPath(circle(0, 0, 18), stroke(NIGHT.brass, 1.4));
    c.drawPath(circle(-3, -3, 8), fill(NIGHT.moon));
    c.drawPath(circle(1, -6, 7), fill(NIGHT.indigoMid));
    for (const [x, y] of [[8, -9], [10, 3], [-9, 9]] as const) c.drawPath(circle(x, y, 1), fill(NIGHT.white));
    at(c, 5, 8, 1, 0, (q) => drawLantern(q, 4, { look: 'lit', tassel: false }));
  });
  // The shop: the Moonstone and what it is sold in, the coin pouches, the three special purchases,
  // the daily gift, the video mark, the cog; and the small badges the bars use.
  I['art:moonstone'] = fit(12, (c) => drawMoonstone(c, 9));
  [drawStonesHandful, drawStonesBowl, drawStonesJar, drawStonesLantern, drawStonesCart, drawStonesWagon].forEach((d, i) => (I[`art:stones-${i + 1}`] = fit(GOOD_BOX, d)));
  [drawPouchSmall, drawPouchFull, drawPouchHeap].forEach((d, i) => (I[`art:pouch-${i + 1}`] = fit(GOOD_BOX, d)));
  I['art:welcome'] = fit(GOOD_BOX, drawWelcomePack);
  I['art:seal'] = fit(GOOD_BOX, drawSeal);
  I['art:bundle'] = fit(GOOD_BOX, drawBundle);
  I['art:daily'] = fit(GOOD_BOX, drawDailyGift);
  I['art:video'] = fit(GOOD_BOX, drawVideoMark);
  I['art:cog'] = fit(GOOD_BOX, drawCog, 1.08);
  I['art:coin-big'] = fit(10, (c) => drawCoinBig(c, 8));
  I['art:badge-up'] = fit(9, (c) => drawBadgeUp(c));
  I['art:badge-dot'] = fit(5, (c) => drawBadgeDot(c));
  I['art:heart'] = fit(7.4, (c) => drawHeart(c));
  // The gold stamp on its slip of paper (gold leaf is read on paper; on a dark panel alone it would look dull).
  I['art:stamp-gold'] = fit(22, (c) => {
    c.drawPath(circle(0.6, 1.2, 20.4), fill(alpha(INK, 0.45)));
    c.drawPath(circle(0, 0, 20.4), fill(NIGHT.paperLight));
    c.drawPath(circle(0, 0, 20.4), stroke(INK, 1.4));
    at(c, 0, 0, 0.86, 0, (q) => drawFilledStamp(q, 18, '', 1, true));
  });
  // The Moon Pack at its four steps (drawn, as all the shop's pieces, in a 48 pt square: half side 24),
  // the Loyalty Card and its Moon Card (each with a bar form), one mark of the card, and the lock of
  // a reward side that is locked.
  for (let k = 0; k < MOON_PACK_STEPS; k++) I[`art:moonpack-${k}`] = fitForm(24, (c, small) => drawMoonPack(c, k, { small }));
  I['art:loyalty'] = fitForm(GOOD_BOX, (c, small) => drawLoyaltyCard(c, { small }));
  I['art:mooncard'] = fitForm(GOOD_BOX, (c, small) => drawMoonCard(c, { small }));
  I['art:mark'] = fit(9.4, (c) => drawMark(c, 8));
  I['art:lock'] = fit(12.5, (c) => drawLock(c));
  return I;
}

let cache: Record<string, IconDraw> | null = null;

/** Every named icon (built once on first use). */
export function mergeIcons(): Record<string, IconDraw> {
  if (!cache) cache = build();
  return cache;
}

/** Whether `name` has a drawing. */
export function hasMergeIcon(name: string): boolean {
  return Object.prototype.hasOwnProperty.call(mergeIcons(), name);
}

/** All icon names, sorted (tests, README). */
export function mergeIconNames(): string[] {
  return Object.keys(mergeIcons()).sort();
}
