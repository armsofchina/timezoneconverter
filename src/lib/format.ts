/**
 * Formatting helpers. They work on wall-clock components produced by the tz
 * engine, so they never depend on the browser's own time zone database.
 * Localised month and weekday names come from Intl with timeZone "UTC".
 */
import type { WallDate, ZonedParts } from './tz';

export type DateOrder = 'mdy' | 'dmy';

export interface FormatPrefs {
  hour12: boolean;
  dateOrder: DateOrder;
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export const weekdayName = (d: number) => WEEKDAYS[((d % 7) + 7) % 7];
export const weekdayShort = (d: number) => WEEKDAYS_SHORT[((d % 7) + 7) % 7];
export const monthName = (m: number) => MONTHS[m - 1];
export const monthShort = (m: number) => MONTHS_SHORT[m - 1];

const pad2 = (n: number) => String(n).padStart(2, '0');

/** The browser locale's preferred hour cycle and date order. */
export function detectLocalePrefs(): FormatPrefs {
  let hour12 = true;
  let dateOrder: DateOrder = 'mdy';
  try {
    const opts = new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions();
    hour12 = opts.hour12 ?? opts.hourCycle === 'h12';
    const parts = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'numeric' }).formatToParts(
      new Date(Date.UTC(2020, 10, 25)),
    );
    const dayIdx = parts.findIndex((p) => p.type === 'day');
    const monthIdx = parts.findIndex((p) => p.type === 'month');
    dateOrder = dayIdx >= 0 && monthIdx >= 0 && dayIdx < monthIdx ? 'dmy' : 'mdy';
  } catch {
    /* defaults */
  }
  return { hour12, dateOrder };
}

export function formatClock(
  hour: number,
  minute: number,
  hour12: boolean,
  opts: { second?: number; compactMinutes?: boolean } = {},
): string {
  const secs = opts.second !== undefined ? `:${pad2(opts.second)}` : '';
  if (!hour12) return `${pad2(hour)}:${pad2(minute)}${secs}`;
  const h = hour % 12 === 0 ? 12 : hour % 12;
  const mins = opts.compactMinutes && minute === 0 && !secs ? '' : `:${pad2(minute)}`;
  return `${h}${mins}${secs} ${hour < 12 ? 'AM' : 'PM'}`;
}

/** "8:00 AM" / "08:00" (optionally with seconds). */
export function formatTime(p: Pick<ZonedParts, 'hour' | 'minute' | 'second'>, hour12: boolean, seconds = false): string {
  return formatClock(p.hour, p.minute, hour12, seconds ? { second: p.second } : {});
}

/** Splits a 12-hour time into its digits and meridiem for large clock displays. */
export function timeParts(
  p: Pick<ZonedParts, 'hour' | 'minute' | 'second'>,
  hour12: boolean,
  seconds = false,
): { main: string; suffix: string } {
  const secs = seconds ? `:${pad2(p.second)}` : '';
  if (!hour12) return { main: `${pad2(p.hour)}:${pad2(p.minute)}${secs}`, suffix: '' };
  const h = p.hour % 12 === 0 ? 12 : p.hour % 12;
  return { main: `${h}:${pad2(p.minute)}${secs}`, suffix: p.hour < 12 ? 'AM' : 'PM' };
}

/** "Thursday, December 3, 2026" or "Thursday, 3 December 2026". */
export function formatDateLong(d: WallDate & { weekday?: number }, order: DateOrder = 'mdy'): string {
  const wd = d.weekday ?? new Date(Date.UTC(d.year, d.month - 1, d.day)).getUTCDay();
  return order === 'dmy'
    ? `${weekdayName(wd)}, ${d.day} ${monthName(d.month)} ${d.year}`
    : `${weekdayName(wd)}, ${monthName(d.month)} ${d.day}, ${d.year}`;
}

/** "Thu, Dec 3" or "Thu, 3 Dec" (with year when `withYear`). */
export function formatDateShort(
  d: WallDate & { weekday?: number },
  order: DateOrder = 'mdy',
  withYear = false,
): string {
  const wd = d.weekday ?? new Date(Date.UTC(d.year, d.month - 1, d.day)).getUTCDay();
  const core = order === 'dmy' ? `${d.day} ${monthShort(d.month)}` : `${monthShort(d.month)} ${d.day}`;
  return `${weekdayShort(wd)}, ${core}${withYear ? (order === 'dmy' ? ` ${d.year}` : `, ${d.year}`) : ''}`;
}

/** "Dec 3" / "3 Dec" */
export function formatDayMonth(d: WallDate, order: DateOrder = 'mdy'): string {
  return order === 'dmy' ? `${d.day} ${monthShort(d.month)}` : `${monthShort(d.month)} ${d.day}`;
}

/** ISO date "2026-12-03". */
export function isoDate(d: WallDate): string {
  return `${String(d.year).padStart(4, '0')}-${pad2(d.month)}-${pad2(d.day)}`;
}

export function parseIsoDate(s: string): WallDate | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const check = new Date(Date.UTC(2000, 0, 1));
  check.setUTCFullYear(year, month - 1, day);
  if (check.getUTCMonth() !== month - 1) return null;
  return { year, month, day };
}

/**
 * "UTC+5:30", "UTC−3", "UTC+0". Uses a real minus sign unless `ascii`.
 */
export function formatOffset(minutes: number, ascii = false): string {
  const rounded = Math.round(minutes);
  if (rounded === 0) return 'UTC+0';
  const sign = rounded > 0 ? '+' : ascii ? '-' : '−';
  const abs = Math.abs(rounded);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return `UTC${sign}${h}${m ? `:${pad2(m)}` : ''}`;
}

/** Difference label: "+5h 30m", "−3h", "Same time". */
export function formatDiff(minutes: number, ascii = false): string {
  const rounded = Math.round(minutes);
  if (rounded === 0) return 'Same time';
  const sign = rounded > 0 ? '+' : ascii ? '-' : '−';
  const abs = Math.abs(rounded);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  if (h === 0) return `${sign}${m}m`;
  return `${sign}${h}h${m ? ` ${m}m` : ''}`;
}

/** Long difference: "5 hours 30 minutes ahead", "3 hours behind". */
export function describeDiff(minutes: number): string {
  const rounded = Math.round(minutes);
  if (rounded === 0) return 'same time';
  const abs = Math.abs(rounded);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  const parts: string[] = [];
  if (h) parts.push(`${h} hour${h === 1 ? '' : 's'}`);
  if (m) parts.push(`${m} minute${m === 1 ? '' : 's'}`);
  return `${parts.join(' ')} ${rounded > 0 ? 'ahead' : 'behind'}`;
}

/** "10 hours behind your current location", "5 hours 30 minutes ahead of London". */
export function describeDiffFrom(minutes: number, other: string): string {
  const d = describeDiff(minutes);
  if (d === 'same time') return `Same time as ${other}`;
  const text = minutes > 0 ? `${d} of ${other}` : `${d} ${other}`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Abbreviation plus UTC offset ("PST · UTC−8"). Zones without a real
 * abbreviation (e.g. Asia/Kathmandu, "GMT+5:45") only show the offset.
 */
export function zoneLabel(abbr: string, offset: number): string {
  const off = formatOffset(offset);
  return !abbr || /^GMT[+-]/.test(abbr) ? off : `${abbr} · ${off}`;
}

/** Relative calendar day label for a difference in whole days. */
export function relativeDayLabel(diffDays: number): string {
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Tomorrow';
  if (diffDays === -1) return 'Yesterday';
  return diffDays > 0 ? `+${diffDays} days` : `−${Math.abs(diffDays)} days`;
}

/** Converter-style label relative to the reference city's date. */
export function dayShiftLabel(diffDays: number): string {
  if (diffDays === 0) return 'Same day';
  if (diffDays === 1) return 'Next day';
  if (diffDays === -1) return 'Previous day';
  return diffDays > 0 ? `+${diffDays} days` : `−${Math.abs(diffDays)} days`;
}

/** "9:00 AM – 5:00 PM" from minutes-of-day values. */
export function formatMinutesRange(start: number, end: number, hour12: boolean): string {
  return `${formatMinutes(start, hour12)} – ${formatMinutes(end, hour12)}`;
}

/** Minutes after midnight -> "9:00 AM"; 1440 -> "12:00 AM" / "24:00". */
export function formatMinutes(mins: number, hour12: boolean): string {
  if (!hour12 && mins === 1440) return '24:00';
  const m = ((mins % 1440) + 1440) % 1440;
  return formatClock(Math.floor(m / 60), m % 60, hour12);
}

/** Flag emoji from an ISO 3166-1 alpha-2 country code. */
export function flagEmoji(cc: string | undefined): string {
  if (!cc || !/^[A-Za-z]{2}$/.test(cc)) return '';
  const base = 0x1f1e6;
  const upper = cc.toUpperCase();
  return String.fromCodePoint(base + upper.charCodeAt(0) - 65, base + upper.charCodeAt(1) - 65);
}

let regionNames: Intl.DisplayNames | null | undefined;
/** English country name for an ISO code (Intl.DisplayNames with a fallback). */
export function countryName(cc: string | undefined, fallback?: Record<string, string>): string {
  if (!cc) return '';
  if (fallback?.[cc]) return fallback[cc];
  if (regionNames === undefined) {
    try {
      regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
    } catch {
      regionNames = null;
    }
  }
  try {
    return regionNames?.of(cc.toUpperCase()) ?? cc;
  } catch {
    return cc;
  }
}
