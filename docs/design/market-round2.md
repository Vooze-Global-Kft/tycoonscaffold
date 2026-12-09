# Lantern Row: the second round of what it sells (the lead's specification)

Status: ordered by the owner on 2 December 2026 ("build it": the three things
`market-monetization.md` section 3 named as the owner's next decisions) and built from this
document, which was attacked by six reviews before the build and corrected by what the builders
found. It is the specification of the round: where it differs from `market-monetization.md` it
wins; the decisions are recorded as M59 to M62 in `market-design.md` section 11.

Three things are built:

1. **A sixth pack**, the Wagonload of Moonstones, at $49.99.
2. **The Loyalty Card** (the "pass"): a card every filled ticket marks, with a free reward and, for a
   player who bought the **Moon Card** for that card, a second reward at every step.
3. **The Moon Pack** (the "jar that fills as you play"): a pack of Moonstones that grows with every
   filled ticket; buying it is a purchase at a fixed price for everything in it.

**Names.** They are settled here because a product id can never be changed once a console holds it.

- The game already calls its run a "season" and sells a "Jar of Moonstones", so neither word is used
  for the new things. The pass is the **Loyalty Card** with its **Moon Card**.
- The growing pack is the **Moon Pack**. It is not a "tip" anything (section 4.1 says why) and not a
  box, chest, crate or bag: this game's gift boxes are random, earned, and promised to both stores
  as never for sale, and "box" is the stores' own word for paid random items. Its verb is never
  "open": it is bought. In code it is `moonPack` (the six ordinary packs are `packs`).
- The card is not a "stamp card": "stamp" already means the FILLED stamp on a ticket and the Ladder
  Book's stamps ("Stamps light lanterns; they pay no coins"), so a ticket **marks** the card.
- This document says "paid ticket" for the rule (the code's `ticketPaid`). No text a player or a
  store reviewer reads says so: there it is a **filled ticket** ("paid" would read as bought, and
  with "Loyalty Card" as marks for spending).
- Two phrases may not appear in any string of this game at all, because they are another game's
  names and the bundle check refuses them: "the pass" and "free tip jar".

---

## 0. What does not change

Nothing random is sold. No energy. No clock on any offer; nothing a player holds expires or is lost
by being away or by waiting. Two things have an end that is not a clock: a full Moon Pack stops
growing (a size), and a card's Moon side closes when the player starts the next card (the player's
own press). No interstitials and no banners. An order never times out. Every figure a card shows is
what is given. A spend of Moonstones takes two presses; a purchase for money goes through the
store's own sheet. Tickets are paid only by the player's own drop, so the Moon Pack and the card
move only while the player plays: never in a tick, never while away.

---

## 1. Every consumable is sold by the transaction's id (Decision M59)

### 1.1 Why

Until now a Moonstone pack was granted by the shared store's plain route: one grant when the store's
sheet answers. That route keeps no transaction id. A pack that is approved later (Ask to Buy, a slow
payment) or paid a moment before the app is killed is charged and never granted. With a $49.99 pack
that loss is dearer, and the two new consumables (the Moon Pack, the Moon Card) need more than that
route can give: what is granted depends on the game's state, so it must happen exactly once for each
transaction, also when the transaction arrives hours later.

The shared store already has such a route, built for the fifth game and ruled in
`yard-decisions.md` part 6 section 15 (called RULING 15 below): `buyQuoted`. The mode saves a
**quote** before the store's sheet opens (with the transaction ids the store already lists for the
product, `known`); the mode grants each transaction once, by id, to a quote; a transaction with no
quote belongs to another save and is not granted. Lantern Row becomes the first game to sell
through it.

### 1.2 The shared change (small, and the only one)

- `src/config/schema.ts`: one new product kind, **`quoted`**: "a consumable the mode grants by its
  own rules (`EngineMode.grantProduct`) with the store's transaction id, at what the mode quoted and
  saved before the store's sheet opened (`buyQuoted`). `value` is the mode's to read. `hoursOfIncome`
  is the first kind of this family." (The name is free: no string literal `quoted` exists in `src`
  or `scripts`, and it is no theme word.)
- `src/engine/meta.ts`: `isModeGranted(product)` (true for `hoursOfIncome` and `quoted`), used where
  the kind `hoursOfIncome` is tested today (`grantPurchase`, `grantsHoursOfIncome`, which keeps its
  name), and a `case 'quoted'` beside `case 'hoursOfIncome'` in `applyProduct`.
- `src/state/store.ts`: the four literal tests of the kind become `M.isModeGranted(p)`
  (`grantTransaction`, `applyListing`, `purchase`'s refusal, `buyQuoted`'s gate). That list is
  complete (searched: every other mention is the fifth game's own, a test or a comment).
- `src/ui/meta/shop/Store.tsx`: the new kind's row (`null`) in its `Record` over the kinds.
- **The purchase service may not hold the game back.** On this route (a game whose mode grants
  products; no other game is touched):
  - the start has ONE limit of 2.5 s, counted from its beginning, for the remote config,
    `iap.init()` and the first listing together (`iap.init().then(() => iap.listing())` is raced
    against it; the service is configured synchronously and its product fetch goes on in the
    background, prices appearing through its change listener): an answer in time is applied before
    the first frame, exactly as now; a later one is routed when it arrives, by the same path as the
    listener's. `iap.owned()` is still called but no longer awaited (it answers from the store's
    cache, also with no network; the non-consumables it names are applied when it answers, as
    today). Grants are by id against the saved ledger, so the race can grant nothing twice, lose
    nothing and misdirect nothing (attacked and held);
  - the listing read at Buy is raced against 8 s: "Store not reachable", outcome `failed`. No quote
    exists yet at that point, so giving up costs nothing, and a late answer is routed.
  RULING 15 does not forbid this (15.8 says the check reads a fresh listing and runs once more after
  the listener is subscribed, not when it is applied). The one sentence that says "before the first
  frame" (`yard-stage2.md` 2.15.5) and the title of the test at `store.grant.test.ts` that repeats it
  are amended in the same change: an answer within the limit is applied before the first frame, a
  later one is routed when it arrives. The fifth game's route is dark and its tests keep their
  assertions.
- `src/services/iap.ts`: `priceNumber(product): { amount: number; currency: string } | null`, the
  store's own price of a product as a number with its currency code (null until the store has given
  it; on the simulated store of a development build the number read from the listed price, as US
  dollars), for the percentages of section 2 and the money figures of section 5.8.
  `src/ui/hints/targets.ts`: the comment that lists the merge keys gains the landing places
  `loyalty` and `loyalty:stones` (not `card`: the tab-shell games already have `card:<cardId>`) and
  `stones`, `shop:purse`, `shop:stones`, which were used and not listed.
- `src/config/lint.ts` (Node only, in no bundle): a product of kind `quoted` in a game whose mode is
  not merge, or of kind `hoursOfIncome` outside salvage, is an error (nothing else refuses a product
  that is on sale and can never be sold). `scripts/sync.ts` prints the kind `quoted` as "consumable,
  granted by transaction id".
- No new hook, no new store state, no new field on a product, no default that would change another
  game's parsed config. No other game lists the kind, so no other game's behaviour changes (the
  predicate is false for every product they list); their export reports go stale (the files are in
  every bundle) and are renewed.
- Tests: `src/engine/meta.grant.test.ts` and `src/state/store.grant.test.ts` gain the same cases for
  the new kind (a parametrised product), cases for the two time limits (an `init` or a listing
  that never answers does not hold the start; one that answers late is routed and grants once; a
  Buy whose listing never answers ends `failed` with no quote left behind; these need faked timers:
  the file fakes only the date today), and nothing existing is weakened. `src/services/iap.test.ts`
  gains `priceNumber`; the lint rule has its test.
- **After the review (three more changes to `src/state/store.ts`, none of which changes what a game
  without the route does):** `save()` answers whether the write reached the disk (`Promise<boolean>`; it answered
  nothing before and no other game reads it), which is how a Buy knows whether its purchase is
  saved before it logs it (1.5); `restorePurchases()` answers how many non-consumables came back,
  counting those the listener applied while the store was being asked (the store may report the
  restored account to its listener before `restore()` answers; a game without the listener gets
  the number it always got); `resume()` reads the store's listing once when it starts a new
  session (thirty minutes away or more; never at a shorter return such as a video or the app
  switcher), not waited for, handed over by the listener's path, a failure recorded.
  `store.grant.test.ts` holds each, with the game that has no route unchanged.

### 1.3 Lantern Row's products after this round (fourteen)

| Product id | Kind | Title | Price | Store type |
|---|---|---|---|---|
| `night_awnings` | cosmetic | Blue Silk Awnings | $2.99 | non-consumable |
| `night_late_hours` | unlock | Late Hours | $3.99 | non-consumable |
| `night_quiet_evening` | skipAds | Quiet Evening | $4.99 | non-consumable |
| `night_welcome` | starterPack | Opening Night Pack | $1.99 | non-consumable |
| `night_masters_seal` | unlock | Master's Seal | $9.99 | non-consumable |
| `night_owl_bundle` | unlock | Night Owl Bundle | $12.99 | non-consumable |
| `night_stones_80` | **quoted** | Handful of Moonstones | $0.99 | consumable |
| `night_stones_260` | **quoted** | Bowl of Moonstones | $2.99 | consumable |
| `night_stones_480` | **quoted** | Jar of Moonstones | $4.99 | consumable |
| `night_stones_1050` | **quoted** | Lantern of Moonstones | $9.99 | consumable |
| `night_stones_2300` | **quoted** | Cartful of Moonstones | $19.99 | consumable |
| `night_stones_6500` | **quoted** | Wagonload of Moonstones (new) | $49.99 | consumable |
| `night_moon_pack` | **quoted** | Moon Pack (new) | $2.99 | consumable |
| `night_moon_card` | **quoted** | Moon Card (new) | $4.99 | consumable |

A pack's `value` is its Moonstones, as before. The merge block names what each quoted product is:
`merge.products.packs` (the six ids, smallest first), `merge.products.moonPack`,
`merge.products.moonCard`. Nothing in the rules or the screens tells a pack by its kind any more.
The six non-consumables stay on the plain route, where they are already safe (a non-consumable the
store lists is applied once by its id: at the sheet, at the next start, from a listing and by
Restore, each only when not owned).

Promises once shipped: the eight quoted ids, their kind and each pack's `value`. A product is taken
off sale in the consoles, never removed from the list or re-kinded (a transaction whose product is
gone from the list is dropped before the mode sees it); another amount is a new product id. A merge
game that sells a quoted product sells no `gems` and no `timeWarp` product (on this route the store
tells a waiting buyer "the purchase arrives here once it is approved", which only the quote route
and the non-consumables can keep). `lintMergeProducts` holds all of it, and `wiring.test.ts` pins
the eight ids and the six values.

### 1.4 The mode's side: `merge.paid` (`src/engine/merge/paid.ts`)

State, kept across seasons:

```
merge.paid = {
  pending: PendingQuote[],   // quotes, in the order they were made
  ledger: PaidEntry[],       // every transaction granted; never cut short
  n: number,                 // quotes made so far (their ids: q1, q2, ...)
}
PendingQuote = { id, product, atMs, askedMs, known: string[],
                 state: 'open' | 'waiting' | 'old',
                 wait: 'pending' | 'unconfirmed' | null,
                 told: boolean,   // an old quote's one line was closed by the player
                 what: { kind: 'pack', stones } | { kind: 'moonPack', shown } | { kind: 'moonCard', card } }
PaidEntry   = { txId, product, quote, what, purchasedMs,
                gave: { stones, sparks, card: number | null, banked: boolean, readyStones, readySparks },
                seen: boolean,   // the player has been told (its Buy showed it, or its receipt was closed)
                late: boolean }  // its receipt logs it when closed (a later arrival, or a Buy that could not record it)
```

`gave` is what the receipt prints, frozen at the grant. `stones`, `sparks`: what entered the purse of
Moonstones and the Lucky Sparks with this transaction (a pack, the Moon Pack, a Moon side paid at
once; else 0). `card`: the card the Moon Card went to (null for a pack, the Moon Pack and a banked
one). `banked`: kept for a next card. `readyStones`, `readySparks`: the Moon side of the rewards
already reached on that card at the moment of the grant (what became claimable; else 0).

The numbers of these rules are constants exported from `paid.ts`, not content: 3 standing quotes a
product, 24 hours, 72 store hours, the one hour of the date rule, 3 old quotes of each kind.

The rules follow RULING 15 as the fifth game's do (`src/engine/salvage/shop.ts` is the model to read;
it may not be imported), with three amendments for this game, each because money would otherwise be
lost or given unpaid (they are recorded in M59):

1. **Nothing is deleted by time.** RULING 15.6 withdraws a quote 72 store hours after it was asked;
   a purchase approved after that (a parent may answer at any time) would be charged and never
   given. Here such a quote becomes **old**: it no longer *stands* (it does not count for the three
   that may stand, the 24 hours, or any "Waiting" on a screen), but it keeps its place and the grant
   matches it exactly like a standing one. Old quotes are kept in two groups a product, each of at
   most 3 (a fourth removes that group's oldest): those that were `waiting` when they turned old
   (`wait` is not null: a charge may be on its way; `told: false`, so their line shows once), and
   the others (`wait` null: a sheet that was left or cancelled; `told: true`, never shown). A
   cancelled sheet can so never push out a purchase that is still waiting for its answer.
2. **The store's date keeps old purchases out.** `known` protects a quote only if the listing read at
   Buy already showed the account's history; after a reinstall the history can arrive later (a
   Restore, the first purchase). So a transaction whose store date (`purchasedMs`) is known and is
   more than one hour before the quote's `askedMs` is not that quote's: it is skipped for it like an
   id in `known`. Both times are the store's own; the device's clock is still never read for a grant.
3. **A granted id is told to the other quotes.** When a transaction is granted, its id is added to
   the `known` of every other quote of that product, so a lost ledger alone cannot grant it again.

In this game's words:

- **Quote** (`quotePaid(cfg, g, product, now, known, askedMs)`, the store's `QuoteFn` once bound to
  a product). The same object (no sheet opens, nothing is charged) when, in this order: the product
  is not on sale or is not one of the three quoted things; 3 quotes of the product already stand
  (`open` or `waiting`; the same for all three things); a `waiting` quote of the product is younger
  than 24 hours of the device's clock (a clock earlier than the quote's `atMs` counts as elapsed);
  the Moon Pack has not started or holds less than `min`; the Loyalty Card is off or has not
  started, or the current card already has its Moon Card. Otherwise a quote is appended with `what` frozen: a pack's
  Moonstones (`value` at that moment), the Moon Pack's contents shown on the button, the number of
  the card. A store never tells the game that a family purchase was declined, so nothing in the game
  (claiming, "Next card", the Moon Pack's growth, another Buy after a day) ever waits for an answer.
- **Settle** (`settlePaid`, the store's `SettleFn`): `unavailable` and `unsaved` withdraw that quote
  (no sheet was shown, nothing can have been charged); `pending` and `unconfirmed` make it
  `waiting`. `cancelled` and `declined` do NOT delete it: a store can answer an interrupted purchase
  (the sheet ends, the player finishes it in the phone's settings) as cancelled and deliver the paid
  transaction afterwards, and with the quote gone that purchase would be charged and never given.
  The quote becomes `old` with `told: true` at once: it never stands, never shows, and is matched
  like any old quote (inside its group of three).
- **Grant** (`grantPaid(cfg, g, arrival)`, the mode's `grantProduct`): never for an id in the ledger
  or without an id. Which quote a purchase USES UP and what it is GIVEN are two questions (the
  lead's ruling A on the review of round two). The sheet's own result uses up THAT quote, unless
  its `known` holds the id, and is given exactly what that quote froze. A later arrival uses up,
  of the quotes of the product (the list's order) whose `known` lacks the id and whose `askedMs`
  is not more than an hour after the transaction's store date, the NEWEST that waits or waited
  for the store (`waiting`, or old with its `wait` kept), and only with none of those the newest
  whose sheet was left or cancelled; with no such quote at all it is another save's and nothing
  is granted (the same object). (Those that waited first: a late delivery is the answer to a
  purchase that waited far more often than to a sheet that was left, and a cancelled sheet's
  silent quote must not capture a later purchase's delivery, whose own quote would then go on
  saying "Waiting" and end as "has not arrived". The newest of them: a store never tells the game
  that a family request was declined or a deferred payment never made, so such a quote waits for
  good, and a delivery answers the latest request far more often than one that has waited longer.
  Used up oldest first, every purchase after ONE declined request left its own quote behind, a
  delivered purchase that said "Waiting" and then "has not arrived", and a Moon Card bought on
  card 2 went to the request made on card 1.) And a later arrival is GIVEN the largest amount any
  quote kept for its product froze at that moment (a pack's `what.stones`, the Moon Pack's
  `what.shown`; every state, also a quote that could not take this transaction): when that is
  another quote's, the two exchange their `what`: the larger one is given and written into the
  ledger entry, and the used-up quote's own stays on the quote that held the larger. A figure
  that cannot be read counts as 0; among equal amounts the used-up quote's own is given; the
  oldest quote that holds the largest gives it; the Moon Card freezes no amount, so the used-up
  quote's own `what.card` is given. For the Moon Pack no figure is exchanged while what it holds
  at that moment is not less than the largest figure (the purchase is given everything it holds
  whatever was frozen, the same amount either way; the larger figure stays where it is, for the
  purchase whose button showed it). A store does not say which request a delivery answers: so
  the purchases that were charged are given the largest figures in whatever order they arrive,
  the late deliveries of the Moon Pack give in sum never less than their buttons showed, and a
  request that was never answered can add to ONE later purchase at most the difference of the
  two figures (its figure is then the smaller one). A
  transaction that matches a quote is **always** consumed and always gives something: the quote is
  removed, the ledger gains the entry (`quote`: the id of the quote used up; `what`: what was
  given; `seen` true and `late` false for the sheet's own result, `seen` false and `late` true for
  a later arrival), in the same returned state as what it gives:
  - a pack: the Moonstones of the `what` given (never 0), booked in the Moonstone ledger under the
    new source `pack`;
  - the Moon Pack: everything it holds at that moment and never less than the `shown` of the `what`
    given (an earlier arrival may have emptied it: the buyer still receives what a button
    showed), never more than `cap` in one grant, booked under `moonPack`; the Moon Pack starts
    again at 0;
  - the Moon Card belongs to the card it was bought on (`giveMoonCard(cfg, g, quotedCard)`, which
    NEVER returns the game unchanged: the shared store would record "paid but not granted"). Four
    cases, each with its test: (1) the quoted card is the current one (or a number above it, which
    only a repaired save can hold) and the current card has no Moon Card: it gets it (the rewards
    already reached can be claimed at once). (2) The same, and the current card already has its
    Moon Card (a second payment): kept for the next card (`card.banked + 1`). (3) The player has
    moved on (a card can only be left when full) and the paid ledger holds no Moon Card entry for
    that card that was not banked: the whole Moon side of that finished card is paid at once,
    exactly what its button promised. (4) The player has moved on and the ledger already holds one
    for that card (a second payment for a card already left): as (1) or (2) on the current card.
    It is never refused and never lost.
  Two late purchases of one product are both given whatever order they arrive in: when a
  transaction uses up a quote, the quote of that product asked last among the others that could
  have taken it takes over the used-up quote's `askedMs` where that is earlier (without this a
  purchase that waited and a later one whose sheet was left with the app closed, both paid, the
  later one delivered first: it uses up the quote that waited, and the earlier purchase, dated
  before the later quote was asked, finds none). `paid.test.ts` holds it over every order of
  arrival, with the Moon Pack's sum and its cap.
- **After a listing** (`afterListingPaid`, the mode's `afterListing`): only on a fresh listing with
  the store's own request time, quotes whose `askedMs` is 72 hours or more before it become `old`
  (amendment 1): one that was `waiting` with `told: false` (its line shows once), one that was
  still `open` (a sheet that was left) with `told: true` (silent). No device clock decides a grant
  or this. The fresh listings are the start's two, the one read at a Buy that reaches the store (a
  Buy the rules refuse reads none) and the one the shared store reads when a return to the
  foreground starts a new session (1.2): so three purchases that wait do not keep a product
  refused past the 72 hours in a game that is never closed.
- **At a load no sheet can be up**, so a quote saved as `open` is a sheet that was left (the app was
  closed or died at the store's sheet): the reader loads it as `old` with `told: true`. It stays
  matchable, so a purchase paid at that sheet is still given at the start's listing; and it no
  longer stands, so no screen says "an earlier purchase has no answer yet" or "a Moon Card is on
  its way" for a sheet at which nothing may have been paid.
- **The two hooks return the very state object they were given whenever nothing changes** (the
  shared store tells "granted" from "not granted" by identity), and the same state for a config that
  is not merge or a state without `merge` (they do not go through the mode's `run`, which builds
  fresh merge fields). `paid.ts` keeps its own copy of the store's `QuoteOutcome` (a rules file may
  not import the store), held equal to the store's by a compile-time test in `mergeMode.test.ts`.
- **What the screens ask.** `paidRefusal(cfg, g, productId, now)`: why a Buy would open no sheet,
  `'notOnSale' | 'threeStand' | 'waiting' | 'moonPackBelowMin' | 'cardOff' | 'cardHasMoon' | null`,
  in the order of the quote's tests (`cardOff`: the card is off or has not started); the quote
  refuses exactly when it is not null. `paidView(cfg, g, productId, now)`: `{ standing, waiting,
  lapsed, refusal }` for one product (`waiting`: a waiting quote younger than 24 hours, what a
  card's "Waiting" means; `lapsed`: an old quote whose line the player has not closed).
  `standing` is a count of the product's standing quotes; a card's "Waiting" reads `waiting`.
  `paidUnseen(cfg, g)`: the unseen ledger entries, oldest first, as `{ txId, product, kind, stones,
  sparks, card, banked, readyStones, readySparks }` (kept per `merge.paid` object, so a selector
  that runs ten times a second does not walk the ledger). `paidList(cfg, g)`: everything for
  "Purchases on this phone" (5.6): `{ waiting: { product, title, state: 'waiting' | 'lapsed',
  askedMs }[], done: { txId, product, title, purchasedMs | null, kind, stones, sparks, card, banked,
  readyStones, readySparks }[] }`, the newest first, at most the newest 100 of `done`; `title` is
  the product's title from the game's list, or its id when it is no longer listed.
- **Receipts.** A grant emits no event through the shared store, and a late one arrives while the
  player does something else. Each ledger entry says what was given for it, what it gave, whether
  the player has been told and who logs it: `seen` is true for the sheet's own result (the Buy
  shows it itself) and false for every later arrival; `late` is false for the sheet's own result
  (its Buy logs it) and true for every later arrival (its receipt logs it when it is closed). The
  screens show an unseen entry (section 5.6) and mark it with `markPaidSeen`. A purchase is told
  once and logged once. A Buy that could not tell or could not record its own purchase hands it to
  its receipt with `markPaidUntold(cfg, g, txId, late)`: the entry becomes `seen: false`, and
  `late: true` when `late` is true (never back to false); the same object for an id the ledger has
  not and when nothing would change. Two cases (1.5): the screen that pressed Buy had gone when
  the store answered (`late` false: the Buy has logged the purchase, the receipt only tells it),
  and the save after the grant did not reach the disk (`late` true: nothing was logged, and the
  receipt logs it). A purchase kept for good that is approved later simply shows as "Yours" in the
  Shop.
- **A quote that turned old** says so once on its product's card (section 5.6) until the player
  closes the line (`markLapsedTold(product)` sets `told` on the product's old quotes). It stays
  matchable all the same.
- **Load invariants** (`fixtureProblems`, so they hold for every repaired save too): the ledger's
  `txId`s are non-empty strings, each once; every quote's `known` holds the ledger's ids of its
  product; `n` is at least the highest quote number; the card and the Moon Pack are inside their
  ranges.
- **Step invariants** (the long random player only): at most 3 standing and 3 old quotes of a
  product; the ledger is never shorter after a step; the change of `gems` equals the change of the
  Moonstone ledger (now with the packs inside it, apart from the starter pack's 250, which the
  shared store gives); the Moonstones the paid entries gave equal the ledger sources `pack` and
  `moonPack`. None of these is a check on a loaded save: a fallback keeps `gems` and starts the
  Moonstone ledger again.
- **Repair.** `merge.paid`, `merge.card` and `merge.moonPack` are each read by a reader of their
  own, outside the board's repair and each in its own guard: a save whose board cannot be used keeps
  all three, and a fault in one of them never resets the board or the others. The card's and the
  Moon Pack's readers are handed the saved `merge.paid` as well: what their own block cannot say,
  the purchases do (the card's number and its Moon Card, 3.3; how many Moon Packs were bought,
  4.2), also when the block is not an object and when the reader's guard answers. No cap by count on
  the quotes that wait; the old quotes a load holds or makes obey the rules' own bound (three a
  group). A quote is dropped only when its product or its `known` cannot be
  read (a product is readable when it is a non-empty string, listed today or not); of a kept quote
  an unreadable `state` is `old`, `wait` null, `told` true, `askedMs` and `atMs` 0 (the date rule
  then excludes no transaction), `id` a new `q<n>`; a pack quote whose Moonstones are not a whole
  number above 0 takes the product's listed `value`; a Moon Pack quote's unreadable `shown` is
  `shop.moonPack.min` (a matched purchase always gives something); a card quote's `card` is a whole
  number from 1 to the repaired card's `n` (unreadable or above it: `n`). Ids are never cut or
  shortened, in `known` or in the ledger; a ledger entry is kept whenever its `txId` is a non-empty
  string, whatever else in it is unreadable (of two entries with one id the first is kept; of a
  kept entry `seen` is false only when it is exactly false, `late` is what it says when it is a
  boolean and `!seen` when it is missing or unreadable (in a save from before the field an unseen
  entry is a later arrival whose receipt has not logged it yet), an unreadable `gave` is all zeros
  with `card` null, `purchasedMs` null, `product` an empty string). The repair's last step is amendment
  3 again: every quote's `known` gets the ledger's ids of its product. The engine mode's own
  last-resort catch (`mergeMode.ts`) uses the same three readers on its fresh state, and gives no
  start Moonstones again.
- The fixtures `minute3`, `minute10` and `festivalNear` each carry one waiting quote, one old quote
  and two ledger entries, so the corrupted-save test reaches these paths, and `fixtures/merge.ts`
  gains a config that sells the eight quoted products.

### 1.5 The store actions (`src/modes/merge/actions.ts`)

`buyPack(productId)`, `buyMoonPack()`, `buyMoonCard()`: each calls the shared
`buyQuoted(product, quote, settle)` with the rules' closures and resolves to
`{ outcome: QuotedOutcome, gave: PaidEntry['gave'] | null, refusal: PaidRefusal | null,
txId: string | null }`
(`refusal` from the rules' `paidRefusal(cfg, g, productId, now)` when no sheet opened, so the screen
can say why; `txId` the transaction id of the ledger entry this Buy was granted, null for every
other outcome and whenever `gave` is null). The bound quote closure keeps the id of the quote it appended; after `granted` the
action reads `gave` from the ledger entry whose `quote` is that id, never from the ledger's end
(the shared store replays held arrivals of the same product before the action resumes, so the last
entry can be another purchase's); with no such entry `gave` is null and the screen says only that
the purchase arrived. A grant has no events: after `granted` the screen animates from the action's
`gave`, and a late arrival animates nothing and is told by its receipt (5.6). One Buy of a quoted
thing runs at a time (a second one started under an open sheet would come back as an error that is
no proof of no charge, and block that product for a day): the second is refused with no reason and
no words. The Moon Card is not sold when the player started the next card while the store's list
was being read (the sentence beside the button described the card that was left): refused, no
sheet, no words. After `granted` the
action saves, waits for that save (the shared store's `save()` answers whether it is on disk) and
logs (`stones_earn { from: pack | moonPack, stones }`, `moon_card { card,
at_once, banked, stones, sparks }`, the last two what entered the purse at once); `stones_earn` is logged only for `pack` and `moonPack` (the card's Moonstones
are read from `card_claim` and `moon_card`). A purchase is logged ONCE. When that save is not on
disk (a full disk) the Buy logs nothing: it makes its entry untold and late (`markPaidUntold(...,
true)`), starts one more save without waiting for it, and still answers `granted` with what it gave
(the purse holds it); the receipt then tells the purchase again and logs it once when it is closed,
and if the app is closed before any save lands, the next start grants the transaction again as a
later arrival, which its receipt logs once all the same. A Buy the rules refuse reads no listing and opens no
sheet: the action checks `paidRefusal` first, answers at once and logs `paid_refused { product,
reason }`. `markPaidSeen(txId)` for the receipt; it logs the purchase's event with `late: true`,
and only for an entry whose `late` is true (the receipt of a purchase its own Buy logged logs
nothing more). `tellPaidLater(txId)`: for a screen that had gone when its Buy was granted (5.6):
it shows nothing itself and hands the purchase to its receipt (`markPaidUntold(..., false)` and a
save at once; no sound); true when the receipt will tell it; false for an id the ledger has not
(null included) and for a purchase whose receipt was already closed and has logged it.
`markLapsedTold(productId)`. `claimCard()`, `nextCard()`, `markPaidSeen` and `markLapsedTold` return
a boolean and save at once; `claimCard` sounds `stones`, the others nothing beyond the press, a
refusal `ui_denied`. Logged: `card_claim { card, free, moon, stones, sparks }` (as the event) and
`card_next { card: the card left, moon: it had its Moon Card }`.

The plain `purchase()` stays for the six non-consumables. On this route its boolean can be true for
another product's late arrival, so the Shop decides "bought" by whether `entitlements.products`
holds THIS product's id after and not before (never by the rules' `owns`, which counts the bundle
as its parts).

---

## 2. The Wagonload (Decision M60)

`night_stones_6500`: 6,500 Moonstones, $49.99, 130.0 a dollar (the Cartful is 115.1; the lint "a
larger pack is never fewer Moonstones a dollar" now reads the six ids of `merge.products.packs`).
Its card says "+60 %", computed and rounded down like the others. From this round on a percentage
on a card ("+N %" of a pack, "Save N %" of the bundle) is computed from **the store's own prices**
once the store has given a price for every product in the comparison (`iap.priceNumber`); in the
preview and the simulated store, from the listed prices; on a live store that has not given them
all, the card shows no percentage. A typed US price is never a claim to a player billed in another
currency. The percentages stay where they are computed today, in the pure and tested
`src/ui/merge/shop/views.ts`: `stonePacks(cfg, priceOf)` and `bundleSaving(cfg, g, priceOf)` take a
function from a product id to its price or null and give no percentage when a price of the
comparison is null; the Shop passes `iap.priceNumber`, the tests the listed prices. What the
percentage is measured against is said once, under the packs, with the smallest pack's name from
game.json: "+ %: more Moonstones for the money than the Handful of Moonstones."
Description: "A wagonload: 6,500 Moonstones."

The Wagonload is the last card of the Stones tab and nothing else: its ribbon is the quiet night
tone like the other packs' (section 5.0: the kit's red is for warnings and its jade for free
things), its card and button never shine or pulse, and it is never in Offers, in a notice, or first
in the tab.

6,500 Moonstones are 20 large pouches or 540 Lucky Sparks; spent as fast as the goal line names
purchases they last under an hour of play and bring a season's Festival about an hour forward.
Nothing larger than today's pouches and Spark packs is added on purpose.

**The ladder after this round** (Moonstones a dollar at the listed prices):

| Sold | Moonstones | Price | A dollar |
|---|---|---|---|
| Handful | 80 | $0.99 | 80.8 |
| Bowl | 260 | $2.99 | 87.0 |
| Jar | 480 | $4.99 | 96.2 |
| Moon Pack at 300 | 300 | $2.99 | 100.3 |
| Lantern | 1,050 | $9.99 | 105.1 |
| Cartful | 2,300 | $19.99 | 115.1 |
| Opening Night Pack (once) | 250 and 5 Sparks | $1.99 | 125.6 |
| Wagonload | 6,500 | $49.99 | 130.0 |
| Moon Pack full | 600 | $2.99 | 200.7 |
| Moon Card (a whole card) | 1,200 and 15 Sparks | $4.99 | 240.5 |

The decision: the two products that play fills are meant to be the best rates; the six packs are for
Moonstones now. Per card of play (1,650 paid tickets) the Moon Pack and the Moon Card together can
sell at most 2,850 Moonstones for $13.21; a player who wants more than play has filled buys packs.
`lintMergeProducts` holds the order that is meant, so a later number cannot turn it round silently:
the largest pack's Moonstones a dollar < `moonPack.cap` / the Moon Pack's listed price < the Moon
side's Moonstones / the Moon Card's listed price (130.0 < 200.7 < 240.5).

The Stones tab: the Moon Pack's card first (section 4), three small packs, two wide ones, then the
Wagonload as one full-width card with its own picture (`art:stones-6`, a wagon).

---

## 3. The Loyalty Card and the Moon Card (Decision M61)

### 3.1 The rule of play (free, for everyone)

Every paid ticket marks the card: 1 mark, 3 for the Parade's gold ticket. No purchase marks it. The
first 30 paid tickets of a game mark nothing (`shop.startAfterTickets`: the opening, the starter
offer at ticket 12, the second lantern and the first gift box at ticket 25 come first; until then
there is no card on any screen). The card **has started** (`cardStarted`: it shows, and tickets mark
it) once the game's paid tickets (`feats.tickets`, a lifetime count) have reached 30; the 30th
ticket brings the empty card to the screens and the 31st is the first to mark it. Once started it
never stops: a card that already holds anything (marks, a number above 1, its Moon Card, a banked
one, a claim) has started whatever the ticket count says (a save repaired to a fresh board keeps its
card and its count may have begun again). A card has 30 rewards at fixed counts of marks; the first
come quickly, the rest every 60 marks:

| Reward | 1 | 2 | 3 | 4 | 5 | 6 to 30 |
|---|---|---|---|---|---|---|
| Marks on the card | 10 | 30 | 60 | 100 | 150 | 210, 270, ... 1,650 (every 60) |

Measured on the shipped game with the balance bot, 20 seeds (`docs/design/market-monetization.md`
gets the tables): paid tickets follow the hand, not progress. At 2.0 s an action the active bot pays
about 185 tickets an hour (150 to 220) in any hour of 24, and a player of five eight-minute sessions
a day about 120 a day (100 to 145); 2.7 % of tickets are the Parade's. A card of 1,650 marks is
8.1 hours of steady play (7.3 to 8.9), or day 14 (13 to 14) at 40 minutes a day. Everything scales
with the seconds a real player takes for an action (at 1.0 s the same card is 4.5 hours), which only
a phone test can calibrate.

Each reward has two sides. The same table on every card:

| Reward | Free side | Moon side |
|---|---|---|
| 1, 2 | 2 Moonstones | 35 Moonstones |
| 3, 4 | 3 Moonstones | 35 Moonstones |
| 5, 10, 15, 20, 25 | 1 Lucky Spark | 45 Moonstones and 2 Lucky Sparks |
| every other of 6 to 29 | 4 Moonstones | 35 Moonstones |
| 30 | 10 Moonstones and 1 Lucky Spark | 135 Moonstones and 5 Lucky Sparks |
| **A whole card** | **100 Moonstones, 6 Lucky Sparks** | **1,200 Moonstones, 15 Lucky Sparks** |

(Free: 2 + 2 + 3 + 3 + 20 × 4 + 10 = 100; Sparks 5 + 1. Moon: 24 × 35 + 5 × 45 + 135 = 1,200;
Sparks 5 × 2 + 5.) Rewards are Moonstones and Lucky Sparks only: nothing random, no coins (so no new
coin source and nothing for the pacing guards to learn), no look.

Two habits pay more tickets without moving the game on, and so more marks (and more Moonstones in
the Moon Pack): sending customers away whenever "Not tonight" is ready (for fewer coins and fewer
seasons) and never closing a season. Measured at hour 12 against the plain active bot on the
build's five seeds: the median is 1.11 times the tickets for the first habit and 1.14 for the
second, and single games reach 1.06 to 1.25 and 1.11 to 1.64. Both are accepted as measured (the
lead's ruling of 9 December 2026; section 8 says it to the owner); `--tickets` prints the ratio
and `build-night.py` reports it as an aim on the median (at most 1.20).

- **Claim** (`claimCard`): one action gives every reward reached and not yet claimed: the free side
  always, the Moon side when this card has its Moon Card. Two counters (`claimedFree`,
  `claimedMoon`) that only move forward make a reward given once. The same object when there is
  nothing to claim.
- **A full card waits.** Marks keep counting beyond it; nothing is lost. **Next card** (`nextCard`)
  first claims what is left to claim, then starts card n + 1 with the marks beyond 1,650, both
  counters at 0, and a Moon Card only if one was banked. It is refused only while the card is not
  full; it never waits for the store. A Moon Card whose purchase is still on its way when the player
  moves on is not lost: when it arrives, the whole Moon side of the card it was bought for is paid
  at once (section 1.4), and the button says so before the second press. A card started with 1,650
  or more carried marks is full at once: Claim gives all of it and Next may be pressed again.
- Without the Moon Card, "Next card" closes this card's Moon side. Whenever the card is full a line
  of plain text above the button says so, before any press ("Next card closes this card's Moon
  side. Card 4 has its own."), with no buy button inside that confirmation, and the button takes two
  presses (section 5.3). There is no clock: the full card can wait as long as the player likes. No
  word of the card says that rewards were "earned", are "missing" or will be "lost": the Moon Card
  is described by what it adds.

### 3.2 The Moon Card (the purchase)

`night_moon_card`, $4.99, consumable, sold by quote (section 1). It belongs to the card it was
bought on. Bought at any moment of that card it gives the Moon side of every reward of that card:
those already reached can be claimed at once, the rest as they are reached. If its transaction
arrives after the player has left that card (which was then full), that card's whole Moon side is
paid at once. Paid twice for one card, the second is kept for the next card (or goes to the current
card when it has none: the four cases of section 1.4).

What it gives is said beside its button before the sheet, leading with what the purchase gives now
and naming the play that is left: "The Moon Card adds a second reward beside each reward of this
card. 405 Moonstones and 4 Lucky Sparks now; 795 and 11 more as you fill this card (1,140 marks to
go). For this card only: a new card needs a new Moon Card. No clock." (every figure from the rules:
`cardView`; on a full card it reads "1,200 Moonstones and 15 Lucky Sparks now."; where what comes
now is Moonstones alone, what follows names its own currencies: "70 Moonstones now; 1,130
Moonstones and 15 Lucky Sparks more as you fill this card (1,616 marks to go)."). Bought before
reward 14 it gives less at once than the Jar at the same price; the sentence says so by its figures.
The sentence and the price button look the same at every moment of a card: never larger, never
pulsing, never shining (section 5.3 says how the foot of a full card is laid out). At the listed
prices a whole card's Moon side is 2.5 times the Moonstones the same $4.99 buys as a pack, earned by
play.

A game that does not sell the Moon Card still has the free Loyalty Card. `shop.card.tiers` empty turns
the whole card off.

### 3.3 State and rules (`src/engine/merge/card.ts`)

```
merge.card = { n: number,            // the card's number, from 1
               marks: number,        // on this card; may go beyond the last reward's count
               moon: boolean,        // this card has its Moon Card
               banked: number,       // Moon Cards paid for and waiting for a next card (0 to 99)
               claimedFree: number, claimedMoon: number }   // 0 to 30
```

`cardStarted(cfg, g)`, `cardMarksFor(cfg, ticket)`, `cardTicket(cfg, g, ticket, events)` (called in
`payTicket` right after `onTicketPaid`, with the Moon Pack's line), `claimCard`, `nextCard`,
`giveMoonCard(cfg, g, quotedCard)` (what a granted transaction does: section 1.4; a grant has no
events, so it takes no events list and returns what it gave), and the two views. `cardTicket` runs
after `onTicketPaid`, so `feats.tickets` already counts the ticket being paid: it marks when that
count is ABOVE `startAfterTickets` or the card had started for another reason, while `cardStarted`
is true from `feats.tickets >= startAfterTickets` (a test pays tickets 30 and 31).

`cardView(cfg, g)` is a flat object of primitives, everything the chip, the Shop's line and the
card's screen show, so no screen subtracts or sums:
`{ on, started, n, marks, full, reached (rewards reached), size (30), stepDone, stepSize (the marks
since the last reward and the marks from it to the next: the chip's "34/60"), toNext, toLast (marks
missing to the next and to the last reward), waiting (steps a Claim would pay on a side the player
holds), claimFree, claimMoon (steps a Claim takes on each side), claimStones, claimSparks (what it
gives now), moon, banked, moonSold, moonAllStones, moonAllSparks (the whole Moon side),
moonNowStones, moonNowSparks (what the Moon Card would make ready at once), moonLaterStones,
moonLaterSparks (the rest), standing (how many purchases of the Moon Card bought for THIS card
stand: the standing quotes whose `what.card` is this card's number; a number above it, which only a
repaired save holds, counts as this card's, as `giveMoonCard` reads it), standingEarlier (how many
purchases of the Moon Card bought for an EARLIER card stand: each pays that card's whole Moon side
when it arrives and puts nothing on this card), nextLeavesMoon
(Next card would close a Moon side), first (card 1 has a reward to claim and none was ever claimed:
what the firefly reads, 5.2) }`. A Moon Card is "on its way" to a card only while `standing` is
above 0: after "Next card" a purchase that still stands is the earlier card's (`standingEarlier`),
and the new card, once full, is told that "Next card" closes its Moon side. The refusal of a Buy
while a purchase of the product waits stays per product (`paidRefusal`, `paidView`, 1.5), whichever
card the purchase was made on. `cardRows(cfg, g)` gives the thirty rows, `{ i, at, freeStones,
freeSparks, moonStones, moonSparks, reached, freeTaken, moonTaken }`; a screen rebuilds them only
when the card's number, the rewards reached, a counter or `moon` changes.

Moonstones through `giveStones` under the sources `card` (free side) and `moon` (Moon side); Lucky
Sparks as the daily gift gives them. Events: `cardMark { marks, total, reward }` (`marks`: what this
ticket added; `total`: the card's marks after it; `reward`: the highest reward these marks reached,
or 0), `cardClaimed { free, moon, stones, sparks }` (`free`, `moon`: the rewards taken on each side;
`stones`, `sparks`: both sides together), `cardNext { n }` (the new card's number), `cardBegan {}`
(pushed once, by the ticket that makes the card start: the screens' one line of introduction, 5.2;
a card that started for another reason pushes none). In `payTicket`
the card's line comes first, then the Moon Pack's, so a paid ticket's events end `..., cardMark,
moonPackAdd`.

Repair (`readCard`, its own reader: section 1.4). No `merge.card` (a save from before this build):
`{ n: 1, marks: 0, moon: false, banked: 0, claimedFree: 0, claimedMoon: 0 }`. A block that is not
an object in a save that has `merge.paid` (and the value of the reader's guard) is that new card
with what the purchases say of it, as for a block of unreadable fields: `n` the highest card they
name, `moon` true when the ledger holds a Moon Card that went onto that card. `n`: whole, from 1;
unreadable, the highest card number a quote or a paid entry names, else 1. `marks`: whole, from 0;
unreadable, the `at` of the last reward either saved counter says was claimed (0 with none).
`moon`: exactly true; unreadable, true when the saved `claimedMoon` is above 0 or the paid ledger
holds a Moon Card entry for card `n` that was neither banked nor paid at once. `claimedFree`,
`claimedMoon`: whole, from 0 to the rewards reached at the repaired marks; unreadable, the rewards
reached (never 0: a reward is not paid twice); `claimedMoon` is 0 without `moon`. Where a save
holds the Moon counter ahead of the free one (one Claim moves both, so one of them is damaged), the
free counter is raised to it, never above the rewards reached; the Moon counter is never lowered so
that a Claim pays its side again. `banked`: whole,
0 to 99; unreadable, 0. Load invariants (`fixtureProblems`): `n >= 1`; `0 <= claimedMoon <=
claimedFree <= rewards reached <= tiers.length`; `claimedMoon > 0` only with `moon`; `banked >= 0`;
no quote names a card above `n`; `0 <= moonPack.stones <= cap`; `moonPack.bought >= 0`; all whole.

Numbers: `shop.startAfterTickets: 30` (the card and the Moon Pack both start after it) and
`shop.card = { marks: { ticket: 1, gold: 3 }, tiers: [{ at, free: { stones, sparks }, moon: { stones,
sparks } }] }`. Lint:
- `startAfterTickets > shop.welcomeAfterTickets`; `1 <= marks.ticket <= marks.gold`; `at` strictly rising;
  at most 60 tiers; a side is a fixed whole number of Moonstones and of Lucky Sparks and nothing
  else (no clock, no stock, nothing random: the rating answers rest on it);
- when the Moon Card is sold: `tiers` is not empty, every tier's Moon side gives something, and the
  Moon side's Moonstones in all are at least the Moon Card's listed price times the best Moonstones
  a dollar of any pack that costs no more;
- the free side gives something on at least one tier;
- Moonstones cannot buy Moonstones. Let V = the Moonstones of all tiers (the free side, and the Moon
  side when the Moon Card is sold) / the last tier's `at`: what a mark is worth over a whole card.
  (1) `marks.gold` × V + `moonPack.gold` (when the Moon Pack is sold) < `shop.adStones.callDragon`:
  a called dragon is one more ticket (today 3 × 0.788 + 3 = 5.36 < 10). (2) `marks.ticket` × V +
  `moonPack.ticket` < `shop.adStones.fillLine`: a bought line finishes at most one more ticket
  (today 1.79 < 4). "Gear rush" has no formula; measured, it gains nothing (the hand limits tickets,
  not goods).

Promises once shipped: no reward is removed, no side lowered and no reward's `at` raised; the card
is never turned off and the Moon Card never unlisted while a save may hold `moon` or `banked`; a
later build may raise a side. `wiring.test.ts` pins the shipped thirty tiers and `shop.moonPack`
exactly, so a change of a promise is a change of a test.

---

## 4. The Moon Pack (Decision M62)

### 4.1 What it is, and what it must never be called

The Moon Pack is **a pack of Moonstones that grows as you play**. Every paid ticket adds 1 Moonstone
to it, the Parade's gold ticket 3; the first 30 paid tickets of a game none
(`shop.startAfterTickets`, as the card: `moonPackStarted` is true from the 30th paid ticket, and for
a Moon Pack that was ever bought, holds more than `start` or has a quote; the 31st ticket is the
first to add). The first Moon Pack of a game starts with 200 in it (so does the first of a save from
before this build); every later one starts empty. It holds at most 600. From 300 it is for sale:
`night_moon_pack`, $2.99, consumable, sold by quote (section 1). The buyer receives everything in
it, and the next one starts at 0.

At 300 that is more than the Bowl at the same price (260); full, it is 200 Moonstones a dollar, the
best rate of anything sold but the Moon Card. Measured, from empty: 300 after 1.5 hours of steady
play or on day 3 at 40 minutes a day; 600 after 2.9 hours or on day 5. The first one, which starts
at 200, is for sale about half an hour after it appears: from a new game about 125 paid tickets (30
that add nothing, then 100 Moonstones at 1.054 a ticket), some 40 minutes (34 to 50).

It is an offer, and the words and the pictures say so. The Moonstones in it are **not the
player's**: they are not in the purse of Moonstones, not in its ledger, never added to any figure of
what the player has, and no screen or text calls them "yours" (but the one "not yours" below),
"earned", "saved", "won", "tips", a thing to "claim", "collect" or "open", or "free" (consumer law
in the UK and the EU lists "you have won it, now pay to get it" among the practices that are always
unfair, and Apple's guidelines use "tip" for a payment to the developer). For the same reason no
Moonstone ever flies to it and it makes no sound: a flying Moonstone means "you just received
Moonstones" everywhere else in this game (section 5.1).

The words on its card, in this order (the figures from the rules):
1. "A pack of Moonstones the Shop sells. What is in it is not yours unless you buy it."
2. "Each ticket you fill adds 1 Moonstone to the pack, the dragon's gold ticket 3. It holds up to 600."
3. "From 300 it is for sale: everything in it for the price shown. The price is the same whatever it holds."
4. "After a purchase the next one starts empty." And, only while none was bought and it began with
   something: "This first one came with 200 in it."

It never empties by itself and never expires; a season close keeps it. Full, it says "Full. It holds
600 and no more." and stops growing; nothing says that anything is being lost or that buying starts
it again. Below 300 it has no button: its row says "For sale from 300" beside the count (section 5.4). A game that does
not sell the product has no Moon Pack: nothing accrues and no screen shows one.

### 4.2 State and rules (`src/engine/merge/moonPack.ts`)

`merge.moonPack = { stones: number, bought: number }`. `moonPackStarted(cfg, g)`,
`moonPackAddFor(cfg, ticket)`, `moonPackTicket(cfg, g, ticket, events)` (in `payTicket`, right
after `onTicketPaid`: like the card's, it adds when `feats.tickets` is above `startAfterTickets`
or the Moon Pack had started for another reason), `giveMoonPack(cfg, g, atLeast)` (what a granted
transaction does: gives `max(stones, atLeast)` Moonstones under the ledger source `moonPack`, its
contents to 0, `bought + 1`; no events list, it returns what it gave), and the view.

`moonPackView(cfg, g)` is a flat object of primitives: `{ on (the product is sold), started, stones,
min, cap, full, forSale, toMin (how many more until it is for sale), step (which of its four
pictures: 0 under half of `min`, 1 under `min`, 2 for sale, 3 full; no screen derives it), ticket,
gold (what a ticket and a gold ticket add), bought, first (it began with something: `start` above 0
and none bought), standing (a purchase of it stands) }`.

The one event: `moonPackAdd { stones, held, full, step, forSale }` (`step`: its picture's number
when this ticket changed it, else -1; `forSale`: true on the ticket that first reaches `min`).

Repair: no `merge.moonPack` at all in a save from before this build (it has no `merge.paid`
either) gives `{ stones: start, bought: 0 }`; an unreadable `bought` is the number of Moon Packs
the saved ledger of `merge.paid` holds (its entries with an id, each id once, that are the Moon
Pack's), and 0 when that ledger cannot be read; a block that is not an object, while the ledger
holds a Moon Pack, is `{ stones: 0, bought: that number }`, so a first Moon Pack's start contents
are not handed out a second time (with no Moon Pack in the ledger, or no readable ledger, it is the
first one, as before); an unreadable `stones` is `start` when `bought` is 0,
else 0 (never a refill of one that was bought); always a whole number from 0 to `cap`.

At the cap `moonPackTicket` returns the same object and pushes no event.

Numbers: `shop.moonPack = { ticket: 1, gold: 3, start: 200, min: 300, cap: 600 }`. Lint:
`1 <= ticket <= gold`, `0 <= start < min <= cap` (a Moon Pack is never for sale before it has
started), and when the product is sold `min` is more than
its listed price times the best Moonstones a dollar of any pack that costs no more (260 at $2.99).
Promises once shipped, like the Seal's 1.5: the cap is never lowered, `min` never raised, `ticket`
and `gold` never lowered, and the product is not taken off sale while saves may hold a Moon Pack
(the repair clamps to the cap).

---

## 5. Screens

Everything here is built from the mode's kit (`src/ui/merge/pop`, Decision M56); every word is in
`src/ui/merge/strings.ts`; every figure comes from a rules view (`cardView`, `cardRows`,
`moonPackView`, `paidView`) or is the store's own price string; no screen computes a count, a reward
or a price. A selector returns primitives or a flat object (the store's game changes ten times a
second). Three rules for every screen of this round:
- No sentence goes on a button's second line unless it fits two lines of 130 pt at font scale 1.3:
  a sentence a player must read stands as plain text beside the button, before any press.
- No state is told by a tone alone: the chip wears a badge, a row its word, the Moon side its lock.
- The Shop's toast is one short line for 1.75 s: it is for amounts ("+405 Moonstones"). A sentence
  (a refusal's reason, "Could not save. Nothing was charged.") is said in a notice plate, which
  wraps and stays longer for longer text.

The kit gains what these screens need, in the screens' own files: a flight's pulse as one key or a
map from landing place to key (today one key serves the whole list); the pulse key `loyalty`; a
button that arms and takes a second press without printing a Moonstone price (`ArmButton`); a mark
on the meter (for the 300 of 600), and the meter's smallest fill is its own height in points, not a
share of the track (3 of 600 must not look like 36); a notice the mode itself can queue (a plate
like the shared store's, for the sentences above).

### 5.0 For a general audience (the three things that cost money: a pack, the Moon Pack, the Moon Card)

- No customer, minder or other character presents, holds, points at or speaks for one of them; the
  firefly never points at one.
- A purchase button's label is the store's price and nothing else (never "Buy now", "Get it",
  "Don't miss").
- Nothing draws the eye or the ear to one of them: no sound, no haptic, no pulse, no bump and no
  shine on their cards, buttons or pictures (a press still gives the kit's ordinary press).
- None of them is shown by itself, in a notice, or from a ticket, a level-up or a full board: a
  player reaches them by pressing a control. (The one notice about a purchase is the receipt of one
  already paid: 5.6.)
- On a control's face gold is the main thing to do, a price in coins or a price in money; jade is
  free, collect, confirm. In the top bar no control's face is gold except the Moonstones' square
  while a Moon Pack is for sale; the card's chip with rewards waiting is jade. The packs' ribbons
  ("+N %", "Most stones") are the quiet night tone: they are information, not gifts.

### 5.1 The top bar (`hud/barMetrics.ts` rules its room, pure and tested)

- **The Moonstones' plus stays**: it is the pill's sign for "more Moonstones", and the purse keeps
  its own. The Moon Pack has no picture in the bar while it is not for sale. **While it is for
  sale**, the same square shows the Moon Pack's picture (`art:moonpack-2`, full `art:moonpack-3`:
  the lacquer case with its paper price tag, section 5.4) on a gold face instead of the plus on
  plum; it does not bump and makes no sound, and the plus is back when it is bought. A tap is the
  pill's own: it opens the Shop's Stones tab, where the Moon Pack's card is first and the packs
  follow. The square is 18 pt on the small bar and 22 pt on the tall one, so only these two
  pictures need a bar form; the picture is drawn at 13 pt in the 18 pt square and at 17 pt in the
  22 pt one, centred on the square's face, so that the gold shows on all four sides (at the
  square's own size the picture would hide it). It costs no room. The Moonstones' figure beside it never moves for the
  Moon Pack (they are not the player's). While it is for sale the pill's accessibility label gains:
  "Moon Pack, a pack for sale in the Shop: <held> of <cap>."
- **The Loyalty Card is a chip** left of the gift bag and the menu. It has two fixed widths, set
  from the font scale and never from the count: full = the card's picture, 2 pt, the width of
  "00/00" at the chip's font, 10 pt (74 pt at font scale 1); short = 32 pt. It is full when the room
  (`barMetrics`' `room`) holds the full width, else short when it holds 32 pt, else absent. To keep
  the short chip beside the gift bag the two figures of the pills may give up to 1.5 pt (16 to
  14.5), as they already do for the pills themselves. Each state has a shape in both forms, never a
  tone alone: marking (night face; the count "34/60" in the full form); rewards waiting (jade face
  and the kit's badge with 1, as the gift bag wears its count; the full form says how many
  rewards); full and claimed (jade face and a badge with an arrow; the word "Next" only in the full
  form). Its hit area is 44 by 44 pt by hit slop in both forms. Not shown until the card has
  started or when the card is off. A tap opens the card's screen. Flight key `loyalty`.
- Room is given in this order (M35's rule, extended): the purse and the Moonstones never give way;
  then the menu; then the gift bag while boxes wait; then the card's chip; the season chip takes
  what is left. Once the card has started the season chip shows only where both chips fit, without
  the gift bag. Measured with the game's own font, with the shortest purse and Moonstones, at font
  scale 1 (`barMetrics.test.ts` pins these widths): on the roomy bar (46 pt: every tall phone) from
  417 pt (414 to 418 by the figures of the Festival's count), so a tall 412 pt phone never shows
  it once the card has started; on the compact bar (40 pt: a short, wide phone such as 412 x 732)
  from 395 pt (392 to 396). At font scale 1.15 the roomy bar needs 438 pt and at 1.3 459 pt;
  a five-character purse with three-digit Moonstones needs 432 pt; beside the gift bag, 461 pt.
  Under those widths the Festival's count is on the banner in the street and the Season tile opens
  the scroll. Also measured: with a seven-character purse or four-digit Moonstones the
  chip is short at 360 to 390 pt and, beside the bag, short or absent; at font scale 1.3 the full
  form never fits. That is why two things always say "rewards wait" whatever the chip does: the
  Shop tile's badge (5.6) and the card's own line in the Shop's Offers.
- **The goal line under the bar is read whole** (`hud/GoalLine.tsx`, laid out by `goalMetrics` of
  `hud/barMetrics.ts`; it restates `market-design.md` 4.1's "truncated by a computed width": still
  one row, never wrapped). Its picture, words, price and estimate ("about 3 min") are one row of
  one size, fitted before anything is drawn, in this order: everything at the size the font scale
  asks for (12 pt at font scale 1; at 1.3, 12.8 pt on the compact bar and 15.6 pt on the roomy
  one); else everything at the largest smaller size, down to 80 % of the size asked for; else
  without the estimate, at the largest size that holds the words and the price, never under 9 pt;
  and only where the words are too long even there do they end after a whole word, with an
  ellipsis (never inside a word, never on a colon). The picture is 1.35 of the size drawn. At
  360 pt and wider every goal the content can produce is whole, on both bars and at every font
  scale: the longest, "The board is full: sell a Thousand-Thread Board in the Basket" (61 letters;
  on a board that is stuck the rules name a tier 8 first), stands at 9 pt at 360 pt, 9.5 at 375
  and 10 at 390; "Noodles gear level 16", 1.49M and "about 4 min", which stood as "Noodles gear
  le…" at 390 x 844 and font scale 1.3, stand whole at 13 pt. `barMetrics.test.ts` makes all 153
  goals from the game's own names and limits and pins this. The widths are the bars' estimate with
  a margin for each weight (3 % for the words, 12 % for the price, 6 % for the estimate), measured
  against the web preview's face. A screen reader is told the whole goal with its price and its
  estimate, whatever the line had room for.

### 5.2 A filled ticket, and how the card is first met

- **The mark.** A mark leaves the FILLED stamp when the stamp has landed (0.30 s after the drop) and
  lands on the chip before the coins leave the ticket (0.86 s); three for the dragon's ticket; the
  chip bumps. These are the kit's flying icons (`flyTo`), from the rules' event `cardMark`; nothing
  new runs in the canvas. Where a mark lands is decided when it leaves. With the chip absent nothing
  flies and nothing bumps for an ordinary ticket: only a mark that reaches a reward flies to the
  Shop tile, which bumps once and then wears its badge (the gold Shop tile must not bump 185 times
  an hour). While a sheet or a full screen is open nothing flies. A mark that reaches a reward
  turns the chip jade and plays the sound `combo` without its haptic.
- **Nothing flies to the Moon Pack** and nothing sounds for it (`moonPackAdd` changes no control
  until it is for sale, and then only the square's picture and face, in place).
- **The card is introduced twice, lightly, and never again.** When the 30th ticket is filled (the
  rules' event `cardBegan`), after its pay figure, one line of the kit's rising words leaves that
  ticket: "Loyalty Card: filled tickets mark it." While card 1 has a reward to claim and none was
  ever claimed (`cardView.first`), the firefly, after its usual rest, points at the chip, or at the
  Shop tile when the chip is absent; it stops for good with the first claim. Both read the state,
  so a save from before this build gets the firefly the same way. Nothing introduces the Moon Pack
  or the Moon Card (5.0).

### 5.3 The Loyalty Card's screen (a full screen of its own: `src/ui/merge/card/`, spoke `card`)

Opened by its chip and from the Shop's Offers (uiState holds one full screen at a time, so from the
Shop it takes the Shop's place and "back" returns to the street). The kit's frame with the Shop's
header pattern: the red back square, the title "Loyalty Card" fitted to its room, and a Moonstone
pill of its own for what is claimed to fly to (`loyalty:stones`).

**One scroll that opens at its top; no scroll position is computed.** In this order:
1. The lead line: "Every ticket you fill marks the card; the dragon's gold ticket marks it three
   times. No purchase marks it."
2. The summary plate: "Card n", the marks, the meter to the next reward and how many marks it needs,
   "You hold n." Lucky Sparks, and its ONE button: a jade **Claim** that says what it gives, while
   `waiting` is above 0; on a full card with nothing left to claim, **Next card**, in the same
   place. On a full card the line under the meter reads "This card is full." and, in the same
   paragraph, what Next card does (below), whichever of the two buttons stands under it.
3. Under the heading "Next": the next three rewards as rows (none on a full card).
4. The Moon Card's block (while this card has none and the product is sold): the sentence of 3.2
   (the rules' figures), the price button, and the small line "Kept with this game on this phone.
   It cannot be restored after a reinstall or on a new phone."; while a purchase waits, "Waiting for
   the store's answer. Nothing is added until it confirms. Keep the game on this phone until it
   arrives." instead of the button. The rules refuse a Buy per product, so a purchase made for an
   EARLIER card holds this card's button back too: where the purchase that waits is an earlier
   card's and none was made for this card (`paidView.waiting`, `cardView.standing` 0,
   `cardView.standingEarlier` above 0), the sentence in the button's place is "A Moon Card bought
   for an earlier card is waiting for the store's answer. When it arrives it pays that card's whole
   Moon side. This card's own can be bought later." (no clock; once the wait is over the block is
   the ordinary sale form with the quiet line of 5.5). With its Moon Card: "This card has its Moon
   Card." (and a banked one: "One Moon Card is kept for your next card.").
5. Under the heading "The whole card": the thirty rewards as rows under two column heads, "Free"
   and "With the Moon Card": the marks it stands at and each side's amounts. A side the player holds
   says nothing until it is reached, then "Ready", then "Claimed". The Moon side does so only on a
   card that has its Moon Card; without it the Moon side has one look whatever the marks: its
   amounts and a small lock. It never reads "Ready", is never ticked or lit, is never counted by
   the chip, the Shop's badge or the Claim button, and a tap on it does nothing. Rows are plain
   views with the kit's cached icons and plain text (never a canvas a row, never nine text nodes a
   figure).
6. One calm line: the card has no clock and waits. On a full card it also says that the next
   card's rewards start with "Next card".

On the small phones Claim, the next three rewards and the Moon Card's price are on the first screen.

**Next card** cannot be undone, and it stands in the very place where Claim stood a moment before
(the plate has one button). So three things hold:
- **Its sentence is on the screen before any press.** What Next card does is said in plain text in
  the summary, under the meter, from the moment the card is full: already while rewards wait and
  the button under it is still Claim, and unchanged above Next card. Without the Moon Card, "Next
  card closes this card's Moon side. Card 4 has its own."; with a Moon Card bought for THIS card
  on its way (`cardView.standing > 0`: the standing purchases of the Moon Card made on this card),
  "A Moon Card bought for this card is on its way. When it arrives it pays this card's whole Moon
  side."; else "Next card begins card 4." A purchase made for an EARLIER card that still stands
  (`cardView.standingEarlier`) is not this card's: this sentence never reads it (the step still
  closes this card's Moon side), and the Moon Card's block says whose purchase waits (4 above). On
  the short phones the paragraph is set half a point smaller, so that at 360 x 640 and font scale
  1.3 the sentence, Claim and the Moon Card's price are all on the first screen.
- **It is quiet for 700 ms.** The button arms on the first press ("Tap again", for 8 s, counted
  from that press) and acts on the second. A press less than 700 ms after the button appeared (it
  took Claim's place, or the screen came up) or after it armed does nothing: the taps meant for
  Claim never arm it, and a double tap never takes the step (three taps 120 ms apart on a full
  card's Claim take the claim and leave the game on its card). The press rule is the kit's, a pure
  function with its tests (`pop/arm.ts`; `ArmButton`'s `quiet`).
- **Armed, it keeps its own gold.** The kit's armed face is jade elsewhere (5.0: jade is free,
  collect, confirm), but jade is Claim's tone in this very place: a jade "Tap again" where the
  jade Claim stood a moment before would read as the same button. The label "Tap again" and what
  a screen reader is told say that it is armed.

The button is as wide as the screen (the Moon Card's price button stands in its own block, at the
same size: neither is the larger, and neither pulses or shines). Arming changes nothing but that
button and is announced to a screen reader; its accessibility label holds the sentence in both
states.

**The moment the Moon Card is bought.** Its sentence says "405 Moonstones and 4 Lucky Sparks now",
so after `granted` the screen calls `claimCard()` at once and shows that claim: its Moonstones fly
to `loyalty:stones` and the toast names them ("+405 Moonstones and 4 Lucky Sparks"): the store's
sheet closes on what the sentence promised. Bought before the first reward the toast is "This card
has its Moon Card.", and the sentence had no "now" in it. An app killed between the two steps loses
nothing: the Claim button holds them. Only a screen that still stands does this: when the card's
screen has gone by the time the Buy answers (5.5), nothing is claimed for the player and nothing is
shown; the purchase's receipt says what it made ready ("It made 405 Moonstones and 4 Lucky Sparks
ready to claim.", 5.6) and the Claim button holds it.

A claim's Lucky Sparks are named in its toast; nothing flies for them. Every amount of the card
goes through one formatter that knows one Lucky Spark from two (`S.card.amount`). Nothing about the
card ever opens by itself.

### 5.4 The Moon Pack's card (the Stones tab, first) and its picture

Until `moonPackView.started` there is no Moon Pack on any screen: the Stones tab begins with the
packs (its sentences would not be true of a game's first 30 tickets).

The card has two sizes, both first in the tab, so that the packs and their prices stay on the first
screen for most of a Moon Pack's life:
- **Not for sale**: a row of the kit, about 110 pt: the picture at 46 pt, "Moon Pack", "212 of 600"
  with the meter and its mark at 300, the first sentence of 4.1, and "For sale from 300". No
  button (a slate button would look like the purse's "N to go", which leads somewhere).
- **For sale**: the full card: the picture at its fill, what it holds of what it can hold with the
  meter and its mark, the sentences of 4.1 in their order, the price button (the store's price)
  with what it gives now beside it, and the small line "Kept with this game on this phone. It
  cannot be restored after a reinstall or on a new phone." Full, it says "Full. It holds 600 and no
  more." While a purchase waits for the store, the waiting sentence of 5.3 instead of the button.

The picture (`art:moonpack-0` to `-3`) is **goods on a shelf, not a money box**: a small lacquer
case with a glass front, so what is in it is seen, and a paper price tag at every fill. No coin
slot, no lock, clasp or keyhole. Full is a full case and nothing else: no stone left outside, no
glow, no sparkle. Its colour is not jade or teal (the kit's colour of free things) and it is not
the glass jar, the bowl or a stall's till (those mean other things). No identifier, comment or test
title of this round says "tip".

### 5.5 Packs, and the states of a Buy

The Stones tab, top to bottom: the Moon Pack (5.4), a row for each product whose purchase "has not
arrived" (5.6), three small packs, two wide ones, the Wagonload as one full-width card, the line
that says what "+ %" is measured against (section 2), the tab's sentence about what Moonstones buy
(it moves under the packs), the line "Moonstones are kept with this game on this phone. They cannot
be restored after a reinstall or on a new phone.", the free-Moonstones video row, and the "Earned
too" line, which ends "..., and the free side of the Loyalty Card." The Wagonload's ribbon reads
"Most stones" alone; its "+60 %" is a second small ribbon in the words column, beside the amount
(together they would run into the title).

A pack's button calls `buyPack`. The states of a Buy, for every thing sold by quote:
- From the press until the store's sheet opens (the store's list is read first, for up to 8 s) the
  pressed button keeps its tone and a line under it reads "Asking the store..."; the other price
  buttons are slate.
- `granted`: the rules' amount flies to the pill and is said in the toast.
- `pending`, `unconfirmed`, `failed`: the shared store's own notice is already queued.
- While `paidView.waiting`: that product's button is slate and the line under it reads "Waiting".
- While a purchase stands and is no longer `waiting` (after a day): the button works, and one quiet
  line says "An earlier purchase has no answer yet. Buying again is a second purchase." The line
  stands only where the rules would take that Buy (`paidView.refusal` is null; one rule,
  `standsQuietly`, for the Stones tab and for the card's screen): with three standing the button
  still answers a press with the refusal's words below, and no line promises a purchase that
  cannot be made.
- `refused`: `notOnSale` "Not for sale right now."; `threeStand` and `waiting` "An earlier purchase
  of this is still waiting." (in a notice plate); the other reasons have no words, their button
  being slate or absent; refused with no reason: the kit's denied sound only.
- `cancelled`: nothing. `unsaved`: "Could not save. Nothing was charged." (a notice plate).
- **A screen that has gone.** Back works from the press until the store's sheet is up, and the
  sheet then stands over whatever screen is there. Each screen that sells by quote knows whether
  it still stands when its Buy answers (`shop/scope.tsx`; what it then does is one pure function,
  `buyTold`). Gone and `granted`: no toast, no flight and no claim; it hands the purchase to its
  receipt (`tellPaidLater(txId)`), which tells it at the next calm moment (5.6). Gone and any
  other outcome: nothing more (the shared store's own notices still show).

### 5.6 What arrived, where to turn, the Shop tile's badge, Restore

**A receipt.** A purchase answered at once shows what it gave where it was bought. One that arrives
later (an approval, a start after the app was closed at the sheet), and one granted when the screen
it was bought on had gone (5.5), is told by a receipt, so that no purchase is told by nobody. The
receipt is a plate of
its own at the top of the screen (`overlays/`, beside the shared store's notices): the title "Your
purchase arrived" in the display face, the rest in the plain face (up to four lines), and under it
"Tap to close". One plate at a time: the store's timed notices go first; a receipt shows when none
is up, and comes back after one that arrives while it shows. It waits for a calm moment (no finger
down, no sheet open, the away report closed, 600 ms since the last touch), shows over the Shop and
the card's screen, never over the change of season, stays until the player taps it (no timer) and
is marked seen by that tap only (`markPaidSeen`). It is an alert to a screen reader, and its label
ends "Tap to close". Its words, from the entry's frozen `gave`:
"+6,500 Moonstones." / "The Moon Pack: +412 Moonstones." / "The Moon Card for card 3. It made 405
Moonstones and 4 Lucky Sparks ready to claim." / (nothing ready yet) "The Moon Card for card 3. Its
rewards come as you fill the card." / (the card was left) "The Moon Card for card 3: +1,200
Moonstones and 15 Lucky Sparks." / "A second Moon Card. It is kept for your next card."

**A purchase that has not arrived.** A quote that turned old after waiting (72 store hours with no
answer) is said in a row of its own across the Stones tab, above the packs (for the Moon Card: on
the card's screen, above the Moon Card's block), that names the product: "Jar of Moonstones: a
purchase that was waiting has not arrived. Nothing was added. If the store charged you, it is added
here when the store delivers it." The row has the kit's button "OK" (`markLapsedTold`). One row a
product. The button hugs its two letters, and a button of the kit that hugs its label is never
under 44 pt wide, at any font scale (`pop/buttonMetrics.ts`, tested: without the rule "OK" is
43 pt wide at the smallest font scale and 46 at font scale 1; with its hit slop it is 46 pt tall).

**Settings** gains two rows. "Purchases on this phone" opens a list (a kit sheet) from `paidList`:
every granted purchase with its date (the store's; none printed when unknown), what was bought and
what it gave, newest first, and above them the ones still waiting or not arrived. "Help with a
purchase" opens the game's `store.supportUrl`; the row shows only when the game has one (the
owner's to set: section 8).

**The Shop tile's badge** keeps meaning "something free waits" and counts the things, not their
size: 1 for the daily gift, 1 for the card while `cardView.waiting` is above 0. A press on the tile
while it wears the badge opens the Shop at Offers. The Offers tab wears its "!" for the card too. A
Moon Pack that is for sale is a purchase and never lights either.

**The card's line in the Shop's Offers** is the second card, under the daily gift, once the card
has started: a row with the card's picture, "Loyalty Card", its marks ("34/60") or "3 rewards
wait", a jade "Claim" that claims in place (the amounts fly to `shop:stones`), and the quiet "See
the card".

**Restore.** Under the Restore button, in the Shop and in Settings, stands at all times: "Restore
brings back the purchases that last for good. Moonstones, the Moon Pack and a Moon Card are kept
with this game on this phone." The answers stay short: "Nothing to restore." / "<n> purchases
restored."

### 5.7 The Season scroll

"Stays" gains the Loyalty Card only (one new item with its words). The Moon Pack is kept too, but it
is not listed among what the player keeps (what is in it is not the player's); `merge.paid` is
bookkeeping. A season close moves none of them.

Found while the sheets were checked (older than this round): a Festival line's good and its note
take a second line before a word is lost. On one line each, at 360 and 375 pt and font scale 1.3,
they stood cut ("Lantern Noodle…", "Once the Noodles sta…").

### 5.8 A price in Moonstones says what it is in money

Moonstones can be bought, so with every price in Moonstones (the pouches, the Lucky Sparks, a
video's reward taken for Moonstones, in the Shop and on the sheets) stands its price in money,
written "about $0.37": the Moonstones times the smallest pack's store price divided by its
Moonstones (the rate with no quantity discount, as the EU's consumer authorities ask), in the
store's currency; nothing while the store has not given that price. The amount comes from one rules
function, `stonesInMoney(cfg, stones, price)` in `src/engine/merge/shop.ts` (the smallest pack is
`merge.products.packs[0]`; `price` is that pack's store price as a number or null; the result is
unrounded, null with no price or no pack). The screens print it through one tested helper of
`src/ui/merge/shop/views.ts`, `moneyText(amount, currency)`: the platform's own currency format for
the store's currency code (it knows currencies without cents); where the device has none, the
figure is not shown; never a hand-placed symbol or a fixed number of decimals. It stands on a line
of its own under the Moonstone button, across the tile or the row (never inside the button: a
small button has 63 pt), also while the button is slate, and it ends the button's accessibility
label ("30 Moonstones, about $0.37"). The line is fitted to the button's measured width and is
never cut (`moneyLine` in `shop/views.ts`, tested): the amount does not wrap (the platform writes
it with a no-break space), so one wider than its room is set smaller, down to 8.5 pt, and one that
does not fit even there takes a third row, broken at its own space. A twelve-character amount
("TZS 9,900.00") is whole in a three-tile row at 360 pt and font scale 1.3.
`views.test.ts` holds the eight figures below at the listed
prices, and nothing with no price. At the listed prices: 30 is about $0.37, 100 $1.24, 320 $3.96,
15 $0.19, 60 $0.74, 4 $0.05, 6 $0.07, 10 $0.12. To check on a phone before a submission: that the
store build's JavaScript engine has the currency formatter.

**On a sheet, the video's button beside that price is read whole** (the stall's and the ticket's
sheets; the buttons are older than this round). The two stand in one row: the Moonstone button
92 pt wide, the video's button the rest. In the stall's sheet the row stands under the gear's
picture and sentences, the card's whole width (`Card`'s `below` in `sheets/parts.tsx`): beside the
picture the video's button was 145 pt wide on a 360 pt phone, where "Watch ad: gear rush" was cut
even at the kit's smallest size (8 pt) and its second line after two lines. Now the label is
fitted whole, at 12 pt and more from 360 pt up, and a kit button's second line takes a third line
where two cannot hold it, with a fourth in reserve (`SUB_LINES` in `pop/buttonMetrics.ts`): the
ticket's "Fills the cheapest open line; the last line is yours to bring." takes three at 360 pt
and font scale 1.3 (it was cut after two), and no second line of the two buttons needs more than
three from 360 pt up. (The first rule of this section stands for the screens of this round: a
new sentence is still written as plain text beside its button. These two are round one's, kept
where they were and made whole.) A sheet's title is fitted to the room its header has on this
phone (it was fitted to 280 pt whatever the phone: "The badger's tic…" at 360 pt and font scale
1.3). The sums are plain numbers with their tests (`sheets/metrics.ts`, `sheets/metrics.test.ts`):
every label and every second line of the two buttons and every sheet's title, at 320 to 430 pt and
font scale 0.85 to 2. A label is measured with the game's own font; a second line, set in the
phone's face, is counted a fifth wider than the bars' width guess, which is itself pinned against
the web preview's face. Found on the way, in the same kit sheet: the Ladder Book's odds sheet now
stands over the whole screen (it was laid out inside the book's scrolling page and stood at that
page's bottom: below the screen's edge on a small phone).

### 5.9 What a screen reader is told (all in `strings.ts`)

The chip: "Loyalty Card: 34 of 60 marks to the next reward. Opens the card." / "Loyalty Card: 3
rewards wait. Opens the card." / "Loyalty Card: this card is full. Opens the card." A row: "Reward
7, at 270 marks. Free: 4 Moonstones, claimed. With the Moon Card: 35 Moonstones, locked." (the
states: not reached, ready, claimed; locked). Claim: "Claim 8 Moonstones and 1 Lucky Spark." The
summary reads its meter's figures; on a full card the paragraph under the meter is read as Next
card's sentence alone (the plate's top has said that the card is full). Next card: "Next card. Next
card closes this card's Moon side. Card 2 has its own."; armed, "Tap again. Next card. ..." with
its sentence, and arming is announced. A receipt is an alert whose label ends "Tap to close". A
Moonstone price: "30 Moonstones, about $0.37".

### 5.10 Preview switches (web only)

`&spoke=card` (in `spokes/dev.web.ts`, where the spoke switches are read), and in
`sheets/dev.web.ts`: `&marks=<n>` (the current card's marks; it starts the card), `&card=<n>`,
`&claimed=<n>` (both counters; the Moon one only with `&moon=1`), `&moon=1`, `&banked=<n>`,
`&moonpack=<n>` (its contents, 0 to the cap; it starts it), `&paid=waiting[:<productId>]` (a waiting
quote made now; default the Moon Pack), `&paid=late[:pack|moonPack|moonCard|moonCardLeft|
moonCardKept]` (an unseen receipt; default the largest pack), `&paid=old[:<productId>]` (a quote
that turned old), `&paid=standing[:<productId>]` (one that waits since 30 hours: its button works
again; three of one product: a fourth Buy is refused), `&paid=earlier[:standing]` (a Moon Card
bought on this card whose answer is still out, and the card then left with Next card: the card
that began says whose purchase waits), `&currency=EUR` (the simulated store's prices in that
code; `&currency=TZS:2500` for a long amount), `&sheet=purchases`, and `&sheet=shop:stones` as
before, so every state can be looked at without playing to it. The simulated store grants at once
unless `&buy=` says how it answers: `&buy=slow` reads its list for 4 s first (time to leave the
screen a Buy was pressed on, 5.5); the other answers are listed in the head of `sheets/dev.web.ts`.
`&offer=0` keeps the starter offer away as before; nothing of this round opens by itself.

---

## 6. Content, store text, documents

- Numbers: the `shop.card` and `shop.moonPack` blocks and `products.packs`, `products.moonPack`,
  `products.moonCard` in `src/config/merge.content.ts`; schema, defaults and lint in
  `src/config/schema.merge.ts`. They are rules, not tune knobs: no bot uses them. **Schema
  defaults** (what every rules test and a game.json without the blocks get): `products.packs` an
  empty list; `products.moonPack` `'night_moon_pack'` and `products.moonCard` `'night_moon_card'`
  (a named product need not be sold, as the six ids there today); `shop.startAfterTickets` 30;
  `shop.card` `{ marks: { ticket: 1, gold: 3 }, tiers: [] }` (the card is off by default);
  `shop.moonPack` `{ ticket: 1, gold: 3, start: 200, min: 300, cap: 600 }`. The shipped numbers are
  written out in `merge.content.ts`. So the shipped game.json parses and lints clean from the moment
  the rules land until it is regenerated; the card's and the Moon Pack's tests pass their numbers
  through `mergeTestConfig`'s overrides.
  `MergeSoldProduct` gains `fallbackPrice`. **The lints, as a list** (this list is the rule where
  the prose of 1.3, 2, 3.3 and 4.2 leaves a doubt):
  `lintMerge` (the block alone; all hold for the defaults): `startAfterTickets >
  welcomeAfterTickets`; `1 <= card.marks.ticket <= card.marks.gold`; `tiers.length <= 60`; `at`
  whole, at least 1, strictly rising; every side whole and not negative; with tiers not empty, some
  free side above 0; `1 <= moonPack.ticket <= moonPack.gold`; `0 <= start < min <= cap`; every id
  of `products` (the six there today, `packs`, `moonPack`, `moonCard`) differs.
  `lintMergeProducts` (price(p) is the number in `fallbackPrice`; unreadable is an error for a
  quoted product): the kinds allowed are cosmetic, unlock, skipAds, starterPack, quoted, and gems
  only while no quoted product is sold (kept so the shipped file lints before the regeneration; the
  Shop no longer shows such a product); a sold quoted product is named by `packs`, `moonPack` or
  `moonCard`, and a named one that is sold is quoted; a sold pack's `value` is whole and at least
  2; over the sold packs in the order of `packs`: value and price strictly rising, value / price
  never falling; no `timeWarp` beside a quoted product; Moon Pack sold: `min > price × R`, R the
  best value / price of a pack that costs no more (skipped with none); Moon Card sold: tiers not
  empty, every Moon side gives something, the Moon side's Moonstones `>= price × R`; both sold with
  a pack: the largest pack's rate `< cap / price(moonPack) <` Moon Moonstones `/ price(moonCard)`;
  the two inequalities of 3.3 with V = 0 when there are no tiers.
- `scripts/content/merge-bot.ts` hands each trace's Moonstone ledger to `build-night.py`, which
  refuses a trace holding a Moonstone from a pack, the Moon Pack or either side of the card: the
  gates keep measuring the game without paying and without claiming. For that the bot's `Trace`
  (`src/engine/merge/bot.ts`, with its test) gains `stones`, the final Moonstone ledger, and
  `BotHabits` gains `neverClose`. `--tickets` plays the active bot of one seed for 12 hours three
  times (plain, with the habit `notTonight` as it is, with `neverClose`) and prints paid tickets
  and marks by hour and, at hour 12, the two ratios of paid tickets (habit / plain);
  `build-night.py` runs it on its five named seeds and prints one aim line a habit, not a row of
  `evaluate`: the MEDIAN ratio is at most 1.20 (measured: medians 1.11 and 1.14; single seeds
  1.06 to 1.25 for `notTonight` and 1.11 to 1.64 for `neverClose`, accepted as measured).
- Products and listing text: `scripts/content/night-store.json` (the five packs change kind, three
  products are added); `python3 scripts/content/build-night.py`, then `npm run sync`. Never commit a
  game.json from a run that printed REFUSED. The two new rows that are not packs carry no `value`
  and the console's description as `description`. In the description "They are also sold in packs."
  becomes "They are also sold in six packs.", and exactly these three paragraphs follow that
  paragraph, in this order (`_numbers` gains "six packs", 30, 300 and 600):
  "The Loyalty Card is part of the game and free: every ticket you fill marks it, and its 30 rewards
  are Moonstones and Lucky Sparks. It has no clock: a full card waits until you start the next one.
  The Moon Card is a purchase for one Loyalty Card: it adds a second reward beside each of that
  card's 30, those you have already reached included."
  "The Moon Pack is a purchase too: a pack of Moonstones that grows as you fill tickets, for sale
  from 300 and holding up to 600. Its card shows the exact count, and that count is what you buy;
  until then what is in it is not yours."
  "The game is saved on your device: Moonstones, the Moon Pack and the Loyalty Card do not move to a
  new phone. The purchases that last for good can be restored."
  The listing never prints a percentage or a rate ("+60 %", "best value", "2.5 times"), a time to
  fill a card or the Moon Pack, a price, the first Moon Pack's 200, "free" or "earn" beside the Moon
  Pack or the Moon side, "tips", "nothing expires", "pass", "season" (for the card), "member" or
  "VIP", or any word of backup or sync.
- `scripts/sync.ts`: the rating notes gain these rows, derived from the merge block. Loyalty Card:
  "A free track moved by filled tickets: 30 fixed rewards of the premium currency and Lucky Sparks,
  one card at a time, nothing random, no end date. A consumable adds a second fixed reward to each
  step of one card; that side closes when the player starts the next card, by the player's own
  press, never by a clock or a stock." Moon Pack: "A consumable at a fixed price for exactly the
  Moonstones its card shows (300 to 600). It grows by play, stops at its cap, never empties or
  expires; nothing in it is random." In-app purchases: "14 products: six packs of the premium
  currency, the Moon Pack, the Moon Card (consumable); six that last for good." Under the IARC
  heading: "If the questionnaire asks about offers limited in time or in number: no offer has a
  clock or a stock; one pack is sold once; a card's second side closes when the player moves on.
  The owner reads the question as the console words it." The premium-currency row reads the merge
  block's pack ids; and the by-hand step gains a generated table of every product: id, listed
  price, store type (Consumable for the eight quoted ones, Non-Consumable for the six others), the
  console's short name, description and review note, with the reminders that go with them
  (RevenueCat: mark the six as non-consumable for Google Play; Play Console: multi-quantity
  checkout off for each product; one App Review screenshot a product; an id can never be changed
  or reused; no offer code, promo code or other purchase begun outside the game's own Buy for a
  consumable that is granted by transaction id: section 8).
- A new hand-written file `games/night-market/store/console.json` (beside `releases.json`; any game
  may have one, no script names a game): for each product a display name of at most 30 characters, a
  description of at most 45 (App Store Connect's limits; Play's are wider) and, for the three new
  products, a `reviewNote` (what a reviewer must know to find and understand that one product): `{
  "<productId>": { "name", "description", "reviewNote"?, "screenshot" } }`. A name is the product's
  title unless given. Five of today's descriptions are over 45 characters and get these: "Blue silk
  awnings on every stall. Looks only." / "Your minders keep the stalls 4 more hours." / "Every ad
  reward at once, with no video." / "Every snack is worth half as much again." / "The four
  purchases that last, in one." `screenshot` names the review picture of that product,
  `games/night-market/store/iap/<productId>.png` (the lead takes the fourteen from the preview). It
  is not part of game.json (nothing of it is bundled into the app). `scripts/sync.ts` prints the
  product table of a game that has the file, and `scripts/validate.ts` fails when a product has no
  entry, an entry names no product or a length is over. The rows for the Loyalty Card and the Moon
  Pack are printed only for a merge game; no other game's store files change (validate compares
  them byte for byte). For a merge game that names packs the "In-app purchases" row is the sentence
  given above; the words "consumable, granted by transaction id" stand only in the product table's
  store-type column.
- The new checks of `scripts/validate.ts` are functions of a new `scripts/lib/storeChecks.ts` with
  its test, so they can be tested: `console.json`; the 4,000 bytes; `storeRuns`; the support
  address; `loyalty-card` is declared exactly when `merge.shop.card.tiers` is not empty and
  `moon-pack` exactly when `merge.products.moonPack` is among the sold products. The 4,000 bytes
  and the support address are checked for every game, as a warning in `npm run validate` and an
  error only in `npm run validate:release` (today that warns for two other games' notes and, at
  release, refuses every game that sells without a support address: their owners' to settle before
  their own submissions; nothing of theirs is edited in this round). The support address is an
  https address on a real host: a mail address (mailto:), http, localhost and example.* are
  refused. Two more are sorted the same way, a warning on an ordinary run and an error at a
  release (one list with the two above, `releaseOnlyProblems`): an App Review picture that a
  game's `console.json` names and that is not taken yet
  (`games/<id>/store/iap/<productId>.png`), and a `storeRuns` line that cannot be read or is
  dated after the day of the check (its date is an ISO day: a line says what was done).
- The console texts of the three new products (a text a player or a reviewer reads says "reward",
  as the screens do; "step" is this document's word): `night_moon_card`: "Moon Card for one Loyalty
  Card" / "A second reward for each reward of one card."; `night_moon_pack`: "Moon Pack of
  Moonstones" / "A pack of 300 to 600 Moonstones, as shown."; `night_stones_6500`: "Wagonload of
  Moonstones" / "A wagonload: 6,500 Moonstones." No console text and no text of the game uses
  "season", "battle", "subscription", "member", "VIP", "renew", "expires", "ends", "days left" or
  "month" for the Moon Card: it has no duration, which is what makes it a consumable (Apple's own
  example of a pass with a duration is a non-renewing subscription). A test holds the lengths.
- `REVIEW-NOTES.md` (by hand). **The app's notes are at most 4,000 bytes between the two rules**
  (App Store Connect's limit; a check in `scripts/validate.ts` holds it: today's text is longer and
  is shortened in this round); what explains one product goes into that product's own `reviewNote`
  with its screenshot. The notes for this round say: six packs, $0.99 to $49.99, consumable, the
  largest the last card of Shop > Stones, nothing opens it by itself. The Loyalty Card is free and
  part of play: it appears after the 30th filled ticket (about 10 minutes), each filled ticket marks
  it, its 30 steps give fixed amounts of Moonstones and Lucky Sparks; it is not a loyalty programme
  (no purchase marks it and it gives nothing outside the game); no end date. The Moon Card ($4.99)
  is a consumable for ONE Loyalty Card: a second fixed reward at each of that card's steps, those
  already reached included; no duration, not a subscription ("Moon" is the game's currency, the
  Moonstone); a new card needs a new purchase. The Moon Pack ($2.99) is a consumable: a pack of
  Moonstones that grows by 1 with each filled ticket (3 for the dragon's), for sale from 300 and up
  to 600; its card (Shop > Stones, first card) shows the exact count before the purchase and that
  count is what is given; it holds nothing random and is not a tip; on a new game it is for sale
  after about 125 filled tickets (about 40 minutes), so a reviewer may not reach it (guideline
  2.1 b): the screenshot shows it. A purchase that waits for approval gives nothing until the store
  confirms it, then arrives with a notice. The game is saved on the device, with no account: the
  one-time purchases restore; Moonstones, the Moon Pack and a Moon Card do not. The list of
  Moonstones given with no purchase gains the Loyalty Card's free side (100 a card). Checklist
  lines naming the `merge.shop` fields. `fingerprint.json`: `meta_systems` gains `loyalty-card` and
  `moon-pack`, its notes the fourteen products and the new kind multiset; `scripts/validate.ts`
  confirms both declarations from the data, as it does `daily-gift`.
- `market-monetization.md`: section 3's "not built" list loses the three; a section for this round
  with the measurements; the paragraph "What a free player holds" and the row "Is the free income
  too much or too little" are restated with the card's free side (300 to 360 Moonstones after the
  first week and 30 to 38 a day afterwards at 40 minutes a day, where it was 250 to 310 and 23 to
  31; Lucky Sparks from 2 to 5 a week; the knob is `shop.card.tiers[].free`); section 5's console
  list (all eight consumables, granted by transaction id) and the store-build run of section 7.1;
  section 6 gains what to measure (cards finished, Moon Cards per card, Moon Pack purchases by
  fill).
- `market-design.md` section 11: M59 to M62. `AGENTS.md`, the merge paragraph (two of its sentences
  would otherwise become false): "What it sells is specified in docs/design/market-monetization.md
  and, where they differ, docs/design/market-round2.md (six packs, the Moon Pack, the Loyalty Card
  and its Moon Card; Decisions M59 to M62). Every consumable of this game is sold by quote
  (`buyQuoted`) and granted once by the store's transaction id (src/engine/merge/paid.ts); a pack
  is told by `merge.products.packs`, never by kind. The Loyalty Card and the Moon Pack have no
  clock, no stock and no random reward; the Moon Pack is never called a tip, a box or a thing to
  open, claim or collect, and nothing flies to it (src/ui/merge/strings.test.ts holds the word
  rules). A percentage on a Shop card and the money beside a price in Moonstones are computed in
  src/ui/merge/shop/views.ts from the store's own prices (`iap.priceNumber`; the listed prices only
  on the simulated store), rounded down, never typed, and absent while the store has not given
  them."
- The store pictures: the presets are bot states, so a retaken picture would show a gold Moon Pack
  and a badge; `scripts/store/scenes/night-market.ts` adds `&moonpack=120&marks=34&claimed=2` to
  the scenes from the late preset that show the street (the Parade's and the whole screen of the
  third season, on every load of each: a switch is read at a load), so the pictures show a Moon
  Pack that is not for sale and a card at rest (with 34 marks the rewards at 10 and 30 are reached:
  without `&claimed=2` the chip would still wear a badge). Those scenes' check in the page refuses
  a picture of a game whose Moon Pack is for sale or whose card has a reward to claim or is full
  (`scripts/store/scenes/night-market.test.ts` holds that check to the rules' own views). The two
  scenes of a new game carry no switch: there neither has started.
  The 1.0.0 release notes stay as they are. After the shots run, the re-rendered
  `games/high-office/store/screenshots/SIDE-BY-SIDE.png` is committed as rewritten.

## 7. Tests and gates

Every rule above has its tests beside it (the map of the rules lists the pins that move): the quote
route on the real store with the real merge mode (granted once; a replay by the listener and at the
next start; pending then approved; cancelled; killed at the sheet; an id the quote knew; a refused
quote; restore does nothing for a consumable; another save's transaction is not granted); old saves
load with a first Moon Pack and an empty card; a reload keeps every new field exactly; corrupted
saves repair; the fresh-start fallback keeps `merge.paid`, `merge.card` and `merge.moonPack`; a
season close keeps all of it; the long random player takes and is refused each new action and the
ledgers hold after every step; shown equals given for the Moon Pack and the card; buying the Moon
Card at reward 0, in the middle and at the last reward ends with the same Moonstones and Sparks; a
player who uses none of it plays exactly as before (ticks, time away and the pacing guards do not
move).

Before done: `npm run typecheck`, `npm test`, `npm run validate`, `npm run lint:worklets`,
`npm run check:bundle`; the web preview at 360 × 640, 375 × 667 and 390 × 844, at font scale 1 and
1.3, each with and without `&gifts=1`, and with `&cash=250000&gems=6500`; the Stones tab with
`&moonpack=3`, 212, 412 and 600; the card's screen with `&marks=0`, 34, 1650 and 1900, with and
without `&moon=1`, and with `&paid=late` and `&paid=old`; then the export reports of all five games
and Lantern Row's store screenshots. (`npx expo lint` is NOT run:
the repository has no lint setup and the command installs one and rewrites `package.json`.)

**Where each rule's test lives.** `src/engine/merge/paid.test.ts`: each refusal of the quote in its
order; settle (a cancelled quote stays matchable and unseen); the grant's choice (the sheet's own
quote; for a later arrival the newest that waits or waited, then the newest left or cancelled one;
the largest frozen amount given and the two figures exchanged; `known`, the date rule at one hour
either side and with a null date, amendment 3 with the ledger emptied; ruling A's cases and the
property that late deliveries are given in sum never less than their buttons showed); old at 72
store hours and never by the device's clock; the fourth old quote of each
group; the 24 hours with the clock set back; `told`; the views. `card.test.ts`: tickets 30 and 31;
gold 3; carried marks; full at once; a second Claim; Next refused, claiming first, using a banked
card; `giveMoonCard`'s four cases. `moonPack.test.ts`: tickets 30 and 31; 599 + 3; nothing at the
cap; `step` and `forSale`; the first and a later one; never less than shown. `shop.test.ts`: every
lint, clean and refused once. `wiring.test.ts`: the shipped ids, values, tiers and `shop.moonPack`.
The content's own: `scripts/lib/storeChecks.test.ts` (console.json; the 4,000 bytes; the store-build
run, its ISO date and a line dated ahead; the support address; the one list a release refuses and
that validate sorts it with one line; the word rules and what a listing never prints, over the
names in the plural and in any letter case, a price and a rate in words, and the listing's other
texts; the by-hand step about codes); `scripts/store/scenes/night-market.test.ts` (the store
pictures' switches and their check in the page against the rules' views);
`scripts/content/build-night.test.ts` (the build's own self-test of its Moonstone refusal, and its
lists of names against the rules' ledger).

**Pins that move, by owner** (each goes red when its cause lands and is restated by its owner):
- SHARED: `src/state/store.grant.test.ts` (the title "before the first frame"; faked timers for the
  two limits).
- RULES: `src/modes/entries.test.ts` (the merge engine now has `grantProduct` and `afterListing`,
  still no `adAudience`); `src/engine/merge/shop.test.ts` (the Moonstone ledger's exact keys gain
  `pack`, `moonPack`, `card`, `moon`; "the six product ids"); `src/engine/mergeMode.test.ts` (the
  parsed products object gains `packs`, `moonPack`, `moonCard`); `src/engine/merge/season.test.ts`
  (the Stays ids); `src/engine/merge/play.test.ts` and `coins.test.ts` (their "pack" action is a
  bare `gems + 80` outside the ledger: it becomes a quote and a grant).
- THE REGENERATION (the shipped game.json: section 9): `src/modes/merge/wiring.test.ts` (the packs
  found by kind, their five values, the purchase of a pack through `purchase()`, the lint of the
  shipped file); `src/ui/merge/shop/views.test.ts` (five packs, their values and bonuses, the heap
  rule); `scripts/lib/fingerprint.test.ts`; `games/night-market/store/fingerprint.json`.
- SCREENS: `src/ui/merge/spokes/views.test.ts` (words for every Stays id); `src/ui/merge/hud/
  barMetrics.test.ts` (the season chip's forms hold only if the card's chip is an optional argument
  that is off by default; it gains the card's chip in its loops over widths, scales and the bag:
  the chip never overlaps the pills or the buttons and never changes width with the count); `src/ui/merge/art/art.test.ts` (the icon ids).
- `npm run check:bundle` works both ways: every new sentence of Lantern Row's listing becomes a
  term denied in the other four games' bundles, so a short general sentence can fail another game's
  check.

### 7.1 The gate before a submission: the store-build run

The quote route has never met a real store: no game has purchase keys yet, and `buyQuoted` had no
caller before this round. On the plain route a pack was given when the store's sheet said "paid";
on this route it is given when the listing that comes back with the purchase shows a new id. If a
real store does not behave as the route assumes, every purchase of every consumable would end "Not
confirmed yet" with the money taken. So this is a gate, not a note:

- `games/<id>/store/releases.json` gains `storeRuns`: `[{ "version", "store": "apple" | "google",
  "date": ISO, "build", "by", "notes" }]`, a line written by hand the day the run below was done on
  a store build of that version. The date is an ISO day ("2026-12-20", or a full ISO time that
  begins with it) and never after the day the check runs: a line dated ahead is refused and does
  not count (a line says what was done).
- `npm run validate:release` fails for a game that lists a mode-granted product (`quoted` or
  `hoursOfIncome`) until `storeRuns` holds a line for `app.version` on each of the two stores. The
  plain `npm run validate` says the same as a warning. (No game but Lantern Row lists such a
  product today.)
- **The run** (on each store, with a sandbox account; `market-monetization.md` section 5 carries
  this list for the person who does it):
  1. each of the eight consumables bought once: given at once, the figure the button showed;
  2. the same pack bought twice in a row: two ids, given twice;
  3. Ask to Buy (Apple) / a slow payment (Google): approved while the game is open; approved while
     it is closed; approved while it is closed and the game opened four days later: given each time,
     with the receipt "Your purchase arrived";
  4. Ask to Buy pending more than 72 real hours, then declined: nothing given, nothing stuck (a new
     Buy of that product opens the sheet);
  5. the app killed at the store's sheet after paying: given at the next start;
  6. an interrupted purchase (the sheet ends, the player finishes it in the phone's settings):
     given exactly once, at the latest at the next start, with the receipt (the rules keep a
     cancelled quote matchable for exactly this: section 1.4, Settle);
  7. a pack bought, the game deleted and installed again, then, more than an hour after the pack
     was bought, Buy pressed and the app killed at the sheet, then Restore: nothing is given
     (amendment 2 of section 1.4); Restore brings back the purchases that last for good and no
     consumable, and says "<n> purchases restored." for what it brought back ("1 purchase
     restored." for one; "Nothing to restore." when it brought back none: the account holds none
     of them, or the start had already brought them back and their rows said Yours before the
     press). The date rule lets a purchase of the last hour before the Buy through: done sooner,
     that pack is given once, with the receipt "Your purchase arrived", and that is no failure of
     this point;
  8. Buy and a start with no network, and on a network that never answers, both timed: the start is
     not held beyond the limit of 1.2, Buy says "Store not reachable" within its limit;
  9. what the fifth game's documents still owe for the same shared code (`yard-stage2.md` 9.1,
     `yard-decisions.md` 15.11 g): one id for a purchase in the purchase's own listing, the later
     listing and the listener; no answer from a cache when the phone is offline; the listing's
     request time is present and is the store server's, not the phone's, with the phone's clock set
     three days ahead; offline, the listing fails or carries the old request time.
  A point that fails is a defect of the route, fixed before any submission.

### 7.2 The word rules have a test

A test beside `strings.ts` holds the word rules of this document. The Moon Pack's strings
(`S.moonPack`) hold none of: yours (but the one "not yours"), earned, saved, won, tip, claim,
collect, free, open. The card's strings (`S.card`) hold none of: earned, missing, lost, season,
battle, subscription, member, VIP, renew, expires, ends, days left, month. No string of the game
says "paid ticket". Words are matched whole, in any letter case, with their endings (-s, -ed,
-ing; "your" with "yours"). The Moon Pack's list runs over `S.moonPack`, the part of the Moonstone
pill's two labels after "Moon Pack", the console entry of `merge.products.moonPack` and each
paragraph of the listing that holds "Moon Pack"; the card's list over `S.card`, the console entry of
`merge.products.moonCard` and each paragraph that holds "Loyalty Card" or "Moon Card". The lists
are exported from `src/ui/merge/strings.rules.ts` and read by both tests (the screens' beside
`strings.ts`, the content's in `scripts/lib`). The same test file holds: no file under
`src/ui/merge`, `src/engine/merge`, `src/modes/merge` or `scripts/art` matches
`/tip ?box|tipbox|tip ?jar/i`.

## 8. Known limits (to be said to the owner)

- The quote route has never met a real store (no game has purchase keys yet): section 7.1's run is
  a gate of `npm run validate:release`, on both stores, before any submission.
- Every Buy of a consumable first asks the store for a fresh list of the account's purchases; with
  no answer within 8 seconds no sheet opens ("Store not reachable").
- A reinstall loses the Moon Pack's contents, an unfinished card and a purchase that is still
  waiting for its answer with the save: there is no account. Consumables are not restored by either
  store. The screens say so before a purchase (5.3 to 5.5).
- Saves are on the device only, and on an iPhone the storage library keeps its folder out of the
  phone's own backups unless told otherwise, so an iPhone restored from its backup starts a blank
  game (Android's backup is on, so an older save can come back there). Whether saves should ride
  the phone's backups is a setting of the shared app config and so a decision for all five games:
  the owner's, before the first submission (iOS: `RCTAsyncStorageExcludeFromBackup` false, then the
  quote route tested against an older restored save).
- A refund takes nothing back: there is no server.
- A second device on the same store account that holds a quote of the product which did not know
  the transaction is granted it too (RULING 15.9, accepted there; bounded by the three old quotes a
  product keeps, and by the store's date: only purchases made after that device pressed Buy, or
  within the hour before it). The same hour holds after a reinstall: a pack bought less than an
  hour before a Buy of that product on the new save can be given to that save, once, when the
  account's history arrives only after that Buy (point 7 of 7.1).
- A second payment for one Moon Pack (two sheets, both paid) gives the amount its button showed
  again; a second payment for one card's Moon Card is kept for the next card.
- A store never says which request a late delivery answers, and never that a request was declined.
  So a purchase that arrives late uses up the newest request of its product that waits, and is
  given the largest figure any request still kept for that product showed (1.4, Grant). After a
  purchase request that was never answered (a declined family request, a "not confirmed" that was
  never charged), ONE later purchase of the Moon Pack that arrives late may therefore be given
  that request's larger figure: at most the difference of the two figures more than its own
  button showed, once, and never above 600 in one purchase. Two purchases of the Moon Pack that
  both arrive late are given, together, never less than their two buttons showed; which of them
  receives the larger figure follows the order of delivery, not the order of payment. A late Moon
  Card is for the card of the newest request that waits and that the store's date fits: after a
  request on an earlier card that was never answered, the Moon Card bought on the card played now
  goes to that card; with requests on two cards of which only the EARLIER was paid, and a delivery
  whose date fits both, it goes to the later card (one whole Moon side either way).
- A Buy that was cancelled keeps a silent quote (so that an interrupted purchase finished later is
  still given): a second device that cancelled a Buy of a product is therefore granted a purchase
  of that product made afterwards on the first device, as one that holds a waiting quote is.
- A purchase answered only after three later purchases of the same product have also gone 72 hours
  unanswered finds no quote and is not given. The same holds for sheets that were left: a purchase
  paid at a left or cancelled sheet is given only while its quote is among the newest three such
  quotes of its product (four purchases each paid at a sheet the app died at, none delivered in
  between, give three).
- The Opening Night Pack approved later adds its 250 Moonstones and 5 Lucky Sparks with a sound and
  no receipt: it is a purchase for good, not on the quote route.
- Refund detection of the purchase service is not switched on in this round.
- No offer code, promo code or other purchase begun outside the game's own Buy (a code redeemed in
  the store's app, a purchase started on the product's page in the store) may be issued for the
  eight consumables, in either console: a consumable that reaches the account without a quote of
  this save is not given, so whoever redeemed the code would hold nothing. The by-hand steps of
  `RATING-NOTES.md` and section 5 of `market-monetization.md` say so to the person who fills the
  consoles.
- Two habits fill more tickets without moving the game on, and a ticket is what marks the Loyalty
  Card and fills the Moon Pack: sending customers away whenever "Not tonight" is ready, and never
  closing a season (3.1). Both are accepted as measured: the medians over five seeds are 1.11 and
  1.14 times the plain player's filled tickets at hour 12, but single games go further (1.06 to
  1.25 and 1.11 to 1.64), and a single game of a player who never closes a season reached 1.64
  times the tickets.
- The four new names (Moon Pack, Moon Card, Loyalty Card, Wagonload) were not searched in the
  stores as the game's title was (`NAME-SEARCH.md`): the owner's, before the consoles are filled.
- The listed prices (`fallbackPrice`) should still be the US prices set in the consoles (the
  preview and the lints read them), though the cards now compute their percentages from the store.
- The game has no support address yet: `store.supportUrl` is the owner's to set (Apple requires a
  Support URL with real contact details); until then "Help with a purchase" does not show and
  `npm run validate:release` refuses the game.
- The game reads no age (the checklist's age band is not built): every player is shown the same
  offers, the $49.99 pack included, and limits on spending rest on the phone's own controls (Ask to
  Buy, Family Link). Brazil asks apps likely to be used by minors to read the store's age range, and
  the EU's principles ask for spending to be off by default where a game is not for adults only.
  The owner's decision before a submission.
- Starting the game asks the purchase service for the account's list (the time limit of 1.2 keeps a
  slow network from holding the game back); how long that takes on a real device is to be measured.
  A return to the game after more than thirty minutes away asks once more (1.2), waited for by
  nothing; without it three purchases that wait would keep a product refused for as long as the
  game is never closed.
- A screen recording of the three new purchases in the sandbox, for App Review, can only be made on
  a store build: the owner's, with the run of 7.1.

## 9. Who builds what (files owned; nobody edits another package's files)

| Package | Owns |
|---|---|
| SHARED | `src/config/schema.ts`, `src/engine/meta.ts`, `src/state/store.ts`, `src/ui/meta/shop/Store.tsx`, `src/services/iap.ts` (`priceNumber`, comments) and `iap.test.ts`, comments in `src/engine/mode.ts`, `src/engine/meta.grant.test.ts`, `src/state/store.grant.test.ts`, `src/config/lint.ts` and its test (the one rule of 1.2), the merge keys in `src/ui/hints/targets.ts`, the one sentence of `docs/design/yard-stage2.md` 2.15.5 |
| RULES | `src/engine/merge/**` except `bot.ts` and `bot.test.ts`, `src/engine/merge.ts`, `src/engine/mergeMode.ts` and its test, `src/engine/fixtures/merge.ts`, `src/config/schema.merge.ts`, `src/config/merge.content.ts`, all of `src/modes/merge/**` (`actions.ts`, `wiring.test.ts`, a boot-based test of the quote route beside it), the merge assertion of `src/modes/entries.test.ts` |
| ART | `src/ui/merge/art/**`, `scripts/art/merge-sheets.ts` (icons `art:stones-6`, `art:moonpack-0` to `-3`, `art:loyalty`, `art:mooncard`, `art:mark`, `art:lock`; `moonPackIcon(step)` with the steps of `moonPackView.step`; its test covers the bar's 18 and 22 pt). A first pass drawn to an earlier draft (a slotted, locked, glowing teal "tip box") is replaced, names and picture, to section 5.4 |
| CONTENT | `scripts/content/night-store.json`, `build-night.py`, `merge-bot.ts`, `src/engine/merge/bot.ts` and `bot.test.ts`, `scripts/sync.ts`, `scripts/validate.ts`, `scripts/lib/fingerprint.ts` (the `storeRuns` field of the releases file's type only), `scripts/lib/fingerprint.test.ts`, `scripts/store/scenes/night-market.ts`, `games/night-market/**` (generated files and the hand-written store notes) |
| SCREENS | everything else under `src/ui/merge/**` |
| The lead | this document, `market-monetization.md`, `market-design.md`, `AGENTS.md`, the store screenshots and the five export reports |

**Order** (the tree is green at every hand-off):
1. SHARED (green alone: no game lists the kind) beside the rules of play (state, schema with the
   defaults of section 6, the card, the Moon Pack); then the purchase rules (`paid.ts`, the mode's
   hooks). The rules' tests run on configs built in the tests, never on the shipped file.
2. THE REGENERATION, one step, done by the lead: the product rows of `night-store.json`,
   `python3 scripts/content/build-night.py`, `npm run sync`, and with it the screens' pins on the
   shipped file (`shop/views.ts`: a pack is an id of `merge.products.packs`, in that order, with
   its heap picture up to 6, and the roles `moonPack` and `moonCard`; `views.test.ts`). The pins of
   `wiring.test.ts` follow with the store actions (step 3), which bring `buyPack`. Between steps 2
   and 4 a pack's button in the Shop is refused (`purchase()` does not sell the kind): accepted,
   the preview is looked at only after step 4.
3. The store actions and their tests (after SHARED, the rules and the regeneration); beside them
   the listing text, `console.json`, `sync.ts`, `validate.ts` and the notes.
4. SCREENS.
5. The store screenshots, then the five export reports, last.
