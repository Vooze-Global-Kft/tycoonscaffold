/// <reference types="node" />
/**
 * Every consumable of Lantern Row on the quote route (docs/design/market-round2.md 1.4, 1.5 and the
 * list of section 7): the REAL shared store, the REAL merge mode and the shipped game.json, started
 * by the store's own boot, with a stand-in of the purchase service that behaves as the route assumes
 * a store does (a fresh listing with the store's request time, a sheet that answers, a listener, the
 * same transaction listed again and again). "The next start" is a new store module on the same disk.
 *
 * Shown here, through the mode's actions (./actions.ts) only:
 * - a pack is given once, with the Moonstones of its product, whoever lists its transaction again;
 * - a purchase that is answered later (an approval, a start after the app was closed at the sheet,
 *   a sheet the store called cancelled) is given when the store delivers it, and told by a receipt;
 * - a quote whose sheet was up when the app was closed is read by the next start as a sheet that
 *   was left (at a load no sheet can be up): nothing stands or shows for it, three of them refuse
 *   no Buy, and it is matched all the same;
 * - nothing is given without a quote of this save, for an id a quote knew, or for a purchase dated
 *   before the quote was asked; Restore gives no consumable;
 * - a Buy the rules refuse reads no listing and shows no sheet;
 * - the Moon Pack gives what its button showed or more, never less; the Moon Card belongs to the
 *   card it was bought on, whenever its transaction arrives;
 * - an action answers with what ITS OWN purchase gave;
 * - the Loyalty Card's Claim and "Next card" save at once and hand their events to the screens;
 * - what is kept for good is still sold by the plain `purchase()`, and "bought" is read from
 *   `entitlements.products`;
 * - and, last, a long random player of the route with a model of the store's truth beside the game:
 *   after every step nothing was given twice or unpaid and nothing charged was lost.
 * The rules themselves are tested beside them (src/engine/merge/paid.test.ts, card.test.ts,
 * moonPack.test.ts); the shared route with a test double of a mode in src/state/store.grant.test.ts.
 * No real store has met this route yet: the run of section 7.1 on a store build is the gate.
 */
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fixtureProblems, testPrng } from '../../engine/fixtures/merge';
import type * as R from '../../engine/merge';
import type { PurchaseResult, StoreListing, StoreTransaction } from '../../services/iap';

const h = vi.hoisted(() => ({
  storage: new Map<string, string>(),
  /** Writing the save fails (a full disk). */
  failWrites: false,
  /** A write of the save never finishes (the app is killed while it is under way). */
  stuckWrites: false,
  /** What the store's sheet answers for a product; null: the player leaves it. */
  purchase: null as null | ((id: string) => Promise<PurchaseResult>),
  /** The products whose sheet was shown, in order. */
  sheets: [] as string[],
  /** The store account's transactions: what every listing shows. */
  txs: [] as StoreTransaction[],
  /** How many listings were read. */
  listings: 0,
  /** The store cannot be asked (listing() answers null). */
  unreachable: false,
  /** Awaited inside listing() before it answers; null: at once. */
  listingGate: null as null | (() => Promise<void>),
  /** A real store (a store build); false: the simulated store of the preview and of Expo Go. */
  live: true,
  lastFailure: null as null | 'failed' | 'unavailable',
  listeners: [] as ((l: StoreListing) => void)[],
  owned: [] as string[],
  restoreIds: [] as string[],
  /** Run inside restore() before it answers: a store that reports the restored account to its listener first. */
  restoring: null as null | (() => void),
  played: [] as string[],
  logged: [] as [string, Record<string, unknown>][],
  /** Where an error was recorded (crash.record's context). */
  recorded: [] as string[],
}));

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => h.storage.get(k) ?? null,
    setItem: async (k: string, v: string) => {
      if (h.failWrites) throw new Error('disk full');
      if (h.stuckWrites) await new Promise(() => {});
      h.storage.set(k, v);
    },
    removeItem: async (k: string) => void h.storage.delete(k),
  },
}));
vi.mock('../../generated/activeGame', async () => ({ ACTIVE_GAME_ID: 'night-market', rawGame: (await import('../../../games/night-market/game.json')).default, fxTable: {}, gameAssets: {}, gameSounds: {}, displayFontMetrics: null }));
vi.mock('../../services/fx', () => ({ fx: { play: (k: string) => void h.played.push(k) } }));
vi.mock('../../services/ads', () => ({ ads: { showRewarded: async () => true, maybeShowInterstitial: () => {}, init: () => {}, setAudience: () => {}, interstitials: false, skipRewarded: false, noAds: false } }));
vi.mock('../../services/firebase', () => ({
  analytics: { log: (name: string, params: Record<string, unknown> = {}) => void h.logged.push([name, params]) },
  crash: { record: (_e: unknown, where?: string) => void h.recorded.push(String(where)) },
  fetchRemoteOverrides: async () => ({}),
}));
vi.mock('../../services/iap', () => ({
  iap: {
    init: async () => {},
    owned: async () => h.owned,
    restore: async () => {
      h.restoring?.();
      return h.restoreIds;
    },
    get live() {
      return h.live;
    },
    get lastFailure() {
      return h.lastFailure;
    },
    purchase: async (p: { id: string }) => {
      h.sheets.push(p.id);
      h.lastFailure = null;
      return h.purchase ? h.purchase(p.id) : { ok: false };
    },
    listing: async (): Promise<StoreListing | null> => {
      h.listings++;
      if (h.listingGate) await h.listingGate();
      return h.unreachable ? null : { txs: [...h.txs], fresh: true, requestMs: Date.now() };
    },
    onTransactions: (fn: (l: StoreListing) => void) => {
      h.listeners.push(fn);
      return () => {
        h.listeners = h.listeners.filter((l) => l !== fn);
      };
    },
  },
}));
vi.mock('../../services/region', () => ({ detectRegion: async () => null }));

const KEY = 'save:night-market:merge1';
const HOUR = 3_600_000;
const T0 = Date.UTC(2026, 11, 8, 12, 0, 0);
/** The products of market-round2.md 1.3 these cases name before a game is started (src/modes/merge/wiring.test.ts pins the ids). */
const HANDFUL = 'night_stones_80';
const BOWL = 'night_stones_260';
const MOON_PACK = 'night_moon_pack';
const MOON_CARD = 'night_moon_card';
const AWNINGS = 'night_awnings';
const LATE_HOURS = 'night_late_hours';

const flush = () => new Promise((r) => setTimeout(r, 0));
const onDisk = () => JSON.parse(h.storage.get(KEY)!) as R.MergeGame;
const tx = (txId: string, productId: string, purchasedMs: number | null = Date.now()): StoreTransaction => ({ productId, txId, purchasedMs });
/** The listener reports the account's transactions (never fresh: the report may come from the store's cache). */
const deliver = (txs: StoreTransaction[] = h.txs) => [...h.listeners].forEach((l) => l({ txs: [...txs], fresh: false, requestMs: Date.now() }));
/** A purchase is completed outside the sheet (a parent approves it, the player finishes it in the phone's settings): the store lists it from now on and says so. */
function arrives(txId: string, productId: string, purchasedMs: number | null = Date.now()) {
  h.txs.push(tx(txId, productId, purchasedMs));
  deliver();
}

/** What the store's sheet can answer. */
const sheet = {
  /** Paid: the purchase joins the account's transactions, and the listing that comes back with it shows them all. */
  pays:
    (txId: string) =>
    async (id: string): Promise<PurchaseResult> => {
      const t = tx(txId, id);
      h.txs.push(t);
      return { ok: true, txId, purchasedMs: t.purchasedMs, listed: [...h.txs], requestMs: Date.now() };
    },
  /** The store waits for an approval (Ask to Buy, a slow payment). */
  waits: async (): Promise<PurchaseResult> => {
    h.lastFailure = 'failed';
    return { ok: false, pending: true };
  },
  /** A store error that does not prove nothing was charged. */
  errs: async (): Promise<PurchaseResult> => {
    h.lastFailure = 'failed';
    return { ok: false, unconfirmed: true };
  },
  /** The player leaves the sheet. */
  leaves: async (): Promise<PurchaseResult> => ({ ok: false }),
  /** The store refuses the purchase: nothing was charged. */
  declines: async (): Promise<PurchaseResult> => {
    h.lastFailure = 'failed';
    return { ok: false };
  },
  /** The store has not loaded the product: no sheet could be shown. */
  unavailable: async (): Promise<PurchaseResult> => {
    h.lastFailure = 'unavailable';
    return { ok: false };
  },
};

const NOTHING = { stones: 0, sparks: 0, card: null, banked: false, readyStones: 0, readySparks: 0 };
/** A new card as play left it at `marks`. */
const card = (marks: number, more: Partial<R.CardState> = {}): R.CardState => ({ n: 1, marks, moon: false, banked: 0, claimedFree: 0, claimedMoon: 0, ...more });

/**
 * One start of the app: a new store module with the merge mode installed as its entry installs it
 * (src/modes/contract.ts `installMode`: the merge block parsed in place, the engine before the
 * store), then the store's own boot from the save on disk, if any.
 */
async function start() {
  vi.resetModules();
  const { baseGame } = await import('../../config/game');
  const { installEngineMode } = await import('../../engine/mode');
  const { mergeEngineMode } = await import('../../engine/mergeMode');
  Object.assign(baseGame, mergeEngineMode.config!(baseGame));
  installEngineMode(mergeEngineMode);
  const { useGame } = await import('../../state/store');
  const { modeEvents } = await import('../../state/modeEvents');
  const { mergeActions } = await import('./actions');
  const rules = await import('../../engine/merge');
  /** The rules' events as the screens receive them. */
  const events: R.MergeEvent[] = [];
  modeEvents.subscribe((batch) => void events.push(...(batch as R.MergeEvent[])));
  /** The game of the first state the store took with the game on screen: what the first frame draws. */
  let firstFrame: R.MergeGame | null = null;
  useGame.subscribe((s) => {
    if (s.hydrated && !firstFrame) firstFrame = s.game as unknown as R.MergeGame;
  });
  await useGame.getState().boot();
  await flush(); // the listing read once more after the listener is subscribed
  const cfg = useGame.getState().cfg as unknown as R.MergeConfig;
  const game = () => useGame.getState().game as unknown as R.MergeGame;
  return {
    useGame,
    actions: mergeActions,
    cfg,
    game,
    firstFrame: () => firstFrame as R.MergeGame,
    events,
    product: (id: string) => cfg.monetization.iap.products.find((p) => p.id === id)!,
    /** Puts the game where play would have brought it (the tickets paid, the card, the Moon Pack). */
    play: (merge: Partial<R.MergeState>) => useGame.setState({ game: { ...game(), merge: { ...game().merge, ...merge } } as never }),
    /** One product's purchases as its card shows them. */
    view: (productId: string) => rules.paidView(cfg, game(), productId, Date.now()),
    /** The receipts not yet shown. */
    receipts: () => rules.paidUnseen(cfg, game()),
    cardView: () => rules.cardView(cfg, game()),
    moonPackView: () => rules.moonPackView(cfg, game()),
    /** The store's notices on screen. */
    notices: () => useGame.getState().celebrations.map((c) => c.title),
    ledger: () => game().merge.paid.ledger.map((e) => e.txId),
    stones: () => game().merge.mstats.stones,
  };
}

/**
 * A sheet that stays up until the test answers it: `up` resolves once the store has shown it, with
 * the save as the disk held it at that moment (`vi.waitFor` is not used: it moves the faked clock).
 */
function heldSheet() {
  let shown: (disk: string) => void = () => {};
  let answer: (r: PurchaseResult) => void = () => {};
  const up = new Promise<string>((r) => (shown = r));
  h.purchase = () =>
    new Promise<PurchaseResult>((r) => {
      answer = r;
      shown(h.storage.get(KEY) ?? '');
    });
  return { up, answer: (r: PurchaseResult) => answer(r) };
}

/** Buy, then the app is killed while the store's sheet is up (it never answers): the disk as the kill left it. */
async function killAtSheet(buy: () => Promise<unknown>): Promise<R.MergeGame> {
  const { up } = heldSheet();
  void buy();
  const atSheet = await up;
  h.storage.set(KEY, atSheet);
  return JSON.parse(atSheet) as R.MergeGame;
}

beforeEach(() => {
  vi.useFakeTimers({ now: T0, toFake: ['Date'] });
  h.storage.clear();
  h.failWrites = false;
  h.stuckWrites = false;
  h.purchase = null;
  h.sheets = [];
  h.txs = [];
  h.listings = 0;
  h.unreachable = false;
  h.listingGate = null;
  h.live = true;
  h.lastFailure = null;
  h.listeners = [];
  h.owned = [];
  h.restoreIds = [];
  h.restoring = null;
  h.played = [];
  h.logged = [];
  h.recorded = [];
  delete (globalThis as Record<string, unknown>).__itfStoreTxUnsubscribe;
});

afterEach(async () => {
  vi.useRealTimers();
  (await import('../../engine/mode')).installEngineMode(null);
  // No case may end with an error the store or an action swallowed (a case that provokes one empties the list itself).
  expect(h.recorded).toEqual([]);
});

describe('a pack of Moonstones is granted once, by its transaction (1.4, 1.5)', () => {
  it('each of the six packs gives the Moonstones of its product; the same pack twice in a row is two purchases', async () => {
    const a = await start();
    const gems = a.game().gems;
    const packs = a.cfg.merge.products.packs;
    expect(packs.slice(0, 2)).toEqual([HANDFUL, BOWL]);
    const save = vi.spyOn(a.useGame.getState(), 'save');
    let n = 0;
    h.purchase = (id) => sheet.pays(`tx-${++n}`)(id);
    let bought = 0;
    for (const id of packs) {
      const value = a.product(id).value;
      expect(await a.actions.buyPack(id), id).toEqual({ outcome: 'granted', gave: { ...NOTHING, stones: value }, refusal: null, txId: `tx-${n}` });
      bought += value;
      expect(a.game().gems, id).toBe(gems + bought);
    }
    expect(bought).toBe(80 + 260 + 480 + 1050 + 2300 + 6500);
    expect((await a.actions.buyPack(HANDFUL)).gave).toEqual({ ...NOTHING, stones: 80 });
    expect(a.game().gems).toBe(gems + bought + 80);
    expect(h.sheets).toEqual([...packs, HANDFUL]);
    expect(a.ledger()).toEqual(['tx-1', 'tx-2', 'tx-3', 'tx-4', 'tx-5', 'tx-6', 'tx-7']);
    // Booked in the mode's own Moonstone ledger, under 'pack'.
    expect(a.stones().pack).toBe(bought + 80);
    // No quote is left, and nothing is left to tell: each Buy showed its own purchase.
    expect(a.game().merge.paid.pending).toEqual([]);
    expect(a.receipts()).toEqual([]);
    expect(a.notices()).toEqual([]);
    // The store sounded each purchase (and saved it before it answered); the action saved after each and logged each.
    expect(save).toHaveBeenCalledTimes(7);
    expect(h.played).toEqual(Array(7).fill('purchase_success'));
    expect(h.logged.filter(([name]) => name === 'stones_earn')).toEqual([...packs, HANDFUL].map((id) => ['stones_earn', { from: 'pack', stones: a.product(id).value }]));
    await flush();
    expect(onDisk().gems).toBe(gems + bought + 80);
    expect(onDisk().merge.paid.ledger.map((e) => e.txId)).toEqual(a.ledger());
    expect(h.recorded).toEqual([]);
  });

  it('the listener reports the purchase while its sheet is still up (as the stores do): it is held, and given once, as the sheet\'s own', async () => {
    const a = await start();
    const gems = a.game().gems;
    h.purchase = async (id) => {
      const result = await sheet.pays('tx-1')(id);
      deliver();
      return result;
    };
    expect(await a.actions.buyPack(HANDFUL)).toEqual({ outcome: 'granted', gave: { ...NOTHING, stones: 80 }, refusal: null, txId: 'tx-1' });
    expect(a.game().gems).toBe(gems + 80);
    expect(a.game().merge.paid.ledger.map((e) => [e.txId, e.quote, e.seen])).toEqual([['tx-1', 'q1', true]]);
    expect(a.receipts()).toEqual([]);
    expect(h.played).toEqual(['purchase_success']);
  });

  it('a replay by the listener and at the next start gives nothing more, and a reload keeps the purchases exactly', async () => {
    const a = await start();
    const gems = a.game().gems;
    h.purchase = sheet.pays('tx-1');
    expect((await a.actions.buyPack(HANDFUL)).outcome).toBe('granted');
    // A second product waits for its approval: a quote that the reload must keep too.
    h.purchase = sheet.waits;
    expect((await a.actions.buyPack(BOWL)).outcome).toBe('pending');
    deliver();
    deliver();
    expect(a.game().gems).toBe(gems + 80);
    expect(a.ledger()).toEqual(['tx-1']);
    await a.useGame.getState().save();
    const before = a.game().merge;
    const b = await start();
    expect(b.game().gems).toBe(gems + 80);
    expect(b.game().merge.paid).toEqual(before.paid);
    expect(b.game().merge.card).toEqual(before.card);
    expect(b.game().merge.moonPack).toEqual(before.moonPack);
    expect(b.stones()).toEqual(before.mstats.stones);
    deliver();
    expect(b.game().gems).toBe(gems + 80);
    expect(b.ledger()).toEqual(['tx-1']);
    expect(b.receipts()).toEqual([]);
  });

  it('a save from before this build starts with an empty card, a first Moon Pack and no purchases, keeps its Moonstones, and buys like any other', async () => {
    const a = await start();
    await a.useGame.getState().save();
    const old = JSON.parse(h.storage.get(KEY)!) as { merge: Record<string, unknown> };
    delete old.merge.card;
    delete old.merge.moonPack;
    delete old.merge.paid;
    h.storage.set(KEY, JSON.stringify(old));
    const b = await start();
    expect(b.game().merge.card).toEqual(card(0));
    expect(b.game().merge.moonPack).toEqual({ stones: 200, bought: 0 });
    expect(b.game().merge.paid).toEqual({ pending: [], ledger: [], n: 0 });
    expect(b.game().gems).toBe(a.game().gems);
    h.purchase = sheet.pays('tx-1');
    expect((await b.actions.buyPack(HANDFUL)).gave).toEqual({ ...NOTHING, stones: 80 });
    expect(b.game().gems).toBe(a.game().gems + 80);
  });

  it('the app killed at the sheet: the quote was saved before the sheet, and the next start\'s listing grants the purchase', async () => {
    const a = await start();
    const gems = a.game().gems;
    const saved = await killAtSheet(() => a.actions.buyPack(HANDFUL));
    expect(saved.merge.paid.pending).toMatchObject([{ id: 'q1', product: HANDFUL, atMs: T0, askedMs: T0, known: [], state: 'open', wait: null, told: false, what: { kind: 'pack', stones: 80 } }]);
    expect(saved.gems).toBe(gems);
    // The purchase was paid: the store lists it from now on.
    h.txs = [tx('tx-paid', HANDFUL)];
    const b = await start();
    // The store answered within the start's limit: the Moonstones are in the purse on the first frame.
    expect(b.firstFrame().gems).toBe(gems + 80);
    expect(b.game().gems).toBe(gems + 80);
    expect(b.game().merge.paid.pending).toEqual([]);
    // It arrived with nobody looking: a receipt tells it, and the next start does not give it again.
    expect(b.receipts()).toMatchObject([{ txId: 'tx-paid', product: HANDFUL, kind: 'pack', ...NOTHING, stones: 80 }]);
    await flush();
    const c = await start();
    expect(c.game().gems).toBe(gems + 80);
    expect(c.receipts()).toHaveLength(1);
  });

  it('pending, then approved while the game runs: nothing is given until the store delivers it; the receipt is unseen until markPaidSeen, which saves and logs it as late', async () => {
    const a = await start();
    const gems = a.game().gems;
    h.purchase = sheet.waits;
    expect(await a.actions.buyPack(HANDFUL)).toEqual({ outcome: 'pending', gave: null, refusal: null, txId: null });
    expect(a.notices()).toEqual(['Waiting for approval']);
    expect(a.game().gems).toBe(gems);
    expect(a.view(HANDFUL)).toMatchObject({ standing: 1, waiting: true, lapsed: false, refusal: 'waiting' });
    expect(onDisk().merge.paid.pending.map((q) => [q.id, q.state, q.wait])).toEqual([['q1', 'waiting', 'pending']]);
    h.played = [];
    h.logged = [];
    arrives('tx-approved', HANDFUL);
    expect(a.game().gems).toBe(gems + 80);
    expect(a.view(HANDFUL)).toMatchObject({ standing: 0, waiting: false, lapsed: false, refusal: null });
    expect(h.played).toEqual(['purchase_success']);
    // A grant has no events and logs nothing by itself: the receipt carries it.
    expect(a.events).toEqual([]);
    expect(h.logged).toEqual([]);
    expect(a.receipts()).toMatchObject([{ txId: 'tx-approved', product: HANDFUL, kind: 'pack', ...NOTHING, stones: 80 }]);
    await flush();
    expect(onDisk().merge.paid.ledger.map((e) => [e.txId, e.seen])).toEqual([['tx-approved', false]]);
    h.played = [];
    expect(a.actions.markPaidSeen('tx-approved')).toBe(true);
    expect(a.receipts()).toEqual([]);
    expect(h.played).toEqual([]);
    expect(h.logged).toEqual([['stones_earn', { from: 'pack', stones: 80, late: true }]]);
    await flush();
    expect(onDisk().merge.paid.ledger.map((e) => [e.txId, e.seen])).toEqual([['tx-approved', true]]);
    // A second tap on the receipt, or an id the ledger has not: nothing.
    expect(a.actions.markPaidSeen('tx-approved')).toBe(false);
    expect(a.actions.markPaidSeen('tx-nobody')).toBe(false);
    expect(h.played).toEqual(['ui_denied', 'ui_denied']);
    expect(h.logged).toHaveLength(1);
  });

  it('pending, approved while the game is closed, the game started four days later: given at that start, with its receipt', async () => {
    const a = await start();
    const gems = a.game().gems;
    h.purchase = sheet.waits;
    expect((await a.actions.buyPack(HANDFUL)).outcome).toBe('pending');
    h.txs = [tx('tx-approved', HANDFUL, T0 + 2 * HOUR)];
    vi.setSystemTime(T0 + 96 * HOUR);
    const b = await start();
    expect(b.game().gems).toBe(gems + 80);
    expect(b.receipts().map((r) => [r.txId, r.stones])).toEqual([['tx-approved', 80]]);
    expect(b.view(HANDFUL)).toMatchObject({ standing: 0, waiting: false, lapsed: false, refusal: null });
    expect(b.actions.markPaidSeen('tx-approved')).toBe(true);
  });

  it('four days with no answer: the quote turns old and its line shows until markLapsedTold; a new Buy shows the sheet again, and the old purchase is still given when the store delivers it', async () => {
    const a = await start();
    const gems = a.game().gems;
    h.purchase = sheet.waits;
    expect((await a.actions.buyPack(HANDFUL)).outcome).toBe('pending');
    await flush();
    vi.setSystemTime(T0 + 96 * HOUR);
    const b = await start();
    expect(b.game().gems).toBe(gems);
    expect(b.view(HANDFUL)).toMatchObject({ standing: 0, waiting: false, lapsed: true, refusal: null });
    expect(b.actions.markLapsedTold(HANDFUL)).toBe(true);
    expect(b.view(HANDFUL).lapsed).toBe(false);
    await flush();
    expect(onDisk().merge.paid.pending.map((q) => [q.id, q.state, q.wait, q.told])).toEqual([['q1', 'old', 'pending', true]]);
    h.played = [];
    expect(b.actions.markLapsedTold(HANDFUL)).toBe(false);
    expect(b.actions.markLapsedTold(BOWL)).toBe(false);
    expect(h.played).toEqual(['ui_denied', 'ui_denied']);
    // Nothing is stuck: the pack can be bought again.
    h.purchase = sheet.pays('tx-new');
    expect(await b.actions.buyPack(HANDFUL)).toEqual({ outcome: 'granted', gave: { ...NOTHING, stones: 80 }, refusal: null, txId: 'tx-new' });
    // A parent may answer at any time: the purchase of four days ago is approved now.
    arrives('tx-old', HANDFUL);
    expect(b.game().gems).toBe(gems + 160);
    expect(b.game().merge.paid.pending).toEqual([]);
    expect(b.receipts().map((r) => r.txId)).toEqual(['tx-old']);
  });

  it('cancelled: nothing is given and nothing shows, but a later delivery of that same purchase IS given (an interrupted purchase finished in the phone\'s settings)', async () => {
    const a = await start();
    const gems = a.game().gems;
    h.purchase = sheet.leaves;
    expect(await a.actions.buyPack(HANDFUL)).toEqual({ outcome: 'cancelled', gave: null, refusal: null, txId: null });
    expect(a.game().gems).toBe(gems);
    expect(a.notices()).toEqual([]);
    expect(h.played).toEqual([]);
    // No purchase stands and no line shows; the quote is kept, silent, so that the transaction still finds it.
    expect(a.view(HANDFUL)).toMatchObject({ standing: 0, waiting: false, lapsed: false, refusal: null });
    expect(a.game().merge.paid.pending.map((q) => [q.id, q.state, q.wait, q.told])).toEqual([['q1', 'old', null, true]]);
    await flush();
    expect(onDisk().merge.paid.pending).toHaveLength(1);
    arrives('tx-finished', HANDFUL);
    expect(a.game().gems).toBe(gems + 80);
    expect(a.receipts().map((r) => [r.txId, r.stones])).toEqual([['tx-finished', 80]]);
    // Given exactly once.
    deliver();
    const b = await start();
    expect(b.game().gems).toBe(gems + 80);
    expect(b.ledger()).toEqual(['tx-finished']);
  });

  it('a store error that may follow a charge keeps the quote waiting, and the purchase is given when the listing shows it', async () => {
    const a = await start();
    const gems = a.game().gems;
    h.purchase = sheet.errs;
    expect(await a.actions.buyPack(HANDFUL)).toEqual({ outcome: 'unconfirmed', gave: null, refusal: null, txId: null });
    expect(a.notices()).toEqual(['Not confirmed yet']);
    expect(a.view(HANDFUL)).toMatchObject({ standing: 1, waiting: true });
    arrives('tx-charged', HANDFUL);
    expect(a.game().gems).toBe(gems + 80);
    expect(a.receipts().map((r) => r.txId)).toEqual(['tx-charged']);
  });

  it('nothing was charged: the store unreachable makes no quote; a save that cannot be written and a product not loaded take the quote back; a refusal of the store leaves nothing standing', async () => {
    const a = await start();
    const gems = a.game().gems;
    // The store cannot be asked: no quote, no sheet.
    h.unreachable = true;
    expect(await a.actions.buyPack(HANDFUL)).toEqual({ outcome: 'failed', gave: null, refusal: null, txId: null });
    expect(a.notices()).toEqual(['Store not reachable']);
    expect(a.game().merge.paid).toEqual({ pending: [], ledger: [], n: 0 });
    expect(h.sheets).toEqual([]);
    h.unreachable = false;
    // The save cannot be written: no sheet, and the store says nothing (the screen does).
    h.failWrites = true;
    expect(await a.actions.buyPack(HANDFUL)).toEqual({ outcome: 'unsaved', gave: null, refusal: null, txId: null });
    expect(h.sheets).toEqual([]);
    expect(a.game().merge.paid.pending).toEqual([]);
    expect(a.notices()).toEqual(['Store not reachable']);
    h.failWrites = false;
    // The failed writes were recorded by the store, and nothing else was.
    expect(new Set(h.recorded)).toEqual(new Set(['save']));
    h.recorded = [];
    // The store has not loaded the product: the quote is withdrawn.
    h.purchase = sheet.unavailable;
    expect(await a.actions.buyPack(HANDFUL)).toEqual({ outcome: 'failed', gave: null, refusal: null, txId: null });
    expect(a.game().merge.paid.pending).toEqual([]);
    expect(a.notices()).toEqual(['Store not reachable', 'Not available right now']);
    // The store refuses the purchase: nothing stands (the quote is kept silent, as after a cancel).
    h.purchase = sheet.declines;
    expect(await a.actions.buyPack(HANDFUL)).toEqual({ outcome: 'failed', gave: null, refusal: null, txId: null });
    expect(a.notices()).toEqual(['Store not reachable', 'Not available right now', 'Purchase did not go through']);
    expect(a.view(HANDFUL)).toMatchObject({ standing: 0, waiting: false, lapsed: false, refusal: null });
    expect(a.game().gems).toBe(gems);
    expect(a.ledger()).toEqual([]);
    expect(h.logged.filter(([name]) => name !== 'first_open_game')).toEqual([]);
  });

  it('a purchase service that fails outright (a bug) never rejects the action: the quote stays, the next Buy is sold, and the transaction is given when it arrives', async () => {
    const a = await start();
    const gems = a.game().gems;
    h.purchase = () => Promise.reject(new Error('the sheet broke'));
    expect(await a.actions.buyPack(HANDFUL)).toEqual({ outcome: 'unconfirmed', gave: null, refusal: null, txId: null });
    expect(h.recorded).toEqual(['merge.buyQuoted']);
    h.recorded = [];
    expect(a.view(HANDFUL)).toMatchObject({ standing: 1, waiting: false, lapsed: false, refusal: null });
    // Nothing is stuck behind it: another Buy runs.
    h.purchase = sheet.pays('tx-bowl');
    expect((await a.actions.buyPack(BOWL)).outcome).toBe('granted');
    arrives('tx-after-all', HANDFUL);
    expect(a.game().gems).toBe(gems + 260 + 80);
    expect(a.receipts().map((r) => r.txId)).toEqual(['tx-after-all']);
  });

  it('two purchases of one pack, both finished after their sheets were left, the newer one delivered first: both are given', async () => {
    const a = await start();
    const gems = a.game().gems;
    // The sheet is left and the purchase finished in the phone's settings, twice, three hours apart: the store has charged both.
    h.purchase = sheet.leaves;
    expect((await a.actions.buyPack(HANDFUL)).outcome).toBe('cancelled');
    const first = tx('tx-first', HANDFUL);
    vi.setSystemTime(T0 + 3 * HOUR);
    expect((await a.actions.buyPack(HANDFUL)).outcome).toBe('cancelled');
    const second = tx('tx-second', HANDFUL);
    expect(a.game().merge.paid.pending.map((q) => [q.id, q.askedMs - T0])).toEqual([['q1', 0], ['q2', 3 * HOUR]]);
    // The store lists the newer one first. It uses up the newer quote (the newest that can take it); the older quote is
    // still there for the older purchase, whose date is three hours before the newer quote was asked.
    h.txs.push(second);
    deliver();
    expect(a.game().gems).toBe(gems + 80);
    h.txs.push(first);
    deliver();
    expect(a.game().gems).toBe(gems + 160);
    expect(a.ledger()).toEqual(['tx-second', 'tx-first']);
    expect(a.game().merge.paid.ledger.map((e) => [e.txId, e.quote])).toEqual([['tx-second', 'q2'], ['tx-first', 'q1']]);
    expect(a.game().merge.paid.pending).toEqual([]);
  });

  it('an id the quote knew is never granted to it', async () => {
    const a = await start();
    const gems = a.game().gems;
    // The account bought this pack a minute ago on another phone: the store lists it when Buy is pressed.
    h.txs = [tx('tx-theirs', HANDFUL, T0 - 60_000)];
    // The sheet says paid, and the listing that comes back shows no new id yet.
    h.purchase = async () => ({ ok: true, txId: 'tx-theirs', purchasedMs: T0, listed: [...h.txs], requestMs: T0 });
    expect(await a.actions.buyPack(HANDFUL)).toEqual({ outcome: 'unconfirmed', gave: null, refusal: null, txId: null });
    expect(a.game().gems).toBe(gems);
    expect(a.game().merge.paid.pending.map((q) => q.known)).toEqual([['tx-theirs']]);
    deliver();
    expect(a.game().gems).toBe(gems);
    // Its own transaction is listed at last: that one, and only that one.
    arrives('tx-mine', HANDFUL);
    deliver();
    expect(a.game().gems).toBe(gems + 80);
    expect(a.ledger()).toEqual(['tx-mine']);
  });

  it('another save\'s transaction (no quote) is not granted, by the listener, at a start, or to a later Buy', async () => {
    h.txs = [tx('tx-other-save', HANDFUL, T0 - 60_000)];
    const a = await start();
    const gems = a.game().gems;
    deliver();
    expect(a.game().gems).toBe(gems);
    expect(a.game().merge.paid).toEqual({ pending: [], ledger: [], n: 0 });
    expect(h.played).toEqual([]);
    // A Buy on this save is its own purchase: the listed one is known to its quote.
    h.purchase = sheet.pays('tx-this-save');
    expect((await a.actions.buyPack(HANDFUL)).gave).toEqual({ ...NOTHING, stones: 80 });
    deliver();
    expect(a.game().gems).toBe(gems + 80);
    expect(a.ledger()).toEqual(['tx-this-save']);
    const b = await start();
    expect(b.game().gems).toBe(gems + 80);
  });

  it('after a reinstall: history that arrives after Buy is kept out by its date; Restore gives no consumable and still restores what lasts for good; the interrupted purchase is given when it is delivered', async () => {
    // The account bought a Handful and the awnings two days ago. The game was deleted and installed again:
    // a new save, and the store's first answers do not show the history yet.
    const a = await start();
    const gems = a.game().gems;
    const saved = await killAtSheet(() => a.actions.buyPack(HANDFUL));
    expect(saved.merge.paid.pending.map((q) => [q.id, q.state, q.known])).toEqual([['q1', 'open', []]]);
    const b = await start();
    // No sheet can be up at a start: the quote the kill left is a sheet that was left. It is kept, old and silent, every
    // other field as it was saved, and nothing stands for it (no line says an earlier purchase has no answer yet).
    expect(b.game().merge.paid.pending).toEqual([{ ...saved.merge.paid.pending[0], state: 'old', told: true }]);
    expect(b.view(HANDFUL)).toEqual({ standing: 0, waiting: false, lapsed: false, refusal: null });
    // Restore: the store names every product of the account's history, and its listener reports that history.
    h.restoreIds = [HANDFUL, AWNINGS];
    expect(await b.useGame.getState().restorePurchases()).toBe(1);
    h.txs = [tx('tx-two-days-ago', HANDFUL, T0 - 48 * HOUR), tx('tx-awnings', AWNINGS, T0 - 48 * HOUR)];
    deliver();
    expect(b.game().entitlements.products).toEqual([AWNINGS]);
    // The old pack is not this quote's: the store dates it before the quote was asked.
    expect(b.game().gems).toBe(gems);
    expect(b.ledger()).toEqual([]);
    expect(b.game().merge.paid.pending.map((q) => [q.id, q.state, q.wait, q.told])).toEqual([['q1', 'old', null, true]]);
    // The purchase the kill interrupted, once the store delivers it, is this quote's: given, and told by its receipt.
    arrives('tx-interrupted', HANDFUL);
    expect(b.game().gems).toBe(gems + 80);
    expect(b.ledger()).toEqual(['tx-interrupted']);
    expect(b.game().merge.paid.pending).toEqual([]);
    expect(b.receipts()).toMatchObject([{ txId: 'tx-interrupted', product: HANDFUL, kind: 'pack', ...NOTHING, stones: 80 }]);
    // A second Restore finds nothing more.
    expect(await b.useGame.getState().restorePurchases()).toBe(0);
    expect(b.game().gems).toBe(gems + 80);
  });

  it('Restore on a new phone answers how many purchases came back, also when the store reports them to its listener before restore() answers', async () => {
    const a = await start(); // a new install: nothing on disk, the store lists nothing yet
    expect(a.game().entitlements.products).toEqual([]);
    const gems = a.game().gems;
    // The account owns the awnings and the late hours and once bought a Handful. The store caches the restored
    // account, which notifies its listener (the game applies what it reports), and only then answers the call.
    h.txs = [tx('t-awnings', AWNINGS, T0 - 100 * HOUR), tx('t-late-hours', LATE_HOURS, T0 - 90 * HOUR), tx('t-handful', HANDFUL, T0 - 80 * HOUR)];
    h.restoreIds = [AWNINGS, LATE_HOURS, HANDFUL];
    h.restoring = () => deliver();
    expect(await a.useGame.getState().restorePurchases(), 'the number the screens say').toBe(2);
    expect([...a.game().entitlements.products].sort()).toEqual([AWNINGS, LATE_HOURS].sort());
    expect([a.game().gems, a.ledger(), a.receipts()], 'no consumable, no receipt').toEqual([gems, [], []]);
    // Pressed again: everything was owned when it was pressed.
    expect(await a.useGame.getState().restorePurchases()).toBe(0);
    // One of the two already on this phone: the other is the one that came back.
    h.storage.clear();
    h.restoring = null;
    h.restoreIds = [];
    h.txs = [];
    const b = await start();
    h.restoreIds = [AWNINGS];
    expect(await b.useGame.getState().restorePurchases()).toBe(1);
    h.txs = [tx('t-awnings', AWNINGS, T0 - 100 * HOUR), tx('t-late-hours', LATE_HOURS, T0 - 90 * HOUR)];
    h.restoreIds = [AWNINGS, LATE_HOURS];
    h.restoring = () => deliver();
    expect(await b.useGame.getState().restorePurchases(), 'the awnings were here already').toBe(1);
    expect([...b.game().entitlements.products].sort()).toEqual([AWNINGS, LATE_HOURS].sort());
  });

  it.each([
    [20, 80],
    [60, 80],
    [61, 0],
  ])('after a reinstall, the hour of the date rule (amendment 2): a pack bought %i minutes before the new install pressed Buy adds %i when the account\'s history arrives', async (minutes, given) => {
    // The first install buys a Handful: the store dates it now.
    const first = await start();
    h.purchase = sheet.pays('tx-old');
    expect((await first.actions.buyPack(HANDFUL)).outcome).toBe('granted');
    const old = h.txs[0];
    expect(old).toEqual({ productId: HANDFUL, txId: 'tx-old', purchasedMs: T0 });
    // `minutes` later the game is deleted and installed again: no save, and the store lists nothing for the new install yet.
    const again = T0 + minutes * 60_000;
    vi.setSystemTime(again);
    h.storage.clear();
    h.txs = [];
    const b = await start();
    const gems = b.game().gems;
    // Buy is pressed and the app is killed at the store's sheet: nothing is paid.
    const saved = await killAtSheet(() => b.actions.buyPack(HANDFUL));
    expect(saved.merge.paid.pending.map((q) => [q.id, q.state, q.known, q.askedMs])).toEqual([['q1', 'open', [], again]]);
    const c = await start();
    expect([c.game().gems, c.ledger(), c.receipts()]).toEqual([gems, [], []]);
    h.played = [];
    // Restore: the account's history arrives (the store reports it to its listener), the old pack among it. Restore itself gives no consumable.
    h.txs = [old];
    h.restoreIds = [HANDFUL];
    h.restoring = () => deliver();
    expect(await c.useGame.getState().restorePurchases()).toBe(0);
    expect(c.game().gems - gems).toBe(given);
    if (given > 0) {
      // Bought within the hour before the quote was asked: the left quote takes it. Given once, as a later arrival, told by its receipt.
      expect(c.ledger()).toEqual(['tx-old']);
      expect(c.game().merge.paid.pending).toEqual([]);
      expect(c.game().merge.paid.ledger[0]).toMatchObject({ txId: 'tx-old', quote: 'q1', seen: false, late: true, purchasedMs: T0 });
      expect(c.receipts()).toMatchObject([{ txId: 'tx-old', product: HANDFUL, kind: 'pack', ...NOTHING, stones: 80 }]);
      expect(h.played).toEqual(['purchase_success']);
      // Reported again, restored again, listed at the next start: nothing more, and the receipt is still to be shown.
      deliver();
      expect(await c.useGame.getState().restorePurchases()).toBe(0);
      await flush();
      const d = await start();
      deliver();
      expect([d.game().gems - gems, d.ledger()]).toEqual([80, ['tx-old']]);
      expect(d.receipts()).toMatchObject([{ txId: 'tx-old', stones: 80 }]);
      // A Buy now is a new purchase of its own: the old one is known to its quote.
      h.purchase = sheet.pays('tx-new');
      expect(await d.actions.buyPack(HANDFUL)).toEqual({ outcome: 'granted', gave: { ...NOTHING, stones: 80 }, refusal: null, txId: 'tx-new' });
      expect([d.game().gems - gems, d.ledger()]).toEqual([160, ['tx-old', 'tx-new']]);
    } else {
      // Bought more than an hour before the quote was asked: not this quote's. Nothing is given; the quote stays, old and silent.
      expect(c.ledger()).toEqual([]);
      expect(c.game().merge.paid.pending.map((q) => [q.id, q.state, q.wait, q.told])).toEqual([['q1', 'old', null, true]]);
      expect(c.receipts()).toEqual([]);
      expect(h.played).toEqual([]);
      const d = await start();
      deliver();
      expect([d.game().gems - gems, d.ledger(), d.receipts()]).toEqual([0, [], []]);
      // The purchase the kill interrupted, should the store deliver one after all, is still this quote's.
      arrives('tx-interrupted', HANDFUL);
      expect([d.game().gems - gems, d.ledger()]).toEqual([80, ['tx-interrupted']]);
    }
  });

  it('the app closed at the sheet with nothing paid: the next start reads the quote as a sheet that was left; nothing stands or shows for it, three such sheets refuse no Buy, and a purchase finished after all is still given', async () => {
    let a = await start();
    const gems = a.game().gems;
    for (let n = 1; n <= 3; n++) {
      // The sheet is up, the purchase stands (the app runs) ...
      const saved = await killAtSheet(() => a.actions.buyPack(HANDFUL));
      expect(saved.merge.paid.pending.at(-1)).toMatchObject({ id: `q${n}`, product: HANDFUL, state: 'open', wait: null, told: false });
      expect(a.view(HANDFUL), `sheet ${n} is up`).toMatchObject({ standing: 1, waiting: false, lapsed: false, refusal: null });
      // ... and the app is closed at it. An hour later it is started again.
      vi.setSystemTime(T0 + n * HOUR);
      a = await start();
      // No purchase stands: the button sells, with no line under it; nothing arrived and nothing is said.
      expect(a.view(HANDFUL), `after sheet ${n}`).toEqual({ standing: 0, waiting: false, lapsed: false, refusal: null });
      expect(a.game().merge.paid.pending.map((q) => [q.id, q.state, q.wait, q.told]), `after sheet ${n}`).toEqual(Array.from({ length: n }, (_, i) => [`q${i + 1}`, 'old', null, true]));
      expect(a.receipts()).toEqual([]);
      expect(a.notices()).toEqual([]);
      expect(a.game().gems).toBe(gems);
    }
    expect(h.sheets).toEqual([HANDFUL, HANDFUL, HANDFUL]);
    // The fourth Buy is sold like the first.
    h.purchase = sheet.pays('tx-4');
    h.logged = [];
    expect(await a.actions.buyPack(HANDFUL)).toEqual({ outcome: 'granted', gave: { ...NOTHING, stones: 80 }, refusal: null, txId: 'tx-4' });
    expect(h.logged.filter(([name]) => name === 'paid_refused')).toEqual([]);
    expect(a.game().merge.paid.ledger.map((e) => [e.txId, e.quote, e.seen])).toEqual([['tx-4', 'q4', true]]);
    // The purchase of the second sheet was finished in the phone's settings after all: it is given, and a receipt tells it.
    arrives('tx-2', HANDFUL, T0 + HOUR + 60_000);
    expect(a.game().gems).toBe(gems + 160);
    expect(a.ledger()).toEqual(['tx-4', 'tx-2']);
    expect(a.receipts()).toMatchObject([{ txId: 'tx-2', product: HANDFUL, kind: 'pack', ...NOTHING, stones: 80 }]);
    // Once, whoever lists it again.
    deliver();
    await flush();
    const b = await start();
    expect(b.game().gems).toBe(gems + 160);
    expect(b.ledger()).toEqual(['tx-4', 'tx-2']);
    expect(b.view(HANDFUL)).toEqual({ standing: 0, waiting: false, lapsed: false, refusal: null });
  });

  it('a fourth sheet that was left: the three newest quotes are kept (the oldest goes), and the purchases of those three are still given', async () => {
    let a = await start();
    const gems = a.game().gems;
    for (let n = 1; n <= 4; n++) {
      await killAtSheet(() => a.actions.buyPack(BOWL));
      vi.setSystemTime(T0 + n * HOUR);
      a = await start();
    }
    expect(a.game().merge.paid.pending.map((q) => [q.id, q.state, q.wait, q.told, q.askedMs - T0])).toEqual([
      ['q2', 'old', null, true, HOUR],
      ['q3', 'old', null, true, 2 * HOUR],
      ['q4', 'old', null, true, 3 * HOUR],
    ]);
    expect(a.game().merge.paid.n).toBe(4);
    expect(a.view(BOWL)).toEqual({ standing: 0, waiting: false, lapsed: false, refusal: null });
    // The store delivers the purchases of the last three sheets, the newest first.
    for (const n of [4, 3, 2]) arrives(`tx-${n}`, BOWL, T0 + (n - 1) * HOUR + 60_000);
    expect(a.game().gems).toBe(gems + 3 * 260);
    expect(a.ledger()).toEqual(['tx-4', 'tx-3', 'tx-2']);
    expect(a.game().merge.paid.pending).toEqual([]);
    expect(a.receipts().map((r) => r.txId)).toEqual(['tx-4', 'tx-3', 'tx-2']);
  });
});

describe('a Buy the rules refuse reads no listing and shows no sheet (1.5)', () => {
  it('while a purchase of the pack waits, and while three stand: the reason is answered at once and logged; another pack is not held up', async () => {
    const a = await start();
    h.purchase = sheet.waits;
    expect((await a.actions.buyPack(HANDFUL)).outcome).toBe('pending');
    const asked = { listings: h.listings, sheets: h.sheets.length };
    h.played = [];
    h.logged = [];
    expect(await a.actions.buyPack(HANDFUL)).toEqual({ outcome: 'refused', gave: null, refusal: 'waiting', txId: null });
    expect({ listings: h.listings, sheets: h.sheets.length }).toEqual(asked);
    expect(h.played).toEqual(['ui_denied']);
    expect(h.logged).toEqual([['paid_refused', { product: HANDFUL, reason: 'waiting' }]]);
    // Another product is its own matter.
    h.purchase = sheet.pays('tx-bowl');
    expect((await a.actions.buyPack(BOWL)).outcome).toBe('granted');
    // After a day the button works again ("Buying again is a second purchase"); three may stand, not four.
    h.purchase = sheet.waits;
    vi.setSystemTime(T0 + 25 * HOUR);
    expect((await a.actions.buyPack(HANDFUL)).outcome).toBe('pending');
    vi.setSystemTime(T0 + 50 * HOUR);
    expect((await a.actions.buyPack(HANDFUL)).outcome).toBe('pending');
    expect(a.view(HANDFUL).standing).toBe(3);
    vi.setSystemTime(T0 + 75 * HOUR - 60_000);
    const then = { listings: h.listings, sheets: h.sheets.length };
    h.logged = [];
    expect(await a.actions.buyPack(HANDFUL)).toEqual({ outcome: 'refused', gave: null, refusal: 'threeStand', txId: null });
    expect({ listings: h.listings, sheets: h.sheets.length }).toEqual(then);
    expect(h.logged).toEqual([['paid_refused', { product: HANDFUL, reason: 'threeStand' }]]);
  });

  it('three purchases that wait do not block the pack while the app stays alive: back after an hour away (a new session) the store is asked once, the oldest is 72 store hours old and the fourth Buy is quoted', async () => {
    const a = await start();
    const away = async (from: number, ms: number) => {
      vi.setSystemTime(from);
      await a.useGame.getState().pause();
      vi.setSystemTime(from + ms);
      a.useGame.getState().resume();
      await flush();
    };
    h.purchase = sheet.waits;
    for (const at of [T0, T0 + 25 * HOUR, T0 + 49 * HOUR]) {
      vi.setSystemTime(at);
      expect((await a.actions.buyPack(HANDFUL)).outcome).toBe('pending');
    }
    expect(a.view(HANDFUL)).toMatchObject({ standing: 3, lapsed: false });
    const sessions = a.game().stats.sessions;
    // 73 hours after the first Buy, the game never closed. A short trip out of the app (a video, the app
    // switcher) is no new session: the store is not asked, and the Buy the rules refuse asks nothing either.
    let asked = h.listings;
    await away(T0 + 73 * HOUR, 2 * 60_000);
    expect([a.game().stats.sessions, h.listings], 'two minutes away').toEqual([sessions, asked]);
    expect(await a.actions.buyPack(HANDFUL)).toEqual({ outcome: 'refused', gave: null, refusal: 'threeStand', txId: null });
    expect(h.listings).toBe(asked);
    // An hour away is a new session: the store's listing is read once, as the start reads it, and the
    // first quote, 72 store hours old by it, no longer stands (it keeps its line and still takes its purchase).
    await away(T0 + 73 * HOUR + 5 * 60_000, HOUR);
    expect([a.game().stats.sessions, h.listings], 'an hour away').toEqual([sessions + 1, asked + 1]);
    expect(a.game().merge.paid.pending.map((q) => [q.id, q.state])).toEqual([['q1', 'old'], ['q2', 'waiting'], ['q3', 'waiting']]);
    expect(a.view(HANDFUL)).toMatchObject({ standing: 2, lapsed: true, refusal: null });
    expect(onDisk().merge.paid.pending.map((q) => q.state), 'saved').toEqual(['old', 'waiting', 'waiting']);
    asked = h.listings;
    expect((await a.actions.buyPack(HANDFUL)).outcome, 'the fourth Buy is quoted').toBe('pending');
    expect(a.game().merge.paid.pending.map((q) => [q.id, q.state])).toEqual([['q1', 'old'], ['q2', 'waiting'], ['q3', 'waiting'], ['q4', 'waiting']]);
    expect(h.sheets).toHaveLength(4);
    // Back again within the session: nothing is asked. And the first purchase, approved after all, is still given.
    asked = h.listings;
    await away(T0 + 75 * HOUR, 10 * 60_000);
    expect(h.listings).toBe(asked);
    const gems = a.game().gems;
    arrives('tx-first', HANDFUL, T0 + 60_000);
    expect(a.game().gems).toBe(gems + 80);
  });

  it('what a pack\'s button does not sell: a product kept for good, the Moon Pack\'s id, an id the game does not list', async () => {
    const a = await start();
    const before = a.game();
    for (const id of [AWNINGS, MOON_PACK, MOON_CARD, 'night_stones_9999', '']) {
      h.played = [];
      expect(await a.actions.buyPack(id), id).toEqual({ outcome: 'refused', gave: null, refusal: 'notOnSale', txId: null });
      expect(h.played, id).toEqual(['ui_denied']);
    }
    expect(h.sheets).toEqual([]);
    expect(a.game()).toBe(before);
    expect(h.logged.filter(([name]) => name === 'paid_refused').map(([, p]) => p.product)).toEqual([AWNINGS, MOON_PACK, MOON_CARD, 'night_stones_9999', '']);
  });

  it('one Buy at a time: while a sheet is up another Buy is refused with no reason and no second sheet', async () => {
    const a = await start();
    const gems = a.game().gems;
    const { up, answer } = heldSheet();
    const first = a.actions.buyPack(HANDFUL);
    await up;
    expect(h.sheets).toEqual([HANDFUL]);
    const listings = h.listings;
    h.played = [];
    expect(await a.actions.buyPack(BOWL)).toEqual({ outcome: 'refused', gave: null, refusal: null, txId: null });
    expect(await a.actions.buyPack(HANDFUL)).toEqual({ outcome: 'refused', gave: null, refusal: null, txId: null });
    expect(h.sheets).toEqual([HANDFUL]);
    expect(h.listings).toBe(listings);
    expect(h.played).toEqual(['ui_denied', 'ui_denied']);
    expect(h.logged.filter(([name]) => name === 'paid_refused')).toEqual([]);
    h.txs.push(tx('tx-1', HANDFUL));
    answer({ ok: true, txId: 'tx-1', purchasedMs: T0, listed: [...h.txs], requestMs: T0 });
    expect(await first).toEqual({ outcome: 'granted', gave: { ...NOTHING, stones: 80 }, refusal: null, txId: 'tx-1' });
    // The sheet has answered: the next Buy is sold.
    h.purchase = sheet.pays('tx-2');
    expect((await a.actions.buyPack(BOWL)).outcome).toBe('granted');
    expect(a.game().gems).toBe(gems + 80 + 260);
  });
});

describe('the simulated store of the preview (not live, no listing)', () => {
  it('a pack is granted at once with a made-up id, and twice in a row with two', async () => {
    h.live = false;
    h.unreachable = true;
    const a = await start();
    const gems = a.game().gems;
    let n = 0;
    h.purchase = async (id) => {
      const purchasedMs = Date.now();
      const txId = `sim:${id}:${purchasedMs}:${++n}`;
      return { ok: true, txId, purchasedMs, listed: [{ productId: id, txId, purchasedMs }], requestMs: purchasedMs };
    };
    expect((await a.actions.buyPack(HANDFUL)).gave).toEqual({ ...NOTHING, stones: 80 });
    expect((await a.actions.buyPack(HANDFUL)).gave).toEqual({ ...NOTHING, stones: 80 });
    expect(a.game().gems).toBe(gems + 160);
    expect(a.ledger()).toEqual([`sim:${HANDFUL}:${T0}:1`, `sim:${HANDFUL}:${T0}:2`]);
    expect(a.notices()).toEqual([]);
  });
});

describe('the Moon Pack (section 4)', () => {
  it('bought at the figure its button shows: it gives everything it holds, and the next one starts at 0', async () => {
    const a = await start();
    a.play({ moonPack: { stones: 412, bought: 0 } });
    const gems = a.game().gems;
    expect(a.moonPackView()).toMatchObject({ started: true, stones: 412, forSale: true, first: true });
    h.purchase = sheet.pays('tx-moon-pack');
    expect(await a.actions.buyMoonPack()).toEqual({ outcome: 'granted', gave: { ...NOTHING, stones: 412 }, refusal: null, txId: 'tx-moon-pack' });
    expect(h.sheets).toEqual([MOON_PACK]);
    expect(a.game().gems).toBe(gems + 412);
    expect(a.game().merge.moonPack).toEqual({ stones: 0, bought: 1 });
    expect(a.moonPackView()).toMatchObject({ started: true, stones: 0, forSale: false, first: false, toMin: 300 });
    // In the purse and its ledger only now, under 'moonPack'.
    expect(a.stones().moonPack).toBe(412);
    expect(a.game().merge.paid.ledger.map((e) => [e.txId, e.what, e.seen])).toEqual([['tx-moon-pack', { kind: 'moonPack', shown: 412 }, true]]);
    expect(h.logged.filter(([name]) => name === 'stones_earn')).toEqual([['stones_earn', { from: 'moonPack', stones: 412 }]]);
    // A grant has no events: nothing flies by itself, the screen animates from the action's `gave`.
    expect(a.events).toEqual([]);
    await flush();
    expect(onDisk().merge.moonPack).toEqual({ stones: 0, bought: 1 });
    expect(onDisk().gems).toBe(gems + 412);
    // The next one is not for sale until play has filled it again.
    h.played = [];
    expect(await a.actions.buyMoonPack()).toEqual({ outcome: 'refused', gave: null, refusal: 'moonPackBelowMin', txId: null });
    expect(h.sheets).toEqual([MOON_PACK]);
  });

  it('refused while it has not started and while it holds less than its minimum: no listing is read and no sheet is shown', async () => {
    const a = await start();
    const asked = h.listings;
    // A new game: the first 30 filled tickets come first.
    expect(a.moonPackView()).toMatchObject({ started: false, stones: 200, forSale: false });
    expect(await a.actions.buyMoonPack()).toEqual({ outcome: 'refused', gave: null, refusal: 'moonPackBelowMin', txId: null });
    // Started, and 1 short of 300.
    a.play({ feats: { ...a.game().merge.feats, tickets: 130 }, moonPack: { stones: 299, bought: 0 } });
    expect(a.moonPackView()).toMatchObject({ started: true, forSale: false, toMin: 1 });
    expect(await a.actions.buyMoonPack()).toEqual({ outcome: 'refused', gave: null, refusal: 'moonPackBelowMin', txId: null });
    expect(h.listings).toBe(asked);
    expect(h.sheets).toEqual([]);
    expect(h.played).toEqual(['ui_denied', 'ui_denied']);
    expect(h.logged.filter(([name]) => name === 'paid_refused')).toEqual(Array(2).fill(['paid_refused', { product: MOON_PACK, reason: 'moonPackBelowMin' }]));
    // At 300 it is for sale.
    a.play({ moonPack: { stones: 300, bought: 0 } });
    h.purchase = sheet.pays('tx-300');
    expect((await a.actions.buyMoonPack()).gave).toEqual({ ...NOTHING, stones: 300 });
  });

  it('it gives never less than its button showed when an older arrival emptied it first', async () => {
    const a = await start();
    a.play({ moonPack: { stones: 412, bought: 0 } });
    const gems = a.game().gems;
    h.purchase = sheet.waits;
    expect((await a.actions.buyMoonPack()).outcome).toBe('pending');
    // A day later play has filled it to 500 and it is bought again: a second purchase, shown 500.
    vi.setSystemTime(T0 + 25 * HOUR);
    a.play({ moonPack: { stones: 500, bought: 0 } });
    expect(a.view(MOON_PACK)).toMatchObject({ standing: 1, waiting: false, lapsed: false, refusal: null });
    expect((await a.actions.buyMoonPack()).outcome).toBe('pending');
    expect(a.game().merge.paid.pending.map((q) => q.what)).toEqual([{ kind: 'moonPack', shown: 412 }, { kind: 'moonPack', shown: 500 }]);
    // The first is approved, and the store dates it at its request, a day before the second was asked: it is the first
    // request's. It takes everything the pack holds at that moment, more than its button showed.
    arrives('tx-first', MOON_PACK, T0 + 60_000);
    expect(a.game().gems).toBe(gems + 500);
    expect(a.game().merge.moonPack).toEqual({ stones: 0, bought: 1 });
    expect(a.game().merge.paid.pending.map((q) => [q.id, q.what])).toEqual([['q2', { kind: 'moonPack', shown: 500 }]]);
    // The second is approved with the pack empty: its buyer still receives the 500 that button showed.
    arrives('tx-second', MOON_PACK);
    expect(a.game().gems).toBe(gems + 1000);
    expect(a.game().merge.moonPack).toEqual({ stones: 0, bought: 2 });
    expect(a.stones().moonPack).toBe(1000);
    expect(a.receipts().map((r) => [r.txId, r.kind, r.stones])).toEqual([['tx-first', 'moonPack', 500], ['tx-second', 'moonPack', 500]]);
    expect(a.actions.markPaidSeen('tx-first')).toBe(true);
    expect(h.logged.filter(([name]) => name === 'stones_earn')).toEqual([['stones_earn', { from: 'moonPack', stones: 500, late: true }]]);
  });

  it('two approvals the store\'s dates do not tell apart bring the sum of the two buttons: the first uses up the newest request, the second is given the figure that is left', async () => {
    const a = await start();
    a.play({ moonPack: { stones: 412, bought: 0 } });
    const gems = a.game().gems;
    h.purchase = sheet.waits;
    expect((await a.actions.buyMoonPack()).outcome).toBe('pending');
    vi.setSystemTime(T0 + 25 * HOUR);
    a.play({ moonPack: { stones: 500, bought: 0 } });
    expect((await a.actions.buyMoonPack()).outcome).toBe('pending');
    // Both approvals are dated at the approval, after both requests: each fits either. The first takes everything the
    // pack holds, 500, and uses up the request made at 500.
    arrives('tx-first', MOON_PACK);
    expect(a.game().gems).toBe(gems + 500);
    expect(a.game().merge.paid.pending.map((q) => [q.id, q.what])).toEqual([['q1', { kind: 'moonPack', shown: 412 }]]);
    // The second, with the pack empty, is given what the request that is left froze: 412 + 500 were shown, 912 are given.
    arrives('tx-second', MOON_PACK);
    expect(a.game().gems).toBe(gems + 912);
    expect(a.game().merge.moonPack).toEqual({ stones: 0, bought: 2 });
    expect(a.stones().moonPack).toBe(912);
    expect(a.receipts().map((r) => [r.txId, r.kind, r.stones])).toEqual([['tx-first', 'moonPack', 500], ['tx-second', 'moonPack', 412]]);
    expect(a.game().merge.paid.ledger.map((e) => [e.txId, e.quote])).toEqual([['tx-first', 'q2'], ['tx-second', 'q1']]);
    expect(a.game().merge.paid.pending).toEqual([]);
  });

  it('a Buy at 300 that failed and was never charged, a Buy at 600 that waits and is approved later, a Buy at 600 paid at once in between: the approved one is given the 600 its button showed', async () => {
    const a = await start();
    a.play({ feats: { ...a.game().merge.feats, tickets: 200 }, moonPack: { stones: 300, bought: 0 } });
    const gems = a.game().gems;
    h.purchase = sheet.errs; // a network error at the sheet; nothing was charged
    expect((await a.actions.buyMoonPack()).outcome).toBe('unconfirmed');
    vi.setSystemTime(T0 + 25 * HOUR);
    a.play({ moonPack: { stones: 600, bought: 0 } });
    h.purchase = sheet.waits; // waits for an approval; it will be paid
    expect((await a.actions.buyMoonPack()).outcome).toBe('pending');
    vi.setSystemTime(T0 + 50 * HOUR);
    h.purchase = sheet.pays('tx-3');
    expect((await a.actions.buyMoonPack()).gave).toEqual({ ...NOTHING, stones: 600 });
    arrives('tx-2', MOON_PACK); // the approval of the second Buy, whose button showed 600
    expect(a.receipts().map((r) => [r.txId, r.stones])).toEqual([['tx-2', 600]]);
    expect(a.game().gems).toBe(gems + 1200);
    // The request that was never charged is what is left, with its own figure.
    expect(a.game().merge.paid.pending.map((q) => [q.id, q.state, q.what])).toEqual([['q1', 'waiting', { kind: 'moonPack', shown: 300 }]]);
  });

  it('approvals only: two requests never approved (300, 350) and two approved (600, 600): the two approved purchases bring 1,200', async () => {
    const a = await start();
    a.play({ feats: { ...a.game().merge.feats, tickets: 200 }, moonPack: { stones: 300, bought: 0 } });
    const gems = a.game().gems;
    h.purchase = sheet.waits;
    expect((await a.actions.buyMoonPack()).outcome).toBe('pending'); // q1 at 300: never approved
    vi.setSystemTime(T0 + 25 * HOUR);
    a.play({ moonPack: { stones: 350, bought: 0 } });
    expect((await a.actions.buyMoonPack()).outcome).toBe('pending'); // q2 at 350: never approved
    vi.setSystemTime(T0 + 50 * HOUR);
    a.play({ moonPack: { stones: 600, bought: 0 } });
    expect((await a.actions.buyMoonPack()).outcome).toBe('pending'); // q3 at 600: approved below
    vi.setSystemTime(T0 + 80 * HOUR);
    await a.useGame.getState().save();
    const b = await start(); // the app is opened again four days after the first request: that quote is 72 store hours old
    h.purchase = sheet.waits;
    expect((await b.actions.buyMoonPack()).outcome).toBe('pending'); // q4 at 600: approved below
    expect(b.game().merge.paid.pending.map((q) => [q.id, q.state, q.what.kind === 'moonPack' && q.what.shown])).toEqual([['q1', 'old', 300], ['q2', 'waiting', 350], ['q3', 'waiting', 600], ['q4', 'waiting', 600]]);
    arrives('tx-3', MOON_PACK);
    arrives('tx-4', MOON_PACK);
    expect(b.game().gems - gems).toBe(1200);
    expect(b.receipts().map((r) => [r.txId, r.stones])).toEqual([['tx-3', 600], ['tx-4', 600]]);
    expect(b.game().merge.paid.pending.map((q) => [q.id, q.what.kind === 'moonPack' && q.what.shown])).toEqual([['q1', 300], ['q2', 350]]);
  });

  it('the action answers with ITS OWN purchase when a held arrival of the same product is granted right after it', async () => {
    const a = await start();
    a.play({ moonPack: { stones: 412, bought: 0 } });
    const gems = a.game().gems;
    h.purchase = sheet.waits;
    expect((await a.actions.buyMoonPack()).outcome).toBe('pending');
    vi.setSystemTime(T0 + 25 * HOUR);
    a.play({ moonPack: { stones: 500, bought: 0 } });
    h.logged = [];
    // The second Buy is paid at once, and the listing that comes back with it also shows the first purchase,
    // approved meanwhile: the store holds that one until the sheet has answered, then hands it over.
    h.purchase = async (id) => {
      h.txs.push(tx('tx-first', id, T0 + 24 * HOUR));
      return sheet.pays('tx-second')(id);
    };
    expect(await a.actions.buyMoonPack()).toEqual({ outcome: 'granted', gave: { ...NOTHING, stones: 500 }, refusal: null, txId: 'tx-second' });
    // The ledger's end is the OTHER purchase (the first Buy's, which found the pack empty and gave what its button showed).
    expect(a.game().merge.paid.ledger.map((e) => [e.txId, e.quote, e.gave.stones, e.seen])).toEqual([
      ['tx-second', 'q2', 500, true],
      ['tx-first', 'q1', 412, false],
    ]);
    expect(a.game().gems).toBe(gems + 912);
    expect(a.game().merge.moonPack).toEqual({ stones: 0, bought: 2 });
    // The Buy logged its own purchase; the other one is told by its receipt and logged there.
    expect(h.logged).toEqual([['stones_earn', { from: 'moonPack', stones: 500 }]]);
    expect(a.receipts().map((r) => [r.txId, r.stones])).toEqual([['tx-first', 412]]);
    await flush();
    expect(onDisk().merge.paid.ledger.map((e) => e.txId)).toEqual(['tx-second', 'tx-first']);
  });

  it('a Buy the rules allowed and the quote then refuses (the store\'s list brought an earlier purchase that took everything): refused with the reason, no sheet', async () => {
    const a = await start();
    a.play({ moonPack: { stones: 412, bought: 0 } });
    const gems = a.game().gems;
    h.purchase = sheet.waits;
    expect((await a.actions.buyMoonPack()).outcome).toBe('pending');
    vi.setSystemTime(T0 + 25 * HOUR);
    // Approved while nobody looked: the store lists it, its listener has not reported it yet.
    h.txs.push(tx('tx-first', MOON_PACK));
    h.played = [];
    h.logged = [];
    expect(await a.actions.buyMoonPack()).toEqual({ outcome: 'refused', gave: null, refusal: 'moonPackBelowMin', txId: null });
    expect(h.sheets).toEqual([MOON_PACK]);
    expect(a.game().gems).toBe(gems + 412);
    expect(a.game().merge.paid.pending).toEqual([]);
    expect(a.receipts().map((r) => [r.txId, r.stones])).toEqual([['tx-first', 412]]);
    expect(h.played).toEqual(['purchase_success', 'ui_denied']);
    expect(h.logged).toEqual([['paid_refused', { product: MOON_PACK, reason: 'moonPackBelowMin' }]]);
  });
});

describe('the Moon Card (section 3.2; the four cases of 1.4)', () => {
  it('bought mid-card: the Moon side of the rewards already reached becomes claimable, and claimCard pays exactly what the sentence promised', async () => {
    const a = await start();
    // 3.2's own example: 510 marks, eleven rewards reached, their free side claimed.
    a.play({ card: card(510, { claimedFree: 11 }) });
    const g0 = a.game();
    expect(a.cardView()).toMatchObject({ started: true, reached: 11, toLast: 1140, waiting: 0, moon: false, moonNowStones: 405, moonNowSparks: 4, moonLaterStones: 795, moonLaterSparks: 11 });
    h.purchase = sheet.pays('tx-moon-card');
    expect(await a.actions.buyMoonCard()).toEqual({ outcome: 'granted', gave: { stones: 0, sparks: 0, card: 1, banked: false, readyStones: 405, readySparks: 4 }, refusal: null, txId: 'tx-moon-card' });
    expect(h.sheets).toEqual([MOON_CARD]);
    // Nothing entered the purse with the grant: the rewards wait on the Claim button (an app killed here loses nothing).
    expect(a.game().gems).toBe(g0.gems);
    expect(a.game().merge.card).toEqual(card(510, { claimedFree: 11, moon: true }));
    expect(a.cardView()).toMatchObject({ moon: true, waiting: 11, claimStones: 405, claimSparks: 4 });
    // The Buy's own event: the card it went to, and what entered the purse at once with it (nothing: the rewards wait on Claim).
    expect(h.logged.filter(([name]) => name === 'moon_card')).toEqual([['moon_card', { card: 1, at_once: false, banked: false, stones: 0, sparks: 0 }]]);
    expect(h.logged.filter(([name]) => name === 'stones_earn')).toEqual([]);
    await flush();
    expect(onDisk().merge.card.moon).toBe(true);
    // 5.3: after `granted` the screen calls claimCard at once.
    h.played = [];
    expect(a.actions.claimCard()).toBe(true);
    expect(a.game().gems).toBe(g0.gems + 405);
    expect(a.game().merge.luckySparks).toBe(g0.merge.luckySparks + 4);
    expect(a.stones().moon).toBe(405);
    expect(a.events).toEqual([
      { type: 'cardClaimed', free: 0, moon: 11, stones: 405, sparks: 4 },
      { type: 'stones', amount: 405, from: 'moon' },
    ]);
    expect(h.played).toEqual(['stones']);
    expect(h.logged.filter(([name]) => name === 'card_claim')).toEqual([['card_claim', { card: 1, free: 0, moon: 11, stones: 405, sparks: 4 }]]);
    // This card has its Moon Card: another one is not sold for it.
    const sheets = h.sheets.length;
    expect(await a.actions.buyMoonCard()).toEqual({ outcome: 'refused', gave: null, refusal: 'cardHasMoon', txId: null });
    expect(h.sheets).toHaveLength(sheets);
  });

  it('bought on a full card: the whole Moon side is ready at once, and the next card needs a new one', async () => {
    const a = await start();
    a.play({ card: card(1650) });
    const g0 = a.game();
    expect(a.cardView()).toMatchObject({ full: true, moonNowStones: 1200, moonNowSparks: 15, moonLaterStones: 0, moonLaterSparks: 0 });
    h.purchase = sheet.pays('tx-moon-card');
    expect((await a.actions.buyMoonCard()).gave).toEqual({ stones: 0, sparks: 0, card: 1, banked: false, readyStones: 1200, readySparks: 15 });
    expect(a.actions.claimCard()).toBe(true);
    // Both sides of the thirty rewards: 100 + 1,200 Moonstones, 6 + 15 Lucky Sparks.
    expect(a.game().gems).toBe(g0.gems + 1300);
    expect(a.game().merge.luckySparks).toBe(g0.merge.luckySparks + 21);
    expect(a.events[0]).toEqual({ type: 'cardClaimed', free: 30, moon: 30, stones: 1300, sparks: 21 });
    expect(a.actions.nextCard()).toBe(true);
    expect(a.game().merge.card).toEqual(card(0, { n: 2 }));
    expect(a.view(MOON_CARD).refusal).toBeNull();
  });

  it('approved after the card was left: the whole Moon side of that card is paid at once, and the receipt says so', async () => {
    const a = await start();
    a.play({ card: card(1700, { claimedFree: 30 }) });
    const g0 = a.game();
    h.purchase = sheet.waits;
    expect((await a.actions.buyMoonCard()).outcome).toBe('pending');
    expect(a.game().merge.paid.pending.map((q) => q.what)).toEqual([{ kind: 'moonCard', card: 1 }]);
    // "Next card" never waits for the store.
    expect(a.actions.nextCard()).toBe(true);
    expect(a.game().merge.card).toEqual(card(50, { n: 2 }));
    arrives('tx-moon-card', MOON_CARD);
    expect(a.game().gems).toBe(g0.gems + 1200);
    expect(a.game().merge.luckySparks).toBe(g0.merge.luckySparks + 15);
    expect(a.stones().moon).toBe(1200);
    // Card 2 is untouched: it has its own Moon side.
    expect(a.game().merge.card).toEqual(card(50, { n: 2 }));
    expect(a.receipts()).toMatchObject([{ txId: 'tx-moon-card', product: MOON_CARD, kind: 'moonCard', stones: 1200, sparks: 15, card: 1, banked: false, readyStones: 0, readySparks: 0 }]);
    h.logged = [];
    expect(a.actions.markPaidSeen('tx-moon-card')).toBe(true);
    // The late event carries what entered the purse at once: the whole Moon side of the card that was left (the receipt's own figures).
    expect(h.logged).toEqual([['moon_card', { card: 1, at_once: true, banked: false, stones: 1200, sparks: 15, late: true }]]);
  });

  it('a Moon Card paid for card 2 and approved after card 2 was left pays card 2\'s whole Moon side at once, also when an older request made on card 1 was never charged', async () => {
    const a = await start();
    a.play({ card: card(1650) });
    h.purchase = sheet.errs; // a store error; in truth nothing was charged
    expect((await a.actions.buyMoonCard()).outcome).toBe('unconfirmed');
    vi.setSystemTime(T0 + 25 * HOUR);
    h.purchase = sheet.pays('tx-b');
    expect((await a.actions.buyMoonCard()).outcome).toBe('granted');
    expect(a.actions.claimCard()).toBe(true);
    expect(a.actions.nextCard()).toBe(true);
    a.play({ card: card(1650, { n: 2 }) }); // card 2, filled
    vi.setSystemTime(T0 + 50 * HOUR);
    h.purchase = sheet.waits;
    expect((await a.actions.buyMoonCard()).outcome).toBe('pending');
    expect(a.game().merge.paid.pending.map((q) => [q.id, q.state, q.what])).toEqual([
      ['q1', 'waiting', { kind: 'moonCard', card: 1 }],
      ['q3', 'waiting', { kind: 'moonCard', card: 2 }],
    ]);
    expect(a.actions.nextCard()).toBe(true); // claims the free side of card 2; card 3 starts
    const before = a.game();
    arrives('tx-c', MOON_CARD);
    expect(a.receipts()).toEqual([{ txId: 'tx-c', product: MOON_CARD, kind: 'moonCard', ...NOTHING, stones: 1200, sparks: 15, card: 2 }]);
    expect([a.game().gems - before.gems, a.game().merge.luckySparks - before.merge.luckySparks]).toEqual([1200, 15]);
    expect(a.game().merge.card).toEqual(before.merge.card);
    // The request of card 1 that was never charged is what is left.
    expect(a.game().merge.paid.pending.map((q) => [q.id, q.what])).toEqual([['q1', { kind: 'moonCard', card: 1 }]]);
  });

  it('paid twice for one card: the second is kept, and the next card starts with it', async () => {
    const a = await start();
    a.play({ card: card(1700, { claimedFree: 30 }) });
    h.purchase = sheet.waits;
    expect((await a.actions.buyMoonCard()).outcome).toBe('pending');
    // A day later, with no answer, it is bought again and paid at once: card 1 has its Moon Card.
    vi.setSystemTime(T0 + 25 * HOUR);
    h.purchase = sheet.pays('tx-b');
    expect((await a.actions.buyMoonCard()).gave).toEqual({ stones: 0, sparks: 0, card: 1, banked: false, readyStones: 1200, readySparks: 15 });
    // Then the first one is approved after all: a second payment for the same card.
    arrives('tx-a', MOON_CARD);
    expect(a.game().merge.card).toMatchObject({ n: 1, moon: true, banked: 1 });
    expect(a.receipts()).toMatchObject([{ txId: 'tx-a', product: MOON_CARD, kind: 'moonCard', stones: 0, sparks: 0, card: null, banked: true, readyStones: 0, readySparks: 0 }]);
    h.logged = [];
    expect(a.actions.markPaidSeen('tx-a')).toBe(true);
    // A Moon Card that is kept put nothing in the purse.
    expect(h.logged).toEqual([['moon_card', { card: 1, at_once: false, banked: true, stones: 0, sparks: 0, late: true }]]);
    expect(a.actions.claimCard()).toBe(true);
    h.logged = [];
    expect(a.actions.nextCard()).toBe(true);
    expect(a.game().merge.card).toEqual(card(50, { n: 2, moon: true }));
    expect(h.logged).toEqual([['card_next', { card: 1, moon: true }]]);
    expect(await a.actions.buyMoonCard()).toMatchObject({ outcome: 'refused', refusal: 'cardHasMoon' });
  });

  it('bought at reward 0, in the middle and at the last reward, a whole card ends with the same Moonstones and Lucky Sparks', async () => {
    const ends: [number, number][] = [];
    for (const marks of [0, 510, 1650]) {
      h.storage.clear();
      h.txs = [];
      const a = await start();
      const g0 = a.game();
      // The card has started (the 30th ticket was filled) and stands at `marks`; the free side is claimed as far as it goes.
      a.play({ feats: { ...g0.merge.feats, tickets: 30 }, card: card(marks) });
      a.actions.claimCard();
      h.purchase = sheet.pays(`tx-at-${marks}`);
      expect((await a.actions.buyMoonCard()).outcome, String(marks)).toBe('granted');
      a.actions.claimCard();
      // The rest of the card is played and claimed.
      a.play({ card: { ...a.game().merge.card, marks: 1650 } });
      a.actions.claimCard();
      expect(a.cardView()).toMatchObject({ full: true, waiting: 0 });
      ends.push([a.game().gems - g0.gems, a.game().merge.luckySparks - g0.merge.luckySparks]);
    }
    expect(ends).toEqual([[1300, 21], [1300, 21], [1300, 21]]);
  });

  it('the event `moon_card` carries what entered the purse at once with the purchase: nothing for a Moon Card put on its card, that card\'s whole Moon side when the card was left, for the Buy\'s own event and for the late one', async () => {
    const moonCards = () => h.logged.filter(([name]) => name === 'moon_card').map(([, params]) => params);
    // The Buy's own, the card left under the sheet (should a phone let the game be played under the store's sheet): the
    // quote was made for card 1, "Next card" is pressed, the sheet answers. Card 1's whole Moon side is paid at once.
    const a = await start();
    a.play({ card: card(1700, { claimedFree: 30 }) });
    const g0 = a.game();
    const { up, answer } = heldSheet();
    const buying = a.actions.buyMoonCard();
    await up;
    expect(a.actions.nextCard()).toBe(true);
    h.txs.push(tx('tx-under-the-sheet', MOON_CARD));
    answer({ ok: true, txId: 'tx-under-the-sheet', purchasedMs: T0, listed: [...h.txs], requestMs: T0 });
    expect(await buying).toEqual({ outcome: 'granted', gave: { stones: 1200, sparks: 15, card: 1, banked: false, readyStones: 0, readySparks: 0 }, refusal: null, txId: 'tx-under-the-sheet' });
    expect([a.game().gems - g0.gems, a.game().merge.luckySparks - g0.merge.luckySparks]).toEqual([1200, 15]);
    expect(a.game().merge.card).toEqual(card(50, { n: 2 }));
    expect(moonCards()).toEqual([{ card: 1, at_once: true, banked: false, stones: 1200, sparks: 15 }]);
    // Those Moonstones are the card's: never logged as bought Moonstones.
    expect(h.logged.filter(([name]) => name === 'stones_earn')).toEqual([]);
    // The late one, still on its card: approved while card 2 is being filled, two rewards reached. Nothing enters the purse
    // (it becomes claimable), and the event says so.
    h.logged = [];
    h.purchase = sheet.waits;
    expect((await a.actions.buyMoonCard()).outcome).toBe('pending');
    arrives('tx-approved', MOON_CARD);
    expect(a.receipts()).toMatchObject([{ txId: 'tx-approved', kind: 'moonCard', stones: 0, sparks: 0, card: 2, banked: false, readyStones: 70, readySparks: 0 }]);
    expect(moonCards()).toEqual([]);
    expect(a.actions.markPaidSeen('tx-approved')).toBe(true);
    expect(moonCards()).toEqual([{ card: 2, at_once: false, banked: false, stones: 0, sparks: 0, late: true }]);
    // Every figure of every event is a number or a boolean (an analytics parameter is never null).
    for (const params of moonCards()) for (const v of Object.values(params)) expect(['number', 'boolean']).toContain(typeof v);
  });

  it('the app closed at the Moon Card\'s sheet on a full card: after the start no Moon Card is "on its way" (nothing may have been paid); "Next card" is taken; the purchase, delivered after all, pays that card\'s whole Moon side at once', async () => {
    const a = await start();
    a.play({ card: card(1700, { claimedFree: 30 }) });
    const saved = await killAtSheet(() => a.actions.buyMoonCard());
    expect(saved.merge.paid.pending).toMatchObject([{ id: 'q1', product: MOON_CARD, state: 'open', what: { kind: 'moonCard', card: 1 } }]);
    // With the sheet up the card's screen says a Moon Card is on its way (5.3 reads `standing`).
    expect(a.cardView()).toMatchObject({ full: true, moon: false, standing: 1, nextLeavesMoon: true });
    const b = await start();
    // After the start it does not: the sheet was left, and nothing may have been paid at it. The Moon Card is for sale as before.
    expect(b.cardView()).toMatchObject({ full: true, moon: false, standing: 0, nextLeavesMoon: true });
    expect(b.view(MOON_CARD)).toEqual({ standing: 0, waiting: false, lapsed: false, refusal: null });
    expect(b.game().merge.paid.pending.map((q) => [q.id, q.state, q.wait, q.told, q.what])).toEqual([['q1', 'old', null, true, { kind: 'moonCard', card: 1 }]]);
    const g0 = b.game();
    expect(b.actions.nextCard()).toBe(true);
    expect(b.game().merge.card).toEqual(card(50, { n: 2 }));
    // The purchase was paid at that sheet after all, and the store delivers it now: card 1 was left, so its whole Moon side
    // is paid at once; card 2 keeps its own; a receipt tells it, and its event is logged when the receipt is closed.
    arrives('tx-moon-card', MOON_CARD);
    expect([b.game().gems - g0.gems, b.game().merge.luckySparks - g0.merge.luckySparks]).toEqual([1200, 15]);
    expect(b.game().merge.card).toEqual(card(50, { n: 2 }));
    expect(b.game().merge.paid.pending).toEqual([]);
    expect(b.receipts()).toMatchObject([{ txId: 'tx-moon-card', product: MOON_CARD, kind: 'moonCard', stones: 1200, sparks: 15, card: 1, banked: false, readyStones: 0, readySparks: 0 }]);
    h.logged = [];
    expect(b.actions.markPaidSeen('tx-moon-card')).toBe(true);
    expect(h.logged).toEqual([['moon_card', { card: 1, at_once: true, banked: false, stones: 1200, sparks: 15, late: true }]]);
  });

  it('"Next card" pressed while the store is still being asked: no quote and no sheet for another card than the one the sentence described', async () => {
    const a = await start();
    a.play({ card: card(1700, { claimedFree: 30 }) });
    let listed: () => void = () => {};
    h.listingGate = () => new Promise<void>((r) => (listed = r));
    const buying = a.actions.buyMoonCard();
    // "Asking the store...": the game goes on, and the player starts card 2.
    expect(a.actions.nextCard()).toBe(true);
    h.listingGate = null;
    listed();
    expect(await buying).toEqual({ outcome: 'refused', gave: null, refusal: null, txId: null });
    expect(h.sheets).toEqual([]);
    expect(a.game().merge.paid).toEqual({ pending: [], ledger: [], n: 0 });
    expect(h.logged.filter(([name]) => name === 'paid_refused')).toEqual([]);
    // Card 2's Moon Card is a purchase of its own, with its own sentence (two rewards reached at 50 marks).
    h.purchase = sheet.pays('tx-card-2');
    expect((await a.actions.buyMoonCard()).gave).toEqual({ stones: 0, sparks: 0, card: 2, banked: false, readyStones: 70, readySparks: 0 });
  });

  it('a pack and the Moon Pack are not the card\'s matter: "Next card" while the store is being asked does not stop their Buy', async () => {
    const a = await start();
    a.play({ card: card(3400, { claimedFree: 30 }), moonPack: { stones: 412, bought: 0 } });
    let n = 0;
    h.purchase = (id) => sheet.pays(`tx-${++n}`)(id);
    for (const buy of [() => a.actions.buyPack(HANDFUL), () => a.actions.buyMoonPack()]) {
      let listed: () => void = () => {};
      h.listingGate = () => new Promise<void>((r) => (listed = r));
      const buying = buy();
      expect(a.actions.nextCard()).toBe(true);
      h.listingGate = null;
      listed();
      expect((await buying).outcome).toBe('granted');
    }
    expect(a.game().merge.card.n).toBe(3);
    expect(h.sheets).toEqual([HANDFUL, MOON_PACK]);
  });

  it('refused while the card has not started: no listing, no sheet', async () => {
    const a = await start();
    const asked = h.listings;
    expect(a.cardView()).toMatchObject({ on: true, started: false });
    expect(await a.actions.buyMoonCard()).toEqual({ outcome: 'refused', gave: null, refusal: 'cardOff', txId: null });
    expect(h.listings).toBe(asked);
    expect(h.sheets).toEqual([]);
    expect(h.logged.filter(([name]) => name === 'paid_refused')).toEqual([['paid_refused', { product: MOON_CARD, reason: 'cardOff' }]]);
  });
});

describe('the Loyalty Card\'s two actions (3.1)', () => {
  it('claimCard: refused when there is nothing to claim; a Claim is saved at once, sounds, logs, and hands its events to the screens', async () => {
    const a = await start();
    const before = a.game();
    expect(a.actions.claimCard()).toBe(false);
    expect(h.played).toEqual(['ui_denied']);
    expect(a.events).toEqual([]);
    expect(a.game()).toBe(before);
    // Five rewards reached, none claimed: 2 + 2 + 3 + 3 Moonstones and the fifth reward's Lucky Spark.
    a.play({ card: card(160) });
    const g0 = a.game();
    h.played = [];
    expect(a.actions.claimCard()).toBe(true);
    expect(a.game().gems).toBe(g0.gems + 10);
    expect(a.game().merge.luckySparks).toBe(g0.merge.luckySparks + 1);
    expect(a.game().merge.card).toEqual(card(160, { claimedFree: 5 }));
    expect(a.stones().card).toBe(10);
    expect(a.events).toEqual([
      { type: 'cardClaimed', free: 5, moon: 0, stones: 10, sparks: 1 },
      { type: 'stones', amount: 10, from: 'card' },
    ]);
    expect(h.played).toEqual(['stones']);
    expect(h.logged.filter(([name]) => name === 'card_claim')).toEqual([['card_claim', { card: 1, free: 5, moon: 0, stones: 10, sparks: 1 }]]);
    expect(h.logged.filter(([name]) => name === 'stones_earn')).toEqual([]);
    await flush();
    expect(onDisk().merge.card).toEqual(card(160, { claimedFree: 5 }));
    expect(onDisk().gems).toBe(g0.gems + 10);
    // A reward is given once.
    h.played = [];
    expect(a.actions.claimCard()).toBe(false);
    expect(h.played).toEqual(['ui_denied']);
    expect(a.game().gems).toBe(g0.gems + 10);
  });

  it('nextCard: refused while the card is not full; on a full card it claims what is left, starts the next card with the marks beyond it, and is saved at once', async () => {
    const a = await start();
    a.play({ card: card(1649, { claimedFree: 29 }) });
    const before = a.game();
    expect(a.actions.nextCard()).toBe(false);
    expect(h.played).toEqual(['ui_denied']);
    expect(a.events).toEqual([]);
    expect(a.game()).toBe(before);
    // Three more marks: the card is full, and its last reward (10 Moonstones, 1 Lucky Spark) is not claimed yet.
    a.play({ card: card(1652, { claimedFree: 29 }) });
    const g0 = a.game();
    h.played = [];
    h.logged = [];
    expect(a.actions.nextCard()).toBe(true);
    expect(a.game().merge.card).toEqual(card(2, { n: 2 }));
    expect(a.game().gems).toBe(g0.gems + 10);
    expect(a.game().merge.luckySparks).toBe(g0.merge.luckySparks + 1);
    expect(a.events).toEqual([
      { type: 'cardClaimed', free: 1, moon: 0, stones: 10, sparks: 1 },
      { type: 'stones', amount: 10, from: 'card' },
      { type: 'cardNext', n: 2 },
    ]);
    // Nothing sounds beyond the press.
    expect(h.played).toEqual([]);
    expect(h.logged).toEqual([
      ['card_claim', { card: 1, free: 1, moon: 0, stones: 10, sparks: 1 }],
      ['card_next', { card: 1, moon: false }],
    ]);
    await flush();
    expect(onDisk().merge.card).toEqual(card(2, { n: 2 }));
    // The new card is not full.
    expect(a.actions.nextCard()).toBe(false);
    // A card started with a full card's marks is full at once: Next may be pressed again.
    a.play({ card: card(3400, { n: 2 }) });
    expect(a.actions.nextCard()).toBe(true);
    expect(a.actions.nextCard()).toBe(true);
    expect(a.game().merge.card).toEqual(card(100, { n: 4 }));
  });
});

describe('a purchase is told once and logged once (1.5, 5.6)', () => {
  /** The analytics events of granted purchases, in order (`stones_earn` of a pack or the Moon Pack, `moon_card`). */
  const purchasesLogged = () => h.logged.filter(([name, p]) => name === 'moon_card' || (name === 'stones_earn' && (p.from === 'pack' || p.from === 'moonPack')));
  const marks = (g: R.MergeGame) => g.merge.paid.ledger.map((e) => [e.txId, e.seen, e.late]);

  it('a Buy logs its purchase when the save that holds the grant is on disk, and answers with the transaction\'s id', async () => {
    const a = await start();
    h.purchase = sheet.pays('tx-1');
    expect(await a.actions.buyPack(HANDFUL)).toEqual({ outcome: 'granted', gave: { ...NOTHING, stones: 80 }, refusal: null, txId: 'tx-1' });
    expect(purchasesLogged()).toEqual([['stones_earn', { from: 'pack', stones: 80 }]]);
    // The Buy waited for its save: the grant is on disk when it answers, told (its Buy showed it) and logged by its Buy.
    expect(marks(onDisk())).toEqual([['tx-1', true, false]]);
    expect(a.receipts()).toEqual([]);
    // Every other outcome names no transaction.
    for (const [answer, outcome] of [[sheet.waits, 'pending'], [sheet.errs, 'unconfirmed'], [sheet.leaves, 'cancelled'], [sheet.declines, 'failed']] as const) {
      h.purchase = answer;
      expect(await a.actions.buyPack(BOWL), outcome).toMatchObject({ outcome, txId: null });
      vi.setSystemTime(Date.now() + 25 * HOUR);
    }
    expect((await a.actions.buyPack('night_stones_9999')).txId).toBe(null);
    expect(purchasesLogged()).toHaveLength(1);
  });

  it('the disk refuses the save after a grant and the app is closed: the next start gives the purchase again, and ONE event is logged, by its receipt', async () => {
    const a = await start();
    const gems = a.game().gems;
    // The disk is full from the moment the store's sheet is up: the quote is on disk, the grant never gets there.
    h.purchase = async (id) => {
      h.failWrites = true;
      return sheet.pays('tx-1')(id);
    };
    // The Buy still answers what it gave: the purse holds it.
    expect(await a.actions.buyPack(HANDFUL)).toEqual({ outcome: 'granted', gave: { ...NOTHING, stones: 80 }, refusal: null, txId: 'tx-1' });
    await flush();
    expect(a.game().gems).toBe(gems + 80);
    // The failed saves were recorded (the store's own, the Buy's, and the one more it started).
    expect(h.recorded.length).toBeGreaterThanOrEqual(2);
    expect(new Set(h.recorded)).toEqual(new Set(['save']));
    h.recorded = [];
    // Nothing is logged for a grant that a closed app would undo: the entry is handed to its receipt, which logs it.
    expect(purchasesLogged()).toEqual([]);
    expect(marks(a.game())).toEqual([['tx-1', false, true]]);
    expect(a.receipts().map((r) => [r.txId, r.stones])).toEqual([['tx-1', 80]]);
    expect(onDisk().merge.paid.ledger).toEqual([]);
    expect(onDisk().merge.paid.pending.map((q) => [q.id, q.state])).toEqual([['q1', 'open']]);
    // The app is closed before any save lands. The disk works again; the next start reads the sheet as left and the
    // store's list gives the purchase again, once, as a later arrival.
    h.failWrites = false;
    const b = await start();
    expect(b.game().gems).toBe(gems + 80);
    expect(marks(b.game())).toEqual([['tx-1', false, true]]);
    expect(b.receipts().map((r) => [r.txId, r.stones])).toEqual([['tx-1', 80]]);
    expect(purchasesLogged()).toEqual([]);
    // Its receipt is closed: the one event of this transaction.
    expect(b.actions.markPaidSeen('tx-1')).toBe(true);
    expect(purchasesLogged()).toEqual([['stones_earn', { from: 'pack', stones: 80, late: true }]]);
    await flush();
    // Nothing more, by a second tap or after another start.
    expect(b.actions.markPaidSeen('tx-1')).toBe(false);
    const c = await start();
    deliver();
    expect(c.game().gems).toBe(gems + 80);
    expect(c.receipts()).toEqual([]);
    expect(purchasesLogged()).toHaveLength(1);
  });

  it('the disk refuses the save after a grant and works again while the app runs: the receipt tells the purchase again and logs it once', async () => {
    const a = await start();
    const gems = a.game().gems;
    a.play({ moonPack: { stones: 412, bought: 0 } });
    h.purchase = async (id) => {
      h.failWrites = true;
      return sheet.pays('tx-1')(id);
    };
    expect(await a.actions.buyMoonPack()).toEqual({ outcome: 'granted', gave: { ...NOTHING, stones: 412 }, refusal: null, txId: 'tx-1' });
    await flush();
    h.recorded = [];
    expect(purchasesLogged()).toEqual([]);
    expect(marks(a.game())).toEqual([['tx-1', false, true]]);
    // The disk has room again: the next save of the game holds the grant, still untold and still the receipt's to log.
    h.failWrites = false;
    expect(await a.useGame.getState().save()).toBe(true);
    expect(marks(onDisk())).toEqual([['tx-1', false, true]]);
    expect(purchasesLogged()).toEqual([]);
    // A start in between changes nothing of it: nothing is given twice, the receipt is still there.
    const b = await start();
    deliver();
    expect(b.game().gems).toBe(gems + 412);
    expect(b.receipts().map((r) => [r.txId, r.kind, r.stones])).toEqual([['tx-1', 'moonPack', 412]]);
    expect(b.actions.markPaidSeen('tx-1')).toBe(true);
    expect(purchasesLogged()).toEqual([['stones_earn', { from: 'moonPack', stones: 412, late: true }]]);
    expect(b.receipts()).toEqual([]);
  });

  it('the app is killed between a grant and its save: nothing was logged, the next start gives the purchase again and its receipt logs it once', async () => {
    const a = await start();
    const gems = a.game().gems;
    // The sheet answers "paid" and the grant is made; the write of the save that follows never finishes: the app is killed under it.
    h.purchase = async (id) => {
      h.stuckWrites = true;
      return sheet.pays('tx-1')(id);
    };
    void a.actions.buyPack(HANDFUL);
    await flush();
    await flush();
    expect(a.game().gems).toBe(gems + 80);
    expect(marks(a.game())).toEqual([['tx-1', true, false]]);
    expect(purchasesLogged()).toEqual([]);
    expect(onDisk().merge.paid.ledger).toEqual([]);
    // The next start: the disk holds the quote, the store lists the purchase.
    h.stuckWrites = false;
    const b = await start();
    expect(b.game().gems).toBe(gems + 80);
    expect(marks(b.game())).toEqual([['tx-1', false, true]]);
    expect(purchasesLogged()).toEqual([]);
    expect(b.receipts().map((r) => r.txId)).toEqual(['tx-1']);
    expect(b.actions.markPaidSeen('tx-1')).toBe(true);
    expect(purchasesLogged()).toEqual([['stones_earn', { from: 'pack', stones: 80, late: true }]]);
  });

  it('a Buy granted after its screen had gone: tellPaidLater hands the purchase to its receipt, and closing that receipt logs nothing more', async () => {
    const a = await start();
    const gems = a.game().gems;
    h.purchase = sheet.pays('tx-1');
    const result = await a.actions.buyPack(HANDFUL);
    expect(result).toEqual({ outcome: 'granted', gave: { ...NOTHING, stones: 80 }, refusal: null, txId: 'tx-1' });
    expect(purchasesLogged()).toEqual([['stones_earn', { from: 'pack', stones: 80 }]]);
    expect(a.receipts()).toEqual([]);
    // The screen that pressed Buy is gone: it shows nothing and hands the purchase over. Nothing sounds.
    h.played = [];
    expect(a.actions.tellPaidLater(result.txId)).toBe(true);
    expect(h.played).toEqual([]);
    expect(a.receipts()).toEqual([{ txId: 'tx-1', product: HANDFUL, kind: 'pack', ...NOTHING, stones: 80 }]);
    expect(marks(a.game())).toEqual([['tx-1', false, false]]);
    expect(a.game().gems).toBe(gems + 80);
    // Saved at once: a start in between still shows the receipt.
    await flush();
    expect(marks(onDisk())).toEqual([['tx-1', false, false]]);
    // Asked again it answers the same and changes nothing; an id the ledger has not, and no id, are refused quietly.
    const held = a.game();
    expect(a.actions.tellPaidLater('tx-1')).toBe(true);
    expect(a.game()).toBe(held);
    expect(a.actions.tellPaidLater('tx-unknown')).toBe(false);
    expect(a.actions.tellPaidLater(null)).toBe(false);
    expect(a.game()).toBe(held);
    expect(h.played).toEqual([]);
    const b = await start();
    deliver();
    expect(b.game().gems).toBe(gems + 80);
    expect(b.receipts().map((r) => r.txId)).toEqual(['tx-1']);
    // The receipt is closed: told now, and nothing more is logged (its Buy logged it).
    expect(b.actions.markPaidSeen('tx-1')).toBe(true);
    expect(b.receipts()).toEqual([]);
    expect(purchasesLogged()).toEqual([['stones_earn', { from: 'pack', stones: 80 }]]);
    await flush();
    expect(marks(onDisk())).toEqual([['tx-1', true, false]]);
  });

  it('the same for the Moon Card: the receipt says what it made ready, nothing was claimed for the player, one moon_card event', async () => {
    const a = await start();
    a.play({ feats: { ...a.game().merge.feats, tickets: 200 }, card: card(510) });
    const gems = a.game().gems;
    h.purchase = sheet.pays('tx-card');
    const result = await a.actions.buyMoonCard();
    expect(result).toEqual({ outcome: 'granted', gave: { stones: 0, sparks: 0, card: 1, banked: false, readyStones: 405, readySparks: 4 }, refusal: null, txId: 'tx-card' });
    expect(a.actions.tellPaidLater(result.txId)).toBe(true);
    // No claim was made for a screen that is gone: the card holds what the Moon Card made ready, and the receipt names it.
    expect(a.game().gems).toBe(gems);
    expect(a.game().merge.card).toEqual(card(510, { moon: true }));
    expect(a.receipts()).toEqual([{ txId: 'tx-card', product: MOON_CARD, kind: 'moonCard', stones: 0, sparks: 0, card: 1, banked: false, readyStones: 405, readySparks: 4 }]);
    expect(purchasesLogged()).toEqual([['moon_card', { card: 1, at_once: false, banked: false, stones: 0, sparks: 0 }]]);
    expect(a.actions.markPaidSeen('tx-card')).toBe(true);
    expect(purchasesLogged()).toHaveLength(1);
  });

  it('a later arrival is logged by its receipt alone, once, whoever asks to tell it later', async () => {
    const a = await start();
    h.purchase = sheet.waits;
    expect((await a.actions.buyPack(HANDFUL)).outcome).toBe('pending');
    arrives('tx-approved', HANDFUL);
    expect(marks(a.game())).toEqual([['tx-approved', false, true]]);
    expect(purchasesLogged()).toEqual([]);
    // It is untold already: the same game, and its receipt still logs it.
    const held = a.game();
    expect(a.actions.tellPaidLater('tx-approved')).toBe(true);
    expect(a.game()).toBe(held);
    expect(a.actions.markPaidSeen('tx-approved')).toBe(true);
    expect(purchasesLogged()).toEqual([['stones_earn', { from: 'pack', stones: 80, late: true }]]);
    // Its receipt was closed and has logged it: it is not handed to a receipt a second time (that one would log it again).
    const told = a.game();
    expect(a.actions.tellPaidLater('tx-approved')).toBe(false);
    expect(a.game()).toBe(told);
    expect(a.receipts()).toEqual([]);
    expect(a.actions.markPaidSeen('tx-approved')).toBe(false);
    expect(purchasesLogged()).toEqual([['stones_earn', { from: 'pack', stones: 80, late: true }]]);
  });
});

describe('what is kept for good, on this route (1.3, 1.5)', () => {
  it('a non-consumable is still bought through purchase(), and "bought" is told by its id in entitlements.products, not by the call\'s boolean', async () => {
    const a = await start();
    const gems = a.game().gems;
    const owned = (id: string) => a.game().entitlements.products.includes(id);
    const purchase = (id: string) => a.useGame.getState().purchase(a.product(id));
    // A pack waits for its approval.
    h.purchase = sheet.waits;
    expect((await a.actions.buyPack(HANDFUL)).outcome).toBe('pending');
    // The player looks at the awnings' sheet and leaves it; while it was up, the pack's approval arrived.
    h.purchase = async () => {
      arrives('tx-pack', HANDFUL);
      return { ok: false };
    };
    expect(await purchase(AWNINGS)).toBe(true);
    expect(owned(AWNINGS)).toBe(false);
    expect(a.game().gems).toBe(gems + 80);
    // Bought for real: the id is held from now on, and its sheet is never shown again.
    h.purchase = sheet.pays('tx-awnings');
    expect(await purchase(AWNINGS)).toBe(true);
    expect(owned(AWNINGS)).toBe(true);
    const sheets = h.sheets.length;
    expect(await purchase(AWNINGS)).toBe(false);
    expect(h.sheets).toHaveLength(sheets);
    // One that waits for an approval says so, and is "Yours" when the store delivers it.
    h.purchase = sheet.waits;
    expect(await purchase(LATE_HOURS)).toBe(false);
    expect(a.notices()).toContain('Waiting for approval');
    expect(owned(LATE_HOURS)).toBe(false);
    arrives('tx-late-hours', LATE_HOURS);
    expect(owned(LATE_HOURS)).toBe(true);
    // Listed again at the next start: nothing changes, and no consumable comes with it.
    await flush();
    const b = await start();
    expect(b.game().entitlements.products).toEqual([AWNINGS, LATE_HOURS]);
    expect(b.game().gems).toBe(gems + 80);
  });
});

/**
 * A long random player of the purchase route, on the real store: Buys of four of the consumables
 * with every answer a sheet can give (paid; paid with the listener reporting first, as the stores
 * do; paid with other purchases listed beside it; waiting for an approval that may or may not come;
 * an error after a charge; left; left and finished later in the phone's settings; refused; the app
 * killed at the sheet, paid or not), deliveries by the listener in any order, another save's
 * purchases and old history among them, starts, hours and days passing, receipts closed, the card
 * played, claimed and left, the Moon Pack growing.
 *
 * A model of what the store charged and of what the game must hold is kept beside the game. After
 * every step the books hold (section 1.4, "Step invariants"): nothing is given twice, nothing that
 * was not charged to this save is given, every charged purchase the store has listed is given, a
 * quote is kept for every Buy still without its transaction, and each purchase is told once. At
 * the end everything the store charged has been given.
 *
 * At most three Buys of a product end without being given at once, so no quote is ever pushed out
 * of its group of three: beyond that a purchase can find no quote, a limit section 8 states.
 */
describe('many purchases in a random order on the real store (1.4: nothing given twice, nothing unpaid, nothing lost)', () => {
  const THINGS = [HANDFUL, BOWL, MOON_PACK, MOON_CARD];
  /** What a Buy picks from: the two things that play fills are bought twice as often as each pack. */
  const PICKS = [HANDFUL, BOWL, MOON_PACK, MOON_PACK, MOON_CARD, MOON_CARD];
  /** What the seeds met, in all: a guard that the rare branches of the player are walked (checked once every seed has run). */
  const met = { seeds: 0, diskFull: 0, closedUnsaved: 0, screenGone: 0, loggedByReceipt: 0, handedClosed: 0 };
  afterAll(() => {
    if (met.seeds !== 16) return;
    // Measured on 9 December 2026: 15 Buys whose save failed, 10 more closed before any save landed, 15 gone screens,
    // 49 purchases logged by their receipt, 6 receipts of gone screens closed (they log nothing).
    for (const [what, n] of Object.entries(met)) expect(n, what).toBeGreaterThanOrEqual(5);
  });

  it.each(Array.from({ length: 16 }, (_, i) => i + 1))('seed %i', async (seed) => {
    const next = testPrng(seed * 7919);
    const below = (n: number) => Math.floor(next() * n);
    const shuffled = <T>(list: readonly T[]): T[] => {
      const out = [...list];
      for (let i = out.length - 1; i > 0; i--) {
        const j = below(i + 1);
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    };
    const count = (of: Map<string, number>, id: string) => of.get(id) ?? 0;
    const add = (of: Map<string, number>, id: string) => void of.set(id, count(of, id) + 1);

    let a = await start();
    // The card has started and the Moon Pack is for sale from the first step on.
    a.play({ feats: { ...a.game().merge.feats, tickets: 200 }, card: card(40), moonPack: { stones: 320, bought: 0 } });
    // Another save of this store account bought a Handful and a Moon Pack half an hour ago: the store lists them
    // from the start, inside the hour of the date rule, so only a quote's `known` keeps them out.
    h.txs.push(tx('tx-other-save-1', HANDFUL, T0 - HOUR / 2), tx('tx-other-save-2', MOON_PACK, T0 - HOUR / 2));
    deliver();

    /** Every transaction the store charged to this save, with its product: each must end in the ledger, once. */
    const charged = new Map<string, string>();
    /** Charged, and not listed by the store yet. */
    let onTheWay: StoreTransaction[] = [];
    /** Buys that wait for an approval which may still come. */
    const asked: { txId: string; productId: string }[] = [];
    /** Buys of a product that were not given at once. */
    const notAtOnce = new Map<string, number>();
    /** What the Moon Pack's button showed at each Buy of it that reached the sheet, by the transaction that Buy is charged as (if it ever is). */
    const shownAt = new Map<string, number>();
    /** What the game must hold, kept beside it step by step. */
    const model = {
      /** Quotes made and transactions given, by product. */
      made: new Map<string, number>(),
      given: new Map<string, number>(),
      /** Given as the sheet's own result (its Buy showed it), and receipts the player closed. */
      own: new Set<string>(),
      closed: new Set<string>(),
      /** Own results whose screen had gone when the Buy answered (handed to their receipt), and own results whose save did not reach the disk (their receipt tells and logs them). */
      handed: new Set<string>(),
      unsaved: new Set<string>(),
      /** What the Moon Pack holds. */
      moonPack: 320,
      /** The ledger's length after the last step. */
      ledger: 0,
    };
    /** What the card's Claims gave on each side, read from the events the screens receive. */
    const claimed = { card: 0, moon: 0 };
    let n = 0;

    const check = (when: string) => {
      const g = a.game();
      for (const e of a.events.splice(0)) if (e.type === 'stones' && (e.from === 'card' || e.from === 'moon')) claimed[e.from] += e.amount;
      // The load invariants of the board, the card, the Moon Pack and merge.paid.
      expect(fixtureProblems(a.cfg, g, { afterPlay: true }), when).toEqual([]);
      const ledger = g.merge.paid.ledger;
      // The ledger is never shorter after a step. What is new in it was given in this step, in this order.
      expect(ledger.length, when).toBeGreaterThanOrEqual(model.ledger);
      for (const e of ledger.slice(model.ledger)) {
        add(model.given, e.product);
        if (e.what.kind === 'pack') expect(e.gave.stones, `${when}: ${e.txId}`).toBe(a.product(e.product).value);
        if (e.what.kind === 'moonPack') {
          // Everything the Moon Pack held at that moment, never less than the figure it was given for (the entry keeps
          // it: its own button's, or a larger one another request froze) and never more than the cap; then it is empty.
          expect(e.what.shown, `${when}: ${e.txId}`).toBeGreaterThanOrEqual(a.cfg.merge.shop.moonPack.min);
          expect(e.gave.stones, `${when}: ${e.txId}`).toBe(Math.max(model.moonPack, e.what.shown));
          expect(e.gave.stones, `${when}: ${e.txId}`).toBeLessThanOrEqual(a.cfg.merge.shop.moonPack.cap);
          // The sheet's own result: exactly what its own button showed.
          if (model.own.has(e.txId)) expect(e.gave.stones, `${when}: ${e.txId}, its sheet's own`).toBe(shownAt.get(e.txId));
          model.moonPack = 0;
        }
      }
      model.ledger = ledger.length;
      // The Moon Packs delivered after their Buy had ended: together they have been given at least what the buttons of
      // those very Buys showed, after every step and in whatever order the store delivered them.
      const late = ledger.filter((e) => e.what.kind === 'moonPack' && !model.own.has(e.txId));
      const lateShown = late.reduce((x, e) => x + (shownAt.get(e.txId) ?? Number.NaN), 0);
      expect(late.reduce((x, e) => x + e.gave.stones, 0), `${when}: ${late.length} late Moon Packs whose buttons showed ${lateShown}`).toBeGreaterThanOrEqual(lateShown);
      // Given once, and only what the store charged to this save, each for its own product; and every charged purchase the store has listed is given.
      const given = new Set(ledger.map((e) => e.txId));
      expect(given.size, when).toBe(ledger.length);
      for (const e of ledger) expect(charged.get(e.txId), `${when}: ${e.txId}`).toBe(e.product);
      for (const t of h.txs) if (charged.has(t.txId)) expect(given.has(t.txId), `${when}: ${t.txId} is listed`).toBe(true);
      // Told once: seen when its own Buy showed it or its receipt was closed; every other arrival waits as a receipt, and so
      // does a Buy's own purchase whose screen had gone or whose save did not reach the disk.
      const byItsBuy = (txId: string) => model.own.has(txId) && !model.handed.has(txId) && !model.unsaved.has(txId);
      for (const e of ledger) {
        expect(e.seen, `${when}: ${e.txId}`).toBe(byItsBuy(e.txId) || model.closed.has(e.txId));
        // Who logs it: its receipt, unless its own Buy could record it.
        expect(e.late, `${when}: ${e.txId}`).toBe(!model.own.has(e.txId) || model.unsaved.has(e.txId));
      }
      expect(a.receipts().map((r) => r.txId), when).toEqual(ledger.filter((e) => !e.seen).map((e) => e.txId));
      // Logged once: by its own Buy when that Buy's save was on disk, else by its receipt when that was closed.
      const logged = h.logged.filter(([name, p]) => name === 'moon_card' || (name === 'stones_earn' && (p.from === 'pack' || p.from === 'moonPack')));
      const toLog = ledger.filter((e) => (model.own.has(e.txId) && !model.unsaved.has(e.txId)) || (e.late && model.closed.has(e.txId)));
      expect(logged.length, `${when}: one event a purchase`).toBe(toLog.length);
      expect(logged.filter(([, p]) => p.late === true).length, `${when}: logged by a receipt`).toBe(toLog.filter((e) => e.late).length);
      // A quote is kept for every Buy that reached the sheet and has not been given: none is lost, none is left behind.
      for (const id of THINGS) {
        expect(g.merge.paid.pending.filter((q) => q.product === id).length, `${when}: quotes of ${id}`).toBe(count(model.made, id) - count(model.given, id));
        expect(a.view(id).standing, when).toBeLessThanOrEqual(3);
      }
      // Between two steps no sheet is up: every sheet has answered, or the app was killed at it and started again, and a
      // start reads the quote of such a sheet as a sheet that was left. So no quote is ever `open` here, only the
      // purchases that wait for the store stand, and the silent quotes (left, cancelled, refused) show nothing.
      expect(g.merge.paid.pending.filter((q) => q.state === 'open').map((q) => q.id), `${when}: a quote with no sheet up`).toEqual([]);
      for (const id of THINGS) {
        const quotes = g.merge.paid.pending.filter((q) => q.product === id);
        expect(a.view(id).standing, `${when}: ${id} stands`).toBe(quotes.filter((q) => q.state === 'waiting').length);
        expect(a.view(id).lapsed, `${when}: ${id} shows its line`).toBe(quotes.some((q) => q.state === 'old' && q.wait !== null && !q.told));
      }
      // The Moon Pack holds what play put in since the last one was bought.
      expect(g.merge.moonPack, when).toEqual({ stones: model.moonPack, bought: ledger.filter((e) => e.what.kind === 'moonPack').length });
      // Every Moonstone of the purse is in the mode's own ledger, and the purchases are booked under their sources.
      const book = g.merge.mstats.stones;
      expect(g.gems, when).toBe(Object.values(book).reduce((x, y) => x + y, 0));
      const gave = (kind: R.PaidWhat['kind']) => ledger.filter((e) => e.what.kind === kind).reduce((x, e) => x + e.gave.stones, 0);
      expect([book.pack, book.moonPack, book.card, book.moon], when).toEqual([gave('pack'), gave('moonPack'), claimed.card, claimed.moon + gave('moonCard')]);
    };

    const restart = async () => {
      await a.useGame.getState().save();
      a = await start();
    };
    const buy = (productId: string) => (productId === MOON_PACK ? a.actions.buyMoonPack() : productId === MOON_CARD ? a.actions.buyMoonCard() : a.actions.buyPack(productId));

    for (let step = 0; step < 80; step++) {
      const roll = next();
      let did = 'nothing';
      if (roll < 0.4) {
        const productId = PICKS[below(PICKS.length)];
        const txId = `tx-${++n}`;
        const refusal = a.view(productId).refusal;
        const before = { sheets: h.sheets.length, listings: h.listings, ledger: a.game().merge.paid.ledger.length };
        const how = count(notAtOnce, productId) >= 3 ? 0 : next();
        /** The store charges this Buy without listing it yet. */
        const charge = (id: string) => {
          onTheWay.push(tx(txId, id));
          charged.set(txId, id);
        };
        did = `buy ${productId} (${txId}, ${how.toFixed(2)}${refusal ? `, ${refusal}` : ''})`;
        if (productId === MOON_PACK && refusal === null) shownAt.set(txId, a.moonPackView().stones);
        if (refusal !== null) {
          // The rules refuse: the reason at once, no listing read, no sheet.
          expect(await buy(productId), did).toEqual({ outcome: 'refused', gave: null, refusal, txId: null });
          expect({ sheets: h.sheets.length, listings: h.listings }, did).toEqual({ sheets: before.sheets, listings: before.listings });
        } else if (how < 0.45) {
          add(model.made, productId);
          charged.set(txId, productId);
          model.own.add(txId);
          if (how < 0.15) {
            h.purchase = sheet.pays(txId);
          } else if (how < 0.3) {
            // The listener reports the purchase before the sheet has answered, as the stores do, and with it
            // what was on its way for this product (which the purchase's own listing does not show).
            h.purchase = async (id) => {
              const result = await sheet.pays(txId)(id);
              h.txs.push(...onTheWay.filter((t) => t.productId === id));
              onTheWay = onTheWay.filter((t) => t.productId !== id);
              deliver(shuffled(h.txs));
              return result;
            };
          } else {
            // The listing that comes back with the purchase also shows what was on its way for this product.
            h.purchase = (id) => {
              h.txs.push(...onTheWay.filter((t) => t.productId === id));
              onTheWay = onTheWay.filter((t) => t.productId !== id);
              return sheet.pays(txId)(id);
            };
          }
          // One such Buy in seven finds the disk full from the moment its sheet is up: its grant cannot be recorded.
          const diskFull = next() < 0.15;
          if (diskFull) {
            const pays = h.purchase;
            h.purchase = (id) => {
              h.failWrites = true;
              return pays(id);
            };
          }
          const result = await buy(productId);
          expect(result.outcome, did).toBe('granted');
          // What the action answers is its own purchase: the very entry of this Buy, whatever else was given beside it.
          expect(result.gave, did).toBe(a.game().merge.paid.ledger.find((e) => e.txId === txId)?.gave);
          expect(result.txId, did).toBe(txId);
          if (diskFull) {
            await flush();
            h.failWrites = false;
            expect(new Set(h.recorded), did).toEqual(new Set(['save']));
            h.recorded = [];
            if (count(notAtOnce, productId) < 3 && next() < 0.5) {
              // The app is closed before any save lands: the disk holds the save written before the sheet, so this Buy
              // is a sheet that was left, and the start's listing gives its purchase again, as a later arrival.
              add(notAtOnce, productId);
              model.own.delete(txId);
              a = await start();
              met.closedUnsaved++;
              did += ', the disk full, then closed';
            } else {
              // The app runs on and the disk has room again: the receipt tells this purchase again and logs it.
              model.unsaved.add(txId);
              met.diskFull++;
              did += ', the disk full';
            }
          } else if (next() < 0.2) {
            // The screen that pressed Buy had gone when the store answered: it hands the purchase to its receipt.
            expect(a.actions.tellPaidLater(result.txId), did).toBe(true);
            model.handed.add(txId);
            met.screenGone++;
            did += ', its screen gone';
          }
        } else {
          add(model.made, productId);
          add(notAtOnce, productId);
          if (how < 0.6) {
            h.purchase = sheet.waits;
            expect((await buy(productId)).outcome, did).toBe('pending');
            asked.push({ txId, productId });
          } else if (how < 0.7) {
            h.purchase = (id) => (charge(id), sheet.errs());
            expect((await buy(productId)).outcome, did).toBe('unconfirmed');
          } else if (how < 0.78) {
            h.purchase = sheet.leaves;
            expect((await buy(productId)).outcome, did).toBe('cancelled');
          } else if (how < 0.85) {
            // Left, and finished later in the phone's settings.
            h.purchase = (id) => (charge(id), sheet.leaves());
            expect((await buy(productId)).outcome, did).toBe('cancelled');
          } else if (how < 0.9) {
            h.purchase = sheet.declines;
            expect((await buy(productId)).outcome, did).toBe('failed');
          } else {
            // The app is killed at the sheet, paid (how >= 0.95) or not; the next start follows.
            await killAtSheet(() => buy(productId));
            if (how >= 0.95) charge(productId);
            a = await start();
          }
        }
      } else if (roll < 0.49) {
        // The store delivers some of what is on its way, in any order.
        const now = shuffled(onTheWay).slice(0, 1 + below(2));
        onTheWay = onTheWay.filter((t) => !now.includes(t));
        h.txs.push(...now);
        deliver(shuffled(h.txs));
        did = `delivered ${now.map((t) => t.txId).join(' ')}`;
      } else if (roll < 0.55) {
        // A parent approves a purchase that was waiting.
        const one = asked.splice(below(Math.max(1, asked.length)), 1)[0];
        if (one) {
          charged.set(one.txId, one.productId);
          h.txs.push(tx(one.txId, one.productId));
          deliver(shuffled(h.txs));
          did = `approved ${one.txId}`;
        }
      } else if (roll < 0.59) {
        deliver(shuffled(h.txs));
        did = 'the listener again';
      } else if (roll < 0.61) {
        // Old history of the account arrives late (after a reinstall): dated two days before any quote of this save, and never this save's.
        h.txs.push(tx(`tx-history-${step}`, PICKS[below(PICKS.length)], T0 - 48 * HOUR));
        deliver(shuffled(h.txs));
        did = 'old history arrives';
      } else if (roll < 0.67) {
        await restart();
        did = 'a start';
      } else if (roll < 0.77) {
        const kind = next();
        const hours = kind < 0.4 ? 1 + below(3) : kind < 0.8 ? 20 + below(21) : 72 + below(49);
        vi.setSystemTime(Date.now() + hours * HOUR);
        did = `${hours} h pass`;
      } else if (roll < 0.82) {
        const unseen = a.receipts();
        if (unseen.length) {
          const receipt = unseen[below(unseen.length)];
          expect(a.actions.markPaidSeen(receipt.txId), receipt.txId).toBe(true);
          model.closed.add(receipt.txId);
          if (model.handed.has(receipt.txId)) met.handedClosed++;
          else met.loggedByReceipt++;
          did = `receipt ${receipt.txId} closed`;
        }
      } else if (roll < 0.91) {
        // Play: tickets mark the card and fill the Moon Pack.
        const g = a.game();
        model.moonPack = Math.min(a.cfg.merge.shop.moonPack.cap, model.moonPack + below(400));
        a.play({ card: { ...g.merge.card, marks: g.merge.card.marks + below(900) }, moonPack: { ...g.merge.moonPack, stones: model.moonPack } });
        did = 'play';
      } else if (roll < 0.94) {
        did = `claim ${a.actions.claimCard()}`;
      } else {
        // "Next card", half the time after the rest of the card was played.
        const g = a.game();
        if (next() < 0.5) a.play({ card: { ...g.merge.card, marks: Math.max(g.merge.card.marks, 1650 + below(200)) } });
        did = `next card ${a.actions.nextCard()}`;
      }
      check(`seed ${seed}, step ${step}: ${did}`);
    }

    // The end: the store delivers everything it charged, the game is started again, and the store lists it all once more.
    h.txs.push(...onTheWay);
    deliver(shuffled(h.txs));
    check('everything delivered');
    await restart();
    deliver(shuffled(h.txs));
    check('after the last start');
    expect([...a.ledger()].sort(), 'every purchase the store charged was given').toEqual([...charged.keys()].sort());
    met.seeds++;
  });
});
