/**
 * The Opening Night Pack shown once by itself (Decision M57, docs/design/market-monetization.md).
 *
 * The rules say when it is due (`R.welcomeOffer`: the opening is over, a first dozen tickets are
 * paid, it is on sale, not owned, never shown). This file only waits for a calm moment (nothing
 * open, no finger down, a breath after the last touch, so the payout that made it due has played
 * out), marks it shown through the store action and opens the sheet. It never comes back by
 * itself: from then on the pack lives in the Shop's Offers. There is no timer on it and no "last
 * chance": closing it costs nothing, and the sheet says so.
 *
 * The card is the Shop's own (`WelcomeCard`): one price, one button, the same words.
 */
import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as R from '../../../engine/merge';
import { mergeActions } from '../../../modes/merge/actions';
import { overlays } from '../../../state/overlays';
import { ShopScope, WelcomeCard } from '../shop/Shop';
import { S } from '../strings';
import { useMergeUi } from '../uiState';
import { useMerge } from '../useMerge';
import { Btn, INK, MergeSheet, Txt, useType } from './parts';

/** How long the board must have been left alone before the offer may come up, ms. */
const CALM_MS = 2200;
/** How often a due offer looks for its moment, ms. */
const LOOK_MS = 600;

function useOfferWhenCalm(due: boolean) {
  useEffect(() => {
    if (!due) return;
    const id = setInterval(() => {
      const u = useMergeUi.getState();
      if (u.sheet !== null || u.spoke !== null || u.fingerDown || u.armed !== null || u.chip !== null) return;
      if (overlays.anyOpen() || Date.now() - u.touchedAt < CALM_MS || overlays.msSinceClose() < CALM_MS) return;
      // Marked first (and saved): an app closed with the sheet up must not show it again.
      if (mergeActions.markWelcomeShown()) u.openSheet({ type: 'welcome' });
    }, LOOK_MS);
    return () => clearInterval(id);
  }, [due]);
}

export function WelcomeSheet() {
  const ty = useType();
  const insets = useSafeAreaInsets();
  const open = useMergeUi((s) => s.sheet?.type === 'welcome');
  const state = useMerge((c, g) => R.welcomeOffer(c, g), 'early');
  useOfferWhenCalm(state === 'due');
  const close = useMergeUi.getState().closeSheet;
  // Bought: the sheet has nothing left to offer.
  useEffect(() => {
    if (open && state === 'owned') close();
  }, [open, state, close]);
  return (
    <MergeSheet visible={open} onClose={close} title={S.shop.welcomeTitle} icon="art:welcome" footer={<Btn label={S.shop.welcomeLater} kind="plain" onPress={close} />}>
      <ShopScope toastTop={insets.top + 60}>
        <View style={styles.body}>
          <Txt size={ty.body} color={INK.soft} center>
            {S.shop.welcomeLead}
          </Txt>
          <WelcomeCard note={S.shop.welcomeNoteSheet} />
        </View>
      </ShopScope>
    </MergeSheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: 10 },
});
