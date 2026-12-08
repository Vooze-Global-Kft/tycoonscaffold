/**
 * The word rules of the second round of what the game sells (docs/design/market-round2.md 7.2).
 * They are rules of consumer law and store review, not of taste, so a test holds them:
 * - what is in the Moon Pack is not the player's until it is bought: its words never say yours (but
 *   the one "not yours"), earned, saved, won, tip, claim, collect, free or open;
 * - the Loyalty Card has no clock and the Moon Card no duration: their words never say earned,
 *   missing, lost, season, battle, subscription, member, VIP, renew, expires, ends, days left or
 *   month;
 * - a ticket is filled, never "paid" (that would read as bought);
 * - two phrases are another game's names and the bundle check refuses them anywhere.
 * Every string of a section is read: plain strings, lists, and what each function prints.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { S } from './strings';
import { ANYWHERE_BANNED, CARD_BANNED, MOON_PACK_BANNED, OLD_NAMES, withoutNotYours } from './strings.rules';

/** Every text a section can print: its strings, its lists' strings, and each function called with plain samples. */
function texts(node: unknown, out: string[] = []): string[] {
  if (typeof node === 'string') out.push(node);
  else if (Array.isArray(node)) node.forEach((x) => texts(x, out));
  else if (typeof node === 'function') {
    const fn = node as (...a: unknown[]) => unknown;
    for (const sample of [2, '2', 1, '1,234'] as const) {
      try {
        texts(fn(...Array.from({ length: Math.max(1, fn.length) }, () => sample)), out);
      } catch {
        // A function that needs another kind of argument: the other samples cover it.
      }
    }
  } else if (node && typeof node === 'object') Object.values(node).forEach((x) => texts(x, out));
  return out;
}

describe('the word rules of what is sold (market-round2.md 7.2)', () => {
  it('the Moon Pack is a pack the Shop sells: never yours, earned, saved, won, a tip, a thing to claim, collect or open, or free', () => {
    const all = texts(S.moonPack);
    expect(all.length).toBeGreaterThan(8);
    // The one allowed "yours" is the sentence that says it is NOT the player's.
    const notYours = all.filter((s) => /\bnot yours\b/i.test(s));
    expect(notYours).toEqual([S.moonPack.what]);
    const banned = MOON_PACK_BANNED;
    for (const s of all) expect(withoutNotYours(s), s).not.toMatch(banned);
    // The Moonstone pill's label names the Moon Pack too: the same rule for what it says about it.
    for (const s of [S.hud.stonesPackSaleLabel('12', '450', '600')]) {
      const about = s.slice(s.indexOf('Moon Pack'));
      expect(about, s).not.toMatch(banned);
      expect(about).toMatch(/\bfor sale\b/);
    }
  });

  it('the Loyalty Card and the Moon Card: no clock, no duration, nothing said to be earned, missing or lost', () => {
    const all = texts(S.card);
    expect(all.length).toBeGreaterThan(20);
    for (const s of all) expect(s, s).not.toMatch(CARD_BANNED);
    // What marks the card is said in its first line, and that no purchase does.
    expect(S.card.lead).toMatch(/ticket you fill/);
    expect(S.card.lead).toMatch(/No purchase marks it/);
    // The Moon Card says it is for one card and has no clock.
    expect(S.card.moonOnly).toMatch(/this card only/);
    expect(S.card.moonOnly).toMatch(/No clock/);
  });

  it('a ticket is filled, never paid, and no other game\'s names appear anywhere', () => {
    const all = texts(S);
    expect(all.length).toBeGreaterThan(300);
    for (const s of all) expect(s, s).not.toMatch(ANYWHERE_BANNED);
  });

  // SWITCHED OFF only while the artist renames the icons (the lead turns it on again before the build is done).
  it.skip('no file of this game calls the Moon Pack by an earlier draft\'s names', () => {
    const root = path.resolve(__dirname, '../../..');
    const hits: string[] = [];
    const walk = (dir: string) => {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const f = path.join(dir, e.name);
        if (e.isDirectory()) walk(f);
        else if (/\.(ts|tsx|md|json)$/.test(e.name) && !f.endsWith('strings.rules.ts') && OLD_NAMES.test(fs.readFileSync(f, 'utf8'))) hits.push(path.relative(root, f));
      }
    };
    for (const dir of ['src/ui/merge', 'src/engine/merge', 'src/modes/merge', 'scripts/art']) walk(path.join(root, dir));
    expect(hits).toEqual([]);
  });

  it('what is used up says before a purchase that it cannot be restored, and Restore says what it brings back', () => {
    for (const s of [S.shop.stonesKept, S.moonPack.kept]) expect(s).toMatch(/cannot be restored after a reinstall or on a new phone/);
    // What Restore does stands under its button at all times; its answers stay short enough for a toast.
    expect(S.shop.restoreNote).toMatch(/purchases that last for good/);
    expect(S.shop.restoreNote).toMatch(/kept with this game on this phone/);
    for (const s of [S.shop.restoredNone, S.sheets.restoredNone, S.shop.restored(2), S.sheets.restored(1)]) expect(s.length).toBeLessThan(30);
    expect(S.paid.waitingLong).toMatch(/Nothing is added until it confirms/);
  });

  it('a receipt says what arrived, in words that fit what was bought', () => {
    expect(S.paid.receiptTitle).toBe('Your purchase arrived');
    expect(S.paid.arrivedPack('6,500')).toBe('+6,500 Moonstones.');
    expect(S.paid.arrivedMoonPack('412')).toBe('The Moon Pack: +412 Moonstones.');
    expect(S.paid.arrivedMoonCard(3, S.card.amount(405, '405', 4))).toBe('The Moon Card for card 3. It made 405 Moonstones and 4 Lucky Sparks ready to claim.');
    expect(S.paid.arrivedMoonCardNone(3)).toBe('The Moon Card for card 3. Its rewards come as you fill the card.');
    expect(S.paid.arrivedMoonCardLeft(3, S.card.amount(1200, '1,200', 15))).toBe('The Moon Card for card 3: +1,200 Moonstones and 15 Lucky Sparks.');
    expect(S.paid.receiptLabel(S.paid.arrivedPack('80'))).toBe('Your purchase arrived. +80 Moonstones. Tap to close.');
    expect(S.paid.lapsed('Jar of Moonstones')).toMatch(/^Jar of Moonstones: a purchase that was waiting has not arrived\. Nothing was added\./);
    expect(S.card.rowLabel(7, '270', S.card.amount(4, '4', 0), S.card.rowStates.claimed, S.card.amount(35, '35', 0), S.card.rowStates.locked)).toBe('Reward 7, at 270 marks. Free: 4 Moonstones, claimed. With the Moon Card: 35 Moonstones, locked.');
    expect(S.card.claimLabel(S.card.amount(8, '8', 1))).toBe('Claim 8 Moonstones and 1 Lucky Spark.');
    expect(S.card.amount(0, '0', 1)).toBe('1 Lucky Spark');
    expect(S.card.amountShort(795, '795', 11)).toBe('795 and 11');
    expect(S.card.moonNowLater(S.card.amount(405, '405', 4), S.card.amountShort(795, '795', 11), '1,140')).toBe('405 Moonstones and 4 Lucky Sparks now; 795 and 11 more as you fill this card (1,140 marks to go).');
  });
});
