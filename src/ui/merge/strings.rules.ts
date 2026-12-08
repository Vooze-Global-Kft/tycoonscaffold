/**
 * The word rules of what the game sells (docs/design/market-round2.md 7.2), as lists both tests
 * read: the screens' test beside ./strings.ts and the store texts' test in scripts/lib. They are
 * rules of consumer law and store review, so they are data with a test, not a habit.
 *
 * Words are matched whole, in any letter case, with their endings.
 * - What is in the Moon Pack is not the player's until it is bought (4.1): its texts never say it
 *   is theirs (but the one "not yours"), earned, saved or won, a tip, a thing to claim, collect or
 *   open, or free.
 * - The Loyalty Card has no clock and the Moon Card no duration (3.1, 6): their texts never say
 *   earned, missing or lost, and never name a season, a battle, a subscription, a membership, a
 *   renewal, an end or a length of time.
 * - A ticket is filled, never "paid" (that would read as bought).
 * - No identifier or text of this game calls the Moon Pack by the names of an earlier draft.
 */
const words = (list: readonly string[]): RegExp => new RegExp(`\\b(${list.join('|')})\\b`, 'i');

/** Banned in every text about the Moon Pack. The one allowed "not yours" is removed before matching (`withoutNotYours`). */
export const MOON_PACK_BANNED = words(['yours?', 'earn(s|ed|ing)?', 'sav(e|es|ed|ing|ings)', 'won', 'win(s|ning|nings)?', 'tip(s|ped|ping)?', 'claim(s|ed|ing)?', 'collect(s|ed|ing)?', 'free', 'open(s|ed|ing)?']);

/** Banned in every text about the Loyalty Card and the Moon Card. */
export const CARD_BANNED = words(['earn(s|ed|ing)?', 'miss(es|ed|ing)?', 'lost', 'los(e|es|ing)', 'seasons?', 'battles?', 'subscriptions?', 'subscrib(e|es|ed|ing)', 'members?', 'memberships?', 'VIP', 'renew(s|ed|ing|al)?', 'expir(e|es|ed|ing|y)', 'ends?', 'ended', 'days? left', 'months?', 'monthly', 'weeks?', 'weekly', 'hurry', 'last chance']);

/** Banned in every text a player or a store reviewer reads. */
export const ANYWHERE_BANNED = /\b(paid tickets?|the pass|free tip jar)\b/i;

/** No file of this game's folders may hold an earlier draft's names for the Moon Pack. */
export const OLD_NAMES = /tip ?box|tipbox|tip ?jar/i;

/** A text about the Moon Pack with its one allowed "not yours" taken out. */
export function withoutNotYours(text: string): string {
  return text.replace(/\bnot yours\b/i, '');
}
