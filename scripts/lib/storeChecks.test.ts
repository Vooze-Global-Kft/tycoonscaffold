/**
 * The checks of what a game hands to the stores (scripts/lib/storeChecks.ts; market-round2.md section
 * 6 and 7.1, 7.2): each rule clean and refused once on built data, then the files of the games that
 * have them (Lantern Row's console.json with the lengths and the exact console texts of section 6, its
 * listing against the word rules, every game's review notes and support address as validate says them).
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { GameConfigSchema, type IapProduct } from '../../src/config/schema';
import { CARD_BANNED, MOON_PACK_BANNED } from '../../src/ui/merge/strings.rules';
import type { ReleasesFile } from './fingerprint';
import {
  CONSOLE_DESCRIPTION_MAX,
  CONSOLE_NAME_MAX,
  LOYALTY_CARD_SYSTEM,
  MOON_PACK_SYSTEM,
  REVIEW_NOTES_MAX_BYTES,
  SAVED_ON_DEVICE,
  chars,
  consoleEntries,
  consolePicturesMissing,
  consoleProblems,
  consoleScreenshotPath,
  declaredSystemProblems,
  isPlaceholderAddress,
  listingNeverPrints,
  mergeSells,
  paragraphsOf,
  reviewNotesBody,
  reviewNotesProblems,
  storeRunProblems,
  storeTypeOf,
  supportProblems,
  wordRuleProblems,
  type ConsoleFile,
  type MergeSells,
} from './storeChecks';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const games = require('./games.js') as { ROOT: string; listGames: () => string[]; gameDir: (id: string) => string; readGameJson: (id: string) => unknown };
const ROOT = games.ROOT;

const product = (id: string, kind: IapProduct['kind'] = 'unlock', over: Partial<IapProduct> = {}): IapProduct => ({ id, title: id, kind, value: 1, fallbackPrice: '$0.99', highlight: false, ...over });
const entry = (gameId: string, id: string, over: Partial<ConsoleFile[string]> = {}) => ({ name: 'A fine name', description: 'What it is, in a few words.', screenshot: consoleScreenshotPath(gameId, id), ...over });

describe('console.json against the product list', () => {
  const products = [product('g_one'), product('g_two', 'quoted')];
  const clean = { g_one: entry('g', 'g_one'), g_two: entry('g', 'g_two', { reviewNote: 'Where it is and what it gives.' }) };

  it('a file with one entry a product, inside the lengths, is clean', () => {
    expect(consoleProblems(clean, products, 'g')).toEqual([]);
    expect(Object.keys(consoleEntries(clean))).toEqual(['g_one', 'g_two']);
    expect(consoleEntries(clean).g_one.reviewNote).toBeUndefined();
  });

  it('a product without an entry and an entry that names no product are each refused', () => {
    expect(consoleProblems({ g_one: clean.g_one }, products, 'g')).toEqual(['store/console.json has no entry for the product "g_two"']);
    expect(consoleProblems({ ...clean, g_three: entry('g', 'g_three') }, products, 'g')).toEqual(['store/console.json "g_three" names no product of monetization.iap.products']);
    // Not even a note: the file is entries only.
    expect(consoleProblems({ ...clean, _comment: 'a note' }, products, 'g')).toEqual(['store/console.json "_comment" names no product of monetization.iap.products']);
  });

  it('the lengths are the console\'s: a name of 2 to 30 characters, a description of at most 45', () => {
    const name30 = 'x'.repeat(CONSOLE_NAME_MAX);
    const desc45 = 'y'.repeat(CONSOLE_DESCRIPTION_MAX);
    expect(consoleProblems({ ...clean, g_one: entry('g', 'g_one', { name: name30, description: desc45 }) }, products, 'g')).toEqual([]);
    expect(consoleProblems({ ...clean, g_one: entry('g', 'g_one', { name: name30 + 'x' }) }, products, 'g')).toEqual([expect.stringMatching(/"g_one": the name is 31 characters \(App Store Connect takes 2 to 30\)/)]);
    expect(consoleProblems({ ...clean, g_one: entry('g', 'g_one', { name: 'x' }) }, products, 'g')).toEqual([expect.stringMatching(/the name is 1 characters/)]);
    expect(consoleProblems({ ...clean, g_one: entry('g', 'g_one', { description: desc45 + 'y' }) }, products, 'g')).toEqual([expect.stringMatching(/"g_one": the description is 46 characters \(App Store Connect takes 45\)/)]);
    // A letter with an accent or an emoji is one character, as a console counts it.
    expect(chars('é🙂')).toBe(2);
    expect(consoleProblems({ ...clean, g_one: entry('g', 'g_one', { description: '🙂'.repeat(45) }) }, products, 'g')).toEqual([]);
  });

  it('a missing name, description or screenshot, an empty review note, a stray field and a wrong shape are refused', () => {
    expect(consoleProblems({ ...clean, g_one: { description: 'x', screenshot: consoleScreenshotPath('g', 'g_one') } }, products, 'g')).toEqual(['store/console.json "g_one" has no "name"']);
    expect(consoleProblems({ ...clean, g_one: { name: 'A name', screenshot: consoleScreenshotPath('g', 'g_one') } }, products, 'g')).toEqual(['store/console.json "g_one" has no "description"']);
    expect(consoleProblems({ ...clean, g_one: { name: 'A name', description: 'x' } }, products, 'g')).toEqual([expect.stringMatching(/"screenshot" must be "games\/g\/store\/iap\/g_one\.png"/)]);
    expect(consoleProblems({ ...clean, g_one: entry('g', 'g_one', { screenshot: 'games/g/store/iap/g_two.png' }) }, products, 'g')).toEqual([expect.stringMatching(/"screenshot" must be/)]);
    expect(consoleProblems({ ...clean, g_one: entry('g', 'g_one', { reviewNote: '  ' }) }, products, 'g')).toEqual([expect.stringMatching(/"reviewNote" is empty/)]);
    expect(consoleProblems({ ...clean, g_one: entry('g', 'g_one', { reviewNote: 'n'.repeat(4001) }) }, products, 'g')).toEqual([expect.stringMatching(/the review note is 4001 characters/)]);
    expect(consoleProblems({ ...clean, g_one: { ...clean.g_one, reviewNotes: 'a typo' } }, products, 'g')).toEqual([expect.stringMatching(/has a field "reviewNotes" the file does not have/)]);
    expect(consoleProblems({ ...clean, g_one: entry('g', 'g_one', { name: ' A name' }) }, products, 'g')).toEqual([expect.stringMatching(/the name begins or ends with a space/)]);
    expect(consoleProblems({ ...clean, g_one: 'text' }, products, 'g')).toEqual([expect.stringMatching(/"g_one" must be an object/)]);
    expect(consoleProblems([], products, 'g')).toEqual([expect.stringMatching(/must be an object/)]);
    expect(consoleProblems(null, products, 'g')).toHaveLength(1);
  });

  it('a picture that is not taken yet is one line naming the products, for the caller to warn with', () => {
    expect(consolePicturesMissing(clean, () => true)).toEqual([]);
    expect(consolePicturesMissing(clean, (p) => p.endsWith('g_one.png'))).toEqual(['store/console.json: 1 App Review picture(s) not taken yet (one a product, attached in App Store Connect): g_two']);
    expect(consolePicturesMissing(null, () => false)).toEqual([]);
  });
});

describe('the app\'s review notes: at most 4,000 bytes between the two rules', () => {
  const notes = (body: string) => `# Notes\n\nPaste the text between the lines.\n\n---\n\n${body}\n---\n\n## Before pasting\n\n- [ ] a check\n\n---\n\nmore\n`;

  it('reads the text between the first two rules, trimmed', () => {
    expect(reviewNotesBody(notes('One line.\nAnother.\n'))).toBe('One line.\nAnother.');
    expect(reviewNotesBody('no rules here')).toBeNull();
    expect(reviewNotesBody('one rule\n---\nonly')).toBeNull();
  });

  it('4,000 bytes pass and 4,001 do not; bytes, not characters', () => {
    expect(REVIEW_NOTES_MAX_BYTES).toBe(4000);
    expect(reviewNotesProblems(notes('a'.repeat(4000)))).toEqual([]);
    expect(reviewNotesProblems(notes('a'.repeat(4001)))).toEqual([expect.stringMatching(/are 4001 bytes \(App Store Connect takes 4000\)/)]);
    // 2,001 two-byte letters are 2,001 characters and 4,002 bytes.
    expect(reviewNotesProblems(notes('é'.repeat(2001)))).toEqual([expect.stringMatching(/are 4002 bytes/)]);
    expect(reviewNotesProblems('no rules')).toEqual([expect.stringMatching(/has no two rules/)]);
  });
});

describe('the store-build run of a game that sells by transaction id (7.1)', () => {
  const run = (store: 'apple' | 'google', version = '1.0.0') => ({ version, store, date: '2026-12-20', build: '1.0.0 (7)', by: 'A Person', notes: 'all nine points held' });
  const quoted = [product('g_pack', 'quoted'), product('g_seal')];

  it('a game that lists no such product needs no run', () => {
    expect(storeRunProblems({}, [product('g_seal'), product('g_gems', 'gems')], '1.0.0')).toEqual([]);
    expect(storeRunProblems(null, [], '1.0.0')).toEqual([]);
  });

  it('a game that lists one needs a line for the version on each store', () => {
    expect(storeRunProblems({ storeRuns: [run('apple'), run('google')] }, quoted, '1.0.0')).toEqual([]);
    expect(storeRunProblems({ storeRuns: [] }, quoted, '1.0.0')).toEqual([expect.stringMatching(/"storeRuns" has no line for version 1\.0\.0 on apple and on google: the game sells 1 product\(s\) granted by the store's transaction id \(g_pack\)/)]);
    expect(storeRunProblems(null, quoted, '1.0.0')).toHaveLength(1);
    expect(storeRunProblems({ storeRuns: [run('apple')] }, quoted, '1.0.0')).toEqual([expect.stringMatching(/has no line for version 1\.0\.0 on google:/)]);
    // Another version's run does not count; the first kind of the family is held the same way.
    expect(storeRunProblems({ storeRuns: [run('apple', '0.9.0'), run('google', '0.9.0')] }, quoted, '1.0.0')).toEqual([expect.stringMatching(/on apple and on google/)]);
    expect(storeRunProblems({ storeRuns: [] }, [product('y_pack', 'hoursOfIncome')], '2.1.0')).toEqual([expect.stringMatching(/version 2\.1\.0 on apple and on google/)]);
  });

  it('a line that cannot be read is said, and does not count', () => {
    const bad = { storeRuns: [{ ...run('apple'), by: '' }, { ...run('google'), date: 'soon' }, { ...run('google'), store: 'amazon' }] } as unknown as ReleasesFile;
    const out = storeRunProblems(bad, quoted, '1.0.0');
    expect(out).toEqual([
      'store/releases.json storeRuns[0]: no "by" (who did the run)',
      'store/releases.json storeRuns[1]: "date" is not a date (ISO, the day of the run)',
      'store/releases.json storeRuns[2]: "store" is not "apple" or "google"',
      expect.stringMatching(/has no line for version 1\.0\.0 on apple and on google/),
    ]);
    expect(storeRunProblems({ storeRuns: 'none' } as unknown as ReleasesFile, [], '1.0.0')).toEqual([expect.stringMatching(/"storeRuns" must be a list/)]);
  });
});

describe('the support address', () => {
  it('a game that sells needs one, and not a placeholder; a game that sells nothing is not asked', () => {
    expect(supportProblems({}, [])).toEqual([]);
    expect(supportProblems({ supportUrl: 'https://studio.test/help' }, [product('g_one')])).toEqual([]);
    expect(supportProblems({}, [product('g_one'), product('g_two')])).toEqual([expect.stringMatching(/^no store\.supportUrl: the game sells 2 product\(s\)/)]);
    expect(supportProblems({ supportUrl: 'https://example.com/help' }, [product('g_one')])).toEqual([expect.stringMatching(/is a placeholder/)]);
    expect(isPlaceholderAddress('https://www.example.org')).toBe(true);
    expect(isPlaceholderAddress('https://examplegames.com/help')).toBe(false);
  });
});

describe('the merge block\'s card and Moon Pack, and what the fingerprint declares', () => {
  const night = games.readGameJson('night-market') as { merge: Record<string, unknown>; monetization: { iap: { products: IapProduct[] } } };
  const block = (over: { card?: unknown; moonPack?: unknown; products?: unknown }) => ({
    ...night.merge,
    products: { ...(night.merge.products as object), ...(over.products as object) },
    shop: { ...(night.merge.shop as object), ...(over.card !== undefined ? { card: over.card } : {}), ...(over.moonPack !== undefined ? { moonPack: over.moonPack } : {}) },
  });
  const tiers = [
    { at: 10, free: { stones: 2, sparks: 0 }, moon: { stones: 35, sparks: 0 } },
    { at: 30, free: { stones: 0, sparks: 1 }, moon: { stones: 45, sparks: 2 } },
  ];
  const sold = (...ids: string[]) => ids.map((id) => ({ id }));

  it('reads the block as the rules do: the schema\'s defaults for what a block does not say', () => {
    const off = mergeSells(block({ card: { tiers: [] }, products: { packs: [] } }), sold('night_awnings'));
    expect(off).toMatchObject({ cardRewards: 0, cardStones: false, cardSparks: false, moonPackSold: false, moonCardSold: false, packs: [], welcomeSold: false });
    const on = mergeSells(block({ card: { tiers }, moonPack: { min: 250, cap: 500 }, products: { packs: ['p_small', 'p_large', 'p_unsold'], moonPack: 'p_moon', moonCard: 'p_card', welcome: 'p_start' } }), sold('p_large', 'p_small', 'p_moon', 'p_card', 'p_start'));
    expect(on).toEqual({ cardRewards: 2, cardStones: true, cardSparks: true, moonPackId: 'p_moon', moonCardId: 'p_card', moonPackSold: true, moonCardSold: true, packs: ['p_small', 'p_large'], moonPackMin: 250, moonPackCap: 500, moonPackStart: 200, welcomeSold: true } satisfies MergeSells);
    // Not a merge block, or one the mode's schema refuses: nothing to say (the game-data lint reports the block).
    expect(mergeSells(undefined, [])).toBeNull();
    expect(mergeSells({ shop: { card: { tiers: [{ at: 10, clock: 5 }] } } }, [])).toBeNull();
  });

  it('"loyalty-card" is declared exactly when the card has rewards, "moon-pack" exactly when the Moon Pack is sold', () => {
    const none = mergeSells(block({ card: { tiers: [] } }), sold('night_awnings'));
    const both = mergeSells(block({ card: { tiers }, products: { moonPack: 'p_moon' } }), sold('p_moon'));
    expect(declaredSystemProblems(['chests'], none)).toEqual([]);
    expect(declaredSystemProblems(['chests', LOYALTY_CARD_SYSTEM, MOON_PACK_SYSTEM], both)).toEqual([]);
    expect(declaredSystemProblems(['chests'], both)).toEqual([
      'store/fingerprint.json meta_systems leaves out "loyalty-card" but merge.shop.card.tiers holds 2 reward(s)',
      'store/fingerprint.json meta_systems leaves out "moon-pack" but the Moon Pack ("p_moon", merge.products.moonPack) is among the sold products',
    ]);
    expect(declaredSystemProblems([LOYALTY_CARD_SYSTEM, MOON_PACK_SYSTEM], none)).toEqual([
      'store/fingerprint.json meta_systems lists "loyalty-card" but merge.shop.card.tiers is empty (no Loyalty Card)',
      'store/fingerprint.json meta_systems lists "moon-pack" but no product the merge block names as its Moon Pack is sold',
    ]);
    // A game of another mode has neither, whatever it declares.
    expect(declaredSystemProblems([MOON_PACK_SYSTEM], null)).toEqual([expect.stringMatching(/lists "moon-pack"/)]);
    expect(declaredSystemProblems(['missions'], null)).toEqual([]);
    // The card without the Moon Pack, and the other way round: each id by its own fact.
    const cardOnly = mergeSells(block({ card: { tiers } }), sold('night_awnings'));
    expect(declaredSystemProblems([LOYALTY_CARD_SYSTEM], cardOnly)).toEqual([]);
    expect(declaredSystemProblems([LOYALTY_CARD_SYSTEM, MOON_PACK_SYSTEM], cardOnly)).toEqual([expect.stringMatching(/lists "moon-pack"/)]);
  });
});

describe('the word rules over the store texts (7.2), with the screens\' own lists', () => {
  const ids = { moonPackId: 'g_moon_pack', moonCardId: 'g_moon_card' };
  const P1 = 'The Loyalty Card is part of the game and free: every ticket you fill marks it. The Moon Card is a purchase for one Loyalty Card.';
  const P2 = 'The Moon Pack is a purchase too: a pack of Moonstones that grows as you fill tickets. Until then what is in it is not yours.';
  const P3 = 'The game is saved on your device: Moonstones, the Moon Pack and the Loyalty Card do not move to a new phone.';
  const say = (description: string, consoleFile: ConsoleFile | null = null, products: IapProduct[] = []) => wordRuleProblems({ description, console: consoleFile, products, ...ids });

  it('the three paragraphs of the listing pass, with the one "not yours" and the one clause about the save', () => {
    expect(say(['Coins start again with each season; Moonstones stay, and are free to earn.', P1, P2, P3].join('\n\n'))).toEqual([]);
    expect(SAVED_ON_DEVICE.test(P3)).toBe(true);
    // The lists are the screens': the same two words fail there as here.
    expect(MOON_PACK_BANNED.test('Kept on your phone')).toBe(true);
    expect(CARD_BANNED.test('This card ends soon')).toBe(true);
  });

  it('a paragraph that names the Moon Pack is held to its list as a whole', () => {
    expect(say('Tickets are fun.\n\nYour Moon Pack grows as you play.')).toEqual([expect.stringMatching(/^the listing's paragraph 2 \("Your Moon Pack grows as you play\."\) says "Your" in a text about the Moon Pack/)]);
    for (const word of ['earned', 'saved', 'won', 'tips', 'claim', 'collect', 'free', 'open']) {
      expect(say(`The Moon Pack holds Moonstones; ${word} is a word it never uses.`), word).toEqual([expect.stringMatching(new RegExp(`says "${word}" in a text about the Moon Pack`))]);
    }
    // The clause about the save is taken out once and only as it is written; a second "your" is refused, and so is "not yours" twice.
    expect(say(`${P3} Your purchases stay.`)).toEqual([expect.stringMatching(/says "Your" in a text about the Moon Pack/)]);
    expect(say('Your game is saved on your device with the Moon Pack.')).toEqual([expect.stringMatching(/says "Your"/)]);
    expect(say(`${P2} It is not yours.`)).toEqual([expect.stringMatching(/says "yours" in a text about the Moon Pack/)]);
  });

  it('a paragraph that names the Loyalty Card or the Moon Card is held to the card\'s list', () => {
    for (const word of ['earned', 'missing', 'lost', 'season', 'battle', 'subscription', 'member', 'VIP', 'renews', 'expires', 'ends', 'days left', 'month']) {
      expect(say(`The Loyalty Card has rewards; ${word} is a word it never uses.`), word).toEqual([expect.stringMatching(new RegExp(`says "${word}" in a text about the Loyalty Card or the Moon Card`))]);
    }
    expect(say('The Moon Card lasts one season.')).toEqual([expect.stringMatching(/says "season"/)]);
    // "season" in a paragraph that names neither is the game's own word.
    expect(say('Each season ends with a Festival ticket.')).toEqual([]);
  });

  it('the console entries and the product rows of the Moon Pack and the Moon Card are held to the same lists; the other products are not', () => {
    const file: ConsoleFile = {
      g_moon_pack: { name: 'Moon Pack of Moonstones', description: 'Open it to collect your tips.', reviewNote: 'It is not a tip.', screenshot: 'x' },
      g_moon_card: { name: 'Moon Card for one Loyalty Card', description: 'A season of rewards.', reviewNote: 'It is not a subscription.', screenshot: 'x' },
      g_seal: { name: 'A Seal', description: 'Yours for good, free of any season.', screenshot: 'x' },
    };
    const out = say('Nothing here.', file, [product('g_moon_pack', 'quoted', { title: 'Moon Pack', description: 'Claim it.' }), product('g_moon_card', 'quoted', { title: 'Moon Card', description: 'Ends never.' }), product('g_seal', 'unlock', { description: 'Free and yours.' })]);
    expect(out).toEqual([
      expect.stringMatching(/^store\/console\.json "g_moon_pack" description says "Open" in a text about the Moon Pack/),
      expect.stringMatching(/^store\/console\.json "g_moon_pack" reviewNote says "tip" in a text about the Moon Pack/),
      expect.stringMatching(/^store\/console\.json "g_moon_card" description says "season" in a text about the Loyalty Card or the Moon Card/),
      expect.stringMatching(/^store\/console\.json "g_moon_card" reviewNote says "subscription"/),
      expect.stringMatching(/^the product "g_moon_pack" description says "Claim" in a text about the Moon Pack/),
      expect.stringMatching(/^the product "g_moon_card" description says "Ends"/),
    ]);
  });

  it('no text at all says "paid ticket", and none uses the two phrases that are another game\'s names', () => {
    expect(say('Every paid ticket counts.')).toEqual([expect.stringMatching(/says "paid ticket": no text of this game does/)]);
    expect(say('Buy the pass today.')).toEqual([expect.stringMatching(/says "the pass"/)]);
    expect(say('Fine.', { g_seal: { name: 'A Seal', description: 'A free tip jar.', screenshot: 'x' } })).toEqual([expect.stringMatching(/"g_seal" description says "free tip jar"/)]);
    expect(say('Every filled ticket counts.')).toEqual([]);
  });

  it('the listing\'s other texts are each read as one more paragraph', () => {
    const others = (otherTexts: Record<string, string | undefined>) => wordRuleProblems({ description: 'Fine.', otherTexts, ...ids });
    expect(others({ subtitle: 'Merge snacks, fill each order', 'promotional text': undefined, 'release notes': 'The Moon Pack grows as you fill tickets.' })).toEqual([]);
    expect(others({ 'short description': 'A paid ticket folds into a lantern.' })).toEqual([expect.stringMatching(/^the listing's short description \("A paid ticket folds into a lantern\."\) says "paid ticket"/)]);
    expect(others({ 'release notes': 'New: the Moon Pack, free with every ticket.' })).toEqual([expect.stringMatching(/^the listing's release notes .* says "free" in a text about the Moon Pack/)]);
    expect(others({ 'promotional text': 'The Loyalty Card: a new season of rewards.' })).toEqual([expect.stringMatching(/^the listing's promotional text .* says "season" in a text about the Loyalty Card or the Moon Card/)]);
  });
});

describe('what a listing never prints (section 6)', () => {
  it('a plain listing is clean', () => {
    expect(listingNeverPrints('Minders sell every 15 seconds, for up to 4 hours at a time. Look in a few times a day.\n\nThe Moon Pack is for sale from 300 and holds up to 600.', 200)).toEqual([]);
  });

  it('a percentage, a rate, a price and each word or phrase section 6 names are refused anywhere in the listing', () => {
    const refused: [string, string][] = [
      ['The Wagonload is +60 % more.', 'a percentage'],
      ['Sixty percent more.', 'a percentage'],
      ['The best value of all.', 'a rate'],
      ['Worth 2.5 times a pack.', 'a rate'],
      ['Only $4.99.', 'a price'],
      ['Customers leave tips.', '"tips"'],
      ['Nothing expires.', '"nothing expires"'],
      ['A pass for the street.', '"pass"'],
      ['Become a member.', '"member"'],
      ['A VIP evening.', '"VIP"'],
      ['Kept in a backup.', 'a word of backup or sync'],
      ['Your game syncs.', 'a word of backup or sync'],
      ['Stored in the cloud.', 'a word of backup or sync'],
    ];
    for (const [text, what] of refused) expect(listingNeverPrints(text), text).toEqual([expect.stringContaining(`the listing prints ${what} (`)]);
  });

  it('beside the Loyalty Card and the Moon Pack: no length of time, not the first Moon Pack\'s own count, and no "free" or "earn" beside the Moon Pack or the Moon side', () => {
    expect(listingNeverPrints('A full Loyalty Card takes about 8 hours.')).toEqual([expect.stringContaining('a length of time beside the Loyalty Card or the Moon Pack ("8 hours")')]);
    expect(listingNeverPrints('The Moon Pack fills in three days.')).toEqual([expect.stringContaining('("days")')]);
    expect(listingNeverPrints('The Moon Pack grows by about 180 an hour.')).toEqual([expect.stringContaining('("an hour")')]);
    expect(listingNeverPrints('A Loyalty Card lasts 14 days of play.')).toEqual([expect.stringContaining('("14 days")')]);
    // "a second reward" is the second of two, not a second of time.
    expect(listingNeverPrints('The Moon Card adds a second reward beside each of the card\'s 30.')).toEqual([]);
    expect(listingNeverPrints('The first Moon Pack comes with 200 in it.', 200)).toEqual([expect.stringContaining("the first Moon Pack's own count (\"200\")")]);
    // 1,200 is not 200, and without a Moon Pack in the paragraph the number is the game's own.
    expect(listingNeverPrints('The Moon Card adds 1,200 Moonstones.', 200)).toEqual([]);
    expect(listingNeverPrints('Sell 200 snacks.', 200)).toEqual([]);
    expect(listingNeverPrints('The Moon Pack is free to fill.')).toEqual([expect.stringContaining('"free" or "earn" beside the Moon Pack or the Moon side ("free")')]);
    expect(listingNeverPrints('Earn the Moon side as you play.')).toEqual([expect.stringContaining('("Earn")')]);
    // "free" in another sentence of the same paragraph says it of the Loyalty Card, as the listing does.
    expect(listingNeverPrints('The Loyalty Card is part of the game and free. The Moon Card is a purchase.')).toEqual([]);
  });
});

describe('the store type of a product, as the rating notes print it', () => {
  it('Non-Consumable for what lasts, Consumable for the rest; a mode-granted kind says how it is granted', () => {
    expect(storeTypeOf(product('a', 'unlock'))).toEqual({ type: 'Non-Consumable', note: 'unlock' });
    expect(storeTypeOf(product('a', 'starterPack'))).toEqual({ type: 'Non-Consumable', note: 'starterPack' });
    expect(storeTypeOf(product('a', 'gems'))).toEqual({ type: 'Consumable', note: 'gems' });
    expect(storeTypeOf(product('a', 'quoted'))).toEqual({ type: 'Consumable', note: 'quoted: consumable, granted by transaction id' });
    expect(storeTypeOf(product('a', 'hoursOfIncome'))).toEqual({ type: 'Consumable', note: 'hoursOfIncome: consumable, granted by transaction id' });
  });
});

// ---------------------------------------------------------------------------------------------
// the real files
// ---------------------------------------------------------------------------------------------

const readJson = (file: string): unknown => JSON.parse(fs.readFileSync(file, 'utf8'));
const withConsole = games.listGames().filter((id) => fs.existsSync(path.join(games.gameDir(id), 'store', 'console.json')));

describe('the games\' own files', () => {
  it('every console.json holds one entry a product of its game, inside the console\'s lengths', () => {
    expect(withConsole).toContain('night-market');
    for (const id of withConsole) {
      const cfg = GameConfigSchema.parse(games.readGameJson(id));
      const file = readJson(path.join(games.gameDir(id), 'store', 'console.json'));
      expect(consoleProblems(file, cfg.monetization.iap.products, id), id).toEqual([]);
      for (const [pid, e] of Object.entries(consoleEntries(file))) {
        expect(chars(e.name), `${id} ${pid} name`).toBeLessThanOrEqual(30);
        expect(chars(e.name), `${id} ${pid} name`).toBeGreaterThanOrEqual(2);
        expect(chars(e.description), `${id} ${pid} description`).toBeLessThanOrEqual(45);
      }
    }
  });

  it('Lantern Row: fourteen entries; a name is the product\'s title unless section 6 gives one; the eight texts of section 6 word for word', () => {
    const cfg = GameConfigSchema.parse(games.readGameJson('night-market'));
    const products = cfg.monetization.iap.products;
    const file = consoleEntries(readJson(path.join(games.gameDir('night-market'), 'store', 'console.json')));
    expect(Object.keys(file)).toEqual(products.map((p) => p.id));
    expect(products).toHaveLength(14);
    const named: Record<string, string> = { night_moon_card: 'Moon Card for one Loyalty Card', night_moon_pack: 'Moon Pack of Moonstones', night_stones_6500: 'Wagonload of Moonstones' };
    const described: Record<string, string> = {
      night_awnings: 'Blue silk awnings on every stall. Looks only.',
      night_late_hours: 'Your minders keep the stalls 4 more hours.',
      night_quiet_evening: 'Every ad reward at once, with no video.',
      night_masters_seal: 'Every snack is worth half as much again.',
      night_owl_bundle: 'The four purchases that last, in one.',
      night_moon_card: 'A second reward for each reward of one card.',
      night_moon_pack: 'A pack of 300 to 600 Moonstones, as shown.',
      night_stones_6500: 'A wagonload: 6,500 Moonstones.',
    };
    for (const p of products) {
      expect(file[p.id].name, p.id).toBe(named[p.id] ?? p.title);
      // The five that were over 45 characters and the three new ones as section 6 gives them; the others the product's own.
      expect(file[p.id].description, p.id).toBe(described[p.id] ?? p.description);
    }
    // What explains one product is that product's own note, so every product has one (the app's notes say so): the six
    // that last say what they do (it stood in the app's notes before), and every consumable, the three new products
    // above all, tells the reviewer where the product is and that nothing is random or timed.
    expect(Object.keys(file).filter((id) => file[id].reviewNote)).toEqual(products.map((p) => p.id));
    for (const p of products) expect(file[p.id].reviewNote, p.id).toMatch(p.kind === 'quoted' ? /^Consumable/ : /^Non-consumable/);
    for (const id of ['night_stones_80', 'night_stones_260', 'night_stones_480', 'night_stones_1050', 'night_stones_2300', 'night_stones_6500', 'night_moon_pack', 'night_moon_card']) {
      const note = file[id].reviewNote ?? '';
      expect(note, id).toMatch(/^Consumable/);
      expect(note, id).toMatch(/Where: tap /);
      expect(note, id).toMatch(/Nothing (in it )?is random/);
      expect(note, id).toMatch(/no clock/);
      expect(note, id).toMatch(/does not come back after a reinstall|do not come back after a reinstall/);
      expect(note, id).not.toMatch(/\bstep(s)?\b/i);
    }
    // The two that play fills say when they appear, and the Moon Pack that a reviewer may not reach it.
    expect(file.night_moon_pack.reviewNote).toMatch(/after the 30th filled ticket/);
    expect(file.night_moon_pack.reviewNote).toMatch(/A reviewer may therefore not reach the purchase/);
    expect(file.night_moon_card.reviewNote).toMatch(/after the 30th filled order ticket/);
    expect(file.night_moon_card.reviewNote).toMatch(/no duration/);
  });

  it('Lantern Row: the listing holds the three paragraphs of section 6 after the Moonstones paragraph, and the store texts pass the word rules', () => {
    const cfg = GameConfigSchema.parse(games.readGameJson('night-market'));
    const paragraphs = paragraphsOf(cfg.store.description);
    const at = paragraphs.findIndex((p) => p.includes('They are also sold in six packs.'));
    expect(at).toBeGreaterThan(0);
    expect(paragraphs.slice(at + 1, at + 4)).toEqual([
      "The Loyalty Card is part of the game and free: every ticket you fill marks it, and its 30 rewards are Moonstones and Lucky Sparks. It has no clock: a full card waits until you start the next one. The Moon Card is a purchase for one Loyalty Card: it adds a second reward beside each of that card's 30, those you have already reached included.",
      'The Moon Pack is a purchase too: a pack of Moonstones that grows as you fill tickets, for sale from 300 and holding up to 600. Its card shows the exact count, and that count is what you buy; until then what is in it is not yours.',
      'The game is saved on your device: Moonstones, the Moon Pack and the Loyalty Card do not move to a new phone. The purchases that last for good can be restored.',
    ]);
    expect(paragraphs[at + 4]).toMatch(/^Four purchases last for good:/);
    expect(paragraphs).toHaveLength(at + 5);
    const sells = mergeSells((cfg as unknown as { merge: unknown }).merge, cfg.monetization.iap.products);
    expect(sells).toMatchObject({ cardRewards: 30, cardStones: true, cardSparks: true, moonPackId: 'night_moon_pack', moonCardId: 'night_moon_card', moonPackSold: true, moonCardSold: true, moonPackMin: 300, moonPackCap: 600, moonPackStart: 200, welcomeSold: true });
    expect(sells?.packs).toEqual(['night_stones_80', 'night_stones_260', 'night_stones_480', 'night_stones_1050', 'night_stones_2300', 'night_stones_6500']);
    const file = consoleEntries(readJson(path.join(games.gameDir('night-market'), 'store', 'console.json')));
    expect(wordRuleProblems({ description: cfg.store.description, console: file, products: cfg.monetization.iap.products, moonPackId: sells?.moonPackId ?? '', moonCardId: sells?.moonCardId ?? '' })).toEqual([]);
    expect(listingNeverPrints(cfg.store.description, sells?.moonPackStart)).toEqual([]);
    // The numbers the three paragraphs print are the block's own.
    expect(cfg.store.description).toContain(`its ${sells?.cardRewards} rewards`);
    expect(cfg.store.description).toContain(`for sale from ${sells?.moonPackMin} and holding up to ${sells?.moonPackCap}`);
    expect(cfg.store.description).toContain(`They are also sold in ${['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'][sells?.packs.length ?? 0]} packs.`);
    // What the fingerprint declares is what the data has.
    const declared = (readJson(path.join(games.gameDir('night-market'), 'store', 'fingerprint.json')) as { meta_systems: string[] }).meta_systems;
    expect(declaredSystemProblems(declared, sells)).toEqual([]);
    expect(declared).toEqual(expect.arrayContaining([LOYALTY_CARD_SYSTEM, MOON_PACK_SYSTEM]));
  });

  it('Lantern Row: the app\'s review notes fit the console\'s field, say what section 6 lists, and name no reward a "step" and no ticket "paid"', () => {
    const text = fs.readFileSync(path.join(games.gameDir('night-market'), 'store', 'REVIEW-NOTES.md'), 'utf8');
    expect(reviewNotesProblems(text)).toEqual([]);
    const body = reviewNotesBody(text) ?? '';
    expect(Buffer.byteLength(body, 'utf8')).toBeLessThanOrEqual(4000);
    for (const said of [
      /six packs \(\$0\.99 to \$49\.99\)/,
      /consumable/i,
      /last card of Shop > Stones/,
      /The Loyalty Card is free and part of play/,
      /after the 30th filled ticket \(about 10 minutes\)/,
      /not a loyalty programme/,
      /no end date/,
      /The Moon Card \(\$4\.99\) is a consumable for ONE Loyalty Card/,
      /not a subscription/,
      /a new card needs a new purchase/,
      /The Moon Pack \(\$2\.99\) is a consumable/,
      /for sale from 300 and up to 600/,
      /Shop > Stones, first card/,
      /not a tip/,
      /about 125 filled tickets \(about 40 minutes\)/,
      /guideline 2\.1/,
      /gives nothing until the store confirms it/,
      /saved on the device, with no account/,
      /100 a card/,
      /nothing opens it by itself/,
      /each filled ticket marks it, and its 30 rewards give fixed amounts of Moonstones and Lucky Sparks/,
      /those already reached included/,
      /grows by 1 with each filled ticket \(3 for the dragon's\)/,
      /shows the exact count before the purchase, and that count is what is given/,
      /then arrives with a notice/,
      /the one-time purchases restore/,
      /Moonstones, the Moon Pack and a Moon Card do not/,
    ]) expect(body, String(said)).toMatch(said);
    expect(text).not.toMatch(/\bpaid tickets?\b/i);
    // A reward of the card is a reward: "step" is said only of a snack's ladder, never in a sentence about a card.
    for (const sentence of text.split(/(?<=[.!?:;])\s+|\n+/)) if (/\bcards?\b/i.test(sentence)) expect(sentence).not.toMatch(/\bsteps?\b/i);
  });

  it('Lantern Row: releases.json holds an empty list of store runs, so a release is refused until the run of 7.1 is done on both stores', () => {
    const cfg = GameConfigSchema.parse(games.readGameJson('night-market'));
    const releases = readJson(path.join(games.gameDir('night-market'), 'store', 'releases.json')) as ReleasesFile;
    expect(releases.storeRuns).toEqual([]);
    expect(storeRunProblems(releases, cfg.monetization.iap.products, cfg.app.version)).toEqual([expect.stringMatching(/has no line for version 1\.0\.0 on apple and on google: the game sells 8 product\(s\) granted by the store's transaction id/)]);
  });

  it('every game: the checks validate runs for all of them read each game\'s files; only a game that sells by transaction id is asked for a store run', () => {
    for (const id of games.listGames()) {
      const cfg = GameConfigSchema.parse(games.readGameJson(id));
      const notes = path.join(games.gameDir(id), 'store', 'REVIEW-NOTES.md');
      const releasesFile = path.join(games.gameDir(id), 'store', 'releases.json');
      // Every REVIEW-NOTES.md has its two rules, so its length can be read (what it says of a game is that game's owner's).
      if (fs.existsSync(notes)) expect(reviewNotesBody(fs.readFileSync(notes, 'utf8')), id).not.toBeNull();
      const support = supportProblems(cfg.store, cfg.monetization.iap.products);
      expect(support.length, id).toBe(cfg.monetization.iap.products.length > 0 && !cfg.store.supportUrl ? 1 : 0);
      const runs = storeRunProblems(fs.existsSync(releasesFile) ? (readJson(releasesFile) as ReleasesFile) : null, cfg.monetization.iap.products, cfg.app.version);
      const granted = cfg.monetization.iap.products.filter((p) => p.kind === 'quoted' || p.kind === 'hoursOfIncome');
      if (!granted.length) expect(runs, id).toEqual([]);
    }
  });
});
