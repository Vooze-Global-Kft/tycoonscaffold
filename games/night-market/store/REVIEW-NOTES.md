# Lantern Row: notes for App Review and Play review

Paste the text between the first two lines into App Store Connect, App Review Information, "Notes", and
into the Play Console's "App access" instructions. Add the contact name, email and phone there by hand
(no file in this repository holds them). **The pasted text may hold at most 4,000 bytes** (App Store
Connect's field; `npm run validate` warns above it and `npm run validate:release` refuses it). What
explains ONE product is not here: it is that product's own review note in
`games/night-market/store/console.json` (`reviewNote`, pasted into the product's "Review Notes" with its
screenshot `games/night-market/store/iap/<productId>.png`; the generated table in RATING-NOTES.md prints
all fourteen).

Written from spec sections 1.2, 3.1, 5.5, 5.7 and 7.4, decisions M3, M13, M14, M18, M36, M37, M46 and
M48, docs/design/market-monetization.md (Moonstones, the daily gift, the two newer ads, the newer
products) and docs/design/market-round2.md (six packs, the Loyalty Card with its Moon Card, the Moon
Pack; Decisions M59 to M62; 2 December 2026), against the tuned games/night-market/game.json. The tap
path and the figures must be checked on the build being submitted (list at the end), and this file
corrected if they moved.

---

Lantern Row comes from the same small team and code base as our earlier apps Pizza Empire (tap a restaurant's stations, seen from the side) and Orbit Haulers (drag drones onto asteroids on a map). What a player does here differs:

1. It is a merge game on a fixed board of 7 by 8 squares under a strip of street stalls: no map, no camera, no side view. You drag a snack onto an identical snack and the two become one snack of the next step, eight steps per stall. Nothing merges by itself, and nothing sold merges for you.
2. Coins from play come only from complete order tickets. A customer's paper ticket has one to three lines; you drag the exact snack onto each, and its printed price is paid when the last line lands, placed by the player.
3. A season can be closed once its Festival ticket is filled: coins, stalls and levels start again. A close gives 10 Moonstones and no reset currency, upgrade tree or income multiplier.
4. Minders, one per stall, put a snack's price into the till every 15 seconds, also while the app is closed (up to 4 hours). They are the game's only automation, like the managers of our restaurant game; we say so openly.

Tap path (under a minute): open the app. Drag one Pepper Skewer onto another: a Twin Skewer. Drag it onto the fox's ticket: it pays 12 coins. Merge the other four skewers into a Glazed Skewer and drag it onto the hedgehog's ticket (29 coins). The bottom row ("Book", "Lanterns", "Season", "Shop") opens the other screens from the first second.

No login, no energy, and no customer ever walks off. Every video ad is started by the player from a "Watch ad" button that says what it gives; no banner, no ad between screens. Gift boxes are earned by filling tickets and show their odds before they are opened; none can be bought with money or Moonstones.

For sale, nothing random and nothing on a timer:
- Moonstones, a second currency, in six packs ($0.99 to $49.99), consumable. The largest is the last card of Shop > Stones, and nothing opens it by itself. The game also gives Moonstones with no purchase: 10 at the start, a daily gift (3 to 20), 5 for each lantern lit, 10 for each season closed, 2 for an optional video, and the Loyalty Card's free side (100 a card). They buy a pouch of coins, Lucky Sparks, or an ad's reward without its video, each amount shown before the tap.
- Four one-time purchases (Blue Silk Awnings, Late Hours, Quiet Evening, the Master's Seal), the Night Owl Bundle (those four in one) and the Opening Night Pack, sold once.
- The Loyalty Card is free and part of play: it appears after the 30th filled ticket (about 10 minutes), each filled ticket marks it, and its 30 rewards give fixed amounts of Moonstones and Lucky Sparks. It is not a loyalty programme (no purchase marks it and it gives nothing outside the game) and it has no end date.
- The Moon Card ($4.99) is a consumable for ONE Loyalty Card: a second fixed reward beside each of that card's rewards, those already reached included. It has no duration and is not a subscription ("Moon" is the game's currency, the Moonstone); a new card needs a new purchase.
- The Moon Pack ($2.99) is a consumable: a pack of Moonstones that grows by 1 with each filled ticket (3 for the dragon's), for sale from 300 and up to 600. Its card (Shop > Stones, first card) shows the exact count before the purchase, and that count is what is given. It holds nothing random and is not a tip. On a new game it is for sale after about 125 filled tickets (about 40 minutes), so a reviewer may not reach it (guideline 2.1 b): its screenshot shows it.

Each product's own review note says where it is. A purchase that waits for approval gives nothing until the store confirms it, then arrives with a notice. The game is saved on the device, with no account: the one-time purchases restore (Shop and Settings); Moonstones, the Moon Pack and a Moon Card do not. Our two earlier apps also sell a premium currency and an ad skip; we say so here.

---

## If a reviewer asks: the longer answers

These stood in the pasted notes before 2 December 2026 and were taken out to fit the console's field. They
are still true of the game; paste one into a reply when a reviewer asks about that point.

- Coins (point 2). A single snack, a merge or a discovery pays nothing, and a customer pays nothing on arrival. There is no route, vehicle, depot or sale of a cargo: every snack on a ticket came onto the board from a stall's gear, a gift box or a merge, and is placed on its line by the player's drag; the one exception is the Fill one line ad, which can fill any line but never a ticket's last.
- Seasons (point 3). Seasons are not chosen and spend no currency. The Festival pays no coins: it gives three Lucky Sparks (a Spark lifts one merge a step higher), the season's street piece and the right to close the season. Closing first opens any gift boxes still waiting; their coins go with the purse, which starts again. Later seasons, in a fixed order, change the board's shape or one rule of the place (the second season keeps the first one's rectangle and adds a stall and fireflies; the third has a moon gate in the board). The 10 Moonstones of a close buy nothing that carries a season's progress over.
- The two sources of coins (point 4). A player who looks in a few times a day gets most of their coins from the till, as in any idle game. Everything else is by hand: only the player merges, fills tickets, lights lanterns and closes seasons. The minders and the stalls dropping basic snacks onto the board are the game's only automation.
- The first goal. The line under the coins names the next goal, at first "Open the Tea stall · 120": tap the line, then "Open" in the sheet, when the purse holds 120 (about a minute of play). The grill drops a new skewer every 4 seconds; the six skewers on the opening board are exactly what the first two tickets need.
- The ads, one by one. Four button ads wait between uses, and that waiting time runs on play time (the button says, for example, "ready after 5 min of play"; 5 minutes for Fill one line, 15 for Gear rush, 20 for Call the dragon, 10 for Free Moonstones); the others are offered once each, at their moment. Fill one line: fills the cheapest open line of a ticket with two or more lines still open, never its last. Gear rush: each open stall drops up to 6 basic snacks into free squares now. Call the dragon: the paper dragon comes to the next free counter with its gold ticket (at once when a counter is empty, otherwise when the next customer leaves). Free Moonstones: 2 Moonstones. On the report shown after time away: half as much again. After opening a gift box that held coins: those coins once more (offered only when the box held coins). On the daily gift: twice the day's gift.
- Gift boxes. A paper bag of three slots (four after lantern 14); what is inside was fixed when it was earned. No purchase and no ad gives one.
- The daily gift. 3 to 20 Moonstones over seven days in a row. Moonstones do not expire and a season close does not reset them.
- What each one-time purchase does, the Opening Night Pack's contents and where it is shown: each product's review note in console.json.
- The Loyalty Card, in full. A ticket marks the card once, the dragon's gold ticket three times; the first 30 filled tickets of a game mark nothing. Its rewards stand at 10, 30, 60, 100 and 150 marks and then every 60 up to 1,650. The free side is 100 Moonstones and 6 Lucky Sparks a card, the side the Moon Card adds 1,200 Moonstones and 15 Lucky Sparks. A full card waits; the player starts the next one with "Next card", which closes the full card's second side when no Moon Card was bought for it (the screen says so before the press).
- A purchase that waits (Ask to Buy, a slow payment). Every consumable is given once, by the store's transaction id, when the store confirms it: also when that happens while the app is closed. The game then shows "Your purchase arrived" with what was added.

## Before pasting, check on the submitted build

- [ ] The pasted text is at most 4,000 bytes (`npm run validate` says so when it is not) and holds no word of another product's own review note that has since changed.
- [ ] The tap path plays as written: six Pepper Skewers on the opening board, the fox's ticket asks for a Twin Skewer and pays 12, the hedgehog's for a Glazed Skewer and pays 29, the first coins come within about 15 s (spec 8.3 gate 1, decisions M18 and M42). If the tuned values moved a price, correct the figure above.
- [ ] The first goal on the line is the Tea stall and its price is 120 (game.json `merge.costs.stallOpen[0]`, decision M23: a tuned value).
- [ ] "every 15 seconds", "up to 4 hours", "every 4 seconds", "eight steps", "up to 6 basic snacks", "4 more hours", "three Lucky Sparks" match game.json (`merge.minders` Q, `merge.away.capHours`, `merge.gear.interval`, the tier count, `merge.ads.gearRushGoods`, `merge.away.lateHoursHours`, `merge.festivalSparks`; scripts/content/night-store.json `_numbers`).
- [ ] The bottom-row button names ("Book", "Lanterns", "Season", "Shop"), the Shop's tab names ("Offers", "Stones", "For good") and the ad buttons' words match `src/ui/merge/strings.ts`.
- [ ] The gift bag's slots (three, four after lantern 14) match game.json `merge.gift.slots` and the lantern whose effect is `giftSlots`.
- [ ] The ad waiting times (5, 15, 20 and 10 minutes of play) match game.json `merge.ads` (`fillLineCooldown` 300, `gearRushCooldown` 900, `callDragonCooldown` 1200, `stonesCooldown` 600).
- [ ] The ad and purchase sentences match what the build does (game.json `monetization`: fourteen products, `interstitials` false, `showBanner` false; spec 5.7, decisions M13, M14, M46, docs/design/market-monetization.md and market-round2.md).
- [ ] The Moonstone figures match game.json `merge.shop`: `startStones` 10, `daily` 3, 4, 5, 6, 8, 10, 20, `lanternStones` 5, `seasonStones` 10, `freeStones` 2, `sealPay` 1.5 ("50 % more"), `welcomeSparks` 5, `welcomeAfterTickets` 12; and the Opening Night Pack's `contents` (250).
- [ ] The six packs are the ids of game.json `merge.products.packs`, smallest first, and their `value` (80, 260, 480, 1,050, 2,300, 6,500) and prices ($0.99 to $49.99) match `monetization.iap.products`; the Moon Pack ($2.99) is `merge.products.moonPack` and the Moon Card ($4.99) `merge.products.moonCard`; all eight are of kind `quoted` (consumable). The prices named above are the US prices set in the consoles.
- [ ] The Loyalty Card's figures match game.json `merge.shop`: `startAfterTickets` 30 ("after the 30th filled ticket"), `card.marks` `ticket` 1 and `gold` 3, `card.tiers` 30 rewards whose free sides add up to 100 Moonstones and 6 Lucky Sparks ("100 a card") and whose Moon sides add up to 1,200 Moonstones and 15 Lucky Sparks, at 10, 30, 60, 100, 150 and then every 60 marks up to 1,650.
- [ ] The Moon Pack's figures match game.json `merge.shop.moonPack`: `ticket` 1, `gold` 3 ("grows by 1 with each filled ticket (3 for the dragon's)"), `start` 200, `min` 300, `cap` 600 ("for sale from 300 and up to 600").
- [ ] "about 10 minutes" (30 filled tickets) and "about 125 filled tickets (about 40 minutes)" are the balance bot's figures at 2.0 s an action (docs/design/market-round2.md 3.1 and 4.1: 30 tickets that add nothing, then 100 Moonstones at 1.054 a ticket; 34 to 50 minutes); correct them after the first phone test.
- [ ] The Loyalty Card is where the notes say (a chip in the top bar, left of the gift bag; its line in Shop > Offers), the Moon Pack is the first card of Shop > Stones and the largest pack the last, and nothing shows any of the three by itself (docs/design/market-round2.md 5.0).
- [ ] A purchase that waits arrives with the notice "Your purchase arrived" (`src/ui/merge/strings.ts` `paid.receiptTitle`), and Restore brings back the six one-time purchases and no consumable (the run of docs/design/market-round2.md 7.1, recorded in `store/releases.json` `storeRuns`).
- [ ] Every product of `monetization.iap.products` has its entry in `store/console.json` (name of at most 30 characters, description of at most 45: `npm run validate` checks both), each review note there still matches the build (the Opening Night Pack's 250 and 5 and its twelfth ticket, Late Hours' 4 hours, the Master's Seal's 50 %, the Moon Card's 1,200 and 15, the Moon Pack's 200, 300 and 600), and each product's screenshot in `store/iap/` was taken on this build.
- [ ] The Shop shows each pouch's coins, each Spark pack's Sparks and each ad reward's Moonstone price before the tap, and what is paid is what was shown.
- [ ] The second season is still a rectangle and the third a moon gate (game.json `merge.seasons.table`); if the season table moved, correct the longer answer on seasons.
- [ ] Nothing in the build, the screenshots or this text names the other games except the first paragraph of the pasted notes (its last sentence names none).
