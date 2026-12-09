/**
 * Regenerates everything derived from games/*: run it after adding or changing a game.
 *
 *   npm run sync
 *
 * Writes:
 *   eas.json                               build + submit profiles per game (env GAME=<id>)
 *   games/<id>/store/store.config.json     App Store listing for `eas metadata:push`
 *   games/<id>/store/play/en-US/*.txt      Google Play listing (fastlane `supply` layout), with
 *                                          changelogs/default.txt from store/releases.json
 *   games/<id>/store/RATING-NOTES.md       answers for the age-rating and data-safety forms,
 *                                          plus the console steps no tool can do
 *
 * Apple's promotional text comes from game.json `store.promotionalText`; release notes from
 * games/<id>/store/releases.json `releaseNotes[<app.version>]` (Apple gets them only once the game has
 * an earlier Apple submission there: a first version has no "What's New"). The App Review notes are
 * games/<id>/store/REVIEW-NOTES.md, written by hand and pasted into App Store Connect.
 *
 * A game may have games/<id>/store/console.json, written by hand: for each product the name, the
 * description and the review note to type into the stores' consoles, and its App Review picture
 * (docs/design/market-round2.md section 6; scripts/lib/storeChecks.ts holds its shape). For such a
 * game RATING-NOTES.md gains the table of every product: id, listed price, store type, and those
 * texts, with the console steps that go with them; for a game that sells a product its mode gives by
 * transaction id, one of them says that no offer code or promo code may be issued for such a product
 * (market-round2.md section 8; `noCodesStep`). Change the file, then run sync again (validate
 * compares the notes byte for byte).
 *
 * A game that sells random items (meta.chestsForSale) gets the disclosure line at the top of
 * both store descriptions (research/policy.md checklist 1).
 */
import fs from 'node:fs';
import path from 'node:path';
import { GameConfigSchema, type GameConfig } from '../src/config/schema';
import { isNonConsumable } from '../src/engine/meta';
import { promotionalTextOf, type ReleasesFile } from './lib/fingerprint';
import { consoleEntries, mergeSells, noCodesStep, storeTypeOf, type ConsoleFile } from './lib/storeChecks';

const games = require('./lib/games.js');
const build: Record<string, unknown> = {
  base: { node: '22.23.5', env: {} },
};
const submit: Record<string, unknown> = {};

/** The wording the UK ASA and the rating boards use for paid random items. */
export const RANDOM_ITEMS_LINE = 'In-game purchases (includes random items)';

function description(g: GameConfig): string {
  if (!g.meta.chestsForSale) return g.store.description;
  const text = `${RANDOM_ITEMS_LINE}\n\n${g.store.description}`;
  if (text.length > 4000) console.log(`  warn: ${g.id} description is over 4000 characters with the disclosure line; shorten it`);
  return text.slice(0, 4000);
}

const yes = (b: boolean) => (b ? 'Yes' : 'No');

/** games/<id>/store/releases.json, or an empty log. */
export function releasesOf(id: string): ReleasesFile {
  const f = path.join(games.gameDir(id), 'store', 'releases.json');
  return fs.existsSync(f) ? (JSON.parse(fs.readFileSync(f, 'utf8')) as ReleasesFile) : {};
}

/**
 * A merge game's gift boxes (game.json merge.gift, opaque to the shared schema): earned one every
 * `every` filled tickets, `slots` slots each; null for every other mode. The merge mode draws a cast
 * of cartoon animals in code (no `cast` block). Since docs/design/market-monetization.md its `shop`
 * block holds the premium currency's rules: `daily` (a daily gift: true when some row gives
 * something) and `spends` (the currency buys things in the game: coin pouches, Lucky Sparks, an ad's
 * reward). A game.json written before that has no `shop` block: both are then false.
 */
function mergeGift(g: GameConfig): { every: number; slots: number; lanternSlots: { n: number; slots: number } | null; daily: boolean; spends: boolean } | null {
  if (g.mode !== 'merge') return null;
  type Lantern = { n?: unknown; effect?: { type?: unknown; value?: unknown } };
  type Shop = { daily?: unknown; pouches?: unknown; sparks?: unknown };
  const m = (g as unknown as { merge?: { gift?: { every?: unknown; slots?: unknown }; lanterns?: unknown; shop?: Shop } }).merge ?? {};
  const gift = m.gift ?? {};
  // A lantern whose effect raises the slot count (decision M5: lantern 14 gives a fourth slot).
  const lanterns = (Array.isArray(m.lanterns) ? m.lanterns : []) as Lantern[];
  const more = lanterns.find((l) => l.effect?.type === 'giftSlots');
  const shop = m.shop ?? {};
  const rows = (Array.isArray(shop.daily) ? shop.daily : []) as { stones?: unknown; sparks?: unknown }[];
  return {
    every: Number(gift.every ?? 0),
    slots: Number(gift.slots ?? 0),
    lanternSlots: more ? { n: Number(more.n), slots: Number(more.effect?.value) } : null,
    daily: rows.some((r) => Number(r.stones ?? 0) > 0 || Number(r.sparks ?? 0) > 0),
    spends: (Array.isArray(shop.pouches) && shop.pouches.length > 0) || (Array.isArray(shop.sparks) && shop.sparks.length > 0),
  };
}

/**
 * A decree game (High Office, office-design.md 5, 7.3, 7.9; decisions D9 and D13): no chests, boxes,
 * missions or daily reward; about 48 editorial-cartoon busts of adults drawn in code (no `cast`
 * block); the basket worded exactly as D13 has it. The sensitivity editor's signed read is a
 * hand-written file beside this one (store/SENSITIVITY-READ.md, D9) that sync links to and never writes.
 */
function decreeGame(g: GameConfig): { read: string; readExists: boolean } | null {
  if (g.mode !== 'decree') return null;
  const read = `games/${g.id}/store/SENSITIVITY-READ.md`;
  return { read, readExists: fs.existsSync(path.join(games.ROOT, read)) };
}

/**
 * A salvage game (the scrapyard, yard-design.md 7.6 and 7.7, yard-stage1.md 10): no chests, boxes,
 * missions or daily reward; adults in safety gear drawn in code (the boss and the crew); its rating answers
 * wait for the stages that bring other players, ads and purchases, so they are written by hand as pending
 * between the hand-written markers and never claimed by sync.
 */
function salvageGame(g: GameConfig): boolean {
  return g.mode === 'salvage';
}

/** The markers of RATING-NOTES.md's hand-written block (a decree game only; sync never writes inside them). */
const HAND_BEGIN = '<!-- BEGIN hand-written answers: kept by npm run sync, edit only between these two lines -->';
const HAND_END = '<!-- END hand-written answers -->';

/** The hand-written block of a game's RATING-NOTES.md as it stands on disk (trimmed), or a placeholder line. */
function keptHandWritten(id: string): string {
  const file = path.join(games.gameDir(id), 'store', 'RATING-NOTES.md');
  const text = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const a = text.indexOf(HAND_BEGIN);
  const b = text.indexOf(HAND_END);
  if (a < 0 || b < a) return '_No hand-written answers yet._';
  return text.slice(a + HAND_BEGIN.length, b).trim() || '_No hand-written answers yet._';
}

/** games/<id>/store/console.json as its entries, or null for a game without the file (or one that cannot be read: validate reports that). */
export function consoleOf(id: string): ConsoleFile | null {
  const f = path.join(games.gameDir(id), 'store', 'console.json');
  if (!fs.existsSync(f)) return null;
  try {
    return consoleEntries(JSON.parse(fs.readFileSync(f, 'utf8')));
  } catch {
    return {};
  }
}

/** A small count in words, as the rating notes say it ("six packs"). */
const countWord = (n: number): string => ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'][n] ?? String(n);
/** A product kind as the rating notes print it (docs/design/market-round2.md 1.2). */
const kindWord = (kind: string): string => (kind === 'quoted' ? 'consumable, granted by transaction id' : kind);
/** A text inside a table cell: one line, no column break. */
const cell = (text: string | undefined): string => (text ?? '').replace(/\s*\n\s*/g, ' ').replace(/\|/g, '\\|').trim();

function ratingNotes(g: GameConfig, id: string = g.id): string {
  const m = g.meta;
  const gift = mergeGift(g);
  const decree = decreeGame(g);
  const salvage = salvageGame(g);
  const products = g.monetization.iap.products;
  const ads = g.monetization.ads;
  const sellsRandom = m.chestsForSale;
  const earnedChests = m.chests.length > 0;
  const kinds = [...new Set(products.map((p) => p.kind))];
  // docs/design/market-round2.md section 6: what a merge game's block says of its Loyalty Card, its Moon Pack and
  // its packs (read as the rules read it), and the consoles' texts of a game that has a console.json.
  const sells = g.mode === 'merge' ? mergeSells((g as unknown as { merge?: unknown }).merge, products) : null;
  const titleOf = (productId: string) => products.find((p) => p.id === productId)?.title ?? productId;
  const lasting = products.filter(isNonConsumable);
  const consoleFile = consoleOf(id);
  const purchasesRow = (() => {
    if (!products.length) return 'No';
    if (!sells || !sells.packs.length) return `Yes: ${products.length} products (${kinds.map(kindWord).join(', ')})`;
    // A merge game that names packs: what is sold, by what it is (the kinds stand in the product table).
    const named = new Set([...sells.packs, ...(sells.moonPackSold ? [sells.moonPackId] : []), ...(sells.moonCardSold ? [sells.moonCardId] : [])]);
    const others = products.filter((p) => !isNonConsumable(p) && !named.has(p.id)).length;
    const used = [
      `${countWord(sells.packs.length)} pack${sells.packs.length === 1 ? '' : 's'} of the premium currency`,
      ...(sells.moonPackSold ? [`the ${titleOf(sells.moonPackId)}`] : []),
      ...(sells.moonCardSold ? [`the ${titleOf(sells.moonCardId)}`] : []),
      ...(others ? [`${countWord(others)} other${others === 1 ? '' : 's'}`] : []),
    ];
    return `${products.length} products: ${used.join(', ')} (consumable)${lasting.length ? `; ${countWord(lasting.length)} that last for good` : ''}.`;
  })();
  const sellsCurrency = products.some((p) => p.kind === 'gems' || p.kind === 'starterPack') || (!!sells && (sells.packs.length > 0 || sells.moonPackSold || sells.moonCardSold));
  const cardRewards = sells && sells.cardRewards > 0 ? [...(sells.cardStones ? ['the premium currency'] : []), ...(sells.cardSparks ? ['Lucky Sparks'] : [])].join(' and ') : '';
  const timedDeals = m.deals.some((d) => d.durationHours);
  const gemPrices = m.dailyShop.offers.some((o) => o.gemCost > 0) || m.deals.some((d) => d.gemCost) || g.upgrades.some((u) => u.premium);
  const adFormats = ['rewarded (opt-in)', ...(ads.interstitials === false ? [] : ['interstitial']), ...(ads.showBanner ? ['banner'] : [])];
  const contentRating = { G: 'G (general audiences)', PG: 'PG (parental guidance)', T: 'T (teen)', MA: 'MA (mature)' }[ads.maxAdContentRating];
  const L: string[] = [];
  const h = (s: string) => L.push('', `## ${s}`, '');
  L.push(
    `# ${g.store.title}: rating and data-safety answers`,
    '',
    `Generated by \`npm run sync\` from games/${g.id}/game.json. Do not edit: change the config and re-run.`,
    'These are the answers this config implies. The consoles change their wording; read each question,',
    'and see docs/design/research/policy.md for the rules behind them. Not legal advice.',
  );

  h('What the game contains');
  L.push(
    `| | |`,
    `|---|---|`,
    `| Mode | ${g.mode} |`,
    `| Ads | Yes: Google AdMob, ${adFormats.join(', ')}. Highest ad content rating: ${contentRating} (monetization.ads.maxAdContentRating) |`,
    `| In-app purchases | ${purchasesRow} |`,
    `| Premium currency | ${sellsCurrency ? `Yes: ${g.strings.gemName}, sold for money${gemPrices || gift?.spends ? ' and spent in the game' : ''}; never expires` : 'Not sold'} |`,
    ...(gift
      ? [
          `| Random items (chests) | 1 kind: gift boxes (a paper bag of ${gift.slots} slots${gift.lanternSlots ? `, ${gift.lanternSlots.slots} after lantern ${gift.lanternSlots.n}` : ''}) with random contents, earned one every ${gift.every} filled tickets (merge.gift.every); the odds and the coin amount are shown before a box is opened |`,
          `| Random items SOLD (money or any currency) | No: gift boxes are only earned by filling tickets; no purchase and no ad gives one |`,
        ]
      : decree || salvage
      ? [
          `| Random items (chests) | None: no chests, boxes or random rewards of any kind |`,
          `| Random items SOLD (money or any currency) | No |`,
        ]
      : [
          `| Random items (chests) | ${earnedChests ? `${m.chests.length} kind(s), with odds shown` : 'None'} |`,
          `| Random items SOLD (money or ${g.strings.gemName}) | ${sellsRandom ? `**Yes** (meta.chestsForSale; switched off in ${m.chestSalesBlockedIn.join(', ')})` : 'No: chests are only earned (timer, missions, rewarded ads)'} |`,
        ]),
    `| Time-limited offers | ${timedDeals ? 'Yes, with real end times of 48 h or more that never return' : 'No'} |`,
    `| Daily rewards | ${gift ? (gift.daily ? 'Yes: a daily gift of the premium currency (merge.shop.daily), free, with no purchase' : 'No') : decree || salvage ? 'No' : 'Yes'} |`,
    // A merge game's Loyalty Card (merge.shop.card.tiers) and its Moon Pack (merge.products.moonPack, when it is sold).
    ...(sells && sells.cardRewards > 0
      ? [
          `| Loyalty Card | A free track moved by filled tickets: ${sells.cardRewards} fixed rewards of ${cardRewards}, one card at a time, nothing random, no end date.${
            sells.moonCardSold ? " A consumable adds a second fixed reward to each step of one card; that side closes when the player starts the next card, by the player's own press, never by a clock or a stock." : ''
          } |`,
        ]
      : []),
    ...(sells && sells.moonPackSold
      ? [`| ${titleOf(sells.moonPackId)} | A consumable at a fixed price for exactly the ${g.strings.gemName} its card shows (${sells.moonPackMin} to ${sells.moonPackCap}). It grows by play, stops at its cap, never empties or expires; nothing in it is random. |`]
      : []),
    `| Chat, user-generated content, web browsing, location | No |`,
    `| Simulated gambling (casino games) | No |`,
  );

  h('Audience (both stores)');
  L.push(
    '- Target age: **13 and over**. Google Play target audience: tick 13-15, 16-17 and 18+ only.',
    '- **Never** the Apple Kids Category or Google Play\'s Families / "Designed for Families" programme: the',
    '  game uses third-party ads and analytics, which those programmes exclude (policy.md 3).',
    ...(gift
      ? [
          '- The game draws a cast of rounded cartoon animals in code (fox, hedgehog, badger, otter, bat and owl',
          '  customers, animal minders, a paper dragon). Google names "youthful animation" among what can make an',
          '  app appeal to children (policy.md 3): it can count here. Keep "kids" and "for children" wording out',
          '  of the store text.',
          '- Decision M17: Play target 13+ and Apple 13+, as for the first two games. Play\'s question "could the',
          '  app unintentionally appeal to children" and the age band (policy.md checklist 7 and 8) are **the',
          '  owner\'s to answer before a submission**, for all three apps; nothing in the build depends on it.',
        ]
      : decree
      ? [
          '- The game draws people in code: about 48 editorial-cartoon busts of adults (officials, club',
          '  spokespeople, lobbyists, clerks) and six player faces; no children, school, soldier, police, clergy',
          '  or uniform (office-design.md 7.3). Keep "kids" and "for children" wording out of the store text.',
        ]
      : salvage
      ? [
          '- The game draws people in code: a yard boss and crew, adults in hard hats, hi-vis vests, gloves and',
          '  boots (a face shield when cutting, an aluminised apron at every pour); nobody hurt or unsafe; no',
          '  children (yard-design.md 11). Keep "kids" and "for children" wording out of the store text.',
        ]
      : Object.keys(g.cast).length
      ? [
          '- Store art and text: show adult characters, no "kids" or "for children" wording. Google rejects a',
          '  13+ listing with "youthful animation or young characters" (policy.md 3), so check the screenshots.',
        ]
      : [
          '- The game draws no people (no cast): machines and call-sign plates only. Keep "kids" and "for',
          '  children" wording out of the store text, and check the screenshots show no young characters.',
        ]),
    '- "Could the app unintentionally appeal to children?" (Play): answer honestly; cartoon art can count.',
  );

  if (decree) {
    h('Satire, and the basket (decisions D9, D13)');
    L.push(
      '- Political satire of office itself (vanity, red tape, committees, ribbon cuttings). Everything is invented:',
      '  the country, its places, clubs, newspapers and people; no real person, party, country, flag, movement or',
      '  event, and no real-world hot-button issue (office-design.md 7.8; the satire lint checks every text).',
      '- The basket, stated exactly (D13): a lobbyist offers a gift, and the player can accept it by signing. It',
      '  never pays the mayor money and never pleases a club; it adds gossip, and its favour costs the mayor.',
      '- Money (D13): no ad or purchase moves a mood or a poll point: those move only by papers you decide, and',
      '  none is offered from the call until election night ends.',
      `- The sensitivity editor's read: ${decree.read} (the engineers' reads under D9, unsigned by any person; written by hand, sync never writes it)${decree.readExists ? '.' : ': **not written yet**.'}`,
      '- D9: a read by the owner (or someone the owner names) before a submission is still required; nothing here',
      '  says a person signed what no person signed.',
    );
    // This game's own answers (the satire questions, the declarations, the territories) are written by hand
    // between the two markers below; sync keeps that block as it finds it and writes everything around it.
    L.push('', HAND_BEGIN, keptHandWritten(g.id), HAND_END);
  }
  if (salvage) {
    h('Pending: the rating answers wait for the stages that decide them (yard-design.md 7.7)');
    L.push(
      '- **Every answer in this file is PENDING.** They are this config\'s defaults, not decided answers: the listing, the',
      '  ads, the purchases and the online part (boards, other players\' yards, companies of up to 30) come in',
      '  later stages, and the design expects Apple 13+ and PEGI 3 to 7 / ESRB E once they exist (7.7). Nothing',
      '  here may be entered in a console before the hand-written block says it is decided.',
      '- Simulated money only (L4): the posted price board, the exchanges and the listing are simulations; no real',
      '  money goes into or out of a price, a share or another player; nothing reads as gambling or trading.',
      '- Typed text: none. Names a player sees are generated from curated lists (7.6); report and block come with',
      '  the online stage.',
    );
    L.push('', HAND_BEGIN, keptHandWritten(g.id), HAND_END);
  }

  h('App Store Connect: age rating questionnaire');
  L.push(
    '- Violence, horror, sexual content, profanity, drugs, alcohol, mature themes: None.',
    '- Medical or treatment information: None. Gambling and contests: None. Simulated gambling: None.',
    '- Unrestricted web access: No. User-generated content: No. Messaging or chat: No.',
    `- Advertising: **Yes**.`,
    `- Loot boxes / paid random items: **${sellsRandom ? 'Yes' : 'No'}**.`,
    `- Then set the age rating to **13+** by hand (override) in App Information.${sellsRandom ? ' With paid random items Apple shows 16+ in Australia and 18+ in Brazil; minors there cannot install it.' : ''}`,
    '- The Advertising and Loot Boxes answers are not in EAS metadata: enter them in the console (policy.md 7).',
  );

  h('Google Play: content rating (IARC questionnaire)');
  L.push(
    '- Category: Game. Violence, fear, sexuality, language, controlled substances, crude humour: No.',
    '- Simulated gambling: No. Users can interact or exchange content: No. Shares location: No.',
    `- Digital purchases: ${yes(products.length > 0)}.`,
    `- In-game purchases of random items (loot boxes): **${sellsRandom ? 'Yes' : 'No'}**.${sellsRandom ? ' Expect PEGI 16 in Europe.' : ''}`,
    `- App content page, Ads: **Contains ads: Yes**.`,
    // A merge game with a Loyalty Card or a Moon Pack: what the data says should the questionnaire ask about limited offers.
    ...(sells && (sells.cardRewards > 0 || sells.moonPackSold)
      ? [
          `- If the questionnaire asks about offers limited in time or in number: ${[
            ...(timedDeals ? [] : ['no offer has a clock or a stock']),
            ...(sells.welcomeSold ? ['one pack is sold once'] : []),
            ...(sells.cardRewards > 0 && sells.moonCardSold ? ["a card's second side closes when the player moves on"] : []),
          ].join('; ')}. The owner reads the question as the console words it.`,
        ]
      : []),
  );

  h('Data safety (Play) and App Privacy (App Store)');
  L.push(
    'From the SDKs every build of this app includes (src/services/sdks.ts). Check each SDK\'s current',
    'disclosure page before you submit; they change.',
    '',
    '| Data | Collected by | Purpose | Shared | Apple: linked / tracking |',
    '|---|---|---|---|---|',
    '| Device or other IDs (advertising ID, IDFA after the tracking prompt) | AdMob, Firebase | Advertising, analytics | Yes (AdMob) | Tracking only if the player allows it |',
    '| Approximate location (from the IP address) | AdMob | Advertising, fraud prevention | Yes (AdMob) | Not linked |',
    '| App interactions (screens, purchases made, ad views) | Firebase Analytics | Analytics | No | Not linked |',
    '| Crash logs and diagnostics | Firebase Crashlytics | App performance | No | Not linked |',
    `| Purchase history | RevenueCat${products.length ? '' : ' (no products configured yet)'} | App functionality | No | Linked (anonymous app user id) |`,
    '',
    '- Data encrypted in transit: Yes (all SDKs use HTTPS).',
    '- Players can ask for deletion: say how in the privacy policy (an email address is enough).',
    '- No account, name, email, contacts, photos or precise location are collected.',
    `- Privacy policy URL: ${privacyLine(g.store.privacyPolicyUrl)}.`,
    `- Ad consent: Google UMP form (EEA, UK, US states), then the iOS tracking prompt.`,
  );

  h('By hand, in the consoles (no tool does these)');
  L.push(
    '1. Answer both questionnaires above and set Apple\'s age rating to 13+.',
    '2. Fill in Play\'s target audience, ads declaration, data safety and app access ("no login needed").',
    `3. AdMob: create the app and ad units, set the app\'s max ad content rating to ${ads.maxAdContentRating} in the AdMob`,
    '   blocking controls too, paste the ids into monetization.ads and set forceTestAds false.',
    '4. Create every product id in App Store Connect, Play Console and RevenueCat, and attach the',
    '   in-app purchases to the first version you submit.',
    // A game with a console.json: every product with its store type and the texts to type (market-round2.md section 6).
    ...(consoleFile && products.length
      ? [
          `   The products, with what to type into the consoles (games/${id}/store/console.json, written by hand;`,
          '   `npm run validate` holds its lengths and that every product has its entry):',
          '',
          '   | Product id | Listed price | Store type | Console name | Console description | Review note |',
          '   |---|---|---|---|---|---|',
          ...products.map((p) => {
            const e = consoleFile[p.id];
            const type = storeTypeOf(p);
            return `   | \`${p.id}\` | ${cell(p.fallbackPrice)} | ${type.type} (${type.note}) | ${e ? cell(e.name) : '**no entry**'} | ${e ? cell(e.description) : '**no entry**'} | ${e?.reviewNote ? cell(e.reviewNote) : '(none)'} |`;
          }),
          '',
          '   - App Store Connect: choose each product\'s type as the table says. The name takes at most 30 characters',
          '     and the description at most 45; a review note goes into that product\'s own "Review Notes".',
          ...(lasting.length
            ? [
                `   - RevenueCat: mark the ${countWord(lasting.length)} Non-Consumable product${lasting.length === 1 ? '' : 's'} as non-consumable for Google Play. It consumes every other one-time`,
                '     product, so an unmarked one could be bought, and charged, a second time.',
              ]
            : []),
          '   - Play Console: multi-quantity checkout off for every product (several units in one checkout are one',
          '     transaction, and a consumable is given once a transaction).',
          // market-round2.md section 8: a consumable the mode gives by transaction id is given only against the request
          // its own Buy made, so nothing may put one on an account from outside the game (no line for a game without one).
          ...noCodesStep(products).map((line) => `   ${line}`),
          `   - One App Review screenshot a product, attached with it (games/${id}/store/iap/<productId>.png).`,
          '   - A product id can never be changed or reused once a console holds it, on either store.',
        ]
      : []),
    '5. Privacy policy page live at the URL above, listing AdMob, Firebase and RevenueCat.',
    ...(fs.existsSync(path.join(games.gameDir(g.id), 'store', 'REVIEW-NOTES.md'))
      ? [
          `   App Review: paste games/${g.id}/store/REVIEW-NOTES.md into "Notes" in App Store Connect (and the Play`,
          '   console\'s "App access" instructions), with a contact name, email and phone.',
        ]
      : []),
    ...(gift ? ['6. Answer Play\'s "could appeal to children" question and decide the age band (M17: the owner\'s).'] : []),
    ...(decree ? [`6. The owner (or someone the owner names) reads the game and ${decree.read} before submitting (D9).`] : []),
    ...(salvage ? ['6. Decide every pending answer above (the hand-written block) before the first submission.'] : []),
    ...(sellsRandom
      ? [
          '6. Paid random items: switch chest sales off for the storefronts in meta.chestSalesBlockedIn (the app',
          '   does this by store country), accept PEGI 16, and check the disclosure line sits at the top of',
          '   both descriptions (sync adds it).',
        ]
      : []),
    `${sellsRandom || gift || decree || salvage ? 7 : 6}. Release one game at a time from one account, each with its own art, sounds, numbers and`,
    '   listing text: both stores remove families of near-identical apps, and take related accounts with',
    '   them (policy.md 4). `npm run validate` catches shared tables and near-identical descriptions,',
    '   not shared art.',
  );
  return L.join('\n') + '\n';
}

/**
 * Every file sync writes for one game, as { path relative to the repo root: content }.
 * validate.ts compares these with what is on disk, so a stale listing cannot be uploaded.
 */
export function storeFiles(g: GameConfig, id: string = g.id): Record<string, string> {
  const s = g.store;
  const desc = description(g);
  const promoText = promotionalTextOf(g, ((games.readGameJson(id) as { store?: object }).store ?? {}) as { promotionalText?: string });
  const releases = releasesOf(id);
  const notes = releases.releaseNotes?.[g.app.version];
  const appleBefore = (releases.submissions ?? []).some((x) => x.store === 'apple');
  const storeDir = path.join('games', id, 'store');
  const appleInfo: Record<string, unknown> = {
    title: s.title,
    subtitle: s.subtitle,
    description: desc,
    keywords: s.keywords,
    promoText,
    releaseNotes: appleBefore ? notes : undefined,
    privacyPolicyUrl: s.privacyPolicyUrl,
    supportUrl: s.supportUrl,
    marketingUrl: s.marketingUrl,
  };
  const storeConfig = {
    configVersion: 0,
    apple: {
      categories: [[s.primaryCategory, ...s.subcategories.slice(0, 2)]],
      info: { [s.locale]: Object.fromEntries(Object.entries(appleInfo).filter(([, v]) => v !== undefined)) },
    },
  };
  const play = path.join(storeDir, 'play', s.locale);
  const changelog: Record<string, string> = notes ? { [path.join(play, 'changelogs', 'default.txt')]: notes + '\n' } : {};
  return {
    ...changelog,
    [path.join(storeDir, 'store.config.json')]: JSON.stringify(storeConfig, null, 2) + '\n',
    [path.join(play, 'title.txt')]: s.title + '\n',
    [path.join(play, 'short_description.txt')]: s.shortDescription + '\n',
    [path.join(play, 'full_description.txt')]: desc + '\n',
    [path.join(storeDir, 'RATING-NOTES.md')]: ratingNotes(g, id),
  };
}

/** The placeholder addresses (example.com, .org, .net) that `validate --release` refuses (store-0). */
export function isPlaceholderUrl(url: string): boolean {
  return /^https?:\/\/([^/]*\.)?example\.(com|org|net)(\/|:|$)/i.test(url);
}

/** The privacy policy line of RATING-NOTES.md: a placeholder is never printed as if it were the real address. */
export function privacyLine(url: string | undefined): string {
  if (!url) return '**missing**: both stores require one (store.privacyPolicyUrl)';
  if (isPlaceholderUrl(url)) return `${url} (**placeholder: replace before release** with this app's own policy page, set in store.privacyPolicyUrl)`;
  return url;
}

function main() {
  for (const id of games.listGames() as string[]) {
    const g = GameConfigSchema.parse(games.readGameJson(id));
    build[`${id}-dev`] = { extends: 'base', developmentClient: true, distribution: 'internal', env: { GAME: id } };
    build[`${id}-preview`] = { extends: 'base', distribution: 'internal', env: { GAME: id } };
    build[`${id}-production`] = { extends: 'base', autoIncrement: true, env: { GAME: id } };
    submit[`${id}-production`] = {
      ios: { metadataPath: `./games/${id}/store/store.config.json` },
      android: { track: 'internal', releaseStatus: 'draft' },
    };
    for (const [rel, content] of Object.entries(storeFiles(g, id))) {
      const abs = path.join(games.ROOT, rel);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, content);
    }
    console.log(`✔ ${id}${g.meta.chestsForSale ? '  (sells random items: disclosure line added)' : ''}`);
  }

  const eas = { cli: { version: '>= 16.0.0', appVersionSource: 'remote' }, build, submit };
  fs.writeFileSync(path.join(games.ROOT, 'eas.json'), JSON.stringify(eas, null, 2) + '\n');
  console.log('✔ eas.json');
}

if (require.main === module) main();
