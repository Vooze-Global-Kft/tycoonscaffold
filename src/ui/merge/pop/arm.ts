/**
 * The press rule of the kit's ArmButton (./PopButton.tsx; docs/design/market-round2.md 5.3), as a
 * pure function: a button for a step that cannot be undone arms on one press and acts on the next,
 * and with a quiet time neither press can be one of a run of fast taps meant for something else.
 *
 * - A press less than `quiet` ms after the button appeared (it mounted, or became enabled) does
 *   nothing: the taps a player was already making at that place (a Claim that stood there a moment
 *   ago) do not arm it.
 * - A press less than `quiet` ms after it armed does nothing: the tap that arms it and the tap that
 *   acts are two decisions, never one double tap.
 * - `hold` ms after arming it is unarmed again, whether or not a timer has told the screen so: the
 *   rule reads the time, so a late timer never lets a stale second press act.
 *
 * Times are milliseconds of whatever clock the caller reads (one that never runs backwards); the
 * rule holds none. `hold` is longer than `quiet`, or the second press could never act.
 */

/** What the button remembers between presses. */
export interface ArmState {
  /** When it appeared: it mounted, it became enabled, or it acted. */
  readonly since: number;
  /** When it armed; null while it is not armed. */
  readonly armedAt: number | null;
}

export interface ArmRule {
  /** The quiet time after appearing and after arming, ms (0: none). */
  readonly quiet: number;
  /** How long it stays armed, ms. */
  readonly hold: number;
}

/** What a press does: nothing (it fell in a quiet time), arms the button, or acts. */
export type ArmPress = 'nothing' | 'arm' | 'confirm';

/** The button as it appears at `now`: not armed, its quiet time running. */
export const appeared = (now: number): ArmState => ({ since: now, armedAt: null });

/** Whether it is armed at `now`: armed, and its hold has not run out. */
export function isArmed(s: ArmState, now: number, rule: ArmRule): boolean {
  return s.armedAt !== null && now - s.armedAt < rule.hold;
}

/** The button once its hold has run out (or the caller's timer says so): not armed, appeared when it did. */
export const disarmed = (s: ArmState): ArmState => (s.armedAt === null ? s : { since: s.since, armedAt: null });

/** What a press at `now` does, and what the button remembers after it. */
export function armPress(s: ArmState, now: number, rule: ArmRule): { does: ArmPress; next: ArmState } {
  if (!isArmed(s, now, rule)) {
    const idle = disarmed(s);
    if (rule.quiet > 0 && now - idle.since < rule.quiet) return { does: 'nothing', next: idle };
    return { does: 'arm', next: { since: idle.since, armedAt: now } };
  }
  if (rule.quiet > 0 && now - (s.armedAt as number) < rule.quiet) return { does: 'nothing', next: s };
  // It acted: whatever stands here next has appeared now.
  return { does: 'confirm', next: appeared(now) };
}
