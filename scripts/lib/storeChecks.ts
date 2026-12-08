/**
 * Checks of what a game hands to the stores besides its listing (docs/design/market-round2.md
 * section 6 and 7.1), as pure functions: data in, messages out. `scripts/validate.ts` calls them and
 * decides which message is an error and which a warning; `scripts/sync.ts` reads the same facts for
 * the rating notes. No function here names a game, reads a file or knows a product id.
 *
 * - `consoleProblems`: games/<id>/store/console.json, the texts typed into the stores' consoles for
 *   each product (App Store Connect's limits: a display name of 2 to 30 characters, a description of
 *   at most 45), against the game's product list.
 * - `reviewNotesProblems`: the app's notes for App Review, the text between the first two rules of
 *   REVIEW-NOTES.md, at most 4,000 bytes (the console's field).
 * - `storeRunProblems`: the store-build run of 7.1, written by hand into releases.json `storeRuns`,
 *   for a game that sells a product its mode grants by transaction id.
 * - `supportProblems`: a game that sells needs a support address (`store.supportUrl`).
 * - `declaredSystemProblems`: fingerprint.json's `meta_systems` says `loyalty-card` and `moon-pack`
 *   exactly when the merge block has them.
 * - `wordRuleProblems` and `listingNeverPrints`: the word rules of 7.2 and section 6's list of what a
 *   listing never prints, over the console entries and the listing's paragraphs. The word lists are
 *   the screens' own (src/ui/merge/strings.rules.ts), imported, never copied.
 */
import type { IapProduct } from '../../src/config/schema';
import { MergeSchema } from '../../src/config/schema.merge';
import { isModeGranted, isNonConsumable } from '../../src/engine/meta';
import { ANYWHERE_BANNED, CARD_BANNED, MOON_PACK_BANNED, withoutNotYours } from '../../src/ui/merge/strings.rules';
import type { ReleasesFile } from './fingerprint';

// ---------------------------------------------------------------------------------------------
// console.json
// ---------------------------------------------------------------------------------------------

/** One product's texts for the consoles (games/<id>/store/console.json). */
export interface ConsoleEntry {
  /** The display name: 2 to 30 characters (App Store Connect; Play allows 55). */
  name: string;
  /** The description: at most 45 characters (App Store Connect; Play allows 200). */
  description: string;
  /** What a reviewer must know to find and understand this one product (App Store Connect: "Review Notes", at most 4,000 characters). */
  reviewNote?: string;
  /** The App Review screenshot of this product: games/<id>/store/iap/<productId>.png. */
  screenshot: string;
}
export type ConsoleFile = Record<string, ConsoleEntry>;

export const CONSOLE_NAME_MIN = 2;
export const CONSOLE_NAME_MAX = 30;
export const CONSOLE_DESCRIPTION_MAX = 45;
export const CONSOLE_REVIEW_NOTE_MAX = 4000;
const ENTRY_KEYS = ['name', 'description', 'reviewNote', 'screenshot'];

/** Characters as a console counts them (a letter with an accent or an emoji is one). */
export const chars = (s: string): number => [...s].length;

/** Where a product's review picture lives: `games/<id>/store/iap/<productId>.png`. */
export function consoleScreenshotPath(gameId: string, productId: string): string {
  return `games/${gameId}/store/iap/${productId}.png`;
}

/**
 * The faults of a console.json against the game's products: a product without an entry, an entry that
 * names no product, a name or a description outside the console's lengths, a missing or misplaced
 * screenshot path, a field the file does not have. Every one is an error for a game that has the file.
 */
export function consoleProblems(file: unknown, products: readonly Pick<IapProduct, 'id'>[], gameId: string): string[] {
  const out: string[] = [];
  if (!file || typeof file !== 'object' || Array.isArray(file)) return ['store/console.json must be an object { "<productId>": { "name", "description", "reviewNote"?, "screenshot" } }'];
  const entries = file as Record<string, unknown>;
  const ids = new Set(products.map((p) => p.id));
  for (const p of products) if (!(p.id in entries)) out.push(`store/console.json has no entry for the product "${p.id}"`);
  for (const [id, raw] of Object.entries(entries)) {
    const at = `store/console.json "${id}"`;
    if (!ids.has(id)) {
      out.push(`${at} names no product of monetization.iap.products`);
      continue;
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      out.push(`${at} must be an object { "name", "description", "reviewNote"?, "screenshot" }`);
      continue;
    }
    const e = raw as Record<string, unknown>;
    for (const k of Object.keys(e)) if (!ENTRY_KEYS.includes(k)) out.push(`${at} has a field "${k}" the file does not have (name, description, reviewNote, screenshot)`);
    if (typeof e.name !== 'string' || !e.name.trim()) out.push(`${at} has no "name"`);
    else {
      if (e.name !== e.name.trim()) out.push(`${at}: the name begins or ends with a space`);
      const n = chars(e.name);
      if (n < CONSOLE_NAME_MIN || n > CONSOLE_NAME_MAX) out.push(`${at}: the name is ${n} characters (App Store Connect takes ${CONSOLE_NAME_MIN} to ${CONSOLE_NAME_MAX}): "${e.name}"`);
    }
    if (typeof e.description !== 'string' || !e.description.trim()) out.push(`${at} has no "description"`);
    else {
      if (e.description !== e.description.trim()) out.push(`${at}: the description begins or ends with a space`);
      const n = chars(e.description);
      if (n > CONSOLE_DESCRIPTION_MAX) out.push(`${at}: the description is ${n} characters (App Store Connect takes ${CONSOLE_DESCRIPTION_MAX}): "${e.description}"`);
    }
    if (e.reviewNote !== undefined) {
      if (typeof e.reviewNote !== 'string' || !e.reviewNote.trim()) out.push(`${at}: "reviewNote" is empty (leave the field out for a product that needs none)`);
      else if (chars(e.reviewNote) > CONSOLE_REVIEW_NOTE_MAX) out.push(`${at}: the review note is ${chars(e.reviewNote)} characters (App Store Connect takes ${CONSOLE_REVIEW_NOTE_MAX})`);
    }
    const want = consoleScreenshotPath(gameId, id);
    if (e.screenshot !== want) out.push(`${at}: "screenshot" must be "${want}" (one App Review picture a product), not ${JSON.stringify(e.screenshot ?? null)}`);
  }
  return out;
}

/** The entries of a console.json that can be read as such (a faulty one is `consoleProblems`' to report). */
export function consoleEntries(file: unknown): ConsoleFile {
  const out: ConsoleFile = {};
  if (!file || typeof file !== 'object' || Array.isArray(file)) return out;
  for (const [id, raw] of Object.entries(file as Record<string, unknown>)) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const e = raw as Record<string, unknown>;
    out[id] = { name: typeof e.name === 'string' ? e.name : '', description: typeof e.description === 'string' ? e.description : '', ...(typeof e.reviewNote === 'string' ? { reviewNote: e.reviewNote } : {}), screenshot: typeof e.screenshot === 'string' ? e.screenshot : '' };
  }
  return out;
}

/**
 * The review pictures a console.json names that are not there yet. A warning, never an error: the
 * pictures are taken from the preview last, and the consoles ask for them only at a submission.
 */
export function consolePicturesMissing(file: unknown, exists: (repoPath: string) => boolean): string[] {
  const missing = Object.entries(consoleEntries(file)).filter(([, e]) => e.screenshot && !exists(e.screenshot));
  if (!missing.length) return [];
  return [`store/console.json: ${missing.length} App Review picture(s) not taken yet (one a product, attached in App Store Connect): ${missing.map(([id]) => id).join(', ')}`];
}

// ---------------------------------------------------------------------------------------------
// the app's review notes
// ---------------------------------------------------------------------------------------------

export const REVIEW_NOTES_MAX_BYTES = 4000;

/** The text between the first two rules (`---` on a line of its own) of a REVIEW-NOTES.md, trimmed: what is pasted into the console. Null when the file has no two rules. */
export function reviewNotesBody(markdown: string): string | null {
  const lines = markdown.split(/\r?\n/);
  const rules = lines.map((l, i) => (/^\s*-{3,}\s*$/.test(l) ? i : -1)).filter((i) => i >= 0);
  if (rules.length < 2) return null;
  return lines.slice(rules[0] + 1, rules[1]).join('\n').trim();
}

/** The app's notes for App Review hold at most 4,000 bytes (App Store Connect's field), counted as UTF-8. */
export function reviewNotesProblems(markdown: string): string[] {
  const body = reviewNotesBody(markdown);
  if (body === null) return ['store/REVIEW-NOTES.md has no two rules ("---" on a line of its own) around the text to paste: its length cannot be checked'];
  const bytes = Buffer.byteLength(body, 'utf8');
  return bytes > REVIEW_NOTES_MAX_BYTES ? [`store/REVIEW-NOTES.md: the notes between the two rules are ${bytes} bytes (App Store Connect takes ${REVIEW_NOTES_MAX_BYTES}): shorten them, or move what explains one product into that product's own review note`] : [];
}

// ---------------------------------------------------------------------------------------------
// the store-build run (7.1) and the support address
// ---------------------------------------------------------------------------------------------

export const STORES = ['apple', 'google'] as const;

/**
 * 7.1: a game that lists a product its mode grants by transaction id (`quoted`, `hoursOfIncome`) may
 * be submitted only when releases.json `storeRuns` holds, for the version, one line a store, written
 * by hand the day the run was done on a store build: { version, store, date, build, by, notes }.
 * Returns what is missing (and every line that cannot be read, for any game that has the list).
 */
export function storeRunProblems(releases: Pick<ReleasesFile, 'storeRuns'> | null | undefined, products: readonly IapProduct[], version: string): string[] {
  const out: string[] = [];
  const raw: unknown = releases?.storeRuns;
  if (raw !== undefined && !Array.isArray(raw)) out.push('store/releases.json: "storeRuns" must be a list of { version, store, date, build, by, notes }');
  const runs = Array.isArray(raw) ? (raw as unknown[]) : [];
  const good: { version: string; store: string }[] = [];
  runs.forEach((line, i) => {
    const r = (line && typeof line === 'object' ? line : {}) as Record<string, unknown>;
    const faults: string[] = [];
    if (typeof r.version !== 'string' || !r.version.trim()) faults.push('no "version"');
    if (!STORES.includes(r.store as (typeof STORES)[number])) faults.push('"store" is not "apple" or "google"');
    if (typeof r.date !== 'string' || !Number.isFinite(Date.parse(r.date))) faults.push('"date" is not a date (ISO, the day of the run)');
    if (typeof r.build !== 'string' || !r.build.trim()) faults.push('no "build" (the store build the run was done on)');
    if (typeof r.by !== 'string' || !r.by.trim()) faults.push('no "by" (who did the run)');
    if (typeof r.notes !== 'string') faults.push('no "notes"');
    if (faults.length) out.push(`store/releases.json storeRuns[${i}]: ${faults.join('; ')}`);
    else good.push({ version: r.version as string, store: r.store as string });
  });
  const granted = products.filter(isModeGranted);
  if (!granted.length) return out;
  const missing = STORES.filter((s) => !good.some((r) => r.version === version && r.store === s));
  if (missing.length) {
    out.push(
      `store/releases.json "storeRuns" has no line for version ${version} on ${missing.join(' and on ')}: the game sells ${granted.length} product(s) granted by the store's transaction id ` +
        `(${granted.slice(0, 3).map((p) => p.id).join(', ')}${granted.length > 3 ? ', ...' : ''}), a route that must be run on a store build of this version on each store before a submission (docs/design/market-round2.md 7.1)`,
    );
  }
  return out;
}

/** An address that is nobody's (example.com, .org, .net): never a real contact. */
export function isPlaceholderAddress(url: string): boolean {
  return /^https?:\/\/([^/]*\.)?example\.(com|org|net)(\/|:|$)/i.test(url);
}

/** A game that sells needs a support address with real contact details (Apple's Support URL; the game's "Help with a purchase"). */
export function supportProblems(store: { supportUrl?: string }, products: readonly Pick<IapProduct, 'id'>[]): string[] {
  if (!products.length) return [];
  const url = store.supportUrl?.trim();
  if (!url) return [`no store.supportUrl: the game sells ${products.length} product(s) and has no support address (App Store Connect asks for a Support URL with real contact details; a buyer needs somewhere to turn)`];
  if (isPlaceholderAddress(url)) return [`store.supportUrl ${url} is a placeholder: a game that sells needs a support address with real contact details`];
  return [];
}

// ---------------------------------------------------------------------------------------------
// what a merge game's block says it sells (the facts sync and validate both read)
// ---------------------------------------------------------------------------------------------

/** What the stores must be told about a merge game's Loyalty Card, Moon Pack and packs, read from its block as the rules read it. */
export interface MergeSells {
  /** The Loyalty Card's rewards (`merge.shop.card.tiers`); 0: the card is off. */
  cardRewards: number;
  /** Whether a reward of the card gives the premium currency, and Lucky Sparks. */
  cardStones: boolean;
  cardSparks: boolean;
  /** The ids the block names, and which of them are among the sold products. */
  moonPackId: string;
  moonCardId: string;
  moonPackSold: boolean;
  moonCardSold: boolean;
  /** The sold packs of `merge.products.packs`, in the block's order. */
  packs: string[];
  /** From how many of the premium currency the Moon Pack is for sale, how many it holds, and how many the first one of a game starts with. */
  moonPackMin: number;
  moonPackCap: number;
  moonPackStart: number;
  /** The starter pack (`merge.products.welcome`) is sold: one pack that is sold once. */
  welcomeSold: boolean;
}

/**
 * `MergeSells` of a game's opaque `merge` block and its product list; null for a block the mode's
 * schema does not parse (the game-data lint reports that) or for no block at all. Defaults are the
 * schema's, so a block written before the card existed reads as a game without one.
 */
export function mergeSells(mergeBlock: unknown, products: readonly Pick<IapProduct, 'id'>[]): MergeSells | null {
  if (!mergeBlock || typeof mergeBlock !== 'object') return null;
  const parsed = MergeSchema.safeParse(mergeBlock);
  if (!parsed.success) return null;
  const m = parsed.data;
  const sold = new Set(products.map((p) => p.id));
  const tiers = m.shop.card.tiers;
  return {
    cardRewards: tiers.length,
    cardStones: tiers.some((t) => t.free.stones > 0 || t.moon.stones > 0),
    cardSparks: tiers.some((t) => t.free.sparks > 0 || t.moon.sparks > 0),
    moonPackId: m.products.moonPack,
    moonCardId: m.products.moonCard,
    moonPackSold: sold.has(m.products.moonPack),
    moonCardSold: sold.has(m.products.moonCard),
    packs: m.products.packs.filter((id) => sold.has(id)),
    moonPackMin: m.shop.moonPack.min,
    moonPackCap: m.shop.moonPack.cap,
    moonPackStart: m.shop.moonPack.start,
    welcomeSold: sold.has(m.products.welcome),
  };
}

/** The two meta systems of market-round2.md that the data can confirm, as fingerprint.json declares them. */
export const LOYALTY_CARD_SYSTEM = 'loyalty-card';
export const MOON_PACK_SYSTEM = 'moon-pack';

/**
 * fingerprint.json `meta_systems` lists `loyalty-card` exactly when the block has a card
 * (`merge.shop.card.tiers` is not empty) and `moon-pack` exactly when the block's Moon Pack is among
 * the sold products. `sells` is null for a game that is no merge game: it has neither.
 */
export function declaredSystemProblems(declared: readonly string[], sells: MergeSells | null): string[] {
  const out: string[] = [];
  const hasCard = !!sells && sells.cardRewards > 0;
  const hasPack = !!sells && sells.moonPackSold;
  if (declared.includes(LOYALTY_CARD_SYSTEM) !== hasCard) out.push(`store/fingerprint.json meta_systems ${hasCard ? 'leaves out' : 'lists'} "${LOYALTY_CARD_SYSTEM}" but merge.shop.card.tiers ${hasCard ? `holds ${sells?.cardRewards} reward(s)` : 'is empty (no Loyalty Card)'}`);
  if (declared.includes(MOON_PACK_SYSTEM) !== hasPack) out.push(`store/fingerprint.json meta_systems ${hasPack ? 'leaves out' : 'lists'} "${MOON_PACK_SYSTEM}" but ${hasPack ? `the Moon Pack ("${sells?.moonPackId}", merge.products.moonPack) is among the sold products` : 'no product the merge block names as its Moon Pack is sold'}`);
  return out;
}

// ---------------------------------------------------------------------------------------------
// the word rules (7.2) and what a listing never prints (section 6)
// ---------------------------------------------------------------------------------------------

/** The paragraphs of a listing's description (blank lines between them). */
export function paragraphsOf(description: string): string[] {
  return description.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
}

/** The sentences of a text, as the bundle check cuts a description. */
const sentencesOf = (text: string): string[] => text.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);

const MOON_PACK_NAME = /\bMoon Pack\b/;
const CARD_NAMES = /\b(Loyalty Card|Moon Card)\b/;

/**
 * The one clause of a listing that says where the game is kept, word for word from market-round2.md
 * section 6 ("The game is saved on your device: Moonstones, the Moon Pack and the Loyalty Card do not
 * move to a new phone."). It names the Moon Pack among what stays with the device, so its paragraph
 * is one the Moon Pack's word list reads, and its "saved" and "your" speak of the save, not of what
 * is in the pack. It is taken out before that list runs, as the one "not yours" is
 * (`withoutNotYours`); any other "saved" or "your" in such a paragraph is still refused.
 */
export const SAVED_ON_DEVICE = /\bThe game is saved on your device\b/;

const hit = (text: string, list: RegExp): string | null => list.exec(text)?.[0] ?? null;
const lead = (text: string): string => (chars(text) > 48 ? `${[...text].slice(0, 45).join('')}...` : text);

export interface WordRuleInput {
  /** The listing's description (game.json `store.description`). */
  description: string;
  /** The listing's other texts, by name (the subtitle, the short description, the promotional text, the release notes): each is read as one more paragraph. */
  otherTexts?: Record<string, string | undefined>;
  /** The console texts, when the game has a console.json. */
  console?: ConsoleFile | null;
  /** The products as the game lists them (their own title and description are texts a player reads). */
  products?: readonly Pick<IapProduct, 'id' | 'title' | 'description'>[];
  /** The ids the merge block names as its Moon Pack and its Moon Card. */
  moonPackId: string;
  moonCardId: string;
}

/**
 * 7.2 over the store texts. The Moon Pack's list (never yours but the one "not yours", earned, saved,
 * won, a tip, a thing to claim, collect or open, or free) runs over the console entry and the product
 * row of the block's Moon Pack and over each paragraph of the listing that holds "Moon Pack"; the
 * card's list (never earned, missing or lost, and no word of a season, a subscription, a membership,
 * a renewal, an end or a length of time) over the console entry and the product row of the Moon Card
 * and over each paragraph that holds "Loyalty Card" or "Moon Card". No text at all says "paid
 * ticket" or one of the two phrases that are another game's names.
 */
export function wordRuleProblems(input: WordRuleInput): string[] {
  const out: string[] = [];
  const paragraphs = paragraphsOf(input.description);
  const texts: { where: string; text: string; moonPack: boolean; card: boolean; listing: boolean }[] = [];
  paragraphs.forEach((p, i) => texts.push({ where: `the listing's paragraph ${i + 1} ("${lead(p)}")`, text: p, moonPack: MOON_PACK_NAME.test(p), card: CARD_NAMES.test(p), listing: true }));
  for (const [name, text] of Object.entries(input.otherTexts ?? {})) {
    if (text) texts.push({ where: `the listing's ${name} ("${lead(text)}")`, text, moonPack: MOON_PACK_NAME.test(text), card: CARD_NAMES.test(text), listing: true });
  }
  for (const [id, e] of Object.entries(input.console ?? {})) {
    for (const [field, text] of [['name', e.name], ['description', e.description], ['reviewNote', e.reviewNote ?? '']] as const) {
      if (text) texts.push({ where: `store/console.json "${id}" ${field}`, text, moonPack: id === input.moonPackId, card: id === input.moonCardId, listing: false });
    }
  }
  for (const p of input.products ?? []) {
    if (p.id !== input.moonPackId && p.id !== input.moonCardId) continue;
    for (const [field, text] of [['title', p.title], ['description', p.description ?? '']] as const) {
      if (text) texts.push({ where: `the product "${p.id}" ${field}`, text, moonPack: p.id === input.moonPackId, card: p.id === input.moonCardId, listing: false });
    }
  }
  for (const t of texts) {
    const any = hit(t.text, ANYWHERE_BANNED);
    if (any) out.push(`${t.where} says "${any}": no text of this game does (a ticket is filled, never paid; the other two are another game's names; market-round2.md 7.2)`);
    if (t.moonPack) {
      const about = withoutNotYours(t.listing ? t.text.replace(SAVED_ON_DEVICE, '') : t.text);
      const w = hit(about, MOON_PACK_BANNED);
      if (w) out.push(`${t.where} says "${w}" in a text about the Moon Pack: what is in it is not the player's until it is bought, so its texts never say yours (but the one "not yours"), earned, saved, won, tip, claim, collect, free or open (market-round2.md 4.1 and 7.2)`);
    }
    if (t.card) {
      const w = hit(t.text, CARD_BANNED);
      if (w) out.push(`${t.where} says "${w}" in a text about the Loyalty Card or the Moon Card: the card has no clock and the Moon Card no duration, so their texts never say earned, missing or lost, or name a season, a subscription, a membership, a renewal, an end or a length of time (market-round2.md 3.1, 6 and 7.2)`);
    }
  }
  return out;
}

/** Section 6: what the listing never prints anywhere. */
const NEVER_ANYWHERE: { pattern: RegExp; what: string }[] = [
  { pattern: /\d\s?%|\bper ?cent\b|\bpercent(age)?\b/i, what: 'a percentage' },
  { pattern: /\bbest value\b|\bmost popular\b|\b\d+(?:[.,]\d+)?\s?(?:times|x)\b|[×]\s?\d|\d\s?[×]/i, what: 'a rate' },
  { pattern: /[$€£¥]\s?\d|\d\s?[$€£¥]|\b(?:USD|EUR|GBP)\b/, what: 'a price' },
  { pattern: /\btip(s|ped|ping)?\b/i, what: '"tips"' },
  { pattern: /\bnothing expires\b/i, what: '"nothing expires"' },
  { pattern: /\bpass(es)?\b/i, what: '"pass"' },
  { pattern: /\bmembers?(hips?)?\b/i, what: '"member"' },
  { pattern: /\bVIPs?\b/i, what: '"VIP"' },
  { pattern: /\bback(?:ed|s)?[ -]?ups?\b|\bbacking up\b|\bsync(s|ed|ing|hroni[sz]\w*)?\b|\bi?cloud\b/i, what: 'a word of backup or sync' },
];
/**
 * ...and beside the things it sells by play: a time to fill them, "free" or "earn". A length of time
 * is a number with a unit, a unit in the plural, or "a day", "an hour", "every week" (never the
 * "second" of "a second reward").
 */
const FILL_TIME = /\b\d+(?:[.,]\d+)?\s?(?:second|minute|hour|day|week|month)s?\b|\b(?:seconds|minutes|hours|days|weeks|months)\b|\b(?:an?|one|per|each|every)\s+(?:minute|hour|day|week|month)\b/i;
const FREE_OR_EARN = /\b(free|earn(s|ed|ing)?)\b/i;
const MOON_SIDE = /\b(Moon Pack|Moon Card|Moon side)\b/;
const SOLD_BY_PLAY = /\b(Loyalty Card|Moon Card|Moon Pack|Moon side)\b/;

/**
 * Section 6: the listing never prints a percentage or a rate, a time to fill a card or the Moon Pack,
 * a price, the first Moon Pack's own starting count, "free" or "earn" beside the Moon Pack or the
 * Moon side, "tips", "nothing expires", "pass", "season" for the card (the card's list of
 * `wordRuleProblems` holds that one), "member" or "VIP", or any word of backup or sync.
 * `moonPackStart` is the count the first Moon Pack of a game starts with (`merge.shop.moonPack.start`).
 */
export function listingNeverPrints(description: string, moonPackStart?: number): string[] {
  const out: string[] = [];
  const say = (what: string, found: string, where: string) => out.push(`the listing prints ${what} ("${found}") in ${where}: a listing never does (market-round2.md section 6)`);
  paragraphsOf(description).forEach((p, i) => {
    const where = `paragraph ${i + 1} ("${lead(p)}")`;
    for (const n of NEVER_ANYWHERE) {
      const m = n.pattern.exec(p);
      if (m) say(n.what, m[0], where);
    }
    if (SOLD_BY_PLAY.test(p)) {
      const time = FILL_TIME.exec(p);
      if (time) say('a length of time beside the Loyalty Card or the Moon Pack', time[0], where);
      // The number by itself: not the 200 inside "1,200" or "2,000".
      if (moonPackStart !== undefined && moonPackStart > 0 && new RegExp(`(?<![\\d,.])${moonPackStart}(?!\\d)(?![,.]\\d)`).test(p)) say("the first Moon Pack's own count", String(moonPackStart), where);
    }
    for (const s of sentencesOf(p)) {
      const w = MOON_SIDE.test(s) ? FREE_OR_EARN.exec(s) : null;
      if (w) say('"free" or "earn" beside the Moon Pack or the Moon side', w[0], where);
    }
  });
  return out;
}

// ---------------------------------------------------------------------------------------------
// the product table of the rating notes (sync)
// ---------------------------------------------------------------------------------------------

/** The type to choose for a product in App Store Connect, with what sync prints beside it. */
export function storeTypeOf(product: IapProduct): { type: 'Consumable' | 'Non-Consumable'; note: string } {
  if (isNonConsumable(product)) return { type: 'Non-Consumable', note: product.kind };
  if (isModeGranted(product)) return { type: 'Consumable', note: `${product.kind}: consumable, granted by transaction id` };
  return { type: 'Consumable', note: product.kind };
}
