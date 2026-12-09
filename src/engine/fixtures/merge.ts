/**
 * Merge states for tests, screens, the dev presets and the bot (spec 8.1 step 5: "screens build
 * against typed interfaces and fixtures with no number of their own"). Hand-made on top of the
 * rules' own fresh state, every one checked by `fixtureProblems` (the invariants a reachable state
 * keeps: cells and shutters, best tiers and the Ladder Book, ticket lines inside (a) and (d1),
 * counters and lanterns, shelves): src/engine/mergeMode.test.ts runs it on all of them.
 * - `fresh`: a new game at 0:00 (2.7's scripted start: 6 Pepper Skewers, Decision M18, the fox's ticket).
 * - `minute3`: about 3:00 in: Grill and Tea open, 2 shutters opened, lantern 1 lit (3 counters).
 * - `minute10`: about 10:00 in: three stalls, two minders, 38 cells, a Parade ticket out, a gift box waiting.
 * - `festivalNear`: about 2:40 in: five stalls, every shutter open, 4 counters, 3 of 4 Festival lines filled.
 *
 * The config is `MERGE_TEST_CONTENT`, a FROZEN copy of the specification's starting content (taken
 * from src/config/merge.content.ts on 23 November 2026, with Decision M50's `gear.spare` 2 and no
 * loose cap), on the frozen shared fixture `base-game.json`; it never reads the shipped game.json or
 * the content file, so a tuned number can never turn a rules test red (the lead's order 6: only
 * mergeMode.test.ts's "the shipped content parses, lints clean and sits inside RANGES" reads it). Web only like the haul
 * fixtures (scripts/lib/modes.js WEB_ONLY): the presets reach it, phones never do.
 *
 * `mergeState(cfg, description)` builds any other mid-game state from a short description (open
 * chains and levels, goods on the board, tickets, lanterns, gift boxes): for the rules' tests, the
 * screens' previews and the bot.
 *
 * Since docs/design/market-round2.md: `minute3`, `minute10` and `festivalNear` each carry one waiting
 * quote, one old quote and two ledger entries in `merge.paid` (so the corrupted-save test reaches
 * those paths), `festivalNear` a Loyalty Card part filled and a second Moon Pack; and
 * `mergeSellingConfig()` is the test config that sells that round's fourteen products at their listed
 * prices with the card's thirty rewards (`MERGE_TEST_PRODUCTS`, `MERGE_TEST_ROUND2`: frozen too). The
 * plain `mergeTestConfig()` sells none of them and has no card (the schema's defaults). No fixture
 * holds an `open` quote (a state as a start reads it: at a load no sheet can be up), so each loads
 * exactly as it is; `paidAsLoaded` says what a start makes of any other `merge.paid`, for the tests
 * of the save's reader.
 *
 * Written by the skeleton; owned afterwards by the rules package MECHANICS (the numbers package may
 * add bot-played states beside these).
 */
import { GameConfigSchema, type IapProduct } from '../../config/schema';
import { MergeSchema, type MergeContentInput } from '../../config/schema.merge';
import * as R from '../merge';
import type { GameState } from '../types';
import baseGame from './base-game.json';

/** A fixed epoch for fixtures (23 Nov 2026, 12:00 UTC). */
export const FIXTURE_NOW = Date.UTC(2026, 10, 23, 12, 0, 0);

/**
 * The rules tests' own merge content, frozen: the starting values of the specification as they stood
 * when the tests were written (names included). Never edit it to follow a tuning; a rule change that
 * needs a new number here changes the tests that pin it in the same commit.
 */
export const MERGE_TEST_CONTENT: MergeContentInput = {
  chains: [
    {
      id: "grill",
      name: "Grill",
      gear: "Ember Grill",
      tiers: [
        "Pepper Skewer",
        "Twin Skewer",
        "Glazed Skewer",
        "Skewer Bundle",
        "Skewer Plate",
        "Skewer Platter",
        "Lantern Platter",
        "Dragon Grill Board",
      ],
      minder: { name: "Old Brindle", beast: "badger" },
    },
    {
      id: "tea",
      name: "Tea",
      gear: "Copper Urn",
      tiers: ["Cup of Tea", "Twin Tea", "Milk Tea", "Tea Trio", "Tea Flight", "Tea Tray", "Lantern Tea Tray", "Midnight Tea Set"],
      minder: { name: "Pim", beast: "owl" },
    },
    {
      id: "steamer",
      name: "Steamer",
      gear: "Bamboo Steamer",
      tiers: [
        "Dumpling",
        "Dumpling Pair",
        "Glazed Dumpling",
        "Dumpling Bundle",
        "Dumpling Plate",
        "Dumpling Platter",
        "Lantern Steam Tray",
        "Bamboo Banquet",
      ],
      minder: { name: "Nettle", beast: "hedgehog" },
    },
    {
      id: "sweets",
      name: "Sweets",
      gear: "Sugar Pan",
      tiers: [
        "Candied Berry",
        "Twin Berry",
        "Chocolate Berry",
        "Candy Posy",
        "Berry Plate",
        "Berry Platter",
        "Lantern Berry Tray",
        "Jewel Berry Board",
      ],
      minder: { name: "Juniper", beast: "otter" },
    },
    {
      id: "noodles",
      name: "Noodles",
      gear: "Noodle Wok",
      tiers: [
        "Noodle Bowl",
        "Twin Bowl",
        "Broth Bowl",
        "Noodle Trio",
        "Noodle Plate",
        "Family Bowl",
        "Lantern Noodle Tray",
        "Thousand-Thread Board",
      ],
      minder: { name: "Tansy", beast: "hare" },
    },
    {
      id: "puffs",
      name: "Puffs",
      gear: "Lantern Pan",
      tiers: ["Puff Drop", "Twin Puff", "Caramel Puff", "Puff Bundle", "Puff Plate", "Golden Heap", "Sun Platter", "Paper Moon Board"],
      minder: { name: "Marlo", beast: "bat" },
      fromSeason: 1,
    },
  ],
  values: { base: 5, chainStep: 4, tierGrowth: 2.4 },
  board: {
    cols: 7,
    rows: 8,
    open: [14, 15, 16, 17, 18, 19, 21, 22, 23, 24, 25, 26, 28, 29, 30, 31, 32, 33, 35, 36, 37, 38, 39, 40, 42, 43, 44, 45, 46, 47],
    shutterGroups: [
      { cells: [49, 50, 51, 52, 53, 54], condition: { type: "tierMade", chain: 0, tier: 3 } },
      { cells: [6, 13, 20, 27, 34, 41, 48, 55], condition: { type: "chainOpen", chain: 2 } },
      { cells: [7, 8, 9, 10, 11, 12], condition: { type: "chainOpen", chain: 3 } },
      { cells: [0, 1, 2, 3, 4, 5], condition: { type: "chainOpen", chain: 4 } },
    ],
    shutterBase: 30,
    shutterGrowth: 1.45,
    goodEvery: 3,
    goodFirst: 2,
    goodNearShare: 0.6,
  },
  costs: {
    stallOpen: [120, 3200, 51200, 819000, 13100000],
    gearBase: 20,
    gearGrowth: 1.45,
    gearMaxLevel: 40,
    stallLevelBase: 50,
    stallLevelGrowth: 1.35,
    stallMaxLevel: 31,
    minderBase: 150,
    minderGrowth: 3,
    minderMaxLevel: 4,
    roundBelow: 1000,
    sigDigits: 3,
  },
  gear: { interval: 4, step: 10, ripePerLevel: 0.05, ripeMax: 0.6, maxBase: 4, shelf: 6, release: 0.5, spare: 2 },
  stalls: { bonusPerLevel: 0.1, bonusMax: 3.9, awningLevels: [5, 10] },
  minders: { interval: 15, tillRoll: 60 },
  merges: { luckyOdds: 25 },
  basket: { share: 0.25, undoSeconds: 4 },
  tickets: {
    counters: 2,
    refillDelay: 4,
    lineOddsEarly: [0.6, 0.35, 0.05],
    lineOddsLate: [0.45, 0.4, 0.15],
    lateFrom: 1800,
    topChainWeight: 3,
    gamma: 1,
    stretch: 0.15,
    beta: 0.15,
    outputWindow: 180,
    handActions: 60,
    spareCells: 6,
    notTonightCooldown: 30,
    customers: ["fox", "hedgehog", "badger", "otter", "bat", "owl"],
    coats: 3,
  },
  parade: { every: 600, first: 360, multiplier: 2, lines: 3, outputWindow: 360, handActions: 100 },
  festival: [
    [{ chain: 0, tier: 8 }, { chain: 1, tier: 8 }, { chain: 2, tier: 6 }, { chain: 4, tier: 5 }],
    [{ chain: 0, tier: 8 }, { chain: 1, tier: 8 }, { chain: 2, tier: 6 }, { chain: 4, tier: 5 }, { chain: 5, tier: 4 }],
    [{ chain: 0, tier: 8 }, { chain: 1, tier: 8 }, { chain: 2, tier: 6 }, { chain: 4, tier: 5 }, { chain: 5, tier: 4 }],
    [{ chain: 0, tier: 8 }, { chain: 1, tier: 8 }, { chain: 2, tier: 7 }, { chain: 4, tier: 5 }, { chain: 5, tier: 4 }],
  ],
  festivalSparks: 3,
  gift: {
    every: 25,
    slots: 3,
    odds: { coins: 0.5, good: 0.35, spark: 0.15 },
    goodSteps: [2, 3, 4],
    goodOdds: [0.6, 0.3, 0.1],
    coinPace: 0.5,
  },
  lanterns: [
    { n: 1, feat: { type: "tickets", count: 3 }, effect: { type: "counters", value: 3 }, isNew: true },
    { n: 2, feat: { type: "tickets", count: 25 }, effect: { type: "basketShare", value: 0.4 } },
    { n: 3, feat: { type: "tierMade", tier: 6 }, effect: { type: "shelfCap", value: 8 } },
    { n: 4, feat: { type: "tickets", count: 100 }, effect: { type: "counters", value: 4 }, isNew: true },
    { n: 5, feat: { type: "discover", count: 30 }, effect: { type: "paradeEvery", value: 480 }, isNew: true },
    { n: 6, feat: { type: "tierMade", tier: 8 }, effect: { type: "awayHours", value: 2 } },
    { n: 7, feat: { type: "merges", count: 1000 }, effect: { type: "luckyOdds", value: 20 } },
    { n: 8, feat: { type: "seasonsClosed", count: 1 }, effect: { type: "startOpen", chain: 1 }, isNew: true },
    { n: 9, feat: { type: "ladderComplete" }, effect: { type: "seasonedSteps", value: 1 } },
    { n: 10, feat: { type: "parades", count: 50 }, effect: { type: "paradeMultiplier", value: 2.5 } },
    { n: 11, feat: { type: "allMinders" }, effect: { type: "mindersStartHired" }, isNew: true },
    { n: 12, feat: { type: "tickets", count: 500 }, effect: { type: "ripeAdd", value: 0.05 } },
    { n: 13, feat: { type: "threeLineTickets", count: 50 }, effect: { type: "betaAdd", value: 0.1 } },
    { n: 14, feat: { type: "allShutters" }, effect: { type: "giftSlots", value: 4 }, isNew: true },
    { n: 15, feat: { type: "seasonsClosed", count: 3 }, effect: { type: "minderIntervalMult", value: 0.8 } },
    { n: 16, feat: { type: "tickets", count: 2000 }, effect: { type: "luckyOdds", value: 16 } },
    { n: 17, feat: { type: "discover", count: 48 }, effect: { type: "sparkTiers", value: 2 } },
    { n: 18, feat: { type: "seasonsClosed", count: 8 }, effect: { type: "festivalSparks", value: 5 } },
    { n: 19, feat: { type: "parades", count: 100 }, effect: { type: "giftEveryMult", value: 0.8 } },
    { n: 20, feat: { type: "tier8sInSeason", count: 10 }, effect: { type: "ticketPay", value: 1.05 } },
  ],
  seasons: {
    table: [
      { name: "Spring Lanterns", shape: "rectangle", character: "none" },
      { name: "Summer Fireflies", shape: "rectangle", character: "fireflies" },
      { name: "Autumn Moon", shape: "moonGate", character: "harvest" },
      { name: "Winter Embers", shape: "hearth", character: "warmGear" },
      { name: "Second Spring", shape: "rectangle", character: "lateCrowd" },
      { name: "Second Summer", shape: "moonGate", character: "marketDay" },
      { name: "Second Autumn", shape: "hearth", character: "fireflies" },
      { name: "Second Winter", shape: "rectangle", character: "harvest" },
      { name: "Third Spring", shape: "moonGate", character: "warmGear" },
      { name: "Third Summer", shape: "hearth", character: "lateCrowd" },
      { name: "Third Autumn", shape: "rectangle", character: "marketDay" },
      { name: "Third Winter", shape: "moonGate", character: "fireflies" },
      { name: "Fourth Spring", shape: "hearth", character: "harvest" },
      { name: "Fourth Summer", shape: "rectangle", character: "warmGear" },
      { name: "Fourth Autumn", shape: "moonGate", character: "lateCrowd" },
      { name: "Fourth Winter", shape: "hearth", character: "marketDay" },
    ],
    repeatFrom: 1,
    moonGateCells: [23, 24],
    fireflies: { luckyOdds: 12 },
    harvest: { threeLineShare: 0.25, betaAdd: 0.1 },
    warmGear: { ripeAdd: 0.15 },
    lateCrowd: { minderIntervalMult: 0.67 },
    marketDay: { paradeEvery: 300 },
    stepTier: 6,
    maxSteps: 1,
    familiarBase: 0.85,
    familiarMax: 4,
    openingGoods: 6,
  },
  ads: { fillLineCooldown: 300, gearRushGoods: 6, gearRushCooldown: 900, callDragonCooldown: 1200, awayBonus: 0.5 },
  away: { capHours: 4, lateHoursHours: 4 },
  advice: { newStallPhi: 40, shutterKappa: 1 },
  products: { awnings: "night_awnings", lateHours: "night_late_hours", quietEvening: "night_quiet_evening" },
};

/** The test config: the shared fields of the frozen fixture, mode "merge", the frozen test content (`MERGE_TEST_CONTENT`) with `overrides` (shallow per top-level key). */
export function mergeTestConfig(overrides: Partial<MergeContentInput> = {}): R.MergeConfig {
  const raw = { ...(baseGame as Record<string, unknown>), mode: 'merge', soundPack: null, businesses: [], upgrades: [] };
  const cfg = GameConfigSchema.parse(raw);
  cfg.economy.prestige = { ...cfg.economy.prestige, bonusPerPoint: 0 };
  cfg.economy.startingCash = 0;
  const merge = MergeSchema.parse(JSON.parse(JSON.stringify({ ...MERGE_TEST_CONTENT, ...overrides })));
  return { ...cfg, merge } as R.MergeConfig;
}

/**
 * The shared kind of a consumable the mode grants by its transaction's id (docs/design/market-round2.md
 * 1.2). Written through `string` so this file compiles whether or not the shared list of kinds holds
 * it yet.
 */
const QUOTED = 'quoted' as string as IapProduct['kind'];
const sells = (id: string, kind: IapProduct['kind'], title: string, fallbackPrice: string, value = 1): IapProduct => ({ id, kind, title, value, fallbackPrice, highlight: false });

/**
 * Lantern Row's fourteen products after the second round (market-round2.md 1.3) at their listed
 * prices, frozen as the test content is: the six that last for good on the plain route, the six
 * packs of Moonstones smallest first (`value`: their Moonstones), the Moon Pack and the Moon Card.
 */
export const MERGE_TEST_PRODUCTS: readonly IapProduct[] = [
  sells('night_awnings', 'cosmetic', 'Blue Silk Awnings', '$2.99'),
  sells('night_late_hours', 'unlock', 'Late Hours', '$3.99'),
  sells('night_quiet_evening', 'skipAds', 'Quiet Evening', '$4.99'),
  { ...sells('night_welcome', 'starterPack', 'Opening Night Pack', '$1.99'), contents: [{ type: 'gems', amount: 250 }] },
  sells('night_masters_seal', 'unlock', "Master's Seal", '$9.99'),
  sells('night_owl_bundle', 'unlock', 'Night Owl Bundle', '$12.99'),
  sells('night_stones_80', QUOTED, 'Handful of Moonstones', '$0.99', 80),
  sells('night_stones_260', QUOTED, 'Bowl of Moonstones', '$2.99', 260),
  sells('night_stones_480', QUOTED, 'Jar of Moonstones', '$4.99', 480),
  sells('night_stones_1050', QUOTED, 'Lantern of Moonstones', '$9.99', 1050),
  sells('night_stones_2300', QUOTED, 'Cartful of Moonstones', '$19.99', 2300),
  sells('night_stones_6500', QUOTED, 'Wagonload of Moonstones', '$49.99', 6500),
  sells('night_moon_pack', QUOTED, 'Moon Pack', '$2.99'),
  sells('night_moon_card', QUOTED, 'Moon Card', '$4.99'),
];

/** One reward of the frozen card: [marks, free Moonstones, free Lucky Sparks, Moon Moonstones, Moon Lucky Sparks]. */
const CARD_ROWS: readonly (readonly [number, number, number, number, number])[] = [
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

/**
 * The second round's part of the merge block, frozen with the rules' tests (market-round2.md 1.3,
 * 3.1, 4.1): the ids the block names (the six packs smallest first, the Moon Pack, the Moon Card)
 * and, in `shop`, the start after 30 paid tickets, the Loyalty Card's thirty rewards and the Moon
 * Pack's five numbers. Every other number of `shop` stays the schema's default, as in the test
 * content. A test that needs another card lays its own `shop` over it (`mergeSellingConfig`).
 */
export const MERGE_TEST_ROUND2 = {
  products: {
    ...MERGE_TEST_CONTENT.products,
    packs: ['night_stones_80', 'night_stones_260', 'night_stones_480', 'night_stones_1050', 'night_stones_2300', 'night_stones_6500'],
    moonPack: 'night_moon_pack',
    moonCard: 'night_moon_card',
  },
  shop: {
    startAfterTickets: 30,
    card: {
      marks: { ticket: 1, gold: 3 },
      tiers: CARD_ROWS.map(([at, stones, sparks, moonStones, moonSparks]) => ({ at, free: { stones, sparks }, moon: { stones: moonStones, sparks: moonSparks } })),
    },
    moonPack: { ticket: 1, gold: 3, start: 200, min: 300, cap: 600 },
  },
} satisfies Partial<MergeContentInput>;

/**
 * The test config that sells the second round: `mergeTestConfig` with `MERGE_TEST_ROUND2` (and
 * `overrides` over it, shallow per top-level key as there), selling `MERGE_TEST_PRODUCTS` at their
 * listed prices. The rules' tests of the Loyalty Card, the Moon Pack and the purchases run on it;
 * the plain test config sells another game's products and has no card.
 */
export function mergeSellingConfig(overrides: Partial<MergeContentInput> = {}): R.MergeConfig {
  const cfg = mergeTestConfig({ ...MERGE_TEST_ROUND2, ...overrides });
  return { ...cfg, monetization: { ...cfg.monetization, iap: { ...cfg.monetization.iap, products: MERGE_TEST_PRODUCTS.map((p) => ({ ...p })) } } };
}

/** A shared state shaped like economy.createInitialState's, without importing economy.ts. */
export function baseGameState(now: number, seed = 12345): GameState {
  return {
    version: 2,
    cash: 0,
    gems: 0,
    runEarnings: 0,
    lifetimeEarnings: 0,
    prestigePoints: 0,
    prestigeCount: 0,
    venues: {},
    activeVenue: 'main',
    upgrades: [],
    boostUntil: 0,
    rush: { until: 0, readyAt: 0 },
    storySeen: [],
    entitlements: { noAds: false, skipRewarded: false, products: [], multipliers: {} },
    daily: { lastClaimDay: null, streak: 0 },
    cards: {},
    chests: { owned: {}, freeAnchor: 0, freeClaimed: 0, adDay: null, adCount: 0, adNextAt: 0, sinceEpic: 0, sinceLegendary: 0, seed: seed ^ 0x4348, opened: {} },
    missions: { slots: [], completed: {}, total: 0, day: null, doneToday: 0 },
    deals: {},
    dailyShop: { day: null, offerIds: [], bought: [] },
    rng: seed >>> 0,
    stats: { taps: 0, adsWatched: 0, playSeconds: 0, firstOpenAt: now, served: 0, levelsBought: 0, hires: 0, chestsOpened: 0, bonusCaught: 0, rushes: 0, sessions: 0, venuesEver: 1, clockHigh: now },
    lastSavedAt: now,
  };
}

/** A new merge game (the rules' own create). */
export function freshState(cfg: R.MergeConfig = mergeTestConfig(), seed = 12345, now = FIXTURE_NOW): R.MergeGame {
  return R.withMergeFields(cfg, baseGameState(now, seed));
}

// ------------------------------------------------------------------------- building hand-made states

const g8 = (c: number, k: number): R.Good => ({ c, k });
const baseOf = (cfg: R.MergeConfig, level: number) => Math.min(cfg.merge.gear.maxBase, 1 + Math.floor((level - 1) / cfg.merge.gear.step));

/** A ticket line in short form: [chain, tier] or [chain, tier, filled]; or a full TicketLine. */
export type LineDesc = [number, number] | [number, number, boolean] | R.TicketLine;

/**
 * A mid-game state in a few words, for the rules' tests, the screens and the bot (`mergeState`).
 * Everything left out takes the fresh game's value (the clock 0, no cash, the Grill alone at
 * level 1, the first season, nothing lit). Chains not listed stay closed; a listed chain is open.
 */
export interface MergeDesc {
  /** Game clock (stats.playSeconds) and the season clock's start (default: the season started at 0). */
  clock?: number;
  seasonStartedAt?: number;
  season?: number;
  cash?: number;
  seed?: number;
  /** Open chains: gear, stall and minder levels (default 1, 1, 0), best (default: maxPop, raised to the highest good of the chain on the board), shelf tiers, a waiting gear, seasoned steps. */
  chains?: { c: number; gear?: number; stall?: number; minder?: number; best?: number; shelf?: number[]; waiting?: boolean; seasoned?: number }[];
  /** Shutters opened per group (default none). */
  shutters?: number[];
  /** Goods on the board: [cell, good] or [cell, chain, tier]. With `goods` given the opening goods go. */
  goods?: ([number, R.Good] | [number, number, number])[];
  /** Cells the season's shape blocks. */
  blocks?: number[];
  /** Tickets per counter (null: empty and drawing after 2 s); padded with empty counters to the count the lanterns allow. */
  counters?: (LineDesc[] | null)[];
  /** The counter whose ticket is the Parade's gold one. */
  gold?: number;
  lanterns?: number[];
  feats?: Partial<R.Feats>;
  /** Festival lines already filled (indices), or true for all (sets filledAt to the clock). */
  festivalFilled?: number[] | true;
  giftBoxes?: R.GiftBox[];
  ticketsToBox?: number;
  pendingGoods?: R.Good[];
  luckySparks?: number;
  till?: number;
  /** The opening script's stage (default 'done'). */
  script?: R.OpeningScript;
  /** Owned products (`entitlements.products`); the state's `perks` follow them. */
  products?: string[];
  /** Moonstones held (the shared `gems`; default: a new game's `shop.startStones`), as if a pack had been bought: not in the mode's ledger. */
  stones?: number;
  /** The Loyalty Card, laid over a new card (number 1, nothing on it). */
  card?: Partial<R.CardState>;
  /** The Moon Pack, laid over a first one (`shop.moonPack.start` in it, none bought). */
  moonPack?: Partial<R.MoonPackState>;
  /**
   * Quotes and granted transactions (`merge.paid`): the lists as given, `n` at least the highest
   * quote number in them, and every quote knowing the ledger's ids of its product (as the rules
   * keep it). The Moonstones the ledger's entries gave are booked under their source ('pack',
   * 'moonPack', 'moon') and as spent since, so `stones` still says what is held.
   */
  paid?: Partial<R.PaidState>;
}

const toLine = (l: LineDesc): R.TicketLine => (Array.isArray(l) ? { c: l[0], k: l[1], filled: !!l[2] } : { ...l });

/** The number of a quote's id (`q7` gives 7), 0 for anything else. */
const quoteNo = (id: string | undefined) => Number(/^q(\d+)$/.exec(id ?? '')?.[1] ?? 0);

/** `merge.paid` from a description, with the Moonstone ledger its entries imply (see `MergeDesc.paid`). */
function withPaid(m0: R.MergeState, d: Partial<R.PaidState>): Pick<R.MergeState, 'paid' | 'mstats'> {
  const ledger = (d.ledger ?? []).map((e) => ({ ...e, gave: { ...e.gave } }));
  const pending = (d.pending ?? []).map((q) => ({ ...q, known: [...q.known, ...ledger.filter((e) => e.product === q.product && !q.known.includes(e.txId)).map((e) => e.txId)] }));
  const n = Math.max(d.n ?? 0, ...pending.map((q) => quoteNo(q.id)), ...ledger.map((e) => quoteNo(e.quote)));
  const stones = { ...m0.mstats.stones };
  for (const e of ledger) {
    const source = e.what.kind === 'pack' ? 'pack' : e.what.kind === 'moonPack' ? 'moonPack' : 'moon';
    stones[source] += e.gave.stones;
    stones.spend -= e.gave.stones;
  }
  return { paid: { pending, ledger, n }, mstats: { ...m0.mstats, stones } };
}

/**
 * Builds the state a description gives (see `MergeDesc`), on top of the rules' own fresh state, so
 * every field the rules keep is present and consistent: clocks one interval ahead, shelves that
 * release, empty counters that draw, the Ladder Book holding every tier up to each best. Check the
 * result with `fixtureProblems` when the description is new.
 */
export function mergeState(cfg: R.MergeConfig, d: MergeDesc): R.MergeGame {
  const clock = d.clock ?? 0;
  const g0 = freshState(cfg, d.seed ?? 12345);
  const m0 = g0.merge;
  const shutters = d.shutters ?? cfg.merge.board.shutterGroups.map(() => 0);
  const board = m0.board.map((c) => (c === 'shutter' ? 'shutter' : d.goods ? null : c)) as R.Cell[];
  cfg.merge.board.shutterGroups.forEach((grp, i) => grp.cells.slice(0, shutters[i] ?? 0).forEach((cell) => (board[cell] = null)));
  for (const b of d.blocks ?? []) if (board[b] !== 'shutter') board[b] = 'block';
  const goods: [number, R.Good][] = (d.goods ?? []).map((x) => (x.length === 3 ? [x[0], g8(x[1], x[2])] : [x[0], { ...x[1] }]));
  for (const [cell, good] of goods) board[cell] = good;
  const specs = d.chains ?? [{ c: 0 }];
  const neutral = R.currentMods(cfg, m0);
  const chains = m0.chains.map((ch, c) => {
    const spec = specs.find((x) => x.c === c);
    if (!spec) return c === 0 && !d.chains ? { ...ch, nextPopAt: clock + 2, nextSaleAt: clock + 7 } : { ...ch, open: false, best: 0, shelf: [], waiting: false };
    const gear = spec.gear ?? 1;
    const top = goods.filter(([, gd]) => gd.c === c).reduce((a, [, gd]) => Math.max(a, gd.k), 0);
    const shelf = spec.shelf ?? [];
    return {
      ...ch,
      open: true,
      gear,
      stall: spec.stall ?? 1,
      minder: spec.minder ?? 0,
      best: Math.max(spec.best ?? R.maxPopAt(cfg, neutral, gear), top, ...shelf),
      shelf,
      waiting: !!spec.waiting,
      seasoned: spec.seasoned ?? 0,
      nextPopAt: clock + 2,
      nextSaleAt: clock + 7,
      releaseAt: shelf.length ? clock + 0.5 : null,
      blockedAt: null,
    };
  });
  const book = m0.book.map((row, c) => row.map((_, k) => k + 1 <= chains[c].best));
  let id = 1;
  const lanterns = d.lanterns ?? [];
  const allowed = lanterns.includes(4) ? 4 : lanterns.includes(1) ? 3 : cfg.merge.tickets.counters;
  const descs = (d.counters ?? []).slice();
  while (descs.length < allowed) descs.push(null);
  const counters: R.Counter[] = descs.map((lines, j) => ({
    ticket: lines ? { id: id++, lines: lines.map(toLine), gold: d.gold === j, customer: j % cfg.merge.tickets.customers.length, coat: j % cfg.merge.tickets.coats } : null,
    refillAt: lines ? null : clock + 2,
    blockedAt: null,
    notTonightAt: clock,
  }));
  const seasonStartedAt = d.seasonStartedAt ?? 0;
  const allFilled = d.festivalFilled === true;
  const festival = { lines: m0.festival.lines.map((l, i) => ({ ...l, filled: allFilled || (Array.isArray(d.festivalFilled) && d.festivalFilled.includes(i)) })), filledAt: allFilled ? clock : null };
  const pendingGoods = d.pendingGoods ?? [];
  const merge: R.MergeState = {
    ...m0,
    season: d.season ?? 0,
    seasonStartedAt,
    till: d.till ?? 0,
    tillAt: seasonStartedAt + 60 * (Math.floor((clock - seasonStartedAt) / 60) + 1),
    board,
    shuttersOpened: shutters.slice(),
    chains,
    counters,
    nextTicketId: id,
    script: d.script ?? 'done',
    festival,
    paradeAt: d.gold !== undefined ? cfg.merge.parade.first : Math.max(cfg.merge.parade.first, clock - seasonStartedAt + 120),
    gift: { ...m0.gift, boxes: d.giftBoxes ?? [], ticketsToBox: d.ticketsToBox ?? m0.gift.ticketsToBox, pendingGoods, nextAt: pendingGoods.length ? clock : null, blockedAt: null },
    luckySparks: d.luckySparks ?? 0,
    book,
    lanterns: lanterns.slice(),
    feats: { ...m0.feats, ...d.feats },
    ads: { fillLine: clock, gearRush: clock, callDragon: clock, stones: clock, giftDouble: clock },
    recent: { at: Math.floor(clock / 5), coins: m0.recent.coins.map((row) => row.slice()) },
    freedAt: clock,
    changedAt: clock,
    // The perks mirror the owned products (src/engine/merge/perks.ts), as create and reconcile keep them.
    perks: R.perksFor(cfg, d.products ?? []),
    card: { ...m0.card, ...d.card },
    moonPack: { ...m0.moonPack, ...d.moonPack },
    ...(d.paid ? withPaid(m0, d.paid) : {}),
  };
  const cash = d.cash ?? 0;
  return {
    ...g0,
    cash,
    runEarnings: cash * 3,
    lifetimeEarnings: cash * 3,
    entitlements: { ...g0.entitlements, products: (d.products ?? []).slice() },
    ...(d.stones !== undefined ? { gems: d.stones } : {}),
    stats: { ...g0.stats, playSeconds: clock },
    merge,
  };
}

const line = (c: number, k: number, filled = false): R.TicketLine => ({ c, k, filled });

/** The skeleton's name for `mergeState` with the fixtures' shape. */
function build(cfg: R.MergeConfig, s: MergeDesc): R.MergeGame {
  return mergeState(cfg, s);
}

const HOUR_MS = 3_600_000;

/**
 * What the three mid-game fixtures hold in `merge.paid` (docs/design/market-round2.md 1.4): one
 * waiting quote, one old quote (its one line already closed) and two ledger entries the player has
 * been told about, so nothing of it shows by itself in a preview. The product ids are the config's
 * own; where a config names none (the schema's default has no pack, and a test may hand over an
 * unparsed `products` block) the frozen ones stand in, and a pack's Moonstones are its listed
 * `value`, else the frozen one. Plain state: the purchase rules are ./merge/paid.ts.
 */
function paidFixtures(cfg: R.MergeConfig) {
  const named = cfg.merge.products as Partial<R.MergeConfig['merge']['products']>;
  const frozen = MERGE_TEST_ROUND2.products;
  const packs = named.packs?.length ? named.packs : frozen.packs;
  const pack = (i: number) => packs[Math.min(i, packs.length - 1)];
  const stonesOf = (id: string) => cfg.monetization.iap.products.find((p) => p.id === id)?.value ?? MERGE_TEST_PRODUCTS.find((p) => p.id === id)?.value ?? 80;
  const ago = (hours: number) => FIXTURE_NOW - hours * HOUR_MS;
  const quote = (id: string, product: string, what: R.PaidWhat, state: R.PendingQuote['state'], hours: number): R.PendingQuote => ({ id, product, atMs: ago(hours), askedMs: ago(hours), known: [], state, wait: 'pending', told: state === 'old', what });
  const packQuote = (id: string, i: number, state: R.PendingQuote['state'], hours: number) => quote(id, pack(i), { kind: 'pack', stones: stonesOf(pack(i)) }, state, hours);
  const bought = (txId: string, quoteId: string, i: number, hours: number): R.PaidEntry => {
    const stones = stonesOf(pack(i));
    return { txId, product: pack(i), quote: quoteId, what: { kind: 'pack', stones }, purchasedMs: ago(hours), gave: { stones, sparks: 0, card: null, banked: false, readyStones: 0, readySparks: 0 }, seen: true, late: false };
  };
  const moonPack = named.moonPack ?? frozen.moonPack;
  const moonCard = named.moonCard ?? frozen.moonCard;
  return {
    // Two packs bought days ago; a third Buy never answered (old); the smallest pack waits for approval since two hours.
    minute3: { pending: [packQuote('q1', 1, 'old', 100), packQuote('q4', 0, 'waiting', 2)], ledger: [bought('tx-minute3-1', 'q2', 0, 96), bought('tx-minute3-2', 'q3', 1, 90)] },
    // The card has just started (30 paid tickets): a Moon Card asked for it days ago was never answered (old); a pack waits.
    minute10: { pending: [quote('q2', moonCard, { kind: 'moonCard', card: 1 }, 'old', 80), packQuote('q4', 2, 'waiting', 2)], ledger: [bought('tx-minute10-1', 'q1', 0, 120), bought('tx-minute10-2', 'q3', 1, 30)] },
    // The first Moon Pack was bought at 412 (a first Buy at 380 was never answered: old); a pack was bought; a larger pack waits.
    festivalNear: {
      pending: [quote('q1', moonPack, { kind: 'moonPack', shown: 380 }, 'old', 100), packQuote('q5', 3, 'waiting', 2)],
      ledger: [{ txId: 'tx-festival-1', product: moonPack, quote: 'q2', what: { kind: 'moonPack', shown: 412 }, purchasedMs: ago(60), gave: { stones: 412, sparks: 0, card: null, banked: false, readyStones: 0, readySparks: 0 }, seen: true, late: false } satisfies R.PaidEntry, bought('tx-festival-2', 'q4', 0, 50)],
    },
  };
}

/** The hand-made states (see the file comment). Built from `cfg` (default: the starting content). */
export function mergeFixtures(cfg: R.MergeConfig = mergeTestConfig()) {
  const fresh = freshState(cfg);
  const paid = paidFixtures(cfg);
  // The Loyalty Card of the late fixture: 380 tickets after the 30th, 14 of them the Parade's (3 marks each); the
  // first seven rewards claimed, two waiting. Only in a game that has a card (no claim fits an empty table).
  const tiers = cfg.merge.shop.card.tiers;
  const lateCard: Partial<R.CardState> = tiers.length ? { marks: 408, claimedFree: Math.min(7, tiers.filter((t) => t.at <= 408).length) } : {};
  // Its Moon Pack: the second one (the first was bought at 412), grown by the 196 marks since.
  const latePack: R.MoonPackState = { stones: Math.min(cfg.merge.shop.moonPack.cap, 196), bought: 1 };
  const minute3 = build(cfg, {
    clock: 180,
    cash: 64,
    chains: [
      { c: 0, gear: 3, stall: 1, minder: 0, best: 4 },
      { c: 1, gear: 1, stall: 1, minder: 0, best: 1 },
    ],
    shutters: [2, 0, 0, 0],
    goods: [[17, g8(0, 1)], [16, g8(0, 2)], [18, g8(0, 2)], [15, g8(0, 3)], [24, g8(1, 1)], [44, g8(0, 1)]],
    counters: [[line(0, 3)], [line(1, 2)], [line(0, 4), line(0, 2, true)]],
    lanterns: [1],
    feats: { tickets: 8, merges: 22 },
    ticketsToBox: 2,
    paid: paid.minute3,
  });
  const minute10 = build(cfg, {
    clock: 600,
    cash: 410,
    chains: [
      { c: 0, gear: 5, stall: 2, minder: 1, best: 5, shelf: [1] },
      { c: 1, gear: 5, stall: 3, minder: 1, best: 5 },
      { c: 2, gear: 3, stall: 2, minder: 0, best: 3 },
    ],
    shutters: [6, 2, 0, 0],
    goods: [[14, g8(0, 2)], [15, g8(0, 3)], [16, g8(0, 1)], [17, g8(1, 2)], [18, g8(1, 3)], [19, g8(2, 1)], [23, g8(2, 2)], [21, g8(0, 4)], [22, g8(1, 1)], [30, g8(2, 1)], [45, g8(1, 4)]],
    counters: [[line(0, 4)], [line(1, 4), line(0, 3)], [line(2, 3), line(1, 5), line(0, 5)]],
    gold: 2,
    lanterns: [1, 2],
    feats: { tickets: 30, merges: 140, parades: 0 },
    giftBoxes: [{ coins: 90, slots: [{ kind: 'coins' }, { kind: 'good', good: g8(0, 3) }, { kind: 'spark' }] }],
    ticketsToBox: 10,
    paid: paid.minute10,
  });
  const festivalNear = build(cfg, {
    clock: 9600,
    cash: 182_000,
    chains: [
      { c: 0, gear: 24, stall: 14, minder: 4, best: 8 },
      { c: 1, gear: 21, stall: 12, minder: 4, best: 8 },
      { c: 2, gear: 14, stall: 9, minder: 3, best: 6 },
      { c: 3, gear: 11, stall: 5, minder: 2, best: 6 },
      { c: 4, gear: 3, stall: 2, minder: 1, best: 4 },
    ],
    shutters: [6, 8, 6, 6],
    goods: [[0, g8(4, 1)], [1, g8(4, 2)], [8, g8(4, 3)], [14, g8(3, 3)], [15, g8(3, 4)], [16, g8(2, 4)], [17, g8(2, 3)], [22, g8(1, 6)], [23, g8(0, 6)], [29, g8(4, 2)]],
    counters: [[line(4, 3)], [line(3, 5), line(2, 5)], [line(0, 7)], [line(1, 7), line(4, 4)]],
    lanterns: [1, 2, 3, 4, 5, 6, 14],
    feats: { tickets: 410, merges: 2600, parades: 14 },
    festivalFilled: [0, 1, 2],
    card: lateCard,
    moonPack: latePack,
    paid: paid.festivalNear,
  });
  return { fresh, minute3, minute10, festivalNear };
}

/**
 * What a reachable state keeps, as a list of broken invariants ([] = valid): 56 cells; open cells
 * and shutters as `shuttersOpened` says; goods of open chains only, at tiers 1 to 8 (M51: a gift,
 * shutter or returned good may lie above best); the Ladder Book holds each best tier and every good on the board; counters as the lit lanterns allow;
 * every unfilled ticket line inside bound (a) (k ≤ min(8, best + 1)) and (d1) (k ≥ b + 1) unless the
 * ticket is scripted; at most one gold ticket; shelves within their cap; no Pocket field (M5); and
 * the load invariants of the Loyalty Card, the Moon Pack and `merge.paid` (`keptProblems`).
 * With `afterPlay` the draw-time bound (d1) is not checked (a gear level bought after the draw may
 * lift the base tier under a waiting line, which is a reachable state). A check for fixtures and
 * tests, not a rule: the rules packages add invariants as they build them.
 */
export function fixtureProblems(cfg: R.MergeConfig, g: R.MergeGame, opts: { afterPlay?: boolean } = {}): string[] {
  const out: string[] = [];
  const m = g.merge;
  const mc = cfg.merge;
  if (m.board.length !== R.BOARD_CELLS) out.push(`board has ${m.board.length} cells`);
  mc.board.shutterGroups.forEach((grp, i) => {
    grp.cells.forEach((cell, n) => {
      const shut = m.board[cell] === 'shutter';
      if (n < m.shuttersOpened[i] && shut) out.push(`shutter ${cell} of group ${i} is counted open but shut`);
      if (n >= m.shuttersOpened[i] && !shut) out.push(`cell ${cell} of group ${i} is open but not counted`);
    });
  });
  m.board.forEach((cell, i) => {
    if (!R.isGood(cell)) return;
    const ch = m.chains[cell.c];
    if (!ch?.open) out.push(`cell ${i}: a good of closed chain ${cell.c}`);
    if (cell.k < 1 || cell.k > 8) out.push(`cell ${i}: tier ${cell.k}`);
    if (!m.book[cell.c]?.[cell.k - 1]) out.push(`cell ${i}: (${cell.c}, ${cell.k}) on the board but not in the Ladder Book`);
  });
  m.chains.forEach((ch, c) => {
    // The Book holds what was made: the best tier, and (below) every good on the board. A placed good
    // two tiers above best (a shutter's b + 2) stamps only itself: the tier between was never made.
    if (ch.best > 0 && !m.book[c][ch.best - 1]) out.push(`book misses chain ${c} tier ${ch.best} (its best)`);
    if (ch.shelf.length > (m.lanterns.includes(3) ? 8 : mc.gear.shelf)) out.push(`chain ${c}: shelf of ${ch.shelf.length}`);
    if (!ch.open && (ch.best !== 0 || ch.shelf.length)) out.push(`closed chain ${c} has a best tier or a shelf`);
  });
  const counters = m.lanterns.includes(4) ? 4 : m.lanterns.includes(1) ? 3 : mc.tickets.counters;
  if (m.counters.length !== counters) out.push(`${m.counters.length} counters, lanterns allow ${counters}`);
  let gold = 0;
  m.counters.forEach((ctr, j) => {
    const t = ctr.ticket;
    if (!t) return;
    if (t.gold) gold++;
    if (t.lines.length < 1 || t.lines.length > 3) out.push(`counter ${j}: ${t.lines.length} lines`);
    for (const l of t.lines) {
      if (l.filled) continue;
      const ch = m.chains[l.c];
      if (!ch?.open) out.push(`counter ${j}: a line of closed chain ${l.c}`);
      else if (l.k > Math.min(8, ch.best + 1)) out.push(`counter ${j}: line (${l.c}, ${l.k}) breaks (a), best ${ch.best}`);
      // (d1) holds at the draw; a gear level bought later may lift the base under a waiting line, so after play it is not an invariant.
      else if (!opts.afterPlay && !t.scripted && l.k < baseOf(cfg, ch.gear) + 1) out.push(`counter ${j}: line (${l.c}, ${l.k}) breaks (d1)`);
    }
  });
  if (gold > 1) out.push(`${gold} gold tickets out`);
  // The clocks a running state keeps (the tick's queue never stalls on them).
  const clock = g.stats.playSeconds ?? 0;
  m.chains.forEach((ch, c) => {
    if (!ch.open) return;
    if (ch.shelf.length && ch.releaseAt === null && ch.blockedAt === null) out.push(`chain ${c}: a shelf with no release and no block`);
    if (ch.waiting && ch.shelf.length < (m.lanterns.includes(3) ? 8 : mc.gear.shelf)) out.push(`chain ${c}: waiting with room on its shelf`);
    if (![ch.nextPopAt, ch.nextSaleAt].every(Number.isFinite)) out.push(`chain ${c}: a clock that is not a number`);
    if (ch.gear < 1 || ch.gear > mc.costs.gearMaxLevel) out.push(`chain ${c}: gear level ${ch.gear}`);
  });
  m.counters.forEach((ctr, j) => {
    // M42: while the opening script waits every empty counter is held; after it, an empty counter always has a draw coming.
    if (m.script !== 'done' && !ctr.ticket && (ctr.refillAt !== null || ctr.blockedAt !== null)) out.push(`counter ${j}: an ordinary draw coming while the opening script waits (M42)`);
    if (m.script !== 'done' && ctr.ticket && !ctr.ticket.scripted) out.push(`counter ${j}: an ordinary ticket while the opening script waits (M42)`);
    if (m.script === 'done' && !ctr.ticket && ctr.refillAt === null && ctr.blockedAt === null) out.push(`counter ${j}: empty with no draw coming`);
  });
  const ids = m.counters.flatMap((ctr) => (ctr.ticket ? [ctr.ticket.id] : []));
  if (new Set(ids).size !== ids.length) out.push('two tickets share an id');
  if (ids.some((x) => x >= m.nextTicketId)) out.push('a ticket id at or above nextTicketId');
  if (m.basketUndo && m.board[m.basketUndo.cell] !== null) out.push('the undo chip reserves a cell that is not empty');
  if (m.gift.pendingGoods.length && m.gift.nextAt === null && m.gift.blockedAt === null) out.push('pending gift goods with no placement coming');
  if (!Number.isFinite(g.cash) || g.cash < 0) out.push(`cash ${g.cash}`);
  if (m.tillAt <= clock - mc.minders.tillRoll) out.push('the till roll is more than a minute late');
  if ('pocket' in (m as unknown as Record<string, unknown>)) out.push('a Pocket field (cut by Decision M5)');
  // docs/design/market-monetization.md: Moonstones whole and never negative; the perks mirror the owned products;
  // the coins an ad could double never negative; the daily gift's day and streak whole.
  if (!Number.isInteger(g.gems) || g.gems < 0) out.push(`gems ${g.gems}`);
  if (m.perks?.pay !== R.perksFor(cfg, g.entitlements?.products).pay) out.push(`perks.pay ${m.perks?.pay} does not follow the owned products`);
  if (!(m.gift.bonus >= 0)) out.push(`gift.bonus ${m.gift.bonus}`);
  if (!Number.isInteger(m.daily?.day) || !Number.isInteger(m.daily?.streak) || m.daily.day < 0 || m.daily.streak < 0) out.push('the daily gift keeps a day or a streak that is not a whole number');
  if (typeof m.welcomeShown !== 'boolean') out.push('welcomeShown is not a boolean');
  for (const kind of ['fillLine', 'gearRush', 'callDragon', 'stones', 'giftDouble'] as const) if (!Number.isFinite(m.ads[kind])) out.push(`ads.${kind} is not a time`);
  out.push(...keptProblems(cfg, m));
  return out;
}

/**
 * The load invariants of docs/design/market-round2.md 1.4 and 3.3 (they hold for every state the
 * rules reach and for every repaired save): the Loyalty Card and the Moon Pack inside their ranges
 * (the card's claims never ahead of the rewards reached, the Moon side never ahead of the free side
 * and claimed only with the Moon Card); the ledger's transaction ids non-empty, each once; every
 * quote well formed, numbered at most `n`, naming no card above the current one, and knowing the
 * ledger's ids of its product (a granted transaction can never be a quote's).
 */
function keptProblems(cfg: R.MergeConfig, m: R.MergeState): string[] {
  const out: string[] = [];
  const whole = (x: unknown): x is number => Number.isInteger(x) && (x as number) >= 0;
  const text = (x: unknown): x is string => typeof x === 'string' && x.length > 0;
  const tiers = cfg.merge.shop.card.tiers;
  const size = tiers.length;
  const cap = cfg.merge.shop.moonPack.cap;
  const card = m.card;
  if (!card || ![card.n, card.marks, card.banked, card.claimedFree, card.claimedMoon].every(whole) || card.n < 1 || card.banked > R.BANKED_MAX || typeof card.moon !== 'boolean') out.push(`the Loyalty Card keeps a number that is not whole or is outside its range: ${JSON.stringify(card)}`);
  else {
    const reached = tiers.filter((t) => t.at <= card.marks).length;
    if (card.claimedFree > size || card.claimedMoon > size) out.push(`the Loyalty Card has claimed ${card.claimedFree} and ${card.claimedMoon} of ${size} rewards`);
    else if (card.claimedFree > reached) out.push(`the Loyalty Card has claimed ${card.claimedFree} rewards and its ${card.marks} marks have reached ${reached}`);
    if (card.claimedMoon > card.claimedFree) out.push(`the Loyalty Card's Moon side (${card.claimedMoon} claimed) is ahead of its free side (${card.claimedFree})`);
    if (card.claimedMoon > 0 && !card.moon) out.push(`the Loyalty Card has claimed ${card.claimedMoon} rewards of a Moon side it has no Moon Card for`);
  }
  const pack = m.moonPack;
  if (!pack || !whole(pack.stones) || pack.stones > cap || !whole(pack.bought)) out.push(`the Moon Pack is outside its range (0 to ${cap}): ${JSON.stringify(pack)}`);
  const paid = m.paid;
  if (!paid || !Array.isArray(paid.pending) || !Array.isArray(paid.ledger) || !whole(paid.n)) return [...out, 'merge.paid is not two lists and a count'];
  const txIds = paid.ledger.map((e) => e.txId);
  if (!txIds.every(text)) out.push('a ledger entry without a transaction id');
  if (new Set(txIds).size !== txIds.length) out.push('a transaction id is in the ledger twice');
  for (const e of paid.ledger) {
    const g = e.gave;
    if (!g || ![g.stones, g.sparks, g.readyStones, g.readySparks].every(whole) || !(g.card === null || (whole(g.card) && g.card >= 1)) || typeof g.banked !== 'boolean') out.push(`ledger entry ${e.txId}: what it gave cannot be read`);
    if (typeof e.seen !== 'boolean' || typeof e.late !== 'boolean' || typeof e.product !== 'string' || typeof e.quote !== 'string' || !(e.purchasedMs === null || Number.isFinite(e.purchasedMs))) out.push(`ledger entry ${e.txId}: a field of the wrong kind`);
    if (quoteNo(e.quote) > paid.n) out.push(`ledger entry ${e.txId} took quote ${e.quote}, numbered above merge.paid.n = ${paid.n}`);
  }
  const ids = paid.pending.map((q) => q.id);
  if (new Set(ids).size !== ids.length) out.push('two quotes share an id');
  for (const q of paid.pending) {
    const name = `quote ${q.id}`;
    if (!(quoteNo(q.id) >= 1)) out.push(`${name}: its id is not q<n>`);
    else if (quoteNo(q.id) > paid.n) out.push(`${name} is numbered above merge.paid.n = ${paid.n}`);
    if (!text(q.product)) out.push(`${name}: no product`);
    if (!['open', 'waiting', 'old'].includes(q.state) || !(q.wait === null || q.wait === 'pending' || q.wait === 'unconfirmed') || typeof q.told !== 'boolean') out.push(`${name}: its state, its wait or its told mark cannot be read`);
    if (!(Number.isFinite(q.atMs) && q.atMs >= 0 && Number.isFinite(q.askedMs) && q.askedMs >= 0)) out.push(`${name}: a time that is no time`);
    if (!Array.isArray(q.known) || !q.known.every(text)) out.push(`${name}: its known ids are not a list of ids`);
    else for (const e of paid.ledger) if (e.product === q.product && !q.known.includes(e.txId)) out.push(`${name} does not know the granted transaction ${e.txId} of its product`);
    const w = q.what;
    if (w?.kind === 'pack' ? !(whole(w.stones) && w.stones > 0) : w?.kind === 'moonPack' ? !(whole(w.shown) && w.shown <= cap) : w?.kind === 'moonCard' ? !(whole(w.card) && w.card >= 1) : true) out.push(`${name}: what it froze cannot be read: ${JSON.stringify(w)}`);
    // A Moon Card is quoted for the card the player is on, and the card's number only rises.
    else if (w.kind === 'moonCard' && card && w.card > card.n) out.push(`${name} names card ${w.card}, above the current card ${card.n}`);
  }
  return out;
}

/**
 * `merge.paid` as the next start reads it (docs/design/market-round2.md 1.4, "At a load"), said here
 * WITHOUT the save's reader, so that a test can hold the reader to it. At a load no sheet can be up,
 * so a quote saved `open` is a sheet that was left: `old`, of the group that was left (`wait` null)
 * and told (it shows no line; it is matched as before). Then the rules' own bound of the old
 * quotes (amendment 1): of each product, each of the two groups (those that waited for the store,
 * `wait` not null, and the others) keeps its newest three, the list's order. Everything else exactly
 * as saved: every other field of every quote, the ledger, the count. A check for tests, not a rule.
 */
export function paidAsLoaded(paid: R.PaidState): R.PaidState {
  const read = paid.pending.map((q): R.PendingQuote => (q.state === 'open' ? { ...q, state: 'old', wait: null, told: true } : q));
  const sameGroup = (a: R.PendingQuote, b: R.PendingQuote) => a.product === b.product && (a.wait === null) === (b.wait === null);
  const pending = read.filter((q, i) => q.state !== 'old' || read.filter((o, k) => k > i && o.state === 'old' && sameGroup(o, q)).length < 3);
  return { ...paid, pending };
}

// ------------------------------------------------------------------------- the drop table of 2.5

/** One row of 2.5's drop table as a situation: a state, the dragged (or armed) cell, the target's code, what must happen. */
export interface DropRow {
  name: string;
  game: R.MergeGame;
  from: number;
  /** The hit test's number for the target (types.ts TargetCode), as the drag and the tap-tap both hand it over. */
  code: R.TargetCode;
  kind: R.DropResult['kind'];
  reason?: Extract<R.DropResult, { kind: 'return' }>['reason'];
}

/**
 * Every row of the drop table of 2.5 (without the Pocket, M5) as a situation, for
 * src/engine/merge/drop.test.ts (the drag: the hit test's code into `dropAt`) and
 * src/modes/merge/wiring.test.ts (the tap-tap: arm a cell, tap a target, the store's `dropAt`).
 * A second finger cancels the drag in the screens: no drop happens, so it has no row here.
 */
export function dropRows(cfg: R.MergeConfig): DropRow[] {
  const c = R.cellAt;
  const base = (extra: Partial<MergeDesc> = {}) =>
    mergeState(cfg, {
      clock: 200,
      cash: 1000,
      chains: [{ c: 0, gear: 3, best: 8 }, { c: 1, gear: 1, best: 4 }],
      goods: [
        [c(2, 0), 0, 1],
        [c(2, 1), 0, 1],
        [c(2, 2), 0, 2],
        [c(2, 3), 1, 3],
        [c(3, 0), 0, 8],
        [c(3, 1), 0, 8],
        [c(3, 2), 0, 4],
      ],
      counters: [[[0, 2], [0, 4]], [[1, 4]]],
      festivalFilled: [],
      ...extra,
    });
  const g = base();
  const fest = g.merge.festival.lines[0];
  const withFestGood = base({ goods: [[c(4, 4), fest.c, fest.k], [c(2, 0), 0, 1]] });
  const withBlock = { ...g, merge: { ...g.merge, board: g.merge.board.map((x, i) => (i === c(5, 5) ? ('block' as const) : x)) } };
  const reserved = { ...g, merge: { ...g.merge, board: g.merge.board.map((x, i) => (i === c(5, 0) ? null : x)), basketUndo: { cell: c(5, 0), good: { c: 0, k: 1 }, refund: 1, until: 203 } } };
  return [
    { name: 'an identical good below tier 8: merge', game: g, from: c(2, 0), code: c(2, 1), kind: 'merge' },
    { name: 'an empty open cell: move', game: g, from: c(2, 0), code: c(4, 0), kind: 'move' },
    { name: 'a different good: swap', game: g, from: c(2, 0), code: c(2, 3), kind: 'swap' },
    { name: 'a ticket with an unfilled line of exactly (c, k): the line fills', game: g, from: c(2, 2), code: R.TARGET_COUNTER, kind: 'lineFill' },
    { name: 'a ticket with no matching line: the ticket shakes', game: g, from: c(2, 0), code: R.TARGET_COUNTER + 1, kind: 'ticketShake' },
    { name: 'the Festival banner with an unfilled line of exactly (c, k): the line fills', game: withFestGood, from: c(4, 4), code: R.TARGET_FESTIVAL, kind: 'festivalFill' },
    { name: 'the Festival banner with no matching line: returns', game: g, from: c(2, 0), code: R.TARGET_FESTIVAL, kind: 'return', reason: 'noLine' },
    { name: 'the Basket: sold, an undo chip', game: g, from: c(2, 0), code: R.TARGET_BASKET, kind: 'basket' },
    { name: 'a tier 8 on a tier 8: returns', game: g, from: c(3, 0), code: c(3, 1), kind: 'return', reason: 'tierMax' },
    { name: 'a shutter: returns', game: g, from: c(2, 0), code: c(7, 0), kind: 'return', reason: 'closedCell' },
    { name: 'a block: returns', game: withBlock, from: c(2, 0), code: c(5, 5), kind: 'return', reason: 'closedCell' },
    { name: 'the cell an undo chip reserves: returns', game: reserved, from: c(2, 0), code: c(5, 0), kind: 'return', reason: 'reserved' },
    { name: 'the street background, a stall front, a bar or outside: returns', game: g, from: c(2, 0), code: R.TARGET_NONE, kind: 'return', reason: 'noTarget' },
    { name: 'an empty counter: returns', game: base({ counters: [[[0, 2]], null] }), from: c(2, 0), code: R.TARGET_COUNTER + 1, kind: 'return', reason: 'noTarget' },
    { name: 'its own cell: returns', game: g, from: c(2, 0), code: c(2, 0), kind: 'return', reason: 'sameCell' },
    { name: 'from an empty cell: returns', game: g, from: c(4, 0), code: c(2, 0), kind: 'return', reason: 'noGood' },
  ];
}

// ------------------------------------------------------------------------- a scripted player for long runs

/** A small deterministic PRNG for tests and previews (never the rules' streams). */
export function testPrng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * One action of a simple player (not the balance bot): with `pick` (a number in [0, 1) from the
 * caller's PRNG) it tries, in a mix, a delivery of a good some line wants, the lowest merge, any
 * purchase or button of 2.5, a Basket sale (and sometimes its undo), "Not tonight", a rewarded
 * ad's reward, a gift box, the season close, what Moonstones buy (a coin pouch, Lucky Sparks, an
 * ad's reward) with the daily gift, and the Loyalty Card's Claim and "Next card". Every call goes
 * through the rules' public index, so a
 * long run of it exercises every path by which cash and the board change. Returns the new game
 * (the same object when the chosen action was refused).
 */
export function playOnce(cfg: R.MergeConfig, g: R.MergeGame, pick: number, events?: R.MergeEvent[], opts: { close?: (g: R.MergeGame) => R.MergeGame } = {}): R.MergeGame {
  const m = g.merge;
  const cells = m.board.map((x, i) => [i, x] as const).filter(([, x]) => R.isGood(x)) as [number, R.Good][];
  const r = pick;
  const nth = <T,>(xs: readonly T[], u: number) => xs[Math.min(xs.length - 1, Math.floor(u * xs.length))];
  const u = (r * 997) % 1;
  if (r < 0.45) {
    // Deliver first, then merge the lowest pair.
    for (const [i] of cells) {
      const t = R.targetsFor(cfg, g, i).find((code) => code >= R.TARGET_COUNTER);
      if (t !== undefined) return R.dropAt(cfg, g, i, R.decodeTarget(t), events).game;
    }
    let best: [number, number, number] | null = null;
    for (const [i, x] of cells) {
      const t = R.targetsFor(cfg, g, i).find((code) => code < R.BOARD_CELLS);
      if (t !== undefined && (!best || x.k < best[2])) best = [i, t, x.k];
    }
    if (best) return R.dropAt(cfg, g, best[0], { kind: 'cell', cell: best[1] }, events).game;
    return g;
  }
  if (r < 0.7) {
    const c = Math.floor(u * R.CHAINS);
    const buys = [R.levelGear, R.levelStall, R.hireMinder, R.levelMinder, R.openStall];
    const f = nth(buys, (u * 31) % 1);
    const x = f(cfg, g, c, events);
    return x !== g ? x : R.openShutter(cfg, g, Math.floor(((u * 7) % 1) * 4), events);
  }
  if (r < 0.76 && cells.length) {
    const [i] = nth(cells, u);
    const sold = R.dropAt(cfg, g, i, { kind: 'basket' }, events).game;
    return u < 0.3 ? R.undoBasket(cfg, sold, events) : sold;
  }
  if (r < 0.8 && cells.length > 1) {
    const [a] = nth(cells, u);
    const [b] = nth(cells, (u * 13) % 1);
    return R.dropAt(cfg, g, a, { kind: 'cell', cell: b }, events).game;
  }
  if (r < 0.83) return R.notTonight(cfg, g, Math.floor(u * m.counters.length), events);
  if (r < 0.86) {
    const kind = nth(['fillLine', 'gearRush', 'callDragon'] as const, u);
    return R.grantAd(cfg, g, kind, undefined, events);
  }
  if (r < 0.9) return R.openGiftBox(cfg, g, events);
  if (r < 0.92 && opts.close && R.canCloseSeason(cfg, g)) return opts.close(g);
  if (r < 0.95) {
    // An empty cell move (the board's own moves).
    const empty = R.freeCells(m);
    if (cells.length && empty.length) return R.dropAt(cfg, g, nth(cells, u)[0], { kind: 'cell', cell: nth(empty, (u * 3) % 1) }, events).game;
    return g;
  }
  // Moonstones (docs/design/market-monetization.md): a pouch, Lucky Sparks, an ad's reward for Moonstones, the two
  // new rewarded ads, the daily gift (a day of the fixture's wall clock passes every 576 s of play).
  if (r < 0.962) return R.buyPouch(cfg, g, Math.floor(u * cfg.merge.shop.pouches.length), events);
  if (r < 0.97) return R.buySparks(cfg, g, Math.floor(u * cfg.merge.shop.sparks.length), events);
  if (r < 0.978) return R.takeAdWithStones(cfg, g, nth(['fillLine', 'gearRush', 'callDragon'] as const, u), undefined, events);
  if (r < 0.988) return R.grantAd(cfg, g, u < 0.5 ? 'stones' : 'giftDouble', undefined, events);
  if (r < 0.996) return R.claimDaily(cfg, g, fixtureDay(g), u < 0.3, events);
  // The Loyalty Card (docs/design/market-round2.md 3.1): a Claim, and "Next card" (both refused in a game without a card).
  if (r < 0.998) return R.claimCard(cfg, g, events);
  return R.nextCard(cfg, g, events);
}

/** The fixtures' wall clock for the daily gift: 150 times the play clock on top of FIXTURE_NOW, so a UTC day passes every 576 s of play. */
export function fixtureDay(g: R.MergeGame): number {
  return FIXTURE_NOW + (g.stats.playSeconds ?? 0) * 1000 * 150;
}
