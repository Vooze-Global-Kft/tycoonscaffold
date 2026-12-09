/**
 * Lantern Row's store scenes (./night-market.ts), the part the review of 9 December 2026 found
 * missing (finding C1; docs/design/market-round2.md section 6, "The store pictures"). A store
 * picture shows no thing for sale and no reward that waits:
 * - the scenes from the late preset that show the street carry the switches that put the Moon Pack
 *   and the Loyalty Card at rest, on EVERY load (a switch is read at a load), and the scenes of a
 *   new game carry none of them (they would start a card that has not started);
 * - those scenes' pageCheck refuses a picture of a game that is not at rest, so the screenshot tool
 *   (scripts/store/shots.ts) takes it again and then fails the run;
 * - the check's own arithmetic is held to the rules: over the states of the card and the Moon Pack
 *   it passes only where the rules' own views, which the top bar draws from, show no Moon Pack for
 *   sale, no reward waiting and no full card.
 * The game the check reads is the shipped one (games/night-market/game.json), as in the preview.
 */
import { afterEach, describe, expect, it } from 'vitest';
import night from '../../../games/night-market/game.json';
import { GameConfigSchema } from '../../../src/config/schema';
import { freshState } from '../../../src/engine/fixtures/merge';
import * as R from '../../../src/engine/merge';
import { withMergeContent } from '../../../src/engine/mergeMode';
import { SIZES, type Scene, type View } from '../types';
import scenes, { AT_REST, firstWrong, notAtRest } from './night-market';

const cfg = withMergeContent(GameConfigSchema.parse(night)) as unknown as R.MergeConfig;
const shop = cfg.merge.shop;
const view: View = { size: SIZES[0], w: SIZES[0].vw, h: SIZES[0].vh };

/** Every address a scene loads, in order: its query, then each `goto` of its steps. */
const loadsOf = (scene: Scene): string[] => [scene.query, ...(scene.steps?.(view) ?? []).flatMap((s) => ('goto' in s ? [s.goto] : []))];
const scene = (slug: string): Scene => {
  const found = scenes.scenes.find((s) => s.slug === slug);
  if (!found) throw new Error(`no scene ${slug}`);
  return found;
};
const SWITCHES = [...new URLSearchParams(AT_REST).entries()];

type Hook = { __lanternPlay?: { game: () => unknown; cfg: () => unknown } };
const page = globalThis as Hook;
/** A pageCheck body run as the tool runs it in the page (shots.ts: `new Function(body)()`), on a page whose test hook hands out `g`. */
function check(body: string, g: R.MergeGame | null): string | null {
  page.__lanternPlay = { game: () => g, cfg: () => cfg };
  return new Function(body)() as string | null;
}
afterEach(() => {
  delete page.__lanternPlay;
});

/** A started game of the shipped numbers with this card and this much in its Moon Pack. */
function gameWith(card: Partial<R.MergeGame['merge']['card']>, stones: number): R.MergeGame {
  const g = freshState(cfg);
  return { ...g, merge: { ...g.merge, feats: { ...g.merge.feats, tickets: Math.max(g.merge.feats.tickets, shop.startAfterTickets) }, card: { ...g.merge.card, ...card }, moonPack: { stones, bought: 1 } } };
}

/** The game as the preview's switches make it (src/ui/merge/sheets/dev.web.ts `applyCard`, `withMoonPack`): the rules' own readers of a save, on the values of the address. */
function asSwitched(query: string): R.MergeGame {
  const q = new URLSearchParams(query);
  const num = (key: string) => (q.has(key) ? Number(q.get(key)) : null);
  const g = freshState(cfg);
  const cur = g.merge.card;
  const raw = { n: cur.n, marks: num('marks') ?? cur.marks, moon: cur.moon, banked: cur.banked, claimedFree: num('claimed') ?? cur.claimedFree, claimedMoon: num('claimed') ?? cur.claimedMoon };
  const stones = num('moonpack');
  const moonPack = stones === null ? g.merge.moonPack : R.readMoonPack(cfg, { stones, bought: stones < shop.moonPack.start ? 1 : 0 });
  return { ...g, merge: { ...g.merge, feats: { ...g.merge.feats, tickets: shop.startAfterTickets }, card: R.readCard(cfg, raw, g.merge.paid), moonPack } };
}

describe('the switches that put the Moon Pack and the Loyalty Card at rest', () => {
  it('are the three of the ruling, with a Moon Pack under its minimum', () => {
    expect(AT_REST).toBe('moonpack=120&marks=34&claimed=2');
    expect(Number(new URLSearchParams(AT_REST).get('moonpack'))).toBeLessThan(shop.moonPack.min);
  });

  it.each(['paper-dragon', 'autumn-moon'])('%s carries them on every load, and its pageCheck refuses a game that is not at rest', (slug) => {
    const s = scene(slug);
    const loads = loadsOf(s);
    expect(loads.length).toBe(slug === 'autumn-moon' ? 3 : 1);
    for (const load of loads) {
      const q = new URLSearchParams(load);
      for (const [key, value] of SWITCHES) expect([load, key, q.getAll(key)]).toEqual([load, key, [value]]);
      // The starter offer stays away on every load, as before.
      expect(q.get('offer')).toBe('0');
    }
    expect(s.pageCheck).toContain(notAtRest);
  });

  it('every scene from the late preset that is not a spoke carries them; no scene of a new game or of the mid preset does', () => {
    const carried = scenes.scenes.filter((s) => loadsOf(s).some((load) => SWITCHES.some(([key]) => new URLSearchParams(load).has(key)))).map((s) => s.slug);
    const lateStreet = scenes.scenes.filter((s) => new URLSearchParams(s.query).get('preset') === 'late' && !new URLSearchParams(s.query).has('spoke')).map((s) => s.slug);
    expect(lateStreet).toEqual(['paper-dragon', 'autumn-moon']);
    expect(carried).toEqual(lateStreet);
    // A new game has no card and no Moon Pack yet: `&marks=` and `&moonpack=` would start them in "the first seconds of a new game".
    expect(scenes.scenes.filter((s) => new URLSearchParams(s.query).get('preset') === 'fresh').map((s) => s.slug)).toEqual(['two-of-a-kind', 'ticket-folds']);
  });
});

describe('the check that refuses a picture of a game that is not at rest', () => {
  it('passes the game the switches make, and the rules agree that its bar shows nothing for sale and nothing waiting', () => {
    const g = asSwitched(AT_REST);
    expect(g.merge.card).toMatchObject({ marks: 34, claimedFree: 2, moon: false });
    expect(g.merge.moonPack.stones).toBe(120);
    expect(check(notAtRest, g)).toBeNull();
    expect(R.moonPackView(cfg, g)).toMatchObject({ forSale: false, stones: 120, min: 300 });
    expect(R.cardView(cfg, g)).toMatchObject({ started: true, waiting: 0, full: false, reached: 2, stepDone: 4, stepSize: 30 });
  });

  it("refuses the specification's first two switches alone: with 34 marks the rewards at 10 and 30 wait until `claimed=2`", () => {
    const g = asSwitched('moonpack=120&marks=34');
    expect(R.cardView(cfg, g).waiting).toBe(2);
    expect(check(notAtRest, g)).toBe('the Loyalty Card has a reward to claim (2 reached, 0 claimed)');
  });

  it('refuses a Moon Pack that is for sale, from its minimum up, whatever the card', () => {
    const rest = { marks: 34, claimedFree: 2 };
    expect(check(notAtRest, gameWith(rest, shop.moonPack.min - 1))).toBeNull();
    expect(check(notAtRest, gameWith(rest, shop.moonPack.min))).toBe('the Moon Pack is for sale (it holds 300, sold from 300)');
    expect(check(notAtRest, gameWith(rest, shop.moonPack.cap))).toBe('the Moon Pack is for sale (it holds 600, sold from 300)');
  });

  it('refuses a reward that waits on the Moon side only, and a full card although nothing waits', () => {
    expect(check(notAtRest, gameWith({ marks: 34, claimedFree: 2, moon: true, claimedMoon: 1 }, 120))).toBe('the Loyalty Card has a reward to claim (2 reached, 2 claimed)');
    expect(check(notAtRest, gameWith({ marks: 34, claimedFree: 2, moon: true, claimedMoon: 2 }, 120))).toBeNull();
    const last = shop.card.tiers[shop.card.tiers.length - 1].at;
    const full = gameWith({ marks: last, claimedFree: shop.card.tiers.length }, 120);
    expect(R.cardView(cfg, full)).toMatchObject({ waiting: 0, full: true });
    expect(check(notAtRest, full)).toBe('the Loyalty Card is full (its chip wears a badge)');
  });

  it('refuses a page with no game of this mode', () => {
    expect(check(notAtRest, null)).toBe('no game of this mode on the page');
    delete page.__lanternPlay;
    expect(new Function(notAtRest)()).toBe('no game of this mode on the page');
  });

  it("is never more lenient than the rules' own views, over the card's and the Moon Pack's states", () => {
    const tiers = shop.card.tiers;
    const last = tiers[tiers.length - 1].at;
    const marksList = [0, 9, 10, 29, 30, 34, 59, 60, 150, 209, 210, last - 1, last, last + 250];
    const stonesList = [0, 120, shop.moonPack.min - 1, shop.moonPack.min, 412, shop.moonPack.cap];
    let passed = 0;
    let refused = 0;
    for (const marks of marksList) {
      const reached = tiers.filter((t) => t.at <= marks).length;
      // Counters from 0 to one beyond the rewards reached (a repaired save can hold one above them).
      const counts = [...new Set([0, 1, reached - 1, reached, reached + 1].filter((n) => n >= 0 && n <= tiers.length))];
      for (const claimedFree of counts) {
        for (const moon of [false, true]) {
          for (const claimedMoon of moon ? counts : [0]) {
            for (const stones of stonesList) {
              const g = gameWith({ marks, claimedFree, claimedMoon, moon }, stones);
              const card = R.cardView(cfg, g);
              const atRest = !R.moonPackView(cfg, g).forSale && card.waiting === 0 && !card.full;
              const said = check(notAtRest, g);
              // The shipped rewards all give something on both sides, so the check and the rules agree exactly.
              expect([marks, claimedFree, moon, claimedMoon, stones, said === null]).toEqual([marks, claimedFree, moon, claimedMoon, stones, atRest]);
              if (said === null) passed++;
              else refused++;
            }
          }
        }
      }
    }
    expect(passed).toBeGreaterThan(50);
    expect(refused).toBeGreaterThan(200);
  });
});

describe('several checks in one pageCheck', () => {
  it('answer the first thing wrong, in order, and null when nothing is', () => {
    expect(new Function(firstWrong('return null;', "return 'b';", "return 'c';"))()).toBe('b');
    expect(new Function(firstWrong("return 'a';", "return 'b';"))()).toBe('a');
    expect(new Function(firstWrong('return null;', 'const x = 1; return x === 1 ? null : "no";'))()).toBeNull();
  });

  it("autumn-moon's asks for the third season first, then for the game at rest", () => {
    const body = scene('autumn-moon').pageCheck ?? '';
    const rest = asSwitched(AT_REST);
    expect(check(body, rest)).toBe('not the third season');
    const third: R.MergeGame = { ...rest, merge: { ...rest.merge, season: 2 } };
    expect(check(body, third)).toBeNull();
    expect(check(body, { ...third, merge: { ...third.merge, moonPack: { stones: 565, bought: 0 } } })).toBe('the Moon Pack is for sale (it holds 565, sold from 300)');
    expect(check(body, { ...third, merge: { ...third.merge, card: { ...third.merge.card, marks: 401, claimedFree: 0 } } })).toBe('the Loyalty Card has a reward to claim (9 reached, 0 claimed)');
  });
});
