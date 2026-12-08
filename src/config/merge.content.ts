/**
 * The merge mode's starting content (Night Market; docs/design/market-design.md 2.2 and the lead's
 * decisions of section 11): every name and starting value of the `merge` block, as the
 * specification gives them, until scripts/content/build-night.py writes the tuned block into
 * games/night-market/game.json. A merge-mode file (scripts/lib/modes.js MODE_FOLDERS.merge): no other
 * game's bundle carries it.
 *
 * Owned by the numbers package (docs/design/market-build-plan.md); the fields and their ranges are
 * in ./schema.merge.ts (the rules package MECHANICS). Split from the schema by the skeleton so the
 * two packages never edit one file.
 */
import type { MergeContentInput } from './schema.merge';

const BOARD_W = 7;
const cell = (row: number, col: number) => row * BOARD_W + col;
const rowCells = (row: number, cols: number[]) => cols.map((c) => cell(row, c));
const COLS_0_5 = [0, 1, 2, 3, 4, 5];

/**
 * The specification's starting content (2.2, 2.7, 2.8, 2.11, 5.3 with Decision M5, 5.5, 5.7, Decisions M3,
 * M18 and M23 to M28 (T fixed at 4 s, six opening goods, the stall table, gift boxes every N tickets, the
 * Festival rows, gear level 40 the top), and
 * Decisions M13 to M15). Names are original (spec 2.2). The fixtures (src/engine/fixtures/merge.ts)
 * and the placeholder games/night-market/game.json use it as it is.
 */
export const MERGE_STARTING_CONTENT: MergeContentInput = {
  chains: [
    {
      id: 'grill',
      name: 'Grill',
      gear: 'Ember Grill',
      tiers: ['Pepper Skewer', 'Twin Skewer', 'Glazed Skewer', 'Skewer Bundle', 'Skewer Plate', 'Skewer Platter', 'Lantern Platter', 'Dragon Grill Board'],
      minder: { name: 'Old Brindle', beast: 'badger' },
    },
    {
      id: 'tea',
      name: 'Tea',
      gear: 'Copper Urn',
      tiers: ['Cup of Tea', 'Twin Tea', 'Milk Tea', 'Tea Trio', 'Tea Flight', 'Tea Tray', 'Lantern Tea Tray', 'Midnight Tea Set'],
      minder: { name: 'Pim', beast: 'owl' },
    },
    {
      id: 'steamer',
      name: 'Steamer',
      gear: 'Bamboo Steamer',
      tiers: ['Dumpling', 'Dumpling Pair', 'Glazed Dumpling', 'Dumpling Bundle', 'Dumpling Plate', 'Dumpling Platter', 'Lantern Steam Tray', 'Bamboo Banquet'],
      minder: { name: 'Nettle', beast: 'hedgehog' },
    },
    {
      id: 'sweets',
      name: 'Sweets',
      gear: 'Sugar Pan',
      tiers: ['Candied Berry', 'Twin Berry', 'Chocolate Berry', 'Candy Posy', 'Berry Plate', 'Berry Platter', 'Lantern Berry Tray', 'Jewel Berry Board'],
      minder: { name: 'Juniper', beast: 'otter' },
    },
    {
      id: 'noodles',
      name: 'Noodles',
      gear: 'Noodle Wok',
      tiers: ['Noodle Bowl', 'Twin Bowl', 'Broth Bowl', 'Noodle Trio', 'Noodle Plate', 'Family Bowl', 'Lantern Noodle Tray', 'Thousand-Thread Board'],
      minder: { name: 'Tansy', beast: 'hare' },
    },
    {
      id: 'puffs',
      name: 'Puffs',
      gear: 'Lantern Pan',
      tiers: ['Puff Drop', 'Twin Puff', 'Caramel Puff', 'Puff Bundle', 'Puff Plate', 'Golden Heap', 'Sun Platter', 'Paper Moon Board'],
      minder: { name: 'Marlo', beast: 'bat' },
      fromSeason: 1,
    },
  ],
  values: { base: 5, chainStep: 4, tierGrowth: 2.4 },
  board: {
    cols: 7,
    rows: 8,
    open: [2, 3, 4, 5, 6].flatMap((r) => rowCells(r, COLS_0_5)),
    shutterGroups: [
      { cells: rowCells(7, COLS_0_5), condition: { type: 'tierMade', chain: 0, tier: 3 } },
      { cells: [0, 1, 2, 3, 4, 5, 6, 7].map((r) => cell(r, 6)), condition: { type: 'chainOpen', chain: 2 } },
      { cells: rowCells(1, COLS_0_5), condition: { type: 'chainOpen', chain: 3 } },
      { cells: rowCells(0, COLS_0_5), condition: { type: 'chainOpen', chain: 4 } },
    ],
    shutterBase: 30,
    shutterGrowth: 1.45,
    goodEvery: 3,
    goodFirst: 2,
    goodNearShare: 0.6,
  },
  costs: {
    // Decision M23: the stall-opening table (Tea, Steamer, Sweets, Noodles, Puffs), each × F_s.
    stallOpen: [120, 3200, 51_200, 819_000, 13_100_000],
    gearBase: 20,
    gearGrowth: 1.45,
    // Decision M28: gear level 40 is the top.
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
  // Decision M3: T = 4 s for every gear, a rule. Decision M50: no loose cap; gears fill the board to its last
  // `spare` cells (2, tuned 1 to 4).
  gear: { interval: 4, step: 10, ripePerLevel: 0.05, ripeMax: 0.6, maxBase: 4, shelf: 6, spare: 2, release: 0.5 },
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
    customers: ['fox', 'hedgehog', 'badger', 'otter', 'bat', 'owl'],
    coats: 3,
  },
  parade: { every: 600, first: 360, multiplier: 2, lines: 3, outputWindow: 360, handActions: 100 },
  // Decision M25: every row is tuned (4 to 6 lines; 2.8's ranges); season 1's starts as 2.8's lines, seasons 3
  // and 4 as the numbers prototype left them; a season past the last row uses the last row.
  // Decision M25: every row is tuned (4 to 6 lines; 2.8's ranges); season 1's starts as 2.8's lines, seasons 3
  // and 4 as the numbers prototype left them; a season past the last row uses the last row. The tuned rows are
  // MERGE_TUNED's below.
  festival: [
    [
      { chain: 0, tier: 8 },
      { chain: 1, tier: 8 },
      { chain: 2, tier: 6 },
      { chain: 4, tier: 5 },
    ],
    [
      { chain: 0, tier: 8 },
      { chain: 1, tier: 8 },
      { chain: 2, tier: 6 },
      { chain: 4, tier: 5 },
      { chain: 5, tier: 4 },
    ],
    [
      { chain: 0, tier: 8 },
      { chain: 1, tier: 8 },
      { chain: 2, tier: 6 },
      { chain: 4, tier: 5 },
      { chain: 5, tier: 4 },
    ],
    [
      { chain: 0, tier: 8 },
      { chain: 1, tier: 8 },
      { chain: 2, tier: 7 },
      { chain: 4, tier: 5 },
      { chain: 5, tier: 4 },
    ],
  ],
  // Decision M37: the Festival pays no coins; filling it gives Lucky Sparks.
  festivalSparks: 3,
  // Decision M24: a box every N = 25 paid tickets (tune 15 to 40), a coin slot of m × U with m = 0.5 (tune 0.25 to 1.5).
  gift: { every: 25, slots: 3, odds: { coins: 0.5, good: 0.35, spark: 0.15 }, goodSteps: [2, 3, 4], goodOdds: [0.6, 0.3, 0.1], coinPace: 0.5 },
  lanterns: [
    { n: 1, feat: { type: 'tickets', count: 3 }, effect: { type: 'counters', value: 3 }, isNew: true },
    { n: 2, feat: { type: 'tickets', count: 25 }, effect: { type: 'basketShare', value: 0.4 } },
    { n: 3, feat: { type: 'tierMade', tier: 6 }, effect: { type: 'shelfCap', value: 8 } },
    { n: 4, feat: { type: 'tickets', count: 100 }, effect: { type: 'counters', value: 4 }, isNew: true },
    { n: 5, feat: { type: 'discover', count: 30 }, effect: { type: 'paradeEvery', value: 480 }, isNew: true },
    { n: 6, feat: { type: 'tierMade', tier: 8 }, effect: { type: 'awayHours', value: 2 } },
    { n: 7, feat: { type: 'merges', count: 1000 }, effect: { type: 'luckyOdds', value: 20 } },
    { n: 8, feat: { type: 'seasonsClosed', count: 1 }, effect: { type: 'startOpen', chain: 1 }, isNew: true },
    { n: 9, feat: { type: 'ladderComplete' }, effect: { type: 'seasonedSteps', value: 1 } },
    { n: 10, feat: { type: 'parades', count: 50 }, effect: { type: 'paradeMultiplier', value: 2.5 } },
    { n: 11, feat: { type: 'allMinders' }, effect: { type: 'mindersStartHired' }, isNew: true },
    { n: 12, feat: { type: 'tickets', count: 500 }, effect: { type: 'ripeAdd', value: 0.05 } },
    { n: 13, feat: { type: 'threeLineTickets', count: 50 }, effect: { type: 'betaAdd', value: 0.1 } },
    // Decision M5: no Pocket; lantern 14 gives a fourth gift-box slot (new), lantern 16 Lucky 1 in 16.
    { n: 14, feat: { type: 'allShutters' }, effect: { type: 'giftSlots', value: 4 }, isNew: true },
    { n: 15, feat: { type: 'seasonsClosed', count: 3 }, effect: { type: 'minderIntervalMult', value: 0.8 } },
    { n: 16, feat: { type: 'tickets', count: 2000 }, effect: { type: 'luckyOdds', value: 16 } },
    { n: 17, feat: { type: 'discover', count: 48 }, effect: { type: 'sparkTiers', value: 2 } },
    { n: 18, feat: { type: 'seasonsClosed', count: 8 }, effect: { type: 'festivalSparks', value: 5 } },
    // Decision M24: lantern 19 brings gift boxes a fifth sooner (N × 0.8), whatever N is tuned to.
    { n: 19, feat: { type: 'parades', count: 100 }, effect: { type: 'giftEveryMult', value: 0.8 } },
    { n: 20, feat: { type: 'tier8sInSeason', count: 10 }, effect: { type: 'ticketPay', value: 1.05 } },
  ],
  seasons: {
    table: [
      { name: 'Spring Lanterns', shape: 'rectangle', character: 'none' },
      { name: 'Summer Fireflies', shape: 'rectangle', character: 'fireflies' },
      { name: 'Autumn Moon', shape: 'moonGate', character: 'harvest' },
      { name: 'Winter Embers', shape: 'hearth', character: 'warmGear' },
      { name: 'Second Spring', shape: 'rectangle', character: 'lateCrowd' },
      { name: 'Second Summer', shape: 'moonGate', character: 'marketDay' },
      { name: 'Second Autumn', shape: 'hearth', character: 'fireflies' },
      { name: 'Second Winter', shape: 'rectangle', character: 'harvest' },
      { name: 'Third Spring', shape: 'moonGate', character: 'warmGear' },
      { name: 'Third Summer', shape: 'hearth', character: 'lateCrowd' },
      { name: 'Third Autumn', shape: 'rectangle', character: 'marketDay' },
      { name: 'Third Winter', shape: 'moonGate', character: 'fireflies' },
      { name: 'Fourth Spring', shape: 'hearth', character: 'harvest' },
      { name: 'Fourth Summer', shape: 'rectangle', character: 'warmGear' },
      { name: 'Fourth Autumn', shape: 'moonGate', character: 'lateCrowd' },
      { name: 'Fourth Winter', shape: 'hearth', character: 'marketDay' },
    ],
    repeatFrom: 1,
    moonGateCells: [cell(3, 2), cell(3, 3)],
    fireflies: { luckyOdds: 12 },
    harvest: { threeLineShare: 0.25, betaAdd: 0.1 },
    warmGear: { ripeAdd: 0.15 },
    lateCrowd: { minderIntervalMult: 0.67 },
    marketDay: { paradeEvery: 300 },
    stepTier: 6,
    // Decision M40: seasoned gear holds one step (two with lantern 9); N equals the gear step s (M25).
    maxSteps: 1,
    familiarBase: 0.85,
    familiarMax: 4,
    // Decision M18: the opening board holds 6 Pepper Skewers (the fox's Twin Skewer and the hedgehog's Glazed Skewer).
    openingGoods: 6,
  },
  // stonesCooldown: the rewarded ad "free Moonstones", on the play clock (M10).
  ads: { fillLineCooldown: 300, gearRushGoods: 6, gearRushCooldown: 900, callDragonCooldown: 1200, awayBonus: 0.5, stonesCooldown: 600 },
  away: { capHours: 4, lateHoursHours: 4 },
  advice: { newStallPhi: 40, shutterKappa: 1 },
  products: {
    awnings: 'night_awnings',
    lateHours: 'night_late_hours',
    quietEvening: 'night_quiet_evening',
    // docs/design/market-monetization.md: the starter pack, the Seal, the bundle of the four permanent purchases.
    welcome: 'night_welcome',
    seal: 'night_masters_seal',
    bundle: 'night_owl_bundle',
    // docs/design/market-round2.md 1.3 (Decision M59): the eight consumables, each of the shared kind `quoted` and
    // granted by its transaction's id. The six packs smallest first (80, 260, 480, 1,050, 2,300 and 6,500 Moonstones:
    // each product's `value` in scripts/content/night-store.json), the Moon Pack and the Moon Card. An id here is a
    // promise: it is never removed, re-kinded or given another amount.
    packs: ['night_stones_80', 'night_stones_260', 'night_stones_480', 'night_stones_1050', 'night_stones_2300', 'night_stones_6500'],
    moonPack: 'night_moon_pack',
    moonCard: 'night_moon_card',
  },
  /**
   * Moonstones (docs/design/market-monetization.md; rules: src/engine/merge/shop.ts). Rules of that document, not
   * (tune) knobs of section 8: no bot buys, claims or watches any of it.
   * - pouches: measured with the active bot at 2.0 s an action on twenty seeds (`merge-bot.ts --pouch`): coins a
   *   minute / U is about 6.6 at minute 10, 3.1 at minute 30, 1.6 at minute 60 (U grows faster than the hand's
   *   income inside a season), 4.0 over all samples. At 4 × U a minute, 60, 240 and 960 × U are 15 min, 1 h and 4 h
   *   of play; the larger pouches pay 20 % and 50 % more coins a Moonstone.
   * - the Moonstone packs themselves are products (scripts/content/night-store.json), named by `products.packs`.
   * - the Loyalty Card and the Moon Pack (docs/design/market-round2.md sections 3 and 4): rules too, used by no bot.
   */
  shop: {
    startStones: 10,
    pouches: [
      { stones: 30, pace: 60 },
      { stones: 100, pace: 240 },
      { stones: 320, pace: 960 },
    ],
    sparks: [
      { stones: 15, sparks: 1 },
      { stones: 60, sparks: 5 },
    ],
    adStones: { fillLine: 4, gearRush: 6, callDragon: 10 },
    freeStones: 2,
    daily: [
      { stones: 3, sparks: 0 },
      { stones: 4, sparks: 0 },
      { stones: 5, sparks: 0 },
      { stones: 6, sparks: 0 },
      { stones: 8, sparks: 0 },
      { stones: 10, sparks: 0 },
      { stones: 20, sparks: 2 },
    ],
    lanternStones: 5,
    seasonStones: 10,
    welcomeSparks: 5,
    welcomeAfterTickets: 12,
    sealPay: 1.5,
    adSkipHintAfter: 3,
    // market-round2.md 3.1 and 4.1: the first 30 paid tickets mark no card and add nothing to the Moon Pack (the
    // opening, the starter offer at ticket 12, the second lantern and the first gift box at ticket 25 come first).
    startAfterTickets: 30,
    /**
     * The Loyalty Card (market-round2.md 3.1, Decision M61; rules: src/engine/merge/card.ts): a paid ticket marks it
     * once, the Parade's gold ticket three times. Thirty rewards, the first five at 10, 30, 60, 100 and 150 marks, then
     * one every 60 up to 1,650 (measured with the balance bot: about 8.1 hours of steady play, or day 14 at 40 minutes
     * a day). Each has a free side and a Moon side (for a card that has its Moon Card). In all: 100 Moonstones and
     * 6 Lucky Sparks free; 1,200 Moonstones and 15 Lucky Sparks on the Moon side. Promises once shipped: no reward is
     * removed and no side lowered.
     */
    card: {
      marks: { ticket: 1, gold: 3 },
      tiers: [
        { at: 10, free: { stones: 2, sparks: 0 }, moon: { stones: 35, sparks: 0 } },
        { at: 30, free: { stones: 2, sparks: 0 }, moon: { stones: 35, sparks: 0 } },
        { at: 60, free: { stones: 3, sparks: 0 }, moon: { stones: 35, sparks: 0 } },
        { at: 100, free: { stones: 3, sparks: 0 }, moon: { stones: 35, sparks: 0 } },
        { at: 150, free: { stones: 0, sparks: 1 }, moon: { stones: 45, sparks: 2 } },
        { at: 210, free: { stones: 4, sparks: 0 }, moon: { stones: 35, sparks: 0 } },
        { at: 270, free: { stones: 4, sparks: 0 }, moon: { stones: 35, sparks: 0 } },
        { at: 330, free: { stones: 4, sparks: 0 }, moon: { stones: 35, sparks: 0 } },
        { at: 390, free: { stones: 4, sparks: 0 }, moon: { stones: 35, sparks: 0 } },
        { at: 450, free: { stones: 0, sparks: 1 }, moon: { stones: 45, sparks: 2 } },
        { at: 510, free: { stones: 4, sparks: 0 }, moon: { stones: 35, sparks: 0 } },
        { at: 570, free: { stones: 4, sparks: 0 }, moon: { stones: 35, sparks: 0 } },
        { at: 630, free: { stones: 4, sparks: 0 }, moon: { stones: 35, sparks: 0 } },
        { at: 690, free: { stones: 4, sparks: 0 }, moon: { stones: 35, sparks: 0 } },
        { at: 750, free: { stones: 0, sparks: 1 }, moon: { stones: 45, sparks: 2 } },
        { at: 810, free: { stones: 4, sparks: 0 }, moon: { stones: 35, sparks: 0 } },
        { at: 870, free: { stones: 4, sparks: 0 }, moon: { stones: 35, sparks: 0 } },
        { at: 930, free: { stones: 4, sparks: 0 }, moon: { stones: 35, sparks: 0 } },
        { at: 990, free: { stones: 4, sparks: 0 }, moon: { stones: 35, sparks: 0 } },
        { at: 1050, free: { stones: 0, sparks: 1 }, moon: { stones: 45, sparks: 2 } },
        { at: 1110, free: { stones: 4, sparks: 0 }, moon: { stones: 35, sparks: 0 } },
        { at: 1170, free: { stones: 4, sparks: 0 }, moon: { stones: 35, sparks: 0 } },
        { at: 1230, free: { stones: 4, sparks: 0 }, moon: { stones: 35, sparks: 0 } },
        { at: 1290, free: { stones: 4, sparks: 0 }, moon: { stones: 35, sparks: 0 } },
        { at: 1350, free: { stones: 0, sparks: 1 }, moon: { stones: 45, sparks: 2 } },
        { at: 1410, free: { stones: 4, sparks: 0 }, moon: { stones: 35, sparks: 0 } },
        { at: 1470, free: { stones: 4, sparks: 0 }, moon: { stones: 35, sparks: 0 } },
        { at: 1530, free: { stones: 4, sparks: 0 }, moon: { stones: 35, sparks: 0 } },
        { at: 1590, free: { stones: 4, sparks: 0 }, moon: { stones: 35, sparks: 0 } },
        { at: 1650, free: { stones: 10, sparks: 1 }, moon: { stones: 135, sparks: 5 } },
      ],
    },
    /**
     * The Moon Pack (market-round2.md 4.1, Decision M62; rules: src/engine/merge/moonPack.ts): a paid ticket adds
     * 1 Moonstone to it, the gold ticket 3; the first one of a game starts with 200 in it, every later one empty; it
     * is for sale from 300 (more than the 260 a pack gives at the same listed price) and holds at most 600. Measured,
     * from empty: 300 after 1.5 hours of steady play, 600 after 2.9. Promises once shipped: the cap is never lowered,
     * `min` never raised, `ticket` and `gold` never lowered.
     */
    moonPack: { ticket: 1, gold: 3, start: 200, min: 300, cap: 600 },
  },
};

/**
 * The tuned numbers (the numbers step, 23 November 2026): every value moved from MERGE_STARTING_CONTENT, as a
 * RANGES path (src/config/schema.merge.ts) → value, each inside its range. Measured on the real engine with the
 * active bot at 2.0 s an action (Decision M30), 15 tuning seeds, checked on the five named seeds and beside it at
 * 1.5 s and 2.5 s. scripts/content/build-night.py lays these over the starting content and writes
 * games/night-market/game.json only after every hard gate passes; the starting content stays as the specification
 * gives it (the rules' tests and fixtures are built on it).
 */
export const MERGE_TUNED: Record<string, unknown> = {
  // Decision M23, gate 2 (Tea 0:45-1:30, Steamer 5-9, Sweets 18-30, Noodles 60-90 min at 2.0 s): from
  // 120 / 3,200 / 51.2K / 819K / 13.1M. Noodles near the top of its window so season 1's Festival (tier 7s of
  // Noodles) does not land before 110 min (M31); Puffs at its range floor so season 2's Festival takes 0.8 to 1.1
  // of season 1. Tuned with M50's fill flow (gear.spare 2).
  'costs.stallOpen[0]': 120,
  'costs.stallOpen[1]': 2200,
  'costs.stallOpen[2]': 28_000,
  'costs.stallOpen[3]': 650_000,
  'costs.stallOpen[4]': 6_550_000,
  // M27 (1.40 to 1.70), from 1.45: dearer gear levels put season 1's tier 7s, and so its Festival, at
  // 110 to 190 min (M31) with the slowest seed within 1.6 times the fastest (M25), without moving the stall windows.
  'costs.gearGrowth': 1.5,
  // M27 / 2.2, from 150 and 3: a dearer first hire and cheaper levels move minder income from minute 10
  // (8 to 30 %, M41) toward minutes 30 to 180 (20 to 35 %).
  'costs.minderBase': 250,
  'costs.minderGrowth': 2.5,
  // 2.7 (b), 120 to 300, from 180: smaller tickets, for gate 3's 90th percentile.
  'tickets.outputWindow': 150,
  // 2.11, 0.75 to 0.90, from 0.85 (the range floor): season 2's Noodles at 0.6 of season 1's or sooner (gate 10).
  'seasons.familiarBase': 0.75,
  // M25 with M31 and M40 (4 to 6 lines; 2.8's ranges). Season 1 asks for tier 7s of the four higher chains (a low
  // chain's tier 8 made the season chaotic, M31); season 2 adds the Puffs line at tier 3 at index 4 (RANGES
  // festival[1][4]); later rows climb to tier 8 so that seasons 3 to 10 take 45 to 90 % of season 1 on the median
  // seed (M40). A season past the last row uses the last row.
  festival: [
      [
        { chain: 1, tier: 7 },
        { chain: 2, tier: 7 },
        { chain: 3, tier: 7 },
        { chain: 4, tier: 7 },
        { chain: 4, tier: 7 },
      ],
      [
        { chain: 1, tier: 7 },
        { chain: 2, tier: 7 },
        { chain: 3, tier: 7 },
        { chain: 4, tier: 7 },
        { chain: 5, tier: 3 },
        { chain: 4, tier: 7 },
      ],
      [
        { chain: 1, tier: 8 },
        { chain: 2, tier: 8 },
        { chain: 3, tier: 7 },
        { chain: 4, tier: 7 },
        { chain: 5, tier: 5 },
        { chain: 4, tier: 7 },
      ],
      [
        { chain: 1, tier: 8 },
        { chain: 2, tier: 8 },
        { chain: 3, tier: 8 },
        { chain: 4, tier: 8 },
        { chain: 5, tier: 6 },
        { chain: 4, tier: 7 },
      ],
      [
        { chain: 1, tier: 8 },
        { chain: 2, tier: 8 },
        { chain: 3, tier: 8 },
        { chain: 4, tier: 8 },
        { chain: 5, tier: 7 },
        { chain: 4, tier: 7 },
      ],
      [
        { chain: 1, tier: 8 },
        { chain: 2, tier: 8 },
        { chain: 3, tier: 8 },
        { chain: 4, tier: 8 },
        { chain: 5, tier: 7 },
        { chain: 4, tier: 8 },
      ],
      [
        { chain: 1, tier: 8 },
        { chain: 2, tier: 8 },
        { chain: 3, tier: 8 },
        { chain: 4, tier: 8 },
        { chain: 5, tier: 8 },
        { chain: 4, tier: 8 },
      ],
  ],
};
