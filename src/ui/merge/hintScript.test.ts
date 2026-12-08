/**
 * The firefly's script (spec 3.1, src/ui/merge/hintScript.ts): each guided step's condition, the
 * order, "by any path", the quiet and idle waits, the places it keeps clear of, and that a player who
 * ignores the firefly is never stuck (bots that never read it end the guided steps by playing).
 * Owned by the hints and platform package.
 */
import { describe, expect, it, vi } from 'vitest';

// The art kit's tag box is plain arithmetic; its module only needs Skia's names, not a canvas.
vi.mock('@shopify/react-native-skia', () => ({ Skia: {}, BlendMode: {}, PaintStyle: {}, StrokeCap: {}, StrokeJoin: {}, TileMode: {}, ClipOp: {}, FillType: {}, PathOp: {} }));
import { freshState, mergeSellingConfig, mergeState, mergeTestConfig } from '../../engine/fixtures/merge';
import * as R from '../../engine/merge';
import { runMergeBot } from '../../engine/merge/bot';
import { shutterTag } from './art/street.draw';
import { anchorOf, CARD_HINT_MS, cardPointer, currentStep, newStallPointer, purchasesMade, fireflyHint, FIREFLY_REACH, GUIDED_FALLBACK_MS, GUIDED_STEPS, hintPath, IDLE_MS, layoutRect, QUIET_MS, stepDone, type FireflyUi, type GuidedStep } from './hintScript';
import { cellRect, mergeLayout } from './layout';

const cfg = mergeTestConfig();
const idle = (ms: number): FireflyUi => ({ sheetOpen: false, armed: false, fingerDown: false, idleMs: ms });

/** The fresh game with merge fields changed. */
function withM(g: R.MergeGame, patch: (m: R.MergeState) => Partial<R.MergeState>, cash?: number): R.MergeGame {
  return { ...g, cash: cash ?? g.cash, merge: { ...g.merge, ...patch(g.merge) } };
}
const feats = (g: R.MergeGame, f: Partial<R.Feats>) => withM(g, (m) => ({ feats: { ...m.feats, ...f } }));
const chain = (g: R.MergeGame, c: number, p: Partial<R.MergeState['chains'][number]>) => withM(g, (m) => ({ chains: m.chains.map((ch, i) => (i === c ? { ...ch, ...p } : ch)) }));

describe('the guided steps (3.1)', () => {
  const fresh = freshState(cfg);

  it('a new game starts on the merge step, with the fox and six Pepper Skewers (M18)', () => {
    expect(currentStep(fresh)).toBe('merge');
    expect(fresh.merge.board.filter((c) => R.isGood(c)).length).toBe(cfg.merge.seasons.openingGoods);
  });

  const shutter0 = (g: R.MergeGame) => withM(g, (m) => ({ shuttersOpened: m.shuttersOpened.map((n, i) => (i === 0 ? n + 1 : n)) }));

  it('each step is done by its condition, whatever path got there', () => {
    expect(stepDone(fresh, 'merge')).toBe(false);
    expect(stepDone(feats(fresh, { merges: 1 }), 'merge')).toBe(true);
    expect(stepDone(feats(fresh, { tickets: 1 }), 'deliver')).toBe(false);
    expect(stepDone(feats(fresh, { tickets: 2 }), 'deliver')).toBe(true);
    expect(stepDone(withM(fresh, () => ({ script: 'done' })), 'deliver')).toBe(true);
    expect(purchasesMade(fresh)).toBe(0);
    expect(stepDone(chain(fresh, 0, { gear: 2 }), 'buy1')).toBe(true);
    expect(stepDone(shutter0(fresh), 'buy1')).toBe(true);
    expect(stepDone(chain(fresh, 1, { open: true }), 'buy1')).toBe(true);
    expect(purchasesMade(shutter0(chain(chain(fresh, 1, { open: true }), 0, { gear: 2, minder: 1 })))).toBe(4);
  });

  it('runs in order, one step after another', () => {
    let g = fresh;
    const seen: (GuidedStep | null)[] = [currentStep(g)];
    g = feats(g, { merges: 1 });
    seen.push(currentStep(g));
    g = feats(g, { tickets: 2 });
    seen.push(currentStep(g));
    g = chain(g, 1, { open: true });
    seen.push(currentStep(g));
    g = chain(g, 0, { gear: 2 });
    seen.push(currentStep(g));
    g = shutter0(g);
    seen.push(currentStep(g));
    expect(seen).toEqual([...GUIDED_STEPS, null]);
  });

  it('a player who went ahead is never sent back: a later step done ends the earlier ones', () => {
    const boughtFirst = shutter0(chain(chain(feats(fresh, { merges: 3 }), 1, { open: true }), 0, { gear: 2 }));
    expect(currentStep(boughtFirst)).toBeNull();
    const oneBought = chain(feats(fresh, { merges: 3 }), 1, { open: true });
    expect(currentStep(oneBought)).toBe('buy2');
  });

  it('only in the first season of a new game', () => {
    expect(currentStep(withM(fresh, () => ({ season: 1 })))).toBeNull();
    expect(currentStep(feats(fresh, { seasonsClosed: 1 }))).toBeNull();
  });
});

describe('what the firefly shows, and when', () => {
  const fresh = freshState(cfg);

  it('the merge step traces skewer onto skewer once the hand rests (QUIET_MS), never before', () => {
    expect(fireflyHint(cfg, fresh, idle(0))).toBeNull();
    const h = fireflyHint(cfg, fresh, idle(QUIET_MS));
    expect(h?.kind).toBe('drag');
    expect(h?.guided).toBe(true);
    expect(h?.from).toMatch(/^cell:/);
    expect(h?.to).toMatch(/^cell:/);
  });

  it('never while a sheet or spoke is open, a good is armed or a finger is down', () => {
    expect(fireflyHint(cfg, fresh, { ...idle(IDLE_MS * 2), sheetOpen: true })).toBeNull();
    expect(fireflyHint(cfg, fresh, { ...idle(IDLE_MS * 2), armed: true })).toBeNull();
    expect(fireflyHint(cfg, fresh, { ...idle(IDLE_MS * 2), fingerDown: true })).toBeNull();
  });

  it('M44: a purchase step points at the goal line, only while the goal line names a purchase the purse can pay', () => {
    const g = feats(fresh, { merges: 2, tickets: 2 });
    expect(currentStep(g)).toBe('buy1');
    const poor = { ...g, cash: 0 };
    const rich = { ...g, cash: 1e6 };
    expect(fireflyHint(cfg, poor, idle(QUIET_MS))?.to ?? null).not.toBe('goal');
    const adv = R.advice(cfg, rich);
    expect(adv && adv.cost > 0 && adv.cost <= rich.cash).toBe(true);
    const h = fireflyHint(cfg, rich, idle(QUIET_MS));
    expect(h?.to).toBe('goal');
    expect(h?.guided).toBe(true);
    // The firefly names what the goal line names.
    expect(h?.id).toBe(`step:goal:${adv!.kind}:${adv!.target ?? ''}`);
  });

  it('while a step cannot be done, the rules\' own hint waits GUIDED_FALLBACK_MS; after the guided steps, IDLE_MS (20 s)', () => {
    const g = { ...feats(fresh, { merges: 2, tickets: 2 }), cash: 0 };
    const any = R.hintsFor(cfg, g, {}).length > 0;
    expect(fireflyHint(cfg, g, idle(GUIDED_FALLBACK_MS - 1))).toBeNull();
    if (any) expect(fireflyHint(cfg, g, idle(GUIDED_FALLBACK_MS))?.guided).toBe(false);
    const after = chain(chain(withM(feats(fresh, { merges: 5, tickets: 3 }), (m) => ({ shuttersOpened: m.shuttersOpened.map((n, i) => (i === 0 ? 1 : n)) })), 1, { open: true }), 0, { gear: 2 });
    expect(currentStep(after)).toBeNull();
    expect(fireflyHint(cfg, after, idle(IDLE_MS - 1))).toBeNull();
    if (R.hintsFor(cfg, after, {}).length) expect(fireflyHint(cfg, after, idle(IDLE_MS))).not.toBeNull();
  });
});

describe('where the firefly sits (4.5: never over a price, the purse or a ticket\'s lines)', () => {
  for (const [w, h, top, bottom] of [
    [375, 667, 20, 0],
    [390, 844, 47, 34],
  ] as const) {
    const layout = mergeLayout(w, h, { top, bottom });
    it(`${w} x ${h}: a trail to a ticket ends below the ticket, clear of its lines and price`, () => {
      for (const n of [2, 3, 4] as const) {
        layout.counters[n].forEach((r, j) => {
          const p = anchorOf(`counter:${j}`, r);
          expect(p.y - FIREFLY_REACH * 0.5).toBeGreaterThanOrEqual(r.y + r.h);
          const rect = layoutRect(layout, `counter:${j}`, { counters: n, shutterCells: [] });
          expect(rect).toEqual(r);
        });
      }
    });
    it(`${w} x ${h}: on a next shutter it sits in the corner, off the price tag`, () => {
      const cell = cellRect(layout, 49);
      const tag = shutterTag(cell.w);
      const p = anchorOf('shutter:0', cell);
      const local = { x: p.x - (cell.x + cell.w / 2), y: p.y - (cell.y + cell.h / 2) };
      const inside = local.x >= tag.x && local.x <= tag.x + tag.w && local.y >= tag.y && local.y <= tag.y + tag.h;
      expect(inside).toBe(false);
    });
    it(`${w} x ${h}: it never points into the top bar (the purse) for a board or street target`, () => {
      const keys = ['cell:0', 'cell:55', 'counter:0', 'banner', 'front:0', 'front:5', 'basket', 'goal', 'button:book'];
      for (const k of keys) {
        const r = layoutRect(layout, k, { counters: 3, shutterCells: [49] })!;
        expect(r).not.toBeNull();
        const p = anchorOf(k, r);
        expect(p.y).toBeGreaterThanOrEqual(layout.topBar.y + layout.topBar.h);
      }
    });
    it(`${w} x ${h}: a drag path runs from the good to the target`, () => {
      const path = hintPath({ id: 'x', kind: 'drag', from: 'cell:16', to: 'counter:0', guided: true }, (k) => layoutRect(layout, k, { counters: 2, shutterCells: [] }));
      expect(path?.kind).toBe('drag');
      expect(path!.c.y).toBeLessThan(Math.min(path!.a.y, path!.b.y));
    });
  }
});

describe('a player who ignores the firefly is never stuck', () => {
  for (const kind of ['active', 'lazy'] as const) {
    it(`the ${kind} bot, which never reads the firefly, ends the guided steps by playing; the script never throws`, () => {
      const steps = new Set<string>();
      let checks = 0;
      const run = runMergeBot(cfg, {
        kind,
        hours: 0.25,
        stop: (g) => {
          const s = currentStep(g);
          if (s) steps.add(s);
          if (checks++ % 25 === 0) fireflyHint(cfg, g, idle(IDLE_MS));
          return s === null;
        },
      });
      expect(currentStep(run.game)).toBeNull();
      expect(steps.has('merge')).toBe(true);
    });
  }

  it('a player who does nothing is offered the same first step again and again (nothing locks, nothing expires)', () => {
    const run = runMergeBot(cfg, { kind: 'idle', hours: 0.05 });
    expect(currentStep(run.game)).toBe('merge');
    expect(fireflyHint(cfg, run.game, idle(QUIET_MS))?.guided).toBe(true);
  });
});

describe('after a stall opens, the firefly shows its first goods (player review: the Tea stall opened unseen)', () => {
  const fresh = freshState(cfg);
  it('points at the new stall\'s merge until its first tier 2 is made, then lets go', () => {
    const tea = withM(fresh, (m) => ({ chains: m.chains.map((ch, i) => (i === 1 ? { ...ch, open: true } : ch)) }));
    const hints: R.MergeHint[] = [
      { id: 'merge:0:2', kind: 'drag', from: 'cell:20', to: 'cell:21' },
      { id: 'merge:1:2', kind: 'drag', from: 'cell:15', to: 'cell:16' },
    ];
    expect(newStallPointer(fresh, hints)).toBeNull();
    expect(newStallPointer(tea, hints)?.id).toBe('merge:1:2');
    const made = withM(tea, (m) => ({ book: m.book.map((row, c) => (c === 1 ? row.map((v, k) => (k === 1 ? true : v)) : row)) }));
    expect(newStallPointer(made, hints)).toBeNull();
  });
  it('the goal line\'s anchor sits after its words, never in the top bar\'s left corner (the purse)', () => {
    const L = mergeLayout(375, 667, { top: 20, bottom: 0 });
    const r = layoutRect(L, 'goal', { counters: 2, shutterCells: [] })!;
    const p = anchorOf('goal', r);
    expect(p.x - FIREFLY_REACH).toBeGreaterThan(L.width / 4);
  });
});


describe("the Loyalty Card's one hint (market-round2.md 5.2)", () => {
  const sell = mergeSellingConfig();
  const tiers = sell.merge.shop.card.tiers;
  /** A game past its guided steps (a later season) with the card as described. */
  const withCard = (card: Partial<R.CardState>, tickets = 100) => mergeState(sell, { clock: 600, season: 1, feats: { tickets, seasonsClosed: 1 }, card });
  const at = (ms: number, cardChip: boolean): FireflyUi => ({ ...idle(ms), cardChip });

  it('while card 1 has a reward to claim and none was ever claimed, the idle firefly points at the chip; at the Shop tile when the chip is absent', () => {
    const g = withCard({ marks: tiers[0].at });
    expect(currentStep(g)).toBeNull();
    expect(R.cardView(sell, g).first).toBe(true);
    expect(cardPointer(sell, g, true)).toEqual({ id: 'card:first', kind: 'point', to: 'loyalty', guided: false });
    expect(fireflyHint(sell, g, at(IDLE_MS, true))).toEqual({ id: 'card:first', kind: 'point', to: 'loyalty', guided: false });
    expect(fireflyHint(sell, g, at(IDLE_MS, false))?.to).toBe('button:shop');
    // A caller that does not say whether the chip is on the bar is sent to the tile, which is always there.
    expect(fireflyHint(sell, g, idle(IDLE_MS))?.to).toBe('button:shop');
  });

  it('only after the usual rest, and never while the hand is busy or a sheet is open', () => {
    const g = withCard({ marks: tiers[0].at });
    expect(fireflyHint(sell, g, at(IDLE_MS - 1, true))).toBeNull();
    expect(fireflyHint(sell, g, at(QUIET_MS, true))).toBeNull();
    expect(fireflyHint(sell, g, { ...at(IDLE_MS, true), sheetOpen: true })).toBeNull();
    expect(fireflyHint(sell, g, { ...at(IDLE_MS, true), armed: true })).toBeNull();
    expect(fireflyHint(sell, g, { ...at(IDLE_MS, true), fingerDown: true })).toBeNull();
  });

  it('it has the first flight of an idle spell, then the rules\' own hint returns (and it stays while they have none)', () => {
    const g = withCard({ marks: tiers[0].at });
    const rules = R.hintsFor(sell, g, {});
    expect(fireflyHint(sell, g, at(IDLE_MS + CARD_HINT_MS - 1, true))?.id).toBe('card:first');
    const later = fireflyHint(sell, g, at(IDLE_MS + CARD_HINT_MS, true));
    if (rules[0]) expect(later?.id).toBe(rules[0].id);
    else expect(later?.id).toBe('card:first');
  });

  it('it stops for good with the first claim: the state says so, also on a later card and after a reload', () => {
    const waiting = withCard({ marks: tiers[2].at });
    const claimed = R.claimCard(sell, waiting);
    expect(claimed).not.toBe(waiting);
    expect(cardPointer(sell, claimed, true)).toBeNull();
    expect(fireflyHint(sell, claimed, at(IDLE_MS, true))?.id).not.toBe('card:first');
    // More rewards reached later on card 1: something waits again, but a claim was made once.
    const more = { ...claimed, merge: { ...claimed.merge, card: { ...claimed.merge.card, marks: tiers[5].at } } };
    expect(R.cardView(sell, more).waiting).toBeGreaterThan(0);
    expect(cardPointer(sell, more, true)).toBeNull();
    // A next card starts with both counters at 0: it is not card 1, so nothing points.
    expect(cardPointer(sell, withCard({ n: 2, marks: tiers[0].at }), true)).toBeNull();
  });

  it('nothing before a reward is reached, before the card has started, or in a game without a card', () => {
    expect(cardPointer(sell, withCard({ marks: tiers[0].at - 1 }), true)).toBeNull();
    expect(cardPointer(sell, withCard({}, 10), true)).toBeNull();
    const plain = freshState(cfg);
    expect(cardPointer(cfg, plain, true)).toBeNull();
    expect(cardPointer(cfg, { ...plain, merge: { ...plain.merge, card: { ...plain.merge.card, marks: 500 } } }, true)).toBeNull();
  });

  it('during the guided steps the tutorial keeps the firefly: the card waits its turn', () => {
    const fresh = freshState(sell);
    const g = { ...fresh, merge: { ...fresh.merge, card: { ...fresh.merge.card, marks: tiers[0].at } } };
    expect(currentStep(g)).not.toBeNull();
    expect(R.cardView(sell, g).first).toBe(true);
    for (const ms of [QUIET_MS, GUIDED_FALLBACK_MS, IDLE_MS, IDLE_MS + CARD_HINT_MS]) expect(fireflyHint(sell, g, at(ms, true))?.id).not.toBe('card:first');
  });

  it('it sits over the picture at the chip\'s left end, inside the chip, clear of its count', () => {
    const full = { x: 250, y: 6, w: 75, h: 28 };
    const p = anchorOf('loyalty', full);
    expect(p.x).toBeGreaterThan(full.x);
    expect(p.x).toBeLessThanOrEqual(full.x + 22);
    expect(p.y).toBe(full.y + full.h / 2);
    // The short chip is its picture alone: the middle.
    const short = { x: 290, y: 6, w: 32, h: 28 };
    expect(anchorOf('loyalty', short)).toEqual({ x: short.x + FIREFLY_REACH, y: short.y + short.h / 2 });
    const path = hintPath({ id: 'card:first', kind: 'point', to: 'loyalty', guided: false }, (k) => (k === 'loyalty' ? full : null));
    expect(path?.kind).toBe('point');
    // The chip is not on the bar: no path (the script is told so, and points at the Shop tile instead).
    expect(hintPath({ id: 'card:first', kind: 'point', to: 'loyalty', guided: false }, () => null)).toBeNull();
    const L = mergeLayout(375, 667, { top: 20, bottom: 0 });
    expect(hintPath({ id: 'card:first', kind: 'point', to: 'button:shop', guided: false }, (k) => layoutRect(L, k, { counters: 2, shutterCells: [] }))?.kind).toBe('point');
  });
});
