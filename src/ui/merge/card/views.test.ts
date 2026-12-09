/**
 * What the Loyalty Card's screen and chip print (docs/design/market-round2.md 3, 5.1, 5.3, 5.9):
 * every figure against the rule that pays it.
 * - the chip's three states each have a shape (the count; a badge with the rewards that wait; a
 *   badge with an arrow and "Next"), and its labels are the ones a screen reader is told;
 * - what the Claim button says it gives is what `claimCard` adds to the purse, on every card state;
 * - the Moon Card's sentence holds the rules' figures: what it makes ready at once is what
 *   `giveMoonCard` reports, and now and later together are the whole Moon side;
 * - "Next card" names the card `nextCard` begins, and says what the step does;
 * - a row's amounts are the table's, its words follow the counters, and a Moon side without its
 *   Moon Card has one look whatever the marks;
 * - the rows fit their room at every width and font scale checked, and a toast is one line.
 * On the rules' frozen test config that sells the second round (the shipped thirty rewards).
 */
import { describe, expect, it } from 'vitest';
import { mergeSellingConfig, mergeState, type MergeDesc } from '../../../engine/fixtures/merge';
import * as R from '../../../engine/merge';
import { textWidth } from '../hud/barMetrics';
import { S } from '../strings';
import { CELL_PAD, COL_GAP, ROW_FONT, ROW_FONT_MIN, amountText, calmLine, cardChip, cardSummary, claimGives, claimToasts, moonBlock, moonFigures, nextBegan, nextLabel, nextRows, nextSentence, rowMetrics, rowView } from './views';

const cfg = mergeSellingConfig();
const tiers = cfg.merge.shop.card.tiers;
const last = tiers[tiers.length - 1].at;
const moonCard = cfg.merge.products.moonCard;
/** A started game with a card as described (100 tickets filled, so the count is past the start). */
const withCard = (card: Partial<R.CardState>, extra: Partial<MergeDesc> = {}, c: R.MergeConfig = cfg) => mergeState(c, { clock: 100, feats: { tickets: 100 }, card, ...extra });
const view = (g: R.MergeGame, c: R.MergeConfig = cfg) => R.cardView(c, g);
/** What an action added to the purse of Moonstones and to the Lucky Sparks. */
const gained = (before: R.MergeGame, after: R.MergeGame) => ({ stones: (after.gems ?? 0) - (before.gems ?? 0), sparks: after.merge.luckySparks - before.merge.luckySparks });
const NO_PAID: Pick<R.PaidView, 'standing' | 'waiting' | 'refusal'> = { standing: 0, waiting: false, refusal: null };
const HOUR = 3_600_000;
/** The marks checked: nothing, between rewards, on a reward, the spec's example (510), a full card and beyond. */
const MARKS = [0, 9, 10, 34, 109, 150, 510, 1000, 1649, 1650, 1900];

describe('the chip (5.1)', () => {
  it('marking: the marks since the last reward over the step, no badge, and its label', () => {
    const v = view(withCard({ marks: 94, claimedFree: 3 }));
    const chip = cardChip(v);
    expect(chip).toEqual({ show: true, state: 'marking', text: '34/40', badge: '', arrow: false, label: 'Loyalty Card: 34 of 40 marks to the next reward. Opens the card.' });
    expect(chip.text).toBe(`${v.stepDone}/${v.stepSize}`);
  });

  it('rewards waiting: a badge with how many wait, as many as a Claim would pay', () => {
    const g = withCard({ marks: 94 });
    const chip = cardChip(view(g));
    expect(chip.state).toBe('waiting');
    expect(chip.badge).toBe('3');
    expect(chip.arrow).toBe(false);
    expect(chip.label).toBe('Loyalty Card: 3 rewards wait. Opens the card.');
    expect(cardChip(view(withCard({ marks: 10 }))).label).toBe('Loyalty Card: 1 reward waits. Opens the card.');
    expect(cardChip(view(withCard({ marks: last }))).badge).toBe('9+');
    // After the Claim nothing waits: the chip counts marks again.
    expect(cardChip(view(R.claimCard(cfg, g))).state).toBe('marking');
  });

  it('full and claimed: a badge with an arrow and "Next"; with rewards still to claim it says so first', () => {
    const full = withCard({ marks: last });
    expect(cardChip(view(full)).state).toBe('waiting');
    const claimed = R.claimCard(cfg, full);
    expect(cardChip(view(claimed))).toEqual({ show: true, state: 'full', text: 'Next', badge: '', arrow: true, label: 'Loyalty Card: this card is full. Opens the card.' });
  });

  it('no chip before the card has started, and none in a game without a card', () => {
    expect(cardChip(view(mergeState(cfg, { clock: 10, feats: { tickets: 29 } }))).show).toBe(false);
    expect(cardChip(view(mergeState(cfg, { clock: 10, feats: { tickets: 30 } }))).show).toBe(true);
    const off = mergeSellingConfig({ shop: { ...cfg.merge.shop, card: { ...cfg.merge.shop.card, tiers: [] } } });
    expect(cardChip(view(withCard({}, {}, off), off)).show).toBe(false);
  });

  it('the count never needs more room than "00/00": the chip keeps one width', () => {
    for (let marks = 0; marks <= last + 70; marks++) {
      const text = cardChip(view(withCard({ marks, claimedFree: 30 }))).text;
      if (text !== S.card.chipNext) expect(text.length, `${marks} marks`).toBeLessThanOrEqual(5);
    }
  });
});

describe('the summary plate (5.3)', () => {
  it('prints the card, its marks, the meter and how many marks the next reward needs', () => {
    const s = cardSummary(view(withCard({ n: 3, marks: 1234, claimedFree: 23 })));
    expect(s.title).toBe('Card 3');
    expect(s.marks).toBe('1,234 marks');
    expect(s.count).toBe('4/60');
    expect(s.toNext).toBe('56 marks to the next reward');
    expect(s.label).toBe('Card 3. 1,234 marks. 56 marks to the next reward.');
    expect(cardSummary(view(withCard({ marks: 1 }))).marks).toBe('1 mark');
    expect(cardSummary(view(withCard({ marks: 9 }))).toNext).toBe('1 mark to the next reward');
  });

  it('what Claim says it gives is what the Claim adds, with and without the Moon Card', () => {
    for (const moon of [false, true])
      for (const marks of MARKS)
        for (const taken of [0, 2]) {
          const reached = view(withCard({ marks })).reached;
          const claimedFree = Math.min(taken, reached);
          const g = withCard({ marks, moon, claimedFree, claimedMoon: moon ? claimedFree : 0 });
          const s = cardSummary(view(g));
          const after = R.claimCard(cfg, g);
          const got = gained(g, after);
          if (after === g) {
            expect(s.button, `${marks} marks`).not.toBe('claim');
            expect(s.gives).toBe('');
          } else {
            expect(s.button).toBe('claim');
            expect(s.gives, `${marks} marks, moon ${moon}`).toBe(S.card.amount(got.stones, String(got.stones).replace(/\B(?=(\d{3})+(?!\d))/g, ','), got.sparks));
            expect(s.claimLabel).toBe(`Claim ${s.gives}.`);
          }
        }
  });

  it('one button: Claim while something waits; Next card on a full card with nothing left to claim; else none', () => {
    expect(cardSummary(view(withCard({ marks: 5 }))).button).toBe('none');
    expect(cardSummary(view(withCard({ marks: 34 }))).button).toBe('claim');
    const full = withCard({ marks: last });
    expect(cardSummary(view(full)).button).toBe('claim');
    const s = cardSummary(view(R.claimCard(cfg, full)));
    expect(s.button).toBe('next');
    expect(s.toNext).toBe('This card is full.');
    expect(s.label).toBe('Card 1. 1,650 marks. This card is full.');
    expect(cardSummary(view(withCard({ marks: 150 }))).claimLabel).toBe('Claim 10 Moonstones and 1 Lucky Spark.');
  });
});

describe('Next card (3.1, 5.3)', () => {
  const full = (card: Partial<R.CardState> = {}) => R.claimCard(cfg, withCard({ marks: last + 12, ...card }));

  it('names the card the rules begin, and says that the step closes this card\'s Moon side', () => {
    const g = full({ n: 3 });
    const v = view(g);
    expect(nextSentence(v)).toBe("Next card closes this card's Moon side. Card 4 has its own.");
    expect(nextLabel(v)).toBe("Next card. Next card closes this card's Moon side. Card 4 has its own.");
    const events: R.MergeEvent[] = [];
    const after = R.nextCard(cfg, g, events);
    expect(after.merge.card.n).toBe(4);
    expect(events.find((e) => e.type === 'cardNext')).toEqual({ type: 'cardNext', n: 4 });
    expect(nextBegan(after.merge.card.n)).toBe('Card 4 begins');
  });

  it('with its Moon Card, or in a game that sells none, it simply begins the next card', () => {
    expect(nextSentence(view(full({ moon: true })))).toBe('Next card begins card 2.');
    const unsold = { ...cfg, monetization: { ...cfg.monetization, iap: { ...cfg.monetization.iap, products: cfg.monetization.iap.products.filter((p) => p.id !== moonCard) } } };
    const g = R.claimCard(unsold, withCard({ marks: last }, {}, unsold));
    expect(nextSentence(view(g, unsold))).toBe('Next card begins card 2.');
  });

  it('the sentence stands in the summary from the moment the card is full: above Claim first, the same above Next card', () => {
    const waiting = withCard({ marks: last + 12 });
    const before = cardSummary(view(waiting));
    expect(before.button).toBe('claim');
    expect(before.next).toBe("Next card closes this card's Moon side. Card 2 has its own.");
    const claimed = R.claimCard(cfg, waiting);
    const after = cardSummary(view(claimed));
    expect(after.button).toBe('next');
    expect(after.next).toBe(before.next);
    // A card that is not full says nothing of a step it cannot take.
    for (const marks of MARKS.filter((m) => m < last)) expect(cardSummary(view(withCard({ marks }))).next, `${marks} marks`).toBe('');
    // On every full card the summary holds the very sentence the button's label holds.
    for (const moon of [false, true])
      for (const taken of [false, true]) {
        const g = withCard({ marks: last, moon });
        const v = view(taken ? R.claimCard(cfg, g) : g);
        expect(v.full).toBe(true);
        expect(cardSummary(v).button).toBe(taken ? 'next' : 'claim');
        expect(cardSummary(v).next).toBe(nextSentence(v));
        expect(nextLabel(v)).toBe(`Next card. ${cardSummary(v).next}`);
      }
  });

  it('with a Moon Card on its way it says what that purchase will pay', () => {
    const g = full();
    const quoted = R.quotePaid(cfg, g, moonCard, 1_000, [], 1_000);
    expect(quoted).not.toBe(g);
    expect(view(quoted).standing).toBe(1);
    expect(nextSentence(view(quoted))).toBe("A Moon Card bought for this card is on its way. When it arrives it pays this card's whole Moon side.");
  });

  it('a Moon Card bought for card 1 and still on its way is not card 2\'s: card 2 says that the step closes its Moon side', () => {
    const at = 1_000_000;
    // Card 1, full and claimed; the player played on (marks count on beyond a full card).
    let g = R.claimCard(cfg, withCard({ marks: 2 * last + 7 }));
    // The Moon Card is bought on card 1 and the store answers "pending" (a purchase that waits for an approval).
    const quoted = R.quotePaid(cfg, g, moonCard, at, [], at);
    expect(quoted).not.toBe(g);
    g = R.settlePaid(cfg, quoted, 'pending', { product: moonCard, atMs: at });
    // True of card 1: the purchase was made for it.
    expect([view(g).standing, view(g).standingEarlier]).toEqual([1, 0]);
    expect(nextSentence(view(g))).toBe(S.card.nextOnItsWay);
    expect(cardSummary(view(g)).next).toBe(S.card.nextOnItsWay);
    // "Next card": card 2 starts with a full card's marks, so it is full at once.
    g = R.claimCard(cfg, R.nextCard(cfg, g));
    const v = view(g);
    expect([v.n, v.full, v.moon, v.waiting, v.standing, v.standingEarlier]).toEqual([2, true, false, 0, 0, 1]);
    // What the purchase does when it arrives, whether or not card 2 has been left: it pays card 1's Moon side, nothing of card 2's.
    for (const game of [g, R.nextCard(cfg, g)]) {
      const arrived = R.grantPaid(cfg, game, { productId: moonCard, txId: 'tx-1', purchasedMs: at + HOUR, own: null });
      const entry = arrived.merge.paid!.ledger[arrived.merge.paid!.ledger.length - 1];
      expect(entry.gave.card).toBe(1);
      expect(arrived.merge.card.moon).toBe(false);
    }
    // So above card 2's button stands the warning, never the reassurance of a purchase that is not this card's.
    expect(nextSentence(v)).toBe("Next card closes this card's Moon side. Card 3 has its own.");
    expect(cardSummary(v).next).toBe(S.card.nextCloses(3));
    expect(nextLabel(v)).toBe("Next card. Next card closes this card's Moon side. Card 3 has its own.");
    // A Moon Card bought on card 2 itself is card 2's: the reassurance is true again (a day later, when the rules take a second Buy).
    const later = at + 25 * HOUR;
    const own = R.quotePaid(cfg, g, moonCard, later, [], later);
    expect(own).not.toBe(g);
    expect([view(own).standing, view(own).standingEarlier]).toEqual([1, 1]);
    expect(nextSentence(view(own))).toBe(S.card.nextOnItsWay);
  });
});

describe("the Moon Card's block (3.2)", () => {
  it("the spec's example: 405 Moonstones and 4 Lucky Sparks now; 795 and 11 more (1,140 marks to go)", () => {
    expect(moonFigures(view(withCard({ marks: 510 })))).toBe('405 Moonstones and 4 Lucky Sparks now; 795 and 11 more as you fill this card (1,140 marks to go).');
  });

  it('where what comes now is Moonstones alone, what follows names its own currencies ("1,130 and 15 more" would read as Moonstones)', () => {
    expect(moonFigures(view(withCard({ marks: 34 })))).toBe('70 Moonstones now; 1,130 Moonstones and 15 Lucky Sparks more as you fill this card (1,616 marks to go).');
    for (const marks of MARKS) {
      const v = view(withCard({ marks }));
      const text = moonFigures(v);
      // The short form stands only behind a "now" that has named both currencies.
      if (v.moonLaterStones > 0 && v.moonLaterSparks > 0 && !(v.moonNowStones > 0 && v.moonNowSparks > 0)) expect(text, `${marks} marks`).toContain(amountText(v.moonLaterStones, v.moonLaterSparks));
    }
  });

  it('before the first reward none of it yet; on a full card all of it at once', () => {
    expect(moonFigures(view(withCard({ marks: 0 })))).toBe('1,200 Moonstones and 15 Lucky Sparks as you fill this card (1,650 marks to go).');
    expect(moonFigures(view(withCard({ marks: 9 })))).toBe('1,200 Moonstones and 15 Lucky Sparks as you fill this card (1,641 marks to go).');
    expect(moonFigures(view(withCard({ marks: last })))).toBe('1,200 Moonstones and 15 Lucky Sparks now.');
    expect(moonFigures(view(withCard({ marks: last + 250 })))).toBe('1,200 Moonstones and 15 Lucky Sparks now.');
  });

  it('"now" is what the purchase makes ready, and now and later are the whole Moon side', () => {
    for (const marks of MARKS) {
      const g = withCard({ marks });
      const v = view(g);
      const { gave } = R.giveMoonCard(cfg, g, g.merge.card.n);
      expect([gave.readyStones, gave.readySparks], `${marks} marks`).toEqual([v.moonNowStones, v.moonNowSparks]);
      expect(v.moonNowStones + v.moonLaterStones).toBe(v.moonAllStones);
      expect(v.moonNowSparks + v.moonLaterSparks).toBe(v.moonAllSparks);
      const text = moonFigures(v);
      if (gave.readyStones > 0) expect(text.startsWith(`${amountText(gave.readyStones, gave.readySparks)} now`)).toBe(true);
      else expect(text).not.toContain(' now');
      // The claim made at once after the purchase gives exactly the Moon side the sentence named (and the free side that waited).
      const withMoon = R.giveMoonCard(cfg, g, g.merge.card.n).g;
      const free = gained(g, R.claimCard(cfg, g));
      const both = gained(withMoon, R.claimCard(cfg, withMoon));
      expect([both.stones - free.stones, both.sparks - free.sparks]).toEqual([gave.readyStones, gave.readySparks]);
    }
  });

  it('its forms: for sale, waiting for the store, held (with those kept), and none where it is not sold', () => {
    const v = view(withCard({ marks: 34 }));
    const sale = moonBlock(v, NO_PAID);
    expect(sale.form).toBe('sale');
    expect(`${sale.what} ${sale.figures} ${sale.only}`).toBe(
      'The Moon Card adds a second reward beside each reward of this card. 70 Moonstones now; 1,130 Moonstones and 15 Lucky Sparks more as you fill this card (1,616 marks to go). For this card only: a new card needs a new Moon Card. No clock.',
    );
    expect(sale.standing).toBe(false);
    expect(sale.waits).toBe('');
    expect(moonBlock(v, { standing: 1, waiting: true, refusal: 'waiting' })).toMatchObject({ form: 'waiting', standing: false });
    // After a day the earlier purchase no longer waits: the button is back, and the block says that buying again is a second purchase.
    expect(moonBlock(v, { standing: 1, waiting: false, refusal: null })).toMatchObject({ form: 'sale', standing: true, waits: '' });
    const held = moonBlock(view(withCard({ marks: 34, moon: true, banked: 1 })), NO_PAID);
    expect(held).toMatchObject({ form: 'held', held: 'This card has its Moon Card.', kept: 'One Moon Card is kept for your next card.', figures: '' });
    expect(moonBlock(view(withCard({ marks: 34, moon: true, banked: 2 })), NO_PAID).kept).toBe('2 Moon Cards are kept for your next cards.');
    const unsold = { ...cfg, monetization: { ...cfg.monetization, iap: { ...cfg.monetization.iap, products: cfg.monetization.iap.products.filter((p) => p.id !== moonCard) } } };
    expect(moonBlock(view(withCard({ marks: 34 }, {}, unsold), unsold), NO_PAID).form).toBe('none');
  });
});

describe("the Moon Card's block and the purchases that stand (5.3, 5.5)", () => {
  /** A Moon Card bought `ago` hours before `now` whose answer is still out. */
  const pendingBuy = (g: R.MergeGame, now: number, ago: number): R.MergeGame => {
    const at = now - ago * HOUR;
    const quoted = R.quotePaid(cfg, g, moonCard, at, [], at);
    expect(quoted).not.toBe(g);
    return R.settlePaid(cfg, quoted, 'pending', { product: moonCard, atMs: at });
  };

  it('three purchases stand, none younger than a day: the rules refuse a fourth, so no line says "Buying again is a second purchase"', () => {
    const now = 400 * HOUR;
    let g = withCard({ marks: 34 });
    for (const ago of [80, 55, 30]) g = pendingBuy(g, now, ago);
    const paid = R.paidView(cfg, g, moonCard, now);
    expect(paid).toMatchObject({ standing: 3, waiting: false, refusal: 'threeStand' });
    // A fourth Buy is refused: the quiet line would promise a purchase that cannot be made.
    expect(R.quotePaid(cfg, g, moonCard, now, [], now)).toBe(g);
    const block = moonBlock(view(g), paid);
    expect(block.form).toBe('sale');
    expect(block.standing).toBe(false);
    // With one or two standing the button works and the line is there.
    let two = withCard({ marks: 34 });
    for (const ago of [80, 55]) {
      two = pendingBuy(two, now, ago);
      const p = R.paidView(cfg, two, moonCard, now);
      expect(p).toMatchObject({ waiting: false, refusal: null });
      expect(R.quotePaid(cfg, two, moonCard, now, [], now)).not.toBe(two);
      expect(moonBlock(view(two), p)).toMatchObject({ form: 'sale', standing: true });
    }
  });

  it('while this card\'s own purchase waits the block says so in the button\'s place', () => {
    const now = 400 * HOUR;
    const g = pendingBuy(withCard({ marks: 34 }), now, 2);
    const paid = R.paidView(cfg, g, moonCard, now);
    expect(paid.waiting).toBe(true);
    expect([view(g).standing, view(g).standingEarlier]).toEqual([1, 0]);
    const block = moonBlock(view(g), paid);
    expect(block.form).toBe('waiting');
    expect(block.waits).toBe("Waiting for the store's answer. Nothing is added until it confirms. Keep the game on this phone until it arrives.");
    expect(block.standing).toBe(false);
  });

  it('a purchase made for an earlier card that still waits: the block says whose it is, and that this card\'s own can be bought later', () => {
    const now = 400 * HOUR;
    // Bought on card 1 two hours ago, the answer still out; then Next card.
    let g = pendingBuy(R.claimCard(cfg, withCard({ marks: last + 34 })), now, 2);
    g = R.nextCard(cfg, g);
    const v = view(g);
    const paid = R.paidView(cfg, g, moonCard, now);
    expect([v.n, v.moon, v.standing, v.standingEarlier, paid.waiting]).toEqual([2, false, 0, 1, true]);
    const block = moonBlock(v, paid);
    expect(block.form).toBe('waiting');
    expect(block.waits).toBe("A Moon Card bought for an earlier card is waiting for the store's answer. When it arrives it pays that card's whole Moon side. This card's own can be bought later.");
    // The sentence is true: the arrival pays card 1's whole Moon side into the purse and leaves card 2 without a Moon Card.
    const arrived = R.grantPaid(cfg, g, { productId: moonCard, txId: 'tx-early', purchasedMs: now - HOUR, own: null });
    const entry = arrived.merge.paid!.ledger[arrived.merge.paid!.ledger.length - 1];
    expect(entry.gave.card).toBe(1);
    expect([entry.gave.stones, entry.gave.sparks]).toEqual([view(withCard({ marks: last })).moonAllStones, view(withCard({ marks: last })).moonAllSparks]);
    expect(arrived.merge.card.moon).toBe(false);
    // And "later" is true: once the wait is over (a day) the button is back, with the quiet line, and the rules take the Buy.
    const day = now + 23 * HOUR;
    const after = R.paidView(cfg, g, moonCard, day);
    expect(after).toMatchObject({ standing: 1, waiting: false, refusal: null });
    expect(moonBlock(v, after)).toMatchObject({ form: 'sale', standing: true, waits: '' });
    expect(R.quotePaid(cfg, g, moonCard, day, [], day)).not.toBe(g);
    // Bought again on card 2 while that one waits no longer: this card's own purchase waits, in the usual words.
    const own = pendingBuy(g, day + HOUR, 1);
    expect([view(own).standing, view(own).standingEarlier]).toEqual([1, 1]);
    expect(moonBlock(view(own), R.paidView(cfg, own, moonCard, day + HOUR)).waits).toBe(S.paid.waitingLong);
  });
});

describe('the rows (5.3, 5.9)', () => {
  it("each side's amounts are the table's, a line a currency", () => {
    const rows = R.cardRows(cfg, withCard({ marks: 0 }));
    expect(rows).toHaveLength(30);
    rows.forEach((row, k) => {
      const t = tiers[k];
      const r = rowView(row, true);
      expect(r.i).toBe(k + 1);
      expect(r.at).toBe(String(t.at).replace(/\B(?=(\d{3})+(?!\d))/g, ','));
      const lines = (side: { stones: number; sparks: number }) => [...(side.stones > 0 ? [S.card.amount(side.stones, String(side.stones), 0)] : []), ...(side.sparks > 0 ? [S.card.amount(0, '', side.sparks)] : [])];
      expect(r.free.lines.map((l) => l.text)).toEqual(lines(t.free));
      expect(r.moon.lines.map((l) => l.text)).toEqual(lines(t.moon));
    });
    const five = rowView(rows[4], true);
    expect(five.free.lines).toEqual([{ icon: 'art:spark', text: '1 Lucky Spark' }]);
    expect(five.moon.lines).toEqual([
      { icon: 'art:moonstone', text: '45 Moonstones' },
      { icon: 'art:spark', text: '2 Lucky Sparks' },
    ]);
  });

  it('a side the player holds says nothing, then Ready, then Claimed', () => {
    const g = withCard({ marks: 300, moon: true, claimedFree: 3, claimedMoon: 3 });
    const rows = R.cardRows(cfg, g).map((r) => rowView(r, true));
    expect(rows[2].free).toMatchObject({ state: 'claimed', word: 'Claimed' });
    expect(rows[2].moon).toMatchObject({ state: 'claimed', word: 'Claimed' });
    expect(rows[6].free).toMatchObject({ state: 'ready', word: 'Ready' });
    expect(rows[6].moon).toMatchObject({ state: 'ready', word: 'Ready' });
    expect(rows[7].free).toMatchObject({ state: 'notReached', word: '' });
    expect(rows[7].moon).toMatchObject({ state: 'notReached', word: '' });
    // As many sides read Ready as the rules count waiting steps.
    expect(rows.filter((r) => r.free.state === 'ready' || r.moon.state === 'ready')).toHaveLength(R.cardView(cfg, g).waiting);
  });

  it('a Moon side without its Moon Card has one look whatever the marks: its amounts and the lock, never a word', () => {
    for (const marks of MARKS) {
      const g = withCard({ marks, claimedFree: Math.min(2, R.cardView(cfg, withCard({ marks })).reached) });
      for (const r of R.cardRows(cfg, g).map((row) => rowView(row, false))) {
        expect(r.moon.state).toBe('locked');
        expect(r.moon.word).toBe('');
        expect(r.moon.lines.length).toBeGreaterThan(0);
      }
      // Only the free side is counted: as many read Ready as the rules count.
      expect(R.cardRows(cfg, g).map((row) => rowView(row, false)).filter((r) => r.free.state === 'ready')).toHaveLength(R.cardView(cfg, g).waiting);
    }
  });

  it("what a screen reader is told (the spec's example)", () => {
    const g = withCard({ marks: 300, claimedFree: 7 });
    const rows = R.cardRows(cfg, g);
    expect(rowView(rows[6], false).label).toBe('Reward 7, at 270 marks. Free: 4 Moonstones, claimed. With the Moon Card: 35 Moonstones, locked.');
    expect(rowView(rows[7], false).label).toBe('Reward 8, at 330 marks. Free: 4 Moonstones, not reached. With the Moon Card: 35 Moonstones, locked.');
    const moon = withCard({ marks: 300, moon: true, claimedFree: 4, claimedMoon: 4 });
    expect(rowView(R.cardRows(cfg, moon)[4], true).label).toBe('Reward 5, at 150 marks. Free: 1 Lucky Spark, ready. With the Moon Card: 45 Moonstones and 2 Lucky Sparks, ready.');
    expect(rowView(R.cardRows(cfg, moon)[29], true).label).toBe('Reward 30, at 1,650 marks. Free: 10 Moonstones and 1 Lucky Spark, not reached. With the Moon Card: 135 Moonstones and 5 Lucky Sparks, not reached.');
  });

  it('"Next" holds the next three rewards, and none on a full card', () => {
    expect(nextRows(R.cardRows(cfg, withCard({ marks: 0 }))).map((r) => r.i)).toEqual([1, 2, 3]);
    expect(nextRows(R.cardRows(cfg, withCard({ marks: 109 }))).map((r) => r.i)).toEqual([5, 6, 7]);
    expect(nextRows(R.cardRows(cfg, withCard({ marks: 1600 }))).map((r) => r.i)).toEqual([30]);
    expect(nextRows(R.cardRows(cfg, withCard({ marks: last })))).toEqual([]);
  });

  it('every row fits its room side by side, on the narrowest phone at the largest font scale too', () => {
    const rows = R.cardRows(cfg, withCard({ marks: 0 }));
    const measure = (text: string, font: number) => textWidth(text, font, true);
    for (const width of [320, 360, 375, 390, 412, 430])
      for (const k of [0.85, 1, 1.15, 1.3, 1.35]) {
        const inner = width - 2 * 12 - 2 * 2 - 2 * 6;
        const m = rowMetrics(inner, k, rows, measure);
        expect(m.font, `${width} at ${k}`).toBeGreaterThanOrEqual(ROW_FONT_MIN);
        expect(m.font).toBeLessThanOrEqual(Math.max(ROW_FONT_MIN, ROW_FONT * k + 0.25));
        if (width >= 360) expect(m.left + m.free + m.moon + 2 * COL_GAP, `${width} at ${k}`).toBeLessThanOrEqual(inner);
        // Each column holds its longest line beside its picture (and the Moon side its lock).
        for (const r of rows.map((row) => rowView(row, false))) {
          for (const l of r.free.lines) expect(2 * CELL_PAD + m.icon + 3 + measure(l.text, m.font)).toBeLessThanOrEqual(m.free);
          for (const l of r.moon.lines) expect(2 * CELL_PAD + m.icon + 3 + measure(l.text, m.font) + 3 + m.lock).toBeLessThanOrEqual(m.moon);
          expect(m.icon + 3 + measure(r.at, m.font)).toBeLessThanOrEqual(m.left);
        }
      }
    // A larger font scale never gives smaller rows, and a wide phone gives the size asked for.
    expect(rowMetrics(430 - 40, 1, rows, measure).font).toBe(ROW_FONT);
    expect(rowMetrics(360 - 40, 1.3, rows, measure).font).toBeGreaterThanOrEqual(rowMetrics(360 - 40, 1, rows, measure).font);
  });
});

describe('what is said after a Claim (5.3)', () => {
  it('one line where it fits, else a line for the Moonstones and a line for the Lucky Sparks; each through the one formatter', () => {
    expect(claimToasts(405, 4, () => true)).toEqual([{ text: '+405 Moonstones and 4 Lucky Sparks', icon: 'art:moonstone' }]);
    expect(claimToasts(405, 4, () => false)).toEqual([
      { text: '+405 Moonstones', icon: 'art:moonstone' },
      { text: '+4 Lucky Sparks', icon: 'art:spark' },
    ]);
    expect(claimToasts(1200, 1, () => false).map((t) => t.text)).toEqual(['+1,200 Moonstones', '+1 Lucky Spark']);
    // One currency is one line whatever the room.
    expect(claimToasts(8, 0, () => false)).toEqual([{ text: '+8 Moonstones', icon: 'art:moonstone' }]);
    expect(claimToasts(0, 1, () => false)).toEqual([{ text: '+1 Lucky Spark', icon: 'art:spark' }]);
    expect(claimToasts(1, 0, () => false)[0].text).toBe('+1 Moonstone');
    expect(claimToasts(0, 0, () => true)).toEqual([]);
  });

  it('what a Claim gives, above its button: one line beside its picture where the plate holds it, else a line and a picture for each currency', () => {
    expect(claimGives(405, 4, () => true)).toEqual([{ text: '405 Moonstones and 4 Lucky Sparks', icon: 'art:moonstone' }]);
    expect(claimGives(1300, 21, () => false)).toEqual([
      { text: '1,300 Moonstones', icon: 'art:moonstone' },
      { text: '21 Lucky Sparks', icon: 'art:spark' },
    ]);
    // One currency is one line whatever the room; nothing for nothing.
    expect(claimGives(8, 0, () => false)).toEqual([{ text: '8 Moonstones', icon: 'art:moonstone' }]);
    expect(claimGives(0, 1, () => false)).toEqual([{ text: '1 Lucky Spark', icon: 'art:spark' }]);
    expect(claimGives(0, 0, () => true)).toEqual([]);
    // The lines are the summary's own amount, whole or in two: what Claim's label says, and what the rules pay.
    for (const marks of MARKS) {
      const v = view(withCard({ marks, moon: true }));
      const whole = claimGives(v.claimStones, v.claimSparks, () => true);
      expect(whole.map((l) => l.text).join('')).toBe(cardSummary(v).gives);
      const split = claimGives(v.claimStones, v.claimSparks, () => false);
      expect(split.length).toBe((v.claimStones > 0 ? 1 : 0) + (v.claimSparks > 0 ? 1 : 0));
      // The line is measured as it will be drawn: the measure is asked about the whole amount, once.
      const asked: string[] = [];
      claimGives(v.claimStones, v.claimSparks, (text) => (asked.push(text), true));
      expect(asked).toEqual(v.claimStones > 0 && v.claimSparks > 0 ? [cardSummary(v).gives] : []);
    }
  });

  it('the calm line: no clock; on a full card also where the next rewards start', () => {
    expect(calmLine(view(withCard({ marks: 34 })))).toBe('No clock. The card waits for you.');
    expect(calmLine(view(withCard({ marks: last })))).toBe("No clock. A full card waits, and the next card's rewards start with Next card.");
  });
});
