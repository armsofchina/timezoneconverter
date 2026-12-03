import { describe, expect, it } from 'vitest';
import { describeDiffFrom, formatClock, formatOffset, zoneLabel } from '../src/lib/format';
import { abbrAt } from '../src/lib/tz';

describe('formatting', () => {
  it('formats offsets with fractional hours', () => {
    expect(formatOffset(330)).toBe('UTC+5:30');
    expect(formatOffset(-210)).toBe('UTC−3:30');
    expect(formatOffset(0)).toBe('UTC+0');
  });

  it('formats 12- and 24-hour clocks', () => {
    expect(formatClock(0, 0, true)).toBe('12:00 AM');
    expect(formatClock(12, 30, true)).toBe('12:30 PM');
    expect(formatClock(7, 5, false)).toBe('07:05');
  });

  it('does not repeat numeric abbreviations next to the offset', () => {
    const t = Date.UTC(2026, 11, 3, 12);
    expect(zoneLabel(abbrAt('America/Los_Angeles', t), -480)).toBe('PST · UTC−8');
    expect(zoneLabel(abbrAt('Asia/Kathmandu', t), 345)).toBe('UTC+5:45');
    expect(zoneLabel(abbrAt('Europe/London', t), 0)).toBe('GMT · UTC+0');
  });

  it('describes differences in plain English', () => {
    expect(describeDiffFrom(-600, 'your current location')).toBe('10 hours behind your current location');
    expect(describeDiffFrom(330, 'London')).toBe('5 hours 30 minutes ahead of London');
    expect(describeDiffFrom(0, 'London')).toBe('Same time as London');
  });
});
