/**
 * Working-hours / availability model shared by the timeline and the meeting
 * planner. Times are minutes after local midnight (0-1440).
 */

export type HoursPreset = 'standard' | 'morning' | 'afternoon' | 'evening' | 'custom';

export interface DayHours {
  on: boolean;
  start: number;
  end: number;
}

export interface Hours {
  preset: HoursPreset;
  /** Preferred hours for each weekday, index 0 = Sunday. */
  days: DayHours[];
  /** Before this local time the person is assumed to be asleep. */
  wakeStart: number;
  /** After this local time the person is assumed to be asleep. */
  wakeEnd: number;
}

/** work = preferred hours, awake = early / evening, sleep = sleeping hours. */
export type SlotKind = 'work' | 'awake' | 'sleep';

export const PRESET_WINDOWS: Record<Exclude<HoursPreset, 'custom'>, { start: number; end: number; label: string }> = {
  standard: { start: 9 * 60, end: 17 * 60, label: 'Working hours' },
  morning: { start: 8 * 60, end: 12 * 60, label: 'Mornings' },
  afternoon: { start: 12 * 60, end: 17 * 60, label: 'Afternoons' },
  evening: { start: 17 * 60, end: 21 * 60, label: 'Evenings' },
};

export const PRESET_LABELS: Record<HoursPreset, string> = {
  standard: 'Working hours',
  morning: 'Mornings',
  afternoon: 'Afternoons',
  evening: 'Evenings',
  custom: 'Custom',
};

export const WEEKDAY_ON = [false, true, true, true, true, true, false];

export function presetHours(preset: Exclude<HoursPreset, 'custom'>, base?: Pick<Hours, 'wakeStart' | 'wakeEnd'>): Hours {
  const w = PRESET_WINDOWS[preset];
  return {
    preset,
    days: WEEKDAY_ON.map((on) => ({ on, start: w.start, end: w.end })),
    wakeStart: base?.wakeStart ?? 7 * 60,
    wakeEnd: base?.wakeEnd ?? 22 * 60,
  };
}

export function defaultHours(): Hours {
  return presetHours('standard');
}

export function cloneHours(h: Hours): Hours {
  return { ...h, days: h.days.map((d) => ({ ...d })) };
}

const clampMinutes = (n: unknown, fallback: number) =>
  typeof n === 'number' && Number.isFinite(n) ? Math.min(1440, Math.max(0, Math.round(n / 5) * 5)) : fallback;

/** Validates untrusted hours (from storage, backups or share links). */
export function sanitizeHours(input: unknown, fallback: Hours = defaultHours()): Hours {
  if (!input || typeof input !== 'object') return cloneHours(fallback);
  const h = input as Partial<Hours>;
  const preset: HoursPreset = ['standard', 'morning', 'afternoon', 'evening', 'custom'].includes(h.preset as string)
    ? (h.preset as HoursPreset)
    : fallback.preset;
  const days: DayHours[] = [];
  for (let i = 0; i < 7; i++) {
    const d = Array.isArray(h.days) ? (h.days[i] as Partial<DayHours> | undefined) : undefined;
    const fb = fallback.days[i];
    let start = clampMinutes(d?.start, fb.start);
    let end = clampMinutes(d?.end, fb.end);
    if (end <= start) [start, end] = [fb.start, fb.end];
    days.push({ on: typeof d?.on === 'boolean' ? d.on : fb.on, start, end });
  }
  let wakeStart = clampMinutes(h.wakeStart, fallback.wakeStart);
  let wakeEnd = clampMinutes(h.wakeEnd, fallback.wakeEnd);
  if (wakeEnd <= wakeStart) [wakeStart, wakeEnd] = [fallback.wakeStart, fallback.wakeEnd];
  return { preset, days, wakeStart, wakeEnd };
}

/** Classification of a local time on a given weekday. */
export function classify(hours: Hours, weekday: number, minuteOfDay: number): SlotKind {
  const d = hours.days[weekday];
  if (d?.on && minuteOfDay >= d.start && minuteOfDay < d.end) return 'work';
  if (minuteOfDay >= hours.wakeStart && minuteOfDay < hours.wakeEnd) return 'awake';
  return 'sleep';
}

/** Short human summary, e.g. "Mon–Fri 9:00–17:00". */
export function summarizeHours(hours: Hours, fmt: (mins: number) => string): string {
  const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const groups: { from: number; to: number; start: number; end: number }[] = [];
  // Order Monday..Sunday so "Mon–Fri" groups naturally.
  const order = [1, 2, 3, 4, 5, 6, 0];
  for (const i of order) {
    const d = hours.days[i];
    if (!d.on) continue;
    const last = groups[groups.length - 1];
    const prevIdx = last ? order.indexOf(last.to) : -2;
    if (last && order.indexOf(i) === prevIdx + 1 && last.start === d.start && last.end === d.end) last.to = i;
    else groups.push({ from: i, to: i, start: d.start, end: d.end });
  }
  if (!groups.length) return 'No preferred hours';
  return groups
    .map((g) => {
      const days = g.from === g.to ? names[g.from] : `${names[g.from]}–${names[g.to]}`;
      return `${days} ${fmt(g.start)}–${fmt(g.end)}`;
    })
    .join(', ');
}
