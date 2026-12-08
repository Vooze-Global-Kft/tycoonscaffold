/**
 * The contact sheet of the art kit as pictures: what the dev view `merge-art` shows and what
 * scripts/art/merge-sheets.ts writes to PNG. Each piece at its real size and enlarged beside it,
 * labels in the kit's own letters; the goods as each chain's eight tiers in a row on the real board
 * colour at 47 and 51 pt cells; every section can be drawn in greyscale.
 */
import { BlendMode, ClipOp, Skia, type SkCanvas, type SkPicture } from '@shopify/react-native-skia';
import { BEAST_BOX, FIREFLY_WINGS, MINDERS, drawCustomer, drawDragon, drawFirefly, drawMinder, drawMinderHead, drawTrailPiece } from './animals.draw';
import { drawLock, drawLoyaltyCard, drawMark, drawMoonCard } from './card.draw';
import { drawGear, drawGearRail, drawShelfBadge, drawTill, drawWaitingPip } from './gear.draw';
import { GOOD_BOX, drawGood, drawTierPip } from './goods.draw';
import { drawLantern } from './lantern.draw';
import { drawLetters } from './letters';
import { LOADING_LANTERNS, drawLoadingScreen } from './loading.draw';
import { CHAIN, CHAIN_IDS, COATS, CUSTOMER_SPECIES, NIGHT, alpha, type Species } from './palette';
import { at, fill, grey, picture, rrect, stroke } from './pen';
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
import { PARTICLES, archHooks, drawGateLantern, drawLadder, drawLanternArch, drawParticle, drawRung, drawScroll, drawSeasonBoard, drawSeasonPiece } from './spokes.draw';
import { STALL_H, STALL_KITS, STALL_MINDER, STALL_TALL_H, STALL_W, drawStallCounter, drawStallFront, type StallOptions } from './stalls.draw';
import {
  FOLD_FRAMES,
  drawArmedRing,
  drawBadgeDot,
  drawBadgeUp,
  drawBasket,
  drawBit,
  drawBoardBase,
  drawBrazier,
  drawCellTile,
  drawCoin,
  drawCoinBig,
  drawCounter,
  drawDot,
  drawEffect,
  drawNewTag,
  EFFECTS,
  drawFestivalBanner,
  drawFilledStamp,
  drawFlyingLantern,
  drawGiftBag,
  drawGlint,
  drawHeart,
  drawLuckySpark,
  drawMatchGlow,
  drawPurse,
  drawRing,
  drawShutter,
  drawMoonGate,
  drawStar,
  drawStreet,
  drawTargetOutline,
  drawTick,
  drawTicket,
  drawTicketFold,
  drawUndoChip,
  ticketLayout,
} from './street.draw';

export interface Cell {
  label: string;
  /** Size of the piece's box in points, origin at the box centre. */
  w: number;
  h: number;
  draw: (c: SkCanvas) => void;
  /** Enlargement beside the real size (default 3; 0: real size only). */
  zoom?: number;
}

export interface Section {
  title: string;
  cells: Cell[];
}

const PAD = 10;
const LABEL = 6;

export interface SheetOptions {
  greyscale?: boolean;
}

function label(c: SkCanvas, text: string, x: number, y: number, size = LABEL, color: string = NIGHT.paperShade): void {
  drawLetters(c, text.toUpperCase(), x, y, { size, color, weight: 0.18 });
}

/** Lays a section out in rows `width` points wide; returns the picture and its height. */
export function sectionPicture(section: Section, width: number, o: SheetOptions = {}): { pic: SkPicture; height: number } {
  const placed: { cell: Cell; x: number; y: number }[] = [];
  let x = PAD;
  let y = PAD + 16;
  let rowH = 0;
  for (const cell of section.cells) {
    const z = cell.zoom ?? 3;
    const cw = cell.w + (z ? PAD + cell.w * z : 0);
    const ch = Math.max(cell.h, cell.h * z) + LABEL + 8;
    if (x + cw > width - PAD && x > PAD) {
      x = PAD;
      y += rowH + PAD;
      rowH = 0;
    }
    placed.push({ cell, x, y });
    x += cw + PAD * 2;
    rowH = Math.max(rowH, ch);
  }
  const height = y + rowH + PAD;
  const body = (c: SkCanvas) => {
    c.drawRect({ x: 0, y: 0, width, height }, fill(NIGHT.indigo));
    label(c, section.title, PAD, PAD, 8, NIGHT.amberSoft);
    for (const { cell, x: cx, y: cy } of placed) {
      const z = cell.zoom ?? 3;
      const big = Math.max(cell.h, cell.h * z);
      at(c, cx + cell.w / 2, cy + big / 2, 1, 0, cell.draw);
      c.drawRect({ x: cx, y: cy + big / 2 - cell.h / 2, width: cell.w, height: cell.h }, stroke(alpha(NIGHT.paperShade, 0.12), 0.5));
      if (z) {
        const zx = cx + cell.w + PAD;
        at(c, zx + (cell.w * z) / 2, cy + big / 2, z, 0, cell.draw);
        c.drawRect({ x: zx, y: cy, width: cell.w * z, height: cell.h * z }, stroke(alpha(NIGHT.paperShade, 0.12), 0.5));
      }
      label(c, cell.label, cx, cy + big + 4);
    }
  };
  const pic = picture({ x: 0, y: 0, w: width, h: height }, (c) => (o.greyscale ? grey(c, body) : body(c)));
  return { pic, height };
}

/**
 * Each chain's eight tiers in a row on the real board (tray, cell tiles), at `cell` points a cell:
 * the view the 47 pt gate is judged on. Returns its size; draws at the origin.
 */
export function drawGoodsBoard(c: SkCanvas, cell: number, o: SheetOptions & { pip?: boolean } = {}): { w: number; h: number } {
  const left = 40;
  const top = 18;
  const w = left + 8 * cell + 12;
  const h = top + 6 * cell + 12;
  const body = (q: SkCanvas) => {
    q.drawRect({ x: 0, y: 0, width: w, height: h }, fill(NIGHT.indigo));
    label(q, `${cell} PT CELLS, TRUE SIZE`, 8, 5, 7, NIGHT.amberSoft);
    at(q, left, top, 1, 0, (k) => drawBoardBase(k, 8, 6, cell));
    for (let ch = 0; ch < 6; ch++) {
      label(q, CHAIN_IDS[ch].slice(0, 5), 4, top + ch * cell + cell / 2 - 3, 5.5);
      for (let k = 1; k <= 8; k++) {
        at(q, left + (k - 1) * cell + cell / 2, top + ch * cell + cell / 2, 1, 0, (z) => {
          drawCellTile(z, cell);
          at(z, 0, 0, cell / (GOOD_BOX * 2), 0, (g) => drawGood(g, ch, k, { pip: o.pip }));
        });
      }
    }
  };
  if (o.greyscale) grey(c, body);
  else body(c);
  return { w, h };
}

/** Every section of the kit, in order. */
export function gallerySections(): Section[] {
  return [goods(), gear(), stalls(), tallStalls(), animals(), street(), board(), moments(), shop(), cards(), spokes(), loading()];
}

function goods(): Section {
  const cells: Cell[] = [];
  for (let ch = 0; ch < 6; ch++)
    for (let k = 1; k <= 8; k++) cells.push({ label: `${CHAIN_IDS[ch]} ${k}`, w: 48, h: 48, zoom: ch === 0 ? 2 : 0, draw: (c) => drawGood(c, ch, k) });
  for (let k = 1; k <= 8; k++) cells.push({ label: `PIP ${k}`, w: 22, h: 15, zoom: 2, draw: (c) => drawTierPip(c, k) });
  cells.push({ label: 'SILHOUETTE', w: 48, h: 48, zoom: 2, draw: (c) => drawGood(c, 2, 5, { silhouette: NIGHT.inkSoft, pip: false }) });
  return { title: 'Goods: the eight dressings', cells };
}

function gear(): Section {
  const cells: Cell[] = [];
  for (let ch = 0; ch < 6; ch++) cells.push({ label: `GEAR ${CHAIN_IDS[ch]}`, w: 48, h: 48, zoom: 2, draw: (c) => drawGear(c, ch) });
  cells.push({ label: 'GEAR RAIL', w: 180, h: 14, zoom: 0, draw: (c) => at(c, -90, 0, 1, 0, (q) => drawGearRail(q, 180, [25, 90, 155], [true, false, false])) });
  for (const n of [2, 6]) cells.push({ label: `SHELF +${n}`, w: 18, h: 12, zoom: 3, draw: (c) => drawShelfBadge(c, n) });
  cells.push({ label: 'WAITING', w: 12, h: 12, zoom: 3, draw: (c) => drawWaitingPip(c) });
  for (let k = 0; k < 5; k++) cells.push({ label: `TILL ${k}`, w: 16, h: 20, zoom: 2, draw: (c) => drawTill(c, k) });
  return { title: 'Gear, rail, shelf badge, waiting pip, till', cells };
}

function stalls(): Section {
  const cells: Cell[] = [];
  for (let ch = 0; ch < 6; ch++)
    for (const a of [0, 1, 2] as const) cells.push({ label: `${CHAIN_IDS[ch]} ${a}`, w: STALL_W, h: STALL_H, zoom: ch === 0 ? 2 : 0, draw: (c) => drawStallFront(c, ch, { awning: a }) });
  for (let ch = 0; ch < 6; ch++)
    for (const a of [0, 1, 2] as const) cells.push({ label: `${CHAIN_IDS[ch]} SILK ${a}`, w: STALL_W, h: STALL_H, zoom: ch === 0 && a === 0 ? 2 : 0, draw: (c) => drawStallFront(c, ch, { awning: a, silk: true }) });
  for (let ch = 0; ch < 6; ch++) cells.push({ label: `${CHAIN_IDS[ch]} CLOSED`, w: STALL_W, h: STALL_H, zoom: 0, draw: (c) => drawStallFront(c, ch, { closed: true }) });
  for (const silk of [false, true])
    cells.push({
      label: silk ? 'STREET AT 52 PT, SILK' : 'STREET AT 52 PT',
      w: 6 * 56,
      h: 36,
      zoom: 0,
      draw: (c) =>
        CHAIN_IDS.forEach((_, ch) =>
          at(c, -3 * 56 + 28 + ch * 56, 0, 52 / 60, 0, (q) => {
            drawStallFront(q, ch, { awning: 0, silk, closed: ch >= 4 });
            if (ch < 4) at(q, STALL_MINDER.x, STALL_MINDER.y, 1, 0, (z) => drawMinderHead(z, ch, STALL_MINDER.size));
          }),
        ),
    });
  return { title: 'Stall fronts: 3 awnings, silk, closed', cells };
}

/**
 * A TALL front with everything the play canvas lays on it, in the canvas's own order: the front,
 * the minder's bust (cut flat along its box), the counter strip over the bust, the till, then the
 * badges (`STALL_KITS.tall`). For the sheets and the previews; the app draws these from the atlases.
 */
export function drawTallStallDressed(c: SkCanvas, chain: number, o: StallOptions & { till?: number; shelf?: number; waiting?: boolean; up?: boolean; minder?: boolean } = {}): void {
  const K = STALL_KITS.tall;
  drawStallFront(c, chain, { awning: o.awning, silk: o.silk, closed: o.closed, tall: true });
  if (o.closed) return;
  if (o.minder !== false) {
    at(c, K.minder.x, K.minder.y, K.minder.size / (BEAST_BOX * 2), 0, (q) => {
      q.save();
      q.clipRect({ x: -BEAST_BOX, y: -BEAST_BOX, width: BEAST_BOX * 2, height: BEAST_BOX * 2 }, ClipOp.Intersect, true);
      drawMinder(q, chain);
      q.restore();
    });
    drawStallCounter(c, chain);
    at(c, K.till.x, K.till.y, K.till.scale, 0, (q) => drawTill(q, o.till ?? 2));
  }
  if (o.shelf) at(c, K.badge.x, K.badge.y, 1, 0, (q) => drawShelfBadge(q, o.shelf ?? 0));
  if (o.waiting) at(c, K.pip.x, K.pip.y, 1, 0, (q) => drawWaitingPip(q));
  if (o.up) at(c, K.up.x, K.up.y, 1, 0, (q) => drawBadgeUp(q));
}

function tallStalls(): Section {
  const cells: Cell[] = [];
  const W = STALL_W;
  const H = STALL_TALL_H;
  for (let ch = 0; ch < 6; ch++)
    for (const a of [0, 1, 2] as const) cells.push({ label: `${CHAIN_IDS[ch]} ${a}`, w: W, h: H, zoom: ch === 0 ? 2 : 0, draw: (c) => drawStallFront(c, ch, { awning: a, tall: true }) });
  for (let ch = 0; ch < 6; ch++) cells.push({ label: `${CHAIN_IDS[ch]} SILK ${ch % 3}`, w: W, h: H, zoom: ch === 0 ? 2 : 0, draw: (c) => drawStallFront(c, ch, { awning: (ch % 3) as 0 | 1 | 2, silk: true, tall: true }) });
  for (let ch = 0; ch < 6; ch++) cells.push({ label: `${CHAIN_IDS[ch]} CLOSED`, w: W, h: H, zoom: ch === 0 ? 2 : 0, draw: (c) => drawStallFront(c, ch, { closed: true, tall: true }) });
  cells.push({ label: 'DRESSED: MINDER, COUNTER, TILL, BADGES', w: W + 4, h: H + 4, zoom: 3, draw: (c) => drawTallStallDressed(c, 1, { awning: 1, till: 3, shelf: 6, waiting: true, up: true }) });
  for (let ch = 0; ch < 6; ch++) cells.push({ label: `COUNTER ${CHAIN_IDS[ch]}`, w: W, h: 20, zoom: 0, draw: (c) => at(c, 0, -(STALL_KITS.tall.counter?.y ?? 0), 1, 0, (q) => drawStallCounter(q, ch)) });
  for (const [w, silk] of [[60, false], [66, false], [60, true]] as const)
    cells.push({
      label: `TALL STREET AT ${w} PT${silk ? ', SILK' : ''}`,
      w: 6 * (w + 4),
      h: (H * w) / 60 + 4,
      zoom: 0,
      draw: (c) =>
        CHAIN_IDS.forEach((_, ch) =>
          at(c, -3 * (w + 4) + (w + 4) / 2 + ch * (w + 4), 0, w / 60, 0, (q) =>
            drawTallStallDressed(q, ch, { awning: (ch % 3) as 0 | 1 | 2, silk, closed: ch >= 5, till: ch + 1, shelf: ch === 1 ? 6 : 0, waiting: ch === 0, up: ch === 2 || ch === 3, minder: ch !== 4 }),
          ),
        ),
    });
  return { title: 'Tall stall fronts: 60 x 66, three awnings, silk, closed, dressed', cells };
}

function animals(): Section {
  const cells: Cell[] = [];
  for (const sp of CUSTOMER_SPECIES) for (let k = 0; k < COATS; k++) cells.push({ label: `${sp} ${k}`, w: 54, h: 54, zoom: k === 0 ? 1.5 : 0, draw: (c) => drawCustomer(c, sp, k) });
  for (const sp of CUSTOMER_SPECIES) for (let k = 0; k < COATS; k++) cells.push({ label: `${sp} ${k} HAPPY`, w: 54, h: 54, zoom: k === 0 ? 1.5 : 0, draw: (c) => drawCustomer(c, sp, k, 'happy') });
  for (const m of MINDERS) cells.push({ label: m.name, w: 54, h: 54, zoom: 1.5, draw: (c) => drawMinder(c, m.chain) });
  cells.push({ label: 'PAPER DRAGON', w: 54, h: 54, zoom: 2, draw: (c) => drawDragon(c) });
  cells.push({ label: 'DRAGON HAPPY', w: 54, h: 54, zoom: 2, draw: (c) => drawDragon(c, 'happy') });
  const bust = STALL_KITS.tall.minder.size;
  for (const m of MINDERS)
    cells.push({
      label: `BUST ${m.name.split(' ').pop()}`,
      w: bust,
      h: bust,
      zoom: 2,
      draw: (c) => {
        c.save();
        c.clipRect({ x: -bust / 2, y: -bust / 2, width: bust, height: bust }, ClipOp.Intersect, true);
        c.scale(bust / (BEAST_BOX * 2), bust / (BEAST_BOX * 2));
        drawMinder(c, m.chain);
        c.restore();
      },
    });
  for (const m of MINDERS) cells.push({ label: `HEAD ${m.name.split(' ').pop()}`, w: 22, h: 22, zoom: 2, draw: (c) => drawMinderHead(c, m.chain, 20) });
  for (let wg = 0; wg < FIREFLY_WINGS; wg++) cells.push({ label: `FIREFLY ${wg}`, w: 38, h: 38, zoom: wg === 1 ? 2 : 0, draw: (c) => drawFirefly(c, 1, wg / (FIREFLY_WINGS - 1)) });
  cells.push({ label: 'TRAIL', w: 12, h: 12, zoom: 3, draw: (c) => drawTrailPiece(c) });
  return { title: 'Animals: customers, minders, dragon, firefly', cells };
}

function street(): Section {
  const cells: Cell[] = [];
  cells.push({ label: 'STREET 375 X 156', w: 375, h: 156, zoom: 0, draw: (c) => at(c, -187.5, -78, 1, 0, (q) => drawStreet(q, 375, 156)) });
  cells.push({ label: 'COUNTER', w: 68, h: 12, zoom: 2, draw: (c) => at(c, -34, -5, 1, 0, (q) => drawCounter(q, 68)) });
  cells.push({ label: 'TICKET', w: 66, h: 100, zoom: 2, draw: (c) => at(c, -32, -48, 1, 0, (q) => drawTicket(q, 64, 96)) });
  cells.push({ label: 'PARADE TICKET', w: 66, h: 100, zoom: 0, draw: (c) => at(c, -32, -48, 1, 0, (q) => drawTicket(q, 64, 96, { gold: true })) });
  for (const [n, tight] of [[1, false], [2, false], [3, false], [1, true], [2, true], [3, true]] as const) {
    const h = tight ? 30 + 21 * n : 33 + 24 * n;
    cells.push({ label: `${n} ROW${n > 1 ? 'S' : ''} ${h}`, w: 68, h: h + 8, zoom: n === 2 && !tight ? 2 : 0, draw: (c) => at(c, -32, -h / 2 + 1, 1, 0, (q) => drawFilledTicket(q, 64, h, n, n === 3)) });
  }
  cells.push({ label: 'STAMP', w: 44, h: 44, zoom: 2, draw: (c) => drawFilledStamp(c, 18, 'FILLED') });
  cells.push({ label: 'STAMP PLAIN', w: 44, h: 44, zoom: 0, draw: (c) => drawFilledStamp(c, 18) });
  cells.push({
    label: 'STAMP GOLD',
    w: 66,
    h: 60,
    zoom: 2,
    draw: (c) => {
      at(c, -32, -28, 1, 0, (q) => drawTicket(q, 64, 57, { rows: 1 }));
      drawFilledStamp(c, 18, 'FILLED', 1, true);
    },
  });
  cells.push({ label: 'STAMP GOLD PLAIN', w: 44, h: 44, zoom: 0, draw: (c) => drawFilledStamp(c, 18, '', 1, true) });
  for (let f = 0; f < FOLD_FRAMES; f++) cells.push({ label: `FOLD ${f}`, w: 70, h: 100, zoom: 0, draw: (c) => drawTicketFold(c, f) });
  cells.push({ label: 'FLYING LANTERN', w: 30, h: 36, zoom: 2, draw: (c) => drawFlyingLantern(c) });
  cells.push({ label: 'BANNER', w: 52, h: 116, zoom: 1.5, draw: (c) => at(c, -26, -58, 1, 0, (q) => drawFestivalBanner(q, 52, 116)) });
  cells.push({ label: 'BANNER LIT', w: 52, h: 116, zoom: 0, draw: (c) => at(c, -26, -58, 1, 0, (q) => drawFestivalBanner(q, 52, 116, { lit: true })) });
  for (const e of EFFECTS) cells.push({ label: `MOMENT ${e}`, w: 54, h: 54, zoom: 0, draw: (c) => drawEffect(c, e) });
  cells.push({ label: 'NEW TAG', w: 24, h: 12, zoom: 3, draw: (c) => drawNewTag(c) });
  for (const look of ['lit', 'unlit', 'moon', 'gold'] as const) cells.push({ label: `LANTERN ${look}`, w: 24, h: 30, zoom: 2, draw: (c) => drawLantern(c, 7, { look }) });
  return { title: 'Street: backdrop and wire, counter, ticket, stamp, fold, banner', cells };
}

/** A ticket of `n` rows with goods, pips' room, a tick and a price, as the play canvas fills it (for the sheets). */
function drawFilledTicket(c: SkCanvas, w: number, h: number, n: number, gold = false): void {
  drawTicket(c, w, h, { rows: n, gold });
  const L = ticketLayout(w, h, n);
  const lines: [number, number][] = [[0, 3], [1, 4], [2, 2]];
  for (let i = 0; i < n; i++) {
    const row = L.rows[i];
    const s = Math.min(24, row.h + 3) / (GOOD_BOX * 2);
    at(c, row.x + 13, row.y + row.h / 2, s, 0, (q) => drawGood(q, lines[i][0], lines[i][1], { pip: false }));
    drawTierPip(c, Math.min(4, lines[i][1]), row.x + 40, row.y + row.h / 2, 0.9);
    if (i === 0 && n > 1) at(c, row.x + 20, row.y + row.h / 2 + 4, 1, 0, (q) => drawTick(q, 10));
  }
  const p = L.price;
  drawLetters(c, ['12', '316', '4.67K'][n - 1], p.x + p.w / 2, p.y + (p.h - 8) / 2, { size: 8, color: NIGHT.ink, align: 'center', weight: 0.22 });
}

/**
 * The tall street as a 390 pt phone shows it, from the kit alone (no layout): the street with a
 * 66 pt band, six tall fronts at 60 pt, and four customers at 1.35 times their box holding tickets
 * of one to three rows on their counters, the third just paid. A preview for the sheets.
 */
export function drawTallStreetPreview(c: SkCanvas, w = 390, h = 236): void {
  const band = STALL_TALL_H;
  drawStreet(c, w, h, { band, lanterns: Math.round(w / 48), lit: 5 });
  const fw = 60;
  const gap = (w - 6 * fw) / 7;
  CHAIN_IDS.forEach((_, ch) =>
    at(c, gap + fw / 2 + ch * (fw + gap), band / 2 + 1, 1, 0, (q) =>
      drawTallStallDressed(q, ch, { awning: ([0, 1, 2, 1, 0, 0] as const)[ch], closed: ch >= 4, till: ch + 1, shelf: ch === 1 ? 4 : 0, waiting: ch === 0, up: ch === 2 }),
    ),
  );
  const cw = 72;
  const x0 = 70;
  const who: [Species, number, number, boolean][] = [['fox', 0, 1, false], ['hedgehog', 1, 2, false], ['otter', 0, 1, true], ['owl', 2, 3, false]];
  who.forEach(([sp, coat, n, paid], j) => {
    const x = x0 + j * (cw + 4);
    const th = 33 + 24 * n;
    const ty = h - th - 2;
    at(c, x + cw / 2, ty - 16, 1.35, 0, (q) => drawCustomer(q, sp, coat, paid ? 'happy' : 'calm'));
    at(c, x, h - 10, 1, 0, (q) => drawCounter(q, cw));
    at(c, x + 4, ty, 1, 0, (q) => drawFilledTicket(q, cw - 8, th, n));
    if (paid) at(c, x + cw / 2, ty + th / 2 - 4, 1, 0, (q) => drawFilledStamp(q, 18, 'FILLED', 1, true));
  });
  at(c, 10, h - 122, 1, 0, (q) => drawFestivalBanner(q, 52, 116));
}

function board(): Section {
  const cells: Cell[] = [];
  cells.push({ label: 'CELL', w: 48, h: 48, zoom: 2, draw: (c) => drawCellTile(c, 48) });
  cells.push({ label: 'CELL ALT', w: 48, h: 48, zoom: 2, draw: (c) => drawCellTile(c, 48, true) });
  cells.push({
    label: 'BOARD: CHECKER ON THE TRAY, 51 PT',
    w: 5 * 51 + 10,
    h: 3 * 51 + 10,
    zoom: 0,
    draw: (c) =>
      at(c, -2.5 * 51, -1.5 * 51, 1, 0, (q) => {
        drawBoardBase(q, 5, 3, 51);
        for (let r = 0; r < 3; r++)
          for (let col = 0; col < 5; col++)
            at(q, col * 51 + 25.5, r * 51 + 25.5, 1, 0, (z) => {
              drawCellTile(z, 51, (r + col) % 2 === 1);
              if ((r * 5 + col) % 4 !== 3) at(z, 0, 0, 51 / 48, 0, (g) => drawGood(g, (r * 5 + col) % 6, 1 + ((r * 2 + col) % 8)));
            });
      }),
  });
  cells.push({ label: 'SHUTTER', w: 48, h: 48, zoom: 2, draw: (c) => drawShutter(c, 48) });
  cells.push({ label: 'NEXT SHUTTER', w: 48, h: 48, zoom: 2, draw: (c) => drawShutter(c, 48, { next: true }) });
  cells.push({ label: 'MOON GATE (2 CELLS)', w: 48, h: 96, zoom: 1, draw: (c) => drawMoonGate(c, 48) });
  cells.push({ label: 'BRAZIER', w: 48, h: 48, zoom: 2, draw: (c) => drawBrazier(c, 48) });
  cells.push({ label: 'BASKET', w: 48, h: 48, zoom: 2, draw: (c) => drawBasket(c) });
  cells.push({ label: 'UNDO', w: 58, h: 24, zoom: 2, draw: (c) => drawUndoChip(c) });
  cells.push({ label: 'GIFT BAG 3', w: 48, h: 48, zoom: 2, draw: (c) => drawGiftBag(c, 3) });
  cells.push({ label: 'GIFT BAG 4', w: 48, h: 48, zoom: 0, draw: (c) => drawGiftBag(c, 4) });
  cells.push({ label: 'LUCKY SPARK', w: 40, h: 40, zoom: 2, draw: (c) => drawLuckySpark(c) });
  cells.push({ label: 'COIN', w: 14, h: 14, zoom: 3, draw: (c) => drawCoin(c) });
  cells.push({ label: 'PURSE', w: 26, h: 26, zoom: 2, draw: (c) => drawPurse(c) });
  cells.push({ label: 'MATCH GLOW', w: 48, h: 48, zoom: 0, draw: (c) => { drawCellTile(c, 47); drawMatchGlow(c, 47); drawGood(c, 0, 2); } });
  cells.push({ label: 'TARGET', w: 48, h: 48, zoom: 0, draw: (c) => { drawCellTile(c, 47); drawTargetOutline(c, 47); } });
  cells.push({ label: 'ARMED', w: 48, h: 48, zoom: 0, draw: (c) => { drawCellTile(c, 47); drawGood(c, 1, 3); drawArmedRing(c, 47); } });
  return { title: 'Board: tiles, shutters, blocks, basket, undo, gift bag, spark, coin, purse, marks', cells };
}

function moments(): Section {
  const cells: Cell[] = [];
  cells.push({ label: 'RING', w: 52, h: 52, zoom: 0, draw: (c) => drawRing(c) });
  cells.push({ label: 'STAR', w: 16, h: 16, zoom: 3, draw: (c) => drawStar(c) });
  cells.push({ label: 'DOT', w: 8, h: 8, zoom: 3, draw: (c) => drawDot(c) });
  cells.push({ label: 'BIT', w: 10, h: 10, zoom: 3, draw: (c) => drawBit(c) });
  cells.push({ label: 'GLINT', w: 12, h: 12, zoom: 3, draw: (c) => drawGlint(c) });
  cells.push({ label: 'HEART', w: 14, h: 14, zoom: 3, draw: (c) => drawHeart(c, 5.6) });
  cells.push({ label: 'COIN', w: 15, h: 15, zoom: 3, draw: (c) => drawCoin(c) });
  cells.push({ label: 'COIN BIG', w: 20, h: 20, zoom: 3, draw: (c) => drawCoinBig(c) });
  cells.push({ label: 'MOONSTONE', w: 18, h: 18, zoom: 3, draw: (c) => drawMoonstone(c, 6.4) });
  cells.push({ label: 'BADGE UP', w: 18, h: 18, zoom: 3, draw: (c) => drawBadgeUp(c) });
  cells.push({ label: 'BADGE DOT', w: 10, h: 10, zoom: 3, draw: (c) => drawBadgeDot(c) });
  // The white pieces as the play canvas tints them: a burst in three chains' colours.
  cells.push({
    label: 'TINTED AS IN PLAY (THE CANVAS MODULATES)',
    w: 150,
    h: 56,
    zoom: 0,
    draw: (c) => {
      const tints = [CHAIN.grill.main, CHAIN.tea.main, CHAIN.sweets.main];
      tints.forEach((t, i) => {
        const x = -50 + i * 50;
        const paint = stroke(t, 1);
        paint.setColorFilter(Skia.ColorFilter.MakeBlend(Skia.Color(t), BlendMode.Modulate));
        c.saveLayer(paint);
        at(c, x, 0, 0.9, 0, (q) => drawRing(q));
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2 + i;
          at(c, x + Math.cos(a) * 15, Math.sin(a) * 15, 0.9, k * 30, (q) => (k % 3 === 0 ? drawStar(q) : k % 3 === 1 ? drawBit(q) : drawDot(q)));
        }
        c.restore();
      });
    },
  });
  return { title: 'Moments and badges: ring, star, dot, bit, glint, heart, coins, moonstone, badges', cells };
}

function shop(): Section {
  const cells: Cell[] = [];
  cells.push({ label: 'MOONSTONE', w: 24, h: 24, zoom: 3, draw: (c) => drawMoonstone(c, 9) });
  const packs: [string, (c: SkCanvas) => void][] = [
    ['STONES 1', drawStonesHandful],
    ['STONES 2', drawStonesBowl],
    ['STONES 3', drawStonesJar],
    ['STONES 4', drawStonesLantern],
    ['STONES 5', drawStonesCart],
    ['STONES 6', drawStonesWagon],
    ['POUCH 1', drawPouchSmall],
    ['POUCH 2', drawPouchFull],
    ['POUCH 3', drawPouchHeap],
    ['WELCOME', drawWelcomePack],
    ['SEAL', drawSeal],
    ['BUNDLE', drawBundle],
    ['DAILY', drawDailyGift],
    ['VIDEO', drawVideoMark],
    ['COG', drawCog],
  ];
  for (const [label, draw] of packs) cells.push({ label, w: 48, h: 48, zoom: 2, draw });
  return { title: 'Shop: the Moonstone and its packs, coin pouches, the pack, the seal, the bundle, daily, video, cog', cells };
}

/**
 * The Moon Pack at its four steps and the Loyalty Card's pieces: each as a card draws it, and the
 * bar forms at the sizes the bars show them (the Moon Pack at the 13 and 17 pt it is drawn at in
 * the top bar's 18 and 22 pt squares, and at 22 pt for a look at the form; the Moon Card at 24,
 * the Loyalty Card at 20, one mark at 16, the lock at 14).
 */
function cards(): Section {
  const cells: Cell[] = [];
  for (let k = 0; k < MOON_PACK_STEPS; k++) cells.push({ label: `MOON PACK ${k}`, w: 48, h: 48, zoom: 2, draw: (c) => drawMoonPack(c, k) });
  for (const s of [13, 17, 22]) for (let k = 0; k < MOON_PACK_STEPS; k++) cells.push({ label: `BAR ${s} PT ${k}`, w: s, h: s, zoom: 3, draw: (c) => at(c, 0, 0, s / 48, 0, (q) => drawMoonPack(q, k, { small: true })) });
  cells.push({ label: 'LOYALTY', w: 48, h: 48, zoom: 2, draw: (c) => drawLoyaltyCard(c) });
  cells.push({ label: 'IN ITS CHIP', w: 20, h: 20, zoom: 3, draw: (c) => at(c, 0, 0, 20 / 48, 0, (q) => drawLoyaltyCard(q, { small: true })) });
  cells.push({ label: 'MOON CARD', w: 48, h: 48, zoom: 2, draw: (c) => drawMoonCard(c) });
  cells.push({ label: 'MOON CARD SMALL', w: 24, h: 24, zoom: 3, draw: (c) => at(c, 0, 0, 24 / 48, 0, (q) => drawMoonCard(q, { small: true })) });
  cells.push({ label: 'MARK', w: 16, h: 16, zoom: 3, draw: (c) => drawMark(c, 6.8) });
  cells.push({ label: 'LOCK', w: 14, h: 14, zoom: 3, draw: (c) => drawLock(c, 14) });
  return { title: 'Moon Pack and Loyalty Card: four steps, the card, the Moon Card, a mark, the lock, bar forms', cells };
}

function spokes(): Section {
  const cells: Cell[] = [];
  cells.push({ label: 'LADDER', w: 54, h: 300, zoom: 0, draw: (c) => at(c, -27, -150, 1, 0, (q) => drawLadder(q, 54, 300, ['found', 'found', 'found', 'next', 'unknown', 'unknown', 'unknown', 'unknown'])) });
  for (const s of ['found', 'next', 'unknown'] as const) cells.push({ label: `RUNG ${s}`, w: 60, h: 36, zoom: 1.5, draw: (c) => drawRung(c, 56, s, { best: s === 'found' }) });
  cells.push({
    label: 'LANTERN GATE',
    w: 300,
    h: 220,
    zoom: 0,
    draw: (c) =>
      at(c, -150, -110, 1, 0, (q) => {
        drawLanternArch(q, 300, 220);
        archHooks(300, 220).forEach((p, i) => at(q, p.x, p.y, 1, 0, (k) => drawGateLantern(k, i < 7)));
      }),
  });
  cells.push({ label: 'SCROLL', w: 160, h: 220, zoom: 0, draw: (c) => at(c, -80, -110, 1, 0, (q) => drawScroll(q, 160, 220)) });
  for (const s of ['rectangle', 'moongate', 'hearth'] as const) cells.push({ label: s, w: 76, h: 86, zoom: 0, draw: (c) => at(c, -35, -40, 1, 0, (q) => drawSeasonBoard(q, s, 10)) });
  for (let s = 0; s < 4; s++) cells.push({ label: `PIECE ${s}`, w: 48, h: 48, zoom: 1.5, draw: (c) => drawSeasonPiece(c, s) });
  for (const p of PARTICLES) cells.push({ label: p, w: 12, h: 12, zoom: 3, draw: (c) => drawParticle(c, p) });
  return { title: 'Spokes: ladder book, lantern gate, season scroll, pieces, particles', cells };
}

function loading(): Section {
  const cells: Cell[] = [];
  for (const p of [0.15, 0.6, 1]) cells.push({ label: `LOADING ${Math.round(p * LOADING_LANTERNS)}/${LOADING_LANTERNS}`, w: 188, h: 334, zoom: 0, draw: (c) => at(c, -94, -167, 0.5, 0, (q) => drawLoadingScreen(q, 375, 667, p, 'Lantern Row')) });
  return { title: 'Loading screen', cells };
}
