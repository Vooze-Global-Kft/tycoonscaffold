/**
 * The command line of the merge balance bot (Night Market; docs/design/market-design.md section 8).
 * The bots and every measurement are pure and live in the rules: src/engine/merge/bot.ts.
 *
 *   npx tsx scripts/content/merge-bot.ts --seed 12345 [--hours 12] [--bot active] [--act 1.5]
 *       [--sheet 3] [--seasons 10] [--set key=value ...] [--config file.json] [--json]
 *       [--days 21] [--table] [--quiet] [--pouch] [--tickets]
 *
 * --act     seconds per action (default 2.0, the reference of Decision M30; report 1.5 and 2.5 beside it);
 *           --sheet the seconds after an action that opens a sheet (default act + 1)
 * --bot     active | lazy | deliver | passive | checkin | idle | all | compare. "all" (also --gates) plays
 *           every bot one seed needs for every gate of 8.3 (the active run with its away probes,
 *           lazy, deliver-only from the active bot's minute 3, idle, check-in, passive, the four
 *           adversaries, the determinism check) and evaluates them. One bot alone evaluates what
 *           its own trace can show. "compare" prints (with --json) the incomes of one seed's paired
 *           comparisons of M30 (4): the active bot, the same at act + 0.001 s (the noise band), the lazy
 *           and deliver-only bots and three habits; build-night.py --paired runs it on 30 seeds.
 * --hours   play hours of the active run (default 3; with --seasons it stops at that many closes)
 * --days    days of the passive bot (default 21; 0 skips it), --no-adversaries, --no-others,
 *           --determinism <minutes> (default 10; 0 skips it): parts of "all" to leave out
 * --set     a field of the merge block at a RANGES path (`gift.coinPace=0.5`,
 *           `tickets.lineOddsEarly[0]=0.55`, `festival[0]=[{"chain":0,"tier":8}]`); the value is JSON.
 * --config  a game.json (with "mode"), or {"merge": {...}}, or a partial merge block, laid over the
 *           shipped games/night-market/game.json (objects merged, arrays replaced)
 * --json    one line for scripts: { seed, rows, hardMissed, aimsMissed, summary, tables, traces }; each of
 *           `traces` (also with "compare" and --tickets) names its bot and habits, its coin sources and its
 *           Moonstone ledger at the end of the run (`stones`: by source, and what was spent), which
 *           build-night.py checks: no bot may hold a Moonstone from a pack, the Moon Pack or the Loyalty Card
 * --table   the worked tables of 2.12 and 3.3 and the season times of 8.5 (text)
 * --pouch   only the measurement the coin pouches' paces come from (docs/design/market-monetization.md):
 *           the active bot of this seed for 2 h 15 min; at minutes 10, 30, 60 and 120 the pace unit U and
 *           the coins of the following 10 minutes, as coins per minute / U (with --json: one line). The bot
 *           buys no pouch: this is what a player earns by playing, the thing a pouch is priced against.
 * --tickets only the measurement the Loyalty Card and the Moon Pack are sized by (docs/design/market-round2.md
 *           3.1 and section 6): the active bot of this seed for 12 hours of play, three times: plain, with the
 *           habit notTonight ("Not tonight" whenever it is ready), and with the habit neverClose (the season
 *           is never closed). It prints the filled tickets and the card's marks at the end of each hour and,
 *           at hour 12, the two ratios of filled tickets, habit / plain (with --json: one line, with each
 *           run's Moonstone ledger). No bot claims a reward or buys anything: these are what play alone
 *           marks. build-night.py runs it on its five named seeds and reports the median ratio of each habit
 *           as an aim (at most 1.20). (--hours N plays another whole number of hours; the ratios are then
 *           at hour N.)
 *
 * Exit code 0 after a run (the gate is validate's and build-night.py's), 3 when the run stopped at a
 * rule that is not built yet (NotBuiltError: the message names it), 1 on a bad argument.
 */
import fs from 'node:fs';
import path from 'node:path';
import { GameConfigSchema } from '../../src/config/schema';
import * as R from '../../src/engine/merge';
import * as B from '../../src/engine/merge/bot';
import { withMergeContent } from '../../src/engine/mergeMode';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const games = require('../lib/games.js') as { ROOT: string; readGameJson: (id: string) => unknown };

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };

/** argv → flags; `--set` may repeat. */
export function parseArgs(argv: string[]): { flags: Record<string, string>; sets: string[] } {
  const flags: Record<string, string> = {};
  const sets: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) throw new Error(`unexpected argument "${a}"`);
    const key = a.slice(2);
    const next = argv[i + 1];
    const value = next !== undefined && !next.startsWith('--') ? (i++, next) : 'true';
    if (key === 'set') sets.push(value);
    else flags[key] = value;
  }
  return { flags, sets };
}

/** Sets `value` at a RANGES-style path (`a.b[1].c`) inside `obj`, creating objects on the way. */
export function setAt(obj: Record<string, Json>, p: string, value: Json): void {
  const parts = p.replace(/\[(\d+)\]/g, '.$1').split('.').filter(Boolean);
  let o: Record<string, Json> | Json[] = obj;
  for (let i = 0; i < parts.length - 1; i++) {
    const k = parts[i];
    const cur = (o as Record<string, Json>)[k];
    if (cur === null || typeof cur !== 'object') (o as Record<string, Json>)[k] = /^\d+$/.test(parts[i + 1]) ? [] : {};
    o = (o as Record<string, Json>)[k] as Record<string, Json>;
  }
  (o as Record<string, Json>)[parts[parts.length - 1]] = value;
}

function deepMerge(a: Json, b: Json): Json {
  if (b === null || typeof b !== 'object' || Array.isArray(b) || a === null || typeof a !== 'object' || Array.isArray(a)) return b;
  const out: { [k: string]: Json } = { ...a };
  for (const [k, v] of Object.entries(b)) out[k] = k in out ? deepMerge(out[k], v) : v;
  return out;
}

/** The config the bot plays: the shipped game.json, `--config` laid over it, then every `--set`. */
export function loadConfig(flags: Record<string, string>, sets: string[]): R.MergeConfig {
  let raw = JSON.parse(JSON.stringify(games.readGameJson(flags.game ?? 'night-market'))) as { [k: string]: Json };
  if (flags.config) {
    const extra = JSON.parse(fs.readFileSync(path.resolve(flags.config), 'utf8')) as { [k: string]: Json };
    if ('mode' in extra) raw = extra;
    else if ('merge' in extra) raw = deepMerge(raw, extra) as { [k: string]: Json };
    else raw = { ...raw, merge: deepMerge(raw.merge ?? {}, extra) };
  }
  const merge = (raw.merge ?? {}) as Record<string, Json>;
  for (const s of sets) {
    const i = s.indexOf('=');
    if (i <= 0) throw new Error(`--set needs key=value, got "${s}"`);
    const v = s.slice(i + 1);
    let value: Json;
    try {
      value = JSON.parse(v) as Json;
    } catch {
      value = v;
    }
    setAt(merge, s.slice(0, i), value);
  }
  raw.merge = merge;
  const cfg = withMergeContent(GameConfigSchema.parse(raw));
  if (!R.isMerge(cfg)) throw new Error('not a merge game');
  return cfg;
}

const pad = (s: string, n: number) => (s.length >= n ? s : s + ' '.repeat(n - s.length));

function printRows(rows: B.GateRow[]) {
  const w = Math.min(84, Math.max(...rows.map((r) => r.name.length)));
  for (const r of rows) {
    const mark = r.kind === 'report' ? ' ' : r.ok ? '✔' : r.kind === 'hard' ? '✖' : '!';
    console.log(`${mark} ${pad(r.kind, 6)} ${pad(r.name, w)}  ${pad(String(r.value), 28)}  aim ${r.aim}`);
  }
}

function printTables(all: B.AllRuns) {
  const A = all.active;
  const u = B.usefulPerMinute(A);
  console.log('\nM3: useful actions available per minute, minutes 0 to 9:', u.perMinute.join(' '), `· longest wait ${u.longestWait.toFixed(1)} s`);
  const cps = B.coinsPerSecond(A);
  console.log('c/s at minute:', Object.entries(cps).map(([m, v]) => `${m}: ${v.toFixed(2)}`).join('  '));
  const src = B.coinsBySource(A, A.t0, A.t0 + 10800);
  const tot = Object.values(src).reduce((a, b) => a + (b ?? 0), 0);
  console.log('coins by source, hours 0-3:', Object.entries(src).map(([k, v]) => `${k} ${(v ?? 0).toFixed(0)} (${(((v ?? 0) / Math.max(1, tot)) * 100).toFixed(1)} %)`).join(', '));
  console.log('\n8.5 season times (season clock, min): season | Tea Steamer Sweets Noodles Puffs | Festival | closed');
  for (const s of B.seasonTable(A)) console.log(`  ${String(s.season).padStart(2)} | ${s.stalls.slice(1).map((x) => (x === null ? '-' : x.toFixed(1))).join(' ')} | ${s.festival === null ? '-' : s.festival.toFixed(1)} | ${s.closed === null ? '-' : s.closed.toFixed(1)}`);
  if (all.passive) {
    const p = B.passiveDays(all.passive);
    console.log(`passive bot: Steamer day ${p.steamer}, Sweets day ${p.sweets}, Noodles day ${p.noodles}, Festival day ${p.festival}, seasons by day 7: ${p.seasons7}, by day 21: ${p.seasons21}`);
  }
}

function printWorked(A: B.Trace) {
  console.log('\n2.12 the first ten minutes (from the bot):');
  console.log('| Time | What happens | Spent | c/s |\n|---|---|---|---|');
  for (const w of B.firstTenMinutes(A)) console.log(`| ${Math.floor(w.from / 60)}:${String(w.from % 60).padStart(2, '0')} to ${Math.floor(w.to / 60)}:${String(w.to % 60).padStart(2, '0')} | ${w.events.join('; ') || '-'} | ${w.spent.toFixed(0)} | ${w.cps.toFixed(2)} |`);
  console.log('\n3.3 hours one to three (new things per window, from the bot):');
  console.log('| Window (min) | New things |\n|---|---|');
  for (const w of B.hoursOneToThree(A)) console.log(`| ${w.from} to ${w.to} | ${w.events.join(', ') || '-'} |`);
}

/**
 * What build-night.py reads of one trace: the bot and its habits, the coin sources, and the Moonstone
 * ledger at the end of the run (`stones`: by source, and what was spent). build-night.py refuses a
 * trace that holds a Moonstone from a pack, the Moon Pack or either side of the Loyalty Card
 * (market-round2.md section 6): the gates measure the game without paying and without claiming.
 */
function traceFacts(tr: B.Trace | undefined) {
  if (!tr) return null;
  const src = B.coinsBySource(tr);
  const habits = (Object.keys(tr.habits) as (keyof B.BotHabits)[]).filter((h) => tr.habits[h]);
  return { kind: tr.kind, habits, seconds: tr.t1 - tr.t0, unbooked: B.unbookedCoins(tr), sources: Object.keys(src), stones: tr.stones, tickets: tr.tickets.filter((t) => t.filled !== null).length, income: B.income(tr, -Infinity, Infinity, true) };
}

/** Minutes at which `--pouch` samples the pace unit, and the window after each, s. */
const POUCH_MINUTES = [10, 30, 60, 120];
const POUCH_WINDOW = 600;

/**
 * `--pouch`: U and the coins of the next 10 minutes at each sample minute, for the active bot. A
 * sample whose window crosses a season close is left out (U starts again with the season).
 */
export function pouchSamples(cfg: R.MergeConfig, seed: number, act: number): { minute: number; U: number; coins: number; perMinuteOverU: number; season: number }[] {
  const keepAt = POUCH_MINUTES.flatMap((m) => [m * 60, m * 60 + POUCH_WINDOW]);
  const run = B.runMergeBot(cfg, { kind: 'active', seed, act, hours: (Math.max(...keepAt) + 60) / 3600, keepAt });
  const out: { minute: number; U: number; coins: number; perMinuteOverU: number; season: number }[] = [];
  for (const minute of POUCH_MINUTES) {
    const a = run.states[minute * 60];
    const b = run.states[minute * 60 + POUCH_WINDOW];
    if (!a || !b || a.merge.season !== b.merge.season) continue;
    const U = R.paceUnit(cfg, a);
    const coins = b.lifetimeEarnings - a.lifetimeEarnings;
    if (U > 0) out.push({ minute, U, coins, perMinuteOverU: coins / (POUCH_WINDOW / 60) / U, season: a.merge.season });
  }
  return out;
}

/** The hours `--tickets` plays (market-round2.md section 6), and the three players it compares: the plain active bot and the two habits that fill more tickets without moving the game on (3.1). */
export const TICKET_HOURS = 12;
export const TICKET_PLAYERS: readonly { name: 'plain' | 'notTonight' | 'neverClose'; habits: B.BotHabits }[] = [
  { name: 'plain', habits: {} },
  { name: 'notTonight', habits: { notTonight: true } },
  { name: 'neverClose', habits: { neverClose: true } },
];

export interface TicketRun {
  player: (typeof TICKET_PLAYERS)[number]['name'];
  /** Filled tickets, the gold ones among them and the card's marks at the end of each hour (counted from the trace). */
  hours: ReturnType<typeof B.ticketsByHour>;
  /** The rules' own counts in the state kept at the last hour, and whether the trace's count is the same. */
  rules: { tickets: number; marks: number; agrees: boolean };
  trace: NonNullable<ReturnType<typeof traceFacts>>;
}

/**
 * `--tickets`: the three players of one seed, `hours` of play each, and at the last hour the filled
 * tickets of each habit over the plain bot's. What a ticket marks is the rules' own (`cardMarksFor`,
 * `shop.startAfterTickets`): with the Loyalty Card off the marks are 0 and the tickets still count.
 */
export function ticketRuns(cfg: R.MergeConfig, seed: number, act: number, hours = TICKET_HOURS): { runs: TicketRun[]; ratios: { notTonight: number; neverClose: number } } {
  const rule: B.MarkRule = { startAfter: cfg.merge.shop.startAfterTickets, ticket: R.cardMarksFor(cfg, { gold: false }), gold: R.cardMarksFor(cfg, { gold: true }) };
  const whole = Math.max(1, Math.floor(hours));
  const keepAt = Array.from({ length: whole }, (_, i) => (i + 1) * 3600);
  const runs = TICKET_PLAYERS.map(({ name, habits }): TicketRun => {
    const run = B.runMergeBot(cfg, { kind: 'active', seed, act, hours: whole, habits, keepAt });
    const rows = B.ticketsByHour(run.trace, whole, rule);
    const last = rows[rows.length - 1];
    const kept = run.states[whole * 3600] ?? run.game;
    const rules = { tickets: kept.merge.feats.tickets, marks: kept.merge.card.marks };
    return { player: name, hours: rows, rules: { ...rules, agrees: rules.tickets === last.tickets && rules.marks === last.marks }, trace: traceFacts(run.trace) as NonNullable<ReturnType<typeof traceFacts>> };
  });
  const at = (name: TicketRun['player']) => runs.find((r) => r.player === name)?.hours[whole - 1].tickets ?? 0;
  const over = (name: TicketRun['player']) => (at('plain') > 0 ? at(name) / at('plain') : NaN);
  return { runs, ratios: { notTonight: over('notTonight'), neverClose: over('neverClose') } };
}

function printTickets(seed: number, act: number, t: ReturnType<typeof ticketRuns>) {
  const hours = t.runs[0].hours.length;
  console.log(`merge bot · seed ${seed} · tickets · ${act} s an action · ${hours} h of play, three times: ${t.runs.map((r) => r.player).join(', ')}`);
  console.log(`hour | ${t.runs.map((r) => pad(`${r.player}: tickets (gold) marks`, 34)).join(' | ')}`);
  for (let h = 0; h < hours; h++) console.log(`${String(h + 1).padStart(4)} | ${t.runs.map((r) => pad(`${String(r.hours[h].tickets).padStart(5)} (${r.hours[h].gold}) ${r.hours[h].marks}`, 34)).join(' | ')}`);
  console.log(`at hour ${hours}, filled tickets against the plain bot: notTonight × ${t.ratios.notTonight.toFixed(3)}, neverClose × ${t.ratios.neverClose.toFixed(3)} (the aim is on the median of the named seeds, at most 1.20: build-night.py)`);
  for (const r of t.runs) {
    if (!r.rules.agrees) console.log(`✖ ${r.player}: the trace counts ${r.hours[hours - 1].tickets} tickets and ${r.hours[hours - 1].marks} marks, the rules' own state ${r.rules.tickets} and ${r.rules.marks}`);
  }
  const held = t.runs.flatMap((r) => Object.entries(B.paidStones(r.trace.stones)).map(([source, n]) => `${r.player}: ${n} from ${source}`));
  console.log(held.length ? `✖ a bot holds Moonstones it could only have bought or claimed: ${held.join(', ')}` : 'no Moonstone from a pack, the Moon Pack or the Loyalty Card in any ledger: the three players claim and buy nothing');
}

export function main(argv = process.argv.slice(2)): number {
  let parsed: ReturnType<typeof parseArgs>;
  let cfg: R.MergeConfig;
  try {
    parsed = parseArgs(argv);
    if (parsed.flags.help === 'true') {
      console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0]);
      return 0;
    }
    cfg = loadConfig(parsed.flags, parsed.sets);
  } catch (e) {
    console.error(`✖ ${(e as Error).message}`);
    return 1;
  }
  const f = parsed.flags;
  const seed = Number(f.seed ?? 12345);
  const act = Number(f.act ?? 2);
  const sheet = f.sheet ? Number(f.sheet) : undefined;
  const bot = (f.gates === 'true' ? 'all' : f.bot ?? 'active') as B.BotKind | 'all' | 'compare';
  const hours = Number(f.hours ?? (bot === 'all' ? 12 : 3));
  const seasons = f.seasons ? Number(f.seasons) : undefined;
  const json = f.json === 'true';
  const started = Date.now();
  try {
    if (f.pouch === 'true') {
      const samples = pouchSamples(cfg, seed, act);
      if (json) console.log(JSON.stringify({ seed, act, pouch: samples, ms: Date.now() - started }));
      else for (const x of samples) console.log(`seed ${seed} minute ${x.minute} (season ${x.season + 1}): U ${x.U.toFixed(0)}, coins of the next 10 min ${x.coins.toFixed(0)}, coins a minute / U ${x.perMinuteOverU.toFixed(3)}`);
      return 0;
    }
    if (f.tickets === 'true') {
      const t = ticketRuns(cfg, seed, act, f.hours !== undefined ? Number(f.hours) : TICKET_HOURS);
      if (json) console.log(JSON.stringify({ seed, act, hours: t.runs[0].hours.length, tickets: Object.fromEntries(t.runs.map((r) => [r.player, r.hours])), rules: Object.fromEntries(t.runs.map((r) => [r.player, r.rules])), ratios: t.ratios, traces: t.runs.map((r) => r.trace), ms: Date.now() - started }));
      else printTickets(seed, act, t);
      return 0;
    }
    if (bot === 'compare') {
      const { incomes, traces } = B.pairedRuns(cfg, seed, act);
      if (json) console.log(JSON.stringify({ seed, bot, act, incomes, traces: traces.map((t) => traceFacts(t)), ms: Date.now() - started }));
      else console.log(`seed ${seed} at ${act} s an action:`, Object.entries(incomes).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(', '));
      return 0;
    }
    let all: B.AllRuns;
    if (bot === 'all') {
      all = B.runAll(cfg, {
        seed,
        act,
        sheet,
        hours,
        seasons,
        passiveDays: f.days !== undefined ? Number(f.days) : 21,
        adversaries: f['no-adversaries'] !== 'true',
        others: f['no-others'] !== 'true',
        determinism: f.determinism !== undefined ? Number(f.determinism) : 10,
      });
    } else {
      const run = B.runMergeBot(cfg, { kind: bot, seed, act, sheet, hours, seasons, days: f.days !== undefined ? Number(f.days) : undefined, awayAt: bot === 'active' ? B.awayMarks(hours) : undefined });
      all = { seed, active: run.trace, states: run.states };
    }
    const rows = B.evaluate(cfg, all);
    const hardMissed = rows.filter((r) => r.kind === 'hard' && !r.ok).map((r) => `${r.name}: ${r.value} (aim ${r.aim})`);
    const aimsMissed = rows.filter((r) => r.kind === 'aim' && !r.ok).map((r) => `${r.name}: ${r.value} (aim ${r.aim})`);
    const ms = Date.now() - started;
    if (json) {
      console.log(
        JSON.stringify({
          seed,
          bot,
          act,
          ms,
          rows,
          hardMissed,
          aimsMissed,
          summary: B.seedSummary(all),
          tables: { first10: B.firstTenMinutes(all.active), hours13: B.hoursOneToThree(all.active), seasons: B.seasonTable(all.active) },
          traces: [all.active, all.lazy, all.deliver, all.idle, all.checkin, all.passive, ...Object.values(all.adversaries ?? {})].filter(Boolean).map((t) => traceFacts(t)),
        }),
      );
      return 0;
    }
    console.log(`merge bot · seed ${seed} · ${bot} · ${act} s an action · ${((all.active.t1 - all.active.t0) / 3600).toFixed(2)} h played · ${(ms / 1000).toFixed(1)} s`);
    printRows(rows);
    if (f.quiet !== 'true') printTables(all);
    if (f.table === 'true') printWorked(all.active);
    console.log(`\n${hardMissed.length} hard target(s) missed, ${aimsMissed.length} aim(s) missed`);
    return 0;
  } catch (e) {
    if (e instanceof R.NotBuiltError || (e as Error)?.name === 'NotBuiltError') {
      const rule = (e as R.NotBuiltError).rule ?? '?';
      const msg = `the merge bot stopped at the first rule that is not built yet: ${rule}() (${(e as Error).message})`;
      if (json) console.log(JSON.stringify({ seed, bot, notBuilt: rule, error: msg }));
      else console.error(`✖ ${msg}`);
      return 3;
    }
    const msg = (e as Error)?.stack ?? String(e);
    if (json) console.log(JSON.stringify({ seed, bot, crashed: true, error: msg }));
    else console.error(`✖ the merge bot crashed: ${msg}`);
    return 4;
  }
}

if (require.main === module) process.exit(main());
