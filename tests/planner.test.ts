import { describe, expect, it } from 'vitest';
import { classify, defaultHours, presetHours, sanitizeHours, summarizeHours, type Hours } from '../src/lib/hours';
import { describeParticipant, evaluateSlot, findMeetingTimes, type Participant } from '../src/lib/planner';
import { formatMinutes } from '../src/lib/format';
import { toZoned, wallToUtc } from '../src/lib/tz';

const p = (id: string, tz: string, hours: Hours = defaultHours()): Participant => ({ id, name: id, tz, hours });

describe('hours model', () => {
  it('classifies work, awake and sleep', () => {
    const h = defaultHours(); // Mon-Fri 9-17, awake 7-22
    expect(classify(h, 1, 9 * 60)).toBe('work');
    expect(classify(h, 1, 17 * 60)).toBe('awake');
    expect(classify(h, 1, 8 * 60)).toBe('awake');
    expect(classify(h, 1, 6 * 60 + 59)).toBe('sleep');
    expect(classify(h, 1, 22 * 60)).toBe('sleep');
    expect(classify(h, 0, 10 * 60)).toBe('awake'); // Sunday
  });

  it('summarizes and sanitizes', () => {
    const fmt = (m: number) => formatMinutes(m, false);
    expect(summarizeHours(defaultHours(), fmt)).toBe('Mon–Fri 09:00–17:00');
    const h = sanitizeHours({ preset: 'bogus', days: [{ on: true, start: 900, end: 100 }], wakeStart: -5, wakeEnd: 99999 });
    expect(h.preset).toBe('standard');
    expect(h.days[0].start).toBeLessThan(h.days[0].end);
    expect(h.wakeStart).toBe(0);
    expect(h.wakeEnd).toBe(1440);
    expect(summarizeHours(presetHours('evening'), fmt)).toBe('Mon–Fri 17:00–21:00');
  });
});

describe('meeting planner', () => {
  it('finds perfect overlaps when they exist', () => {
    const res = findMeetingTimes([p('London', 'Europe/London'), p('Berlin', 'Europe/Berlin')], {
      startDate: { year: 2026, month: 12, day: 7 }, // Monday
      days: 1,
      durationMin: 60,
      excludeWeekends: true,
      referenceTz: 'Europe/London',
    });
    expect(res.perfectCount).toBeGreaterThan(0);
    const best = res.suggestions[0];
    expect(best.allIdeal).toBe(true);
    expect(best.score).toBe(100);
    // Window: London 9:00-16:00 overlaps Berlin 10:00-17:00 => London 9:00 to 15:00 starts.
    const z = toZoned('Europe/London', best.start);
    expect(z.hour).toBe(9);
    expect(best.flexibleUntil).not.toBeNull();
    expect(toZoned('Europe/London', best.flexibleUntil!).hour).toBe(15);
  });

  it('recommends compromises with explanations (Malawi, NY, SF, London, Taipei)', () => {
    const people = [
      p('Blantyre', 'Africa/Blantyre'),
      p('New York', 'America/New_York'),
      p('San Francisco', 'America/Los_Angeles'),
      p('London', 'Europe/London'),
      p('Taipei', 'Asia/Taipei'),
    ];
    const res = findMeetingTimes(people, {
      startDate: { year: 2026, month: 12, day: 7 },
      days: 5,
      durationMin: 60,
      excludeWeekends: true,
      referenceTz: 'Africa/Blantyre',
    });
    expect(res.perfectCount).toBe(0);
    expect(res.suggestions.length).toBeGreaterThan(3);
    const best = res.suggestions[0];
    expect(best.allIdeal).toBe(false);
    // The best compromise must not put anyone in the middle of the night.
    for (const e of best.participants) {
      const h = e.start.hour;
      expect(h >= 6 && h <= 23).toBe(true);
    }
    // Suggestions are sorted by quality.
    for (let i = 1; i < res.suggestions.length; i++) {
      const a = res.suggestions[i - 1];
      const b = res.suggestions[i];
      expect(Number(a.allAvailable) >= Number(b.allAvailable)).toBe(true);
      if (a.allAvailable === b.allAvailable) expect(a.penalty).toBeLessThanOrEqual(b.penalty + 1e-9);
    }
    // Each suggestion is a different time of day; repeats are folded into alsoOn.
    const times = res.suggestions.map((s) => {
      const z = toZoned('Africa/Blantyre', s.start);
      return z.hour * 60 + z.minute;
    });
    expect(new Set(times).size).toBe(times.length);
    expect(best.alsoOn.length).toBeGreaterThan(0);
    // Explanations name the conflict.
    const someoneOff = best.participants.find((e) => e.status !== 'ideal')!;
    const text = describeParticipant(someoneOff, defaultHours(), true);
    expect(text).toMatch(/early|late/i);
  });

  it('distributes inconvenience fairly', () => {
    // Two people 12 hours apart: a fair slot splits early/late rather than
    // putting one person at 3 AM.
    const people = [p('NY', 'America/New_York'), p('Manila', 'Asia/Manila')];
    const res = findMeetingTimes(people, {
      startDate: { year: 2026, month: 12, day: 8 },
      days: 1,
      durationMin: 30,
      excludeWeekends: false,
      referenceTz: 'America/New_York',
    });
    const best = res.suggestions[0];
    const costs = best.participants.map((e) => e.cost);
    expect(Math.max(...costs)).toBeLessThan(4);
    expect(best.allAvailable).toBe(true);
  });

  it('excludes weekends for every participant', () => {
    const res = findMeetingTimes([p('SF', 'America/Los_Angeles'), p('Taipei', 'Asia/Taipei')], {
      startDate: { year: 2026, month: 12, day: 4 }, // Friday in SF
      days: 3,
      durationMin: 60,
      excludeWeekends: true,
      referenceTz: 'America/Los_Angeles',
    });
    for (const s of res.suggestions) {
      for (const e of s.participants) {
        expect([0, 6]).not.toContain(e.start.weekday);
      }
    }
  });

  it('respects per-weekday hours', () => {
    const h = defaultHours();
    h.preset = 'custom';
    h.days[3] = { on: true, start: 13 * 60, end: 15 * 60 }; // Wednesday afternoons only
    const tz = 'Europe/Paris';
    const wedMorning = wallToUtc(tz, { year: 2026, month: 12, day: 9, hour: 10, minute: 0 });
    const wedAfternoon = wallToUtc(tz, { year: 2026, month: 12, day: 9, hour: 13, minute: 0 });
    expect(evaluateSlot([p('x', tz, h)], wedMorning, 60).allIdeal).toBe(false);
    expect(evaluateSlot([p('x', tz, h)], wedAfternoon, 60).allIdeal).toBe(true);
  });

  it('handles meetings across the International Date Line', () => {
    // Auckland (UTC+13 in December) and Honolulu (UTC-10): 23 hours apart.
    const people = [p('Auckland', 'Pacific/Auckland'), p('Honolulu', 'Pacific/Honolulu')];
    const res = findMeetingTimes(people, {
      startDate: { year: 2026, month: 12, day: 7 },
      days: 5,
      durationMin: 60,
      excludeWeekends: true,
      referenceTz: 'Pacific/Auckland',
    });
    expect(res.suggestions.length).toBeGreaterThan(0);
    const best = res.suggestions[0];
    const [akl, hnl] = best.participants;
    // Different calendar dates on either side of the line.
    expect(akl.start.day).not.toBe(hnl.start.day);
    expect(best.allAvailable).toBe(true);
  });

  it('handles DST changes inside the search range', () => {
    const people = [p('NY', 'America/New_York'), p('London', 'Europe/London')];
    // US switches on March 8 2026, UK on March 29 2026: the overlap changes.
    const res = findMeetingTimes(people, {
      startDate: { year: 2026, month: 3, day: 9 },
      days: 1,
      durationMin: 60,
      excludeWeekends: true,
      referenceTz: 'America/New_York',
    });
    const best = res.suggestions[0];
    expect(best.allIdeal).toBe(true);
    // During the gap weeks the offset is only 4 hours: NY 9:00 = London 13:00.
    const [ny, ldn] = best.participants;
    expect(ldn.start.hour - ny.start.hour).toBe(4);
  });
});
