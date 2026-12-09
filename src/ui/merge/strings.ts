/**
 * Every word a player reads on the merge screens (spec 7.3: the voice is lantern-calm; names of
 * things come from game.json). The fingerprint (dimension 17) and the voice check read this file,
 * so no word stays in a component, a fallback or another string file.
 *
 * One marked section per package (spec 9.2): each package adds keys only in its own section.
 * The bars, sheets and spokes package is the steward of the file's structure. Written by the
 * skeleton with only the words the placeholder screen needs.
 */
/**
 * Word helpers for names that come from game.json: the plural of a good's name ("Twin Skewers",
 * "Tea Leaves", "Cups of Tea", "Candy Posies") and the name with "a" or "an". Any package may use
 * them; they hold no words of their own.
 */
export function plural(name: string): string {
  const of = name.indexOf(' of ');
  if (of > 0) return plural(name.slice(0, of)) + name.slice(of);
  if (/s$/i.test(name)) return name;
  if (/[^aeiou]y$/i.test(name)) return name.slice(0, -1) + 'ies';
  if (/af$/i.test(name)) return name.slice(0, -1) + 'ves';
  return name + 's';
}

export function article(name: string): string {
  return (/^[aeiou]/i.test(name) ? 'an ' : 'a ') + name;
}

export const S = {
  // ===== shell (the skeleton; then the bars, sheets and spokes package) ========================
  shell: {
    placeholder: 'PLACEHOLDER',
    /** The season chip: "<season> · Festival <filled>/<lines>". */
    seasonChip: (season: string, filled: number, lines: number) => `${season} · Festival ${filled}/${lines}`,
  },
  // ===== play canvas (board and street) =========================================================
  play: {
    /** A counter whose draw found no ticket (2.7 fallback step 5); drawn in paper-cut capitals, one word a line. */
    settingUp: 'Setting up…',
    /** The stamp on a paid ticket (4.2, 3.1). */
    filled: 'Filled',
    /** The mark on a stretch line (2.7). */
    newLine: 'New',
    /**
     * The next shutter's paper tag while its condition does not hold (2.2), written as a condition,
     * never as a verb and a price (the review read "Steamer open 279" as the Steamer stall's price):
     * "After Steamer" (a stall must open first), or "Make" over the good's own icon and pips (a tier
     * must be made first). Once the condition holds, the tag shows only the shutter glyph and its price.
     */
    shutterAfter: (chain: string) => `After ${chain}`,
    shutterMake: 'Make',
    /** The Festival banner before its lines show (4.2): "0/4". */
    festivalCount: (filled: number, lines: number) => `${filled}/${lines}`,
    /** The long-press chip (4.2): the good's name, then what it is worth on a ticket line. */
    chipWorth: (coins: string) => `Worth ${coins} on a ticket`,
    /** The long-press chip for a tier 8: it merges no further. */
    chipTop: 'The top of its ladder',
    /** What a ticket just paid, rising from it (the rules' own figure). */
    payGain: (coins: string) => `+${coins}`,
    /**
     * A run of quick merges (each within a few seconds of the last, Decision M58): its length beside
     * each merge from the second on, and a word at these lengths. Praise only: a merge pays nothing (2.3).
     */
    streakCount: (n: number) => `×${n}`,
    streakCalls: [
      [3, 'Glowing!'],
      [5, 'Bright!'],
      [8, 'Blazing!'],
      [12, 'Radiant!'],
      [16, 'Dazzling!'],
      [20, 'Lantern storm!'],
    ] as readonly (readonly [number, string])[],
    /** A lucky merge, and a good made for the first time (its name from game.json). */
    lucky: 'Lucky!',
    newGood: (name: string) => `New: ${name}`,
    /** A lantern lit while the board is in view, and the Moonstones it gave. */
    lanternLit: (n: number) => `Lantern ${n} lit`,
    stonesGain: (n: number) => `+${n}`,
  },
  // ===== bars: top bar, goal line, bottom row ===================================================
  hud: {
    goalPlaceholder: 'Goal line',
    basket: 'Basket',
    book: 'Book',
    lanterns: 'Lanterns',
    season: 'Season',
    shop: 'Shop',
    menu: 'Menu',
    /** Accessibility labels of the top bar. */
    purseLabel: (coins: string) => `Purse, ${coins} coins. Opens the Shop`,
    /** The Moonstone pill (the premium currency; its name is game.json `strings.gemName`). */
    stonesLabel: (n: string) => `${n} Moonstones. Opens the Shop`,
    /** The same pill while the Moon Pack is for sale and its picture stands where the plus was (5.1): what that picture is, in words. */
    stonesPackSaleLabel: (n: string, held: string, cap: string) => `${n} Moonstones. Opens the Shop. Moon Pack, a pack for sale in the Shop: ${held} of ${cap}.`,
    menuLabel: 'Settings',
    giftLabel: (n: number) => (n === 1 ? 'A gift box waits' : `${n} gift boxes wait`),
    seasonLabel: 'Season and Festival',
    /** The season chip: the season's name over the Festival count; the count alone when the bar is narrow (M35). */
    festivalCount: (filled: number, lines: number) => `Festival ${filled}/${lines}`,
    /** The chip on a narrow bar: the count alone, beside its lantern. */
    festivalShort: (filled: number, lines: number) => `${filled}/${lines}`,
    festivalDone: 'Festival filled',
    /** The Basket's undo chip (4 s, spec 2.5). */
    undo: 'Undo',
    undoLabel: (coins: string) => `Undo the sale, give back ${coins}`,
    // --- the goal line (2.10): words, then the price, then the estimate ---
    goalGear: (chain: string, level: number) => `${chain} gear level ${level}`,
    /** M31: the gear level that halves the work for the Festival's missing good. */
    goalFestivalGear: (chain: string, level: number, tier: string) => `${chain} gear ${level}: ${plural(tier)} drop`,
    goalStall: (chain: string, level: number) => `${chain} stall level ${level}`,
    goalHire: (minder: string) => `Hire ${minder}`,
    goalMinderLevel: (minder: string, level: number) => `${minder} level ${level}`,
    goalOpenStall: (chain: string) => `Open the ${chain} stall`,
    goalShutter: 'Open a shutter',
    goalLantern: (have: number, need: number) => `The next lantern · ${have}/${need}`,
    goalFestival: (tier: string) => `The Festival waits for ${article(tier)}`,
    goalBasket: (tier: string) => `The board is full: sell ${article(tier)} in the Basket`,
    goalTicket: (who: string) => `Fill the ${who}'s ticket`,
    goalDragonTicket: 'Fill the paper dragon\'s ticket',
    /** The estimate (2.10): "about 20 s", "about 2 min", "about 1 h"; nothing when there is no rate. */
    about: (n: number, unit: 's' | 'min' | 'h') => `about ${n} ${unit}`,
    affordable: 'ready',
  },
  // ===== sheets =================================================================================
  sheets: {
    close: 'Close',
    coinsLabel: 'coins',
    /** Under a purchase the purse cannot cover yet: what is still to earn (a press on it opens the Shop at the coin pouches). */
    toGo: (coins: string) => `${coins} to go`,
    // --- the stall sheet (4.4) ---
    stallTitle: (chain: string) => `${chain} stall`,
    gearHead: (gear: string, level: number) => `${gear} · level ${level}`,
    gearTop: (gear: string, level: number) => `${gear} · level ${level}, the top`,
    gearDrops: (tier: string, seconds: string) => `Drops ${article(tier)} every ${seconds} s`,
    gearRipe: (n: number, of: number, tier: string) => `${n} in ${of} is ${article(tier)}`,
    gearRipeNext: (n: number, of: number) => `→ ${n} in ${of}`,
    gearNextNone: (n: number, of: number, tier: string) => `Next level: ${n} in ${of} is ${article(tier)}`,
    gearBaseStep: (level: number, drops: string, asks: string) => `From level ${level}: drops ${plural(drops)}; orders ask for ${plural(asks)} and up.`,
    gearBaseNext: (drops: string, asks: string) => `Next level: drops ${plural(drops)}; orders ask for ${plural(asks)} and up.`,
    levelUp: 'Level up',
    stallHead: (level: number) => `Stall · level ${level}`,
    stallPays: (now: string, next: string) => `Pays ×${now} → ×${next}`,
    stallPaysTop: (now: string) => `Pays ×${now}, the most a stall pays`,
    minderHead: (name: string, level: number) => `${name} · level ${level}`,
    minderNone: (name: string) => `${name} would mind the stall`,
    minderSells: (tier: string, coins: string, seconds: string) => `Puts ${article(tier)}, ${coins}, in the till every ${seconds} s`,
    minderWould: (tier: string, coins: string, seconds: string) => `Would put ${article(tier)}, ${coins}, in the till every ${seconds} s`,
    minderNext: (tier: string, coins: string) => `Next level: ${article(tier)}, ${coins}`,
    heldByGear: 'held back by: gear level',
    heldByMinder: 'held back by: minder level',
    minderAway: (hours: string) => `Keeps selling while you are away, up to ${hours} h`,
    minderTop: 'The best house good this gear allows',
    /** M45: the rules refuse a minder level while the gear holds the house good back. */
    raiseGearFirst: 'Raise the gear first',
    hire: 'Hire',
    gearWaiting: 'Gear waiting: the shelf is full',
    shelf: (n: number) => `${n} on the shelf, waiting for room`,
    gearRush: 'Watch ad: gear rush',
    gearRushWhat: (n: number) => `Each open gear drops up to ${n} goods now`,
    openStall: (chain: string) => `Open the ${chain} stall`,
    openStallWhat: (gear: string) => `The ${gear} starts dropping, and customers ask for its goods.`,
    opensAfter: (chain: string) => `Opens after the ${chain} stall`,
    opensIn: (season: string) => `Opens in ${season}`,
    open: 'Open',
    // --- the shutter confirm (4.4) ---
    shutterTitle: 'A shutter',
    shutterCondTier: (tier: string) => `Opens once ${article(tier)} has been made`,
    shutterCondOpen: (chain: string) => `Opens once the ${chain} stall is open`,
    /** The condition, once it holds: "Opens once a Glazed Skewer has been made: done". */
    shutterCondDone: (cond: string) => `${cond}: done`,
    shutterReady: 'One more cell for the board',
    /** A shutter is a cell of the board, never a stall (the review: its tag read as a stall's price). */
    shutterNotStall: 'A board cell, not a stall: stalls open from their fronts on the street.',
    holdsGood: 'Holds a good',
    // --- the ticket detail (4.4) ---
    ticketTitle: (who: string) => `The ${who}'s ticket`,
    dragonTitle: 'The paper dragon\'s ticket',
    lineNew: 'NEW',
    lineFilled: 'filled',
    lineGone: 'No longer made at this stall',
    bonus: (pct: number, lines: number) => `+${pct} % for ${lines} lines`,
    paradePays: (x: string) => `The Parade pays ×${x}`,
    price: 'Pays',
    notTonight: 'Not tonight',
    notTonightWhat: 'The customer steps away; filled lines return to the board.',
    noRoom: (n: number) => `No room on the board for ${n} ${n === 1 ? 'good' : 'goods'}`,
    readyIn: (time: string) => `ready again in ${time}`,
    fillLine: 'Watch ad: fill one line',
    fillLineWhat: 'Fills the cheapest open line; the last line is yours to bring.',
    // --- the gift box (4.4, 5.5) ---
    giftTitle: 'A gift box',
    giftWaiting: (n: number) => (n === 1 ? '1 box waits.' : `${n} boxes wait.`),
    giftSlots: (n: number) => `${n} slots, each one of:`,
    giftCoins: (coins: string) => `${coins} coins`,
    giftGood: 'a good from an open stall',
    giftSpark: 'a Lucky Spark',
    giftOdds: (pct: number) => `${pct} %`,
    giftFixed: 'What is inside was set when the box was earned.',
    giftOpen: 'Open the bag',
    giftNext: 'Open the next bag',
    giftDone: 'Done',
    giftSparkGot: 'Lucky Spark',
    giftGoodWaits: 'to the board',
    giftNone: 'No gift box waits. One comes with filled tickets.',
    /** After a bag that held coins: a rewarded video pays those coins once more (the price beside it is that amount). */
    giftDouble: 'Watch ad: once more',
    // --- the shop (4.4, 5.7) ---
    shopTitle: 'Shop',
    shopProducts: 'For good',
    awningsWhat: 'Every stall gets blue silk awnings and moon lanterns. Looks only.',
    lateHoursWhat: (hours: string) => `Your minders keep the stalls ${hours} more hours while you are away.`,
    quietEveningWhat: 'Every "Watch ad" button gives its reward at once, with no video.',
    owned: 'Yours',
    buy: (price: string) => price,
    restore: 'Restore purchases',
    restoring: 'Restoring…',
    restored: (n: number) => (n === 1 ? '1 purchase restored.' : `${n} purchases restored.`),
    restoredNone: 'Nothing to restore.',
    shopAds: 'Watch an ad',
    adFillLine: 'Fill one line',
    adFillLineWhat: 'On a ticket of two lines or more, open the ticket and fill its cheapest line.',
    adGearRush: 'Gear rush',
    adDragon: 'Call the dragon',
    /** M46: the reward makes the Parade due now; it takes the next free counter (at once when one is empty). */
    adDragonWhat: 'The paper dragon comes to the next free counter with its gold ticket.',
    adDragonOut: 'The dragon is already here',
    /** M46: a Parade is due (called or by its clock) and waits for a free counter: no button meanwhile. */
    adDragonComing: 'The dragon is on its way to the next free counter.',
    adFromTicket: 'Open a ticket',
    adReady: 'Watch ad',
    /** With the ad skip bought (Quiet Evening), no video plays: each button names its reward alone. */
    shopAdsFree: 'Yours at once, with no video',
    adTake: 'Take it now',
    adReadyAfter: (time: string) => `ready after ${time} of play`,
    adNotNow: 'Not possible right now',
    adNotLoaded: 'Ad not ready',
    // --- settings (4.4) ---
    settingsTitle: 'Settings',
    sound: 'Sound',
    music: 'Music',
    haptics: 'Haptics',
    on: 'On',
    off: 'Off',
    privacy: 'Privacy policy',
    privacyChoices: 'Privacy choices',
    /** Where a player can turn about a purchase (5.6): the list kept on this phone, and the game's support page. */
    purchases: 'Purchases on this phone',
    purchaseHelp: 'Help with a purchase',
    version: (name: string, version: string, build: string | number) => `${name} ${version} (${build})`,
    // --- durations (cooldowns on the play clock, M10) ---
    seconds: (n: number) => `${n} s`,
    minutes: (n: number) => `${n} min`,
  },
  // ===== the Shop (M57: a full screen with tabs; docs/design/market-monetization.md) =============
  shop: {
    title: 'Shop',
    back: 'Back',
    tabs: { offers: 'Offers', boosts: 'Boosts', stones: 'Stones', forGood: 'For good' } as Record<string, string>,
    /** Small ribbons on cards. */
    oneTime: 'One time',
    free: 'Free',
    yours: 'Yours',
    /** The largest pack's ribbon, alone: its "+N %" is a second small ribbon beside its amount. */
    best: 'Most stones',
    /** A pack's extra Moonstones over the smallest pack's rate, at the listed prices. */
    bonus: (pct: number) => `+${pct}%`,
    /** Under the packs: what "+ %" is measured against (the smallest pack's name comes from game.json). */
    bonusBasis: (smallest: string) => `+ %: more Moonstones for the money than the ${smallest}.`,
    /** Beside every price in Moonstones: what it is in money, at the smallest pack's rate (the store's own price and currency). */
    about: (money: string) => `about ${money}`,
    /** A figure of Moonstones or Lucky Sparks on a card. */
    times: (n: number | string) => `×${n}`,
    // --- the daily gift ---
    dailyTitle: 'Daily gift',
    dailyDay: (n: number) => `Day ${n}`,
    dailyClaim: 'Claim',
    dailyDouble: 'Watch ad: claim double',
    dailyDoubleFree: 'Claim double',
    dailyNext: (h: number, m: number) => (h > 0 ? `Next gift in ${h} h ${m} min` : `Next gift in ${m} min`),
    dailyNote: 'One gift a day. A missed day starts the row again.',
    dailyClaimed: 'Claimed',
    // --- offers ---
    welcomeGives: (stones: string, sparks: number) => `${stones} Moonstones and ${sparks} Lucky Sparks`,
    welcomeNote: 'Sold once. It stays here until you want it.',
    /** The same promise where the offer shows by itself. */
    welcomeNoteSheet: 'Sold once. No hurry: it waits in the Shop.',
    bundleHolds: 'All four in one:',
    /** The ribbon, and the line that says against what (the four bought apart, at the listed prices). */
    bundleSaves: (pct: number) => `Save ${pct}%`,
    bundleSavesNote: (pct: number, all: boolean) => (all ? `${pct}% less than the four bought apart.` : `${pct}% less than the ones you lack, bought apart.`),
    /** The starter offer shown once by itself. */
    welcomeTitle: 'Opening night',
    welcomeLead: 'A parcel for a new stallholder.',
    welcomeLater: 'Not now',
    // --- boosts: what Moonstones buy, and the videos ---
    pouchesTitle: 'Coin pouches',
    pouchNames: ['A pouch', 'A full pouch', 'A bursting pouch'] as readonly string[],
    pouchNote: 'Coins join the purse at once. The purse starts again with each season.',
    sparksTitle: 'Lucky Sparks',
    sparksWhat: (tiers: number) => (tiers === 1 ? 'A Spark lifts your next merge one more tier.' : `A Spark lifts your next merge ${tiers} more tiers.`),
    sparksHeld: (n: number) => `You hold ${n}.`,
    /** The second press that spends Moonstones (the first one asks). */
    confirm: 'Tap again',
    needStones: 'More Moonstones',
    videosTitle: 'Boosts',
    /** Every button that plays a video says so in words, beside the film icon. */
    watch: 'Watch ad',
    take: 'Take',
    freeStones: 'Free Moonstones',
    freeStonesWhat: (n: number) => (n === 1 ? 'A video gives 1 Moonstone.' : `A video gives ${n} Moonstones.`),
    giftDouble: 'Double the last bag',
    giftDoubleWhat: (coins: string) => `A video pays the last gift bag's ${coins} coins once more.`,
    adSkipHint: 'With Quiet Evening every video gives its reward at once.',
    adSkipSee: 'See',
    // --- Moonstones ---
    stonesTitle: 'Moonstones',
    stonesWhat: 'Moonstones buy coin pouches and Lucky Sparks, and take a boost without its video. They stay when a season closes.',
    stonesEarn: 'Earned too: the daily gift, each lantern lit, each season closed, and the free side of the Loyalty Card.',
    /** Under the packs: what a buyer of something that is used up should know first. */
    stonesKept: 'Moonstones are kept with this game on this phone. They cannot be restored after a reinstall or on a new phone.',
    // --- for good ---
    forGoodTitle: 'Yours for good',
    sealStamp: 'The stamp turns gold',
    restore: 'Restore purchases',
    restoring: 'Restoring…',
    restored: (n: number) => (n === 1 ? '1 purchase restored.' : `${n} purchases restored.`),
    restoredNone: 'Nothing to restore.',
    /** Under the Restore button, in the Shop and in Settings, at all times: what Restore does is read before the press, not after. */
    restoreNote: 'Restore brings back the purchases that last for good. Moonstones, the Moon Pack and a Moon Card are kept with this game on this phone.',
    /** After a purchase lands. */
    thanks: 'Thank you',
    stonesGot: (n: string) => `+${n} Moonstones`,
    sparksGot: (n: number) => `+${n} Lucky Sparks`,
    coinsGot: (coins: string) => `+${coins}`,
    /** Accessibility: a price in Moonstones, and the same with what it is in money ("30 Moonstones, about $0.37"). */
    stonesPrice: (n: number) => `${n} Moonstones`,
    stonesPriceAbout: (n: number, money: string) => `${n} Moonstones, about ${money}`,
  },
  // ===== the Loyalty Card and the Moon Card (M61; docs/design/market-round2.md 3, 5.1 to 5.3) ====
  // Word rules (strings.test.ts holds them): nothing in this section says earned, missing, lost,
  // season, battle, subscription, member, VIP, renew, expires, ends, days left or month. The card
  // has no clock, and the Moon Card is described by what it adds.
  card: {
    title: 'Loyalty Card',
    /** The card's number beside the title. */
    number: (n: number) => `Card ${n}`,
    /** The first line under the title: what marks the card (no purchase does). */
    lead: 'Every ticket you fill marks the card; the dragon\'s gold ticket marks it three times. No purchase marks it.',
    // --- the chip in the top bar (5.1): the marks since the last reward over the step, rewards that wait, a full card ---
    chip: (done: number, size: number) => `${done}/${size}`,
    chipNext: 'Next',
    chipLabel: (done: number, size: number) => `Loyalty Card: ${done} of ${size} marks to the next reward. Opens the card.`,
    chipWaitLabel: (n: number) => (n === 1 ? 'Loyalty Card: 1 reward waits. Opens the card.' : `Loyalty Card: ${n} rewards wait. Opens the card.`),
    chipFullLabel: 'Loyalty Card: this card is full. Opens the card.',
    /** The one line that introduces the card, rising from the ticket that starts it (5.2). */
    begins: 'Loyalty Card: filled tickets mark it.',
    // --- the top of its screen ---
    marks: (n: string) => (n === '1' ? '1 mark' : `${n} marks`),
    toNext: (n: number) => (n === 1 ? '1 mark to the next reward' : `${n} marks to the next reward`),
    full: 'This card is full.',
    claim: 'Claim',
    /** Accessibility: the Claim button with what it gives ("Claim 8 Moonstones and 1 Lucky Spark."). */
    claimLabel: (what: string) => `Claim ${what}.`,
    /** The headings of the screen's two lists. */
    headNext: 'Next',
    headWhole: 'The whole card',
    /**
     * What a reward, a claim or a whole side gives: "12 Moonstones", "1 Lucky Spark", "45 Moonstones
     * and 2 Lucky Sparks" (`stones` printed by the screen with its thousands' commas); and the short
     * form inside one sentence, "795 and 11".
     */
    amount: (stones: number, stonesText: string, sparks: number) => {
      const a = stones > 0 ? `${stonesText} ${stones === 1 ? 'Moonstone' : 'Moonstones'}` : '';
      const b = sparks > 0 ? `${sparks} ${sparks === 1 ? 'Lucky Spark' : 'Lucky Sparks'}` : '';
      return a && b ? `${a} and ${b}` : a || b;
    },
    amountShort: (stones: number, stonesText: string, sparks: number) => (stones > 0 && sparks > 0 ? `${stonesText} and ${sparks}` : stones > 0 ? stonesText : String(sparks)),
    /** After a claim: "+12 Moonstones and 1 Lucky Spark". */
    claimed: (what: string) => `+${what}`,
    // --- the thirty rows: two columns ---
    headFree: 'Free',
    headMoon: 'With the Moon Card',
    /** A side the player holds says nothing until it is reached, then Ready, then Claimed (the daily gift's words). */
    ready: 'Ready',
    claimedMark: 'Claimed',
    /** Accessibility: one row, each side with its state ("Reward 7, at 270 marks. Free: 4 Moonstones, claimed. With the Moon Card: 35 Moonstones, locked."). */
    rowLabel: (reward: number, marks: string, free: string, freeState: string, moon: string, moonState: string) => `Reward ${reward}, at ${marks} marks. Free: ${free}, ${freeState}. With the Moon Card: ${moon}, ${moonState}.`,
    rowStates: { notReached: 'not reached', ready: 'ready', claimed: 'claimed', locked: 'locked' } as Record<string, string>,
    // --- the Moon Card (3.2): what it adds, said beside its price before the store's sheet ---
    moonTitle: 'Moon Card',
    moonWhat: 'The Moon Card adds a second reward beside each reward of this card.',
    /**
     * "405 Moonstones and 4 Lucky Sparks now; 795 and 11 more as you fill this card (1,140 marks to
     * go)." `later` is the short form only where `now` has named both currencies; else it names its
     * own ("70 Moonstones now; 1,130 Moonstones and 15 Lucky Sparks more as you fill this card ...").
     */
    moonNowLater: (now: string, later: string, marks: string) => `${now} now; ${later} more as you fill this card (${marks} marks to go).`,
    /** On a full card: all of it at once. Before the first reward: none of it yet. */
    moonAllNow: (all: string) => `${all} now.`,
    moonAllLater: (all: string, marks: string) => `${all} as you fill this card (${marks} marks to go).`,
    moonOnly: 'For this card only: a new card needs a new Moon Card. No clock.',
    moonHeld: 'This card has its Moon Card.',
    moonKept: (n: number) => (n === 1 ? 'One Moon Card is kept for your next card.' : `${n} Moon Cards are kept for your next cards.`),
    /**
     * In the button's place while the purchase that waits for the store was made for an EARLIER card
     * (none for this one): its arrival pays that card, and this card's own is another purchase.
     */
    moonWaitsEarlier: 'A Moon Card bought for an earlier card is waiting for the store\'s answer. When it arrives it pays that card\'s whole Moon side. This card\'s own can be bought later.',
    // --- Next card: a step that cannot be undone, so the button arms and says what it does ---
    next: 'Next card',
    nextAgain: 'Tap again',
    /**
     * Said in plain text in the summary from the moment the card is full, before any press (above
     * Claim first, then above Next card in the same place; and in that button's accessibility label).
     * `nextOnItsWay` is said only of a Moon Card bought for THIS card.
     */
    nextCloses: (n: number) => `Next card closes this card's Moon side. Card ${n} has its own.`,
    nextPlain: (n: number) => `Next card begins card ${n}.`,
    nextOnItsWay: 'A Moon Card bought for this card is on its way. When it arrives it pays this card\'s whole Moon side.',
    nextBegins: (n: number) => `Card ${n} begins`,
    /** One calm line: no clock. On a full card it also says when the next card's rewards start. */
    calm: 'No clock. The card waits for you.',
    calmFull: 'No clock. A full card waits, and the next card\'s rewards start with Next card.',
    // --- its line in the Shop's Offers ---
    offerWait: (n: number) => (n === 1 ? '1 reward waits' : `${n} rewards wait`),
    offerSee: 'See the card',
  },
  // ===== the Moon Pack (M62; docs/design/market-round2.md 4, 5.1, 5.4) ============================
  // Word rules (strings.test.ts holds them): what is in the Moon Pack is not the player's until it
  // is bought, so nothing in this section says yours (but the one "not yours"), earned, saved, won,
  // tip, claim, collect, free or open. It is a pack the Shop sells, and it is bought.
  moonPack: {
    title: 'Moon Pack',
    /** The four sentences of its card, in this order (4.1); every figure comes from the rules. */
    what: 'A pack of Moonstones the Shop sells. What is in it is not yours unless you buy it.',
    grows: (ticket: number, gold: number, cap: string) => `Each ticket you fill adds ${ticket} ${ticket === 1 ? 'Moonstone' : 'Moonstones'} to the pack, the dragon's gold ticket ${gold}. It holds up to ${cap}.`,
    sale: (min: string) => `From ${min} it is for sale: everything in it for the price shown. The price is the same whatever it holds.`,
    after: 'After a purchase the next one starts empty.',
    /** Only while none was bought and this one began with something. */
    first: (start: string) => `This first one came with ${start} in it.`,
    /** What it holds of what it can hold. */
    holds: (held: string, cap: string) => `${held} of ${cap}`,
    full: (cap: string) => `Full. It holds ${cap} and no more.`,
    /** While it is not for sale yet it has no button: this line stands beside the count. */
    fromMin: (min: string) => `For sale from ${min}`,
    /** Beside the price: what a purchase gives now. */
    gives: (n: string) => `${n} Moonstones`,
    kept: 'Kept with this game on this phone. It cannot be restored after a reinstall or on a new phone.',
  },
  // ===== purchases that are used up: what arrived, what waits, where to turn (M59; 5.5, 5.6) =====
  paid: {
    /**
     * A receipt (a purchase that arrived later than its sheet): a plate with this title, one of the
     * bodies below and "Tap to close"; it stays until it is tapped. The figures are the ones frozen
     * in the ledger when it arrived (the player may have claimed since).
     */
    receiptTitle: 'Your purchase arrived',
    receiptClose: 'Tap to close',
    arrivedPack: (stones: string) => `+${stones} Moonstones.`,
    arrivedMoonPack: (stones: string) => `The Moon Pack: +${stones} Moonstones.`,
    /** The Moon Card on the card it was bought for: what it made ready, or nothing yet. */
    arrivedMoonCard: (card: number, what: string) => `The Moon Card for card ${card}. It made ${what} ready to claim.`,
    arrivedMoonCardNone: (card: number) => `The Moon Card for card ${card}. Its rewards come as you fill the card.`,
    /** The Moon Card for a card already left: its whole Moon side, paid at once. */
    arrivedMoonCardLeft: (card: number, what: string) => `The Moon Card for card ${card}: +${what}.`,
    arrivedMoonCardKept: 'A second Moon Card. It is kept for your next card.',
    /** An entry whose amounts cannot be read: the title alone says it. */
    arrivedPlain: 'It is added to your game.',
    /** Accessibility: the whole plate. */
    receiptLabel: (body: string) => `Your purchase arrived. ${body} Tap to close.`,
    /** From the press until the store's sheet opens (the store's list is asked first). */
    asking: 'Asking the store...',
    /** A day after a purchase got no answer the button works again: said beside it, so a second Buy is a choice. */
    standingNote: 'An earlier purchase has no answer yet. Buying again is a second purchase.',
    /** The same under a row of packs, where the line must name its pack (the title from game.json). */
    standingFor: (product: string) => `${product}: an earlier purchase has no answer yet. Buying again is a second purchase.`,
    /** While the store has not answered: on a pack's card, and in full on the Moon Pack's card and at the Moon Card's foot. */
    waiting: 'Waiting',
    waitingLong: 'Waiting for the store\'s answer. Nothing is added until it confirms. Keep the game on this phone until it arrives.',
    /** A purchase that waited three days with no answer: a row of its own that names the product (its title from game.json), until closed. */
    lapsed: (product: string) => `${product}: a purchase that was waiting has not arrived. Nothing was added. If the store charged you, it is added here when the store delivers it.`,
    lapsedClose: 'OK',
    /**
     * Why a Buy opened no sheet (the rules' reasons). Only these are said: the other reasons belong
     * to a button that is slate or not there, and a refusal with no reason gets the denied sound alone.
     */
    refusal: {
      notOnSale: 'Not for sale right now.',
      threeStand: 'An earlier purchase of this is still waiting.',
      waiting: 'An earlier purchase of this is still waiting.',
    } as Record<string, string | undefined>,
    unsaved: 'Could not save. Nothing was charged.',
    /** What a purchase answered at once gave, in a toast where it was bought. */
    gotMoonCard: 'This card has its Moon Card.',
    gotMoonCardKept: 'A second Moon Card. It is kept for your next card.',
    /** The list "Purchases on this phone" (Settings). */
    listTitle: 'Purchases on this phone',
    listLead: 'Purchases that are used up, as this phone recorded them. They are kept with this game on this phone.',
    listNone: 'Nothing bought yet.',
    listWaiting: 'Waiting for the store\'s answer',
    listLapsed: 'Has not arrived',
    listGave: (what: string) => `Gave ${what}`,
    /** A Moon Card put on its card gave nothing into the purse at once: it made the Moon side of the rewards already reached claimable. */
    listReady: (what: string) => `Made ${what} ready to claim`,
    listKept: 'Kept for the next card',
    listMoonCard: (card: number) => `For card ${card}`,
    /** A date as the list prints it: "2 Dec 2026". */
    months: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as readonly string[],
    date: (day: number, month: string, year: number) => `${day} ${month} ${year}`,
  },
  // ===== spokes =================================================================================
  spokes: {
    back: 'Back',
    // --- the Ladder Book (5.2) ---
    bookTitle: 'Ladder Book',
    bookFound: (n: number, of: number) => `${n} of ${of} goods found`,
    ladderCount: (n: number, of: number) => `${n}/${of}`,
    ladderLabel: (chain: string, n: number, of: number) => `${chain}, ${n} of ${of} found`,
    worth: (coins: string) => `Worth ${coins} on a ticket`,
    notYet: 'Not made yet',
    unknown: '?',
    bestLegend: 'A brass ring marks the best good of each ladder made this season.',
    ladderDone: (n: number) => `The ladder is complete. Lantern ${n} glows for it.`,
    ladderToGo: (n: number) => (n === 1 ? '1 more good completes this ladder.' : `${n} more goods complete this ladder.`),
    bookNote: 'A good made for the first time stamps its rung. Stamps light lanterns; they pay no coins.',
    oddsOpen: 'Odds',
    oddsLabel: 'Lucky and gift box odds',
    oddsTitle: 'Luck and gifts',
    luckyHead: 'Lucky merges',
    lucky: (n: number) => `1 in ${n} merges is Lucky and goes two tiers up.`,
    luckyBase: (n: number) => `The usual odds are 1 in ${n}.`,
    luckyFromSeason: (season: string) => `${season} sets them now.`,
    luckyFromLantern: (n: number) => `Lantern ${n} sets them now.`,
    sparks: (tiers: number, held: number) => `A Lucky Spark lifts a merge ${tiers === 1 ? 'one more tier' : `${tiers} more tiers`}. You hold ${held}.`,
    giftHead: 'Gift boxes',
    giftEvery: (n: number) => `A gift box comes with every ${n} filled tickets.`,
    giftSlots: (n: number) => `It holds ${n} slots; each slot is one of:`,
    giftCoins: (pct: number, coins: string) => `${pct} %: coins, ${coins} at today's pace`,
    giftGood: (pct: number) => `${pct} %: a good from an open stall`,
    giftSpark: (pct: number) => `${pct} %: a Lucky Spark`,
    oddsClose: 'Close',
    // --- the Lantern Gate (5.3) ---
    gateTitle: 'Lantern Gate',
    gateLit: (n: number, of: number) => `${n} of ${of} lanterns lit`,
    gateNote: 'Each lantern is earned once, by a feat, and stays lit for good.',
    gateNext: 'Next to light',
    gateLitHead: 'Lit',
    gateDark: 'Still dark',
    gateNone: 'No lantern is lit yet.',
    gateAll: 'Every lantern on the gate is lit.',
    lanternNo: (n: number) => `${n}`,
    progress: (have: string, need: string) => `${have}/${need}`,
    gives: (what: string) => `Lights: ${what}`,
    // the feats (5.3)
    featTickets: (n: string) => `Fill ${n} tickets`,
    featTier: (k: number) => `Make a good of tier ${k}`,
    featDiscover: (n: string) => `Find ${n} goods for the Book`,
    featMerges: (n: string) => `Make ${n} merges`,
    featSeasons: (n: number) => (n === 1 ? 'Close a season' : `Close ${n} seasons`),
    featLadder: 'Complete a ladder of the Book',
    featParades: (n: string) => `Fill ${n} Parade tickets`,
    featMinders: 'Hire every minder in one season',
    featThreeLine: (n: string) => `Fill ${n} tickets of three lines`,
    featShutters: (n: number) => `Open all ${n} shutters`,
    featTier8s: (n: number) => `Make ${n} goods of tier 8 in one season`,
    // what a lantern changes (5.3)
    effCounters: (n: number) => `${n} counters on the street`,
    effBasket: (pct: number) => `The Basket pays ${pct} % of a good's worth`,
    effShelf: (n: number) => `Shelves hold ${n} goods`,
    effParade: (min: string) => `A Parade every ${min} min`,
    effAway: (h: string) => `Minders keep the stalls ${h} h longer while you are away`,
    effLucky: (n: number) => `Lucky merges 1 in ${n}`,
    effStartOpen: (chain: string) => `The ${chain} stall opens with each season`,
    effSeasoned: (n: number) => (n === 1 ? 'Seasoned gear holds one step' : `Seasoned gear holds ${n} steps`),
    effParadePay: (x: string) => `Parades pay ×${x}`,
    effMinders: 'Minders start each season hired',
    effRipe: (pct: number) => `Every gear drops a finer good ${pct} % more often`,
    effBeta: (pct: number) => `Each extra ticket line adds ${pct} % more`,
    effGiftSlots: (n: number) => `Gift boxes hold ${n} slots`,
    effMinderPace: (s: string) => `Minders sell every ${s} s`,
    effSparkTiers: (n: number) => `A Lucky Spark lifts a merge ${n} tiers`,
    effFestival: (n: number) => `The Festival gives ${n} Lucky Sparks`,
    effGiftEvery: (n: number) => `A gift box every ${n} tickets`,
    effTicketPay: (pct: string) => `Every ticket pays ${pct} % more`,
    // --- the Season scroll (5.6, 2.8, 2.11) ---
    scrollTitle: 'Season',
    festivalHead: 'The Festival',
    festivalHow: 'Bring each good to the Festival banner on the street, by drag or by tap.',
    lineFilled: 'Filled',
    lineReady: 'On the board now',
    lineLater: (chain: string) => `Once the ${chain} stall is open`,
    lineWaits: 'Still to make',
    festivalGives: (sparks: number) => `Filled, it gives ${sparks} Lucky Sparks and the season's street piece, and the season may close.`,
    festivalDone: 'The Festival is filled. The season closes when you choose.',
    resets: 'Resets',
    stays: 'Stays',
    /** The words of the rules' own lists (SEASON_RESETS, SEASON_STAYS), by item id. */
    resetItems: {
      coins: 'coins',
      goods: 'goods on the board',
      gearLevels: 'gear levels',
      stallLevels: 'stall levels',
      minderLevels: 'minders',
      stalls: 'stalls',
      bestTiers: 'best tiers',
      shelves: 'shelves',
      tickets: 'tickets',
      till: 'the till',
    } as Record<string, string>,
    stayItems: {
      boardSpace: 'board space',
      lanterns: 'lanterns',
      ladderBook: 'the Ladder Book',
      giftGoods: 'gift box goods',
      giftBoxes: 'gift box goods',
      pendingGoods: 'goods waiting for room',
      luckySparks: 'Lucky Sparks',
      moonstones: 'Moonstones',
      purchases: 'purchases',
      seasonedGear: 'seasoned gear',
      loyaltyCard: 'the Loyalty Card',
    } as Record<string, string>,
    nextHead: (season: string) => `Next: ${season}`,
    /** One sentence about the next season's place, by its character (2.11: never a list of conditions). */
    place: {
      none: 'Lanterns along the wire, and the street as it always was.',
      fireflies: 'Fireflies drift over the stalls, and lucky merges come more often.',
      harvest: 'Harvest baskets crowd the counters, and longer tickets pay a little more.',
      warmGear: 'Every gear runs warm, and finer goods drop more often.',
      lateCrowd: 'A late crowd lingers, and minders sell more often.',
      marketDay: 'It is market day, and the paper dragon passes more often.',
    } as Record<string, string>,
    newStall: (gear: string) => `The ${gear} opens on the street.`,
    piecesHead: 'Street pieces',
    piecesNone: 'Each season leaves a piece on the street when its Festival is filled.',
    close: 'Close the season',
    closeLocked: 'Fill the Festival to close the season.',
    // --- the season close confirm and the change of season (2.11, M36) ---
    confirmTitle: (season: string) => `Close ${season}?`,
    confirmBoxes: (n: number) => (n === 1 ? 'The waiting gift box opens first: its coins go with the purse, its goods wait for room.' : `The ${n} waiting gift boxes open first: their coins go with the purse, their goods wait for room.`),
    confirmGo: 'Close the season',
    confirmStay: 'Not yet',
    refused: 'The Festival is not filled yet.',
    refusedOther: 'The season stays open for now.',
    ceremonyOut: (season: string) => `${season} ends`,
    ceremonyIn: (season: string) => season,
    ceremonyTap: 'Tap to step onto the street',
  },
  // ===== hints and platform (the firefly, Android back, the loading screen) =====================
  hints: {
    loading: 'Lighting the lanterns',
    /** The away report (spec 2.9, decision M8), the mode's own sheet. */
    away: {
      title: 'Back at the stalls',
      /** "3 h 10 m", "42 m", "40 s". */
      hours: (h: number, m: number) => `${h} h ${m} m`,
      minutes: (m: number) => `${m} m`,
      seconds: (s: number) => `${s} s`,
      /** Names joined: "Old Brindle and Pim", "Old Brindle, Pim and Nettle". */
      and: (list: string, last: string) => `${list} and ${last}`,
      comma: ', ',
      /** "While you were away (3 h 10 m): Old Brindle and Pim sold 1,520 house goods, +18.2K." */
      sold: (time: string, names: string, goods: string, one: boolean, coins: string) => `While you were away (${time}): ${names} sold ${goods} ${one ? 'house good' : 'house goods'}, +${coins}.`,
      /** Only the shelves (no minder hired): the report alone. */
      alone: (time: string) => `While you were away (${time}): your gear filled its shelves.`,
      shelves: 'Your gear filled its shelves.',
      /** Away longer than the minders keep the stalls. */
      capped: (cap: string) => `The minders keep the stalls for up to ${cap}.`,
      collect: 'Collect',
      /** The coins to collect, large: "+18.2K". */
      gain: (coins: string) => `+${coins}`,
      /** The ad's label (decision M8), the share from the rules' multiplier. */
      ad: (percent: number) => `Watch ad: +${percent} %`,
      /** The same with the ad skip bought: no video, the reward alone. */
      adFree: (percent: number) => `Collect with +${percent} %`,
      adNotReady: 'The ad is still on its way',
    },
  },
} as const;
