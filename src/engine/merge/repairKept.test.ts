/**
 * Saves and the three blocks of docs/design/market-round2.md (the Loyalty Card `merge.card`, the
 * Moon Pack `merge.moonPack`, the quotes and granted transactions `merge.paid`;
 * src/engine/merge/repairKept.ts, section 1.4 "Repair" and "Load invariants", section 4.2 "Repair"):
 * - a save from before this build gets a new card, a first Moon Pack and an empty `merge.paid`;
 * - a reload keeps every new field exactly, but for the one thing a load knows: no sheet can be up,
 *   so a quote saved `open` is a sheet that was left and is read back `old`, of the group that was
 *   left and told (section 1.4, "At a load"); it stays matchable, and a second reload changes
 *   nothing more;
 * - junk in any field of any block is repaired by that field's own rule, without touching the
 *   board or the other blocks;
 * - a quote is dropped only when its product or its `known` cannot be read; ids are never cut; the
 *   ledger keeps every entry with an id; no list is capped by count, but for the rules' own bound of
 *   the old quotes (of each product, each of the two groups keeps its newest three, as in play);
 * - a save whose board cannot be used keeps all three, and a fault in one never resets the others;
 * - the load invariants (`fixtureProblems`) hold for every repaired save and catch what breaks them.
 * Every rule is the real one, through the engine's own reconcile.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as E from '../economy';
import { FIXTURE_NOW, baseGameState, fixtureProblems, mergeFixtures, mergeSellingConfig, mergeTestConfig, paidAsLoaded } from '../fixtures/merge';
import * as R from '../merge';
import { mergeEngineMode } from '../mergeMode';
import { installEngineMode } from '../mode';

const cfg = mergeSellingConfig();
const plain = mergeTestConfig();
const P = cfg.merge.products;
const HOUR = 3_600_000;
const JUNK: unknown[] = [null, undefined, 'x', -1, 1e308, Number.NaN, [], {}, true, 99, [1, 2, 3], { c: 9, k: 0 }, 2.5, '', Infinity];

type Json = Record<string, any>;
const copy = (g: R.MergeGame): Json => JSON.parse(JSON.stringify(g));
/** The save loaded as the app loads it (the shared reconcile, then the mode's). */
const load = (raw: unknown, c: R.MergeConfig = cfg) => E.reconcileState(c, raw as never, FIXTURE_NOW) as R.MergeGame;
/** The mode's reconcile alone, on the shared fields of `g`. */
const reconcile = (g: R.MergeGame, raw: unknown, c: R.MergeConfig = cfg) => mergeEngineMode.reconcile(c, { ...baseGameState(FIXTURE_NOW), gems: g.gems, stats: { ...baseGameState(FIXTURE_NOW).stats, playSeconds: g.stats.playSeconds } }, raw) as R.MergeGame;

const quote = (id: string, product: string, what: R.PaidWhat, state: R.PendingQuote['state'], known: string[], extra: Partial<R.PendingQuote> = {}): R.PendingQuote => ({ id, product, atMs: FIXTURE_NOW - 5 * HOUR, askedMs: FIXTURE_NOW - 5 * HOUR - 1234, known, state, wait: null, told: false, what, ...extra });
const entry = (txId: string, product: string, quoteId: string, what: R.PaidWhat, gave: Partial<R.PaidGave>, extra: Partial<R.PaidEntry> = {}): R.PaidEntry => ({ txId, product, quote: quoteId, what, purchasedMs: FIXTURE_NOW - 30 * HOUR, gave: { stones: 0, sparks: 0, card: null, banked: false, readyStones: 0, readySparks: 0, ...gave }, seen: true, late: false, ...extra });

/**
 * A late game with something in every field of the three blocks: every kind of quote in every state, every kind of ledger
 * entry. It is the game as it RUNS: q3's sheet is up (`open`). A save of it read back is the next start, where no sheet can
 * be up: q3 is then a sheet that was left (`LEFT`).
 */
function rich(): R.MergeGame {
  const g = mergeFixtures(cfg).festivalNear;
  const paid: R.PaidState = {
    pending: [
      quote('q3', P.packs[0], { kind: 'pack', stones: 80 }, 'open', ['store-1', 'tx-a']),
      quote('q5', P.moonPack, { kind: 'moonPack', shown: 320 }, 'waiting', ['tx-b'], { wait: 'pending' }),
      quote('q6', P.moonCard, { kind: 'moonCard', card: 2 }, 'old', ['store-7', 'tx-c', 'tx-d', 'tx-e'], { wait: 'unconfirmed', told: true }),
      quote('q9', P.packs[5], { kind: 'pack', stones: 6500 }, 'waiting', [], { wait: 'unconfirmed', atMs: FIXTURE_NOW - 80 * HOUR }),
    ],
    ledger: [
      entry('tx-a', P.packs[0], 'q1', { kind: 'pack', stones: 80 }, { stones: 80 }),
      entry('tx-b', P.moonPack, 'q2', { kind: 'moonPack', shown: 412 }, { stones: 412 }, { seen: false, late: true }),
      entry('tx-c', P.moonCard, 'q4', { kind: 'moonCard', card: 1 }, { stones: 1200, sparks: 15, card: 1 }, { seen: false, late: true, purchasedMs: null }),
      entry('tx-d', P.moonCard, 'q7', { kind: 'moonCard', card: 3 }, { banked: true }),
      entry('tx-e', P.moonCard, 'q8', { kind: 'moonCard', card: 3 }, { card: 3, readyStones: 405, readySparks: 4 }),
    ],
    n: 9,
  };
  return { ...g, merge: { ...g.merge, card: { n: 3, marks: 777, moon: true, banked: 2, claimedFree: 12, claimedMoon: 9 }, moonPack: { stones: 345, bought: 4 }, paid } };
}

/** What a load makes of a quote that was saved `open` (1.4, "At a load"): a sheet that was left. Nothing else of it changes. */
const LEFT = { state: 'old', wait: null, told: true } as const;
/** The rich state's `merge.paid` as the next start reads it: q3 a sheet that was left, every other quote and every entry exactly as saved. */
const richLoaded = (g: R.MergeGame): R.PaidState => ({ ...g.merge.paid, pending: g.merge.paid.pending.map((q) => (q.id === 'q3' ? { ...q, ...LEFT } : q)) });

describe('saves and the Loyalty Card, the Moon Pack and merge.paid', () => {
  beforeAll(() => installEngineMode(mergeEngineMode));
  afterAll(() => installEngineMode(null));

  it('the rich state of these tests keeps every load invariant', () => {
    expect(fixtureProblems(cfg, rich(), { afterPlay: true })).toEqual([]);
    for (const [name, f] of Object.entries(mergeFixtures(cfg))) expect(fixtureProblems(cfg, f), name).toEqual([]);
    for (const [name, f] of Object.entries(mergeFixtures(plain))) expect(fixtureProblems(plain, f), name).toEqual([]);
  });

  it('a new game: a new card, a first Moon Pack, no quote and no transaction', () => {
    const g = E.createInitialState(cfg, FIXTURE_NOW) as R.MergeGame;
    expect(g.merge.card).toEqual({ n: 1, marks: 0, moon: false, banked: 0, claimedFree: 0, claimedMoon: 0 });
    expect(g.merge.moonPack).toEqual({ stones: 200, bought: 0 });
    expect(g.merge.paid).toEqual({ pending: [], ledger: [], n: 0 });
    expect(R.freshKept(cfg)).toEqual({ card: g.merge.card, moonPack: g.merge.moonPack, paid: g.merge.paid });
    expect(g.merge.mstats.stones).toEqual({ start: 10, daily: 0, lantern: 0, season: 0, ad: 0, pack: 0, moonPack: 0, card: 0, moon: 0, spend: 0 });
    // Two new games share nothing that a rule could change in both.
    const other = E.createInitialState(cfg, FIXTURE_NOW) as R.MergeGame;
    expect(other.merge.card).not.toBe(g.merge.card);
    expect(other.merge.paid.ledger).not.toBe(g.merge.paid.ledger);
  });

  it('a save from before this build loads with a new card, a first Moon Pack at its start and an empty merge.paid, and is given nothing for the past', () => {
    for (const [name, g] of Object.entries(mergeFixtures(cfg))) {
      const raw = copy(g);
      delete raw.merge.card;
      delete raw.merge.moonPack;
      delete raw.merge.paid;
      for (const key of ['pack', 'moonPack', 'card', 'moon']) delete raw.merge.mstats.stones[key];
      const back = load(raw);
      expect(back.merge.card, name).toEqual(R.NEW_CARD);
      expect(back.merge.moonPack, name).toEqual({ stones: 200, bought: 0 });
      expect(back.merge.paid, name).toEqual({ pending: [], ledger: [], n: 0 });
      expect(back.merge.mstats.stones, name).toMatchObject({ pack: 0, moonPack: 0, card: 0, moon: 0 });
      expect(back.gems, name).toBe(g.gems);
      expect(back.merge.board, name).toEqual(g.merge.board);
      expect(back.merge.feats, name).toEqual(g.merge.feats);
      expect(fixtureProblems(cfg, back, { afterPlay: true }), name).toEqual([]);
      // Both have started once 30 tickets were paid, and the next paid ticket is the first to count: nothing for the tickets before.
      expect(R.cardStarted(cfg, back), name).toBe(g.merge.feats.tickets >= 30);
      expect(R.moonPackStarted(cfg, back), name).toBe(g.merge.feats.tickets >= 30);
      expect(R.cardView(cfg, back), name).toMatchObject({ marks: 0, reached: 0, waiting: 0 });
    }
  });

  it('a reload keeps every new field exactly, twice over, but for the quote saved `open`: no sheet can be up at a load, so it is a sheet that was left (old, told)', () => {
    const g = rich();
    expect(g.merge.paid.pending.map((q) => [q.id, q.state, q.wait, q.told])).toEqual([['q3', 'open', null, false], ['q5', 'waiting', 'pending', false], ['q6', 'old', 'unconfirmed', true], ['q9', 'waiting', 'unconfirmed', false]]);
    const back = load(copy(g));
    expect(back.merge.card).toEqual(g.merge.card);
    expect(back.merge.moonPack).toEqual(g.merge.moonPack);
    // q3 alone moved, and of q3 only its state and its told mark: its id, product, times, known ids and what it froze are
    // as saved; the three other quotes, the five entries and the count are exactly as saved.
    expect(back.merge.paid.pending.map((q) => [q.id, q.state, q.wait, q.told])).toEqual([['q3', 'old', null, true], ['q5', 'waiting', 'pending', false], ['q6', 'old', 'unconfirmed', true], ['q9', 'waiting', 'unconfirmed', false]]);
    expect(back.merge.paid).toEqual({ pending: [{ ...g.merge.paid.pending[0], state: 'old', told: true }, ...g.merge.paid.pending.slice(1)], ledger: g.merge.paid.ledger, n: 9 });
    expect(back.merge.paid).toEqual(richLoaded(g));
    expect(back.merge.paid).toEqual(paidAsLoaded(g.merge.paid));
    expect(back.merge.mstats.stones).toEqual(g.merge.mstats.stones);
    // A second reload changes nothing more: a state a start has read is read back exactly.
    const again = load(copy(back));
    expect(again.merge.card).toEqual(g.merge.card);
    expect(again.merge.moonPack).toEqual(g.merge.moonPack);
    expect(again.merge.paid).toEqual(back.merge.paid);
    expect(fixtureProblems(cfg, again, { afterPlay: true })).toEqual([]);
    // With q3's sheet answered (no quote open) the same save reads back exactly, every quote as it was.
    for (const answered of [{ state: 'waiting', wait: 'pending' }, { state: 'old', wait: null, told: true }, { state: 'old', wait: 'unconfirmed' }] as Partial<R.PendingQuote>[]) {
      const settled: R.MergeGame = { ...g, merge: { ...g.merge, paid: { ...g.merge.paid, pending: g.merge.paid.pending.map((q) => (q.id === 'q3' ? { ...q, ...answered } : q)) } } };
      expect(load(copy(settled)).merge.paid, JSON.stringify(answered)).toEqual(settled.merge.paid);
    }
    // Every fixture, in both test configs: none holds an open quote (each is a state as a start reads it), so each reads back exactly.
    for (const c of [cfg, plain]) {
      for (const [name, f] of Object.entries(mergeFixtures(c))) {
        expect(f.merge.paid.pending.map((q) => q.state), name).not.toContain('open');
        const b = load(copy(f), c);
        expect([b.merge.card, b.merge.moonPack, b.merge.paid], name).toEqual([f.merge.card, f.merge.moonPack, f.merge.paid]);
      }
    }
  });
});

describe('junk in a block is repaired by its own rule, without touching the board or the other blocks', () => {
  const g = rich();
  const clean = reconcile(g, copy(g));

  /** The save with `change` made to its raw merge block, reconciled; the board and every field outside `blocks` must be what a clean reload gives. */
  function broken(change: (m: Json) => void, blocks: ('card' | 'moonPack' | 'paid')[]): R.MergeGame {
    const raw = copy(g);
    change(raw.merge);
    const back = reconcile(g, raw);
    expect(fixtureProblems(cfg, back, { afterPlay: true })).toEqual([]);
    const kept: Partial<R.MergeState> = {};
    for (const b of blocks) (kept as Json)[b] = clean.merge[b];
    expect({ ...back.merge, ...kept }).toEqual(clean.merge);
    expect({ ...back, merge: clean.merge }).toEqual(clean);
    return back;
  }

  it('the clean reload is the state itself, its open quote read as a sheet that was left; read once more it is itself exactly', () => {
    expect([clean.merge.card, clean.merge.moonPack, clean.merge.paid]).toEqual([g.merge.card, g.merge.moonPack, richLoaded(g)]);
    expect(clean.merge.paid.pending[0]).toEqual({ ...g.merge.paid.pending[0], state: 'old', wait: null, told: true });
    expect(clean.merge.board).toEqual(g.merge.board);
    // The junk tests below compare with this clean reload: what a load does to a sound save is not theirs to show again.
    const twice = reconcile(clean, copy(clean));
    expect([twice.merge.card, twice.merge.moonPack, twice.merge.paid]).toEqual([clean.merge.card, clean.merge.moonPack, clean.merge.paid]);
  });

  it('the card (3.3): every field by itself, and what one cannot say the others do; a counter no play could reach is unreadable; the claims stay inside the rewards reached', () => {
    // The rich card: card 3 with 777 marks (15 rewards reached), its Moon Card, 12 rewards claimed on the free side and 9 on the Moon side.
    const tiers = cfg.merge.shop.card.tiers;
    const reachedAt = (marks: number) => tiers.filter((x) => x.at <= marks).length;
    expect(reachedAt(777)).toBe(15);
    for (const j of JUNK) {
      const tag = JSON.stringify(j) ?? String(j);
      const sane = (def: number, lo = 0, hi = R.COUNT_MAX) => (typeof j === 'number' && Number.isFinite(j) && j >= lo && j <= hi ? Math.floor(j) : def);
      // The number: unreadable, the highest card a quote or a granted Moon Card names (card 3: the entries tx-d and tx-e).
      expect(broken((m) => (m.card.n = j), ['card']).merge.card, `n = ${tag}`).toEqual({ ...g.merge.card, n: sane(3, 1) });
      // The marks: unreadable, those of the last reward a counter says was claimed (reward 12 stands at 570); readable, the claims follow them.
      const marks = sane(570);
      expect(broken((m) => (m.card.marks = j), ['card']).merge.card, `marks = ${tag}`).toEqual({ ...g.merge.card, marks, claimedFree: Math.min(12, reachedAt(marks)), claimedMoon: Math.min(9, reachedAt(marks)) });
      expect(broken((m) => (m.card.banked = j), ['card']).merge.card, `banked = ${tag}`).toEqual({ ...g.merge.card, banked: sane(0, 0, 99) });
      // The Moon Card: unreadable, the Moon side was claimed from (9 rewards), so the card has it.
      expect(broken((m) => (m.card.moon = j), ['card']).merge.card, `moon = ${tag}`).toEqual(g.merge.card);
      // A claim counter: inside the rewards reached; unreadable, all of them (never 0: a reward is not paid twice). The Moon side is never ahead of
      // the free side, and it is the free counter that gives way: one read below the Moon one (9) is raised to it, the Moon one never lowered to it.
      const free = typeof j === 'number' && Number.isFinite(j) && j >= 0 ? Math.min(15, Math.floor(j)) : 15;
      expect(broken((m) => (m.card.claimedFree = j), ['card']).merge.card, `claimedFree = ${tag}`).toEqual({ ...g.merge.card, claimedFree: Math.max(free, 9), claimedMoon: 9 });
      // The Moon counter: unreadable, everything the free side claimed (12); read above the free one, the free one is raised to it, inside the 15 reached.
      const moon = typeof j === 'number' && Number.isFinite(j) && j >= 0 ? Math.min(15, Math.floor(j)) : 12;
      expect(broken((m) => (m.card.claimedMoon = j), ['card']).merge.card, `claimedMoon = ${tag}`).toEqual({ ...g.merge.card, claimedFree: Math.max(12, moon), claimedMoon: moon });
      // The whole block gone: a new card with the number the purchases name and the Moon Card they say went onto it (tx-e went onto card 3);
      // merge.paid, the card quote of card 2 among it, as it was.
      if (j === null || typeof j !== 'object' || Array.isArray(j)) expect(broken((m) => (m.card = j), ['card']).merge.card, `card = ${tag}`).toEqual({ ...R.NEW_CARD, n: 3, moon: true });
    }
    // 1e308 marks or banked Moon Cards are no endless row of full cards.
    const huge = broken((m) => Object.assign(m.card, { marks: 1e308, banked: 1e308, n: 1e308 }), ['card']);
    expect(huge.merge.card).toMatchObject({ n: 3, marks: 570, banked: 0 });
    expect(R.cardView(cfg, huge).full).toBe(false);
    // `moon` exactly false is read: the card has no Moon Card and no claim on that side.
    expect(broken((m) => (m.card.moon = false), ['card']).merge.card).toEqual({ ...g.merge.card, moon: false, claimedMoon: 0 });
    // Unreadable with nothing claimed on the Moon side: the ledger says whether a Moon Card went onto THIS card (tx-e went onto card 3;
    // tx-c was paid at once for card 1 and tx-d was kept: neither is a card's Moon Card).
    const flagLost = (m: Json) => Object.assign(m.card, { moon: 'x', claimedMoon: 0 });
    expect(broken(flagLost, ['card']).merge.card).toEqual({ ...g.merge.card, moon: true, claimedMoon: 0 });
    expect(broken((m) => { flagLost(m); m.card.n = 1; }, ['card', 'paid']).merge.card).toMatchObject({ n: 1, moon: false });
    expect(broken((m) => { flagLost(m); m.paid.ledger[4].gave.banked = true; }, ['card', 'paid']).merge.card.moon).toBe(false);
    expect(broken((m) => { flagLost(m); m.paid.ledger = []; }, ['card', 'paid']).merge.card.moon).toBe(false);
    // With no purchase that names a card and no number of its own, it is card 1; marks no counter can vouch for are 0.
    expect(reconcile(g, { merge: { card: { n: 'x', marks: 'x', moon: 'x', banked: 'x', claimedFree: 'x', claimedMoon: 'x' } } }).merge.card).toEqual(R.NEW_CARD);
    // Both counters unreadable on a card with marks: everything reached counts as claimed, on the side the card holds.
    expect(broken((m) => Object.assign(m.card, { claimedFree: 'x', claimedMoon: 'x' }), ['card']).merge.card).toEqual({ ...g.merge.card, claimedFree: 15, claimedMoon: 15 });
    expect(broken((m) => Object.assign(m.card, { moon: false, claimedFree: 'x', claimedMoon: 'x' }), ['card']).merge.card).toEqual({ ...g.merge.card, moon: false, claimedFree: 15, claimedMoon: 0 });
    // Two readable counters that contradict each other, every pair there is on this card: the Moon side is never ahead, never lowered below what
    // the save says it claimed unless the marks do not reach that far, and the Claim after the repair pays nothing of the Moon side a second time.
    const side = (from: number, to: number) => cfg.merge.shop.card.tiers.slice(from, to).reduce((sum, x) => [sum[0] + x.moon.stones, sum[1] + x.moon.sparks], [0, 0]);
    for (let savedFree = 0; savedFree <= 16; savedFree++) {
      for (let savedMoon = 0; savedMoon <= 16; savedMoon++) {
        const tag = `free ${savedFree}, Moon ${savedMoon}`;
        const back = broken((m) => Object.assign(m.card, { claimedFree: savedFree, claimedMoon: savedMoon }), ['card']);
        const { claimedFree, claimedMoon } = back.merge.card;
        expect(claimedMoon, tag).toBe(Math.min(savedMoon, 15));
        expect(claimedFree, tag).toBe(Math.min(Math.max(savedFree, savedMoon), 15));
        const v = R.cardView(cfg, back);
        expect([v.claimFree, v.claimMoon], tag).toEqual([15 - claimedFree, 15 - claimedMoon]);
        // What a Claim now pays on the Moon side is the rewards above the saved Moon counter: none of those it says were claimed.
        const ev: R.MergeEvent[] = [];
        const after = R.claimCard(cfg, back, ev);
        expect([after.merge.mstats.stones.moon - back.merge.mstats.stones.moon, after.merge.card.claimedMoon], tag).toEqual([side(Math.min(savedMoon, 15), 15)[0], 15]);
      }
    }
    // The reviewer's case (R4): 600 marks reach 12 rewards, both sides claimed to 12, the free counter damaged down to 5. It reads back 12 and 12,
    // and a Claim is refused (the same object): before, the Moon counter was lowered to 5 and rewards 6 to 12 of the Moon side were paid again.
    const twelve = reconcile(g, (() => { const raw = copy(g); Object.assign(raw.merge.card, { marks: 600, claimedFree: 5, claimedMoon: 12 }); return raw; })());
    expect(twelve.merge.card).toMatchObject({ marks: 600, moon: true, claimedFree: 12, claimedMoon: 12 });
    expect(R.cardView(cfg, twelve)).toMatchObject({ claimFree: 0, claimMoon: 0, claimStones: 0, claimSparks: 0 });
    expect(R.claimCard(cfg, twelve)).toBe(twelve);
    // Without its Moon Card the Moon counter says nothing: the free counter stays what the save says.
    expect(broken((m) => Object.assign(m.card, { moon: false, claimedFree: 5, claimedMoon: 12 }), ['card']).merge.card).toEqual({ ...g.merge.card, moon: false, claimedFree: 5, claimedMoon: 0 });
    // A game without a card keeps no claim.
    const off = reconcile(g, copy(g), plain);
    expect(off.merge.card).toEqual({ ...g.merge.card, claimedFree: 0, claimedMoon: 0 });
    expect(fixtureProblems(plain, off, { afterPlay: true })).toEqual([]);
  });

  it('the Moon Pack (4.2): an unreadable `bought` is the number of Moon Packs the saved ledger holds, 0 when the ledger cannot say; an unreadable `stones` is the start only while none was bought, else 0; always 0 to the cap', () => {
    // The rich save: 345 in it, 4 bought, and ONE Moon Pack in its ledger (tx-b).
    expect(g.merge.paid.ledger.filter((e) => e.product === P.moonPack).map((e) => e.txId)).toEqual(['tx-b']);
    for (const j of JUNK) {
      const tag = JSON.stringify(j) ?? String(j);
      const finite = typeof j === 'number' && Number.isFinite(j);
      // `stones` unreadable on a Moon Pack that was bought (4 times): never a refill.
      expect(broken((m) => (m.moonPack.stones = j), ['moonPack']).merge.moonPack, `stones = ${tag}`).toEqual({ stones: finite ? Math.min(600, Math.max(0, Math.floor(j as number))) : 0, bought: 4 });
      // On a first one: the start.
      expect(broken((m) => (m.moonPack = { stones: j, bought: 0 }), ['moonPack']).merge.moonPack, `first, stones = ${tag}`).toEqual({ stones: finite ? Math.min(600, Math.max(0, Math.floor(j as number))) : 200, bought: 0 });
      // `bought` unreadable: what the purchases say, one Moon Pack (never 0 while the ledger holds one: 0 would make it a first one again).
      const bought = finite && (j as number) >= 0 && (j as number) <= R.COUNT_MAX ? Math.floor(j as number) : 1;
      expect(broken((m) => (m.moonPack.bought = j), ['moonPack']).merge.moonPack, `bought = ${tag}`).toEqual({ stones: 345, bought });
      // Both unreadable, and the whole block gone: an empty one that was bought, never the start contents again.
      expect(broken((m) => (m.moonPack = { stones: 'x', bought: j }), ['moonPack']).merge.moonPack, `bought = ${tag}, stones unreadable`).toEqual({ stones: 0, bought });
      if (j === null || typeof j !== 'object' || Array.isArray(j)) expect(broken((m) => (m.moonPack = j), ['moonPack']).merge.moonPack, `moonPack = ${tag}`).toEqual({ stones: 0, bought: 1 });
    }
    // Above the cap (a cap is never lowered; a broken number): the cap.
    expect(broken((m) => (m.moonPack.stones = 601), ['moonPack']).merge.moonPack.stones).toBe(600);
    // A ledger that cannot say (not a list, merge.paid gone or absent) and one that holds no Moon Pack: `bought` is 0 as before, and a block that
    // says nothing is a first Moon Pack, as in a save from before this build.
    const silent: ((m: Json) => void)[] = [(m) => (m.paid.ledger = 'x'), (m) => (m.paid = null), (m) => delete m.paid, (m) => (m.paid.ledger = m.paid.ledger.filter((e: Json) => e.product !== P.moonPack))];
    const lost: [(m: Json) => void, R.MoonPackState][] = [
      [(m) => (m.moonPack = null), { stones: 200, bought: 0 }],
      [(m) => delete m.moonPack, { stones: 200, bought: 0 }],
      [(m) => (m.moonPack = { stones: 'x', bought: 'x' }), { stones: 200, bought: 0 }],
      [(m) => (m.moonPack.bought = 'x'), { stones: 345, bought: 0 }],
    ];
    for (const quiet of silent) {
      for (const [lose, want] of lost) {
        const raw = copy(g);
        quiet(raw.merge);
        lose(raw.merge);
        const back = reconcile(g, raw);
        expect(back.merge.moonPack, `${quiet} / ${lose}`).toEqual(want);
        expect(fixtureProblems(cfg, back, { afterPlay: true }), `${quiet} / ${lose}`).toEqual([]);
      }
    }
    // A readable `bought` is the block's own word, whatever the ledger holds.
    expect(broken((m) => (m.moonPack.bought = 0), ['moonPack']).merge.moonPack).toEqual({ stones: 345, bought: 0 });
  });

  it('the Moon Packs the saved ledger holds are counted as the ledger is read: entries with an id, each id once, told by their product, else by what they say they are', () => {
    const count = (ledger: unknown) => R.readMoonPack(cfg, null, { ledger }).bought;
    const mp = (txId: unknown, more: Json = {}) => ({ txId, product: P.moonPack, what: { kind: 'moonPack', shown: 300 }, gave: { stones: 300 }, ...more });
    expect(count([])).toBe(0);
    expect(count([mp('a'), mp('b'), mp('c')])).toBe(3);
    expect(count([mp('a'), mp('a'), mp('b')]), 'one id twice is one purchase').toBe(2);
    expect(count([mp(''), mp(7), mp(null), null, 7, 'x', [], {}]), 'no id, no entry').toBe(0);
    // The product says what it is; only when it cannot be read does the entry's own `what`.
    expect(count([mp('a', { product: P.packs[0] }), mp('b', { product: P.moonCard }), mp('c', { product: 7 }), mp('d', { product: 'no_such_product' }), mp('e', { product: 7, what: { kind: 'pack' } }), mp('f', { product: 7, what: null })])).toBe(2);
    // Of two entries with one id the first is the entry (as the ledger's own reader keeps it).
    expect(count([mp('a', { product: P.packs[0] }), mp('a')])).toBe(0);
    for (const j of JUNK) if (!Array.isArray(j)) expect(R.readMoonPack(cfg, null, { ledger: j }), JSON.stringify(j) ?? String(j)).toEqual({ stones: 200, bought: 0 });
    for (const j of JUNK) expect(R.readMoonPack(cfg, null, j), JSON.stringify(j) ?? String(j)).toEqual({ stones: 200, bought: 0 });
    // A block that says nothing with purchases that say some: an empty Moon Pack with their count. With none: the first one.
    expect(R.readMoonPack(cfg, 'x', { ledger: [mp('a'), mp('b')] })).toEqual({ stones: 0, bought: 2 });
    expect(R.readMoonPack(cfg, undefined, { ledger: [mp('a', { product: P.packs[1] })] })).toEqual({ stones: 200, bought: 0 });
  });

  it('a first Moon Pack that was bought is not a first one again when its block is lost (its start contents are handed out once)', () => {
    // A game whose first Moon Pack (200 at the start) grew to 300 and was bought: 300 given, an empty one, one bought.
    const T0 = FIXTURE_NOW;
    let x = mergeFixtures(cfg).festivalNear;
    x = { ...x, merge: { ...x.merge, moonPack: { stones: 300, bought: 0 }, paid: { pending: [], ledger: [], n: 0 } } };
    x = R.quotePaid(cfg, x, P.moonPack, T0, [], T0);
    x = R.grantPaid(cfg, x, { productId: P.moonPack, txId: 'tx-first-pack', purchasedMs: T0 + 1000, own: { atMs: T0 } });
    expect(x.merge.moonPack).toEqual({ stones: 0, bought: 1 });
    expect(R.moonPackView(cfg, x)).toMatchObject({ stones: 0, first: false, forSale: false });
    for (const lose of [(m: Json) => (m.moonPack = null), (m: Json) => delete m.moonPack, (m: Json) => (m.moonPack = 'x'), (m: Json) => (m.moonPack = {}), (m: Json) => (m.moonPack = { stones: null, bought: null })]) {
      const raw = copy(x);
      lose(raw.merge);
      const back = reconcile(x, raw);
      expect(back.merge.moonPack, lose.toString()).toEqual({ stones: 0, bought: 1 });
      expect(R.moonPackView(cfg, back), lose.toString()).toMatchObject({ stones: 0, first: false, forSale: false });
      expect(back.merge.paid, lose.toString()).toEqual(x.merge.paid);
      expect(fixtureProblems(cfg, back, { afterPlay: true }), lose.toString()).toEqual([]);
    }
  });

  it('a card block that says nothing keeps the Moon Card the purchases say went onto this card, as a block of unreadable fields does (R5)', () => {
    const T0 = FIXTURE_NOW;
    const base = mergeFixtures(cfg).festivalNear;
    const start = (card: R.CardState): R.MergeGame => ({ ...base, merge: { ...base.merge, card, paid: { pending: [], ledger: [], n: 0 } } });
    // Card 1 with 510 marks; its Moon Card is bought and goes onto it.
    let x = start({ ...R.NEW_CARD, marks: 510 });
    x = R.quotePaid(cfg, x, P.moonCard, T0, [], T0);
    x = R.grantPaid(cfg, x, { productId: P.moonCard, txId: 'tx-moon-card', purchasedMs: T0 + 1000, own: { atMs: T0 } });
    expect(x.merge.card).toMatchObject({ n: 1, moon: true });
    expect(x.merge.paid.ledger[0].gave).toMatchObject({ card: 1, banked: false, stones: 0, sparks: 0 });
    const shapes: [string, (m: Json) => void][] = [['{}', (m) => (m.card = {})], ['null', (m) => (m.card = null)], ['missing', (m) => delete m.card], ['a string', (m) => (m.card = 'x')], ['a list', (m) => (m.card = [1])], ['unreadable fields', (m) => (m.card = { n: 'x', marks: 'x', moon: 'x', banked: 'x', claimedFree: 'x', claimedMoon: 'x' })]];
    for (const [name, lose] of shapes) {
      const raw = copy(x);
      lose(raw.merge);
      const back = reconcile(x, raw);
      expect(back.merge.card, name).toEqual({ ...R.NEW_CARD, n: 1, moon: true });
      expect(back.merge.paid, name).toEqual(x.merge.paid);
      expect(R.cardView(cfg, back), name).toMatchObject({ started: true, moon: true });
      expect(fixtureProblems(cfg, back, { afterPlay: true }), name).toEqual([]);
    }
    // A Moon Card that did not go ONTO the card the purchases name is not that card's: one kept for the next card, one paid at once for
    // a card that was left, one that went onto an earlier card than the highest a purchase names.
    const others: [string, (m: Json) => void, R.CardState][] = [
      ['kept for the next card', (m) => Object.assign(m.paid.ledger[0].gave, { banked: true }), { ...R.NEW_CARD, n: 1 }],
      ['paid at once', (m) => Object.assign(m.paid.ledger[0].gave, { stones: 1200, sparks: 15 }), { ...R.NEW_CARD, n: 1 }],
      ['an earlier card', (m) => m.paid.pending.push(quote('q2', P.moonCard, { kind: 'moonCard', card: 2 }, 'waiting', [])), { ...R.NEW_CARD, n: 2 }],
      ['no ledger', (m) => (m.paid.ledger = 'x'), { ...R.NEW_CARD, n: 1 }],
      ['no purchases at all', (m) => delete m.paid, R.NEW_CARD],
    ];
    for (const [name, change, want] of others) {
      for (const lose of [(m: Json) => (m.card = null), (m: Json) => delete m.card]) {
        const raw = copy(x);
        change(raw.merge);
        lose(raw.merge);
        expect(reconcile(x, raw).merge.card, name).toEqual(want);
      }
    }
  });

  it('a quote: an unreadable state is old, wait null, told true, the times 0, the id a new one', () => {
    const first0 = (change: (q: Json) => void) => broken((m) => change(m.paid.pending[1]), ['paid']).merge.paid.pending[1];
    for (const j of JUNK) {
      const tag = JSON.stringify(j) ?? String(j);
      const first = (change: (q: Json) => void) => broken((m) => change(m.paid.pending[1]), ['paid']).merge.paid;
      const was = g.merge.paid.pending[1];
      expect(first((q) => (q.state = j)).pending[1], `state = ${tag}`).toEqual({ ...was, state: 'old' });
      expect(first((q) => (q.wait = j)).pending[1], `wait = ${tag}`).toEqual({ ...was, wait: null });
      // The one line of an old quote is never shown for a mark that cannot be read: only an exact `false` is "not told".
      expect(first((q) => (q.told = j)).pending[1], `told = ${tag}`).toEqual({ ...was, told: true });
      const time = typeof j === 'number' && Number.isFinite(j) && j >= 0 && j <= 8.64e15 ? j : 0;
      expect(first((q) => (q.atMs = j)).pending[1], `atMs = ${tag}`).toEqual({ ...was, atMs: time });
      expect(first((q) => (q.askedMs = j)).pending[1], `askedMs = ${tag}`).toEqual({ ...was, askedMs: time });
      // A new id, numbered after every quote there ever was; the count follows.
      const renamed = first((q) => (q.id = j));
      expect(renamed.pending[1], `id = ${tag}`).toEqual({ ...was, id: 'q10' });
      expect(renamed.n).toBe(10);
      expect(renamed.pending.map((q) => q.id)).toEqual(['q3', 'q10', 'q6', 'q9']);
      // Everything else of the block as it was.
      expect(first((q) => (q.state = j)).ledger).toEqual(g.merge.paid.ledger);
    }
    expect(first0((q) => (q.told = false)).told).toBe(false);
    expect(first0((q) => (q.told = true)).told).toBe(true);
    // Two quotes with one id, and an id a ledger entry already took: the later one is renamed.
    const twins = broken((m) => (m.paid.pending[3].id = 'q3'), ['paid']).merge.paid;
    expect(twins.pending.map((q) => q.id)).toEqual(['q3', 'q5', 'q6', 'q10']);
    const taken = broken((m) => (m.paid.pending[0].id = 'q4'), ['paid']).merge.paid;
    expect(taken.pending.map((q) => q.id)).toEqual(['q10', 'q5', 'q6', 'q9']);
    // `n` is at least the highest quote number there is, pending or taken by a ledger entry.
    for (const j of JUNK) expect(broken((m) => (m.paid.n = j), ['paid']).merge.paid.n, `n = ${String(j)}`).toBe(typeof j === 'number' && j === 99 ? 99 : 9);
    expect(broken((m) => (m.paid.pending = [m.paid.pending[0]]), ['paid']).merge.paid.n).toBe(9);
    expect(broken((m) => Object.assign(m.paid, { n: 0, pending: [] }), ['paid']).merge.paid.n).toBe(8);
  });

  it('what a quote froze: a pack takes its listed value, a Moon Pack at least its minimum, a card quote a card from 1 to the current one', () => {
    for (const j of JUNK) {
      const tag = JSON.stringify(j) ?? String(j);
      const at = (i: number, change: (q: Json) => void) => broken((m) => change(m.paid.pending[i]), ['paid']).merge.paid.pending;
      // The whole `what`, or its figure: the merge block still says what the product is.
      expect(at(0, (q) => (q.what = j))[0].what, `pack what = ${tag}`).toEqual({ kind: 'pack', stones: 80 });
      expect(at(3, (q) => (q.what = { kind: 'pack', stones: j }))[3].what, `pack stones = ${tag}`).toEqual({ kind: 'pack', stones: j === 99 ? 99 : 6500 });
      // A Moon Pack quote froze at least `min` (no button ever showed less) and at most the cap: a matched purchase always gives something.
      expect(at(1, (q) => (q.what = j))[1].what, `Moon Pack what = ${tag}`).toEqual({ kind: 'moonPack', shown: 300 });
      expect(at(1, (q) => (q.what = { kind: 'moonPack', shown: j }))[1].what, `shown = ${tag}`).toEqual({ kind: 'moonPack', shown: typeof j === 'number' && Number.isFinite(j) ? Math.min(600, Math.max(300, Math.floor(j))) : 300 });
      // A card quote names a card from 1 to the current one (3): unreadable or above it, the current card.
      expect(at(2, (q) => (q.what = j))[2].what, `card what = ${tag}`).toEqual({ kind: 'moonCard', card: 3 });
      expect(at(2, (q) => (q.what = { kind: 'moonCard', card: j }))[2].what, `card = ${tag}`).toEqual({ kind: 'moonCard', card: typeof j === 'number' && Number.isFinite(j) && j >= 1 && j <= 3 ? Math.floor(j) : 3 });
    }
    expect(broken((m) => (m.paid.pending[1].what.shown = 450), ['paid']).merge.paid.pending[1].what).toEqual({ kind: 'moonPack', shown: 450 });
    // A kind that contradicts the product: the product decides (the store charged for it).
    expect(broken((m) => (m.paid.pending[1].what = { kind: 'pack', stones: 6500 }), ['paid']).merge.paid.pending[1].what).toEqual({ kind: 'moonPack', shown: 300 });
    // A card number from 1 to the current card is kept as it is (a card that was left: the grant pays its Moon side whole); one above it is the current card.
    expect(broken((m) => (m.paid.pending[2].what.card = 1), ['paid']).merge.paid.pending[2].what).toEqual({ kind: 'moonCard', card: 1 });
    expect(broken((m) => (m.paid.pending[2].what.card = 4), ['paid']).merge.paid.pending[2].what).toEqual({ kind: 'moonCard', card: 3 });
    // It follows the card as it was just read: on a card numbered 1 every card quote is for card 1. An unreadable number
    // does not come to that: the card is then the highest one a purchase names, so no quote is moved.
    expect(broken((m) => (m.card.n = 1), ['card', 'paid']).merge.paid.pending[2].what).toEqual({ kind: 'moonCard', card: 1 });
    expect(broken((m) => (m.card.n = 'x'), ['card']).merge.paid.pending[2].what).toEqual({ kind: 'moonCard', card: 2 });
    expect(R.giveMoonCard(cfg, g, 99).gave).toEqual(R.giveMoonCard(cfg, g, 3).gave);
  });

  it('a quote is dropped only when its product or its known ids cannot be read', () => {
    const ids = (p: R.PaidState) => p.pending.map((q) => q.id);
    for (const j of JUNK) {
      const tag = JSON.stringify(j) ?? String(j);
      // The product: not a name at all.
      const noProduct = broken((m) => (m.paid.pending[1].product = j), ['paid']).merge.paid;
      if (typeof j === 'string' && j.length > 0) expect(ids(noProduct), `product = ${tag}`).toEqual(['q3', 'q5', 'q6', 'q9']);
      else expect(ids(noProduct), `product = ${tag}`).toEqual(['q3', 'q6', 'q9']);
      // The known ids: not a list.
      const noKnown = broken((m) => (m.paid.pending[0].known = j), ['paid']).merge.paid;
      // (Kept, q3 is the quote the save held open: a sheet that was left, as in every load of this save.)
      if (Array.isArray(j)) expect(noKnown.pending[0], `known = ${tag}`).toEqual({ ...g.merge.paid.pending[0], ...LEFT, known: ['tx-a'] });
      else expect(ids(noKnown), `known = ${tag}`).toEqual(['q5', 'q6', 'q9']);
      // A quote that is no object at all.
      expect(ids(broken((m) => (m.paid.pending[2] = j), ['paid']).merge.paid), `quote = ${tag}`).toEqual(['q3', 'q5', 'q9']);
      // The list itself: no quote, and the ledger as it was.
      const none = broken((m) => (m.paid.pending = j), ['paid']).merge.paid;
      if (!Array.isArray(j)) expect(none.pending, `pending = ${tag}`).toEqual([]);
      expect(none.ledger).toEqual(g.merge.paid.ledger);
    }
    // A product the merge block does not name keeps its quote while the quote itself says what it froze ...
    const renamed = broken((m) => (m.paid.pending[0].product = 'night_stones_old'), ['paid']).merge.paid.pending[0];
    expect(renamed).toMatchObject({ id: 'q3', product: 'night_stones_old', what: { kind: 'pack', stones: 80 }, known: ['store-1', 'tx-a'] });
    // ... and is dropped when nothing says so (no kind, or a pack with neither its Moonstones nor a listed value).
    expect(ids(broken((m) => Object.assign(m.paid.pending[0], { product: 'night_stones_old', what: null }), ['paid']).merge.paid)).toEqual(['q5', 'q6', 'q9']);
    expect(ids(broken((m) => Object.assign(m.paid.pending[0], { product: 'night_stones_old', what: { kind: 'pack', stones: 0 } }), ['paid']).merge.paid)).toEqual(['q5', 'q6', 'q9']);
    // Known ids that are no ids are skipped; every id that is one stays, in order, duplicates and all.
    const mixed = broken((m) => (m.paid.pending[3].known = ['a', 7, null, 'b', '', 'a', { id: 'c' }]), ['paid']).merge.paid.pending[3];
    expect(mixed.known).toEqual(['a', 'b', 'a']);
  });

  it('the ledger keeps every entry whose transaction id is a non-empty string, whatever else in it is unreadable; of two with one id the first', () => {
    const tx = (p: R.PaidState) => p.ledger.map((e) => e.txId);
    for (const j of JUNK) {
      const tag = JSON.stringify(j) ?? String(j);
      const led = (i: number, change: (e: Json) => void) => broken((m) => change(m.paid.ledger[i]), ['paid']).merge.paid;
      // The id itself: the entry goes (nothing can name it), the others stay.
      const noId = led(1, (e) => (e.txId = j));
      if (typeof j === 'string' && j.length > 0) expect(tx(noId), `txId = ${tag}`).toEqual(['tx-a', j, 'tx-c', 'tx-d', 'tx-e']);
      else expect(tx(noId), `txId = ${tag}`).toEqual(['tx-a', 'tx-c', 'tx-d', 'tx-e']);
      // Any other field: the entry stays, with that field's default.
      for (const key of ['product', 'quote', 'what', 'purchasedMs', 'gave', 'seen', 'late']) {
        const p = led(2, (e) => (e[key] = j));
        expect(tx(p), `${key} = ${tag}`).toEqual(['tx-a', 'tx-b', 'tx-c', 'tx-d', 'tx-e']);
        expect(p.pending.map((q) => q.id), `${key} = ${tag}`).toEqual(['q3', 'q5', 'q6', 'q9']);
      }
      expect(led(2, (e) => (e.gave = j)).ledger[2].gave, `gave = ${tag}`).toEqual({ stones: 0, sparks: 0, card: null, banked: false, readyStones: 0, readySparks: 0 });
      // `seen` is false only when it is exactly false: no receipt for an entry whose mark cannot be read.
      expect(led(2, (e) => (e.seen = j)).ledger[2].seen, `seen = ${tag}`).toBe(true);
      for (const key of ['readyStones', 'readySparks']) expect(led(4, (e) => (e.gave[key] = j)).ledger[4].gave[key as 'readyStones'], `${key} = ${tag}`).toBe(typeof j === 'number' && Number.isFinite(j) && j >= 0 && j <= R.COUNT_MAX ? Math.floor(j) : 0);
      expect(led(2, (e) => (e.purchasedMs = j)).ledger[2].purchasedMs, `purchasedMs = ${tag}`).toBe(typeof j === 'number' && Number.isFinite(j) && j >= 0 && j <= 8.64e15 ? j : null);
      expect(led(2, (e) => (e.what = j)).ledger[2].what, `what = ${tag}`).toEqual({ kind: 'moonCard', card: 1 });
      // The whole list: an empty ledger, and the quotes as they were.
      const none = broken((m) => (m.paid.ledger = j), ['paid']).merge.paid;
      if (!Array.isArray(j)) expect(none.ledger, `ledger = ${tag}`).toEqual([]);
      expect(none.pending.map((q) => q.id)).toEqual(['q3', 'q5', 'q6', 'q9']);
      // The whole block: no quote and no transaction.
      if (j === null || typeof j !== 'object' || Array.isArray(j)) expect(broken((m) => (m.paid = j), ['paid']).merge.paid, `paid = ${tag}`).toEqual({ pending: [], ledger: [], n: 0 });
    }
    expect(broken((m) => (m.paid.ledger[2].seen = false), ['paid']).merge.paid.ledger[2].seen).toBe(false);
    expect(broken((m) => (m.paid.ledger[1].seen = true), ['paid']).merge.paid.ledger[1].seen).toBe(true);
    // `late` (the receipt logs the purchase when it is closed) is what it says when it is a boolean. Missing or unreadable
    // it is `!seen`: in a save from before the field an unseen entry is a later arrival not yet logged, a seen one was logged.
    expect(g.merge.paid.ledger.map((e) => [e.txId, e.seen, e.late])).toEqual([['tx-a', true, false], ['tx-b', false, true], ['tx-c', false, true], ['tx-d', true, false], ['tx-e', true, false]]);
    for (const j of JUNK) {
      const tag = JSON.stringify(j) ?? String(j);
      const want = (seen: boolean) => (typeof j === 'boolean' ? j : !seen);
      expect(broken((m) => (m.paid.ledger[2].late = j), ['paid']).merge.paid.ledger[2].late, `late = ${tag} on an unseen entry`).toBe(want(false));
      expect(broken((m) => (m.paid.ledger[0].late = j), ['paid']).merge.paid.ledger[0].late, `late = ${tag} on a seen entry`).toBe(want(true));
    }
    const beforeTheField = broken((m) => { for (const e of m.paid.ledger) delete e.late; }, ['paid']).merge.paid.ledger;
    expect(beforeTheField.map((e) => [e.txId, e.seen, e.late])).toEqual([['tx-a', true, false], ['tx-b', false, true], ['tx-c', false, true], ['tx-d', true, false], ['tx-e', true, false]]);
    // An unseen entry that says it is not late keeps that (a Buy whose screen had gone: the Buy logged it, its receipt only tells it) ...
    expect(broken((m) => (m.paid.ledger[2].late = false), ['paid']).merge.paid.ledger[2]).toMatchObject({ seen: false, late: false });
    // ... and a seen one that says it is late keeps that too (a later arrival whose receipt was closed).
    expect(broken((m) => (m.paid.ledger[0].late = true), ['paid']).merge.paid.ledger[0]).toMatchObject({ seen: true, late: true });
    // Neither mark readable: seen, and not late (no receipt for what cannot be read, and so nothing logged for it).
    expect(broken((m) => Object.assign(m.paid.ledger[2], { seen: 'x', late: 'x' }), ['paid']).merge.paid.ledger[2]).toMatchObject({ seen: true, late: false });
    // A save from before the receipt kept what became ready: zeros, and everything else of the entry as it was.
    const older = broken((m) => { delete m.paid.ledger[4].gave.readyStones; delete m.paid.ledger[4].gave.readySparks; }, ['paid']).merge.paid.ledger[4];
    expect(older).toEqual({ ...g.merge.paid.ledger[4], gave: { ...g.merge.paid.ledger[4].gave, readyStones: 0, readySparks: 0 } });
    // Two entries with one id: the first is kept.
    const twice = broken((m) => m.paid.ledger.push({ ...m.paid.ledger[0], gave: { stones: 9999, sparks: 0, card: null, banked: false } }), ['paid']).merge.paid;
    expect(tx(twice)).toEqual(['tx-a', 'tx-b', 'tx-c', 'tx-d', 'tx-e']);
    expect(twice.ledger[0].gave.stones).toBe(80);
    // An entry whose product cannot be read is told to every quote: it can never be anybody's again.
    const lost = broken((m) => (m.paid.ledger[1].product = 7), ['paid']).merge.paid;
    for (const q of lost.pending) expect(q.known, q.id).toContain('tx-b');
  });

  it('the last step is amendment 3 again: every quote knows the ledger\'s ids of its product', () => {
    const forgot = broken((m) => {
      m.paid.pending[2].known = [];
      m.paid.pending[0].known = ['store-1'];
    }, ['paid']).merge.paid;
    expect(forgot.pending[2].known).toEqual(['tx-c', 'tx-d', 'tx-e']);
    expect(forgot.pending[0].known).toEqual(['store-1', 'tx-a']);
    // A quote of a product with nothing in the ledger knows nothing more.
    expect(forgot.pending[3].known).toEqual([]);
  });

  it('ids are never cut or shortened, and no list is capped by count (a load applies one bound only, the rules\' own: the old quotes of a group keep their three)', () => {
    const long = 'T'.repeat(5000);
    const many = Array.from({ length: 3000 }, (_, i) => `store-${i}-${'x'.repeat(300)}`);
    const back = broken((m) => {
      m.paid.pending[3].known = many.slice();
      m.paid.ledger[0].txId = long;
      m.paid.pending[0].known = ['store-1', long];
      for (let i = 0; i < 500; i++) m.paid.ledger.push({ ...m.paid.ledger[0], txId: `more-${i}`, product: 'night_elsewhere' });
      for (let i = 0; i < 40; i++) m.paid.pending.push({ ...m.paid.pending[3], id: `q${100 + i}` });
    }, ['paid']).merge.paid;
    expect(back.ledger).toHaveLength(505);
    expect(back.ledger[0].txId).toBe(long);
    expect(back.pending).toHaveLength(44);
    expect(back.pending[3].known).toEqual(many);
    expect(back.pending[0].known).toEqual(['store-1', long]);
    expect(back.n).toBe(139);
    // The forty are WAITING quotes: any number of them is kept. Old quotes are bound by the rules (amendment 1: of a
    // product, three that waited and three that were left), in play and so at a load: forty more of the Wagonload that
    // waited and turned old, and forty of its sheets that the save held open, are the newest three of each group.
    const old = broken((m) => {
      for (let i = 0; i < 40; i++) m.paid.pending.push({ ...m.paid.pending[3], id: `q${100 + i}`, state: 'old' }, { ...m.paid.pending[3], id: `q${200 + i}`, state: 'open', wait: null });
    }, ['paid']).merge.paid;
    expect(old.pending.map((q) => [q.id, q.state, q.wait])).toEqual([
      ['q3', 'old', null],
      ['q5', 'waiting', 'pending'],
      ['q6', 'old', 'unconfirmed'],
      ['q9', 'waiting', 'unconfirmed'],
      ['q137', 'old', 'unconfirmed'],
      ['q237', 'old', null],
      ['q138', 'old', 'unconfirmed'],
      ['q238', 'old', null],
      ['q139', 'old', 'unconfirmed'],
      ['q239', 'old', null],
    ]);
    // The count of quotes made never goes back, so no new quote takes the id of one that went.
    expect(old.n).toBe(239);
    expect(old.ledger).toEqual(g.merge.paid.ledger);
  });
});

describe('a save whose board cannot be used keeps all three, and a fault in one never resets the others', () => {
  beforeAll(() => installEngineMode(mergeEngineMode));
  afterAll(() => installEngineMode(null));
  const g = rich();
  const kept = (x: R.MergeGame) => [x.merge.card, x.merge.moonPack, x.merge.paid];
  /** The three blocks of the rich save as ANY load of it reads them, whatever became of the board: the card and the Moon Pack exactly, merge.paid with its open quote a sheet that was left. */
  const keptLoaded = [g.merge.card, g.merge.moonPack, richLoaded(g)];

  it('the fresh-start fallback keeps the card, the Moon Pack and merge.paid on a new board', () => {
    const boards: ((m: Json) => void)[] = [(m) => (m.board = 'gone'), (m) => (m.chains = 'no'), (m) => (m.board = m.board.slice(0, 55)), (m) => delete m.board, (m) => (m.chains = [])];
    for (const breakIt of boards) {
      const raw = copy(g);
      raw.gems = 333;
      breakIt(raw.merge);
      const back = load(raw);
      // The same three blocks as a load with a sound board reads: the board's fault changes nothing of them.
      expect(kept(back), breakIt.toString()).toEqual(keptLoaded);
      expect(kept(back), breakIt.toString()).toEqual(kept(load(copy(g))));
      // The board is a new game's; the saved Moonstones stay and the start gift is not given again.
      expect(back.merge.season).toBe(0);
      expect(back.merge.feats.tickets).toBe(0);
      expect(back.merge.script).toBe('fox');
      expect(back.gems).toBe(333);
      expect(back.merge.mstats.stones.start).toBe(0);
      expect(fixtureProblems(cfg, back), breakIt.toString()).toEqual([]);
      // What was paid for is still there: the card has started whatever the new count says, and so has the Moon Pack.
      expect(R.cardStarted(cfg, back)).toBe(true);
      expect(R.cardView(cfg, back)).toMatchObject({ n: 3, marks: 777, moon: true, banked: 2 });
      expect(R.moonPackStarted(cfg, back)).toBe(true);
    }
    // A merge block that holds nothing but the three.
    const only = load({ ...copy(g), merge: { card: g.merge.card, moonPack: g.merge.moonPack, paid: g.merge.paid } });
    expect(kept(only)).toEqual(keptLoaded);
    // No merge block at all: a new game's three.
    const none = load({ ...copy(g), merge: undefined });
    expect(kept(none)).toEqual([R.NEW_CARD, { stones: 200, bought: 0 }, { pending: [], ledger: [], n: 0 }]);
    for (const raw of [null, undefined, 42, 'x', {}, { merge: null }, { merge: 7 }, { merge: [1, 2] }]) expect(kept(reconcile(g, raw))).toEqual([R.NEW_CARD, { stones: 200, bought: 0 }, { pending: [], ledger: [], n: 0 }]);
  });

  it('each block has its own guard: a reader that fails gives that block its new-game value with what the saved purchases still say of it, and nothing else moves', () => {
    const clean = reconcile(g, copy(g));
    const trap = (o: object, key: string) => Object.defineProperty(o, key, { enumerable: true, get() { throw new Error(`${key} cannot be read`); } });
    // The card's reader fails.
    const a = copy(g);
    trap(a.merge.card, 'marks');
    const noCard = reconcile(g, a);
    // A new card, numbered as the purchases name it (card 3), so that no quote is moved to another card, with the Moon Card they say went onto it (tx-e).
    expect(noCard.merge.card).toEqual({ ...R.NEW_CARD, n: 3, moon: true });
    expect(noCard.merge.moonPack).toEqual(g.merge.moonPack);
    expect(noCard.merge.paid).toEqual(richLoaded(g));
    expect({ ...noCard.merge, card: clean.merge.card }).toEqual(clean.merge);
    // The Moon Pack's: an empty one that was bought as often as the ledger says (tx-b), never a first one with its start contents again.
    const b = copy(g);
    trap(b.merge.moonPack, 'bought');
    const noPack = reconcile(g, b);
    expect(noPack.merge.moonPack).toEqual({ stones: 0, bought: 1 });
    expect({ ...noPack.merge, moonPack: clean.merge.moonPack }).toEqual(clean.merge);
    // With purchases that say nothing of either (no ledger), each is its new-game value.
    const bare = copy(g);
    trap(bare.merge.card, 'marks');
    trap(bare.merge.moonPack, 'bought');
    bare.merge.paid.ledger = 'x';
    bare.merge.paid.pending = [];
    expect([reconcile(g, bare).merge.card, reconcile(g, bare).merge.moonPack]).toEqual([R.NEW_CARD, { stones: 200, bought: 0 }]);
    // merge.paid's.
    const c = copy(g);
    trap(c.merge.paid.ledger[0], 'txId');
    const noPaid = reconcile(g, c);
    expect(noPaid.merge.paid).toEqual({ pending: [], ledger: [], n: 0 });
    expect({ ...noPaid.merge, paid: clean.merge.paid }).toEqual(clean.merge);
    // The board's repair fails: a fresh board, and all three kept.
    const d = copy(g);
    trap(d.merge, 'lanterns');
    const noBoard = reconcile(g, d);
    expect(noBoard.merge.season).toBe(0);
    expect(noBoard.merge.script).toBe('fox');
    expect(kept(noBoard)).toEqual(keptLoaded);
    for (const x of [noCard, noPack, noPaid, noBoard]) expect(fixtureProblems(cfg, x, { afterPlay: true })).toEqual([]);
  });

  it('readKept never throws, whatever it is handed', () => {
    for (const raw of [null, undefined, 42, 'x', [], {}, { card: 'x', moonPack: [], paid: 9 }, { paid: { pending: 'x', ledger: {}, n: 'n' } }, { paid: { pending: [null, 7, {}], ledger: [null, { txId: 5 }] } }]) {
      expect(R.readKept(cfg, raw)).toEqual({ card: R.NEW_CARD, moonPack: { stones: 200, bought: 0 }, paid: { pending: [], ledger: [], n: 0 } });
    }
  });
});

describe('at a load no sheet can be up (1.4, "At a load"): a quote saved `open` is a sheet that was left', () => {
  beforeAll(() => installEngineMode(mergeEngineMode));
  afterAll(() => installEngineMode(null));
  const g = rich();
  const brief = (p: R.PaidState) => p.pending.map((q) => [q.id, q.state, q.wait, q.told]);
  /** The save's reader on a `merge.paid` that holds these quotes (the rich card, the rich ledger), as JSON gives them back. */
  const read = (pending: Json[], more: Json = {}) => R.readPaid(cfg, JSON.parse(JSON.stringify({ ...g.merge.paid, pending, ...more })), g.merge.card);
  /** A saved quote of a pack the rich ledger holds no purchase of (the Bowl; `product`: another pack), in `state`. */
  const saved = (id: string, state: unknown, extra: Json = {}, product = P.packs[1]): Json => ({ ...quote(id, product, { kind: 'pack', stones: R.packStones(cfg, product)! }, 'open', []), state, ...extra });
  const open = (id: string, product?: string) => saved(id, 'open', {}, product);
  /** A sheet that was cancelled, or left at an earlier start. */
  const left = (id: string, product?: string) => saved(id, 'old', { told: true }, product);
  /** A purchase that waited for its answer and turned old: its line still shows. */
  const waited = (id: string, product?: string) => saved(id, 'old', { wait: 'pending' }, product);
  const waits = (id: string, product?: string) => saved(id, 'waiting', { wait: 'unconfirmed' }, product);

  it('it is read old, of the group that was left (wait null) and told, whatever the save says of its wait and of its told mark; nothing else of it changes', () => {
    for (const wait of [null, 'pending', 'unconfirmed', 7, 'x', undefined]) {
      for (const told of [false, true, 'x', null, undefined]) {
        const paid = read([saved('q11', 'open', { wait, told, known: ['store-1', 'store-2'], atMs: 1234, askedMs: 999 })], { n: 11 });
        expect(paid.pending, `wait = ${String(wait)}, told = ${String(told)}`).toEqual([{ id: 'q11', product: P.packs[1], atMs: 1234, askedMs: 999, known: ['store-1', 'store-2'], state: 'old', wait: null, told: true, what: { kind: 'pack', stones: 260 } }]);
        expect([paid.ledger, paid.n]).toEqual([g.merge.paid.ledger, 11]);
      }
    }
    // Each of the three things, what it froze as saved; and the last step still tells it the ledger's ids of its product (amendment 3).
    const three = [quote('q11', P.packs[5], { kind: 'pack', stones: 6500 }, 'open', ['store-1']), quote('q12', P.moonPack, { kind: 'moonPack', shown: 412 }, 'open', []), quote('q13', P.moonCard, { kind: 'moonCard', card: 2 }, 'open', ['tx-c'])];
    expect(read(three, { n: 13 }).pending).toEqual([
      { ...three[0], ...LEFT },
      { ...three[1], ...LEFT, known: ['tx-b'] },
      { ...three[2], ...LEFT, known: ['tx-c', 'tx-d', 'tx-e'] },
    ]);
  });

  it('only `open` is read so: a waiting quote is read waiting, an old one as it is, each with its wait and its told mark; an unreadable state is old and keeps both too', () => {
    for (const wait of [null, 'pending', 'unconfirmed'] as const) {
      for (const told of [false, true]) {
        expect(brief(read([saved('q11', 'waiting', { wait, told })]))).toEqual([['q11', 'waiting', wait, told]]);
        expect(brief(read([saved('q11', 'old', { wait, told })]))).toEqual([['q11', 'old', wait, told]]);
        for (const state of ['OPEN', 'opened', ' open', 'left', '', 0, null, ['open'], { state: 'open' }]) expect(brief(read([saved('q11', state, { wait, told })])), JSON.stringify(state)).toEqual([['q11', 'old', wait, told]]);
      }
    }
  });

  it('it stays matchable and stands for nothing: a purchase paid at that sheet is granted to it as a later arrival, with a receipt to show', () => {
    const back = load(copy(g));
    const handful = P.packs[0];
    expect(back.merge.paid.pending[0]).toEqual({ ...g.merge.paid.pending[0], ...LEFT });
    // It stood while its sheet was up; after the load nothing stands for it and no line shows.
    expect([R.standingQuotes(g, handful), R.standingQuotes(back, handful)]).toEqual([1, 0]);
    expect(R.paidView(cfg, back, handful, FIXTURE_NOW)).toEqual({ standing: 0, waiting: false, lapsed: false, refusal: null });
    expect(R.quoteKept(back, handful)).toBe(true);
    // The transaction of that sheet, dated after the quote was asked: this quote's, at what it froze, unseen (a receipt tells it).
    const paid = R.grantPaid(cfg, back, { productId: handful, txId: 'tx-at-the-sheet', purchasedMs: FIXTURE_NOW - 5 * HOUR, own: null });
    expect(paid.gems).toBe(back.gems + 80);
    expect(paid.merge.paid.pending.map((q) => q.id)).toEqual(['q5', 'q6', 'q9']);
    expect(paid.merge.paid.ledger[5]).toEqual({ txId: 'tx-at-the-sheet', product: handful, quote: 'q3', what: { kind: 'pack', stones: 80 }, purchasedMs: FIXTURE_NOW - 5 * HOUR, gave: { stones: 80, sparks: 0, card: null, banked: false, readyStones: 0, readySparks: 0 }, seen: false, late: true });
    expect(R.paidUnseen(cfg, paid).map((r) => r.txId)).toEqual(['tx-b', 'tx-c', 'tx-at-the-sheet']);
    expect(fixtureProblems(cfg, paid, { afterPlay: true })).toEqual([]);
    // What it knew at Buy, and a purchase the store dates before it was asked, are no more its own than before the load.
    for (const a of [{ txId: 'store-1', purchasedMs: null }, { txId: 'tx-a', purchasedMs: null }, { txId: 'tx-history', purchasedMs: FIXTURE_NOW - 30 * HOUR }]) expect(R.grantPaid(cfg, back, { productId: handful, own: null, ...a }), a.txId).toBe(back);
  });

  it('the old quotes a load makes obey the bound of their group: of a product the sheets that were left keep their newest three, and the oldest goes', () => {
    const ids = (p: R.PaidState) => p.pending.map((q) => q.id);
    // Three sheets that were cancelled or left before, and a fourth the save holds open.
    const four = read([left('q11'), left('q12'), left('q13'), open('q14')], { n: 14 });
    expect(brief(four)).toEqual([['q12', 'old', null, true], ['q13', 'old', null, true], ['q14', 'old', null, true]]);
    // Three that stood open in the running game (the rules let no more stand): all three are kept, none stands.
    expect(brief(read([open('q11'), open('q12'), open('q13')], { n: 13 }))).toEqual([['q11', 'old', null, true], ['q12', 'old', null, true], ['q13', 'old', null, true]]);
    // Three that were left and three open: the three that were open are the newest.
    expect(ids(read([left('q11'), left('q12'), left('q13'), open('q14'), open('q15'), open('q16')], { n: 16 }))).toEqual(['q14', 'q15', 'q16']);
    // The quotes that WAITED are another group: a sheet that was left never pushes one of them out, nor they one of it; a
    // quote that still waits is in neither.
    const mixed = read([waited('q11'), waited('q12'), waited('q13'), left('q14'), waits('q15'), open('q16'), open('q17'), open('q18')], { n: 18 });
    expect(brief(mixed)).toEqual([
      ['q11', 'old', 'pending', false],
      ['q12', 'old', 'pending', false],
      ['q13', 'old', 'pending', false],
      ['q15', 'waiting', 'unconfirmed', false],
      ['q16', 'old', null, true],
      ['q17', 'old', null, true],
      ['q18', 'old', null, true],
    ]);
    // Each product is counted by itself.
    const jar = P.packs[2];
    expect(ids(read([open('q11'), left('q12', jar), open('q13'), left('q14', jar), open('q15'), left('q16', jar), open('q17'), open('q18', jar)], { n: 18 }))).toEqual(['q13', 'q14', 'q15', 'q16', 'q17', 'q18']);
    // The count of quotes made never goes back: the next quote's id is a new one, not the one that went.
    expect(four.n).toBe(14);
    const next = R.quotePaid(cfg, { ...g, merge: { ...g.merge, paid: four } }, P.packs[1], FIXTURE_NOW, [], FIXTURE_NOW);
    expect(ids(next.merge.paid)).toEqual(['q12', 'q13', 'q14', 'q15']);
    // What the reader gives is what `paidAsLoaded` says, and a second load of it is itself.
    for (const quotes of [[left('q11'), left('q12'), left('q13'), open('q14')], [waited('q11'), waited('q12'), waited('q13'), left('q14'), waits('q15'), open('q16'), open('q17'), open('q18')]]) {
      const raw = { ...g.merge.paid, pending: quotes, n: 18 } as unknown as R.PaidState;
      const once = R.readPaid(cfg, JSON.parse(JSON.stringify(raw)), g.merge.card);
      expect(once).toEqual(paidAsLoaded(raw));
      expect(R.readPaid(cfg, JSON.parse(JSON.stringify(once)), g.merge.card)).toEqual(once);
    }
  });

  it('it is the rules\' own bound, as in play: a group the save holds fuller than three (no rule makes such a save) is cut as the next quote to turn old would cut it', () => {
    const five = [left('q11'), left('q12'), left('q13'), left('q14'), left('q15')];
    const fourWaited = [waited('q21'), waited('q22'), waited('q23'), waited('q24')];
    const loaded = read([...five, ...fourWaited], { n: 25 });
    expect(loaded.pending.map((q) => q.id)).toEqual(['q13', 'q14', 'q15', 'q22', 'q23', 'q24']);
    // In play: the same lists, and one sheet of another product is cancelled.
    const jar = P.packs[2];
    const at = FIXTURE_NOW - HOUR;
    const running: R.MergeGame = { ...g, merge: { ...g.merge, paid: { ...g.merge.paid, pending: [...five, ...fourWaited, { ...open('q26', jar), atMs: at }] as unknown as R.PendingQuote[], n: 26 } } };
    const cancelled = R.settlePaid(cfg, running, 'cancelled', { product: jar, atMs: at });
    expect(cancelled.merge.paid.pending.map((q) => q.id)).toEqual(['q13', 'q14', 'q15', 'q22', 'q23', 'q24', 'q26']);
  });
});

describe('the load invariants catch what breaks them (fixtureProblems)', () => {
  const g = rich();
  const problems = (change: (m: R.MergeState) => void) => {
    const x = JSON.parse(JSON.stringify(g)) as R.MergeGame;
    change(x.merge);
    return fixtureProblems(cfg, x, { afterPlay: true }).join('\n');
  };

  it('the card and the Moon Pack outside their ranges', () => {
    expect(problems((m) => (m.card.claimedFree = 31))).toMatch(/has claimed 31 and 9 of 30 rewards/);
    expect(problems((m) => (m.card.claimedFree = 16))).toMatch(/has claimed 16 rewards and its 777 marks have reached 15/);
    expect(problems((m) => (m.card.claimedMoon = 13))).toMatch(/Moon side \(13 claimed\) is ahead of its free side \(12\)/);
    expect(problems((m) => (m.card.moon = false))).toMatch(/has claimed 9 rewards of a Moon side it has no Moon Card for/);
    expect(problems((m) => (m.card.n = 0))).toMatch(/the Loyalty Card keeps a number/);
    expect(problems((m) => (m.card.marks = 1.5))).toMatch(/the Loyalty Card keeps a number/);
    expect(problems((m) => (m.card.banked = -1))).toMatch(/the Loyalty Card keeps a number/);
    // More Moon Cards kept than a save is read back with (the rules stop counting at BANKED_MAX).
    expect(problems((m) => (m.card.banked = R.BANKED_MAX + 1))).toMatch(/the Loyalty Card keeps a number/);
    expect(problems((m) => (m.card.banked = R.BANKED_MAX))).toBe('');
    expect(problems((m) => (m.moonPack.stones = 601))).toMatch(/the Moon Pack is outside its range \(0 to 600\)/);
    expect(problems((m) => (m.moonPack.bought = -1))).toMatch(/the Moon Pack is outside its range/);
  });

  it('the ledger: an id missing or twice; a quote that does not know a granted id of its product; n below a quote number', () => {
    expect(problems((m) => (m.paid.ledger[0].txId = ''))).toMatch(/a ledger entry without a transaction id/);
    expect(problems((m) => (m.paid.ledger[1].txId = 'tx-a'))).toMatch(/a transaction id is in the ledger twice/);
    expect(problems((m) => (m.paid.pending[2].known = ['tx-c', 'tx-d']))).toMatch(/quote q6 does not know the granted transaction tx-e of its product/);
    expect(problems((m) => (m.paid.n = 8))).toMatch(/quote q9 is numbered above merge\.paid\.n = 8/);
    expect(problems((m) => (m.paid.n = 5))).toMatch(/ledger entry tx-d took quote q7, numbered above merge\.paid\.n = 5/);
    expect(problems((m) => (m.paid.pending[1].id = 'q3'))).toMatch(/two quotes share an id/);
    expect(problems((m) => (m.paid.pending[1].what = { kind: 'moonPack', shown: 601 }))).toMatch(/quote q5: what it froze cannot be read/);
    expect(problems((m) => (m.paid.pending[2].what = { kind: 'moonCard', card: 0 }))).toMatch(/quote q6: what it froze cannot be read/);
    expect(problems((m) => (m.paid.pending[2].what = { kind: 'moonCard', card: 4 }))).toMatch(/quote q6 names card 4, above the current card 3/);
    expect(problems((m) => ((m.paid.ledger[0].gave as { readyStones: unknown }).readyStones = 'x'))).toMatch(/ledger entry tx-a: what it gave cannot be read/);
    expect(problems((m) => (m.paid.pending[0].what = { kind: 'pack', stones: 0 }))).toMatch(/quote q3: what it froze cannot be read/);
    expect(problems((m) => ((m.paid.pending[0] as { state: string }).state = 'lost'))).toMatch(/quote q3: its state, its wait or its told mark cannot be read/);
    expect(problems((m) => ((m as { paid: unknown }).paid = { pending: [], ledger: 'x', n: 0 }))).toMatch(/merge\.paid is not two lists and a count/);
  });
});
