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

**Sold in packs** (products of the shared kind `gems`; a larger pack is never fewer Moonstones a
dollar):

| Product id | Title | Moonstones | Price | Moonstones a dollar |
|---|---|---|---|---|
| `night_stones_80` | Handful of Moonstones | 80 | $0.99 | 80.8 |
| `night_stones_260` | Bowl of Moonstones | 260 | $2.99 | 87.0 |
| `night_stones_480` | Jar of Moonstones | 480 | $4.99 | 96.2 |
| `night_stones_1050` | Lantern of Moonstones | 1,050 | $9.99 | 105.1 |
| `night_stones_2300` | Cartful of Moonstones | 2,300 | $19.99 | 115.1 |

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
So a free player who does everything holds about 250 to 310 Moonstones after the first week (36 to 44
a day), and about 23 to 31 a day afterwards, when the lanterns are mostly lit: the first week is
worth about one Bowl ($2.99), and buys two or three medium pouches or eight small ones. The packs
sold are sized well above that (480 to 2,300).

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

- A plus on the purse opens the coin pouches; a plus on the Moonstone pill opens the packs.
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

Named as the owner's next decisions, not built:
- **A pack of $49.99 or more.** The five packs stop at $19.99. A larger one earns from very few
  players and changes how the shop reads; it is a product id and a row of the table when wanted.
- **A season pass.** Seasons are the natural frame (a free and a paid track of Moonstones, Sparks and
  street looks over one season). It needs its own screen, its own rules and a decision about what a
  player who buys late receives. It is the largest lever left.
- **A coin jar that fills as the player plays and is bought when full** needs the shared store to
  tell a mode when a consumable was bought (today only the kind `hoursOfIncome` does that). A shared
  change for all games, not this one's.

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

## 5. Before a release, in the consoles

The eight new product ids must exist in App Store Connect, Play Console and RevenueCat with the
right type, or a purchase cannot complete:
- consumable (can be bought again): `night_stones_80`, `night_stones_260`, `night_stones_480`,
  `night_stones_1050`, `night_stones_2300`;
- non-consumable (bought once, restorable): `night_welcome`, `night_masters_seal`, `night_owl_bundle`.

The rating questionnaires change in two answers, both written by `npm run sync` into
`games/night-market/store/RATING-NOTES.md`: a premium currency is sold, and there is a daily reward.
The loot-box answers stay "No". `REVIEW-NOTES.md` tells the reviewer what is sold and what Moonstones
buy; its checklist names the fields to compare with the build. The store screenshots predate all of
this and must be retaken with the new screens.

## 6. What to measure after launch, and the knobs

Measure. The events exist: the shared services log `ad_reward_offer_accepted` and `ad_reward_earned`
with the placement (`merge_<kind>`, `merge_daily`) and `iap_begin`, `iap_success`, `iap_cancel`,
`iap_fail` with the product id; the merge store actions log `stones_spend` { what: pouch, sparks or
ad_reward; item; stones }, `stones_earn` { from: daily or ad; stones; doubled } and
`welcome_offer_shown` { tickets }.

| Question | Read | If it is low |
|---|---|---|
| Does the starter pack convert? | buyers of `night_welcome` / players who reached ticket 12 | show it later (`shop.welcomeAfterTickets`), or raise what it holds |
| Are the ads watched? | ad views a daily player, by placement | shorten a wait (`ads.*Cooldown`); the Moonstone ad's 2 can become 3 |
| Do Moonstones get spent? | share of Moonstone spend that is pouches, Sparks, ad rewards | a share near all-pouches says Sparks and ad rewards are dear (`shop.sparks`, `shop.adStones`) |
| Are pouches worth it? | pouches bought per payer per season, and at which minute | move the paces (`shop.pouches[i].pace`); the lint keeps a larger pouch the better buy |
| Is the free income too much or too little? | Moonstones held by non-payers at day 7 | `shop.daily`, `shop.lanternStones`, `shop.seasonStones` |
| Does the Seal sell? | buyers of the Seal and of the bundle / payers | the price; never the 1.5 after launch (it is a promise to those who bought) |
| Does the ad skip sell where ads are? | buyers of Quiet Evening after the hint / players who saw it | `shop.adSkipHintAfter` |

Every number above is a field of the `shop` block (or `ads.stonesCooldown`): change it in
`src/config/merge.content.ts`, run `python3 scripts/content/build-night.py` and `npm run sync`. The
prices and the listing text are `scripts/content/night-store.json`; its `_numbers` block says which
sentence states which rule.
