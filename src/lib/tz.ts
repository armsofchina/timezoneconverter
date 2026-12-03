/**
 * Time zone engine.
 *
 * All calculations use the IANA Time Zone Database bundled with
 * moment-timezone (see TZDATA_VERSION). Nothing in the app hardcodes a UTC
 * offset: offsets are always looked up for a specific zone *and* instant, so
 * daylight saving time, historical rule changes, fractional offsets and the
 * International Date Line are handled by the data itself.
 *
 * Conventions used throughout the code base:
 *   - instants are UTC epoch milliseconds (`number`)
 *   - offsets are minutes EAST of UTC (India = +330, New York in winter = -300)
 *   - wall-clock values use month 1-12 and weekday 0 (Sunday) - 6 (Saturday)
 */
import moment from 'moment-timezone';

type MomentZone = NonNullable<ReturnType<typeof moment.tz.zone>>;

export const TZDATA_VERSION: string = moment.tz.dataVersion;

export const MINUTE = 60_000;
export const HOUR = 3_600_000;
export const DAY = 86_400_000;

export interface WallDate {
  year: number;
  month: number; // 1-12
  day: number;
}

export interface WallTime extends WallDate {
  hour: number;
  minute: number;
  second?: number;
}

export interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  weekday: number; // 0 = Sunday
  /** Minutes east of UTC. */
  offset: number;
  abbr: string;
  utc: number;
}

export type Resolution =
  | { status: 'ok'; utc: number }
  | {
      /** The wall time occurs twice (clocks were turned back). */
      status: 'ambiguous';
      utc: number;
      earlier: number;
      later: number;
      offsetEarlier: number;
      offsetLater: number;
    }
  | {
      /** The wall time is skipped (clocks were turned forward). */
      status: 'nonexistent';
      /** The instant used instead: the wall time moved forward by the gap. */
      utc: number;
      gapMinutes: number;
      offsetBefore: number;
      offsetAfter: number;
      /** First valid instant after the gap (the transition moment). */
      transition: number;
    };

export interface Transition {
  utc: number;
  offsetBefore: number;
  offsetAfter: number;
}

// ------------------------------------------------------------------ zones

const zoneCache = new Map<string, MomentZone | null>();

function getZone(tz: string): MomentZone {
  let zone = zoneCache.get(tz);
  if (zone === undefined) {
    zone = moment.tz.zone(tz);
    zoneCache.set(tz, zone);
  }
  if (!zone) {
    const utc = moment.tz.zone('UTC');
    if (!utc) throw new Error('UTC zone missing from tz data');
    return utc;
  }
  return zone;
}

export function isValidZone(tz: string): boolean {
  if (!tz) return false;
  if (!zoneCache.has(tz)) zoneCache.set(tz, moment.tz.zone(tz));
  return zoneCache.get(tz) != null;
}

export function allZoneNames(): string[] {
  return moment.tz.names();
}

/** Canonical geographic zones (those listed for at least one country). */
export function geographicZones(): string[] {
  const set = new Set<string>();
  for (const cc of moment.tz.countries()) {
    for (const z of moment.tz.zonesForCountry(cc)) set.add(z);
  }
  return [...set].sort();
}

export function zoneCountries(tz: string): string[] {
  if (!isValidZone(tz)) return [];
  return getZone(tz).countries();
}

export function zonesForCountry(cc: string): string[] {
  try {
    return moment.tz.zonesForCountry(cc) ?? [];
  } catch {
    return [];
  }
}

/** "America/Argentina/Buenos_Aires" -> "Buenos Aires" */
export function zoneExemplarCity(tz: string): string {
  if (tz === 'UTC' || tz === 'Etc/UTC') return 'UTC';
  const last = tz.split('/').pop() ?? tz;
  return last.replace(/_/g, ' ');
}

/** Negates moment's west-positive offsets without producing -0. */
const east = (westOffset: number): number => (westOffset === 0 ? 0 : -westOffset);

/** Index of the period that contains `utc` (binary search). */
function periodIndex(zone: MomentZone, utc: number): number {
  const untils = zone.untils;
  let lo = 0;
  let hi = untils.length - 1;
  if (hi > 0 && utc >= untils[hi - 1]) return hi;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (untils[mid] <= utc) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** UTC offset in minutes east of UTC for `tz` at instant `utc`. */
export function offsetAt(tz: string, utc: number): number {
  const zone = getZone(tz);
  return east(zone.offsets[periodIndex(zone, utc)]);
}

/** Time zone abbreviation; numeric abbreviations are returned as "GMT+5:45". */
export function abbrAt(tz: string, utc: number): string {
  const zone = getZone(tz);
  const i = periodIndex(zone, utc);
  const abbr = zone.abbrs[i] ?? '';
  if (/^[+-]\d+$/.test(abbr) || abbr === '') return gmtLabel(east(zone.offsets[i]));
  return abbr;
}

function gmtLabel(offset: number): string {
  if (offset === 0) return 'GMT';
  const sign = offset > 0 ? '+' : '-';
  const abs = Math.abs(Math.round(offset));
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  return `GMT${sign}${h}${m ? `:${String(m).padStart(2, '0')}` : ''}`;
}

// ------------------------------------------------------------------ conversion

/** Wall-clock components of `utc` in `tz`. */
export function toZoned(tz: string, utc: number): ZonedParts {
  const zone = getZone(tz);
  const i = periodIndex(zone, utc);
  const offset = east(zone.offsets[i]);
  const d = new Date(utc + Math.round(offset * MINUTE));
  const rawAbbr = zone.abbrs[i] ?? '';
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
    second: d.getUTCSeconds(),
    weekday: d.getUTCDay(),
    offset,
    abbr: /^[+-]\d+$/.test(rawAbbr) || rawAbbr === '' ? gmtLabel(offset) : rawAbbr,
    utc,
  };
}

/** Treat a wall time as if it were UTC (no zone applied). */
export function wallToNaive(w: WallTime): number {
  const d = new Date(Date.UTC(2000, 0, 1, 0, 0, 0));
  // setUTCFullYear avoids the 0-99 => 1900-1999 quirk of Date.UTC.
  d.setUTCFullYear(w.year, w.month - 1, w.day);
  d.setUTCHours(w.hour, w.minute, w.second ?? 0, 0);
  return d.getTime();
}

/** Inverse of wallToNaive. */
export function naiveToWall(naive: number): WallTime & { weekday: number } {
  const d = new Date(naive);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
    second: d.getUTCSeconds(),
    weekday: d.getUTCDay(),
  };
}

/** All offset transitions of `tz` with from <= utc < to. */
export function transitionsBetween(tz: string, from: number, to: number): Transition[] {
  const zone = getZone(tz);
  const out: Transition[] = [];
  const { untils, offsets } = zone;
  let i = periodIndex(zone, from);
  for (; i < untils.length - 1; i++) {
    const t = untils[i];
    if (t >= to) break;
    if (t < from) continue;
    const before = east(offsets[i]);
    const after = east(offsets[i + 1]);
    if (before !== after) out.push({ utc: t, offsetBefore: before, offsetAfter: after });
  }
  return out;
}

/** Next change of UTC offset strictly after `utc`, within `withinDays`. */
export function nextTransition(tz: string, utc: number, withinDays = 400): Transition | null {
  return transitionsBetween(tz, utc + 1, utc + withinDays * DAY)[0] ?? null;
}

/**
 * Converts a wall-clock time in `tz` to a UTC instant and reports whether the
 * wall time is ambiguous (occurs twice) or nonexistent (skipped) because of a
 * daylight-saving or other offset transition.
 *
 * - ambiguous: `utc` is the earlier occurrence unless `prefer` is 'later'.
 * - nonexistent: `utc` is the wall time shifted forward by the length of the
 *   gap (e.g. 2:30 AM on a spring-forward night becomes 3:30 AM), matching the
 *   behaviour of calendar applications and the Temporal "compatible" option.
 */
export function resolveWall(tz: string, wall: WallTime, prefer: 'earlier' | 'later' = 'earlier'): Resolution {
  const naive = wallToNaive(wall);
  // Any real offset lies within +-18h, so only transitions in this window matter.
  const windowStart = naive - 20 * HOUR;
  const windowEnd = naive + 20 * HOUR;
  const transitions = transitionsBetween(tz, windowStart, windowEnd);
  const candidates = new Set<number>([offsetAt(tz, windowStart)]);
  for (const t of transitions) candidates.add(t.offsetAfter);

  const valid: { utc: number; offset: number }[] = [];
  for (const offset of candidates) {
    const utc = naive - Math.round(offset * MINUTE);
    if (offsetAt(tz, utc) === offset) valid.push({ utc, offset });
  }
  valid.sort((a, b) => a.utc - b.utc);

  if (valid.length === 1) return { status: 'ok', utc: valid[0].utc };

  if (valid.length >= 2) {
    const earlier = valid[0];
    const later = valid[valid.length - 1];
    return {
      status: 'ambiguous',
      utc: prefer === 'later' ? later.utc : earlier.utc,
      earlier: earlier.utc,
      later: later.utc,
      offsetEarlier: earlier.offset,
      offsetLater: later.offset,
    };
  }

  // Nonexistent: find the forward transition whose gap contains this wall time.
  for (const t of transitions) {
    if (t.offsetAfter <= t.offsetBefore) continue;
    const gapStart = t.utc + t.offsetBefore * MINUTE; // as naive wall time
    const gapEnd = t.utc + t.offsetAfter * MINUTE;
    if (naive >= gapStart && naive < gapEnd) {
      return {
        status: 'nonexistent',
        utc: naive - Math.round(t.offsetBefore * MINUTE),
        gapMinutes: t.offsetAfter - t.offsetBefore,
        offsetBefore: t.offsetBefore,
        offsetAfter: t.offsetAfter,
        transition: t.utc,
      };
    }
  }
  // Should not happen; fall back to the offset in effect before the wall time.
  return { status: 'ok', utc: naive - Math.round(offsetAt(tz, windowStart) * MINUTE) };
}

/** Shorthand: wall time -> UTC using the default disambiguation. */
export function wallToUtc(tz: string, wall: WallTime): number {
  return resolveWall(tz, wall).utc;
}

// ------------------------------------------------------------------ calendar helpers

export function addDays(date: WallDate, days: number): WallDate {
  const w = naiveToWall(wallToNaive({ ...date, hour: 12, minute: 0 }) + days * DAY);
  return { year: w.year, month: w.month, day: w.day };
}

export function weekdayOf(date: WallDate): number {
  return new Date(wallToNaive({ ...date, hour: 12, minute: 0 })).getUTCDay();
}

export function compareDates(a: WallDate, b: WallDate): number {
  return a.year - b.year || a.month - b.month || a.day - b.day;
}

/** Whole calendar days from a to b (b - a). */
export function daysBetween(a: WallDate, b: WallDate): number {
  return Math.round(
    (wallToNaive({ ...b, hour: 12, minute: 0 }) - wallToNaive({ ...a, hour: 12, minute: 0 })) / DAY,
  );
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInMonth(year: number, month: number): number {
  return [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1];
}

export function dateOf(p: { year: number; month: number; day: number }): WallDate {
  return { year: p.year, month: p.month, day: p.day };
}

/** The first instant of a calendar day in `tz` (midnight, or the first valid time after it). */
export function startOfDay(tz: string, date: WallDate): number {
  return resolveWall(tz, { ...date, hour: 0, minute: 0 }).utc;
}

/** Length of a local calendar day in hours (23, 24 or 25 on DST days). */
export function dayLengthHours(tz: string, date: WallDate): number {
  return (startOfDay(tz, addDays(date, 1)) - startOfDay(tz, date)) / HOUR;
}

/**
 * Moves an instant by whole calendar days in `tz`, keeping the wall-clock time
 * (so stepping across a DST change keeps "9:00 AM" at 9:00 AM).
 */
export function shiftDays(tz: string, utc: number, days: number): number {
  const z = toZoned(tz, utc);
  const date = addDays(z, days);
  return wallToUtc(tz, { ...date, hour: z.hour, minute: z.minute, second: z.second });
}

/** Whether the zone observes a raised (daylight saving) offset at `utc`. */
export function isDst(tz: string, utc: number): boolean {
  const { year } = toZoned(tz, utc);
  const jan = offsetAt(tz, Date.UTC(year, 0, 1));
  const jul = offsetAt(tz, Date.UTC(year, 6, 1));
  if (jan === jul) return false;
  return offsetAt(tz, utc) > Math.min(jan, jul);
}

/** Whether the zone changes its offset at some point in the year of `utc`. */
export function observesDst(tz: string, utc: number): boolean {
  const { year } = toZoned(tz, utc);
  return transitionsBetween(tz, Date.UTC(year, 0, 1), Date.UTC(year + 1, 0, 1)).length > 0;
}

/** The device's IANA time zone, if it is known to the bundled database. */
export function detectDeviceZone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && isValidZone(tz)) return tz;
  } catch {
    /* ignore */
  }
  // Fall back to an Etc zone matching the current device offset.
  const minutesEast = -new Date().getTimezoneOffset();
  if (minutesEast % 60 === 0) {
    const h = minutesEast / 60;
    const etc = h === 0 ? 'Etc/UTC' : `Etc/GMT${h > 0 ? '-' : '+'}${Math.abs(h)}`;
    if (isValidZone(etc)) return etc;
  }
  return 'UTC';
}
