/**
 * Day overview for the World Clock "Find Meeting Time" sheet: rates every
 * possible start time of a day as green (works for everyone), yellow (early
 * or late for someone) or red (someone would be asleep), using the same
 * scoring as the meeting planner.
 */
import { evaluateSlot, type Participant, type ParticipantStatus, type Suggestion } from './planner';
import { MINUTE, addDays, startOfDay, type WallDate } from './tz';

export type Fit = 'good' | 'fair' | 'bad';

export const FIT_LABELS: Record<Fit, string> = {
  good: 'Works for everyone',
  fair: 'Early or late for some',
  bad: 'Someone would be asleep',
};

const RANK: Record<Fit, number> = { good: 0, fair: 1, bad: 2 };

export function suggestionFit(s: Pick<Suggestion, 'allIdeal' | 'allAvailable'>): Fit {
  return s.allIdeal ? 'good' : s.allAvailable ? 'fair' : 'bad';
}

export function participantFit(status: ParticipantStatus): Fit {
  return status === 'ideal' ? 'good' : status === 'acceptable' ? 'fair' : 'bad';
}

/** The best rating in a list, or null for an empty list. */
export function bestFit(fits: Fit[]): Fit | null {
  let best: Fit | null = null;
  for (const f of fits) if (best === null || RANK[f] < RANK[best]) best = f;
  return best;
}

export interface DaySlot {
  /** Meeting start (UTC epoch ms). */
  start: number;
  /** Rating for the whole group. */
  fit: Fit;
  /** Rating per participant, in input order. */
  fits: Fit[];
  /** The start time has already passed. */
  past: boolean;
}

export interface DayOverview {
  date: WallDate;
  /** Local midnight in the reference zone. */
  start: number;
  /** The next local midnight (23, 24 or 25 hours later). */
  end: number;
  slots: DaySlot[];
  /** Best rating among start times that have not passed (null if the whole day has). */
  best: Fit | null;
}

/**
 * Rates a meeting of `durationMin` starting at every `stepMin` step of a
 * calendar day in `refTz`. DST days have fewer or more steps.
 */
export function dayOverview(
  participants: Participant[],
  refTz: string,
  date: WallDate,
  durationMin: number,
  opts: { stepMin?: number; now?: number } = {},
): DayOverview {
  const step = (opts.stepMin ?? 30) * MINUTE;
  const start = startOfDay(refTz, date);
  const end = startOfDay(refTz, addDays(date, 1));
  const slots: DaySlot[] = [];
  for (let t = start; t < end; t += step) {
    const s = evaluateSlot(participants, t, durationMin);
    slots.push({
      start: t,
      fit: suggestionFit(s),
      fits: s.participants.map((e) => participantFit(e.status)),
      past: opts.now !== undefined && t < opts.now,
    });
  }
  return { date, start, end, slots, best: bestFit(slots.filter((s) => !s.past).map((s) => s.fit)) };
}

export interface FitRun {
  /** First slot index (inclusive). */
  from: number;
  /** Last slot index (exclusive). */
  to: number;
  fit: Fit;
}

/** Collapses consecutive equal ratings into runs (for drawing the bars). */
export function fitRuns(fits: Fit[]): FitRun[] {
  const runs: FitRun[] = [];
  fits.forEach((fit, i) => {
    const last = runs[runs.length - 1];
    if (last && last.fit === fit) last.to = i + 1;
    else runs.push({ from: i, to: i + 1, fit });
  });
  return runs;
}
