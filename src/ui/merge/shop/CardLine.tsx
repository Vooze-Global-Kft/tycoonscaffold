/**
 * The Loyalty Card's line in the Shop's Offers (docs/design/market-round2.md 5.6): the second card,
 * under the daily gift, once the card has started. Its picture, "Loyalty Card", its marks to the
 * next reward ("34/60") or how many rewards wait, a jade Claim that claims in place (what it gives
 * stands beside it before the press; the Moonstones fly to this screen's pill and the toast names
 * them and the Lucky Sparks), and the quiet "See the card", which opens the card's own screen.
 *
 * The card is free and part of play: this line may say "rewards wait". It sells nothing: the Moon
 * Card's price stands only on the card's own screen, which a player reaches by pressing (5.0).
 * Every figure is the rules' (`cardView` through ./views.ts `cardLine`); the claim goes through the
 * store action.
 */
import * as R from '../../../engine/merge';
import { mergeActions, mergeNow } from '../../../modes/merge/actions';
import { flyTo } from '../pop/FlyLayer';
import { PopButton, type PressPoint } from '../pop/PopButton';
import { S } from '../strings';
import { useMergeUi } from '../uiState';
import { Row } from './parts';
import { sz, useShop } from './scope';
import { cardLine, type CardLine as Line } from './views';

export function LoyaltyLine({ line }: { line: Line }) {
  const { k, toast, stonesTo } = useShop();
  const claim = (at: PressPoint) => {
    // What the rules would give at this very press (the line on screen was read from the same view).
    const now = mergeNow();
    const given = now ? cardLine(R.cardView(now.cfg, now.g)) : line;
    if (!given.claim || !mergeActions.claimCard()) return;
    if (given.stones > 0) flyTo({ icon: 'art:moonstone', from: at, to: stonesTo, count: Math.min(10, given.stones), pulse: 'stones' });
    toast(S.card.claimed(given.gives), given.stones > 0 ? 'art:moonstone' : 'art:spark');
  };
  return (
    <Row icon="art:loyalty" iconSize={sz(46, Math.min(1.1, k))} title={S.card.title} what={line.text} note={line.claim ? line.gives : undefined}>
      {line.claim ? <PopButton size="sm" tone="jade" label={S.card.claim} onPress={claim} accessibilityLabel={S.card.claimLabel(line.gives)} /> : null}
      <PopButton size="sm" tone="night" label={S.card.offerSee} onPress={() => useMergeUi.getState().openSpoke('card')} />
    </Row>
  );
}
