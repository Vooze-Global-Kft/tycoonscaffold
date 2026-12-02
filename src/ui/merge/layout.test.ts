/**
 * mergeLayout (spec 4.1 with Decision M56, 10.2 `layout.test.ts`): the zones add up at both phone
 * sizes, cells are at least 44 and never pay for the larger bars, the street parts fit (fronts of
 * 52 pt, the 6-line banner, a ticket of one to three lines in every column, a customer's whole head
 * over the longest ticket), reachability by the finger, fontScale 1.3. Compact is 4.1's 16:9
 * phone; roomy is a tall phone, with tall stall fronts and customers at 1.2 to 1.5 times their bust.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { TARGET_BASKET, TARGET_COUNTER } from '../../engine/merge';
import { BARS, BARS_ROOMY, BUST_REACH, CELL_MIN, FRONT_CLASSIC_H, FRONT_DESIGN_W, FRONT_TALL_H, STREET, STREET_GUTTER, cellRect, fromPlay, mergeLayout, ticketHeight, toPlay, type MergeLayout } from './layout';
import { chipMetrics, chipTop } from './play/chipMetrics';
import { BUST_HALF, counterParts, hitGeo, hitTest } from './play/geometry';

// The banner grid lives in the art kit's Skia file: Skia's own test double over CanvasKit (as art.test.ts does).
vi.mock('@shopify/react-native-skia', async () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const CanvasKitInit = require('canvaskit-wasm/bin/full/canvaskit.js');
  const CanvasKit = await CanvasKitInit({});
  (globalThis as Record<string, unknown>).CanvasKit = CanvasKit;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const Module = require('node:module');
  const resolve = Module._resolveFilename;
  Module._resolveFilename = function (request: string, ...rest: unknown[]) {
    return resolve.call(this, request === 'react-native' ? 'react-native-web' : request, ...rest);
  };
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@shopify/react-native-skia/lib/commonjs/mock').Mock(CanvasKit);
  } finally {
    Module._resolveFilename = resolve;
  }
});
let bannerGrid: typeof import('./art/street.draw').bannerGrid;
beforeAll(async () => {
  bannerGrid = (await import('./art/street.draw')).bannerGrid;
}, 60_000);

const zones = (l: MergeLayout) => [l.insets.top, l.topBar.h, l.goalLine.h, l.street.h, l.spareAbove, l.board.h, l.spareBelow, l.bottomRow.h, l.insets.bottom];

/** 4.1's cell rule, which no profile may undercut. */
const cellRule = (w: number, h: number, t: number, b: number) => Math.min(64, Math.floor((w - 32) / 7), Math.floor((h - t - b - BARS - STREET) / 8));

describe('mergeLayout', () => {
  it('375 × 667 (insets 20 / 0), compact: 20, 40, 20, a street of 163 (it takes the 7 pt that lay under the board), 8 × 47 = 376 (329 wide), 48', () => {
    const l = mergeLayout(375, 667, { top: 20, bottom: 0 });
    expect(l.roomy).toBe(false);
    expect(zones(l)).toEqual([20, 40, 20, 163, 0, 376, 0, 48, 0]);
    expect(zones(l).reduce((a, b) => a + b, 0)).toBe(667);
    expect(l.board.cell).toBe(47);
    expect(l.board.w).toBe(329);
    expect(l.play.scale).toBe(1);
    expect(l.frontKit).toBe('classic');
  });

  it('390 × 844 (insets 47 / 34), roomy: 47, 46, 26, a street of 221, 8 × 51 = 408 (357 wide), 4 of air, 58, 34', () => {
    const l = mergeLayout(390, 844, { top: 47, bottom: 34 });
    expect(l.roomy).toBe(true);
    expect(zones(l)).toEqual([47, 46, 26, 221, 0, 408, 4, 58, 34]);
    expect(zones(l).reduce((a, b) => a + b, 0)).toBe(844);
    expect(l.board.cell).toBe(51);
    expect(l.board.w).toBe(357);
    expect(l.frontKit).toBe('tall');
  });

  it('the roomy profile never costs a cell a point: every size keeps the cell of 4.1\'s rule', () => {
    for (const [w, h, t, b] of [
      [375, 667, 20, 0],
      [390, 844, 47, 34],
      [375, 812, 44, 34],
      [393, 852, 59, 34],
      [430, 932, 59, 34],
      [412, 915, 32, 24],
      [360, 800, 28, 16],
      [414, 736, 20, 0],
      [768, 1024, 24, 20],
    ]) {
      const l = mergeLayout(w, h, { top: t, bottom: b });
      expect(l.board.cell, `${w}x${h}`).toBe(cellRule(w, h, t, b));
      expect(l.play.scale).toBe(1);
      expect(zones(l).reduce((a, x) => a + x, 0), `${w}x${h} adds up`).toBe(h);
      expect(l.topBar.h + l.goalLine.h + l.bottomRow.h).toBe(l.roomy ? BARS_ROOMY : BARS);
      expect(l.spareBelow).toBeGreaterThanOrEqual(0);
    }
  });

  it('M56, larger than before: customers at 1.1 times their bust or more on the 16:9 phone and 1.3 or more on a tall one (they were 0.82), tall fronts where there is room', () => {
    expect(mergeLayout(375, 667, { top: 20, bottom: 0 }).customer.scale).toBeGreaterThanOrEqual(1.1);
    for (const [w, h, t, b] of [
      [390, 844, 47, 34],
      [375, 812, 44, 34],
      [393, 852, 59, 34],
      [430, 932, 59, 34],
      [360, 800, 28, 16],
    ]) {
      const l = mergeLayout(w, h, { top: t, bottom: b });
      expect(l.roomy, `${w}x${h}`).toBe(true);
      expect(l.customer.scale, `${w}x${h}`).toBeGreaterThanOrEqual(1.3);
      expect(l.customer.scale).toBeLessThanOrEqual(1.5);
      for (const f of l.fronts) expect(f.h).toBe(Math.round((f.w * FRONT_TALL_H) / FRONT_DESIGN_W));
    }
    for (const f of mergeLayout(375, 667, { top: 20, bottom: 0 }).fronts) expect(f.h).toBe(Math.round((f.w * FRONT_CLASSIC_H) / FRONT_DESIGN_W));
  });

  it('the street sits on the board: banner and tickets stand on its edge at both sizes (no empty band under them)', () => {
    for (const [w, h, t, b] of [
      [375, 667, 20, 0],
      [390, 844, 47, 34],
      [390, 844, 0, 0],
    ]) {
      const l = mergeLayout(w, h, { top: t, bottom: b });
      expect(l.banner.y + l.banner.h).toBe(l.board.y);
      for (const n of [2, 3, 4] as const) for (const r of l.counters[n]) expect(r.y + r.h).toBe(l.board.y);
      // The lane begins where the stall fronts end, and the fronts stand on the lane.
      expect(l.lane.y).toBe(l.backdrop.y + l.backdrop.h);
      for (const f of l.fronts) expect(f.y + f.h).toBe(l.lane.y);
      for (const f of l.fronts) expect(f.y).toBeGreaterThanOrEqual(l.street.y);
    }
  });

  it('the zones are stacked without a gap or an overlap', () => {
    for (const [w, h, t, b] of [
      [375, 667, 20, 0],
      [390, 844, 47, 34],
    ]) {
      const l = mergeLayout(w, h, { top: t, bottom: b });
      expect(l.goalLine.y).toBe(l.topBar.y + l.topBar.h);
      expect(l.street.y).toBe(l.goalLine.y + l.goalLine.h);
      expect(l.board.y).toBe(l.street.y + l.street.h + l.spareAbove);
      expect(l.bottomRow.y).toBe(l.board.y + l.board.h + l.spareBelow);
      expect(l.bottomRow.y + l.bottomRow.h + b).toBe(h);
      expect(l.backdrop.h + l.lane.h).toBe(l.street.h);
      expect(cellRect(l, 55)).toEqual({ x: l.board.x + 6 * l.board.cell, y: l.board.y + 7 * l.board.cell, w: l.board.cell, h: l.board.cell });
    }
  });

  it('cells are at least 44 pt on both phones, and the overflow rule keeps the floor', () => {
    expect(mergeLayout(375, 667, { top: 20, bottom: 0 }).board.cell).toBeGreaterThanOrEqual(CELL_MIN);
    expect(mergeLayout(390, 844, { top: 47, bottom: 34 }).board.cell).toBeGreaterThanOrEqual(CELL_MIN);
    const small = mergeLayout(375, 600, { top: 20, bottom: 0 });
    expect(small.board.cell).toBe(CELL_MIN);
    expect(small.street.h).toBeGreaterThanOrEqual(140);
    expect(small.roomy).toBe(false);
  });

  it('the street fits: the banner and 4 counters of 72 at 375 (372 pt) and at 390; the bottom row fits its gutters', () => {
    const a = mergeLayout(375, 667, { top: 20, bottom: 0 });
    expect(a.counters[4].map((c) => c.w)).toEqual([72, 72, 72, 72]);
    expect(a.counters[4][3].x + a.counters[4][3].w + STREET_GUTTER).toBeLessThanOrEqual(375);
    expect(a.counters[4][0].x).toBeGreaterThanOrEqual(a.banner.x + a.banner.w);
    const b = mergeLayout(390, 844, { top: 47, bottom: 34 });
    expect(b.counters[4].map((c) => c.w)).toEqual([72, 72, 72, 72]);
    expect(b.counters[4][3].x + b.counters[4][3].w).toBeLessThanOrEqual(390);
    // A narrow Android (360 pt): four counters of 68.
    expect(mergeLayout(360, 800, { top: 28, bottom: 16 }).counters[4].map((c) => c.w)).toEqual([68, 68, 68, 68]);
    for (const l of [a, b]) {
      expect(l.fronts.every((f) => f.w >= 52)).toBe(true);
      expect(l.buttons[3].x + l.buttons[3].w).toBeLessThanOrEqual(l.width - 8);
      expect(l.basket.x).toBeGreaterThanOrEqual(8);
      // The Basket is the widest tile; the four buttons are alike; nothing overlaps.
      expect(l.basket.w).toBeGreaterThan(l.buttons[0].w);
      expect(new Set(l.buttons.map((x) => x.w)).size).toBe(1);
      expect(l.buttons[0].x).toBeGreaterThanOrEqual(l.basket.x + l.basket.w);
      for (let i = 1; i < 4; i++) expect(l.buttons[i].x).toBeGreaterThanOrEqual(l.buttons[i - 1].x + l.buttons[i - 1].w);
      for (const r of [l.basket, ...l.buttons]) expect(r.w).toBeGreaterThanOrEqual(44);
    }
  });

  const phones: [number, number, number, number][] = [
    [375, 667, 20, 0],
    [390, 844, 47, 34],
  ];

  it('six stall fronts of at least 52 pt fit the street with their gaps, centred', () => {
    for (const [w, h, t, b] of phones) {
      const l = mergeLayout(w, h, { top: t, bottom: b });
      expect(l.fronts).toHaveLength(6);
      for (const f of l.fronts) expect(f.w).toBeGreaterThanOrEqual(52);
      expect(l.fronts[0].x).toBeGreaterThanOrEqual(STREET_GUTTER);
      expect(l.fronts[5].x + l.fronts[5].w).toBeLessThanOrEqual(w - STREET_GUTTER);
      for (let i = 1; i < 6; i++) expect(l.fronts[i].x).toBeGreaterThanOrEqual(l.fronts[i - 1].x + l.fronts[i - 1].w);
    }
  });

  it('the banner holds its 6-line grid below its lantern, and a ticket of one to three lines fits every counter column', () => {
    for (const [w, h, t, b] of phones) {
      const l = mergeLayout(w, h, { top: t, bottom: b });
      const grid = bannerGrid(l.banner.w, l.banner.h);
      expect(grid).toHaveLength(6);
      for (const g of grid) {
        expect(g.x).toBeGreaterThanOrEqual(0);
        expect(g.x + g.size).toBeLessThanOrEqual(l.banner.w);
        expect(g.y).toBeGreaterThanOrEqual(30);
        expect(g.y + g.size).toBeLessThanOrEqual(l.banner.h - 6);
      }
      for (const n of [2, 3, 4] as const) {
        for (const r of l.counters[n]) {
          for (const lines of [1, 2, 3]) {
            const p = counterParts(r, l.customer, lines);
            expect(p.ticket.h).toBe(ticketHeight(lines, l.customer.row));
            expect(p.ticket.y).toBeGreaterThanOrEqual(r.y);
            expect(p.ticket.y + p.ticket.h).toBeLessThanOrEqual(r.y + r.h);
            expect(p.ticket.x + p.ticket.w).toBeLessThanOrEqual(r.x + r.w);
          }
        }
        // Two and three counters are centred like four.
        const cs = l.counters[n];
        const left = cs[0].x - (l.banner.x + l.banner.w);
        const right = w - (cs[n - 1].x + cs[n - 1].w);
        expect(Math.abs(left - right)).toBeLessThanOrEqual(14 + 2);
      }
    }
  });

  it('a ticket is as tall as its lines need: 57, 81, 105 at the 24 pt line and 51, 72, 93 at 21', () => {
    expect([1, 2, 3].map((n) => ticketHeight(n, 24))).toEqual([57, 81, 105]);
    expect([1, 2, 3].map((n) => ticketHeight(n, 21))).toEqual([51, 72, 93]);
    expect(ticketHeight(0, 24)).toBe(57);
    expect(ticketHeight(7, 24)).toBe(105);
  });

  it('a customer stands in view behind any ticket: the bust\'s cut edge is always tucked behind the ticket, a short order shows the whole bust, and the longest ticket never covers the face', () => {
    for (const [w, h, t, b] of [...phones, [375, 812, 44, 34], [393, 852, 59, 34], [430, 932, 59, 34], [360, 800, 28, 16], [414, 736, 20, 0]] as [number, number, number, number][]) {
      const l = mergeLayout(w, h, { top: t, bottom: b });
      const half = BUST_HALF * l.customer.scale;
      for (const r of l.counters[4]) {
        for (const lines of [1, 2, 3]) {
          const p = counterParts(r, l.customer, lines);
          // The cut lower edge is behind the ticket; the bust is never higher than its lane allows.
          expect(p.bust.y + half, `${w}x${h} lines ${lines}: cut edge`).toBeGreaterThanOrEqual(p.ticket.y);
          expect(p.bust.y - half, `${w}x${h} lines ${lines}: top`).toBeGreaterThanOrEqual(r.y - l.customer.over - 0.01);
          // The chin (BUST_REACH below the box's top) clears the ticket's top edge, give or take 4 pt.
          const chin = p.bust.y - half + BUST_REACH * l.customer.scale;
          expect(chin, `${w}x${h} lines ${lines}: chin`).toBeLessThanOrEqual(p.ticket.y + 4);
        }
        // One line: the whole bust shows (only the tuck is hidden).
        const one = counterParts(r, l.customer, 1);
        expect(one.bust.y + half - one.ticket.y).toBeLessThanOrEqual(half * 0.11);
      }
    }
  });

  it('at 375 x 667 the finger reaches every bottom-row target and every top-row cell (the hit test at their centres)', () => {
    const l = mergeLayout(375, 667, { top: 20, bottom: 0 });
    const g = hitGeo(l, 4);
    expect(hitTest(l.basket.x + l.basket.w / 2, l.basket.y + l.basket.h / 2, g)).toBe(TARGET_BASKET);
    // The Basket's whole rectangle is inside the screen, and its bottom half too (a thumb at the edge).
    expect(l.basket.y + l.basket.h).toBeLessThanOrEqual(667);
    for (const r of l.buttons) expect(r.y + r.h).toBeLessThanOrEqual(667);
    for (let col = 0; col < 7; col++) {
      const r = cellRect(l, col);
      expect(hitTest(r.x + r.w / 2, r.y + r.h / 2, g)).toBe(col);
      expect(r.y).toBeGreaterThanOrEqual(l.street.y + l.street.h);
    }
    l.counters[4].forEach((r, j) => expect(hitTest(r.x + r.w / 2, r.y + r.h / 2, g)).toBe(TARGET_COUNTER + j));
  });

  it('font scale 1.3 fits: the zones do not move, and the long-press chip fits above a cell under the street', () => {
    for (const [w, h, t, b] of phones) {
      const a = mergeLayout(w, h, { top: t, bottom: b }, 1);
      const c = mergeLayout(w, h, { top: t, bottom: b }, 1.3);
      expect(zones(c)).toEqual(zones(a));
      const m = chipMetrics(1.3);
      expect(m.nameRow + m.worthRow + 12).toBe(m.h);
      // Above or below its cell, the chip stays on the board, off the street's tickets for every cell.
      for (let i = 0; i < 56; i++) {
        const r = cellRect(c, i);
        const y = chipTop(r.y + r.h / 2, r.h / 2, m.h, c.board.y);
        expect(y).toBeGreaterThanOrEqual(c.board.y);
        expect(y + m.h).toBeLessThanOrEqual(c.bottomRow.y + c.bottomRow.h);
      }
      expect(m.name).toBeGreaterThanOrEqual(16);
    }
  });
});

describe('the overflow step: the play canvas drawn scaled (4.1, small Androids)', () => {
  const small: [number, number, number, number][] = [
    [360, 640, 24, 48],
    [320, 568, 20, 0],
  ];
  for (const [w, h, t, b] of small)
    it(`${w} x ${h}, insets ${t}/${b}: the scaled board ends above the bottom row, every counter inside the width, the hit test maps the finger`, () => {
      const L = mergeLayout(w, h, { top: t, bottom: b });
      const s = L.play.scale;
      expect(s).toBeLessThan(1);
      // Drawn: the board's bottom edge (in the canvas's points) lands above the bottom row on screen.
      expect(fromPlay(L, 0, L.board.y + L.board.h).y).toBeLessThanOrEqual(L.bottomRow.y + 0.01);
      expect(fromPlay(L, L.board.x + L.board.w, 0).x).toBeLessThanOrEqual(w + 0.01);
      for (const n of [2, 3, 4] as const) for (const r of L.counters[n]) expect(r.x + r.w).toBeLessThanOrEqual(w / s + 0.01);
      const geo = hitGeo(L, 4);
      // The last board row (season 1's first shutters, cell 49) is reached by a finger on its centre.
      const r49 = cellRect(L, 49);
      const f = fromPlay(L, r49.x + r49.w / 2, r49.y + r49.h / 2);
      const p = toPlay(L, f.x, f.y);
      expect(hitTest(p.x, p.y, geo)).toBe(49);
      // The Basket (screen points, outside the canvas) is hit at its own centre on screen.
      const k = toPlay(L, L.basket.x + L.basket.w / 2, L.basket.y + L.basket.h / 2);
      expect(hitTest(k.x, k.y, geo)).toBe(TARGET_BASKET);
      // The fourth counter's column, at its centre on screen.
      const c3 = L.counters[4][3];
      const cf = fromPlay(L, c3.x + c3.w / 2, c3.y + c3.h / 2);
      const cp = toPlay(L, cf.x, cf.y);
      expect(cf.x).toBeLessThanOrEqual(w);
      expect(hitTest(cp.x, cp.y, geo)).toBe(TARGET_COUNTER + 3);
    });
});
