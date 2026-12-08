/**
 * "Purchases on this phone" (docs/design/market-round2.md 5.6), opened from Settings: where a player
 * can see what was bought and what it gave. A list from the rules' `paidList`: on top the purchases
 * still waiting for the store's answer or not arrived; under them every granted purchase of
 * something that is used up (a pack of Moonstones, the Moon Pack, a Moon Card), newest first, with
 * the store's own date (nothing is printed when the store gave none) and what it gave. The rows are
 * built by ../shop/views.ts `purchaseRows` (pure, tested); this file only lays them out: plain views
 * with the kit's cached icons and plain text, never a canvas a row.
 *
 * Nothing here can be pressed but the sheet's own close: it is a record, not a shop.
 */
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import * as R from '../../../engine/merge';
import { MergeIcon } from '../art/MergeIcon';
import { purchaseRows, type PurchaseRow } from '../shop/views';
import { S } from '../strings';
import { useMergeUi } from '../uiState';
import { useMerge, useMergeCfg } from '../useMerge';
import { INK, MergeSheet, Txt, useType } from './parts';

export function PurchasesSheet() {
  const open = useMergeUi((s) => s.sheet?.type === 'purchases');
  const close = () => useMergeUi.getState().closeSheet();
  return (
    <MergeSheet visible={open} onClose={close} title={S.paid.listTitle}>
      {open ? <PurchasesBody /> : null}
    </MergeSheet>
  );
}

function PurchasesBody() {
  const ty = useType();
  const cfg = useMergeCfg();
  // The rules keep this list per `merge.paid`: the same object until a purchase changes it.
  const list = useMerge<R.PaidList | null>((c, g) => R.paidList(c, g), null);
  const rows = useMemo(() => (cfg && list ? purchaseRows(cfg, list) : []), [cfg, list]);
  return (
    <>
      <Txt size={ty.small} color={INK.soft}>
        {S.paid.listLead}
      </Txt>
      {rows.length === 0 ? (
        <View style={styles.none}>
          <Txt size={ty.body} color={INK.faint} center>
            {S.paid.listNone}
          </Txt>
        </View>
      ) : (
        rows.map((row) => <Row key={row.key} row={row} />)
      )}
      <View style={styles.pad} />
    </>
  );
}

/** One purchase: its picture, what was bought and the store's date, what it gave or where it stands. */
function Row({ row }: { row: PurchaseRow }) {
  const ty = useType();
  const open = row.state !== 'done';
  const second = [row.what, row.note].filter(Boolean);
  return (
    <View style={[styles.row, open ? styles.open : null]} accessible accessibilityLabel={[row.title, row.date, ...second].filter(Boolean).join('. ')}>
      <MergeIcon icon={row.icon} size={36} />
      <View style={styles.words}>
        <View style={styles.head}>
          <Txt size={ty.body} bold style={styles.title}>
            {row.title}
          </Txt>
          {row.date ? (
            <Txt size={ty.tiny} color={INK.faint}>
              {row.date}
            </Txt>
          ) : null}
        </View>
        {second.map((line, i) => (
          <Txt key={i} size={ty.small} color={open && i === 0 ? INK.warn : INK.soft} bold={open && i === 0}>
            {line}
          </Txt>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7, paddingHorizontal: 10, borderRadius: 13, backgroundColor: INK.card, borderWidth: 2, borderColor: INK.cardEdge },
  open: { borderColor: INK.rim },
  words: { flex: 1, minWidth: 0, gap: 1 },
  head: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  title: { flex: 1, minWidth: 0 },
  none: { paddingVertical: 18 },
  pad: { height: 2 },
});
