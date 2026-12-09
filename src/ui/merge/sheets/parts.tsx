/**
 * What every merge sheet is built from (spec 4.4, 4.5, 4.6; the tactile kit of Decision M56, ../pop):
 * - `MergeSheet`: the bottom sheet. It springs up on the UI thread (one clock, stopped once in
 *   place), dims the street a little (a tap there closes it), and registers with the overlay
 *   manager (`useOverlay`, src/state/overlays.ts) so popups and hints wait: one dialog at a time,
 *   because uiState holds one `sheet`. Nothing animates once it is closed: it unmounts.
 * - `useType`: font sizes by hand from the font scale (text has allowFontScaling={false}, so the
 *   1.3 check of 10.1 is what the phone shows).
 * - `Txt` (running text), `Card` (a plate with a lip, an icon on its left, and `below` it what
 *   needs the card's whole width), `Btn` (the kit's button:
 *   gold with a coin and its price for a purchase, sky with the video mark for a rewarded ad, night
 *   for a plain one; slate when it cannot be done, and when coins are what is missing a press leads
 *   to the Shop's coin pouches), `Pill` (a small ribbon).
 * Colours are the kit's (../pop/tokens.ts) over the art kit's night. Owned by the bars package
 * (BARS, 7a); the spokes and platform packages build their sheets from these too.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { fx } from '../../../services/fx';
import { useOverlay } from '../../kit';
import { MergeIcon } from '../art/MergeIcon';
import { barScale } from '../hud/barMetrics';
import { useFontScale } from '../hud/fontScale';
import { PopButton, PopSquare, type PressPoint } from '../pop/PopButton';
import { Flag, Plate } from '../pop/PopPanel';
import { PopText } from '../pop/PopText';
import { POP, fade, type Tone } from '../pop/tokens';
import { S } from '../strings';
import { useMergeUi } from '../uiState';
import { CARD_GAP, CARD_PAD, COMPACT_UNDER, HEADER_GAP, HEADER_PAD, HEAD_CLOSE, HEAD_ICON, PANEL_EDGE, SHEET_PAD, sheetType, titleRoom } from './metrics';

/** On the web a drag that starts over sheet text must not select it (phones never select). */
export const NO_SELECT = (Platform.OS === 'web' ? { userSelect: 'none' } : {}) as ViewStyle;

/** The sheets' colours (the kit's tokens, by the names the sheets have always used). */
export const INK = {
  panel: POP.panel,
  card: POP.card,
  cardEdge: POP.ink,
  rim: POP.panelEdge,
  text: POP.paper,
  soft: POP.paperSoft,
  faint: POP.paperDim,
  amber: POP.gold,
  amberText: POP.ink,
  teal: POP.sky,
  tealEdge: POP.ink,
  off: '#5C638C',
  offText: POP.paperSoft,
  good: POP.jade,
  warn: '#FFD98A',
};

/** Font sizes of the sheets, by hand from the font scale (0.85 to 1.35). */
export function useType() {
  const fs = useFontScale();
  const { height } = useWindowDimensions();
  const k = barScale(fs);
  const compact = height < COMPACT_UNDER;
  return { k, compact, ...sheetType(k, compact) };
}

/** Text of the sheets: never scaled by the system (sized by `useType`), ink of the palette. */
export function Txt({ children, size, color = INK.text, bold, lines, style, center }: { children: ReactNode; size: number; color?: string; bold?: boolean; lines?: number; style?: StyleProp<TextStyle>; center?: boolean }) {
  return (
    <Text allowFontScaling={false} numberOfLines={lines} style={[{ color, fontSize: size, fontWeight: bold ? '700' : '400' }, center ? styles.center : null, style]}>
      {children}
    </Text>
  );
}

/**
 * A block of a sheet: a plate of the kit with its lip, an optional icon on the left with the
 * card's sentences and buttons beside it. `below`: what stands under both, the card's whole width
 * (a row of two buttons needs it: beside the picture an ad button is too narrow for its words on a
 * 360 pt phone, ./metrics.ts).
 */
export function Card({ children, icon, iconSize = 44, style, below }: { children: ReactNode; icon?: string; iconSize?: number; style?: StyleProp<ViewStyle>; below?: ReactNode }) {
  const row = (
    <>
      {icon ? (
        <View style={[styles.cardIcon, { width: iconSize }]}>
          <MergeIcon icon={icon} size={iconSize} />
        </View>
      ) : null}
      <View style={styles.cardBody}>{children}</View>
    </>
  );
  if (!below) {
    return (
      <Plate color={POP.card} lip={POP.cardDeep} depth={4} radius={15} style={style} inner={styles.card}>
        {row}
      </Plate>
    );
  }
  return (
    <Plate color={POP.card} lip={POP.cardDeep} depth={4} radius={15} style={style} inner={styles.cardStack}>
      <View style={styles.cardRow}>{row}</View>
      {below}
    </Plate>
  );
}

type BtnKind = 'buy' | 'ad' | 'plain' | 'go' | 'stones';

const KIND_TONE: Record<BtnKind, Tone> = { buy: 'gold', ad: 'sky', plain: 'night', go: 'jade', stones: 'plum' };

/**
 * A button of a sheet (the kit's PopButton): a label and, for a purchase, its price beside a coin.
 * `enabled` false makes it slate and it answers a press with the soft crumple (the reason is
 * printed beside it by the caller, or in `sub`); with `short` (coins are what is missing: the
 * amount still to earn, printed as "4.65K to go") that press opens the Shop at the coin pouches. `kind`: 'buy' gold (coins), 'ad' sky with the video mark, 'go'
 * green (free, collect, confirm), 'stones' plum (Moonstones), 'plain' night.
 * A PRICE in Moonstones is not this button's: it is `StoneButton` (../shop/parts.tsx), which asks
 * before it spends and says under itself what the price is in money (docs/design/market-round2.md
 * 5.8: "about $0.07", the store's own currency); the stall's and the ticket's sheets use it.
 * `target`: the hint key it registers (src/ui/hints/targets.ts).
 */
export function Btn({ label, price, onPress, enabled = true, kind = 'buy', target, style, sub, short, priceIcon, size = 'md', pulse, noVideo }: { label: string; price?: string; onPress: (at: PressPoint) => void; enabled?: boolean; kind?: BtnKind; target?: string; style?: StyleProp<ViewStyle>; sub?: string; short?: string | false; priceIcon?: string; size?: 'sm' | 'md' | 'lg'; pulse?: boolean; noVideo?: boolean }) {
  return (
    <PopButton
      label={label}
      price={price ? { icon: priceIcon ?? (kind === 'stones' ? 'art:moonstone' : 'art:coin'), text: price } : undefined}
      icon={kind === 'ad' && !noVideo ? 'art:video' : undefined}
      tone={KIND_TONE[kind]}
      size={size}
      enabled={enabled}
      onPress={onPress}
      onDenied={short ? () => useMergeUi.getState().openShop('boosts') : undefined}
      target={target}
      sub={!enabled && short ? (sub ?? S.sheets.toGo(short)) : sub}
      pulse={pulse}
      style={style}
      accessibilityLabel={price ? `${label}, ${price} ${S.sheets.coinsLabel}` : label}
    />
  );
}

/** A small slanted ribbon (NEW, filled, yours). */
export function Pill({ label, color, text }: { label: string; color?: string; text?: string }) {
  void text;
  return <Flag label={label} tone={color === INK.good ? 'jade' : color === INK.off ? 'slate' : 'gold'} size={11} />;
}

const SLIDE_MS = 240;

interface SheetProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  /** An "art:" or "beast:" icon beside the title. */
  icon?: string;
  children: ReactNode;
  /** Pinned under the scrolling content (the main button). */
  footer?: ReactNode;
}

/**
 * The merge bottom sheet (4.4): up to 82 % of the screen, its content scrolls, the footer stays.
 * Plays `ui_open` and `ui_close` (6.2: paper slides). Its icon stands over the panel's top edge.
 */
export function MergeSheet({ visible, onClose, title, icon, children, footer }: SheetProps) {
  const ty = useType();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  useOverlay(visible);
  const [mounted, setMounted] = useState(visible);
  const y = useSharedValue(height);
  const dim = useSharedValue(0);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (visible) {
      setMounted(true);
      wasOpen.current = true;
      fx.play('ui_open');
      // A spring with a little overshoot: the sheet arrives, it does not just stop.
      y.value = withSpring(0, { damping: 17, stiffness: 230, mass: 0.8 });
      dim.value = withTiming(1, { duration: SLIDE_MS });
      return;
    }
    if (!wasOpen.current) return;
    wasOpen.current = false;
    fx.play('ui_close');
    y.value = withTiming(height, { duration: SLIDE_MS * 0.8, easing: Easing.in(Easing.cubic) });
    dim.value = withTiming(0, { duration: SLIDE_MS * 0.8 });
    const t = setTimeout(() => setMounted(false), SLIDE_MS);
    return () => clearTimeout(t);
    // height only matters for the next slide
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);
  const panelStyle = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  const dimStyle = useAnimatedStyle(() => ({ opacity: dim.value }));
  if (!mounted) return null;
  const iconSize = HEAD_ICON;
  return (
    <View style={[StyleSheet.absoluteFill, NO_SELECT]} pointerEvents={visible ? 'box-none' : 'none'}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.dim, dimStyle]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel={S.sheets.close} />
      </Animated.View>
      <Animated.View style={[styles.panelWrap, { maxHeight: Math.round(height * 0.82) + 40 }, panelStyle]}>
        <View style={[styles.panel, { maxHeight: Math.round(height * 0.82), paddingBottom: Math.max(insets.bottom, 10) + 40 }]}>
          <View pointerEvents="none" style={styles.panelLight} />
          <View style={styles.header}>
            {icon ? (
              <View style={[styles.headIcon, { width: iconSize, height: iconSize }]}>
                <MergeIcon icon={icon} size={iconSize} />
              </View>
            ) : null}
            {/* Fitted to the room this phone's header has (it was fitted to 280 pt: "The badger's tic…" on a 360 pt phone at a large font scale). */}
            <PopText size={ty.title} align="left" style={styles.title} fit={titleRoom(width, !!icon)}>
              {title}
            </PopText>
            <PopSquare label={S.sheets.close} tone="ember" size={HEAD_CLOSE} onPress={onClose}>
              <View style={styles.cross}>
                <View style={[styles.crossBar, { transform: [{ rotate: '45deg' }] }]} />
                <View style={[styles.crossBar, { transform: [{ rotate: '-45deg' }] }]} />
              </View>
            </PopSquare>
          </View>
          <ScrollView style={styles.body} contentContainerStyle={styles.bodyContent} bounces={false} showsVerticalScrollIndicator={false}>
            {children}
          </ScrollView>
          {footer ? <View style={styles.footer}>{footer}</View> : null}
        </View>
      </Animated.View>
    </View>
  );
}

/**
 * A sheet's last parameter while it slides out: `param` is what the sheet was opened with (a chain, a
 * counter), kept after uiState closed it so the content does not vanish mid-slide.
 */
export function useLastParam<T>(param: T | null): T | null {
  const last = useRef<T | null>(param);
  if (param !== null) last.current = param;
  return param ?? last.current;
}

const styles = StyleSheet.create({
  center: { textAlign: 'center' },
  dim: { backgroundColor: fade('#000000', 0.5) },
  // The panel runs 40 pt below the screen, so the spring's overshoot never shows a gap under it.
  panelWrap: { position: 'absolute', left: 0, right: 0, bottom: -40 },
  panel: {
    backgroundColor: POP.panel,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderWidth: PANEL_EDGE,
    borderBottomWidth: 0,
    borderColor: POP.ink,
    overflow: 'hidden',
  },
  panelLight: { position: 'absolute', left: 18, right: 18, top: 2, height: 3, borderRadius: 2, backgroundColor: fade(POP.panelEdge, 0.9) },
  header: { flexDirection: 'row', alignItems: 'center', gap: HEADER_GAP, paddingHorizontal: HEADER_PAD, paddingTop: 12, paddingBottom: 8, minHeight: 60 },
  headIcon: { alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1 },
  cross: { width: 16, height: 16, alignItems: 'center', justifyContent: 'center' },
  crossBar: { position: 'absolute', width: 17, height: 3.5, borderRadius: 2, backgroundColor: POP.white },
  body: { flexGrow: 0, flexShrink: 1, minHeight: 0 },
  bodyContent: { paddingHorizontal: SHEET_PAD, paddingBottom: 10, gap: 10 },
  footer: { paddingHorizontal: SHEET_PAD, paddingTop: 8, gap: 8 },
  card: { flexDirection: 'row', gap: CARD_GAP, padding: CARD_PAD },
  // With a part below: the row of the picture and the body, then that part, as far apart as the body's own lines.
  cardStack: { padding: CARD_PAD, gap: 5 },
  cardRow: { flexDirection: 'row', gap: CARD_GAP },
  cardIcon: { alignItems: 'center', paddingTop: 2 },
  cardBody: { flex: 1, gap: 5, minWidth: 0 },
});
