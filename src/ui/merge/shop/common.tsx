/**
 * What two tabs of the Shop share: the free-Moonstones video row (Offers and Stones), the boosts'
 * empty view, and a cooldown in words.
 */
import { mergeActions } from '../../../modes/merge/actions';
import { useRewardedReady } from '../../kit';
import { flyTo } from '../pop/FlyLayer';
import { PopButton, type PressPoint } from '../pop/PopButton';
import { cooldownParts } from '../sheets/views';
import { S } from '../strings';
import { useAdFree } from '../useMerge';
import { Row } from './parts';
import { useShop } from './scope';
import type { BoostsView } from './views';

/** A cooldown on the play clock in words ("4 min", "30 s"). */
export function wait(seconds: number): string {
  const p = cooldownParts(seconds);
  return p.unit === 'min' ? S.sheets.minutes(p.n) : S.sheets.seconds(p.n);
}

export const NO_BOOSTS: BoostsView = { fillOk: false, fillWait: 0, fillCounter: -1, rushOk: false, rushTake: false, rushWait: 0, dragonOk: false, dragonTake: false, dragonWait: 0, dragonOut: false, dragonDue: false, stonesOk: false, stonesWait: 0, giftBonus: 0, skipHint: false };

/** The rewarded video that gives Moonstones (nothing when the game gives none). */
export function FreeStonesRow({ b }: { b: BoostsView }) {
  const { cfg, toast, stonesTo } = useShop();
  const adReady = useRewardedReady();
  const free = useAdFree();
  const n = cfg.merge.shop.freeStones;
  if (n <= 0) return null;
  const onPress = async (at: PressPoint) => {
    if (await mergeActions.watchAd('stones')) {
      flyTo({ icon: 'art:moonstone', from: at, to: stonesTo, count: Math.min(8, n), pulse: 'stones' });
      toast(S.shop.stonesGot(String(n)), 'art:moonstone');
    }
  };
  return (
    <Row icon="art:moonstone" title={S.shop.freeStones} what={S.shop.freeStonesWhat(n)} note={b.stonesWait > 0 ? S.sheets.adReadyAfter(wait(b.stonesWait)) : undefined}>
      <PopButton size="sm" tone="sky" icon={free ? undefined : 'art:video'} label={free ? S.shop.take : S.shop.watch} enabled={b.stonesOk && adReady} sub={!adReady ? S.sheets.adNotLoaded : undefined} onPress={onPress} hug />
    </Row>
  );
}
