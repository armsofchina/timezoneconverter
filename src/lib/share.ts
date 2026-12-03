/**
 * Shareable links and human-readable text.
 *
 * Links carry everything in the URL *fragment* (after "#"), which browsers
 * never send to the server, so nothing is stored or logged remotely. The
 * fragment does contain the selected cities, time, title and duration —
 * anyone with the link can read them.
 */
import { formatClock, formatDateLong, weekdayName, type DateOrder } from './format';
import { MINUTE, daysBetween, isValidZone, toZoned } from './tz';

export interface SharePayload {
  utc: number;
  /** City tokens: GeoNames ids or "z:<IANA zone>". */
  cities: string[];
  refIndex: number;
  durationMin?: number;
  title?: string;
}

export interface TextRow {
  name: string;
  tz: string;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Compact UTC timestamp: 20261203T1600Z */
export function encodeInstant(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}Z`;
}

export function decodeInstant(s: string): number | null {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})Z$/.exec(s);
  if (!m) return null;
  const ms = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  return Number.isFinite(ms) ? ms : null;
}

export function encodeShare(p: SharePayload): string {
  const params = new URLSearchParams();
  params.set('t', encodeInstant(p.utc));
  params.set('c', p.cities.join(','));
  if (p.refIndex > 0) params.set('r', String(p.refIndex));
  if (p.durationMin) params.set('d', String(p.durationMin));
  if (p.title) params.set('n', p.title.slice(0, 120));
  return params.toString();
}

export function buildShareUrl(origin: string, p: SharePayload, path = '/converter'): string {
  return `${origin}${path}#${encodeShare(p)}`;
}

const TOKEN_RE = /^(\d{1,9}|z:[A-Za-z0-9_+\-/]{1,64})$/;

/** Parses and validates a share fragment; returns null if it is not one. */
export function decodeShare(hash: string): SharePayload | null {
  const raw = hash.replace(/^#/, '');
  if (!raw) return null;
  const params = new URLSearchParams(raw);
  const utc = decodeInstant(params.get('t') ?? '');
  if (utc === null) return null;
  const cities = (params.get('c') ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => TOKEN_RE.test(s) && (!s.startsWith('z:') || isValidZone(s.slice(2))))
    .slice(0, 30);
  if (!cities.length) return null;
  const refIndex = Math.min(Math.max(0, Number(params.get('r') ?? 0) | 0), cities.length - 1);
  const d = Number(params.get('d'));
  const durationMin = Number.isFinite(d) && d > 0 && d <= 24 * 60 ? Math.round(d) : undefined;
  const title = params.get('n')?.slice(0, 120) || undefined;
  return { utc, cities, refIndex, durationMin, title };
}

export interface TextOptions {
  hour12: boolean;
  dateOrder: DateOrder;
  title?: string;
  durationMin?: number;
  /** Index of the row whose date is used as the heading. */
  refIndex?: number;
  ascii?: boolean;
}

/**
 * Formats a conversion as clean text:
 *
 *   Thursday, December 3, 2026
 *
 *   • San Francisco: 8:00 AM
 *   • Taipei: 12:00 AM (Friday)
 */
export function formatConversionText(rows: TextRow[], utc: number, opts: TextOptions): string {
  if (!rows.length) return '';
  const ref = toZoned(rows[Math.min(opts.refIndex ?? 0, rows.length - 1)].tz, utc);
  const lines: string[] = [];
  if (opts.title) lines.push(opts.title);
  lines.push(formatDateLong(ref, opts.dateOrder));
  if (opts.durationMin) lines.push(`Duration: ${formatDuration(opts.durationMin)}`);
  lines.push('');
  const bullet = opts.ascii ? '-' : '•';
  for (const row of rows) {
    const z = toZoned(row.tz, utc);
    let time = formatClock(z.hour, z.minute, opts.hour12);
    if (opts.durationMin) {
      const e = toZoned(row.tz, utc + opts.durationMin * MINUTE);
      time = `${time} – ${formatClock(e.hour, e.minute, opts.hour12)}`;
      if (daysBetween(z, e) !== 0) time += ` (${weekdayName(e.weekday)})`;
    }
    const dayDiff = daysBetween(ref, z);
    const suffix = dayDiff !== 0 ? ` (${weekdayName(z.weekday)})` : '';
    lines.push(`${bullet} ${row.name}: ${time}${suffix}`);
  }
  return lines.join('\n');
}

export function formatDuration(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} hour${h === 1 ? '' : 's'}`;
}
