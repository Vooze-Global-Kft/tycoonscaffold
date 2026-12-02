/**
 * The beats of the play canvas (spec 4.2, 3.1), each short and never blocking input, composed from
 * tweens (./effects.ts) for one batch of the rules' events (src/state/modeEvents.ts: the tick's and
 * every action's MergeEvents, the same ones src/modes/merge/fx.ts turns into sounds). Nothing here
 * guesses from a change of state: a beat plays because the rules said it happened.
 *
 * `beatsFor` is pure: it returns the tweens to queue, the cells to keep out of the still goods
 * picture while a good flies into them, and the paid tickets that need their snapshot.
 */
import * as R from '../../../engine/merge';
import { goodSprite, minderHeadSprite } from '../art/atlas';
import { GOOD_BOX } from '../art/goods.draw';
import { CHAIN, CHAIN_IDS, NIGHT } from '../art/palette';
import { bannerGrid, ticketLayout } from '../art/street.draw';
import { rectToPlay, type MergeLayout } from '../layout';
import { E_BACK, E_IN, E_INOUT, E_LINEAR, E_OUT, E_SPRING, K_ARRIVE, K_FRONT, K_HAPPY, K_LEAVE, K_PAID, K_POP, K_SHAKE, burst, marker, sprite, tintOf, type Tween } from './effects';
import { cellCentre, centreOf, counterCount, counterParts, FLOAT_SCALE } from './geometry';

type T = Omit<Tween, 'id'>;
type Pt = { x: number; y: number };

export interface BeatContext {
  L: MergeLayout;
  /** Counters at the street now. */
  counters: number;
  /** Where the purse and the Ladder Book button are (coins and stamps fly there). */
  purse: Pt;
  book: Pt;
  /** The floating good's centre when the finger let go (a drag), or null (tap-tap: the good leaves its cell). */
  from: Pt | null;
  /** The cell the dropped good came from (drag or tap-tap), or null for events of the tick. */
  fromCell: number | null;
  /** Festival lines shown as icons (the Steamer is open), and how many. */
  bannerLines: boolean;
  /** A free paid-ticket slot (0 or 1). */
  paidSlot: number;
}

export interface Beats {
  tweens: T[];
  /** Cells to leave out of the goods picture for `ms` (a good is on its way into them). */
  hide: { cell: number; ms: number }[];
  /** Paid tickets: counter, the ticket as paid, the coins paid, the slot its snapshot and its customer's send-off use, and where the pay figure rises from. */
  paid: { counter: number; ticket: R.Ticket; coins: number; slot: number; at: Pt }[];
  /** Sounds timed to a beat (spec 6.2 `coins`: the clay coins land in the purse), `ms` after the batch. */
  sounds: { key: 'coins'; ms: number }[];
  /** Coins landing in the purse, `ms` after the batch: the purse bumps (pop/feel.ts `pulse`). */
  lands: { ms: number; strength: number }[];
  /** Merges of this batch, in order: where, the good made, whether luck or a Spark lifted it (the streak and its callouts are the canvas's). */
  merges: { at: Pt; good: R.Good; lucky: boolean }[];
}

/** The star colours of a chain's merge: lantern gold first (a pale chain's stars would read as grey on the board), then its light and its main colour. */
function tintsOf(c: number): number[] {
  const col = CHAIN[CHAIN_IDS[Math.max(0, Math.min(CHAIN_IDS.length - 1, c))]];
  return [tintOf(NIGHT.amber), tintOf(col.light), tintOf(NIGHT.amberPale), tintOf(col.main)];
}
const GOLD = [tintOf(NIGHT.amber), tintOf(NIGHT.flame), tintOf(NIGHT.amberPale), tintOf(NIGHT.white)];
const PARTY = [tintOf(NIGHT.amber), tintOf(NIGHT.paperLight), tintOf('#5FD9A0'), tintOf('#7FB6FF'), tintOf('#FF8FB1')];

const ms = (s: number) => Math.round(s * 1000);

export function beatsFor(events: readonly R.MergeEvent[], x: BeatContext): Beats {
  const out: Beats = { tweens: [], hide: [], paid: [], sounds: [], lands: [], merges: [] };
  const L = x.L;
  const cell = L.board.cell;
  const cs = cell / (GOOD_BOX * 2);
  const fxs = cell / 52;
  const cols = L.counters[counterCount(x.counters)];
  const tw = out.tweens;
  // The dropped good's source: the floating good, or its cell (tap-tap).
  const src = (): Pt | null => x.from ?? (x.fromCell !== null ? cellCentre(L, x.fromCell) : null);
  const srcScale = x.from ? cs * FLOAT_SCALE : cs;
  /** The held good lands in a cell: a quick drop from where it floats. Returns the landing time. */
  const land = (good: R.Good, to: number): number => {
    const s = src();
    if (!s) return 0;
    const d = 0.09;
    tw.push(sprite(0, goodSprite(good.c, good.k), s, cellCentre(L, to), d, { a0: srcScale, a1: cs, ease: E_LINEAR }));
    return d;
  };
  /** A stall front's centre and a bump of depth `a`. */
  const frontBump = (c: number, a: number, delay = 0): Pt | null => {
    const f = L.fronts[c];
    if (!f) return null;
    tw.push(marker(K_FRONT, c, a > 0.1 ? 0.55 : 0.34, delay, a));
    return centreOf(f);
  };
  let paidSlot = x.paidSlot;
  let lastMerge: number | null = null;
  let drops = 0;

  for (const e of events) {
    switch (e.type) {
      case 'merge': {
        const c = cellCentre(L, e.cell);
        lastMerge = e.cell;
        const k = e.made.k;
        const lifted = e.lucky || e.spark;
        // The held good drops onto its twin (same good one tier down), then the new one springs out of a ring of stars.
        const t0 = land({ c: e.made.c, k: Math.max(1, k - (e.lucky ? 2 : 1) - (e.spark ? 1 : 0)) }, e.cell);
        const pop = 0.36;
        out.hide.push({ cell: e.cell, ms: ms(t0 + pop) });
        tw.push(sprite(1, 'fx-ring', c, c, 0.36, { a0: fxs * 0.3, a1: fxs * (1.15 + k * 0.07), o0: 0.95, o1: 0, delay: t0 }));
        tw.push(sprite(1, 'fx-puff', c, { x: c.x, y: c.y - 4 }, 0.45, { a0: fxs * 0.6, a1: fxs * 1.55, o0: 0.8, o1: 0, delay: t0 }));
        tw.push(sprite(0, goodSprite(e.made.c, k), c, c, pop, { a0: cs * (1.42 + k * 0.02), a1: cs, ease: E_SPRING, delay: t0 }));
        tw.push(...burst('fx-star', c, 5 + k, cell * (0.62 + k * 0.05), { delay: t0 + 0.02, size: fxs * (0.85 + k * 0.05), tints: tintsOf(e.made.c), seed: e.cell * 13 + k, d: 0.5 + k * 0.02 }));
        if (k >= 5) tw.push(...burst('fx-glint', c, 3 + (k - 4), cell * 0.95, { delay: t0 + 0.08, size: fxs * 1.1, tints: GOLD, seed: e.cell * 7 + k, fall: -cell * 0.1, d: 0.7 }));
        if (lifted) {
          tw.push(sprite(1, 'fx-flash', c, c, 0.5, { a0: fxs * 0.5, a1: fxs * 1.9, o0: 1, o1: 0, delay: t0 + 0.04, spin: 0.6 }));
          tw.push(sprite(1, 'fx-flash', c, c, 0.4, { a0: fxs * 0.3, a1: fxs * 1.2, o0: 0.9, o1: 0, delay: t0 + 0.16, spin: -0.5 }));
          tw.push(...burst('fx-dot', c, 12, cell * 1.3, { delay: t0 + 0.05, size: fxs * 1.2, tints: GOLD, seed: e.cell + 91, d: 0.7 }));
        }
        if (k >= R.TIERS) {
          // The tier-8 burst: small lanterns flung out on a warm ring and a shower of paper, under a second.
          tw.push(sprite(1, 'fx-burst', c, c, 0.85, { a0: fxs * 0.8, a1: fxs * 2.4, o0: 1, o1: 0, delay: t0 + 0.05, spin: 0.4 }));
          tw.push(sprite(1, 'fx-flash', c, c, 0.6, { a0: fxs * 1, a1: fxs * 2.1, o0: 0.8, o1: 0, delay: t0 + 0.1 }));
          tw.push(...burst('fx-bit', c, 16, cell * 1.9, { delay: t0 + 0.08, size: fxs * 1.3, tints: PARTY, seed: e.cell + 5, fall: cell * 0.9, d: 0.95 }));
        }
        out.merges.push({ at: c, good: { c: e.made.c, k }, lucky: lifted });
        break;
      }
      case 'discovery': {
        // The first-ever good's stamp flies to the Book button (3.1: "Twin Skewer stamps into the Ladder Book corner").
        const at = lastMerge !== null ? cellCentre(L, lastMerge) : null;
        if (!at) break;
        tw.push(sprite(1, 'stamp', at, at, 0.22, { a0: 1.5, a1: 0.95, o0: 0, o1: 0.95, delay: 0.25 }));
        tw.push(sprite(1, 'stamp', at, x.book, 0.7, { a0: 0.95, a1: 0.5, o0: 0.95, o1: 0.4, arc: 46, ease: E_INOUT, delay: 0.55 }));
        tw.push(sprite(0, goodSprite(e.good.c, e.good.k), at, x.book, 0.7, { a0: cs * 0.6, a1: cs * 0.35, o0: 1, o1: 0.5, arc: 46, ease: E_INOUT, delay: 0.55 }));
        break;
      }
      case 'drop':
      case 'released':
      case 'giftGoodPlaced': {
        const good = e.type === 'giftGoodPlaced' ? e.good : { c: e.c, k: e.k };
        const to = cellCentre(L, e.cell);
        const rail = { x: to.x, y: L.board.y + 2 };
        // A rush of drops in one batch (the gear rush, a shelf emptying) lands as a patter, not as one frame.
        const wait = Math.min(0.5, drops * 0.045);
        drops++;
        const d = Math.min(0.46, 0.2 + Math.floor(e.cell / R.BOARD_COLS) * 0.05);
        tw.push(sprite(1, 'fx-rise', { x: to.x, y: L.board.y + cell * 0.35 }, { x: to.x, y: L.board.y + cell * 0.3 }, d + 0.15, { a0: fxs * 0.7, a1: fxs * 0.9, o0: 0.75, o1: 0, delay: wait }));
        tw.push(sprite(0, goodSprite(good.c, good.k), rail, to, d, { a0: cs * 0.35, a1: cs, o0: 0.6, o1: 1, ease: E_SPRING, delay: wait }));
        out.hide.push({ cell: e.cell, ms: ms(wait + d) });
        // The stall that made it gives a little heave (a gift's good comes from no stall).
        if (e.type !== 'giftGoodPlaced' && wait === 0) frontBump(e.c, 0.045);
        break;
      }
      case 'move': {
        const t = land(x.fromCell !== null ? goodAt(events, e.to) : { c: 0, k: 1 }, e.to);
        if (t > 0) out.hide.push({ cell: e.to, ms: ms(t) });
        break;
      }
      case 'swap': {
        // The held good lands; the one it met slides back to where the held one came from.
        const held = goodAt(events, e.to);
        const t = land(held, e.to);
        if (t > 0) out.hide.push({ cell: e.to, ms: ms(t) });
        const other = goodAt(events, e.from);
        tw.push(sprite(0, goodSprite(other.c, other.k), cellCentre(L, e.to), cellCentre(L, e.from), 0.2, { a0: cs, a1: cs, arc: cell * 0.18, ease: E_INOUT }));
        out.hide.push({ cell: e.from, ms: ms(0.2) });
        break;
      }
      case 'return': {
        // Nothing changed: the held good goes home.
        const s = src();
        if (!s || !x.from) break;
        const g = goodAt(events, e.from);
        tw.push(sprite(0, goodSprite(g.c, g.k), s, cellCentre(L, e.from), 0.2, { a0: srcScale, a1: cs }));
        out.hide.push({ cell: e.from, ms: ms(0.2) });
        break;
      }
      case 'ticketShake': {
        tw.push(marker(K_SHAKE, e.counter, 0.75));
        const s = src();
        const g = x.fromCell !== null ? goodAt(events, x.fromCell) : null;
        if (s && g && x.from && x.fromCell !== null) {
          tw.push(sprite(0, goodSprite(g.c, g.k), s, cellCentre(L, x.fromCell), 0.22, { a0: srcScale, a1: cs }));
          out.hide.push({ cell: x.fromCell, ms: ms(0.22) });
        }
        break;
      }
      case 'lineFill': {
        const r = cols[e.counter];
        const good = lineGood(events, e.counter, e.line);
        const s = src();
        if (!r || !good) break;
        const n = lineCount(events, e.counter);
        const t = counterParts(r, L.customer, n).ticket;
        const row = ticketLayout(t.w, t.h, n).rows[Math.min(2, e.line)];
        const to = { x: t.x + row.x + 13, y: t.y + row.y + row.h / 2 };
        // The good flies to its line; the ticket swells, the customer gives a little hop, stars pop at the line.
        if (s) tw.push(sprite(0, goodSprite(good.c, good.k), s, to, 0.22, { a0: srcScale, a1: 0.5, ease: E_INOUT }));
        tw.push(sprite(1, 'fx-flash', to, to, 0.3, { a0: 0.3, a1: 0.8, o0: 0.9, o1: 0, delay: 0.2 }));
        tw.push(...burst('fx-star', to, 5, 22, { delay: 0.2, size: 0.8, tints: tintsOf(good.c), seed: e.counter * 3 + e.line }));
        tw.push(marker(K_POP, e.counter, 0.26, 0.18));
        tw.push(marker(K_HAPPY, e.counter, 0.36, 0.2, 6, 1));
        break;
      }
      case 'ticketPaid': {
        const r = cols[e.counter];
        if (!r) break;
        const parts = counterParts(r, L.customer, e.ticket.lines.length);
        const t = parts.ticket;
        const c = centreOf(t);
        const slot = paidSlot;
        paidSlot = (paidSlot + 1) % 2;
        out.paid.push({ counter: e.counter, ticket: e.ticket, coins: e.coins, slot, at: { x: c.x, y: t.y } });
        // The FILLED stamp falls on the ticket (0.22 s) and rests; the ticket then draws itself in to a paper lantern
        // that lifts off and floats to the purse, the coins leaping after it. The customer, glad, hops twice and steps away.
        const rest = 0.66;
        tw.push({ ...marker(K_PAID, slot, 0.18 + rest), x1: c.x, y1: c.y });
        tw.push({ ...marker(K_LEAVE, slot, 1.25, 0.06), x1: parts.bust.x, y1: parts.bust.y });
        tw.push(...burst('fx-bit', { x: c.x, y: t.y + 6 }, 12, 54, { delay: 0.3, size: 1.1, tints: PARTY, seed: e.counter * 17 + e.ticket.id, fall: 40, d: 0.9, up: 26 }));
        tw.push(...burst('fx-star', c, 7, 44, { delay: 0.3, size: 1, tints: GOLD, seed: e.ticket.id }));
        for (let h = 0; h < 2; h++) {
          const from = { x: parts.bust.x + (h ? 12 : -10), y: parts.bust.y - 14 * parts.bust.scale };
          tw.push(sprite(1, 'fx-heart', from, { x: from.x + (h ? 8 : -8), y: from.y - 26 }, 0.8, { a0: 0.5, a1: 1.15, o0: 1, o1: 0, delay: 0.22 + h * 0.16, ease: E_OUT }));
        }
        const lift = 0.18 + rest;
        tw.push(sprite(1, 'fold-4', c, c, 0.26, { a0: 0.55, a1: 1.05, o0: 0.4, o1: 1, delay: lift - 0.1, ease: E_SPRING, hold: 0.04 }));
        const top = { x: c.x, y: c.y - 10 };
        tw.push(sprite(1, 'lantern-fly', c, x.purse, 0.72, { delay: lift + 0.2, a0: 1.3, a1: 0.7, o0: 1, o1: 0.85, arc: 38, ease: E_INOUT }));
        // The coins: a fountain out of the ticket, then each one drawn to the purse.
        const n = e.ticket.gold ? 10 : 8;
        for (let i = 0; i < n; i++) {
          const a = -Math.PI / 2 + ((i - (n - 1) / 2) / n) * 2.2;
          const mid = { x: top.x + Math.cos(a) * (22 + (i % 3) * 7), y: top.y + Math.sin(a) * (18 + (i % 2) * 8) };
          const d0 = lift + 0.02 + i * 0.022;
          tw.push(sprite(1, 'coin-big', top, mid, 0.22, { delay: d0, a0: 0.5, a1: 1.05, o0: 1, o1: 1, ease: E_OUT, spin: 1.5 }));
          tw.push(sprite(1, 'coin-big', mid, x.purse, 0.46 + (i % 4) * 0.035, { delay: d0 + 0.22, a0: 1.05, a1: 0.7, o0: 1, o1: 0.9, arc: 14 + (i % 3) * 8, ease: E_IN, spin: 4 }));
          if (i % 3 === 0) out.lands.push({ ms: ms(d0 + 0.22 + 0.46 + (i % 4) * 0.035), strength: i === 0 ? 0.9 : 0.5 });
        }
        // One pouch sound when the first coin reaches the purse (6.2: no haptic for coins).
        out.sounds.push({ key: 'coins', ms: ms(lift + 0.02 + 0.22 + 0.46) });
        break;
      }
      case 'ticketDrawn':
        tw.push(marker(K_ARRIVE, e.counter, 0.55));
        break;
      case 'paradeArrive': {
        const r = cols[e.counter];
        if (!r) break;
        const c = { x: r.x + r.w / 2, y: r.y + r.h * 0.4 };
        tw.push(sprite(1, 'fx-ring', c, c, 0.5, { a0: 0.5, a1: 2.4, o0: 0.9, o1: 0 }));
        tw.push(...burst('fx-bit', c, 16, 70, { size: 1.2, tints: GOLD, seed: 31 + e.counter, fall: 46, d: 1, up: 20 }));
        tw.push(...burst('fx-glint', c, 6, 56, { delay: 0.1, size: 1.2, tints: GOLD, seed: 77, fall: -6, d: 0.8 }));
        break;
      }
      case 'festivalLine': {
        const good = festivalGood(events, e.line);
        const s = src();
        if (!good || !s) break;
        const bn = L.banner;
        let to = centreOf(bn);
        if (x.bannerLines) {
          const g = bannerGrid(bn.w, bn.h)[Math.min(5, e.line)];
          to = { x: bn.x + g.x + g.size / 2, y: bn.y + g.y + g.size / 2 };
        }
        tw.push(sprite(0, goodSprite(good.c, good.k), s, to, 0.25, { a0: srcScale, a1: 22 / (GOOD_BOX * 2), ease: E_INOUT }));
        tw.push(sprite(1, 'fx-flash', to, to, 0.45, { a0: 0.4, a1: 1, o0: 0.95, o1: 0, delay: 0.22 }));
        tw.push(...burst('fx-star', to, 9, 40, { delay: 0.22, size: 1.1, tints: GOLD, seed: 40 + e.line }));
        break;
      }
      case 'festivalDone': {
        const c = centreOf(L.banner);
        tw.push(sprite(1, 'fx-burst', c, c, 0.9, { a0: 0.8, a1: 2, o0: 1, o1: 0, delay: 0.3 }));
        tw.push(...burst('fx-bit', c, 22, 120, { delay: 0.3, size: 1.4, tints: PARTY, seed: 9, fall: 90, d: 1.2, up: 50 }));
        tw.push(...burst('fx-glint', c, 8, 90, { delay: 0.36, size: 1.4, tints: GOLD, seed: 19, fall: -10, d: 1 }));
        break;
      }
      case 'basketSell': {
        const s = src() ?? cellCentre(L, e.cell);
        const bk = centreOf(rectToPlay(L, L.basket));
        tw.push(sprite(0, goodSprite(e.good.c, e.good.k), s, bk, 0.24, { a0: srcScale, a1: cs * 0.45, o0: 1, o1: 0.3, ease: E_INOUT }));
        for (let i = 0; i < 3; i++) tw.push(sprite(1, 'coin-big', { x: bk.x + (i - 1) * 8, y: bk.y - 6 }, x.purse, 0.6, { delay: 0.26 + i * 0.08, arc: 26 + i * 8, a0: 0.85, a1: 0.7, o0: 1, o1: 0.8, ease: E_INOUT, spin: 3 }));
        out.lands.push({ ms: ms(0.26 + 0.6), strength: 0.5 });
        break;
      }
      case 'undo': {
        const g = goodAt(events, e.cell);
        const bk = centreOf(rectToPlay(L, L.basket));
        tw.push(sprite(0, goodSprite(g.c, g.k), bk, cellCentre(L, e.cell), 0.3, { a0: cs * 0.5, a1: cs, arc: 20, ease: E_OUT }));
        out.hide.push({ cell: e.cell, ms: ms(0.3) });
        break;
      }
      case 'shutterOpen': {
        const c = cellCentre(L, e.cell);
        // The blind rolls up into the top of its cell and is gone; a ring and a few stars; a held good springs in.
        tw.push(sprite(0, 'shutter-next', c, { x: c.x, y: c.y - cell * 0.55 }, 0.36, { a0: cs, a1: cs * 0.92, o0: 1, o1: 0, ease: E_INOUT }));
        tw.push(sprite(1, 'fx-puff', c, c, 0.45, { a0: fxs * 0.5, a1: fxs * 1.2, o0: 0.7, o1: 0, delay: 0.18 }));
        tw.push(sprite(1, 'fx-ring', c, c, 0.4, { a0: fxs * 0.3, a1: fxs * 1.4, o0: 0.9, o1: 0, delay: 0.2 }));
        tw.push(...burst('fx-star', c, 7, cell * 0.8, { delay: 0.22, size: fxs, tints: GOLD, seed: e.cell }));
        if (e.good) tw.push(sprite(0, goodSprite(e.good.c, e.good.k), c, c, 0.34, { a0: cs * 1.4, a1: cs, ease: E_SPRING, delay: 0.3 }));
        break;
      }
      case 'stallOpen': {
        // The awning flies open: the front heaves, light and paper burst from it.
        const c = frontBump(e.c, 0.2);
        if (!c) break;
        tw.push(sprite(1, 'fx-flash', c, c, 0.55, { a0: 0.6, a1: 1.7, o0: 1, o1: 0 }));
        tw.push(sprite(1, 'fx-ring', c, c, 0.5, { a0: 0.5, a1: 2.2, o0: 0.9, o1: 0 }));
        tw.push(...burst('fx-bit', c, 14, 64, { size: 1.2, tints: [...tintsOf(e.c), ...PARTY], seed: 60 + e.c, fall: 40, d: 0.95, up: 18 }));
        tw.push(sprite(1, 'fx-rise', { x: c.x, y: c.y + 4 }, { x: c.x, y: c.y - 8 }, 0.7, { a0: 0.8, a1: 1, o0: 0.8, o1: 0, delay: 0.1 }));
        break;
      }
      case 'gearLevel':
      case 'stallLevel':
      case 'minderLevel': {
        const big = e.type === 'gearLevel' && e.baseStep;
        const c = frontBump(e.c, big ? 0.2 : 0.13);
        if (!c) break;
        tw.push(...burst('fx-star', c, big ? 12 : 7, big ? 54 : 38, { size: big ? 1.2 : 1, tints: tintsOf(e.c), seed: 70 + e.c + e.level, d: 0.6 }));
        if (big) tw.push(sprite(1, 'fx-ring', c, c, 0.45, { a0: 0.5, a1: 2, o0: 0.9, o1: 0 }));
        break;
      }
      case 'minderHire': {
        const c = frontBump(e.c, 0.16);
        if (!c) break;
        tw.push(sprite(1, minderHeadSprite(e.c), { x: c.x, y: c.y + 12 }, { x: c.x, y: c.y }, 0.4, { a0: 0.6, a1: 1.5, o0: 1, o1: 0, ease: E_OUT }));
        tw.push(...burst('fx-heart', c, 4, 30, { size: 0.9, seed: 80 + e.c, fall: -18, d: 0.8 }));
        break;
      }
      default:
        break;
    }
  }
  void E_BACK;
  return out;
}

/** The good that is now at `cell` per the batch's own events is not known to the events; the caller passes it through `lookup`. */
let lookup: (cell: number) => R.Good | null = () => null;
let lineLookup: (counter: number, line: number) => R.Good | null = () => null;
let festLookup: (line: number) => R.Good | null = () => null;
let countLookup: (counter: number) => number = () => 3;

/** The state after the batch, for the goods the events name only by cell or line (set by the canvas before `beatsFor`). */
export function setBeatLookups(cell: (cell: number) => R.Good | null, line: (counter: number, line: number) => R.Good | null, fest: (line: number) => R.Good | null, count: (counter: number) => number = () => 3): void {
  lookup = cell;
  lineLookup = line;
  festLookup = fest;
  countLookup = count;
}

function goodAt(_events: readonly R.MergeEvent[], cell: number): R.Good {
  return lookup(cell) ?? { c: 0, k: 1 };
}
function lineGood(events: readonly R.MergeEvent[], counter: number, line: number): R.Good | null {
  // The last line's ticket is paid in the same batch and gone from the counter: its own lines say what landed.
  for (const e of events) if (e.type === 'ticketPaid' && e.counter === counter) return e.ticket.lines[line] ?? null;
  return lineLookup(counter, line);
}
/** How many lines the ticket at `counter` has (a ticket paid in this batch is gone from the counter: its own event says). */
function lineCount(events: readonly R.MergeEvent[], counter: number): number {
  for (const e of events) if (e.type === 'ticketPaid' && e.counter === counter) return e.ticket.lines.length;
  return countLookup(counter);
}
function festivalGood(_events: readonly R.MergeEvent[], line: number): R.Good | null {
  return festLookup(line);
}
