import { describe, expect, it } from 'vitest';
import {
  TZDATA_VERSION,
  addDays,
  dayLengthHours,
  daysBetween,
  isDst,
  isLeapYear,
  nextTransition,
  offsetAt,
  resolveWall,
  shiftDays,
  startOfDay,
  toZoned,
  wallToUtc,
  abbrAt,
  daysInMonth,
} from '../src/lib/tz';
import { formatDiff, formatOffset } from '../src/lib/format';

const iso = (ms: number) => new Date(ms).toISOString();

describe('tz database', () => {
  it('exposes the bundled IANA version', () => {
    expect(TZDATA_VERSION).toMatch(/^\d{4}[a-z]$/);
  });
});

describe('offsets and daylight saving time', () => {
  it('handles US DST start and end (2026)', () => {
    // DST starts Sunday March 8 2026 at 2:00 AM local in New York.
    expect(offsetAt('America/New_York', Date.UTC(2026, 2, 8, 6, 59))).toBe(-300);
    expect(offsetAt('America/New_York', Date.UTC(2026, 2, 8, 7, 0))).toBe(-240);
    // DST ends Sunday November 1 2026 at 2:00 AM local (6:00 UTC).
    expect(offsetAt('America/New_York', Date.UTC(2026, 10, 1, 5, 59))).toBe(-240);
    expect(offsetAt('America/New_York', Date.UTC(2026, 10, 1, 6, 0))).toBe(-300);
    expect(abbrAt('America/New_York', Date.UTC(2026, 6, 1))).toBe('EDT');
    expect(abbrAt('America/New_York', Date.UTC(2026, 0, 1))).toBe('EST');
  });

  it('handles EU DST transitions (last Sunday of March / October at 01:00 UTC)', () => {
    expect(offsetAt('Europe/London', Date.UTC(2026, 2, 29, 0, 59))).toBe(0);
    expect(offsetAt('Europe/London', Date.UTC(2026, 2, 29, 1, 0))).toBe(60);
    expect(offsetAt('Europe/Berlin', Date.UTC(2026, 9, 25, 0, 59))).toBe(120);
    expect(offsetAt('Europe/Berlin', Date.UTC(2026, 9, 25, 1, 0))).toBe(60);
  });

  it('handles Southern Hemisphere DST (Sydney, Santiago)', () => {
    // Sydney: AEDT (+11) in January, AEST (+10) in July.
    expect(offsetAt('Australia/Sydney', Date.UTC(2026, 0, 15))).toBe(660);
    expect(offsetAt('Australia/Sydney', Date.UTC(2026, 6, 15))).toBe(600);
    expect(isDst('Australia/Sydney', Date.UTC(2026, 0, 15))).toBe(true);
    expect(isDst('Australia/Sydney', Date.UTC(2026, 6, 15))).toBe(false);
    // DST in Sydney starts first Sunday of October (Oct 4 2026, 2:00 AM -> 3:00 AM).
    const r = resolveWall('Australia/Sydney', { year: 2026, month: 10, day: 4, hour: 2, minute: 30 });
    expect(r.status).toBe('nonexistent');
  });

  it('handles zones without DST', () => {
    for (const tz of ['Asia/Tokyo', 'Africa/Blantyre', 'Asia/Taipei', 'America/Phoenix', 'Asia/Kolkata']) {
      expect(offsetAt(tz, Date.UTC(2026, 0, 15))).toBe(offsetAt(tz, Date.UTC(2026, 6, 15)));
      expect(isDst(tz, Date.UTC(2026, 6, 15))).toBe(false);
    }
    expect(offsetAt('Africa/Blantyre', Date.UTC(2026, 11, 3))).toBe(120);
  });

  it('handles fractional offsets (India, Nepal, Newfoundland, Chatham, Eucla)', () => {
    expect(offsetAt('Asia/Kolkata', Date.UTC(2026, 11, 3))).toBe(330);
    expect(offsetAt('Asia/Kathmandu', Date.UTC(2026, 11, 3))).toBe(345);
    expect(offsetAt('America/St_Johns', Date.UTC(2026, 11, 3))).toBe(-210);
    expect(offsetAt('America/St_Johns', Date.UTC(2026, 6, 3))).toBe(-150);
    expect(offsetAt('Pacific/Chatham', Date.UTC(2026, 0, 3))).toBe(825);
    expect(offsetAt('Australia/Eucla', Date.UTC(2026, 0, 3))).toBe(525);
    expect(formatOffset(345)).toBe('UTC+5:45');
    expect(formatOffset(-210)).toBe('UTC−3:30');
    expect(formatOffset(-210, true)).toBe('UTC-3:30');
    expect(formatDiff(345 - 330)).toBe('+15m');
  });

  it('converts between half-hour and quarter-hour zones', () => {
    const utc = wallToUtc('Asia/Kolkata', { year: 2026, month: 12, day: 3, hour: 9, minute: 0 });
    const ktm = toZoned('Asia/Kathmandu', utc);
    expect([ktm.hour, ktm.minute]).toEqual([9, 15]);
    const adl = toZoned('Australia/Adelaide', utc); // ACDT +10:30 in December
    expect([adl.hour, adl.minute]).toEqual([14, 0]);
    const nfld = toZoned('America/St_Johns', utc); // NST -3:30
    expect([nfld.day, nfld.hour, nfld.minute]).toEqual([3, 0, 0]);
  });

  it('applies historical rule changes', () => {
    // Before 2007 US DST started on the first Sunday of April.
    expect(offsetAt('America/New_York', Date.UTC(2006, 2, 20, 12))).toBe(-300);
    expect(offsetAt('America/New_York', Date.UTC(2007, 2, 20, 12))).toBe(-240);
    // Samoa skipped 30 December 2011 when it moved across the date line.
    expect(offsetAt('Pacific/Apia', Date.UTC(2011, 11, 29, 9))).toBe(-600);
    expect(offsetAt('Pacific/Apia', Date.UTC(2011, 11, 30, 11))).toBe(840);
    // Nepal moved from +5:30 to +5:45 in 1986.
    expect(offsetAt('Asia/Kathmandu', Date.UTC(1985, 0, 1))).toBe(330);
  });

  it('reports the next transition', () => {
    const t = nextTransition('Europe/London', Date.UTC(2026, 11, 3));
    expect(t).not.toBeNull();
    expect(iso(t!.utc)).toBe('2027-03-28T01:00:00.000Z');
    expect(nextTransition('Asia/Tokyo', Date.UTC(2026, 11, 3))).toBeNull();
  });
});

describe('wall time resolution', () => {
  it('resolves ordinary times', () => {
    const r = resolveWall('America/Los_Angeles', { year: 2026, month: 12, day: 3, hour: 8, minute: 0 });
    expect(r.status).toBe('ok');
    expect(iso(r.utc)).toBe('2026-12-03T16:00:00.000Z');
  });

  it('detects nonexistent times and moves them forward', () => {
    const r = resolveWall('America/New_York', { year: 2026, month: 3, day: 8, hour: 2, minute: 30 });
    expect(r.status).toBe('nonexistent');
    if (r.status !== 'nonexistent') return;
    expect(r.gapMinutes).toBe(60);
    const z = toZoned('America/New_York', r.utc);
    expect([z.hour, z.minute]).toEqual([3, 30]);
    expect(iso(r.transition)).toBe('2026-03-08T07:00:00.000Z');
  });

  it('detects ambiguous times and offers both instants', () => {
    const r = resolveWall('America/New_York', { year: 2026, month: 11, day: 1, hour: 1, minute: 30 });
    expect(r.status).toBe('ambiguous');
    if (r.status !== 'ambiguous') return;
    expect(iso(r.earlier)).toBe('2026-11-01T05:30:00.000Z'); // EDT
    expect(iso(r.later)).toBe('2026-11-01T06:30:00.000Z'); // EST
    expect(r.offsetEarlier).toBe(-240);
    expect(r.offsetLater).toBe(-300);
    const later = resolveWall('America/New_York', { year: 2026, month: 11, day: 1, hour: 1, minute: 30 }, 'later');
    expect(later.utc).toBe(r.later);
  });

  it('detects the Lord Howe 30-minute DST overlap', () => {
    // Lord Howe Island turns clocks back 30 minutes (2:00 -> 1:30) on the first Sunday of April.
    const r = resolveWall('Australia/Lord_Howe', { year: 2026, month: 4, day: 5, hour: 1, minute: 45 });
    expect(r.status).toBe('ambiguous');
  });

  it('handles the skipped day in Samoa (2011-12-30)', () => {
    const r = resolveWall('Pacific/Apia', { year: 2011, month: 12, day: 30, hour: 12, minute: 0 });
    expect(r.status).toBe('nonexistent');
  });

  it('round-trips every hour of a DST-change day', () => {
    const date = { year: 2026, month: 3, day: 29 };
    const start = startOfDay('Europe/Paris', date);
    for (let h = 0; h < 23; h++) {
      const utc = start + h * 3600_000;
      const z = toZoned('Europe/Paris', utc);
      const back = resolveWall('Europe/Paris', z);
      expect(back.utc).toBe(utc);
    }
  });
});

describe('calendar arithmetic', () => {
  it('knows leap years', () => {
    expect(isLeapYear(2024)).toBe(true);
    expect(isLeapYear(2026)).toBe(false);
    expect(isLeapYear(2000)).toBe(true);
    expect(isLeapYear(2100)).toBe(false);
    expect(daysInMonth(2028, 2)).toBe(29);
    expect(addDays({ year: 2028, month: 2, day: 28 }, 1)).toEqual({ year: 2028, month: 2, day: 29 });
    expect(addDays({ year: 2026, month: 2, day: 28 }, 1)).toEqual({ year: 2026, month: 3, day: 1 });
    expect(addDays({ year: 2026, month: 12, day: 31 }, 1)).toEqual({ year: 2027, month: 1, day: 1 });
  });

  it('converts across the leap day', () => {
    const utc = wallToUtc('Pacific/Auckland', { year: 2028, month: 3, day: 1, hour: 6, minute: 0 });
    const la = toZoned('America/Los_Angeles', utc);
    expect([la.month, la.day]).toEqual([2, 29]);
  });

  it('computes day lengths on DST days', () => {
    expect(dayLengthHours('America/New_York', { year: 2026, month: 3, day: 8 })).toBe(23);
    expect(dayLengthHours('America/New_York', { year: 2026, month: 11, day: 1 })).toBe(25);
    expect(dayLengthHours('Asia/Tokyo', { year: 2026, month: 3, day: 8 })).toBe(24);
    expect(dayLengthHours('Australia/Lord_Howe', { year: 2026, month: 4, day: 5 })).toBe(24.5);
  });

  it('keeps the wall time when shifting days across DST', () => {
    const fri = wallToUtc('America/New_York', { year: 2026, month: 3, day: 6, hour: 9, minute: 0 });
    const mon = shiftDays('America/New_York', fri, 3);
    const z = toZoned('America/New_York', mon);
    expect([z.day, z.hour]).toEqual([9, 9]);
    expect(mon - fri).toBe(71 * 3600_000);
  });

  it('counts days between dates', () => {
    expect(daysBetween({ year: 2026, month: 12, day: 3 }, { year: 2027, month: 1, day: 2 })).toBe(30);
  });
});

describe('International Date Line', () => {
  it('shows different calendar dates on either side', () => {
    const utc = Date.UTC(2026, 11, 3, 22, 0);
    const kiritimati = toZoned('Pacific/Kiritimati', utc); // UTC+14
    const pagoPago = toZoned('Pacific/Pago_Pago', utc); // UTC-11
    expect(kiritimati.offset).toBe(840);
    expect(pagoPago.offset).toBe(-660);
    expect([kiritimati.day, kiritimati.hour]).toEqual([4, 12]);
    expect([pagoPago.day, pagoPago.hour]).toEqual([3, 11]);
    expect(daysBetween(pagoPago, kiritimati)).toBe(1);
  });

  it('can be two calendar days apart', () => {
    const utc = Date.UTC(2026, 11, 4, 11, 0); // 23:00 Dec 3 in UTC-12
    const bakerIsland = toZoned('Etc/GMT+12', utc);
    const line = toZoned('Pacific/Kiritimati', utc);
    expect(bakerIsland.day).toBe(3);
    expect(line.day).toBe(5);
  });

  it('converts Taipei to San Francisco across the date line', () => {
    const utc = wallToUtc('Asia/Taipei', { year: 2026, month: 12, day: 4, hour: 0, minute: 0 });
    const sf = toZoned('America/Los_Angeles', utc);
    expect([sf.day, sf.hour, sf.weekday]).toEqual([3, 8, 4]);
  });
});
