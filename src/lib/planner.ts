/**
 * International meeting planner: finds and ranks meeting times across time
 * zones using each participant's preferred hours.
 *
 * Every candidate start time (15-minute steps over the date range) is scored
 * per participant by walking the meeting in 15-minute blocks:
 *   - inside preferred hours ............ no cost
 *   - awake but outside preferred hours .. small cost growing with distance
 *   - non-working day (when allowed) ..... moderate cost
 *   - sleeping hours ..................... large cost growing with distance
 * Candidates are ranked by (1) everyone inside preferred hours, (2) nobody
 * during sleeping hours, then by a penalty combining the total inconvenience,
 * the worst individual inconvenience and how unevenly it is spread.
 */
import { formatMinutes } from './format';
import { classify, type Hours } from './hours';
import { MINUTE, startOfDay, toZoned, addDays, type WallDate, type ZonedParts } from './tz';

export interface Participant {
  id: string;
  name: string;
  tz: string;
  hours: Hours;
}

export interface PlannerOptions {
  /** First day of the search, in the reference zone. */
  startDate: WallDate;
  days: number;
  durationMin: number;
  excludeWeekends: boolean;
  referenceTz: string;
  stepMin?: number;
  maxResults?: number;
  /** Ignore candidates before this instant (e.g. now). */
  notBefore?: number;
}

export type ParticipantStatus = 'ideal' | 'acceptable' | 'outside';

export type IssueKind = 'early' | 'late' | 'sleep-early' | 'sleep-late' | 'day-off';

export interface ParticipantEval {
  id: string;
  name: string;
  tz: string;
  status: ParticipantStatus;
  start: ZonedParts;
  end: ZonedParts;
  cost: number;
  issues: IssueKind[];
}

export interface Suggestion {
  start: number;
  end: number;
  /** Additional start times with the same quality (flexible window), if any. */
  flexibleUntil: number | null;
  /** Other dates in the range where the same local time works equally well. */
  alsoOn: number[];
  score: number;
  penalty: number;
  allIdeal: boolean;
  allAvailable: boolean;
  participants: ParticipantEval[];
}

export interface PlannerResult {
  suggestions: Suggestion[];
  perfectCount: number;
  availableCount: number;
  candidateCount: number;
}

const BLOCK = 15;

function evaluateParticipant(p: Participant, start: number, durationMin: number): ParticipantEval {
  let cost = 0;
  let worst: ParticipantStatus = 'ideal';
  const issues = new Set<IssueKind>();
  const blocks = Math.max(1, Math.ceil(durationMin / BLOCK));
  for (let b = 0; b < blocks; b++) {
    const t = start + b * BLOCK * MINUTE;
    const z = toZoned(p.tz, t);
    const mod = z.hour * 60 + z.minute;
    const kind = classify(p.hours, z.weekday, mod);
    const day = p.hours.days[z.weekday];
    const weight = Math.min(BLOCK, durationMin - b * BLOCK) / 60;
    if (kind === 'work') continue;
    if (kind === 'awake') {
      if (!day.on) {
        issues.add('day-off');
        cost += 2 * weight;
      } else {
        const early = mod < day.start;
        issues.add(early ? 'early' : 'late');
        const distance = early ? (day.start - mod) / 60 : (mod - day.end + BLOCK) / 60;
        cost += (1 + 0.6 * distance) * weight;
      }
      if (worst === 'ideal') worst = 'acceptable';
    } else {
      // Distance to the nearest waking hour, measured across midnight.
      const { wakeStart, wakeEnd } = p.hours;
      const earlyDist = mod < wakeStart ? wakeStart - mod : wakeStart + 1440 - mod;
      const lateDist = (mod >= wakeEnd ? mod - wakeEnd : mod + 1440 - wakeEnd) + BLOCK;
      const late = lateDist <= earlyDist;
      issues.add(late ? 'sleep-late' : 'sleep-early');
      if (!day.on) issues.add('day-off');
      const distance = (late ? lateDist : earlyDist) / 60;
      cost += (5 + 1.5 * distance) * weight;
      worst = 'outside';
    }
  }
  return {
    id: p.id,
    name: p.name,
    tz: p.tz,
    status: worst,
    start: toZoned(p.tz, start),
    end: toZoned(p.tz, start + durationMin * MINUTE),
    cost,
    issues: [...issues],
  };
}

function isWeekendFor(p: Participant, start: number, durationMin: number): boolean {
  const a = toZoned(p.tz, start).weekday;
  const b = toZoned(p.tz, start + durationMin * MINUTE - MINUTE).weekday;
  return a === 0 || a === 6 || b === 0 || b === 6;
}

export function evaluateSlot(participants: Participant[], start: number, durationMin: number): Suggestion {
  const evals = participants.map((p) => evaluateParticipant(p, start, durationMin));
  const costs = evals.map((e) => e.cost);
  const total = costs.reduce((a, b) => a + b, 0);
  const max = Math.max(0, ...costs);
  const mean = costs.length ? total / costs.length : 0;
  const spread = Math.sqrt(costs.reduce((a, c) => a + (c - mean) ** 2, 0) / Math.max(1, costs.length));
  const outside = evals.filter((e) => e.status === 'outside').length;
  const acceptable = evals.filter((e) => e.status === 'acceptable').length;
  const penalty = outside * 14 + acceptable * 4 + total * 2 + max * 3 + spread * 2;
  return {
    start,
    end: start + durationMin * MINUTE,
    flexibleUntil: null,
    alsoOn: [],
    score: Math.max(0, Math.min(100, Math.round(100 - penalty))),
    penalty,
    allIdeal: outside === 0 && acceptable === 0,
    allAvailable: outside === 0,
    participants: evals,
  };
}

const rankCompare = (a: Suggestion, b: Suggestion) =>
  Number(b.allIdeal) - Number(a.allIdeal) ||
  Number(b.allAvailable) - Number(a.allAvailable) ||
  a.penalty - b.penalty ||
  a.start - b.start;

export function findMeetingTimes(participants: Participant[], opts: PlannerOptions): PlannerResult {
  const step = opts.stepMin ?? 15;
  const maxResults = opts.maxResults ?? 12;
  const rangeStart = startOfDay(opts.referenceTz, opts.startDate);
  const rangeEnd = startOfDay(opts.referenceTz, addDays(opts.startDate, Math.max(1, opts.days)));
  if (!participants.length) return { suggestions: [], perfectCount: 0, availableCount: 0, candidateCount: 0 };

  // Align candidates to the step in UTC (all modern offsets are multiples of 15 min).
  const stepMs = step * MINUTE;
  let t = Math.ceil(Math.max(rangeStart, opts.notBefore ?? -Infinity) / stepMs) * stepMs;

  const candidates: Suggestion[] = [];
  for (; t + opts.durationMin * MINUTE <= rangeEnd; t += stepMs) {
    if (opts.excludeWeekends && participants.some((p) => isWeekendFor(p, t, opts.durationMin))) continue;
    candidates.push(evaluateSlot(participants, t, opts.durationMin));
  }

  // Collapse consecutive candidates of identical quality into flexible windows.
  const windows: Suggestion[] = [];
  for (const c of candidates) {
    const last = windows[windows.length - 1];
    const lastStart = last ? (last.flexibleUntil ?? last.start) : 0;
    if (
      last &&
      c.start - lastStart === stepMs &&
      c.allIdeal &&
      last.allIdeal &&
      Math.abs(c.penalty - last.penalty) < 1e-9
    ) {
      last.flexibleUntil = c.start;
    } else windows.push({ ...c, alsoOn: [] });
  }

  windows.sort(rankCompare);

  // The same local time on other days with identical quality becomes one
  // suggestion ("also works on ...") so the list shows genuinely different options.
  const byTimeOfDay = new Map<string, Suggestion>();
  const distinct: Suggestion[] = [];
  for (const w of windows) {
    const z = toZoned(opts.referenceTz, w.start);
    const flex = w.flexibleUntil ? w.flexibleUntil - w.start : 0;
    const key = `${z.hour * 60 + z.minute}|${w.allIdeal}|${w.allAvailable}|${Math.round(w.penalty * 100)}|${flex}`;
    const primary = byTimeOfDay.get(key);
    if (primary) {
      primary.alsoOn.push(w.start);
      continue;
    }
    w.alsoOn = [];
    byTimeOfDay.set(key, w);
    distinct.push(w);
  }
  for (const d of distinct) d.alsoOn.sort((a, b) => a - b);

  // Pick the best suggestions without near-duplicates.
  const minGap = Math.max(opts.durationMin, 60) * MINUTE;
  const picked: Suggestion[] = [];
  for (const w of distinct) {
    const clash = picked.some((p) => {
      const pEnd = p.flexibleUntil ?? p.start;
      const wEnd = w.flexibleUntil ?? w.start;
      return w.start < pEnd + minGap && p.start < wEnd + minGap;
    });
    if (clash) continue;
    picked.push(w);
    if (picked.length >= maxResults) break;
  }

  return {
    suggestions: picked,
    perfectCount: windows.filter((w) => w.allIdeal).length,
    availableCount: windows.filter((w) => w.allAvailable).length,
    candidateCount: candidates.length,
  };
}

/** Plain-language explanation of why a time is inconvenient for someone. */
export function describeParticipant(e: ParticipantEval, hours: Hours, hour12: boolean): string {
  if (e.status === 'ideal') return 'Within preferred hours';
  const day = hours.days[e.start.weekday];
  const parts: string[] = [];
  if (e.issues.includes('day-off')) {
    const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    parts.push(`${names[e.start.weekday]} is not a working day`);
  }
  if (e.issues.includes('sleep-early')) parts.push(`very early — normally asleep before ${formatMinutes(hours.wakeStart, hour12)}`);
  if (e.issues.includes('sleep-late')) parts.push(`very late — normally asleep after ${formatMinutes(hours.wakeEnd, hour12)}`);
  if (e.issues.includes('early') && day?.on) parts.push(`early — before preferred hours start at ${formatMinutes(day.start, hour12)}`);
  if (e.issues.includes('late') && day?.on) parts.push(`late — after preferred hours end at ${formatMinutes(day.end, hour12)}`);
  const text = parts.join('; ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}
