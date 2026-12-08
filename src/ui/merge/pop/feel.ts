/**
 * How the kit feels under a finger, in one place:
 * - `pressIn()`: a control goes down (the fx key `press`: a felt pad, a light haptic) and the idle
 *   firefly's clock restarts (uiState.touched);
 * - `denied()`: a control that cannot be used was pressed (`ui_denied`: a soft crumple, a light haptic);
 * - `pulse`: "something just landed here". A plain emitter by key ('purse', 'stones', 'gift',
 *   'shop', 'sparks'): the play canvas and the fly layer announce a landing, and whatever shows that
 *   thing gives a small bump (`usePulse`). Nothing re-renders: the bump is a shared value.
 * - `holdPurse(coins, ms)`: coins a ticket just paid are on their way to the purse as flying coins;
 *   until the first one lands the purse's figure keeps them back (`usePurseHeld`), then counts up.
 *   A matter of what the figure shows for under a second: the purse itself (the rules' cash, what
 *   every button checks) has them from the moment the ticket is paid.
 *
 * Sound and haptics only through the fx service (AGENTS.md).
 */
import { useEffect, useSyncExternalStore } from 'react';
import { useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { fx } from '../../../services/fx';
import { useMergeUi } from '../uiState';

export function pressIn(): void {
  useMergeUi.getState().touched();
  fx.play('press');
}

export function denied(): void {
  fx.play('ui_denied');
}

/**
 * 'none' is never pulsed (a part that takes a key but has nothing landing on it). 'loyalty' is the
 * Loyalty Card's chip (a mark landed). There is no key for the Moon Pack on purpose: nothing flies
 * to it and nothing bumps for it (docs/design/market-round2.md 5.0, 5.1).
 */
export type PulseKey = 'purse' | 'stones' | 'gift' | 'shop' | 'sparks' | 'goal' | 'loyalty' | 'none';

const listeners = new Map<PulseKey, Set<(strength: number) => void>>();

export const pulse = {
  /** `strength` 0..1: how big the bump is (a coin landing 0.5, a purchase 1). */
  emit(key: PulseKey, strength = 0.6): void {
    listeners.get(key)?.forEach((l) => l(strength));
  },
  subscribe(key: PulseKey, listener: (strength: number) => void): () => void {
    let set = listeners.get(key);
    if (!set) listeners.set(key, (set = new Set()));
    set.add(listener);
    return () => {
      set.delete(listener);
    };
  },
};

/** An animated style that bumps (a quick swell, then a springy settle) whenever `key` is pulsed. */
export function usePulse(key: PulseKey) {
  const s = useSharedValue(1);
  useEffect(
    () =>
      pulse.subscribe(key, (strength) => {
        s.value = withSequence(withTiming(1 + 0.22 * Math.max(0.2, Math.min(1, strength)), { duration: 70 }), withSpring(1, { damping: 7, stiffness: 320, mass: 0.6 }));
      }),
    [key, s],
  );
  return useAnimatedStyle(() => ({ transform: [{ scale: s.value }] }));
}

// ----------------------------------------------------------------------------- coins on their way

let held = 0;
const heldListeners = new Set<() => void>();
const tellHeld = () => heldListeners.forEach((l) => l());

/** Keeps `coins` out of the purse's shown figure for `ms` (at most 3 s: a figure must never lag for long). */
export function holdPurse(coins: number, ms: number): void {
  if (!(coins > 0) || !(ms > 0)) return;
  held += coins;
  tellHeld();
  setTimeout(() => {
    held = Math.max(0, held - coins);
    tellHeld();
  }, Math.min(3000, ms));
}

const subscribeHeld = (l: () => void) => {
  heldListeners.add(l);
  return () => {
    heldListeners.delete(l);
  };
};
const readHeld = () => held;

/** Coins on their way to the purse right now (0 almost always). */
export function usePurseHeld(): number {
  return useSyncExternalStore(subscribeHeld, readHeld, readHeld);
}
