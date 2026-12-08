/// <reference types="node" />
/**
 * The merge mode's wiring in the shared store: closing a season goes through the store's prestige
 * action, whose gate for a merge game is the engine mode's `canPrestige` (the Festival filled, 2.11),
 * not prestige points (a merge game earns none). The real store and actions run under node with the
 * native services replaced by stand-ins (as src/modes/haul/wiring.test.ts).
 *
 * It also pins what the SHIPPED game.json promises once it is in a store (docs/design/market-round2.md
 * 1.3, 3.3, 4.2): the eight consumables sold by quote and the six packs' Moonstones, the Loyalty
 * Card's thirty rewards and the Moon Pack's numbers. A change of a promise is a change of this file.
 * The purchases of those eight on the real store (buyPack, buyMoonPack, buyMoonCard) are in
 * ./quoted.test.ts; here the plain `purchase()` refuses them and still sells the six kept for good.
 * Written by the skeleton; owned by the rules package MECHANICS with src/modes/merge/actions.ts.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import night from '../../../games/night-market/game.json';
import { lintGameConfig } from '../../config/lint';
import { GameConfigSchema } from '../../config/schema';
import { dropRows, mergeFixtures, mergeState } from '../../engine/fixtures/merge';
import { applyProduct } from '../../engine/meta';
import type * as R from '../../engine/merge';
import { mergeEngineMode, withMergeContent } from '../../engine/mergeMode';

const played = vi.hoisted(() => [] as string[]);
/** The products whose sheet the purchase stand-in was asked to show, in order. */
const sheets = vi.hoisted(() => [] as string[]);
/** A stand-in of the shared ads service with the real service's skip rule (src/services/ads.ts showRewarded: skipRewarded gives the reward with no video). */
const adsStub = vi.hoisted(() => ({ skipRewarded: false, noAds: false, videos: 0, async showRewarded() { if (this.skipRewarded) return true; this.videos++; return true; }, maybeShowInterstitial: () => {}, init: () => {}, interstitials: false }));
vi.mock('@react-native-async-storage/async-storage', () => {
  const m = new Map<string, string>();
  return { default: { getItem: async (k: string) => m.get(k) ?? null, setItem: async (k: string, v: string) => void m.set(k, v), removeItem: async (k: string) => void m.delete(k) } };
});
vi.mock('../../generated/activeGame', async () => ({ ACTIVE_GAME_ID: 'night-market', rawGame: (await import('../../../games/night-market/game.json')).default, fxTable: {}, gameAssets: {}, gameSounds: {}, displayFontMetrics: null }));
vi.mock('../../services/fx', () => ({ fx: { play: (k: string) => void played.push(k) } }));
vi.mock('../../services/ads', () => ({ ads: adsStub }));
vi.mock('../../services/firebase', () => ({ analytics: { log: () => {} }, crash: { record: () => {} }, fetchRemoteOverrides: async () => ({}) }));
vi.mock('../../services/iap', () => ({ iap: { init: async () => {}, owned: async () => [], purchase: async (p: { id: string }) => (sheets.push(p.id), true), restore: async () => [] } }));
vi.mock('../../services/region', () => ({ detectRegion: async () => null }));

const cfg = withMergeContent(GameConfigSchema.parse(night)) as unknown as R.MergeConfig;

/**
 * The six packs as they shipped, smallest first: the product id and its Moonstones (market-round2.md
 * 1.3). Promises once a console holds them: an id is never changed, removed or given another kind,
 * and another amount is a new product id.
 */
const SHIPPED_PACKS: readonly (readonly [string, number])[] = [
  ['night_stones_80', 80],
  ['night_stones_260', 260],
  ['night_stones_480', 480],
  ['night_stones_1050', 1050],
  ['night_stones_2300', 2300],
  ['night_stones_6500', 6500],
];

/**
 * The Loyalty Card's thirty rewards as they shipped (market-round2.md 3.1), one row a reward: the
 * marks it stands at, the free side's Moonstones and Lucky Sparks, the Moon side's Moonstones and
 * Lucky Sparks. Written out, not computed: a later build may raise a side, and that is then a
 * change of this table.
 */
const SHIPPED_TIERS: readonly (readonly [at: number, freeStones: number, freeSparks: number, moonStones: number, moonSparks: number])[] = [
  [10, 2, 0, 35, 0],
  [30, 2, 0, 35, 0],
  [60, 3, 0, 35, 0],
  [100, 3, 0, 35, 0],
  [150, 0, 1, 45, 2],
  [210, 4, 0, 35, 0],
  [270, 4, 0, 35, 0],
  [330, 4, 0, 35, 0],
  [390, 4, 0, 35, 0],
  [450, 0, 1, 45, 2],
  [510, 4, 0, 35, 0],
  [570, 4, 0, 35, 0],
  [630, 4, 0, 35, 0],
  [690, 4, 0, 35, 0],
  [750, 0, 1, 45, 2],
  [810, 4, 0, 35, 0],
  [870, 4, 0, 35, 0],
  [930, 4, 0, 35, 0],
  [990, 4, 0, 35, 0],
  [1050, 0, 1, 45, 2],
  [1110, 4, 0, 35, 0],
  [1170, 4, 0, 35, 0],
  [1230, 4, 0, 35, 0],
  [1290, 4, 0, 35, 0],
  [1350, 0, 1, 45, 2],
  [1410, 4, 0, 35, 0],
  [1470, 4, 0, 35, 0],
  [1530, 4, 0, 35, 0],
  [1590, 4, 0, 35, 0],
  [1650, 10, 1, 135, 5],
];

async function storeWith(game: R.MergeGame) {
  const { installEngineMode } = await import('../../engine/mode');
  installEngineMode(mergeEngineMode);
  const { useGame } = await import('../../state/store');
  useGame.setState({ cfg: cfg as never, game: game as never, hydrated: true, offline: null });
  const { mergeActions } = await import('./actions');
  return { useGame, mergeActions };
}

const filled = (g: R.MergeGame): R.MergeGame => ({ ...g, merge: { ...g.merge, festival: { lines: g.merge.festival.lines.map((l) => ({ ...l, filled: true })), filledAt: 1000 } } });

describe('closing a season through the store (2.11)', () => {
  afterEach(() => vi.restoreAllMocks());

  it('a merge game has no prestige points to gate on (threshold 1e15)', async () => {
    const E = await import('../../engine/economy');
    expect(E.prestigePointsAvailable(cfg, filled(mergeFixtures(cfg).festivalNear))).toBe(0);
  });

  it('is refused while the Festival is not filled: the rules are not asked', async () => {
    const g = mergeFixtures(cfg).festivalNear;
    const { useGame, mergeActions } = await storeWith(g);
    const spy = vi.spyOn(mergeEngineMode, 'prestige');
    played.length = 0;
    expect(mergeActions.closeSeason()).toBe(false);
    expect(spy).not.toHaveBeenCalled();
    expect(played).toEqual(['ui_denied']);
    expect(useGame.getState().game).toBe(g);
  });

  it('reaches the rules once the Festival is filled, and the next season is stored', async () => {
    const g = filled(mergeFixtures(cfg).festivalNear);
    const { useGame, mergeActions } = await storeWith(g);
    // ORDERS writes closeSeason; until then a stand-in that starts the next season.
    const spy = vi.spyOn(mergeEngineMode, 'prestige').mockImplementation((_c, s) => ({ ...s, merge: { ...(s as R.MergeGame).merge, season: 1 } }) as never);
    played.length = 0;
    expect(mergeActions.closeSeason()).toBe(true);
    expect(spy).toHaveBeenCalledTimes(1);
    expect((useGame.getState().game as R.MergeGame).merge.season).toBe(1);
    expect(played).toContain('prestige');
  });

  it('a gate that passes while the rules refuse changes nothing and plays ui_denied', async () => {
    const g = filled(mergeFixtures(cfg).festivalNear);
    const { useGame, mergeActions } = await storeWith(g);
    vi.spyOn(mergeEngineMode, 'prestige').mockImplementation((_c, s) => s);
    played.length = 0;
    expect(mergeActions.closeSeason()).toBe(false);
    expect(played).toEqual(['ui_denied']);
    expect(useGame.getState().game).toBe(g);
  });
});

describe('away coins and the season close (Decision M49, the rules attack\'s first finding)', () => {
  it('an away report still waiting when the season closes is paid into the old purse and resets with it', async () => {
    const g = { ...filled(mergeFixtures(cfg).festivalNear), cash: 1000 };
    const { useGame, mergeActions } = await storeWith(g);
    // The "Close the season?" sheet was open when the app came back: the away sheet waits behind it.
    useGame.setState({ offline: { seconds: 36_000, earnings: 46_700_000 } });
    expect(mergeActions.closeSeason()).toBe(true);
    const after = useGame.getState().game as R.MergeGame;
    expect(after.merge.season).toBe(g.merge.season + 1);
    expect(after.cash).toBe(0);
    expect(useGame.getState().offline).toBeNull();
    // Nothing is left to collect into the new season.
    await useGame.getState().collectOffline(true);
    expect((useGame.getState().game as R.MergeGame).cash).toBe(0);
  });

  it('a close the rules refuse leaves the waiting away report alone', async () => {
    const g = mergeFixtures(cfg).festivalNear;
    const { useGame, mergeActions } = await storeWith(g);
    const offline = { seconds: 3600, earnings: 5000 };
    useGame.setState({ offline });
    expect(mergeActions.closeSeason()).toBe(false);
    expect(useGame.getState().offline).toBe(offline);
    expect(useGame.getState().game).toBe(g);
  });

  it('a season close through the store keeps the Loyalty Card, the Moon Pack and every purchase (market-round2.md 5.7)', async () => {
    const g = filled(mergeFixtures(cfg).festivalNear);
    // The fixture holds something of each: marks and a claim on the card, a Moon Pack that was bought once, a waiting quote, an old one and two granted transactions.
    expect(g.merge.card.marks).toBeGreaterThan(0);
    expect(g.merge.moonPack.bought).toBeGreaterThan(0);
    expect([g.merge.paid.pending.length, g.merge.paid.ledger.length]).toEqual([2, 2]);
    const { useGame, mergeActions } = await storeWith(g);
    expect(mergeActions.closeSeason()).toBe(true);
    const after = useGame.getState().game as R.MergeGame;
    expect(after.merge.season).toBe(g.merge.season + 1);
    expect(after.merge.card).toEqual(g.merge.card);
    expect(after.merge.moonPack).toEqual(g.merge.moonPack);
    expect(after.merge.paid).toEqual(g.merge.paid);
  });
});

describe('every row of the drop table by tap-tap through the store (2.5)', () => {
  it('arm a cell, tap a target: the store runs the same dropAt, stores the result, plays its key', async () => {
    const { useMergeUi } = await import('../../ui/merge/uiState');
    for (const row of dropRows(cfg)) {
      const { useGame, mergeActions } = await storeWith(row.game);
      played.length = 0;
      useMergeUi.getState().arm(row.from);
      const armed = useMergeUi.getState().armed;
      expect(armed).toBe(row.from);
      const result = mergeActions.dropAt(armed!, row.code);
      useMergeUi.getState().disarm();
      expect(result?.kind, row.name).toBe(row.kind);
      if (row.reason) expect(result, row.name).toEqual({ kind: 'return', reason: row.reason });
      const stored = useGame.getState().game;
      if (row.kind === 'return' || row.kind === 'ticketShake') {
        expect(stored, row.name).toBe(row.game);
        expect(played, row.name).toEqual(['return']);
      } else expect(stored, row.name).not.toBe(row.game);
    }
  });
});

describe('purchases, buttons and rewarded ads through the store (2.5, 5.7)', () => {
  afterEach(() => {
    adsStub.skipRewarded = false;
    adsStub.videos = 0;
  });

  it('a refused purchase plays ui_denied and stores nothing; a paid one stores the game and plays its key', async () => {
    const g = mergeState(cfg, { clock: 100, cash: 0, chains: [{ c: 0 }], goods: [] });
    const { useGame, mergeActions } = await storeWith(g);
    played.length = 0;
    expect(mergeActions.levelGear(0)).toBe(false);
    expect(played).toEqual(['ui_denied']);
    expect(useGame.getState().game).toBe(g);
    const rich = { ...g, cash: 10_000 };
    const s2 = await storeWith(rich);
    played.length = 0;
    expect(s2.mergeActions.levelGear(0)).toBe(true);
    expect(played).toEqual(['upgrade']);
    expect((s2.useGame.getState().game as R.MergeGame).merge.chains[0].gear).toBe(2);
  });

  it('"Watch ad" asks canWatchAd first: refused without a video; granted after the video; with Quiet Evening (skipAds) at once with no video', async () => {
    const g = mergeState(cfg, { clock: 100, chains: [{ c: 0, gear: 3, best: 5 }], goods: [], counters: [[[0, 5], [0, 3]], [[0, 4]]] });
    const { useGame, mergeActions } = await storeWith(g);
    played.length = 0;
    expect(await mergeActions.watchAd('fillLine', 1)).toBe(false); // one unfilled line: never the last
    expect(adsStub.videos).toBe(0);
    expect(played).toEqual(['ui_denied']);
    expect(await mergeActions.watchAd('fillLine', 0)).toBe(true);
    expect(adsStub.videos).toBe(1);
    expect((useGame.getState().game as R.MergeGame).merge.counters[0].ticket!.lines.filter((l) => l.filled)).toHaveLength(1);
    // Quiet Evening: the shared product kind skipAds sets the entitlement; the shared ads service then skips the video.
    const product = cfg.monetization.iap.products.find((p) => p.id === cfg.merge.products.quietEvening)!;
    expect(product.kind).toBe('skipAds');
    const owned = applyProduct(cfg, g, product, 0).state as R.MergeGame;
    expect(owned.entitlements.skipRewarded).toBe(true);
    const s2 = await storeWith(owned);
    adsStub.skipRewarded = owned.entitlements.skipRewarded;
    expect(await s2.mergeActions.watchAd('gearRush')).toBe(true);
    expect(adsStub.videos).toBe(1); // no second video
    expect((s2.useGame.getState().game as R.MergeGame).merge.ads.gearRush).toBe(100 + cfg.merge.ads.gearRushCooldown);
  });
});

describe('Moonstones through the store (docs/design/market-monetization.md)', () => {
  afterEach(() => {
    adsStub.skipRewarded = false;
    adsStub.videos = 0;
  });
  const base = (stones: number) => mergeState(cfg, { clock: 100, cash: 50, chains: [{ c: 0, gear: 3, best: 5 }], goods: [], counters: [[[0, 5], [0, 3]], [[0, 4]]], stones });
  const product = (id: string) => cfg.monetization.iap.products.find((p) => p.id === id)!;

  it('the shipped game sells the fourteen products of round two: the six packs, the Moon Pack and the Moon Card by quote, the starter pack, the Seal and the bundle beside the three of M13', () => {
    const ids = cfg.monetization.iap.products.map((p) => p.id);
    expect(ids).toHaveLength(14);
    expect(ids.slice(0, 3)).toEqual([cfg.merge.products.awnings, cfg.merge.products.lateHours, cfg.merge.products.quietEvening]);
    expect(ids).toEqual(expect.arrayContaining([cfg.merge.products.welcome, cfg.merge.products.seal, cfg.merge.products.bundle]));
    expect(product(cfg.merge.products.welcome)).toMatchObject({ kind: 'starterPack', contents: [{ type: 'gems', amount: 250 }] });
    expect(product(cfg.merge.products.seal).kind).toBe('unlock');
    expect(product(cfg.merge.products.bundle).kind).toBe('unlock');
    // A pack is an id the merge block names, smallest first (market-round2.md 1.3): nothing tells one by its kind.
    expect(cfg.merge.products.packs).toEqual(SHIPPED_PACKS.map(([id]) => id));
    const packs = cfg.merge.products.packs.map(product);
    expect(packs.map((p) => p.value)).toEqual(SHIPPED_PACKS.map(([, stones]) => stones));
    expect(cfg.merge.products.moonPack).toBe('night_moon_pack');
    expect(cfg.merge.products.moonCard).toBe('night_moon_card');
    // Promises once shipped: these eight ids and their kind. The mode grants them by the transaction's id; no other product is of that kind.
    const quoted = [...cfg.merge.products.packs, cfg.merge.products.moonPack, cfg.merge.products.moonCard];
    for (const id of quoted) expect(product(id)?.kind, id).toBe('quoted');
    expect(ids.filter((id) => product(id).kind === 'quoted')).toHaveLength(8);
    // Beside a quoted product the game sells no Moonstones and no time on the plain route (the store's words to a waiting buyer would not hold for them).
    expect(cfg.monetization.iap.products.filter((p) => p.kind === 'gems' || p.kind === 'timeWarp')).toEqual([]);
    // A larger pack is strictly more Moonstones a dollar (the Wagonload: 130.0, the Cartful 115.1).
    const rate = packs.map((p) => p.value / Number(p.fallbackPrice.replace(/[^0-9.]/g, '')));
    for (let i = 1; i < rate.length; i++) expect(rate[i], packs[i].id).toBeGreaterThan(rate[i - 1]);
    for (const id of ids) expect(id.startsWith('night_'), id).toBe(true);
    expect(cfg.strings.gemName).toBe('Moonstones');
    // Nothing random is sold: no chest for sale, no deal, no interstitial, no banner.
    expect(cfg.meta.chestsForSale).toBe(false);
    expect(cfg.monetization.ads.interstitials).toBe(false);
    expect(cfg.monetization.ads.showBanner).toBe(false);
    // The game-data lint: every product on sale is one the merge rules read, and the order of the rates that is meant holds (src/config/schema.merge.ts lintMerge, lintMergeProducts).
    expect(lintGameConfig(GameConfigSchema.parse(night))).toEqual([]);
  });

  it('the shipped Loyalty Card and Moon Pack are exactly the ones promised (market-round2.md 3.1, 3.3, 4.2)', () => {
    // No reward is ever removed, no side lowered, no count of marks raised: the thirty rows as they shipped.
    expect(cfg.merge.shop.card.tiers).toEqual(SHIPPED_TIERS.map(([at, freeStones, freeSparks, moonStones, moonSparks]) => ({ at, free: { stones: freeStones, sparks: freeSparks }, moon: { stones: moonStones, sparks: moonSparks } })));
    // A whole card, as 3.1 adds it up: 100 Moonstones and 6 Lucky Sparks free, 1,200 and 15 with the Moon Card.
    const whole = (side: 'free' | 'moon', what: 'stones' | 'sparks') => cfg.merge.shop.card.tiers.reduce((n, t) => n + t[side][what], 0);
    expect([whole('free', 'stones'), whole('free', 'sparks'), whole('moon', 'stones'), whole('moon', 'sparks')]).toEqual([100, 6, 1200, 15]);
    // The Moon Pack: its cap is never lowered, `min` never raised, `ticket` and `gold` never lowered.
    expect(cfg.merge.shop.moonPack).toEqual({ ticket: 1, gold: 3, start: 200, min: 300, cap: 600 });
  });

  it('a pouch: refused without the Moonstones (ui_denied, nothing stored); bought, its coins are the shown ones and the game is saved', async () => {
    const R2 = await import('../../engine/merge');
    const poor = base(10);
    const s1 = await storeWith(poor);
    played.length = 0;
    expect(s1.mergeActions.buyPouch(0)).toBe(false);
    expect(played).toEqual(['ui_denied']);
    expect(s1.useGame.getState().game).toBe(poor);
    const g = base(200);
    const { useGame, mergeActions } = await storeWith(g);
    const save = vi.spyOn(useGame.getState(), 'save');
    const shown = R2.pouchCoins(cfg, g, 1);
    played.length = 0;
    expect(mergeActions.buyPouch(1)).toBe(true);
    const after = useGame.getState().game as R.MergeGame;
    expect(after.cash).toBe(g.cash + shown);
    expect(after.gems).toBe(200 - cfg.merge.shop.pouches[1].stones);
    expect(played).toEqual(['coins']);
    expect(save).toHaveBeenCalledTimes(1);
    expect(mergeActions.buyPouch(9)).toBe(false);
  });

  it('Lucky Sparks, and an ad\'s reward for Moonstones: no video, the cooldown untouched', async () => {
    const g = base(100);
    const { useGame, mergeActions } = await storeWith(g);
    played.length = 0;
    expect(mergeActions.buySparks(1)).toBe(true);
    expect(played).toEqual(['upgrade']);
    expect((useGame.getState().game as R.MergeGame).merge.luckySparks).toBe(5);
    played.length = 0;
    expect(mergeActions.takeAdWithStones('fillLine', 0)).toBe(true);
    expect(adsStub.videos).toBe(0);
    expect(played).toEqual(['line_fill']);
    const after = useGame.getState().game as R.MergeGame;
    expect(after.merge.counters[0].ticket!.lines.filter((l) => l.filled)).toHaveLength(1);
    expect(after.merge.ads.fillLine).toBe(g.merge.ads.fillLine);
    expect(after.gems).toBe(100 - 60 - cfg.merge.shop.adStones.fillLine);
    // One open line left: never the last, and no Moonstones taken.
    played.length = 0;
    expect(mergeActions.takeAdWithStones('fillLine', 0)).toBe(false);
    expect(played).toEqual(['ui_denied']);
    expect((useGame.getState().game as R.MergeGame).gems).toBe(after.gems);
    // Not sold for Moonstones at all.
    expect(mergeActions.takeAdWithStones('stones')).toBe(false);
  });

  it('the daily gift: once a day; with the ad a video first, then twice the row', async () => {
    const g = base(0);
    const { useGame, mergeActions } = await storeWith(g);
    played.length = 0;
    expect(await mergeActions.claimDaily(false)).toBe(true);
    expect((useGame.getState().game as R.MergeGame).gems).toBe(cfg.merge.shop.daily[0].stones);
    expect(adsStub.videos).toBe(0);
    expect(played).toEqual(['coins']);
    played.length = 0;
    expect(await mergeActions.claimDaily(true)).toBe(false);
    expect(adsStub.videos).toBe(0); // not ready: no video is shown for nothing
    expect(played).toEqual(['ui_denied']);
    const s2 = await storeWith(base(0));
    expect(await s2.mergeActions.claimDaily(true)).toBe(true);
    expect(adsStub.videos).toBe(1);
    expect((s2.useGame.getState().game as R.MergeGame).gems).toBe(2 * cfg.merge.shop.daily[0].stones);
  });

  it('the two new rewarded ads, and the starter offer shown once', async () => {
    const g = base(0);
    const { useGame, mergeActions } = await storeWith(g);
    played.length = 0;
    expect(await mergeActions.watchAd('stones')).toBe(true);
    expect(adsStub.videos).toBe(1);
    expect((useGame.getState().game as R.MergeGame).gems).toBe(cfg.merge.shop.freeStones);
    expect(played).toEqual(['coins']);
    expect(await mergeActions.watchAd('stones')).toBe(false); // its cooldown of play time
    expect(await mergeActions.watchAd('giftDouble')).toBe(false); // no box was opened: nothing to double
    expect(adsStub.videos).toBe(1);
    const boxed: R.MergeGame = { ...g, merge: { ...g.merge, gift: { ...g.merge.gift, boxes: [{ coins: 40, slots: [{ kind: 'coins' }, { kind: 'coins' }, { kind: 'spark' }] }] } } };
    const s2 = await storeWith(boxed);
    expect(s2.mergeActions.openGiftBox()).toBe(true);
    expect((s2.useGame.getState().game as R.MergeGame).cash).toBe(boxed.cash + 80);
    expect(await s2.mergeActions.watchAd('giftDouble')).toBe(true);
    expect((s2.useGame.getState().game as R.MergeGame).cash).toBe(boxed.cash + 160);
    expect(await s2.mergeActions.watchAd('giftDouble')).toBe(false);
    expect(s2.mergeActions.markWelcomeShown()).toBe(true);
    expect((s2.useGame.getState().game as R.MergeGame).merge.welcomeShown).toBe(true);
    expect(s2.mergeActions.markWelcomeShown()).toBe(false);
  });

  it('bought through the shared store\'s plain purchase(): a consumable is refused (it is sold by quote); the starter pack its Moonstones and Sparks, once; the bundle the Seal\'s pay and the ad skip', async () => {
    const R2 = await import('../../engine/merge');
    const g = base(0);
    const { useGame, mergeActions } = await storeWith(g);
    const buy = (id: string) => useGame.getState().purchase(product(id));
    // market-round2.md 1.3, 1.5: the eight consumables are granted by their transaction's id only (buyPack,
    // buyMoonPack, buyMoonCard: ./quoted.test.ts). The plain route shows no sheet for one and gives nothing.
    sheets.length = 0;
    for (const id of [...cfg.merge.products.packs, cfg.merge.products.moonPack, cfg.merge.products.moonCard]) {
      played.length = 0;
      expect(await buy(id), id).toBe(false);
      expect(played, id).toEqual(['ui_denied']);
    }
    expect(sheets).toEqual([]);
    expect(useGame.getState().game).toBe(g);
    expect(await buy(cfg.merge.products.welcome)).toBe(true);
    expect(sheets).toEqual([cfg.merge.products.welcome]);
    let now = useGame.getState().game as R.MergeGame;
    expect(now.gems).toBe(250);
    expect(now.merge.luckySparks).toBe(cfg.merge.shop.welcomeSparks);
    expect(R2.welcomeOffer(cfg, now)).toBe('owned');
    expect(await buy(cfg.merge.products.welcome)).toBe(false); // sold once
    expect((useGame.getState().game as R.MergeGame).gems).toBe(250);
    // The bundle: one product, four things owned.
    const price = R2.ticketPrice(cfg, now, now.merge.counters[1].ticket!);
    expect(adsStub.skipRewarded).toBe(false);
    expect(await buy(cfg.merge.products.bundle)).toBe(true);
    now = useGame.getState().game as R.MergeGame;
    expect((['awnings', 'lateHours', 'quietEvening', 'seal'] as const).map((w) => R2.owns(cfg, now, w))).toEqual([true, true, true, true]);
    expect(now.merge.perks).toEqual({ pay: cfg.merge.shop.sealPay });
    expect(R2.ticketPrice(cfg, now, now.merge.counters[1].ticket!)).toBeGreaterThan(price);
    expect(now.entitlements.skipRewarded).toBe(true);
    expect(adsStub.skipRewarded).toBe(true); // the store handed the entitlement to the ads service
    expect(R2.mergeParams(cfg, now).awayCap).toBe((cfg.merge.away.capHours + cfg.merge.away.lateHoursHours) * 3600);
    // With the ad skip, an ad's reward comes with no video.
    expect(await mergeActions.watchAd('stones')).toBe(true);
    expect(adsStub.videos).toBe(0);
  });
});
