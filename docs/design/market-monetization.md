# Lantern Row: what it sells, reviewed and changed

Status: rules, content and tests built on 2 December 2026, on the owner's order to review the game's
monetization and adjust it to earn what it honestly can. This document overrides
`market-design.md` 5.7's "cut on purpose" list for three things: a premium currency, a starter pack
and a daily gift. It does not override the rest of that list: no paid random items (gift boxes are
earned, never sold; `meta.chestsForSale` stays off), no energy, no countdown or returning offers, no
interstitials or banners, and an order never times out.

Where things live:
- rules: `src/engine/merge/shop.ts` (what Moonstones buy, the daily gift, the offer's state),
  `src/engine/merge/perks.ts` (ownership, the Moonstone clamp), the ad rewards in
  `src/engine/merge/actions.ts`; tests in `src/engine/merge/shop.test.ts`, the new actions inside the
  long random player (`play.test.ts`) and the coin-source test (`coins.test.ts`), and the store
  actions and real purchases in `src/modes/merge/wiring.test.ts`;
- numbers: the `shop` block of `src/config/merge.content.ts` (schema and defaults in
  `src/config/schema.merge.ts`); they are rules, not (tune) knobs: no bot uses them;
- products and listing text: `scripts/content/night-store.json`, copied into game.json by
  `scripts/content/build-night.py`;
- store actions: `src/modes/merge/actions.ts`;
- checks: `lintMergeProducts` (`src/config/schema.merge.ts`, run by the game-data lint) refuses a
  product no merge rule reads, so nothing on sale can do nothing; `npm run sync` writes the rating
  answers that follow (a premium currency is sold and spent in the game, a daily reward exists, no
  random item is sold).

---

## 1. Review: what the game sold, and what it left on the table

Before this change Lantern Row sold three things, each once: Blue Silk Awnings ($2.99, looks only),
Late Hours ($3.99, four more hours away) and Quiet Evening ($4.99, every ad reward without the video).
It showed four optional rewarded ads (fill one line, gear rush, call the dragon, +50 % on the away
report) and nothing else: no banner, no ad between screens.

That is an honest shop, and a small one. What it left on the table:

1. **No repeatable purchase.** A player who bought everything had spent $11.97 and could never spend
   again. In free games most of the income comes from the few players who buy more than once; this
   game gave them nothing to buy a second time.
2. **No entry price and no bundle.** The cheapest thing cost $2.99 and was a look. There was no small
   first purchase, and nothing that made the three products cheaper together.
3. **Nothing sold at the moment of need.** A player short of coins for a level, with a full board, or
   one line from a ticket, found the shop only behind its button on the bottom row; the shop held
   nothing for those moments anyway.
4. **Few ad placements, none on the gift box.** Three buttons with waits of 5, 15 and 20 minutes of
   play, in two sheets and the shop. The gift box, the moment a player most wants more, had none.
5. **The ad skip was never offered where ads are.** Quiet Evening is the best buy for anyone who
   watches the ads, and it was named only in the shop.
6. **No daily reason to return.** Coming back paid the till, which is the game; nothing marked the
   day itself.
7. **Seasons unused.** A season close is the game's strongest moment and carried no reward a
   purchase or an ad could attach to.

## 2. What changed

### 2.1 Moonstones, a second currency

Moonstones are kept in the shared `gems` (whole numbers, saved with every action that moves them,
never reset by a season close; the Season scroll's "Stays" list names them, item id `moonstones`).
Coins stay what they were: earned by play, reset each season.

**Sold in packs** (a larger pack is never fewer Moonstones a dollar). Since the second round
(section 2.5) there are six, they are of the shared kind `quoted` and are given once by the
store's transaction id; the game tells a pack by `merge.products.packs`, never by its kind:

| Product id | Title | Moonstones | Price | Moonstones a dollar |
|---|---|---|---|---|
| `night_stones_80` | Handful of Moonstones | 80 | $0.99 | 80.8 |
| `night_stones_260` | Bowl of Moonstones | 260 | $2.99 | 87.0 |
| `night_stones_480` | Jar of Moonstones | 480 | $4.99 | 96.2 |
| `night_stones_1050` | Lantern of Moonstones | 1,050 | $9.99 | 105.1 |
| `night_stones_2300` | Cartful of Moonstones | 2,300 | $19.99 | 115.1 |
| `night_stones_6500` | Wagonload of Moonstones (second round) | 6,500 | $49.99 | 130.0 |

**What they buy**, each named and exact (rules: `shop.ts`):

| What | Moonstones | Gives | Rule |
|---|---|---|---|
| Coin pouch, small | 30 | 60 × U coins | `shop.pouches[0]` |
| Coin pouch, medium | 100 | 240 × U coins (20 % more coins a Moonstone) | `shop.pouches[1]` |
| Coin pouch, large | 320 | 960 × U coins (50 % more coins a Moonstone) | `shop.pouches[2]` |
| Lucky Spark | 15 | 1 Lucky Spark | `shop.sparks[0]` |
| Lucky Sparks | 60 | 5 Lucky Sparks | `shop.sparks[1]` |
| Fill one line, now | 4 | the ad's reward, no video, the ad's wait untouched | `shop.adStones.fillLine` |
| Gear rush, now | 6 | the same | `shop.adStones.gearRush` |
| Call the dragon, now | 10 | the same | `shop.adStones.callDragon` |

- A pouch pays `roundCoins(pace × U)`, where U is the pace unit of `market-design.md` 2.3, the unit a
  gift box's coin slot is already priced in. The card's figure and the paid figure are one function
  (`pouchCoins`), so shown equals paid; the coins are booked under a sixth coin source, `pouch`. No bot
  buys a pouch, and `build-night.py` refuses a bot trace that holds one, so section 8's gates still
  measure the game a player gets without paying.
- An ad's reward for Moonstones is allowed only while the reward would do something, and the
  Moonstones are taken after the reward changed the game: they are never paid for nothing. "Call the
  dragon" while a Parade is out or due banks the next one (at most one banked this way; M52).
- Gift boxes are not sold for Moonstones or for money. Nothing random is sold.

**How the pouch sizes were chosen (the measurement).** `npx tsx scripts/content/merge-bot.ts --seed <n> --pouch`
plays the active bot at 2.0 s an action (the reference hand of M30) and prints, at minutes 10, 30, 60
and 120, the pace unit U and the coins of the following ten minutes. Twenty seeds (the 15 tuning
seeds 101 to 115 and the five named ones); a sample whose ten minutes cross a season close is left out:

| Minute | Samples | Coins a minute / U: median (lowest to highest) |
|---|---|---|
| 10 | 20 | 6.58 (3.75 to 11.80) |
| 30 | 20 | 3.10 (1.99 to 7.37) |
| 60 | 20 | 1.59 (0.93 to 4.11) |
| 120 | 15 (season 1 or the start of season 2) | 11.69 (1.39 to 46.10) |
| all | 75 | 3.99 |

The median over all samples is 4.0 coins a minute for each U (the median of the four rows' medians
is 4.8). At 4 × U a minute, 60, 240 and 960 × U are about 15 minutes, 1 hour and 4 hours of an active
player's coins. The ratio is not constant, and the table says so: inside a season U grows faster than
the hand's income, so a pouch is worth fewer minutes early (the small one about 9 minutes at minute
10) and more late (about 38 minutes at minute 60). That is the right way round: coins are short late
in a season, when levels are dear, and that is when a pouch should be worth buying.

**How the game gives them** (rules, not purchases):

| Source | Moonstones | Rule |
|---|---|---|
| A new game | 10 | `shop.startStones` |
| Daily gift, seven days in a row | 3, 4, 5, 6, 8, 10, 20 (and 2 Lucky Sparks on the seventh) | `shop.daily` |
| The same, each day doubled by an optional ad | twice the row | `claimDaily(…, doubled)` |
| A lantern lit | 5 | `shop.lanternStones` |
| A season closed | 10 | `shop.seasonStones` |
| "Free Moonstones" ad, once per 10 minutes of play | 2 | `shop.freeStones`, `ads.stonesCooldown` |

The daily gift counts UTC days from the wall clock, which comes into the rules as an argument. A
claim on the day after the last one takes the next row; a gap starts again at the first row; after
the seventh row it starts again at the first. A missed day costs the streak and nothing else: there
is no streak to buy back.

**What a free player holds.** Measured with the passive bot (five sessions of eight minutes a day,
40 minutes of play), which claims nothing and watches nothing, so these are the lantern and season
Moonstones alone, on three seeds:

| | Day 1 | Day 3 | Day 7 |
|---|---|---|---|
| Lanterns lit | 6 to 7 | 11 | 16 |
| Seasons closed | 0 | 1 to 2 | 5 |
| Moonstones held (with the 10 of a new game) | 40 to 45 | 75 to 85 | 140 |

On top of that, for a player who takes them: the daily gift gives 56 in seven days (8 a day; 112 with
every day doubled by its ad), and the "free Moonstones" ad gives up to 8 a day at 40 minutes of play.
So a free player who does everything held about 250 to 310 Moonstones after the first week (36 to 44
a day), and about 23 to 31 a day afterwards, when the lanterns are mostly lit. The second round adds
the free side of the Loyalty Card (section 2.5: 100 Moonstones and 6 Lucky Sparks a card; at 40
minutes a day reward 17 by day 7, about 50 Moonstones and 3 Sparks a week): **300 to 360 Moonstones
after the first week and 30 to 38 a day afterwards**, Lucky Sparks from 2 to 5 a week. The first
week is worth about one Bowl ($2.99), and buys two or three medium pouches or eight small ones. The
packs sold are sized well above that (480 to 6,500).

### 2.2 Products that last

| Product id | Kind | Title | Price | What it is |
|---|---|---|---|---|
| `night_awnings` | cosmetic | Blue Silk Awnings | $2.99 | unchanged |
| `night_late_hours` | unlock | Late Hours | $3.99 | unchanged |
| `night_quiet_evening` | skipAds | Quiet Evening | $4.99 | unchanged |
| `night_welcome` | starterPack | Opening Night Pack | $1.99 | 250 Moonstones and 5 Lucky Sparks, sold once |
| `night_masters_seal` | unlock | Master's Seal | $9.99 | every snack worth half as much again, for good |
| `night_owl_bundle` | unlock | Night Owl Bundle | $12.99 | the four permanent purchases in one ($21.96 bought one by one) |

- **Opening Night Pack**, the entry price. Its Moonstones are the product's own contents (the shared
  starter-pack kind grants them); its Lucky Sparks are added by the merge rules when the product is
  recorded (`shop.welcomeSparks`). Counted in Moonstones (a Spark is 12 to 15), it holds about 310 for
  $1.99, a little under twice what the Handful gives a dollar. It has no timer and never leaves: it is
  shown once by itself and then stays in the shop until bought.
- **Master's Seal**, the top single purchase. `shop.sealPay` 1.5 multiplies every good's value, so
  every ticket's price, every till sale, every Basket sale, U (and with it a pouch and a gift box's
  coin slot) and the away report rise together, from one place (`currentMods`), and a shown price is
  still the paid price. What things cost does not move. A price never falls because of it: bought in
  the middle of a ticket, the ticket's shown price rises at once. It multiplies on top of lantern 20's
  +5 %. The product's sentence says what it does to all three coin moments, not only tickets.
- **Night Owl Bundle.** One product id that stands for four. Ownership is decided in one function
  (`owns` in `perks.ts`): owning the bundle counts as owning Blue Silk Awnings, Late Hours, Quiet
  Evening and the Master's Seal. Its ad skip is the shared flag `entitlements.skipRewarded`, set by
  the merge rules when the bundle is recorded, so the shared ads service honours it like Quiet Evening.

A payer's lifetime spend is no longer capped: the permanent purchases come to $12.99 as the bundle
(or $21.96 one by one), the starter pack $1.99, and the packs can be bought again.

### 2.3 Two more rewarded ads

- **Free Moonstones**: 2 a video, ready again after 10 minutes of play (the play clock, M10, so the
  device clock does not move it). Every ad button with a Moonstone price teaches what Moonstones are
  for; this one hands some out.
- **The bag's coins once more**: opening a gift box whose coin slots paid coins leaves those coins
  standing (`gift.bonus`) until the next box is opened or the season closes; the ad pays them once
  more (booked as gift coins) and clears them. It is offered only while coins stand, so a video is
  never watched for nothing, and it has no wait: a box comes about every 25 tickets, which is its
  own limit. The bots do not watch it, so the guard "gift coins at most 15 % of all coins" still
  measures the boxes themselves.

Unchanged: the three older ads, their waits, and the away report's +50 %.

### 2.4 Where each thing is offered (the screens)

- A plus on the purse opens the coin pouches; a plus on the Moonstone pill opens the packs (while
  the Moon Pack of section 2.5 is for sale, that square shows its picture on gold instead).
- The Loyalty Card (section 2.5) has a chip in the top bar, a line in the Shop's Offers and a
  screen of its own; the Moon Pack is the first card of the Shop's Stones tab.
- A "Level up" button that costs more than the purse holds says how much is missing ("4.65K to
  go"); a press on it opens the coin pouches.
- Beside every ad button with a wait (the ticket's "Fill one line", the stall's "Gear rush", and the
  three rows of the Shop's Boosts), a second button with the same reward's price in Moonstones
  (`adStonesCost`, enabled by `canTakeAd`). Every spend of Moonstones takes two presses: the first
  arms the button ("Tap again"), the second spends.
- The starter offer shows once by itself after ticket 12 (`welcomeOffer` is `due`; the screens call
  `markWelcomeShown`), at a calm moment, never over a drag; from then on it is the shop's featured
  card until bought. It is never `due` in a game that does not sell the pack.
- After three videos (`adSkipHint`), the Shop's Boosts carry a line that names the ad skip, with a
  button to it (only while an ad skip is on sale and not owned).
- The daily gift lives in the shop, with a badge on the Shop button while a row is ready
  (`dailyGift(…).ready`); the badge waits until the scripted opening is over, so a new player's
  first minute belongs to the fox's ticket.
- The Night Owl Bundle is shown while it costs less than the parts the player still lacks, bought
  apart at the listed prices (`bundleOffered`, `src/ui/merge/shop/views.ts`), and its "Save N %"
  counts only those parts, rounded down. A player who already owns the dear parts is shown the rest
  instead (the rules sell the bundle either way).
- What a purchase gave, or why it did not go through, is said in a notice at the top of the screen
  (`src/ui/merge/overlays/Notices.tsx`, the shared store's own messages).
- The gold FILLED stamp (the Master's Seal) is the screens': `owns(cfg, g, 'seal')`.

### 2.5 The second round: the Wagonload, the Loyalty Card with its Moon Card, the Moon Pack

Ordered by the owner on 2 December 2026. **The specification is `docs/design/market-round2.md`**
(it wins where this note differs); the decisions are M59 to M62 in `market-design.md` section 11.
What a later reader needs first:

- **Every consumable is sold by the store's transaction id** (M59). The eight consumables (six
  packs, the Moon Pack, the Moon Card) are of the shared kind `quoted`: the game saves a quote
  before the store's sheet opens and gives each transaction once, by id, also when it is approved
  days later (Ask to Buy), paid a moment before the app was closed, or finished in the phone's
  settings after the sheet was left. The rules are `src/engine/merge/paid.ts`, the store actions
  `src/modes/merge/actions.ts` (`buyPack`, `buyMoonPack`, `buyMoonCard`), the receipts and the list
  "Purchases on this phone" their screens. The six purchases that last stay on the plain route.
- **The Wagonload** (M60): 6,500 Moonstones for $49.99, 130.0 a dollar, "+60 %". A percentage on a
  card is now computed from the store's own prices and is absent while the store has not given
  them; under the packs one line says what "+ %" is measured against.
- **The Loyalty Card** (M61): free, for everyone. A filled ticket marks it (the dragon's gold ticket
  three times), from a game's 31st ticket on. Thirty rewards a card, at 10, 30, 60, 100 and 150
  marks and then every 60 up to 1,650. The free side of a whole card is 100 Moonstones and 6 Lucky
  Sparks. **The Moon Card** ($4.99, a consumable for ONE card) adds a second reward to each of that
  card's thirty: 1,200 Moonstones and 15 Lucky Sparks a card, those already reached at once. No
  clock: a full card waits; "Next card" starts the next one and closes the old card's Moon side if
  none was bought for it, which the screen says before the press.
- **The Moon Pack** (M62): a pack of Moonstones that grows by 1 with each filled ticket (3 for the
  dragon's), holds up to 600 and is for sale from 300, at $2.99 for everything in it. The first of
  a game starts with 200. What is in it is not the player's until it is bought, and the words and
  pictures say so: nothing flies to it, it is never called a tip, a box or a thing to open or claim.
- **A price in Moonstones says what it is in money** ("about $0.37": the smallest pack's rate, in
  the store's currency), beside every Moonstone button.

Measured with the balance bot on the shipped game (20 seeds, 2.0 s an action; everything scales with
the seconds a real player takes for an action, which only a phone test can calibrate):

| | Steady play | Five sessions of 8 minutes a day |
|---|---|---|
| Filled tickets | about 185 an hour (150 to 220), in any hour of 24 | about 120 a day (100 to 145) |
| Share that are the dragon's | 2.7 % | 2.7 % |
| A card of 1,650 marks | 8.1 hours (7.3 to 8.9) | day 14 (13 to 14) |
| A Moon Pack from empty: for sale (300) | 1.5 hours | day 3 |
| A Moon Pack from empty: full (600) | 2.9 hours | day 5 |
| The first Moon Pack (starts at 200): for sale | about 40 minutes of a new game (125 tickets) | day 1 or 2 |

Filled tickets at the end of each hour of steady play (median of 20 seeds, lowest to highest):
1 h 188 (151 to 265); 2 h 407 (339 to 504); 4 h 786 (712 to 930); 8 h 1,541 (1,429 to 1,750);
12 h 2,272 (2,066 to 2,461); 24 h 4,438 (4,228 to 4,803).

The ladder of what a dollar buys (Moonstones a dollar at the listed prices): Handful 80.8, Bowl
87.0, Jar 96.2, Moon Pack at 300 100.3, Lantern 105.1, Cartful 115.1, Opening Night Pack 125.6,
Wagonload 130.0, Moon Pack full 200.7, the Moon Card over a whole card 240.5. The two products that
play fills are meant to be the best rates; per card of play they can sell at most 2,850 Moonstones
for $13.21, and a player who wants more than play has filled buys packs. The lints hold that order.

Two habits fill more tickets without moving the game on (sending customers away whenever "Not
tonight" is ready; never closing a season): `merge-bot.ts --tickets` measures them, and
`build-night.py` reports their median over five seeds as an aim (at most 1.20; measured 1.11 and
1.14). The aim is on the median, and single games go further: over the five seeds, 1.06 to 1.25
times the plain player's filled tickets at hour 12 for the first habit and 1.11 to 1.64 for the
second. A single game of a player who never closes a season reached 1.64 times the tickets, and a
ticket is what marks the Loyalty Card and fills the Moon Pack, so that player's card and Moon Pack
moved that much faster. Both habits are accepted as measured (the lead's ruling of 9 December
2026); nothing in the rules holds them back.

## 3. What was deliberately not done

- **Paid gift boxes.** A box's contents are random. Selling it for money or for Moonstones is a paid
  random item: it changes the age rating in several countries, needs the odds line on the listing,
  and is what `meta.chestsForSale` exists to forbid. The boxes stay earned.
- **Energy.** It would sell the right to play. The game's promise is that the hand always has work.
- **Countdown or returning offers.** The starter pack has no clock. A timer that restarts is a lie,
  and a real one punishes the player who was away.
- **Interstitials and banners.** Every ad is one the player starts. An ad between screens would earn
  a little from players who then leave.
- **Paying to skip an order.** A ticket's last line is always the player's to place; "Fill one line"
  never fills it, for an ad or for Moonstones. Nothing merges for the player.
- **A streak that can be bought back**, and Moonstones that expire: neither exists.

The three things once named here as the owner's next decisions (a pack of $49.99, a pass, a jar
that fills as the player plays) were ordered on 2 December 2026 and are built: section 2.5.

## 4. Known limits

- **The device clock and the daily gift.** Moving the clock back gives nothing (a day at or before
  the last claimed one is never ready). Moving it forward gives the next day's row early. The same
  limit as time away (M49), and worth the same: a few Moonstones.
- **A reinstall and the starter pack.** The shared store grants a restored starter pack's contents
  onto the new save, as it does for the second game's. The old save, with its Moonstones, is gone
  with the reinstall, so nothing is gained twice on one save.
- **A pouch in a season's first minutes holds little.** U starts again with the season (a small
  pouch is 720 coins before the first stall opens, millions late in a season). The card always shows
  the exact coins, and the amount grows as stalls open and level up; the screens should let that
  figure be seen before the tap, and may say that coins start again with the season.
- **Buying the bundle after some of its parts** pays for those parts twice. The Shop stops showing
  the bundle once the missing parts are cheaper bought apart (2.4), and until then its saving is
  counted against the missing parts only.
- **Store prices are the stores' tiers.** The "Moonstones a dollar" column is in US prices; other
  currencies round each tier their own way.
- **The second round's limits** are section 8 of `market-round2.md`. The ones an owner must act on:
  the quote route has never met a real store (the run of its section 7.1 is a gate of
  `npm run validate:release`); the game has no support address yet (`store.supportUrl`); it reads
  no age; a reinstall loses the Moon Pack's contents, an unfinished card and a purchase still
  waiting for its answer, because saves are on the device only (on an iPhone they are not even in
  the phone's own backup unless the shared app config says so); a refund takes nothing back; no
  offer code or promo code may be issued for the eight consumables (section 5); and a single game
  of a player who never closes a season filled 1.64 times the tickets (2.5).

## 5. Before a release, in the consoles

The fourteen product ids must exist in App Store Connect, Play Console and RevenueCat with the
right type, or a purchase cannot complete (`npm run sync` writes the whole table, with each
product's console name, description and review note from `games/night-market/store/console.json`,
into `RATING-NOTES.md`):
- consumable (can be bought again; given once by the store's transaction id): `night_stones_80`,
  `night_stones_260`, `night_stones_480`, `night_stones_1050`, `night_stones_2300`,
  `night_stones_6500`, `night_moon_pack`, `night_moon_card`. In the Play Console, multi-quantity
  checkout off for each of the eight (several units in one checkout are one transaction id, and
  the game gives one);
- non-consumable (bought once, restorable): `night_awnings`, `night_late_hours`,
  `night_quiet_evening`, `night_welcome`, `night_masters_seal`, `night_owl_bundle` (in RevenueCat,
  marked non-consumable for Google Play).
An id can never be changed or reused once a console holds it, and a consumable is taken off sale
in the consoles, never removed from the game's list.

**No codes for the eight consumables.** No offer code, promo code or other purchase begun outside
the game's own Buy (a code redeemed in the store's app, a purchase started on the product's page
in the store) may be issued for the eight consumables, in either console: the game gives a
consumable only against a quote this save made when its Buy was pressed, so a consumable that
reaches the account without a quote of this save is not given, and whoever redeemed the code
holds nothing. `RATING-NOTES.md` carries the same line in its by-hand steps.

**The store-build run** (`market-round2.md` 7.1). The quote route has never met a real store, so
before any submission, on a store build of that version, on each store, with a sandbox account:
1. each of the eight consumables bought once: given at once, the figure the button showed;
2. the same pack bought twice in a row: two ids, given twice;
3. Ask to Buy (Apple) / a slow payment (Google): approved while the game is open; while it is
   closed; while it is closed and the game opened four days later: given each time, with the
   receipt "Your purchase arrived";
4. Ask to Buy pending more than 72 real hours, then declined: nothing given, nothing stuck;
5. the app killed at the store's sheet after paying: given at the next start;
6. an interrupted purchase (the sheet ends, the player finishes it in the phone's settings): given
   exactly once, at the latest at the next start, with the receipt;
7. a pack bought, the game deleted and installed again, then, more than an hour after the pack was
   bought, Buy pressed and the app killed at the sheet, then Restore: nothing is given; Restore
   brings back the six that last and no consumable, and says "<n> purchases restored." for what
   it brought back ("1 purchase restored." for one; "Nothing to restore." when it brought back
   none: the account holds none of the six, or the start had already brought them back and their
   rows said Yours before the press). The hour is the date rule's (`market-round2.md` 1.4,
   amendment 2): it lets a purchase of the last hour before the Buy through, so with the Buy
   pressed sooner that pack is given once, with the receipt "Your purchase arrived", and that is
   no failure of this point;
8. Buy and a start with no network, and on a network that never answers, both timed: the start is
   not held beyond 2.5 s, Buy says "Store not reachable" within 8 s;
9. what the shared quote route's own documents still owe (`yard-stage2.md` 9.1,
   `yard-decisions.md` 15.11 g): one id for a purchase in its own listing, the later listing and
   the listener; no answer from a cache offline; the listing's request time is the store server's,
   with the phone's clock three days ahead; offline, the listing fails or carries the old time.
The day it is done, a line goes into `games/night-market/store/releases.json` `storeRuns` for each
store, dated that day the ISO way ("2026-12-20"): a line dated after the day of the check is
refused. `npm run validate:release` refuses the game without the two lines, and without a support
address (`store.supportUrl`: an https page on a real host, not a mail address).

The rating questionnaires' answers are written by `npm run sync` into
`games/night-market/store/RATING-NOTES.md`: a premium currency is sold, there is a daily reward,
and (second round) a free track of fixed rewards with a consumable second side, and a consumable
pack that grows by play; nothing has a clock or a stock, and the loot-box answers stay "No".
`REVIEW-NOTES.md` tells the reviewer what is sold and what Moonstones buy (its pasted part is held
to App Store Connect's 4,000 bytes; what explains one product is that product's review note in
`console.json`); its checklist names the fields to compare with the build. Each product needs one
App Review screenshot (`games/night-market/store/iap/<productId>.png`): `npm run validate` warns
while one is missing and `npm run validate:release` refuses the game.

## 6. What to measure after launch, and the knobs

Measure. The events exist: the shared services log `ad_reward_offer_accepted` and `ad_reward_earned`
with the placement (`merge_<kind>`, `merge_daily`) and `iap_begin`, `iap_success`, `iap_cancel`,
`iap_fail` with the product id; the merge store actions log `stones_spend` { what: pouch, sparks or
ad_reward; item; stones }, `stones_earn` { from: daily or ad; stones; doubled } and
`welcome_offer_shown` { tickets }. The second round adds `stones_earn` { from: pack or moonPack;
stones; late }, `moon_card` { card; at_once; banked; stones; sparks; late } (`stones` and `sparks`:
what entered the purse at once with that purchase, the whole Moon side of a card that had been
left when `at_once`, else 0; they are in no `stones_earn` and no `card_claim`, so the Loyalty
Card's Moonstones and Lucky Sparks are the sum of `card_claim` and `moon_card`), `card_claim` {
card; free; moon; stones; sparks }, `card_next` { card; moon } and `paid_refused` { product;
reason }.

| Question | Read | If it is low |
|---|---|---|
| Does the starter pack convert? | buyers of `night_welcome` / players who reached ticket 12 | show it later (`shop.welcomeAfterTickets`), or raise what it holds |
| Are the ads watched? | ad views a daily player, by placement | shorten a wait (`ads.*Cooldown`); the Moonstone ad's 2 can become 3 |
| Do Moonstones get spent? | share of Moonstone spend that is pouches, Sparks, ad rewards | a share near all-pouches says Sparks and ad rewards are dear (`shop.sparks`, `shop.adStones`) |
| Are pouches worth it? | pouches bought per payer per season, and at which minute | move the paces (`shop.pouches[i].pace`); the lint keeps a larger pouch the better buy |
| Is the free income too much or too little? | Moonstones held by non-payers at day 7 | `shop.daily`, `shop.lanternStones`, `shop.seasonStones`, `shop.card.tiers[].free` (a promise once shipped: it may only rise) |
| Does the Seal sell? | buyers of the Seal and of the bundle / payers | the price; never the 1.5 after launch (it is a promise to those who bought) |
| Does the ad skip sell where ads are? | buyers of Quiet Evening after the hint / players who saw it | `shop.adSkipHintAfter` |
| Do cards get finished? | `card_next` a player a week; `card_claim` by reward | the first rewards come sooner or the later ones closer (`shop.card.tiers[].at`: a promise once shipped, it may only be made easier) |
| Does the Moon Card sell, and when? | `moon_card` per `card_next`, and `at_once` against not | raise a Moon side (`shop.card.tiers[].moon`: never lower it); the price |
| Is the Moon Pack bought at 300 or full? | `stones_earn` from `moonPack` by `stones` | `shop.moonPack` (`cap` may rise, `min` may fall; never the other way) |
| Do Buys end without a sheet? | `paid_refused` by `reason`; the store's "not reachable" notices | the 24 hours and the three quotes of `src/engine/merge/paid.ts` are rules, not knobs: read section 1.4 first |

Every number above is a field of the `shop` block (or `ads.stonesCooldown`): change it in
`src/config/merge.content.ts`, run `python3 scripts/content/build-night.py` and `npm run sync`. The
prices and the listing text are `scripts/content/night-store.json`; its `_numbers` block says which
sentence states which rule.
