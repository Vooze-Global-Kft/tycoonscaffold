/**
 * Merge mode rules (Night Market, "Lantern Row"; docs/design/market-design.md section 2): the one
 * public index of src/engine/merge/*. The store actions (src/modes/merge/actions.ts), the screens
 * (src/ui/merge) and the bot import the rules from here only, never from a file under
 * src/engine/merge/ (the bot, src/engine/merge/bot.ts, is the one exception: it is a rules file).
 *
 * Pure TypeScript, deterministic: time comes in as arguments (`dt`, `now`), randomness from the
 * derived streams of 2.3 (`streamValue`). It never imports economy.ts, chain.ts or another mode's
 * rules. Signatures were fixed by the skeleton (spec 9.2 "hour 0", Decision M1); every body is
 * built, and one engineer (the rules lead) owns them all since the integration. The seam between
 * the rule files: docs/design/market-build-plan.md, "The seam".
 */
export type * from './merge/types';
export { BOARD_COLS, BOARD_ROWS, BOARD_CELLS, CHAINS, TIERS, MAX_TICK, SITE, EVENT_KINDS, TARGET_NONE, TARGET_COUNTER, TARGET_FESTIVAL, TARGET_BASKET, COUNT_MAX, BANKED_MAX } from './merge/types';
export { NotBuiltError } from './merge/notBuilt';

// --- 2.3 derived values and streams (MECHANICS) ---
export {
  /** A merge game's config. */
  isMerge,
  MAX_CASH,
  EPS,
  /** One value in [0, 1) of a random site (2.3). */
  streamValue,
  /** Every derived value of 2.3. */
  mergeParams,
  /** value(c, k) of 2.3. */
  value,
  /** A ticket's current price P (2.1 rule 4, 2.3). */
  ticketPrice,
  /** U, the pace unit (2.3). */
  paceUnit,
  /** The gear's base tier (2.2). */
  baseTier,
  /** The Parade clock's one restart helper (2.7). */
  restartParade,
  /** roundCoins (Decision M19): the one rounding of every amount shown or paid; `roundCost` is its seam name. */
  roundCoins,
  roundCost,
  /** A minder's sale, the house tier, Q, a Basket sale (2.2, 2.5, rounded by M19). */
  saleAmount,
  houseTierOf,
  saleInterval,
  basketPrice,
  /** M34: a waiting line no new drop can make (two base steps after its draw). */
  lineUnmakeable,
  /** M45: why a minder level is refused now ('gear': "Raise the gear first", 'top', 'none'), or null. */
  minderLevelBlock,
  /** M29: the stall front's awning look (0 plain, 1 scalloped, 2 double) at a stall level. */
  awningLook,
  /** The ripe chance p and maxPop at a gear level (2.2). */
  ripeChance,
  maxPopAt,
  /** Recent ticket coins and R_t, per chain or in all (2.3, 2.10). */
  recentCoins,
  recentRate,
  RECENT_BUCKET,
  RECENT_BUCKETS,
} from './merge/params';

// --- 2.3 state: a new game, a loaded save (MECHANICS) ---
export { createMerge, startSeason, withMergeFields, reconcileMerge } from './merge/create';

// --- the board (MECHANICS) ---
export { rowOf, colOf, cellAt, isGood, freeCells, roomFor, dropCell, placeGood, looseCount, compressedCells, boardFull } from './merge/board';

// --- 2.4 the tick and its event queue (MECHANICS) ---
export { advanceMerge, nextMergeStop } from './merge/tick';
export { nextEvent, runEvent, dueEvents, paradeDue, paradeOut } from './merge/events';

// --- 2.5 the drop (MECHANICS) ---
export { dropAt, decodeTarget, targetsFor } from './merge/drop';

// --- 2.5, 2.7, 5.7 purchases, buttons, ads, the cash clamp (MECHANICS) ---
export { commitCash, bookAway, openStall, levelGear, levelStall, hireMinder, levelMinder, openShutter, shutterGood, notTonight, notTonightRoom, undoBasket, canWatchAd, canTakeAd, grantAd, applyLantern, entitleMerge } from './merge/actions';

// --- Moonstones, what they buy, the daily gift, ownership (docs/design/market-monetization.md) ---
export {
  /** One UTC day, ms (the daily gift's unit). */
  DAY_MS,
  /** The Moonstones held (the shared `gems`). */
  stonesOf,
  /** THE test of ownership: a product bought, restored, or held through the Night Owl Bundle. */
  owns,
  ownsIn,
  /** Whether the game sells a product id at all (an offer is never made for what cannot be bought). */
  onSale,
  /** What the owned products change in the rules' numbers (`merge.perks`). */
  perksFor,
  /** The one clamp through which the mode moves Moonstones, and its giving form (with the `stones` event). */
  commitStones,
  giveStones,
  /** Coin pouches: what one pays now (shown = paid), and the purchase. */
  pouchCoins,
  buyPouch,
  buySparks,
  /** An ad's reward at once for Moonstones. */
  adStonesCost,
  takeAdWithStones,
  /** The daily gift. */
  dailyGift,
  claimDaily,
  /** The starter offer's state, and the ad-skip hint. */
  welcomeOffer,
  markWelcomeShown,
  adSkipHint,
  /** A price in Moonstones as money (market-round2.md 5.8), and the pack whose price it is measured in. */
  smallestPack,
  stonesInMoney,
} from './merge/shop';

// --- the Loyalty Card and the Moon Pack (docs/design/market-round2.md sections 3 and 4) ---
export {
  /** A new game's card. */
  NEW_CARD,
  /** Whether the card shows and tickets mark it; what a paid ticket marks; the mark itself (`payTicket` calls it). */
  cardStarted,
  cardMarksFor,
  cardTicket,
  /** The player's two actions: Claim, and "Next card". */
  claimCard,
  nextCard,
  /** What a granted Moon Card transaction does (the purchase rules call it); it returns what it gave. */
  giveMoonCard,
  /** Everything the chip, the Shop's line and the card's screen show; the thirty rows. */
  cardView,
  cardRows,
} from './merge/card';
export {
  /** Whether the Moon Pack shows and tickets add to it; what a paid ticket adds; the addition itself (`payTicket` calls it). */
  moonPackStarted,
  moonPackAddFor,
  moonPackTicket,
  /** What a granted Moon Pack transaction does (the purchase rules call it); it returns what it gave. */
  giveMoonPack,
  /** Everything its picture, its card and its button show. */
  moonPackView,
} from './merge/moonPack';
/**
 * What the rules of play ask about the consumables: what the merge block says a product is (a pack, the Moon Pack, the
 * Moon Card), a pack's Moonstones, and of the quotes of `merge.paid`: a product's quotes, how many stand, whether one
 * stands, whether any is kept.
 */
export { quotedKind, packStones, quotesOf, standingQuotes, quoteStands, quoteKept } from './merge/quotes';
/** The three blocks as a new game has them and as a save is read back (each by its own reader: market-round2.md 1.4, "Repair"). */
export { freshKept, freshMoonPack, freshPaid, readCard, readMoonPack, readPaid, readKept } from './merge/repairKept';

// --- every consumable is sold by its transaction's id (docs/design/market-round2.md 1.4, Decision M59) ---
export {
  /** The numbers of these rules (constants, not content): quotes of a product that may stand, the 24 hours, the 72 store hours, the hour of the date rule, old quotes kept in each group, rows of the list. */
  PAID_MAX_STANDING,
  PAID_WAIT_MS,
  PAID_OLD_MS,
  PAID_DATE_MS,
  PAID_MAX_OLD,
  PAID_LIST_MAX,
  /** Why a Buy would open no sheet (null: a quote would be made), and the quote itself (the same object exactly when refused). */
  paidRefusal,
  quotePaid,
  /** What became of the quote's sheet (the shared store's settle). */
  settlePaid,
  /** A transaction arrived (the mode's grantProduct), and a listing was handed over (its afterListing). */
  grantPaid,
  afterListingPaid,
  /** The shared store's quote and settle functions for one Buy of one product, with the id of the quote it made; and the ledger entry that took a quote. */
  paidClosures,
  paidEntry,
  /** The player closed a receipt; a Buy hands its own purchase to its receipt (its screen had gone, or its save failed); the player closed the line of a purchase that has not arrived. */
  markPaidSeen,
  markPaidUntold,
  markLapsedTold,
  /** What the screens ask: one product's purchases, the receipts not yet shown, the list "Purchases on this phone". */
  paidView,
  paidUnseen,
  paidList,
} from './merge/paid';
export type { QuoteOutcome, PaidRefusal, PaidView, PaidReceipt, PaidWaitingRow, PaidDoneRow, PaidList, PaidClosures } from './merge/paid';

// --- 2.9 time away (MECHANICS) ---
export { mergeOffline, mergeIncome, mergeActiveIncome, awayReportAlone, mergeAwayReports, awaySeconds, awayClosedForm, awayByEvents } from './merge/offline';

// --- tickets, the Festival, seasons, lanterns, gift boxes, advice and hints (built by ORDERS and META) ---

// --- 2.7 tickets (ORDERS) ---
export { missing, missingDetail, popsNeeded, goodsAtHand } from './merge/missing';
export type { MissingDetail } from './merge/missing';
export { drawTicket, drawParade, scriptedTicket, checkBounds } from './merge/draw';
export type { BoundFailures } from './merge/draw';

// --- 2.8 the Festival (ORDERS) ---
export { festivalFor, festivalLineFilled, festivalGift, canCloseSeason } from './merge/festival';

// --- 2.11 seasons (ORDERS) ---
export { seasonRow, seasonMods, openingBoard, closeSeason, seasonedStartLevel, familiarFactor, SEASON_RESETS, SEASON_STAYS, SEASON_BOOKKEEPING, hearthCells, seasonedAfterClose } from './merge/season';
export type { SeasonListItem } from './merge/season';

// --- 5.3 lanterns and the modifiers (ORDERS) ---
export { neutralMods, lanternMods, currentMods, onMerged, onTierMade, onTicketPaid, checkLanterns, settleScript, featProgress, featState, featMet, discoveredCount, ladderCount, laddersComplete, chainsThisSeason, betterMod, giftEverySooner } from './merge/lanterns';

// --- 5.5 gift boxes (ORDERS) ---
export { countGiftTicket, openGiftBox, giftOdds, giftBoxAt, giftCoinAmount } from './merge/gift';

// --- 2.10 advice, 3.1 hints (ORDERS) ---
export { advice, incomeRate, purchaseAdvice, adviceCandidates, adviceExtras, basketCell, nearestTicket, mergeExists, gearOutput, waitEstimate, festivalAdvice } from './merge/advice';
export { hintsFor } from './merge/hints';
