/**
 * scripts/content/build-night.py, the part a test can hold without playing a bot
 * (docs/design/market-round2.md section 6; the review of 9 December 2026, ruling G).
 *
 * The script refuses a trace whose bot holds a Moonstone it could only have bought or claimed. That
 * refusal reads four names of the trace's Moonstone ledger (and 'spend'); a ledger that lacked them
 * used to pass as "nothing from there". Now:
 * - the script's own `--selftest` holds the refusal against made-up ledgers (a ledger that lacks a
 *   name the check reads, or holds no number there, is refused), with no bot and no file written;
 * - the names the script knows are the rules' own: every source of the rules' ledger, and as "paid"
 *   exactly the sources the bot's own list names. A name changed on one side fails here first.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import night from '../../games/night-market/game.json';
import { GameConfigSchema } from '../../src/config/schema';
import { freshState } from '../../src/engine/fixtures/merge';
import type * as R from '../../src/engine/merge';
import { PAID_STONE_SOURCES } from '../../src/engine/merge/bot';
import { withMergeContent } from '../../src/engine/mergeMode';

const ROOT = path.resolve(__dirname, '..', '..');
const SCRIPT = 'scripts/content/build-night.py';
const GAME = path.join(ROOT, 'games', 'night-market', 'game.json');
const source = fs.readFileSync(path.join(ROOT, SCRIPT), 'utf8');

/** The one line `NAME = {...}` of the script. */
function lineOf(name: string): string {
  const line = new RegExp(`^${name} = \\{(.*)\\}$`, 'm').exec(source);
  if (!line) throw new Error(`${SCRIPT} has no line "${name} = {...}"`);
  return line[1];
}
/** The names of a Python set written on one line, and the keys of a dict written on one line. */
const setOf = (name: string): string[] => [...lineOf(name).matchAll(/'([A-Za-z]+)'/g)].map((m) => m[1]);
const keysOf = (name: string): string[] => [...lineOf(name).matchAll(/'([A-Za-z]+)'\s*:/g)].map((m) => m[1]);

describe('build-night.py: the Moonstone ledger of a trace', () => {
  it('its --selftest passes: a ledger that lacks a name the check reads is refused, with no bot and nothing written', () => {
    const before = fs.readFileSync(GAME);
    // --check beside it: whatever else stands on the line, this run writes nothing.
    const out = execFileSync('python3', ['-I', SCRIPT, '--check', '--selftest'], { cwd: ROOT, encoding: 'utf8', timeout: 60_000 });
    const said = /^selftest: (\d+) case\(s\), (\d+) failed$/m.exec(out);
    expect(said, out).not.toBeNull();
    expect(Number(said?.[1])).toBeGreaterThanOrEqual(24);
    expect(Number(said?.[2])).toBe(0);
    expect(out).not.toMatch(/FAILED/);
    expect(fs.readFileSync(GAME).equals(before)).toBe(true);
  }, 60_000);

  it('the self-test holds the cases of the review: the start only, each name missing, a count that is no number', () => {
    for (const held of ["{'start': 10}", "without('pack')", "without('moonPack')", "without('card')", "without('moon')", "without('spend')", 'pack=None', "card='0'", 'moon=True']) expect(source, held).toContain(held);
    // It is asked before anything else of the script's main: no bot is started and no gate is read ahead of it.
    const main = source.slice(source.indexOf("if __name__ == '__main__':"));
    expect(main.indexOf("if '--selftest' in sys.argv:")).toBeGreaterThan(0);
    expect(main.indexOf("if '--selftest' in sys.argv:")).toBeLessThan(main.indexOf('act = float('));
    expect(main.indexOf("if '--selftest' in sys.argv:")).toBeLessThan(main.indexOf('gates('));
  });

  it('the names the script knows are the rules\' own: every source of the ledger, and as paid exactly the bot\'s list', () => {
    const cfg = withMergeContent(GameConfigSchema.parse(night)) as unknown as R.MergeConfig;
    const ledger = freshState(cfg).merge.mstats.stones;
    expect(setOf('STONE_SOURCES').sort()).toEqual(Object.keys(ledger).sort());
    expect(keysOf('PAID_STONES').sort()).toEqual([...PAID_STONE_SOURCES].sort());
    expect(keysOf('PAID_STONES')).toHaveLength(4);
    // Every name is a number in the rules' ledger from the first moment of a game: what the check asks of a trace.
    for (const name of [...keysOf('PAID_STONES'), 'spend']) expect(typeof (ledger as Record<string, unknown>)[name], name).toBe('number');
    // What the check reads: the four paid names and the spend.
    expect(source).toMatch(/^STONES_READ = sorted\(PAID_STONES\) \+ \['spend'\]$/m);
    expect(source).toContain('unread = [s for s in STONES_READ if not is_count(ledger.get(s))]');
  });
});
