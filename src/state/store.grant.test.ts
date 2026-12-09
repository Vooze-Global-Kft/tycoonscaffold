/// <reference types="node" />
/**
 * The shared shop seams of yard-stage2.md 2.15.4, 2.15.5 and 9.1 (`store-shared`), as RULING2 section 15
 * amends them (`store-fix`), mode-agnostic: a test double of a mode that follows section 15 to the letter
 * as 15.12 closes it (quotes with their `known` ids, `askedMs` and a state, OPEN or WAITING; a ledger by
 * id; an own result to its own quote; a later arrival to the OLDEST standing quote whose `known` lacks
 * it, oldest being the list's order, never atMs; a new Buy withdraws no older quote; at most 3 quotes of
 * a product stand; 24 hours of WAITING on the device's clock refuse a new Buy, a clock earlier than the
 * quote's atMs counting as elapsed; a quote still standing after a fresh listing whose store request
 * time is at least 72 hours after its askedMs is withdrawn), on Pizza Empire's data with two products the
 * mode grants and a look added in memory. Every case of the route runs once for each kind of that family
 * (`hoursOfIncome`, `quoted`: market-round2.md 1.2; the helper `eachKind`). The real store runs under node
 * with the native services replaced by stand-ins whose purchase, listing and listener each test drives.
 *
 * Shown here: granted exactly once by id; no clock decides a grant; the purchase read through the
 * listing returned with it; a quote never granted with an id it knew; arrivals held while a sheet is
 * open and replayed after; a withdraw names its quote; a store error that may follow a charge keeps the
 * quote; a look waiting for approval says so and appears when approved; the check at start reads a
 * fresh listing and runs once more after the listener; one subscription per JS context; the quote on
 * disk before the sheet; the games and modes without the seams as before; initOn and the age band.
 * The block "after the attack" holds store-attack-money's six tests (A1 to A3, B1 to B3), moved here;
 * the block "after the confirmation" holds ruling 15.12's cases (A to E).
 * The last blocks hold market-round2.md 1.2's: the purchase service may not hold the game back. On the
 * grant route the start has one limit for the remote config, iap.init() and the first listing together,
 * iap.owned() is asked and not waited for, and the listing read at Buy has a limit of its own; a late
 * answer is handed over by the listener's path and grants once. These run on a faked clock (setTimeout
 * too), driven by the test; a game without the route waits exactly as it did.
 * After the review of market-round2.md's round: Restore answers how many purchases came back also when
 * the store reports them to the listener before restore() answers; a return to the foreground that
 * starts a new session reads a fresh listing once, a shorter return none; a game without the route
 * restores and returns exactly as it did.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import pizza from '../../games/pizza-empire/game.json';
import type { EngineMode, ProductArrival, ProductListing } from '../engine/mode';
import type { GameState } from '../engine/types';
import type { PurchaseResult, StoreListing, StoreTransaction } from '../services/iap';
import type { QuoteOutcome } from './store';

/** The kinds of product a mode grants by quote (src/engine/meta.ts isModeGranted). */
const KINDS = ['hoursOfIncome', 'quoted'] as const;
type Kind = (typeof KINDS)[number];
/** The kind of the two packs the booted game lists (set by `eachKind`; the first kind elsewhere). */
let KIND: Kind = 'hoursOfIncome';
const PACK = { id: 'test_pack2', title: 'Test pack', value: 2, fallbackPrice: '$1.99' };
const PACK5 = { id: 'test_pack5', title: 'Test pack 5', value: 5, fallbackPrice: '$4.99' };
const LOOK = { id: 'test_look', title: 'Test look', kind: 'cosmetic', value: 1, fallbackPrice: '$1.99' };
/** What boot adds to Pizza Empire's product list: the two packs (of `kinds`, by default both of KIND) and the look. */
const listed = (kinds: readonly [Kind, Kind] = [KIND, KIND]) => [{ ...PACK, kind: kinds[0] }, { ...PACK5, kind: kinds[1] }, LOOK];

const h = vi.hoisted(() => ({
  storage: new Map<string, string>(),
  /** The game data the mocked active game hands over (rewritten per test). */
  raw: null as unknown,
  purchase: null as null | ((id: string) => Promise<PurchaseResult | boolean>),
  purchases: [] as string[],
  /** What the store's listing shows (every call of listing()). */
  txs: [] as StoreTransaction[],
  fresh: true,
  /** The store's own clock in the listings it answers: null = the device's (Date.now()); 'none' = unreadable (requestMs null). */
  storeAt: null as null | number | 'none',
  /** listing() answers null (the store cannot be asked). */
  unreachable: false,
  /** Awaited inside listing() before it reads `txs` (the n-th call), so a test can decide when a read answers. */
  gate: null as null | ((n: number) => Promise<void>),
  /** Awaited before the save is read from storage; null: at once. */
  loadGate: null as null | (() => Promise<void>),
  /** Awaited inside init() and inside owned() before they answer; null: at once. */
  initGate: null as null | (() => Promise<void>),
  ownedGate: null as null | (() => Promise<void>),
  /** The remote config's answer (and when it comes); null: no override, at once. */
  config: null as null | (() => Promise<Record<string, number>>),
  live: false,
  owned: [] as string[],
  listeners: [] as ((l: StoreListing) => void)[],
  restoreIds: [] as string[],
  /** Run inside restore() before it answers: a store that reports the restored account to its listener first. */
  restoring: null as null | (() => void),
  calls: { listing: 0, onTransactions: 0, unsubscribed: 0, init: 0, iapInit: 0, owned: 0, setAudience: [] as unknown[] },
  /** What the start asked of the services, in the order it asked. */
  asked: [] as string[],
  /** Where the store recorded an error (crash.record's context). */
  recorded: [] as string[],
  lastFailure: null as null | 'failed' | 'unavailable',
  played: [] as string[],
  failWrites: false,
}));

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => {
      if (h.loadGate) await h.loadGate();
      return h.storage.get(k) ?? null;
    },
    setItem: async (k: string, v: string) => {
      if (h.failWrites) throw new Error('disk full');
      h.storage.set(k, v);
    },
    removeItem: async (k: string) => void h.storage.delete(k),
  },
}));
// A getter: the factory's object outlives vi.resetModules, and each boot reads the data its test set.
vi.mock('../generated/activeGame', () => ({
  ACTIVE_GAME_ID: 'pizza-empire',
  get rawGame() {
    return h.raw;
  },
  fxTable: {},
  gameAssets: {},
  gameSounds: {},
  displayFontMetrics: null,
}));
vi.mock('../services/fx', () => ({ fx: { play: (k: string) => void h.played.push(k) } }));
vi.mock('../services/ads', () => ({
  ads: {
    showRewarded: async () => true,
    maybeShowInterstitial: () => {},
    init: () => void h.calls.init++,
    setAudience: (a: unknown) => void h.calls.setAudience.push(a),
    interstitials: true,
  },
}));
vi.mock('../services/firebase', () => ({
  analytics: { log: () => {} },
  crash: { record: (_e: unknown, where?: string) => void h.recorded.push(String(where)) },
  fetchRemoteOverrides: async () => {
    h.asked.push('config');
    return h.config ? h.config() : {};
  },
}));
vi.mock('../services/iap', () => ({
  iap: {
    init: async () => {
      h.calls.iapInit++;
      h.asked.push('init');
      if (h.initGate) await h.initGate();
    },
    owned: async () => {
      h.calls.owned++;
      h.asked.push('owned');
      if (h.ownedGate) await h.ownedGate();
      return h.owned;
    },
    get live() {
      return h.live;
    },
    get lastFailure() {
      return h.lastFailure;
    },
    purchase: async (p: { id: string }) => {
      h.purchases.push(p.id);
      h.lastFailure = null;
      return h.purchase ? h.purchase(p.id) : { ok: false };
    },
    restore: async () => {
      h.restoring?.();
      return h.restoreIds;
    },
    listing: async () => {
      const n = ++h.calls.listing;
      h.asked.push('listing');
      if (h.gate) await h.gate(n);
      return h.unreachable ? null : { txs: [...h.txs], fresh: h.fresh, requestMs: storeNow() };
    },
    onTransactions: (fn: (l: StoreListing) => void) => {
      h.calls.onTransactions++;
      h.listeners.push(fn);
      return () => {
        h.calls.unsubscribed++;
        h.listeners = h.listeners.filter((l) => l !== fn);
      };
    },
  },
}));
vi.mock('../services/region', () => ({ detectRegion: async () => null }));
/** The store's request time of an answer it gives now. */
function storeNow(): number | null {
  return h.storeAt === 'none' ? null : (h.storeAt ?? Date.now());
}

/** The double's own record in the save (RULING2 15.12: the contract's `{id, product, S, atMs, askedMs, known, state}`). */
interface Quote {
  id: string;
  product: string;
  S: number;
  atMs: number;
  askedMs: number;
  known: string[];
  state: 'open' | 'waiting';
}
interface Shop {
  createdMs: number;
  pending: Quote[];
  ledger: { txId: string; product: string; S: number; atMs: number; purchasedMs: number | null }[];
}
type WithShop = GameState & { shop: Shop };
const shopOf = (g: GameState) => (g as WithShop).shop;
const withShop = (g: GameState, shop: Shop) => ({ ...g, shop }) as GameState;

const S_OF: Record<string, number> = { [PACK.id]: 7_200, [PACK5.id]: 18_000 };
const S_QUOTE = S_OF[PACK.id];
/** The rated income moves: a quote made later is worth `rate` times as much (S is frozen in each quote). */
let rate = 1;
/** iap.maxStanding (15.12 b). */
const MAX_STANDING = 3;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const T0 = Date.UTC(2026, 10, 26, 12, 0, 0);
const WITHDRAW: readonly QuoteOutcome[] = ['cancelled', 'declined', 'unavailable', 'unsaved'];

/** The double's grant: section 15.5 to the letter; oldest is the list's order, never atMs (15.12 d). */
function grant(s: GameState, a: ProductArrival): GameState {
  const shop = shopOf(s);
  if (shop.ledger.some((l) => l.txId === a.txId)) return s;
  const q = a.own
    ? shop.pending.find((p) => p.product === a.productId && p.atMs === a.own!.atMs && !p.known.includes(a.txId))
    : shop.pending.find((p) => p.product === a.productId && !p.known.includes(a.txId));
  if (!q) return s;
  return withShop({ ...s, cash: s.cash + q.S }, {
    ...shop,
    pending: shop.pending.filter((p) => p !== q),
    ledger: [...shop.ledger, { txId: a.txId, product: a.productId, S: q.S, atMs: q.atMs, purchasedMs: a.purchasedMs }],
  });
}

/**
 * The double's withdrawal (15.11 b, 15.12 a): after a FRESH listing has been routed, every quote still
 * standing whose askedMs is at least 72 hours before the listing's requestMs (the store's clock) goes.
 * The device's clock (`now`) is never read; a listing without a request time withdraws nothing.
 */
function sweep(s: GameState, l: ProductListing, _now: number): GameState {
  const at = l.requestMs;
  if (!l.fresh || at == null) return s;
  const shop = shopOf(s);
  const keep = shop.pending.filter((q) => at - q.askedMs < 72 * HOUR);
  return keep.length === shop.pending.length ? s : withShop(s, { ...shop, pending: keep });
}

/** A test double of a mode that earns nothing and sells by section 15. */
function doubleMode(seams: Partial<EngineMode> = {}, withGrant = true): EngineMode {
  const mode: EngineMode = {
    id: 'sim',
    saveTag: 'grant1',
    create: (_c, b) => ({ ...b, shop: { createdMs: b.lastSavedAt, pending: [], ledger: [] } }) as GameState,
    reconcile: (_c, b, raw) => {
      const r = (raw as { shop?: Shop }).shop;
      return { ...b, shop: r ? { createdMs: r.createdMs, pending: [...r.pending], ledger: [...r.ledger] } : shopOf(b) } as GameState;
    },
    tick: (_c, s) => s,
    income: () => 0,
    activeIncome: () => 0,
    offline: (_c, s) => ({ seconds: 0, earnings: 0, game: s }),
    prestige: (_c, s) => s,
    ...seams,
  };
  if (withGrant) {
    mode.grantProduct = (_c, s, a) => grant(s, a);
    mode.afterListing = (_c, s, l, now) => sweep(s, l, now);
  }
  return mode;
}

/**
 * The double's quote (15.3, 15.6, 15.12 b, c): refused while MAX_STANDING quotes of the product stand, and
 * for 24 hours of the device's clock while a WAITING one stands (a clock earlier than its atMs counts as
 * elapsed); an older OPEN quote is never withdrawn (it keeps standing). Appended: the list's order is the
 * order quotes were made in.
 */
const quoteOf = (product: string) => (_c: unknown, g: GameState, now: number, known: readonly string[], askedMs: number) => {
  const shop = shopOf(g);
  const mine = shop.pending.filter((p) => p.product === product);
  if (mine.length >= MAX_STANDING) return g;
  if (mine.some((p) => p.state === 'waiting' && now >= p.atMs && now - p.atMs < DAY)) return g;
  const q: Quote = { id: `${product}:${now}`, product, S: S_OF[product] * rate, atMs: now, askedMs, known: [...known], state: 'open' };
  return withShop(g, { ...shop, pending: [...shop.pending, q] });
};
const quote = quoteOf(PACK.id);
const settled: [QuoteOutcome, string, number][] = [];
/** The double's settle: names its quote; withdraws on the outcomes that prove nothing was charged, else WAITING. */
const settle = (_c: unknown, g: GameState, outcome: QuoteOutcome, q: { product: string; atMs: number }) => {
  settled.push([outcome, q.product, q.atMs]);
  const shop = shopOf(g);
  const mine = shop.pending.find((p) => p.product === q.product && p.atMs === q.atMs);
  if (!mine) return g;
  const pending = WITHDRAW.includes(outcome) ? shop.pending.filter((p) => p !== mine) : shop.pending.map((p) => (p === mine ? { ...p, state: 'waiting' as const } : p));
  return withShop(g, { ...shop, pending });
};

const KEY = 'save:pizza-empire:grant1';
const onDisk = () => JSON.parse(h.storage.get(KEY)!) as WithShop;
const flush = () => new Promise((r) => setTimeout(r, 0));
const tx = (txId: string, productId = PACK.id, purchasedMs: number | null = Date.now()): StoreTransaction => ({ productId, txId, purchasedMs });
/** A paid sheet: the store's listing returned with it (the ids every later listing uses). */
const paid = (listed: StoreTransaction[], txId = 'GPA.result'): PurchaseResult => ({ ok: true, txId, purchasedMs: Date.now(), listed, requestMs: storeNow() });
/** The listener reports the account's listing (never fresh). */
const deliver = (txs: StoreTransaction[]) => [...h.listeners].forEach((l) => l({ txs, fresh: false, requestMs: storeNow() }));
const banners = (useGame: { getState(): { celebrations: { title: string; subtitle: string }[] } }) => useGame.getState().celebrations.map((c) => `${c.title}: ${c.subtitle}`);

interface BootOptions {
  pack?: boolean;
  initOn?: 'boot' | 'firstOffer';
  /** The kinds of the two packs, when they differ from KIND. */
  kinds?: readonly [Kind, Kind];
}

/** A fresh store module with `mode` installed on the given data, not booted yet (the save, if any, is in storage). */
async function fresh(mode: EngineMode | null, opts: BootOptions = {}) {
  vi.resetModules();
  const raw = JSON.parse(JSON.stringify(pizza));
  if (opts.pack !== false) raw.monetization.iap.products.push(...listed(opts.kinds));
  if (opts.initOn) raw.monetization.ads.initOn = opts.initOn;
  h.raw = raw;
  const { installEngineMode } = await import('../engine/mode');
  installEngineMode(mode);
  const store = await import('./store');
  store.useGame.setState({ hydrated: false, offline: null });
  return store;
}

/** A fresh store module booted with `mode` on the given data, from the save in storage (if any). */
async function boot(mode: EngineMode | null, opts: BootOptions = {}) {
  const { useGame } = await fresh(mode, opts);
  await useGame.getState().boot();
  await flush(); // the listing read once more after the listener is subscribed
  const p = (id: string) => useGame.getState().cfg.monetization.iap.products.find((x) => x.id === id)!;
  return { useGame, product: p(PACK.id), p };
}

/** Every timer faked from here on (the file's other cases fake only the date): the test moves the clock itself. */
const fakeClock = () => vi.useFakeTimers({ now: Date.now(), toFake: ['Date', 'setTimeout', 'clearTimeout'] });
/** Lets everything that is due run (promise callbacks, timers of 0 ms) without moving the faked clock. */
const due = () => vi.advanceTimersByTimeAsync(0);
/** The faked clock moved on by `ms`, with everything that falls due on the way. */
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
/** A promise a test answers when it chooses. */
function gated<T = void>() {
  let answer!: (v: T) => void;
  const wait = new Promise<T>((r) => (answer = r));
  return { wait, answer };
}
const never = <T = void>() => new Promise<T>(() => {});

/**
 * A fresh store module whose boot is started on a faked clock and NOT awaited: the caller moves the clock.
 * `started()` says whether the game is on screen (hydrated; a start that failed throws its error here);
 * `firstFrame()` is the game of the first state the store took with it on screen (what the first frame
 * draws), null until then; `t0` is the faked clock when the start began.
 */
async function start(mode: EngineMode | null, opts: BootOptions = {}) {
  const store = await fresh(mode, opts);
  const { useGame } = store;
  fakeClock();
  const t0 = Date.now();
  let firstFrame: GameState | null = null;
  useGame.subscribe((s) => {
    if (s.hydrated && !firstFrame) firstFrame = s.game;
  });
  let failure: unknown = null;
  void useGame
    .getState()
    .boot()
    .catch((e) => void (failure = e ?? new Error('the start failed')));
  const started = () => {
    if (failure) throw failure;
    return useGame.getState().hydrated;
  };
  const p = (id: string) => useGame.getState().cfg.monetization.iap.products.find((x) => x.id === id)!;
  return { store, useGame, t0, p, started, firstFrame: () => firstFrame };
}

/** Buy, then the app is killed while the store's sheet is open: the disk as the kill left it. */
async function killAtSheet(useGame: Awaited<ReturnType<typeof boot>>['useGame'], product: Parameters<ReturnType<Awaited<ReturnType<typeof boot>>['useGame']['getState']>['buyQuoted']>[0], q = quote) {
  let atSheet = '';
  h.purchase = () => {
    atSheet = h.storage.get(KEY)!;
    return new Promise(() => {}); // never answers: the kill
  };
  void useGame.getState().buyQuoted(product, q, settle);
  await vi.waitFor(() => expect(atSheet).not.toBe(''));
  h.storage.set(KEY, atSheet);
}

beforeEach(() => {
  vi.useFakeTimers({ now: T0, toFake: ['Date'] });
  KIND = 'hoursOfIncome';
  h.storage.clear();
  h.purchase = null;
  h.purchases = [];
  h.txs = [];
  h.fresh = true;
  h.storeAt = null;
  rate = 1;
  h.unreachable = false;
  h.gate = null;
  h.loadGate = null;
  h.initGate = null;
  h.ownedGate = null;
  h.config = null;
  h.live = false;
  h.owned = [];
  h.listeners = [];
  h.restoreIds = [];
  h.restoring = null;
  h.calls = { listing: 0, onTransactions: 0, unsubscribed: 0, init: 0, iapInit: 0, owned: 0, setAudience: [] };
  h.asked = [];
  h.recorded = [];
  h.lastFailure = null;
  h.played = [];
  h.failWrites = false;
  settled.length = 0;
  delete (globalThis as Record<string, unknown>).__itfStoreTxUnsubscribe;
});

afterEach(async () => {
  vi.useRealTimers();
  (await import('../engine/mode')).installEngineMode(null);
});

/**
 * A block of cases that runs once for each kind a mode grants by quote: the two packs of the booted game
 * are of that kind (the title ends with it). The route is the same for both; nothing below tells them apart.
 */
const eachKind = (title: string, cases: () => void) =>
  describe.each(KINDS)(`${title} [%s]`, (kind) => {
    beforeEach(() => {
      KIND = kind;
    });
    cases();
  });

eachKind('a product its mode grants is granted exactly once by id', () => {
  it('the purchase grants at the saved quote; the listener and the next start list it again and nothing more is granted', async () => {
    const { useGame, product } = await boot(doubleMode());
    const cash0 = useGame.getState().game.cash;
    h.purchase = async () => paid([tx('tx-1')]);
    expect(await useGame.getState().buyQuoted(product, quote, settle)).toBe('granted');
    expect(useGame.getState().game.cash).toBe(cash0 + S_QUOTE);
    expect(shopOf(useGame.getState().game).ledger.map((l) => l.txId)).toEqual(['tx-1']);
    expect(shopOf(onDisk()).ledger.map((l) => l.txId), 'the grant is saved').toEqual(['tx-1']);
    deliver([tx('tx-1')]);
    expect(useGame.getState().game.cash).toBe(cash0 + S_QUOTE);
    h.txs = [tx('tx-1')];
    const again = await boot(doubleMode());
    expect(again.useGame.getState().game.cash).toBe(cash0 + S_QUOTE);
    expect(shopOf(again.useGame.getState().game).ledger).toHaveLength(1);
  });

  it("the sheet's own result is the id the purchase's listing shows new against the quote's known, whatever id the result itself carries", async () => {
    const { useGame, product } = await boot(doubleMode());
    h.txs = [tx('o1_old')];
    h.purchase = async () => paid([tx('o1_old'), tx('o1_new')], 'GPA.9999');
    expect(await useGame.getState().buyQuoted(product, quote, settle)).toBe('granted');
    expect(shopOf(useGame.getState().game).ledger.map((l) => l.txId)).toEqual(['o1_new']);
  });

  it('a second Buy while the first is on the sheet is refused, and no second sheet opens', async () => {
    const { useGame, product } = await boot(doubleMode());
    let release: (r: PurchaseResult) => void = () => {};
    h.purchase = () => new Promise((r) => (release = r));
    const first = useGame.getState().buyQuoted(product, quote, settle);
    await vi.waitFor(() => expect(h.purchases).toHaveLength(1));
    expect(await useGame.getState().buyQuoted(product, quote, settle)).toBe('refused');
    release(paid([tx('tx-2')]));
    expect(await first).toBe('granted');
    expect(h.purchases).toHaveLength(1);
  });
});

eachKind('the quote, the save and the sheet (B6, 15.3, 15.4)', () => {
  it("the quote is on disk before the store's sheet opens, with the product's known ids", async () => {
    const { useGame, product } = await boot(doubleMode());
    h.txs = [tx('old-1'), tx('look-1', LOOK.id)];
    let seen: Shop | null = null;
    h.purchase = async () => {
      seen = shopOf(onDisk());
      return { ok: false };
    };
    await useGame.getState().buyQuoted(product, quote, settle);
    expect(seen).not.toBeNull();
    expect(seen!.pending).toEqual([{ id: `${PACK.id}:${T0}`, product: PACK.id, S: S_QUOTE, atMs: T0, askedMs: T0, known: ['old-1'], state: 'open' }]);
  });

  it('a real store that cannot be asked opens no sheet and makes no quote ("Nothing was charged")', async () => {
    const { useGame, product } = await boot(doubleMode());
    h.live = true;
    h.unreachable = true;
    expect(await useGame.getState().buyQuoted(product, quote, settle)).toBe('failed');
    expect(h.purchases).toEqual([]);
    expect(shopOf(useGame.getState().game).pending).toEqual([]);
    expect(banners(useGame)).toEqual(['Store not reachable: The store cannot be reached. Nothing was charged.']);
  });

  it('the simulated store (Expo Go: listing null, not live) still sells, with known empty', async () => {
    const { useGame, product } = await boot(doubleMode());
    h.unreachable = true;
    h.purchase = async () => paid([tx('sim:test_pack2:1:1')], 'sim:test_pack2:1:1');
    expect(await useGame.getState().buyQuoted(product, quote, settle)).toBe('granted');
  });

  it('a save that cannot be written opens no sheet and takes that quote back', async () => {
    const { useGame, product } = await boot(doubleMode());
    h.failWrites = true;
    expect(await useGame.getState().buyQuoted(product, quote, settle)).toBe('unsaved');
    expect(h.purchases).toEqual([]);
    expect(settled).toEqual([['unsaved', PACK.id, T0]]);
    expect(shopOf(useGame.getState().game).pending).toEqual([]);
  });

  it('a quote the mode refuses opens no sheet', async () => {
    const { useGame, product } = await boot(doubleMode());
    const refuse = (_c: unknown, g: GameState) => g;
    expect(await useGame.getState().buyQuoted(product, refuse, settle)).toBe('refused');
    expect(h.purchases).toEqual([]);
  });

  it('cancelled, refused by the store, or unavailable: the quote is withdrawn, nothing granted, and only these say "Nothing was charged"', async () => {
    const { useGame, product } = await boot(doubleMode());
    const cash0 = useGame.getState().game.cash;
    h.purchase = async () => ({ ok: false });
    expect(await useGame.getState().buyQuoted(product, quote, settle)).toBe('cancelled');
    expect(shopOf(useGame.getState().game).pending).toEqual([]);
    expect(shopOf(onDisk()).pending, 'the withdrawal is saved').toEqual([]);
    expect(banners(useGame), 'a cancel says nothing').toEqual([]);
    h.purchase = async () => ((h.lastFailure = 'failed'), { ok: false }); // PURCHASE_NOT_ALLOWED and the like
    expect(await useGame.getState().buyQuoted(product, quote, settle)).toBe('failed');
    h.purchase = async () => ((h.lastFailure = 'unavailable'), { ok: false });
    expect(await useGame.getState().buyQuoted(product, quote, settle)).toBe('failed');
    expect(settled.map((x) => x[0])).toEqual(['cancelled', 'declined', 'unavailable']);
    expect(shopOf(useGame.getState().game).pending).toEqual([]);
    expect(banners(useGame).every((b) => b.includes('Nothing was charged'))).toBe(true);
    expect(useGame.getState().game.cash).toBe(cash0);
  });

  it('the plain purchase action never opens a sheet for a product its mode grants', async () => {
    const { useGame, product } = await boot(doubleMode());
    expect(await useGame.getState().purchase(product)).toBe(false);
    expect(h.purchases).toEqual([]);
  });
});

eachKind('approval later, kills, other saves, old quotes (15.5, 15.6)', () => {
  it('a pending purchase keeps its quote WAITING and, approved hours later, reaches it at the frozen S', async () => {
    const { useGame, product } = await boot(doubleMode());
    const cash0 = useGame.getState().game.cash;
    h.purchase = async () => ({ ok: false, pending: true });
    expect(await useGame.getState().buyQuoted(product, quote, settle)).toBe('pending');
    expect(settled).toEqual([['pending', PACK.id, T0]]);
    expect(shopOf(onDisk()).pending.map((q) => q.state)).toEqual(['waiting']);
    expect(banners(useGame)).toEqual(['Waiting for approval: The purchase arrives here once it is approved.']);
    // A second Buy within 24 hours: the mode refuses it, no sheet.
    vi.setSystemTime(T0 + 23 * HOUR);
    expect(await useGame.getState().buyQuoted(product, quote, settle)).toBe('refused');
    expect(h.purchases).toHaveLength(1);
    deliver([tx('tx-late')]);
    const g = useGame.getState().game;
    expect(g.cash, 'the frozen quote, however late').toBe(cash0 + S_QUOTE);
    expect(shopOf(g).ledger.map((l) => [l.txId, l.S, l.atMs])).toEqual([['tx-late', S_QUOTE, T0]]);
    expect(shopOf(onDisk()).ledger, 'saved at once').toHaveLength(1);
  });

  it('after 24 hours of WAITING a new Buy gets its own quote; an approval arriving while its sheet is open is held, and both land on the right quote', async () => {
    const { useGame, product } = await boot(doubleMode());
    const cash0 = useGame.getState().game.cash;
    h.purchase = async () => ({ ok: false, pending: true });
    await useGame.getState().buyQuoted(product, quote, settle);
    vi.setSystemTime(T0 + 25 * HOUR);
    h.purchase = async () => {
      deliver([tx('tx-approved')]); // the first one's approval, while the second sheet is open
      expect(useGame.getState().game.cash, 'held while the sheet is open').toBe(cash0);
      return paid([tx('tx-approved'), tx('tx-new')], 'tx-new');
    };
    expect(await useGame.getState().buyQuoted(product, quote, settle)).toBe('granted');
    const shop = shopOf(useGame.getState().game);
    expect(shop.ledger.map((l) => [l.txId, l.atMs])).toEqual([
      ['tx-new', T0 + 25 * HOUR],
      ['tx-approved', T0],
    ]);
    expect(shop.pending).toEqual([]);
    expect(useGame.getState().game.cash).toBe(cash0 + 2 * S_QUOTE);
  });

  it('killed between the sheet and the grant, or between the grant and the save: the next start grants it once', async () => {
    const { useGame, product } = await boot(doubleMode());
    const cash0 = useGame.getState().game.cash;
    let atSheet = '';
    h.purchase = async () => {
      atSheet = h.storage.get(KEY)!;
      return paid([tx('tx-kill')]);
    };
    await useGame.getState().buyQuoted(product, quote, settle);
    h.storage.set(KEY, atSheet);
    h.txs = [tx('tx-kill')];
    const next = await boot(doubleMode());
    expect(next.useGame.getState().game.cash).toBe(cash0 + S_QUOTE);
    expect(shopOf(next.useGame.getState().game).ledger.map((l) => l.txId)).toEqual(['tx-kill']);
    await next.useGame.getState().save();
    const third = await boot(doubleMode());
    expect(third.useGame.getState().game.cash).toBe(cash0 + S_QUOTE);
  });

  it('a transaction with no standing quote, or one the quote already knew, is not granted (another save)', async () => {
    const { useGame, product } = await boot(doubleMode());
    const cash0 = useGame.getState().game.cash;
    deliver([tx('tx-elsewhere')]);
    expect(useGame.getState().game.cash, 'no quote').toBe(cash0);
    h.txs = [tx('tx-before')];
    await killAtSheet(useGame, product);
    const next = await boot(doubleMode());
    expect(next.useGame.getState().game.cash, 'the quote knew it').toBe(cash0);
    expect(shopOf(next.useGame.getState().game).pending.map((q) => q.known)).toEqual([['tx-before']]);
  });

  it("a fresh listing whose store time is 72 hours after a standing quote's askedMs withdraws it; the listener (not fresh) and a younger quote never", async () => {
    const { useGame, product } = await boot(doubleMode());
    h.purchase = async () => ({ ok: false, pending: true });
    await useGame.getState().buyQuoted(product, quote, settle);
    vi.setSystemTime(T0 + 71 * HOUR);
    await boot(doubleMode());
    expect(shopOf(onDisk()).pending, '71 hours: stands').toHaveLength(1);
    vi.setSystemTime(T0 + 73 * HOUR);
    const late = await boot(doubleMode({}, true));
    deliver([]);
    expect(shopOf(late.useGame.getState().game).pending, 'fresh listing at start, 73 hours: withdrawn').toEqual([]);
    // The same from the listener alone stands.
    h.storage.clear();
    vi.setSystemTime(T0);
    const again = await boot(doubleMode());
    await again.useGame.getState().buyQuoted(again.product, quote, settle);
    vi.setSystemTime(T0 + 80 * HOUR);
    deliver([]);
    expect(shopOf(again.useGame.getState().game).pending, 'the listener is not fresh').toHaveLength(1);
  });

  it('a restore on a new device restores the non-consumables as today and never a consumable', async () => {
    const { useGame } = await boot(doubleMode());
    h.restoreIds = ['pizza_express_pass', PACK.id, 'pizza_gems_100'];
    const gems0 = useGame.getState().game.gems;
    expect(await useGame.getState().restorePurchases()).toBe(1);
    const g = useGame.getState().game;
    expect(g.entitlements.products).toEqual(['pizza_express_pass']);
    expect(g.entitlements.skipRewarded).toBe(true);
    expect(g.gems).toBe(gems0);
    expect(shopOf(g).ledger).toEqual([]);
  });

  it('a restore whose store reports the account to the listener before restore() answers still answers how many purchases came back', async () => {
    const { useGame } = await boot(doubleMode());
    h.restoreIds = ['pizza_express_pass', LOOK.id, PACK.id, 'pizza_gems_100'];
    // The store caches the restored account, which notifies its listener, and only then answers the call.
    h.restoring = () => deliver([tx('tx-pass', 'pizza_express_pass', T0 - 9 * DAY), tx('tx-look', LOOK.id, T0 - 8 * DAY), tx('tx-old-pack', PACK.id, T0 - 7 * DAY)]);
    const before = useGame.getState().game;
    expect(await useGame.getState().restorePurchases(), 'two purchases came back, whoever applied them').toBe(2);
    const g = useGame.getState().game;
    expect(g.entitlements.products, 'each applied once').toEqual(['pizza_express_pass', LOOK.id]);
    expect([g.gems, g.cash, shopOf(g).ledger], 'never a consumable').toEqual([before.gems, before.cash, []]);
    await flush();
    expect(onDisk().entitlements.products, 'saved').toEqual(['pizza_express_pass', LOOK.id]);
    // Asked again, the same answer of the store restores nothing more.
    expect(await useGame.getState().restorePurchases(), 'all of it was owned when Restore was pressed').toBe(0);
    expect(useGame.getState().game.entitlements.products).toEqual(['pizza_express_pass', LOOK.id]);
  });

  it('that answer counts only what was not owned when Restore was pressed, each product once, whether the listener or the restore applied it', async () => {
    const { useGame, p } = await boot(doubleMode());
    h.purchase = async () => true;
    expect(await useGame.getState().purchase(p(LOOK.id)), 'the look is bought on this phone').toBe(true);
    // The listener reports the look (owned) and the pass (new); restore() names them and a third the listener did not report, one of them twice.
    h.restoreIds = [LOOK.id, 'pizza_express_pass', 'pizza_express_pass', 'pizza_no_ads', 'pizza_no_ads', 'no_such_product'];
    h.restoring = () => deliver([tx('tx-look', LOOK.id, T0 - 8 * DAY), tx('tx-pass', 'pizza_express_pass', T0 - 9 * DAY)]);
    expect(await useGame.getState().restorePurchases(), 'the pass (by the listener) and No ads (by the restore): not the look').toBe(2);
    expect(useGame.getState().game.entitlements.products).toEqual([LOOK.id, 'pizza_express_pass', 'pizza_no_ads']);
    // A listener that reports nothing while the store is asked: the restore applies and counts, as it always did.
    h.restoreIds = [LOOK.id, 'pizza_x2', 'pizza_express_pass'];
    h.restoring = () => deliver([]);
    expect(await useGame.getState().restorePurchases()).toBe(1);
    expect(useGame.getState().game.entitlements.products).toEqual([LOOK.id, 'pizza_express_pass', 'pizza_no_ads', 'pizza_x2']);
  });
});

eachKind('the check at start and the listener (15.8)', () => {
  it("the check reads a fresh listing (an answer within the start's limit is applied before the first frame, a later one is routed when it arrives) and once more after the listener is subscribed", async () => {
    await boot(doubleMode());
    expect(h.calls.listing).toBe(2);
    expect(h.calls.onTransactions).toBe(1);
  });

  it('an approval that lands between the check and the subscription is granted by the second read', async () => {
    const { useGame, product } = await boot(doubleMode());
    const cash0 = useGame.getState().game.cash;
    h.purchase = async () => ({ ok: false, pending: true });
    await useGame.getState().buyQuoted(product, quote, settle);
    vi.resetModules();
    const raw = JSON.parse(JSON.stringify(pizza));
    raw.monetization.iap.products.push(...listed());
    h.raw = raw;
    (await import('../engine/mode')).installEngineMode(doubleMode());
    const { useGame: g2 } = await import('./store');
    let open: () => void = () => {};
    const second = new Promise<void>((r) => (open = r));
    const before = h.calls.listing;
    h.gate = (n) => (n === before + 2 ? second : Promise.resolve());
    g2.setState({ hydrated: false, offline: null });
    await g2.getState().boot(); // the check ran with an empty listing
    expect(g2.getState().game.cash).toBe(cash0);
    h.txs = [tx('tx-gap')]; // approved now, before the second read answers
    open();
    await flush();
    expect(g2.getState().game.cash).toBe(cash0 + S_QUOTE);
  });

  it('a store made again (a development reload) removes the earlier subscription: one per JS context', async () => {
    await boot(doubleMode());
    expect(h.listeners).toHaveLength(1);
    await boot(doubleMode());
    expect(h.calls.unsubscribed).toBe(1);
    expect(h.listeners).toHaveLength(1);
  });

  it('a return to the foreground that starts a new session reads a fresh listing once and hands it over; a return within the session reads none', async () => {
    const { useGame, product } = await boot(doubleMode());
    const cash0 = useGame.getState().game.cash;
    h.purchase = async () => ({ ok: false, pending: true });
    expect(await useGame.getState().buyQuoted(product, quote, settle)).toBe('pending');
    const sessions = useGame.getState().game.stats.sessions;
    let read = h.calls.listing;
    // A video, the app switcher: thirty minutes or less away is the same session, and the store is not asked.
    vi.setSystemTime(T0 + HOUR);
    await useGame.getState().pause();
    h.txs = [tx('tx-approved')];
    vi.setSystemTime(T0 + HOUR + 30 * 60_000);
    useGame.getState().resume();
    await flush();
    expect([useGame.getState().game.stats.sessions, h.calls.listing, useGame.getState().game.cash], 'thirty minutes away').toEqual([sessions, read, cash0]);
    // Longer away: a new session. The listing is read once, and the approval that landed meanwhile is granted by it.
    await useGame.getState().pause();
    vi.setSystemTime(T0 + 2 * HOUR + 60_000);
    useGame.getState().resume();
    expect(h.calls.listing, 'asked by the resume itself').toBe(read + 1);
    await flush();
    expect([useGame.getState().game.stats.sessions, h.calls.listing, useGame.getState().game.cash], 'a new session').toEqual([sessions + 1, read + 1, cash0 + S_QUOTE]);
    expect(shopOf(onDisk()).ledger.map((l) => l.txId), 'saved').toEqual(['tx-approved']);
    expect(h.played).toEqual(['ui_denied', 'purchase_success']);
    // The listing is a fresh one: a quote 72 store hours old by it is withdrawn with no Buy and no restart (the listener alone never does that).
    vi.setSystemTime(T0 + 3 * HOUR);
    expect(await useGame.getState().buyQuoted(product, quote, settle)).toBe('pending');
    vi.setSystemTime(T0 + 76 * HOUR);
    deliver([]);
    expect(shopOf(useGame.getState().game).pending, 'the listener is not fresh').toHaveLength(1);
    read = h.calls.listing;
    await useGame.getState().pause();
    vi.setSystemTime(T0 + 77 * HOUR);
    useGame.getState().resume();
    await flush();
    expect(h.calls.listing).toBe(read + 1);
    expect(shopOf(useGame.getState().game).pending, 'the fresh listing of the new session').toEqual([]);
    expect(shopOf(onDisk()).pending, 'saved').toEqual([]);
    expect(h.recorded).toEqual([]);
  });

  it('that read never holds the return up: a store that cannot be asked, one that fails and one that never answers leave the game running', async () => {
    const { useGame, product } = await boot(doubleMode());
    h.purchase = async () => ({ ok: false, pending: true });
    await useGame.getState().buyQuoted(product, quote, settle);
    const back = async (at: number) => {
      vi.setSystemTime(at);
      await useGame.getState().pause();
      vi.setSystemTime(at + HOUR);
      useGame.getState().resume();
      await flush();
    };
    const sessions = useGame.getState().game.stats.sessions;
    h.unreachable = true;
    await back(T0 + 2 * HOUR);
    expect(h.recorded, 'no answer is no error').toEqual([]);
    h.unreachable = false;
    h.gate = async () => {
      throw new Error('the store failed');
    };
    await back(T0 + 4 * HOUR);
    expect(h.recorded).toEqual(['iap.listing']);
    h.gate = () => never();
    await back(T0 + 6 * HOUR);
    expect(useGame.getState().game.stats.sessions).toBe(sessions + 3);
    expect(shopOf(useGame.getState().game).pending, 'the quote stands through all three').toHaveLength(1);
    // The game goes on: the approval reported by the listener is granted as ever.
    const cash = useGame.getState().game.cash;
    deliver([tx('tx-late')]);
    expect(useGame.getState().game.cash).toBe(cash + S_QUOTE);
    h.recorded = [];
  });
});

eachKind('looks and No ad videos on the grant route (15.7)', () => {
  it('waiting for approval says so (not "did not go through"), and the look appears when its approval arrives', async () => {
    const { useGame, p } = await boot(doubleMode());
    h.purchase = async () => ((h.lastFailure = 'failed'), { ok: false, pending: true });
    await useGame.getState().purchase(p(LOOK.id));
    expect(banners(useGame)).toEqual(['Waiting for approval: The purchase arrives here once it is approved.']);
    deliver([tx('tx-look', LOOK.id)]);
    expect(useGame.getState().game.entitlements.products).toContain(LOOK.id);
    expect(shopOf(onDisk()) && JSON.parse(h.storage.get(KEY)!).entitlements.products, 'saved').toContain(LOOK.id);
  });

  it('No ad videos approved later takes effect at once; a store error that may follow a charge says "not confirmed"', async () => {
    const { useGame } = await boot(doubleMode());
    const x2 = useGame.getState().cfg.monetization.iap.products.find((x) => x.id === 'pizza_express_pass')!;
    h.purchase = async () => ((h.lastFailure = 'failed'), { ok: false, unconfirmed: true });
    await useGame.getState().purchase(x2);
    expect(banners(useGame)).toEqual(['Not confirmed yet: The store has not confirmed this purchase yet. If you were charged, it arrives when it does.']);
    deliver([tx('tx-x2', x2.id)]);
    expect(useGame.getState().game.entitlements.skipRewarded).toBe(true);
  });
});

eachKind('after the attack (store-attack-money A1 to A3, B1 to B3, moved here)', () => {
  it("A1: a listed transaction that is not this sheet's arrives while it is open, then the sheet is cancelled: no scrip, and the other pack's waiting quote still stands for its approval", async () => {
    const { useGame, p } = await boot(doubleMode());
    const cash0 = useGame.getState().game.cash;
    h.purchase = async () => ({ ok: false, pending: true });
    expect(await useGame.getState().buyQuoted(p(PACK5.id), quoteOf(PACK5.id), settle)).toBe('pending');
    h.purchase = async () => {
      deliver([tx('rc-other', PACK.id, Date.now() + 1000)]);
      return { ok: false };
    };
    expect(await useGame.getState().buyQuoted(p(PACK.id), quoteOf(PACK.id), settle)).toBe('cancelled');
    const g = useGame.getState().game;
    expect(g.cash, 'nothing was paid for this sheet: no scrip').toBe(cash0);
    expect(shopOf(g).pending.map((q) => q.product), "pack 5's quote still stands for its approval").toEqual([PACK5.id]);
    deliver([tx('rc-other', PACK.id), tx('tx-pack5', PACK5.id)]);
    expect(useGame.getState().game.cash, "pack 5's approval lands on pack 5's quote").toBe(cash0 + S_OF[PACK5.id]);
  });

  it('A2: the clock a day behind at creation; killed at the sheet (nothing paid): the next start does not grant the quote with an older purchase', async () => {
    vi.setSystemTime(T0 - DAY);
    const first = await boot(doubleMode());
    await first.useGame.getState().save();
    vi.setSystemTime(T0);
    const cash0 = first.useGame.getState().game.cash;
    // The account's history: one pack 2 from an hour ago, listed at Buy as at every later read.
    h.txs = [tx('rc-earlier', PACK.id, T0 - HOUR)];
    await killAtSheet(first.useGame, first.p(PACK.id));
    const next = await boot(doubleMode());
    expect(next.useGame.getState().game.cash, 'nothing was paid after the quote').toBe(cash0);
  });

  it('A3: the purchase result and the listing name one purchase with two ids: one payment, one grant', async () => {
    const first = await boot(doubleMode());
    const cash0 = first.useGame.getState().game.cash;
    h.purchase = async () => paid([tx('o1_abcdef')], 'GPA.1234-5678');
    expect(await first.useGame.getState().buyQuoted(first.p(PACK.id), quoteOf(PACK.id), settle)).toBe('granted');
    await killAtSheet(first.useGame, first.p(PACK.id));
    h.txs = [tx('o1_abcdef')];
    const next = await boot(doubleMode());
    expect(next.useGame.getState().game.cash, 'one payment, one grant').toBe(cash0 + S_OF[PACK.id]);
  });

  it('B1: the store fails in a way that may follow a charge (NETWORK_ERROR): the quote stays, and the transaction that arrives later is granted', async () => {
    const { useGame, p } = await boot(doubleMode());
    const cash0 = useGame.getState().game.cash;
    h.purchase = async () => ((h.lastFailure = 'failed'), { ok: false, unconfirmed: true });
    expect(await useGame.getState().buyQuoted(p(PACK.id), quoteOf(PACK.id), settle)).toBe('unconfirmed');
    expect(banners(useGame).join(' ')).not.toContain('Nothing was charged');
    expect(banners(useGame)).toEqual(['Not confirmed yet: The store has not confirmed this purchase yet. If you were charged, it arrives when it does.']);
    deliver([tx('tx-charged', PACK.id, Date.now() + 1000)]);
    expect(useGame.getState().game.cash, 'paid, so granted').toBe(cash0 + S_OF[PACK.id]);
  });

  it("B2: the clock a day ahead when the save was created, then set right: this save's own sheet is granted (no clock decides a grant)", async () => {
    vi.setSystemTime(T0 + DAY);
    const first = await boot(doubleMode());
    await first.useGame.getState().save();
    vi.setSystemTime(T0);
    const cash0 = first.useGame.getState().game.cash;
    h.purchase = async () => paid([tx('tx-real', PACK.id, Date.now())]);
    const out = await first.useGame.getState().buyQuoted(first.p(PACK.id), quoteOf(PACK.id), settle);
    expect({ out, cash: first.useGame.getState().game.cash }).toEqual({ out: 'granted', cash: cash0 + S_OF[PACK.id] });
  });

  it('B3: a look bought with Ask to Buy: no "did not go through", and the approval reaching the listener grants it', async () => {
    const { useGame, p } = await boot(doubleMode());
    h.purchase = async () => ((h.lastFailure = 'failed'), { ok: false, pending: true });
    await useGame.getState().purchase(p(LOOK.id));
    const said = banners(useGame);
    deliver([tx('tx-look', LOOK.id, Date.now() + HOUR)]);
    expect({ failed: said.some((b) => b.startsWith('Purchase did not go through')), owned: useGame.getState().game.entitlements.products.includes(LOOK.id) }).toEqual({ failed: false, owned: true });
  });

  it("another product's arrival in the listing returned with a pack's sheet is handed over once that sheet has answered", async () => {
    const { useGame, p } = await boot(doubleMode());
    const cash0 = useGame.getState().game.cash;
    h.purchase = async () => ({ ok: false, pending: true });
    await useGame.getState().buyQuoted(p(PACK5.id), quoteOf(PACK5.id), settle);
    h.purchase = async () => paid([tx('tx-2'), tx('tx-5', PACK5.id), tx('tx-look', LOOK.id)], 'tx-2');
    expect(await useGame.getState().buyQuoted(p(PACK.id), quoteOf(PACK.id), settle)).toBe('granted');
    const g = useGame.getState().game;
    expect(g.cash).toBe(cash0 + S_OF[PACK.id] + S_OF[PACK5.id]);
    expect(g.entitlements.products).toContain(LOOK.id);
  });

  it('paid, but the listing returned with it does not show the purchase yet: the quote stays WAITING and the listener brings it to that quote', async () => {
    const { useGame, product } = await boot(doubleMode());
    const cash0 = useGame.getState().game.cash;
    h.purchase = async () => paid([], 'GPA.x');
    expect(await useGame.getState().buyQuoted(product, quote, settle)).toBe('unconfirmed');
    expect(shopOf(useGame.getState().game).pending.map((q) => q.state)).toEqual(['waiting']);
    deliver([tx('o1_x')]);
    expect(useGame.getState().game.cash).toBe(cash0 + S_QUOTE);
  });
});

eachKind('after the confirmation (ruling 15.12)', () => {
  it("A: a parent's approval waits, the player sets the device's clock three days forward, the game starts on a fresh listing only an hour later by the store's clock: the quote stands and the approval is granted at its S", async () => {
    const { useGame, product } = await boot(doubleMode());
    h.storeAt = T0 - 5 * 60_000; // the store's clock, a little behind the device's
    h.purchase = async () => ({ ok: false, pending: true });
    expect(await useGame.getState().buyQuoted(product, quote, settle)).toBe('pending');
    expect(shopOf(onDisk()).pending.map((q) => [q.atMs, q.askedMs]), "askedMs is the store's time of the listing read at Buy").toEqual([[T0, T0 - 5 * 60_000]]);
    vi.setSystemTime(T0 + 3 * DAY + HOUR);
    h.storeAt = T0 - 5 * 60_000 + HOUR;
    const before = h.calls.listing;
    const later = await boot(doubleMode());
    expect(h.calls.listing - before, 'the check at start read the (fresh) listing twice').toBe(2);
    expect(shopOf(later.useGame.getState().game).pending.map((q) => q.state), 'still standing').toEqual(['waiting']);
    const cash0 = later.useGame.getState().game.cash;
    deliver([tx('tx-parent-approved')]);
    expect(later.useGame.getState().game.cash).toBe(cash0 + S_QUOTE);
    expect(shopOf(later.useGame.getState().game).ledger.map((l) => [l.txId, l.S, l.atMs])).toEqual([['tx-parent-approved', S_QUOTE, T0]]);
  });

  it("B: a sheet is paid and the app killed before the store lists it; a new Buy; that sheet is cancelled; the first payment then arrives: granted at the FIRST quote's S", async () => {
    const first = await boot(doubleMode());
    await killAtSheet(first.useGame, first.product);
    const next = await boot(doubleMode());
    const cash0 = next.useGame.getState().game.cash;
    const at1 = shopOf(next.useGame.getState().game).pending[0].atMs; // the killed sheet's quote
    vi.setSystemTime(T0 + HOUR);
    rate = 2; // the second quote is worth twice as much
    h.purchase = async () => ({ ok: false });
    expect(await next.useGame.getState().buyQuoted(next.product, quote, settle)).toBe('cancelled');
    expect(shopOf(next.useGame.getState().game).pending.map((q) => [q.atMs, q.state]), 'the first (open) quote still stands').toEqual([[at1, 'open']]);
    deliver([tx('tx-paid-at-the-killed-sheet')]);
    expect(next.useGame.getState().game.cash).toBe(cash0 + S_QUOTE);
    expect(shopOf(next.useGame.getState().game).ledger.map((l) => [l.txId, l.S, l.atMs])).toEqual([['tx-paid-at-the-killed-sheet', S_QUOTE, at1]]);
  });

  it('C: the clock was a year ahead when a waiting quote was made and is then set right: a new Buy of that pack is allowed at once', async () => {
    vi.setSystemTime(T0 + 365 * DAY);
    const { useGame, product } = await boot(doubleMode());
    h.purchase = async () => ({ ok: false, pending: true });
    expect(await useGame.getState().buyQuoted(product, quote, settle)).toBe('pending');
    vi.setSystemTime(T0 + HOUR);
    const cash0 = useGame.getState().game.cash;
    h.purchase = async () => paid([tx('tx-now')], 'tx-now');
    expect(await useGame.getState().buyQuoted(product, quote, settle)).toBe('granted');
    expect(useGame.getState().game.cash).toBe(cash0 + S_QUOTE);
    expect(shopOf(useGame.getState().game).pending.map((q) => [q.atMs, q.state]), 'the waiting one keeps standing').toEqual([[T0 + 365 * DAY, 'waiting']]);
  });

  it('D: on a live store whose listing is not fresh, or carries no store time, Buy opens no sheet and no quote is made', async () => {
    const { useGame, product } = await boot(doubleMode());
    h.live = true;
    h.fresh = false;
    expect(await useGame.getState().buyQuoted(product, quote, settle)).toBe('failed');
    h.fresh = true;
    h.storeAt = 'none';
    expect(await useGame.getState().buyQuoted(product, quote, settle)).toBe('failed');
    expect(h.purchases).toEqual([]);
    expect(shopOf(useGame.getState().game).pending).toEqual([]);
    expect(settled, 'no quote, so nothing to settle').toEqual([]);
    expect(banners(useGame)).toEqual(Array(2).fill('Store not reachable: The store cannot be reached. Nothing was charged.'));
    h.storeAt = null;
    h.purchase = async () => paid([tx('tx-live')], 'tx-live');
    expect(await useGame.getState().buyQuoted(product, quote, settle), 'fresh and dated: sold').toBe('granted');
  });

  it('E: two standing quotes whose atMs are out of order because the clock was set back: an arrival goes to the one made first', async () => {
    const { useGame, product } = await boot(doubleMode());
    h.purchase = async () => ({ ok: false, pending: true });
    expect(await useGame.getState().buyQuoted(product, quote, settle)).toBe('pending');
    vi.setSystemTime(T0 - 2 * DAY);
    rate = 2;
    expect(await useGame.getState().buyQuoted(product, quote, settle), 'a clock earlier than the waiting quote: its 24 hours count as elapsed').toBe('pending');
    expect(shopOf(useGame.getState().game).pending.map((q) => q.atMs)).toEqual([T0, T0 - 2 * DAY]);
    const cash0 = useGame.getState().game.cash;
    deliver([tx('tx-first-approved')]);
    expect(useGame.getState().game.cash).toBe(cash0 + S_QUOTE);
    expect(shopOf(useGame.getState().game).ledger.map((l) => [l.txId, l.atMs])).toEqual([['tx-first-approved', T0]]);
    expect(shopOf(useGame.getState().game).pending.map((q) => q.atMs)).toEqual([T0 - 2 * DAY]);
  });

  it('at most 3 quotes of a pack stand at once: a fourth Buy is refused with no sheet; another pack still sells', async () => {
    const { useGame, product, p } = await boot(doubleMode());
    h.storeAt = T0; // the store's clock: no 72 hours pass
    h.purchase = async () => ({ ok: false, pending: true });
    for (const at of [T0, T0 + 25 * HOUR, T0 + 50 * HOUR]) {
      vi.setSystemTime(at);
      expect(await useGame.getState().buyQuoted(product, quote, settle)).toBe('pending');
    }
    vi.setSystemTime(T0 + 75 * HOUR);
    expect(await useGame.getState().buyQuoted(product, quote, settle)).toBe('refused');
    expect(h.purchases).toHaveLength(3);
    expect(shopOf(useGame.getState().game).pending).toHaveLength(3);
    expect(await useGame.getState().buyQuoted(p(PACK5.id), quoteOf(PACK5.id), settle)).toBe('pending');
  });
});

eachKind('games and modes without the seams start, sell and restore as before', () => {
  it('a mode without grantProduct: no listing, no listener, the pack refused before any sheet', async () => {
    const { useGame, product } = await boot(doubleMode({}, false));
    expect(h.calls.listing).toBe(0);
    expect(h.calls.onTransactions).toBe(0);
    expect(await useGame.getState().buyQuoted(product, quote, settle)).toBe('refused');
    expect(h.purchases).toEqual([]);
  });

  it('a game without a product its mode grants: no listing, no listener, even with a mode that grants', async () => {
    await boot(doubleMode(), { pack: false });
    expect(h.calls.listing).toBe(0);
    expect(h.calls.onTransactions).toBe(0);
  });

  it('no engine at all (Pizza Empire as shipped): its products sell through purchase as before, and a pending one still says what it said', async () => {
    const { useGame } = await boot(null, { pack: false });
    h.purchase = async () => true; // the old boolean result still reads as paid
    const x2 = useGame.getState().cfg.monetization.iap.products.find((p) => p.id === 'pizza_express_pass')!;
    expect(await useGame.getState().purchase(x2)).toBe(true);
    expect(useGame.getState().game.entitlements.skipRewarded).toBe(true);
    const gems = useGame.getState().cfg.monetization.iap.products.find((p) => p.kind === 'gems')!;
    h.purchase = async () => ((h.lastFailure = 'failed'), { ok: false, pending: true });
    expect(await useGame.getState().purchase(gems)).toBe(false);
    h.purchase = async () => ((h.lastFailure = 'failed'), { ok: false, unconfirmed: true });
    expect(await useGame.getState().purchase(gems)).toBe(false);
    expect(banners(useGame)).toEqual([
      'Purchase did not go through: Nothing was charged. Please try again later.',
      'Purchase did not go through: Nothing was charged. Please try again later.',
    ]);
    expect(h.calls.listing + h.calls.onTransactions).toBe(0);
    expect(h.calls.setAudience, 'no mode, no audience').toEqual([]);
  });

  it('a game without the listener: Restore answers the number it always answered (what it applied), each product once', async () => {
    const { useGame } = await boot(null, { pack: false });
    const x3 = useGame.getState().cfg.monetization.iap.products.find((p) => p.id === 'pizza_x3')!;
    h.purchase = async () => true;
    expect(await useGame.getState().purchase(x3), 'one bought on this phone').toBe(true);
    const gems0 = useGame.getState().game.gems;
    h.restoreIds = ['pizza_x3', 'pizza_express_pass', 'pizza_gems_100', 'pizza_no_ads', 'pizza_express_pass', 'no_such_product'];
    h.restoring = () => deliver([tx('tx-pass', 'pizza_express_pass')]); // nobody listens: nothing is applied meanwhile
    expect(h.listeners, 'no listener').toEqual([]);
    expect(await useGame.getState().restorePurchases()).toBe(2);
    const g = useGame.getState().game;
    expect(g.entitlements.products).toEqual(['pizza_x3', 'pizza_express_pass', 'pizza_no_ads']);
    expect(g.gems, 'never a consumable').toBe(gems0);
    expect(await useGame.getState().restorePurchases(), 'again: nothing to restore').toBe(0);
    expect(h.calls.listing + h.calls.onTransactions).toBe(0);
  });

  it('a game without the route: a return that starts a new session asks the store nothing', async () => {
    for (const [mode, opts] of [[doubleMode({}, false), {}], [doubleMode(), { pack: false }], [null, { pack: false }]] as const) {
      h.storage.clear();
      vi.setSystemTime(T0);
      const { useGame } = await boot(mode, opts);
      const sessions = useGame.getState().game.stats.sessions;
      await useGame.getState().pause();
      vi.setSystemTime(T0 + 2 * HOUR);
      useGame.getState().resume();
      await flush();
      expect(useGame.getState().game.stats.sessions, 'a new session').toBe(sessions + 1);
      expect(h.calls.listing + h.calls.onTransactions).toBe(0);
    }
  });
});

describe('the ad service at boot', () => {
  it('initOn absent: boot starts it, once, as today', async () => {
    await boot(null, { pack: false });
    expect(h.calls.init).toBe(1);
  });

  it("initOn 'firstOffer': boot starts nothing", async () => {
    await boot(null, { pack: false, initOn: 'firstOffer' });
    expect(h.calls.init).toBe(0);
  });

  it("the mode's age band reaches the ad service; a mode without adAudience hands nothing", async () => {
    let band: 'child' | 'teen' | null = 'child';
    const { useGame } = await boot(doubleMode({ adAudience: () => band }));
    expect(h.calls.setAudience.at(-1)).toBe('child');
    band = 'teen';
    useGame.setState({ game: { ...useGame.getState().game, cash: 1 } });
    expect(h.calls.setAudience.at(-1)).toBe('teen');
    band = null;
    useGame.setState({ game: { ...useGame.getState().game, cash: 2 } });
    expect(h.calls.setAudience.at(-1)).toBeNull();
    h.calls.setAudience = [];
    await boot(doubleMode());
    expect(h.calls.setAudience).toEqual([]);
  });
});

describe('a game that lists a product of each kind (market-round2.md 1.2)', () => {
  it('each sells by its quote through buyQuoted, the plain purchase refuses both, and one route serves both', async () => {
    const { useGame, p } = await boot(doubleMode(), { kinds: ['hoursOfIncome', 'quoted'] });
    expect([p(PACK.id).kind, p(PACK5.id).kind]).toEqual(['hoursOfIncome', 'quoted']);
    const cash0 = useGame.getState().game.cash;
    h.purchase = async (id) => paid([tx(`tx-${id}`, id)], `tx-${id}`);
    expect(await useGame.getState().buyQuoted(p(PACK.id), quoteOf(PACK.id), settle)).toBe('granted');
    expect(await useGame.getState().buyQuoted(p(PACK5.id), quoteOf(PACK5.id), settle)).toBe('granted');
    expect(useGame.getState().game.cash).toBe(cash0 + S_OF[PACK.id] + S_OF[PACK5.id]);
    expect(shopOf(useGame.getState().game).ledger.map((l) => l.txId)).toEqual([`tx-${PACK.id}`, `tx-${PACK5.id}`]);
    expect(await useGame.getState().purchase(p(PACK.id))).toBe(false);
    expect(await useGame.getState().purchase(p(PACK5.id))).toBe(false);
    expect(h.purchases, 'two sheets: the two quoted sales').toEqual([PACK.id, PACK5.id]);
    expect([h.calls.onTransactions, h.calls.listing], 'one listener; the check twice and one read at each Buy').toEqual([1, 4]);
  });
});

/** A session before the one under test: a Buy of the pack that the store left waiting for approval. Returns the cash before any grant. */
async function waitingQuoteOnDisk(): Promise<number> {
  const earlier = await boot(doubleMode());
  h.purchase = async () => ({ ok: false, pending: true });
  expect(await earlier.useGame.getState().buyQuoted(earlier.product, quote, settle)).toBe('pending');
  h.purchase = null;
  h.asked = [];
  return earlier.useGame.getState().game.cash;
}
const ledgerIds = (g: GameState) => shopOf(g).ledger.map((l) => l.txId);

eachKind('the purchase service may not hold the start back: ONE limit for the remote config, init and the first listing (market-round2.md 1.2)', () => {
  it('the limits are 2.5 s for the start and 8 s for the listing read at Buy', async () => {
    const store = await fresh(doubleMode());
    expect([store.START_LIMIT_MS, store.BUY_LISTING_LIMIT_MS]).toEqual([2500, 8000]);
  });

  it('everything answers at once: no waiting, the listing is applied before the first frame, owned() is asked before the listing, and no timer is left', async () => {
    const cash0 = await waitingQuoteOnDisk();
    h.txs = [tx('tx-approved')];
    const s = await start(doubleMode());
    await due();
    expect(s.started()).toBe(true);
    expect(Date.now() - s.t0, 'no time passed').toBe(0);
    expect(s.firstFrame()!.cash, 'granted before the first frame').toBe(cash0 + S_QUOTE);
    expect(h.asked).toEqual(['config', 'init', 'owned', 'listing', 'listing']);
    expect(vi.getTimerCount(), "the limit's timer is cleared").toBe(0);
  });

  it('an init that never answers does not hold the start beyond the limit; the listener is subscribed and the listing is read all the same', async () => {
    h.initGate = () => never();
    const s = await start(doubleMode());
    await pass(s.store.START_LIMIT_MS - 1);
    expect(s.started(), 'within the limit the start waits').toBe(false);
    await pass(1);
    expect(s.started()).toBe(true);
    expect(Date.now() - s.t0).toBe(s.store.START_LIMIT_MS);
    expect(h.calls.onTransactions).toBe(1);
    expect(h.calls.listing, 'the read after the listener was subscribed (the first one still waits for init)').toBe(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("an init that answers after the limit: the first listing is read then, handed over by the listener's path, and what it lists is granted once", async () => {
    const cash0 = await waitingQuoteOnDisk();
    const init = gated();
    h.initGate = () => init.wait;
    const s = await start(doubleMode());
    await pass(s.store.START_LIMIT_MS);
    expect(s.started()).toBe(true);
    expect(s.useGame.getState().game.cash, 'the read after the listener found nothing').toBe(cash0);
    const reads = h.calls.listing;
    h.txs = [tx('tx-approved')]; // approved by the time init answers
    init.answer();
    await due();
    expect(h.calls.listing - reads, 'the first listing, read now').toBe(1);
    expect(s.useGame.getState().game.cash).toBe(cash0 + S_QUOTE);
    expect(ledgerIds(s.useGame.getState().game)).toEqual(['tx-approved']);
    expect(ledgerIds(onDisk()), 'saved at once').toEqual(['tx-approved']);
    deliver([tx('tx-approved')]);
    expect(s.useGame.getState().game.cash, 'listed again: nothing more').toBe(cash0 + S_QUOTE);
  });

  it('a first listing that never answers in time does not hold the start beyond the limit; answered late it is routed and grants once', async () => {
    const cash0 = await waitingQuoteOnDisk();
    const late = gated();
    const reads = h.calls.listing;
    h.gate = (n) => (n === reads + 1 ? late.wait : Promise.resolve());
    const s = await start(doubleMode());
    await pass(s.store.START_LIMIT_MS - 1);
    expect(s.started()).toBe(false);
    await pass(1);
    expect(s.started()).toBe(true);
    expect(s.firstFrame()!.cash, 'nothing to grant yet').toBe(cash0);
    expect(h.calls.listing - reads, 'the first read (still out) and the read after the listener').toBe(2);
    h.txs = [tx('tx-approved')]; // what the store answers the first read with, at last
    await pass(60_000);
    late.answer();
    await due();
    expect(s.useGame.getState().game.cash).toBe(cash0 + S_QUOTE);
    expect(ledgerIds(s.useGame.getState().game)).toEqual(['tx-approved']);
    expect(ledgerIds(onDisk()), 'saved at once').toEqual(['tx-approved']);
    expect(h.played.filter((k) => k === 'purchase_success'), "as any report of the listener's").toHaveLength(1);
    // The listener and the next start list it again: nothing more.
    deliver([tx('tx-approved')]);
    h.gate = null;
    const next = await start(doubleMode());
    await due();
    expect(next.useGame.getState().game.cash).toBe(cash0 + S_QUOTE);
    expect(ledgerIds(next.useGame.getState().game)).toEqual(['tx-approved']);
  });

  it('the first listing is handed to the mode exactly once, whether it answers within the limit or after it', async () => {
    const seen: ProductListing[] = [];
    const counting = () => {
      const mode = doubleMode();
      const sweepOf = mode.afterListing!;
      mode.afterListing = (c, g, l, now) => (seen.push(l), sweepOf(c, g, l, now));
      return mode;
    };
    const inTime = await start(counting());
    await due();
    expect(inTime.started()).toBe(true);
    expect(seen.map((l) => l.fresh), 'the check before the first frame and the read after the listener').toEqual([true, true]);
    seen.length = 0;
    const late = gated();
    const reads = h.calls.listing;
    h.gate = (n) => (n === reads + 1 ? late.wait : Promise.resolve());
    const s = await start(counting());
    await pass(s.store.START_LIMIT_MS);
    expect(s.started()).toBe(true);
    expect(seen, 'only the read after the listener so far').toHaveLength(1);
    late.answer();
    await due();
    expect(seen, 'the late one, once').toHaveLength(2);
    await pass(60_000);
    expect(seen).toHaveLength(2);
  });

  it('the remote config is under the same limit: answers of both within it are used, and the start begins when the later of them came', async () => {
    const cash0 = await waitingQuoteOnDisk();
    h.txs = [tx('tx-approved')];
    const reads = h.calls.listing;
    h.config = () => new Promise((r) => setTimeout(() => r({ boost_multiplier: 7 }), 2000));
    h.gate = (n) => (n === reads + 1 ? new Promise((r) => setTimeout(r, 2400)) : Promise.resolve());
    const s = await start(doubleMode());
    await pass(2399);
    expect(s.started()).toBe(false);
    await pass(1);
    expect(s.started()).toBe(true);
    expect(Date.now() - s.t0).toBe(2400);
    expect(s.useGame.getState().cfg.economy.boost.multiplier).toBe(7);
    expect(s.firstFrame()!.cash).toBe(cash0 + S_QUOTE);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('one limit, not one after another: a config and a listing that both never answer start the game at the limit, on the built-in config', async () => {
    h.config = () => never();
    h.gate = () => never();
    const s = await start(doubleMode());
    const builtIn = s.useGame.getState().cfg.economy.boost.multiplier;
    await pass(s.store.START_LIMIT_MS - 1);
    expect(s.started()).toBe(false);
    await pass(1);
    expect(s.started()).toBe(true);
    expect(Date.now() - s.t0).toBe(s.store.START_LIMIT_MS);
    expect(s.useGame.getState().cfg.economy.boost.multiplier).toBe(builtIn);
    expect(h.calls.onTransactions).toBe(1);
  });

  it('the limit is counted from the beginning of the start: the time the save takes to load is inside it', async () => {
    h.loadGate = () => new Promise((r) => setTimeout(r, 1000));
    h.gate = () => never();
    const s = await start(doubleMode());
    await pass(s.store.START_LIMIT_MS - 1);
    expect(s.started()).toBe(false);
    expect(h.asked, 'the services are asked once the save is loaded').toEqual(['config', 'init', 'owned', 'listing']);
    await pass(1);
    expect(s.started(), '2.5 s after the start began, not after the save was loaded').toBe(true);
    expect(Date.now() - s.t0).toBe(s.store.START_LIMIT_MS);
  });

  it('a config that answers after the limit is not used (as before); an init that fails does not stop the start', async () => {
    h.config = () => new Promise((r) => setTimeout(() => r({ boost_multiplier: 7 }), 3000));
    h.initGate = () => Promise.reject(new Error('the store module failed'));
    const s = await start(doubleMode());
    const builtIn = s.useGame.getState().cfg.economy.boost.multiplier;
    await pass(s.store.START_LIMIT_MS);
    expect(s.started()).toBe(true);
    await pass(10_000);
    expect(s.useGame.getState().cfg.economy.boost.multiplier).toBe(builtIn);
    expect(h.calls.listing, 'the first listing is still asked, and the read after the listener').toBe(2);
    expect(h.recorded, 'the failure is recorded').toEqual(['iap.init']);
  });
});

eachKind('iap.owned() on the grant route is asked and not waited for (market-round2.md 1.2)', () => {
  it('the start does not wait for it: an owned look is applied from the listing before the first frame, and what owned() names is applied when it answers', async () => {
    const owned = gated();
    h.ownedGate = () => owned.wait;
    h.owned = [LOOK.id, 'pizza_express_pass', PACK.id, 'pizza_gems_100'];
    h.txs = [tx('tx-look', LOOK.id)];
    const s = await start(doubleMode());
    await due();
    expect(s.started(), 'not waited for').toBe(true);
    expect(Date.now() - s.t0).toBe(0);
    expect(h.calls.owned, 'still asked').toBe(1);
    expect(s.firstFrame()!.entitlements.products, 'the look, from the listing').toEqual([LOOK.id]);
    await pass(60_000);
    const gems0 = s.useGame.getState().game.gems;
    const sounds = h.played.length;
    owned.answer();
    await due();
    const g = s.useGame.getState().game;
    expect(g.entitlements.products).toEqual([LOOK.id, 'pizza_express_pass']);
    expect(g.entitlements.skipRewarded).toBe(true);
    expect(JSON.parse(h.storage.get(KEY)!).entitlements.products, 'saved').toEqual([LOOK.id, 'pizza_express_pass']);
    expect(h.played.slice(sounds), 'as the start applies them: no sound').toEqual([]);
    expect([g.gems, shopOf(g).ledger], 'never a consumable').toEqual([gems0, []]);
  });

  it('an answer that is already there is applied before the first frame, as before, and nothing is saved for it', async () => {
    h.owned = ['pizza_express_pass'];
    const s = await start(doubleMode());
    await due();
    expect(s.firstFrame()!.entitlements.products).toEqual(['pizza_express_pass']);
    expect(s.firstFrame()!.entitlements.skipRewarded).toBe(true);
    expect(h.storage.has(KEY)).toBe(false);
  });

  it('an owned() that never answers changes nothing; one that fails is recorded and the game goes on', async () => {
    h.ownedGate = () => never();
    h.owned = ['pizza_express_pass'];
    const s = await start(doubleMode());
    await pass(600_000);
    expect(s.started()).toBe(true);
    expect(s.useGame.getState().game.entitlements.products).toEqual([]);
    h.ownedGate = () => Promise.reject(new Error('the store module failed'));
    const next = await start(doubleMode());
    await due();
    expect(next.started()).toBe(true);
    expect(next.useGame.getState().game.entitlements.products).toEqual([]);
    expect(h.recorded).toEqual(['iap.owned']);
  });

  it("what owned() names late is applied once, also when the listener's listing names it too", async () => {
    const owned = gated();
    h.ownedGate = () => owned.wait;
    h.owned = [LOOK.id];
    const s = await start(doubleMode());
    await due();
    deliver([tx('tx-look', LOOK.id)]);
    expect(s.useGame.getState().game.entitlements.products).toEqual([LOOK.id]);
    const before = s.useGame.getState().game;
    owned.answer();
    await due();
    expect(s.useGame.getState().game, 'already owned: the very same game').toBe(before);
  });
});

describe('a game without the grant route starts exactly as it did (market-round2.md 1.2)', () => {
  /** The three games without the route: no engine at all; a mode that would grant but no such product listed; such products listed but a mode that does not grant. */
  const WITHOUT: [string, () => EngineMode | null, BootOptions][] = [
    ['no engine at all (Pizza Empire as shipped)', () => null, { pack: false }],
    ['a mode that grants, no such product listed', () => doubleMode(), { pack: false }],
    ['hoursOfIncome packs listed, a mode that does not grant', () => doubleMode({}, false), { kinds: ['hoursOfIncome', 'hoursOfIncome'] }],
    ['quoted packs listed, a mode that does not grant', () => doubleMode({}, false), { kinds: ['quoted', 'quoted'] }],
  ];

  it.each(WITHOUT)('%s: init and then owned() are waited for, however long, and no listing is read', async (_name, mode, opts) => {
    const init = gated();
    const owned = gated();
    h.initGate = () => init.wait;
    h.ownedGate = () => owned.wait;
    h.owned = ['pizza_express_pass'];
    const s = await start(mode(), opts);
    await pass(600_000);
    expect(s.started(), 'init is waited for').toBe(false);
    expect(h.asked).toEqual(['config', 'init']);
    init.answer();
    await pass(600_000);
    expect(s.started(), 'then owned()').toBe(false);
    expect(h.asked).toEqual(['config', 'init', 'owned']);
    owned.answer();
    await due();
    expect(s.started()).toBe(true);
    expect(s.firstFrame()!.entitlements.products).toEqual(['pizza_express_pass']);
    expect(h.calls.listing + h.calls.onTransactions).toBe(0);
    expect(h.asked).toEqual(['config', 'init', 'owned']);
  });

  it.each(WITHOUT)('%s: the remote config alone has the 2.5 s, as before', async (_name, mode, opts) => {
    h.config = () => never();
    const s = await start(mode(), opts);
    await pass(2499);
    expect(s.started()).toBe(false);
    await pass(1);
    expect(s.started()).toBe(true);
    expect(h.calls.listing + h.calls.onTransactions).toBe(0);
  });
});

eachKind('the listing read at Buy has a limit of 8 s (market-round2.md 1.2)', () => {
  /** A game on the route, started on the faked clock and on screen. */
  async function running(mode = doubleMode()) {
    const s = await start(mode);
    await due();
    expect(s.started()).toBe(true);
    return s;
  }

  it('a Buy whose listing never answers ends failed at the limit: the notice, no quote, no sheet; the answer, when it comes, is handed over and grants once', async () => {
    const s = await running();
    const buy = (id: string) => s.useGame.getState().buyQuoted(s.p(id), quoteOf(id), settle);
    // An earlier purchase of the other pack waits for its approval.
    h.purchase = async () => ({ ok: false, pending: true });
    expect(await buy(PACK5.id)).toBe('pending');
    const cash0 = s.useGame.getState().game.cash;
    const late = gated();
    const reads = h.calls.listing;
    h.gate = (n) => (n === reads + 1 ? late.wait : Promise.resolve());
    let out: string | null = null;
    void buy(PACK.id).then((o) => (out = o));
    await pass(s.store.BUY_LISTING_LIMIT_MS - 1);
    expect(out, 'within the limit it waits').toBeNull();
    expect(await buy(PACK.id), 'a second Buy of it meanwhile').toBe('refused');
    await pass(1);
    expect(out).toBe('failed');
    expect(banners(s.useGame).at(-1)).toBe('Store not reachable: The store cannot be reached. Nothing was charged.');
    expect(h.purchases, 'no sheet opened for it').toEqual([PACK5.id]);
    expect(shopOf(s.useGame.getState().game).pending.map((q) => q.product), 'no quote was made').toEqual([PACK5.id]);
    expect(shopOf(onDisk()).pending.map((q) => q.product), 'nor left on disk').toEqual([PACK5.id]);
    expect(settled.map((x) => x[1]), 'nothing to settle').toEqual([PACK5.id]);
    expect(vi.getTimerCount()).toBe(0);
    // The store answers at last: the other pack's approval, and a purchase of this pack that is another save's.
    h.txs = [tx('tx-5-approved', PACK5.id), tx('tx-elsewhere', PACK.id)];
    await pass(60_000);
    late.answer();
    await due();
    expect(s.useGame.getState().game.cash, 'handed over: the waiting quote is granted').toBe(cash0 + S_OF[PACK5.id]);
    expect(ledgerIds(s.useGame.getState().game)).toEqual(['tx-5-approved']);
    expect(ledgerIds(onDisk()), 'saved at once').toEqual(['tx-5-approved']);
    deliver(h.txs);
    expect(ledgerIds(s.useGame.getState().game), 'once').toEqual(['tx-5-approved']);
    // Giving up cost nothing: the pack sells at the next Buy, and the old purchase is known to that quote.
    h.gate = null;
    h.purchase = async () => paid([...h.txs, tx('tx-new')], 'tx-new');
    expect(await buy(PACK.id)).toBe('granted');
    expect(ledgerIds(s.useGame.getState().game)).toEqual(['tx-5-approved', 'tx-new']);
    expect(s.useGame.getState().game.cash).toBe(cash0 + S_OF[PACK5.id] + S_OF[PACK.id]);
  });

  it('on a live store too; a listing that answers just within the limit sells, and no timer is left', async () => {
    const s = await running();
    h.live = true;
    const buy = () => s.useGame.getState().buyQuoted(s.p(PACK.id), quote, settle);
    h.gate = () => new Promise((r) => setTimeout(r, s.store.BUY_LISTING_LIMIT_MS - 1));
    h.purchase = async () => paid([tx('tx-in-time')], 'tx-in-time');
    let out: string | null = null;
    void buy().then((o) => (out = o));
    await pass(s.store.BUY_LISTING_LIMIT_MS - 1);
    expect(out).toBe('granted');
    expect(vi.getTimerCount()).toBe(0);
    h.gate = () => never();
    out = null;
    void buy().then((o) => (out = o));
    await pass(s.store.BUY_LISTING_LIMIT_MS);
    expect(out).toBe('failed');
    expect(h.purchases, 'one sheet: the first Buy').toEqual([PACK.id]);
    expect(shopOf(s.useGame.getState().game).pending).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("the answer of a Buy that gave up arrives while the next Buy's sheet is open: it is held, and an id the new quote knew is never granted to it (15.3)", async () => {
    const s = await running();
    const buy = () => s.useGame.getState().buyQuoted(s.p(PACK.id), quote, settle);
    const cash0 = s.useGame.getState().game.cash;
    h.txs = [tx('old-1')]; // the account's history: a purchase of this pack that is another save's
    const late = gated();
    const reads = h.calls.listing;
    h.gate = (n) => (n === reads + 1 ? late.wait : Promise.resolve());
    let first: string | null = null;
    void buy().then((o) => (first = o));
    await pass(s.store.BUY_LISTING_LIMIT_MS);
    expect(first).toBe('failed');
    // The next Buy: the store answers at once and the sheet opens.
    const sheet = gated<PurchaseResult>();
    h.purchase = () => sheet.wait;
    let second: string | null = null;
    void buy().then((o) => (second = o));
    await due();
    expect(h.purchases).toEqual([PACK.id]);
    expect(shopOf(s.useGame.getState().game).pending.map((q) => q.known)).toEqual([['old-1']]);
    // Now the first Buy's listing answers at last: the old purchase, and the one being paid on this sheet.
    h.txs = [tx('old-1'), tx('tx-paid-now')];
    late.answer();
    await due();
    expect(s.useGame.getState().game.cash, 'held while the sheet is open').toBe(cash0);
    expect(ledgerIds(s.useGame.getState().game)).toEqual([]);
    // The sheet ends with a store error after the charge: the quote stands, and what was held is handed over.
    sheet.answer({ ok: false, unconfirmed: true });
    await due();
    expect(second).toBe('unconfirmed');
    expect(s.useGame.getState().game.cash, 'the payment, once; never the purchase the quote knew').toBe(cash0 + S_QUOTE);
    expect(ledgerIds(s.useGame.getState().game)).toEqual(['tx-paid-now']);
    expect(shopOf(s.useGame.getState().game).pending).toEqual([]);
    deliver([tx('old-1'), tx('tx-paid-now')]);
    expect(s.useGame.getState().game.cash).toBe(cash0 + S_QUOTE);
  });

  it("the start's late listing arrives while a sheet is open: held, replayed after the sheet, and nothing of it is granted to a quote that knew it", async () => {
    h.txs = [tx('old-1')];
    const late = gated();
    const reads = h.calls.listing;
    h.gate = (n) => (n === reads + 1 ? late.wait : Promise.resolve());
    const s = await start(doubleMode());
    await pass(s.store.START_LIMIT_MS);
    expect(s.started()).toBe(true);
    const cash0 = s.useGame.getState().game.cash;
    const sheet = gated<PurchaseResult>();
    h.purchase = () => sheet.wait;
    let out: string | null = null;
    void s.useGame.getState().buyQuoted(s.p(PACK.id), quote, settle).then((o) => (out = o));
    await due();
    expect(h.purchases, 'the sheet is open').toEqual([PACK.id]);
    late.answer();
    await due();
    expect(s.useGame.getState().game.cash).toBe(cash0);
    sheet.answer({ ok: false, unconfirmed: true });
    await due();
    expect(out).toBe('unconfirmed');
    expect(s.useGame.getState().game.cash, 'old-1 was known to the quote').toBe(cash0);
    expect(shopOf(s.useGame.getState().game).pending.map((q) => [q.known, q.state])).toEqual([[['old-1'], 'waiting']]);
    expect(ledgerIds(s.useGame.getState().game)).toEqual([]);
  });

  it('a listing read at Buy is handed to the mode exactly once, whether it answers within the limit or after it', async () => {
    const seen: ProductListing[] = [];
    const mode = doubleMode();
    const sweepOf = mode.afterListing!;
    mode.afterListing = (c, g, l, now) => (seen.push(l), sweepOf(c, g, l, now));
    const s = await running(mode);
    const buy = () => s.useGame.getState().buyQuoted(s.p(PACK.id), quote, settle);
    seen.length = 0;
    h.purchase = async () => ({ ok: false }); // the player closes the sheet
    expect(await buy()).toBe('cancelled');
    expect(seen, 'in time: once').toHaveLength(1);
    seen.length = 0;
    const late = gated();
    const reads = h.calls.listing;
    h.gate = (n) => (n === reads + 1 ? late.wait : Promise.resolve());
    let out: string | null = null;
    void buy().then((o) => (out = o));
    await pass(s.store.BUY_LISTING_LIMIT_MS);
    expect(out).toBe('failed');
    expect(seen, 'not handed over before it has answered').toHaveLength(0);
    late.answer();
    await due();
    expect(seen.map((l) => l.fresh), 'late: once, as the fresh listing it is').toEqual([true]);
    await pass(60_000);
    expect(seen).toHaveLength(1);
  });
});
