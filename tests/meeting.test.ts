import { describe, expect, it } from 'vitest';
import { defaultHours } from '../src/lib/hours';
import { bestFit, dayOverview, fitRuns, suggestionFit } from '../src/lib/meeting';
import { findMeetingTimes, type Participant } from '../src/lib/planner';
import { wallToUtc } from '../src/lib/tz';

const p = (id: string, tz: string): Participant => ({ id, name: id, tz, hours: defaultHours() });
const LONDON_NY = [p('London', 'Europe/London'), p('New York', 'America/New_York')];
const THU = { year: 2026, month: 12, day: 3 };

describe('find meeting time: day overview', () => {
  it('rates every half hour green, yellow or red', () => {
    const day = dayOverview(LONDON_NY, 'Europe/London', THU, 60);
    expect(day.slots).toHaveLength(48);
    const at = (h: number, m = 0) => day.slots.find((s) => s.start === wallToUtc('Europe/London', { ...THU, hour: h, minute: m }))!;
    // 14:00 London = 09:00 New York: inside everyone's working hours.
    expect(at(14).fit).toBe('good');
    expect(at(14).fits).toEqual(['good', 'good']);
    // 13:00 London = 08:00 New York: awake but early there.
    expect(at(13).fit).toBe('fair');
    expect(at(13).fits).toEqual(['good', 'fair']);
    // 09:00 London = 04:00 New York: asleep.
    expect(at(9).fit).toBe('bad');
    expect(at(9).fits).toEqual(['good', 'bad']);
    expect(day.best).toBe('good');
  });

  it('agrees with the meeting planner ranking', () => {
    const day = dayOverview(LONDON_NY, 'Europe/London', THU, 60);
    const best = findMeetingTimes(LONDON_NY, {
      startDate: THU,
      days: 1,
      durationMin: 60,
      excludeWeekends: false,
      referenceTz: 'Europe/London',
      maxResults: 3,
    }).suggestions;
    expect(suggestionFit(best[0])).toBe('good');
    expect(day.slots.find((s) => s.start === best[0].start)?.fit).toBe('good');
  });

  it('has 23 or 25 hours of slots on DST change days', () => {
    expect(dayOverview(LONDON_NY, 'Europe/London', { year: 2026, month: 3, day: 29 }, 30).slots).toHaveLength(46);
    expect(dayOverview(LONDON_NY, 'Europe/London', { year: 2026, month: 10, day: 25 }, 30).slots).toHaveLength(50);
  });

  it('ignores times that have already passed', () => {
    // From 17:00 London is past its working hours, so the rest of the day is
    // at best yellow.
    const now = wallToUtc('Europe/London', { ...THU, hour: 17, minute: 0 });
    const day = dayOverview(LONDON_NY, 'Europe/London', THU, 60, { now });
    expect(day.slots.filter((s) => s.past)).toHaveLength(34);
    expect(day.best).toBe('fair');
    const late = wallToUtc('Europe/London', { ...THU, hour: 23, minute: 59 });
    expect(dayOverview(LONDON_NY, 'Europe/London', THU, 60, { now: late }).best).toBeNull();
  });

  it('shows yellow at best when there is no shared working time', () => {
    const group = [p('Taipei', 'Asia/Taipei'), p('San Francisco', 'America/Los_Angeles'), p('London', 'Europe/London')];
    const day = dayOverview(group, 'Asia/Taipei', THU, 60);
    expect(day.slots.some((s) => s.fit === 'good')).toBe(false);
    expect(day.best).not.toBe('good');
  });
});

describe('find meeting time: helpers', () => {
  it('merges runs of the same colour', () => {
    expect(fitRuns(['bad', 'bad', 'fair', 'good', 'good', 'good', 'fair'])).toEqual([
      { from: 0, to: 2, fit: 'bad' },
      { from: 2, to: 3, fit: 'fair' },
      { from: 3, to: 6, fit: 'good' },
      { from: 6, to: 7, fit: 'fair' },
    ]);
    expect(fitRuns([])).toEqual([]);
  });

  it('picks the best rating', () => {
    expect(bestFit(['bad', 'fair', 'bad'])).toBe('fair');
    expect(bestFit(['bad', 'good'])).toBe('good');
    expect(bestFit([])).toBeNull();
  });
});
