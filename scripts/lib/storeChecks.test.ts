/**
 * The checks of what a game hands to the stores (scripts/lib/storeChecks.ts; market-round2.md section
 * 6 and 7.1, 7.2): each rule clean and refused once on built data, then the files of the games that
 * have them (Lantern Row's console.json with the lengths and the exact console texts of section 6, its
 * listing against the word rules, every game's review notes and support address as validate says them).
 * What only a release refuses is one list (`releaseOnlyProblems`): its tests hold what is in it, and
 * that scripts/validate.ts sorts it with one line.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { GameConfigSchema, type IapProduct } from '../../src/config/schema';
import { CARD_BANNED, MOON_PACK_BANNED } from '../../src/ui/merge/strings.rules';
import { promotionalTextOf, type ReleasesFile } from './fingerprint';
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
  isoDayOf,
  latestDayAnywhere,
  listingNeverPrints,
  mergeSells,
  noCodesStep,
  paragraphsOf,
  releaseOnlyProblems,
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

  it('a picture that is not taken yet is one line naming the products, for the caller to warn with on an ordinary run and to refuse a release with', () => {
    expect(consolePicturesMissing(clean, () => true)).toEqual([]);
    expect(consolePicturesMissing(clean, (p) => p.endsWith('g_one.png'))).toEqual(['store/console.json: 1 App Review picture(s) not taken yet (one a product, attached in App Store Connect): g_two']);
    expect(consolePicturesMissing(null, () => false)).toEqual([]);
    // The picture asked for is the one place a product's picture has: games/<id>/store/iap/<productId>.png.
    const asked: string[] = [];
    consolePicturesMissing(clean, (p) => (asked.push(p), true));
    expect(asked).toEqual(['games/g/store/iap/g_one.png', 'games/g/store/iap/g_two.png']);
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

/** The day these checks are run on, for the store-build run's date: the lines of the built data are dated 2026-12-20. */
const TODAY = '2026-12-31';

describe('the store-build run of a game that sells by transaction id (7.1)', () => {
  const run = (store: 'apple' | 'google', version = '1.0.0') => ({ version, store, date: '2026-12-20', build: '1.0.0 (7)', by: 'A Person', notes: 'all nine points held' });
  const quoted = [product('g_pack', 'quoted'), product('g_seal')];

  it('a game that lists no such product needs no run', () => {
    expect(storeRunProblems({}, [product('g_seal'), product('g_gems', 'gems')], '1.0.0', TODAY)).toEqual([]);
    expect(storeRunProblems(null, [], '1.0.0', TODAY)).toEqual([]);
  });

  it('a game that lists one needs a line for the version on each store', () => {
    expect(storeRunProblems({ storeRuns: [run('apple'), run('google')] }, quoted, '1.0.0', TODAY)).toEqual([]);
    expect(storeRunProblems({ storeRuns: [] }, quoted, '1.0.0', TODAY)).toEqual([expect.stringMatching(/"storeRuns" has no line for version 1\.0\.0 on apple and on google: the game sells 1 product\(s\) granted by the store's transaction id \(g_pack\)/)]);
    expect(storeRunProblems(null, quoted, '1.0.0', TODAY)).toHaveLength(1);
    expect(storeRunProblems({ storeRuns: [run('apple')] }, quoted, '1.0.0', TODAY)).toEqual([expect.stringMatching(/has no line for version 1\.0\.0 on google:/)]);
    // Another version's run does not count; the first kind of the family is held the same way.
    expect(storeRunProblems({ storeRuns: [run('apple', '0.9.0'), run('google', '0.9.0')] }, quoted, '1.0.0', TODAY)).toEqual([expect.stringMatching(/on apple and on google/)]);
    expect(storeRunProblems({ storeRuns: [] }, [product('y_pack', 'hoursOfIncome')], '2.1.0', TODAY)).toEqual([expect.stringMatching(/version 2\.1\.0 on apple and on google/)]);
  });

  it('a line that cannot be read is said, and does not count', () => {
    const bad = { storeRuns: [{ ...run('apple'), by: '' }, { ...run('google'), date: 'soon' }, { ...run('google'), store: 'amazon' }] } as unknown as ReleasesFile;
    const out = storeRunProblems(bad, quoted, '1.0.0', TODAY);
    expect(out).toEqual([
      'store/releases.json storeRuns[0]: no "by" (who did the run)',
      'store/releases.json storeRuns[1]: "date" is not a date (ISO, the day of the run)',
      'store/releases.json storeRuns[2]: "store" is not "apple" or "google"',
      expect.stringMatching(/has no line for version 1\.0\.0 on apple and on google/),
    ]);
    expect(storeRunProblems({ storeRuns: 'none' } as unknown as ReleasesFile, [], '1.0.0', TODAY)).toEqual([expect.stringMatching(/"storeRuns" must be a list/)]);
  });

  it('a line dated after today is refused and does not count: a line says what was done', () => {
    const dated = (date: string) => ({ storeRuns: [{ ...run('apple'), date }, { ...run('google'), date }] });
    // The day itself and any day before it count; the day after does not.
    expect(storeRunProblems(dated('2026-12-20'), quoted, '1.0.0', '2026-12-20')).toEqual([]);
    expect(storeRunProblems(dated('2026-12-19'), quoted, '1.0.0', '2026-12-20')).toEqual([]);
    expect(storeRunProblems(dated('2026-12-21'), quoted, '1.0.0', '2026-12-20')).toEqual([
      'store/releases.json storeRuns[0]: "date" 2026-12-21 is after today (2026-12-20): a line is written the day the run was done, never ahead of it',
      'store/releases.json storeRuns[1]: "date" 2026-12-21 is after today (2026-12-20): a line is written the day the run was done, never ahead of it',
      expect.stringMatching(/has no line for version 1\.0\.0 on apple and on google/),
    ]);
    expect(storeRunProblems(dated('2099-01-01'), quoted, '1.0.0', TODAY)).toHaveLength(3);
    // One store's line ahead of the day: that store's run is the one that is missing.
    expect(storeRunProblems({ storeRuns: [run('apple'), { ...run('google'), date: '2027-01-01' }] }, quoted, '1.0.0', TODAY)).toEqual([expect.stringMatching(/storeRuns\[1\]: "date" 2027-01-01 is after today \(2026-12-31\)/), expect.stringMatching(/has no line for version 1\.0\.0 on google:/)]);
    // A full ISO time counts by its day, as the person who did the run wrote it.
    expect(storeRunProblems(dated('2026-12-20T21:40:00+13:00'), quoted, '1.0.0', '2026-12-20')).toEqual([]);
    expect(storeRunProblems(dated('2026-12-21T00:10:00+13:00'), quoted, '1.0.0', '2026-12-20')).toHaveLength(3);
    // A line that is refused is refused for a game that needs no run too (every line of the list is read).
    expect(storeRunProblems(dated('2099-01-01'), [product('g_seal')], '1.0.0', TODAY)).toHaveLength(2);
  });

  it('the date is an ISO day: a date two readers read as two days, or a day no calendar has, is no date', () => {
    expect(isoDayOf('2026-12-09')).toBe('2026-12-09');
    expect(isoDayOf(' 2026-12-09 ')).toBe('2026-12-09');
    expect(isoDayOf('2026-12-09T18:30:00Z')).toBe('2026-12-09');
    expect(isoDayOf('2028-02-29')).toBe('2028-02-29');
    for (const bad of ['12/31/2030', '31.12.2026', '2026-12-9', '20261209', 'December 9, 2026', '2026-02-30', '2026-13-01', '2026-12-09Tsoon', '2026-12-09 18:30', 'soon', '']) expect(isoDayOf(bad), bad).toBeNull();
    const line = (date: unknown) => ({ storeRuns: [{ ...run('apple'), date }] }) as unknown as ReleasesFile;
    for (const bad of ['12/31/2030', '2026-02-30', 20261220, null]) {
      expect(storeRunProblems(line(bad), quoted, '1.0.0', TODAY), String(bad)).toEqual(['store/releases.json storeRuns[0]: "date" is not a date (ISO, the day of the run)', expect.stringMatching(/on apple and on google/)]);
    }
    // The caller's own day is held to the same form: a day the check cannot compare with is a fault of the caller.
    expect(() => storeRunProblems({ storeRuns: [] }, quoted, '1.0.0', '12/31/2026')).toThrow(/today must be an ISO day/);
    expect(() => storeRunProblems({ storeRuns: [] }, quoted, '1.0.0', '2026-12-31T10:00:00Z')).toThrow(/today must be an ISO day/);
  });

  it('today is the latest day it is anywhere: a run done this evening far east of the machine is not ahead of it', () => {
    // 9 December, 09:00 UTC: it is 23:00 of the 9th fourteen hours ahead; an hour later the 10th has begun there.
    expect(latestDayAnywhere(Date.UTC(2026, 11, 9, 9, 0))).toBe('2026-12-09');
    expect(latestDayAnywhere(Date.UTC(2026, 11, 9, 10, 0))).toBe('2026-12-10');
    expect(latestDayAnywhere(Date.UTC(2026, 11, 31, 23, 59))).toBe('2027-01-01');
    expect(isoDayOf(latestDayAnywhere(Date.UTC(2026, 11, 9, 9, 0)))).toBe('2026-12-09');
  });
});

describe('the support address', () => {
  it('a game that sells needs one, and not a placeholder; a game that sells nothing is not asked', () => {
    expect(supportProblems({}, [])).toEqual([]);
    expect(supportProblems({ supportUrl: 'https://help.smallstudio.games/purchases' }, [product('g_one')])).toEqual([]);
    expect(supportProblems({}, [product('g_one'), product('g_two')])).toEqual([expect.stringMatching(/^no store\.supportUrl: the game sells 2 product\(s\)/)]);
    expect(supportProblems({ supportUrl: 'https://example.com/help' }, [product('g_one')])).toEqual([expect.stringMatching(/is a placeholder/)]);
    expect(isPlaceholderAddress('https://www.example.org')).toBe(true);
    expect(isPlaceholderAddress('https://examplegames.com/help')).toBe(false);
  });

  it('it is an https address on a real host: not a mail address, not http, not this machine, not a name kept for tests', () => {
    const of = (supportUrl: string) => supportProblems({ supportUrl }, [product('g_one')]);
    for (const good of ['https://smallstudio.games', 'https://smallstudio.games/help?game=1#purchases', 'https://help.smallstudio.co.uk:8443/x', ' https://smallstudio.games/help ', 'https://xn--bcher-kva.de/hilfe', 'https://example-games.com/help', 'https://examples.com']) expect(of(good), good).toEqual([]);
    // A mail address is no page, whoever it belongs to.
    expect(of('mailto:help@smallstudio.games')).toEqual([expect.stringMatching(/^store\.supportUrl mailto:help@smallstudio\.games is a mail address: .* the stores ask for a web page \(https\)/)]);
    expect(of('mailto:help@example.com')).toEqual([expect.stringMatching(/is a placeholder/)]);
    expect(of('mailto:help@example.com?subject=Help')).toEqual([expect.stringMatching(/is a placeholder/)]);
    // Not https.
    expect(of('http://smallstudio.games/help')).toEqual([expect.stringMatching(/^store\.supportUrl http:\/\/smallstudio\.games\/help is not an https address/)]);
    expect(of('ftp://smallstudio.games/help')).toEqual([expect.stringMatching(/is not an https address/)]);
    expect(of('smallstudio.games/help')).toEqual([expect.stringMatching(/is not an address/)]);
    expect(of('tel:+15550100')).toEqual([expect.stringMatching(/is not an https address/)]);
    // This machine, an address in numbers, a name without a dot.
    expect(of('https://localhost/help')).toEqual([expect.stringMatching(/is on no real host \(this machine\)/)]);
    expect(of('https://localhost:8302/help')).toEqual([expect.stringMatching(/is on no real host \(this machine\)/)]);
    expect(of('https://LOCALHOST./help')).toEqual([expect.stringMatching(/this machine/)]);
    expect(of('https://help.localhost/x')).toEqual([expect.stringMatching(/this machine/)]);
    expect(of('http://localhost:8302')).toEqual([expect.stringMatching(/is not an https address/)]);
    expect(of('https://127.0.0.1/help')).toEqual([expect.stringMatching(/an address in numbers, not a name/)]);
    expect(of('https://2130706433/help')).toEqual([expect.stringMatching(/an address in numbers/)]);
    expect(of('https://[::1]/help')).toEqual([expect.stringMatching(/an address in numbers/)]);
    expect(of('https://intranet/help')).toEqual([expect.stringMatching(/a name without a dot/)]);
    // The names kept for tests and examples (RFC 2606, 6761, 6762): no buyer reaches them.
    for (const ending of ['test', 'invalid', 'example', 'local']) expect(of(`https://studio.${ending}/help`), ending).toEqual([expect.stringMatching(new RegExp(`is on no real host \\("\\.${ending}" is kept for tests and examples\\)`))]);
    // example.* under any ending, with or without a name before it; a real host whose name only begins like it is one.
    for (const placeholder of ['https://example.com', 'https://example.org/help', 'https://www.example.net/a?b', 'https://example.io/help', 'https://EXAMPLE.com/help', 'http://example.com/help', 'https://user@example.com/help', 'https://example.com:8443/help']) {
      expect(of(placeholder), placeholder).toEqual([expect.stringMatching(/is a placeholder: a game that sells needs a support address with real contact details$/)]);
    }
    expect(isPlaceholderAddress('https://example.com.smallstudio.games/help')).toBe(false);
    expect(isPlaceholderAddress('https://smallstudio.games/example.com')).toBe(false);
    expect(isPlaceholderAddress('mailto:help@smallstudio.games')).toBe(false);
    expect(isPlaceholderAddress('not an address')).toBe(false);
    // Each fault is one line, and a game that sells nothing is asked nothing whatever it holds.
    expect(of('http://localhost')).toHaveLength(1);
    expect(supportProblems({ supportUrl: 'mailto:help@example.com' }, [])).toEqual([]);
  });
});

describe('what an ordinary run warns with and a release refuses, in one list', () => {
  const quoted = [product('g_pack', 'quoted'), product('g_seal')];
  const file = { g_pack: entry('g', 'g_pack'), g_seal: entry('g', 'g_seal') };
  const notes = (body: string) => `# Notes\n\n---\n\n${body}\n\n---\n`;
  const run = (store: 'apple' | 'google') => ({ version: '1.0.0', store, date: '2026-12-20', build: '1.0.0 (7)', by: 'A Person', notes: '' });
  const ready = { store: { supportUrl: 'https://help.smallstudio.games/purchases' }, products: quoted, version: '1.0.0', releases: { storeRuns: [run('apple'), run('google')] }, consoleFile: file as unknown, reviewNotes: notes('What a reviewer must know.') as string | null, exists: () => true, today: TODAY };

  it('a game with its pictures, its notes, its support address and its runs has nothing against it', () => {
    expect(releaseOnlyProblems(ready)).toEqual([]);
    // A game that sells nothing and has none of the files is asked nothing.
    expect(releaseOnlyProblems({ store: {}, products: [], version: '1.0.0', releases: null, consoleFile: null, reviewNotes: null, exists: () => false, today: TODAY })).toEqual([]);
  });

  it('an App Review picture of a product that is not taken is in the list: a release is refused without it', () => {
    expect(releaseOnlyProblems({ ...ready, exists: (p) => p !== 'games/g/store/iap/g_seal.png' })).toEqual(['store/console.json: 1 App Review picture(s) not taken yet (one a product, attached in App Store Connect): g_seal']);
    expect(releaseOnlyProblems({ ...ready, exists: () => false })).toEqual([expect.stringMatching(/2 App Review picture\(s\) not taken yet .*: g_pack, g_seal$/)]);
    // Only a file that is there counts: the path is the product's own, whatever else the folder holds.
    expect(releaseOnlyProblems({ ...ready, exists: (p) => p === 'games/g/store/iap/g_pack.png' })).toEqual([expect.stringMatching(/1 App Review picture\(s\) not taken yet .*: g_seal$/)]);
  });

  it('each of the other three is in the same list, and each fault is said once', () => {
    expect(releaseOnlyProblems({ ...ready, reviewNotes: notes('a'.repeat(4001)) })).toEqual([expect.stringMatching(/are 4001 bytes/)]);
    expect(releaseOnlyProblems({ ...ready, store: {} })).toEqual([expect.stringMatching(/^no store\.supportUrl/)]);
    expect(releaseOnlyProblems({ ...ready, store: { supportUrl: 'mailto:help@smallstudio.games' } })).toEqual([expect.stringMatching(/is a mail address/)]);
    expect(releaseOnlyProblems({ ...ready, releases: { storeRuns: [run('apple')] } })).toEqual([expect.stringMatching(/has no line for version 1\.0\.0 on google:/)]);
    expect(releaseOnlyProblems({ ...ready, today: '2026-12-19' })).toEqual([expect.stringMatching(/storeRuns\[0\]: "date" 2026-12-20 is after today \(2026-12-19\)/), expect.stringMatching(/storeRuns\[1\]: "date" 2026-12-20 is after today/), expect.stringMatching(/on apple and on google/)]);
    // All four at once: the pictures first, then the notes, the address and the run.
    expect(releaseOnlyProblems({ ...ready, exists: () => false, reviewNotes: 'no rules', store: { supportUrl: 'http://localhost:8302' }, releases: null })).toEqual([
      expect.stringMatching(/App Review picture\(s\) not taken yet/),
      expect.stringMatching(/has no two rules/),
      expect.stringMatching(/is not an https address/),
      expect.stringMatching(/"storeRuns" has no line for version 1\.0\.0 on apple and on google/),
    ]);
  });

  it('scripts/validate.ts sorts the whole list with one line (a warning on an ordinary run, an error at a release) and calls none of the four by itself', () => {
    const src = fs.readFileSync(path.join(ROOT, 'scripts', 'validate.ts'), 'utf8');
    expect(src.match(/\(release \? problems : warnings\)\s*\.push\(\s*\.\.\.releaseOnlyProblems\(/g)).toHaveLength(1);
    expect(src.match(/\breleaseOnlyProblems\(/g)).toHaveLength(1);
    for (const fn of ['consolePicturesMissing', 'reviewNotesProblems', 'supportProblems', 'storeRunProblems']) expect(src, fn).not.toMatch(new RegExp(`\\b${fn}\\b`));
    // The day it gives is the latest day anywhere, taken when the script runs.
    expect(src).toMatch(/today: latestDayAnywhere\(Date\.now\(\)\)/);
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

  it('a paragraph holds a name in the plural too, and in any letter case', () => {
    expect(say('Moon Packs are yours to open, and free.')).toEqual([expect.stringMatching(/says "yours" in a text about the Moon Pack/)]);
    expect(say('THE MOON PACK IS YOURS. OPEN IT FREE.')).toEqual([expect.stringMatching(/says "YOURS" in a text about the Moon Pack/)]);
    expect(say('A moon pack you have earned.')).toEqual([expect.stringMatching(/says "earned" in a text about the Moon Pack/)]);
    expect(say("The Moon Packs' counts are saved.")).toEqual([expect.stringMatching(/says "saved" in a text about the Moon Pack/)]);
    expect(say('Loyalty Cards end with the season: hurry.')).toEqual([expect.stringMatching(/says "end" in a text about the Loyalty Card or the Moon Card/)]);
    expect(say('Moon Cards are a monthly subscription.')).toEqual([expect.stringMatching(/in a text about the Loyalty Card or the Moon Card/)]);
    expect(say('EVERY LOYALTY CARD ENDS ON SUNDAY.')).toEqual([expect.stringMatching(/says "ENDS" in a text about the Loyalty Card or the Moon Card/)]);
    expect(say('A moon card is a membership.')).toEqual([expect.stringMatching(/says "member/)]);
    // The name over a line break or a hyphen is the name; the control: the singular as it was.
    expect(say('Here is the Moon\nPack: claim it.')).toEqual([expect.stringMatching(/says "claim" in a text about the Moon Pack/)]);
    expect(say('A Moon-Pack you have won.')).toEqual([expect.stringMatching(/says "won" in a text about the Moon Pack/)]);
    expect(say('The Loyalty-Card expires.')).toEqual([expect.stringMatching(/says "expires" in a text about the Loyalty Card or the Moon Card/)]);
    expect(say('The Moon Pack is yours to open, and free.')).toEqual([expect.stringMatching(/says "yours" in a text about the Moon Pack/)]);
    expect(say('The Loyalty Card ends with the season.')).toEqual([expect.stringMatching(/in a text about the Loyalty Card or the Moon Card/)]);
    // The other texts are held the same way.
    expect(wordRuleProblems({ description: 'Fine.', otherTexts: { 'promotional text': 'NEW: MOON PACKS, FREE WITH EVERY TICKET.' }, ...ids })).toEqual([expect.stringMatching(/^the listing's promotional text .* says "FREE" in a text about the Moon Pack/)]);
    // A text that holds none of the names is held to neither list, plural words or not.
    expect(say('Packs of snacks are yours; cards are earned each season.')).toEqual([]);
    expect(say('Under the moon, pack your snacks; a loyal card player claims a free season.')).toEqual([]);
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

  it('beside the names in the plural or in another letter case: the same three', () => {
    expect(listingNeverPrints('Moon Packs fill in 3 days and Loyalty Cards in 14 days.', 200)).toEqual([expect.stringContaining('a length of time beside the Loyalty Card or the Moon Pack ("3 days")')]);
    expect(listingNeverPrints('Loyalty Cards take about 8 hours each.')).toEqual([expect.stringContaining('("8 hours")')]);
    expect(listingNeverPrints('MOON CARDS LAST 14 DAYS.')).toEqual([expect.stringContaining('("14 DAYS")')]);
    expect(listingNeverPrints('Moon Packs: the first one starts with 200 in it.', 200)).toEqual([expect.stringContaining("the first Moon Pack's own count (\"200\")")]);
    expect(listingNeverPrints('the moon pack starts at 200.', 200)).toEqual([expect.stringContaining("the first Moon Pack's own count (\"200\")")]);
    expect(listingNeverPrints('Moon Packs are free to earn.', 200)).toEqual([expect.stringContaining('"free" or "earn" beside the Moon Pack or the Moon side ("free")')]);
    expect(listingNeverPrints('EARN BOTH MOON SIDES.')).toEqual([expect.stringContaining('("EARN")')]);
    expect(listingNeverPrints('Moon Cards are free.')).toEqual([expect.stringContaining('("free")')]);
    // The control: the singular as it was.
    expect(listingNeverPrints('The Moon Pack fills in 3 days.', 200)).toEqual([expect.stringContaining('("3 days")')]);
  });

  it('a price in words is a price: a figure with the money\'s name, or one unit of it', () => {
    const refused: [string, string][] = [
      ['The Wagonload costs 49.99 dollars.', '49.99 dollars'],
      ['Only 5 dollars.', '5 dollars'],
      ['Yours for 1 dollar.', '1 dollar'],
      ['From 0,99 euros.', '0,99 euros'],
      ['For 99 cents.', '99 cents'],
      ['It costs 99 Cents today.', '99 Cents'],
      ['The Wagonload gives twice as many Moonstones a dollar.', 'a dollar'],
      ['More Moonstones per euro.', 'per euro'],
      ['Worth every cent.', 'every cent'],
      ['Not one dollar more.', 'one dollar'],
      ['Forty-nine dollars and no more.', 'dollars'],
      ['It costs ninety-nine cents.', 'cents'],
      ['Priced in euros.', 'euros'],
    ];
    for (const [text, found] of refused) expect(listingNeverPrints(text, 200), text).toEqual([expect.stringContaining(`the listing prints a price in words ("${found}") in paragraph 1`)]);
    // A figure, a sign and a code were refused before and still are; "per cent" is a percentage, said once.
    expect(listingNeverPrints('Only $4.99.')).toEqual([expect.stringContaining('the listing prints a price ("$4")')]);
    expect(listingNeverPrints('Only 4.99 USD.')).toEqual([expect.stringContaining('the listing prints a price ("USD")')]);
    expect(listingNeverPrints('Sixty per cent more.')).toEqual([expect.stringContaining('the listing prints a percentage ("per cent")')]);
    // Words that only look like money: the game's own numbers and its own coins.
    for (const fine of ['Sell 200 snacks for coins.', 'A century of lanterns, 3 centimetres apart.', 'The recent orders, 5 of them.', 'Coins open new stalls.']) expect(listingNeverPrints(fine, 200), fine).toEqual([]);
  });

  it('a rate in words ("twice", "double") is refused in a text that names a pack, by the word or by a sold pack\'s title', () => {
    const packNames = ['Wagonload of Moonstones', 'Cartful of Moonstones'];
    const rate = (found: string) => [expect.stringContaining(`the listing prints a rate in words beside a pack ("${found}")`)];
    expect(listingNeverPrints('The largest pack holds twice as many.')).toEqual(rate('twice'));
    expect(listingNeverPrints('Six packs. The last one holds double.')).toEqual(rate('double'));
    expect(listingNeverPrints('SIX PACKS: THE BIG ONE DOUBLES YOUR MOONSTONES.')).toEqual(rate('DOUBLES'));
    expect(listingNeverPrints('The Moon Pack is doubled this week.')).toEqual(rate('doubled'));
    expect(listingNeverPrints('The Opening Night Pack: doubling what a pack holds.')).toEqual(rate('doubling'));
    expect(listingNeverPrints('Six packs: the last holds three times the first.')).toEqual(rate('three times'));
    expect(listingNeverPrints('A pack that triples your Moonstones.')).toEqual(rate('triples'));
    expect(listingNeverPrints('The big pack: thrice the small one.')).toEqual(rate('thrice'));
    // A sold pack by its title, without the word, in any letter case and over a line break.
    expect(listingNeverPrints('The Wagonload of Moonstones holds twice the Cartful.', 200, { packNames })).toEqual(rate('twice'));
    expect(listingNeverPrints('A WAGONLOAD OF\nMOONSTONES: DOUBLE.', 200, { packNames })).toEqual(rate('DOUBLE'));
    expect(listingNeverPrints('The Wagonload of Moonstones holds twice the Cartful.', 200)).toEqual([]);
    expect(listingNeverPrints('The Wagonload of Moonstones holds twice the Cartful.', 200, { packNames: ['', '  '] })).toEqual([]);
    // Without a pack in the text the words are the game's own: the dragon's ticket pays double, as the listing says.
    expect(listingNeverPrints('Now and then a paper dragon comes down the street with a gold ticket that pays double.', 200, { packNames })).toEqual([]);
    expect(listingNeverPrints('Look in twice a day.', 200, { packNames })).toEqual([]);
    expect(listingNeverPrints('Look in three times a day, or a few times.', 200, { packNames })).toEqual([]);
    // "Half as much again" is what a purchase that lasts does (section 6 gives the sentence), also beside a pack.
    expect(listingNeverPrints("The Master's Seal makes every snack worth half as much again. The Opening Night Pack is sold once.", 200, { packNames })).toEqual([]);
    // A title is matched whole: a snack that is packed, or a longer word, names no pack.
    expect(listingNeverPrints('Packed stalls pay double; a backpack of snacks, twice.', 200, { packNames })).toEqual([]);
  });

  it('the listing\'s other texts are each one more paragraph: what the description may not print, they may not either', () => {
    const others = (otherTexts: Record<string, string | undefined>, description = 'Fine.') => listingNeverPrints(description, 200, { otherTexts, packNames: ['Wagonload of Moonstones'] });
    expect(others({ subtitle: 'Merge snacks, fill each order', 'short description': undefined, 'promotional text': '', 'release notes': 'The Moon Pack grows as you fill tickets.' })).toEqual([]);
    expect(others({ 'promotional text': 'The Wagonload: +60 % more Moonstones.' })).toEqual(['the listing prints a percentage ("0 %") in its promotional text ("The Wagonload: +60 % more Moonstones."): a listing never does (market-round2.md section 6)']);
    expect(others({ 'promotional text': 'Now $49.99.' })).toEqual([expect.stringContaining('the listing prints a price ("$4") in its promotional text ("Now $49.99.")')]);
    expect(others({ subtitle: 'The best value on the street' })).toEqual([expect.stringContaining('the listing prints a rate ("best value") in its subtitle (')]);
    expect(others({ 'short description': 'A pass to the night market.' })).toEqual([expect.stringContaining('the listing prints "pass" ("pass") in its short description (')]);
    expect(others({ 'release notes': 'New: the Moon Pack fills in about 3 days.' })).toEqual([expect.stringContaining('a length of time beside the Loyalty Card or the Moon Pack ("3 days") in its release notes (')]);
    expect(others({ 'release notes': 'New: the Moon Pack. The first one holds 200.' })).toEqual([expect.stringContaining("the first Moon Pack's own count (\"200\") in its release notes (")]);
    expect(others({ 'release notes': 'New: the Moon Card, free to earn.' })).toEqual([expect.stringContaining('"free" or "earn" beside the Moon Pack or the Moon side ("free") in its release notes (')]);
    expect(others({ 'promotional text': 'The Wagonload of Moonstones holds double.' })).toEqual([expect.stringContaining('a rate in words beside a pack ("double") in its promotional text (')]);
    expect(others({ 'promotional text': 'Your game syncs.' })).toEqual([expect.stringContaining('a word of backup or sync ("syncs") in its promotional text (')]);
    // The description's paragraphs come first, then the other texts in the order given.
    expect(others({ subtitle: 'Only $1', 'release notes': 'A VIP evening.' }, 'Fine.\n\nCustomers leave tips.')).toEqual([
      expect.stringContaining('"tips" ("tips") in paragraph 2 ('),
      expect.stringContaining('a price ("$1") in its subtitle ('),
      expect.stringContaining('"VIP" ("VIP") in its release notes ('),
    ]);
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

  it('a game that sells a product granted by transaction id is told, under the table, that no code may be issued for it; another game is told nothing', () => {
    expect(noCodesStep([])).toEqual([]);
    expect(noCodesStep([product('a', 'unlock'), product('b', 'gems'), product('c', 'starterPack')])).toEqual([]);
    const two = noCodesStep([product('a', 'quoted'), product('b', 'unlock'), product('c', 'hoursOfIncome')]);
    expect(two.join(' ').replace(/\s+/g, ' ')).toBe(
      "- Both consoles: no offer code, no promo code and no other purchase begun outside the game's own Buy for the 2 products granted by transaction id (the table's store type says which). " +
        'The game gives such a product only against the request its own Buy made on that device: one that reaches the account any other way is not given, and whoever redeemed the code holds nothing.',
    );
    expect(noCodesStep([product('a', 'quoted')]).join(' ')).toMatch(/for\s+the 1 product granted by transaction id/);
    // One step of the list: a first line that begins the item, the others under it; no line over the notes' width.
    expect(two[0]).toMatch(/^- /);
    for (const line of two.slice(1)) expect(line).toMatch(/^ {2}\S/);
    for (const line of two) expect(line.length).toBeLessThanOrEqual(116);
  });

  it('the games\' own products: only the game that sells by transaction id gets the step, for its eight', () => {
    for (const id of games.listGames()) {
      const cfg = GameConfigSchema.parse(games.readGameJson(id));
      const granted = cfg.monetization.iap.products.filter((p) => p.kind === 'quoted' || p.kind === 'hoursOfIncome');
      const step = noCodesStep(cfg.monetization.iap.products);
      expect(step.length > 0, id).toBe(granted.length > 0);
      if (granted.length) expect(step.join(' ').replace(/\s+/g, ' '), id).toContain(`for the ${granted.length} products granted by transaction id`);
    }
    const night = GameConfigSchema.parse(games.readGameJson('night-market'));
    expect(noCodesStep(night.monetization.iap.products)[1]).toMatch(/^ {2}the 8 products granted by transaction id/);
    // The step is printed by sync under the product table (scripts/sync.ts), indented as the list's other steps.
    expect(fs.readFileSync(path.join(ROOT, 'scripts', 'sync.ts'), 'utf8')).toContain('...noCodesStep(products).map((line) => `   ${line}`),');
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
    // As validate asks it: with the listing's four other texts and the sold packs by their names.
    const releases = readJson(path.join(games.gameDir('night-market'), 'store', 'releases.json')) as ReleasesFile;
    const rawStore = ((games.readGameJson('night-market') as { store?: { promotionalText?: string } }).store ?? {}) as { promotionalText?: string };
    const otherTexts = { subtitle: cfg.store.subtitle, 'short description': cfg.store.shortDescription, 'promotional text': promotionalTextOf(cfg, rawStore), 'release notes': releases.releaseNotes?.[cfg.app.version] };
    for (const [name, text] of Object.entries(otherTexts)) expect(text, name).toBeTruthy();
    const packNames = cfg.monetization.iap.products.filter((p) => sells?.packs.includes(p.id)).flatMap((p) => [p.title, file[p.id]?.name ?? '']);
    expect(packNames).toHaveLength(12);
    expect(packNames).toContain('Wagonload of Moonstones');
    expect(wordRuleProblems({ description: cfg.store.description, otherTexts, console: file, products: cfg.monetization.iap.products, moonPackId: sells?.moonPackId ?? '', moonCardId: sells?.moonCardId ?? '' })).toEqual([]);
    expect(listingNeverPrints(cfg.store.description, sells?.moonPackStart, { otherTexts, packNames })).toEqual([]);
    // The checks read these texts: the same listing with one line of each kind in its promotional text is refused.
    const withPromo = (line: string) => listingNeverPrints(cfg.store.description, sells?.moonPackStart, { otherTexts: { ...otherTexts, 'promotional text': `${otherTexts['promotional text']} ${line}` }, packNames });
    expect(withPromo('Now +60 % more.')).toEqual([expect.stringContaining('a percentage ("0 %") in its promotional text')]);
    expect(withPromo('The Wagonload of Moonstones holds twice as many.')).toEqual([expect.stringContaining('a rate in words beside a pack ("twice") in its promotional text')]);
    expect(withPromo('Moon Packs fill in 3 days.')).toEqual([expect.stringContaining('a length of time beside the Loyalty Card or the Moon Pack ("3 days") in its promotional text')]);
    // The listing's own "pays double" stands in a paragraph that names no pack, and "half as much again" beside one.
    expect(paragraphsOf(cfg.store.description).filter((p) => /\bdouble\b/.test(p))).toEqual([expect.stringMatching(/a gold ticket that pays double\.$/)]);
    expect(paragraphsOf(cfg.store.description).filter((p) => /half as much again/.test(p))).toEqual([expect.stringMatching(/The Opening Night Pack, sold once/)]);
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
    expect(storeRunProblems(releases, cfg.monetization.iap.products, cfg.app.version, TODAY)).toEqual([expect.stringMatching(/has no line for version 1\.0\.0 on apple and on google: the game sells 8 product\(s\) granted by the store's transaction id/)]);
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
      const runs = storeRunProblems(fs.existsSync(releasesFile) ? (readJson(releasesFile) as ReleasesFile) : null, cfg.monetization.iap.products, cfg.app.version, TODAY);
      const granted = cfg.monetization.iap.products.filter((p) => p.kind === 'quoted' || p.kind === 'hoursOfIncome');
      if (!granted.length) expect(runs, id).toEqual([]);
    }
  });

  it('every game: what only a release refuses, read from its files as validate reads them on the day it runs', () => {
    const today = latestDayAnywhere(Date.now());
    const asked: string[] = [];
    for (const id of games.listGames()) {
      const cfg = GameConfigSchema.parse(games.readGameJson(id));
      const storeDir = path.join(games.gameDir(id), 'store');
      const consoleFile = fs.existsSync(path.join(storeDir, 'console.json')) ? readJson(path.join(storeDir, 'console.json')) : null;
      const out = releaseOnlyProblems({
        store: cfg.store,
        products: cfg.monetization.iap.products,
        version: cfg.app.version,
        releases: fs.existsSync(path.join(storeDir, 'releases.json')) ? (readJson(path.join(storeDir, 'releases.json')) as ReleasesFile) : null,
        consoleFile,
        reviewNotes: fs.existsSync(path.join(storeDir, 'REVIEW-NOTES.md')) ? fs.readFileSync(path.join(storeDir, 'REVIEW-NOTES.md'), 'utf8') : null,
        exists: (rel) => fs.existsSync(path.join(ROOT, rel)),
        today,
      });
      // A picture is asked of a game that has a console.json, one a product, at the product's own path; a game
      // without the file names none.
      const missing = consoleFile ? cfg.monetization.iap.products.filter((p) => !fs.existsSync(path.join(ROOT, consoleScreenshotPath(id, p.id)))) : [];
      const pictures = out.filter((m) => /App Review picture/.test(m));
      expect(pictures, id).toHaveLength(missing.length ? 1 : 0);
      if (missing.length) expect(pictures[0], id).toBe(`store/console.json: ${missing.length} App Review picture(s) not taken yet (one a product, attached in App Store Connect): ${missing.map((p) => p.id).join(', ')}`);
      if (consoleFile) asked.push(id);
      // No line of a game's own files is dated ahead of the day, and no game holds an address a store refuses.
      expect(out.filter((m) => /is after today|is not a date/.test(m)), id).toEqual([]);
      expect(out.filter((m) => /^store\.supportUrl /.test(m)), id).toEqual([]);
    }
    expect(asked).toContain('night-market');
  });
});
