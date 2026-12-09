/**
 * The press rule of the kit's ArmButton (./arm.ts; docs/design/market-round2.md 5.3): a step that
 * cannot be undone is never taken by the taps meant for the button that stood there a moment ago.
 */
import { describe, expect, it } from 'vitest';
import { appeared, armPress, disarmed, isArmed, type ArmPress, type ArmRule, type ArmState } from './arm';

/** The Loyalty Card's "Next card": 700 ms of quiet, armed for 8 s. */
const NEXT: ArmRule = { quiet: 700, hold: 8000 };

/** Presses at the given times on a button that appeared at 0: what each did, and the state left. */
function run(rule: ArmRule, times: readonly number[], from: ArmState = appeared(0)): { did: ArmPress[]; state: ArmState } {
  let state = from;
  const did: ArmPress[] = [];
  for (const t of times) {
    const r = armPress(state, t, rule);
    did.push(r.does);
    state = r.next;
  }
  return { did, state };
}

describe('the arm button with a quiet time', () => {
  it('three presses 120 ms apart on a button that has just appeared neither arm nor confirm', () => {
    const r = run(NEXT, [120, 240, 360]);
    expect(r.did).toEqual(['nothing', 'nothing', 'nothing']);
    expect(r.state).toEqual(appeared(0));
    expect(isArmed(r.state, 360, NEXT)).toBe(false);
    // The same taps landing at once (the frame the button appeared in) and to the last millisecond of the quiet time.
    expect(run(NEXT, [0, 1, 699]).did).toEqual(['nothing', 'nothing', 'nothing']);
  });

  it('a press after the quiet time arms', () => {
    const r = run(NEXT, [700]);
    expect(r.did).toEqual(['arm']);
    expect(r.state).toEqual({ since: 0, armedAt: 700 });
    expect(isArmed(r.state, 700, NEXT)).toBe(true);
    // Ignored presses before it change nothing: the quiet time counts from the appearing, not from them.
    expect(run(NEXT, [120, 240, 360, 700]).did).toEqual(['nothing', 'nothing', 'nothing', 'arm']);
  });

  it('a second press inside the quiet time after arming does nothing, and one after it confirms', () => {
    const armed = run(NEXT, [900]).state;
    const early = run(NEXT, [1020, 1140, 1599], armed);
    expect(early.did).toEqual(['nothing', 'nothing', 'nothing']);
    expect(early.state).toEqual(armed);
    expect(isArmed(early.state, 1599, NEXT)).toBe(true);
    const late = run(NEXT, [1020, 1600], armed);
    expect(late.did).toEqual(['nothing', 'confirm']);
    // Having acted it is as new: not armed, and quiet again from that moment.
    expect(late.state).toEqual(appeared(1600));
    expect(run(NEXT, [1700], late.state).did).toEqual(['nothing']);
  });

  it('a double tap arms at most: its two presses are never the two decisions', () => {
    // A double tap after the quiet time: the first arms, the second (120 ms later) does nothing.
    expect(run(NEXT, [1000, 1120]).did).toEqual(['arm', 'nothing']);
    // Every pair of presses less than the quiet time apart, wherever it lands: never a confirm.
    for (let first = 0; first <= 9000; first += 50) {
      for (const gap of [1, 60, 120, 300, 699]) {
        expect(run(NEXT, [first, first + gap]).did).not.toContain('confirm');
      }
    }
  });

  it('the hold still disarms: a press after it arms again and never confirms', () => {
    const armed = run(NEXT, [1000]).state;
    expect(isArmed(armed, 1000 + 7999, NEXT)).toBe(true);
    expect(isArmed(armed, 1000 + 8000, NEXT)).toBe(false);
    // The last moment of the hold still confirms.
    expect(run(NEXT, [1000 + 7999], armed).did).toEqual(['confirm']);
    // After it (the screen's timer late or not) the press arms again, and its own quiet time and hold start there.
    const again = run(NEXT, [1000 + 8000], armed);
    expect(again.did).toEqual(['arm']);
    expect(again.state).toEqual({ since: 0, armedAt: 9000 });
    expect(run(NEXT, [9100], again.state).did).toEqual(['nothing']);
    expect(run(NEXT, [9700], again.state).did).toEqual(['confirm']);
    // What the screen's timer does when the hold runs out: the same button, not armed.
    expect(disarmed(armed)).toEqual({ since: 0, armedAt: null });
    expect(disarmed(appeared(5))).toEqual(appeared(5));
  });

  it('a button that becomes enabled has appeared then: the quiet time runs again', () => {
    // It stood disabled since 0 and became enabled at 5,000 (the caller hands the rule `appeared(5000)`).
    const r = run(NEXT, [5100, 5699, 5700], appeared(5000));
    expect(r.did).toEqual(['nothing', 'nothing', 'arm']);
  });

  it('with no quiet time it is the plain two presses: the first arms, the next confirms', () => {
    const plain: ArmRule = { quiet: 0, hold: 4000 };
    expect(run(plain, [0, 1]).did).toEqual(['arm', 'confirm']);
    expect(run(plain, [10, 4009]).did).toEqual(['arm', 'confirm']);
    expect(run(plain, [10, 4010]).did).toEqual(['arm', 'arm']);
    expect(run(plain, [10, 20, 30, 40]).did).toEqual(['arm', 'confirm', 'arm', 'confirm']);
  });
});
