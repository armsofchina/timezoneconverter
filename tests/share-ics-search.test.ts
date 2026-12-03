import { describe, expect, it } from 'vitest';
import raw from '../src/data/cities.json';
import { buildCityDb, canonicalZone, refForZone } from '../src/lib/cities';
import { buildIcs, escapeText, foldLine, googleCalendarUrl, icsDate } from '../src/lib/ics';
import { buildSearchIndex, parseOffsetQuery, search } from '../src/lib/search';
import { buildShareUrl, decodeShare, encodeShare, formatConversionText } from '../src/lib/share';
import { wallToUtc } from '../src/lib/tz';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = buildCityDb(raw as any);
const index = buildSearchIndex(db);
const NOW = Date.UTC(2026, 11, 3, 12);
const first = (q: string) => search(index, q, NOW)[0];

describe('city database', () => {
  it('contains major cities, capitals and airports', () => {
    expect(db.cities.length).toBeGreaterThan(5000);
    expect(db.airports.length).toBeGreaterThan(2000);
    const capitals = db.cities.filter((c) => c.capital === 1);
    expect(capitals.length).toBeGreaterThan(180);
    for (const c of db.cities.slice(0, 500)) expect(c.tz).toMatch(/\//);
  });

  it('maps device zones to cities', () => {
    expect(canonicalZone('Asia/Calcutta')).toBe('Asia/Kolkata');
    expect(refForZone('Asia/Calcutta', db).name).toBe('Kolkata');
    expect(refForZone('America/Los_Angeles', db).name).toBe('Los Angeles');
    expect(refForZone('Africa/Blantyre', db).name).toBe('Blantyre');
    expect(refForZone('Etc/GMT+5', db).kind).toBe('zone');
  });
});

describe('search', () => {
  it('finds cities by name, with and without diacritics', () => {
    expect(first('taipei')?.ref.name).toBe('Taipei');
    expect(first('Blantyre')?.ref.cc).toBe('MW');
    expect(first('sao paulo')?.ref.name).toBe('São Paulo');
    expect(first('zurich')?.ref.name).toBe('Zürich');
    expect(first('addis')?.ref.name).toBe('Addis Ababa');
    expect(first('new york')?.ref.name).toBe('New York');
    expect(first('nyc')?.ref.name).toBe('New York');
  });

  it('finds cities by former names and qualifiers', () => {
    expect(first('bombay')?.ref.name).toBe('Mumbai');
    expect(first('kiev')?.ref.name).toBe('Kyiv');
    expect(first('portland oregon')?.ref.admin).toBe('Oregon');
    expect(first('portland maine')?.ref.admin).toBe('Maine');
    expect(first('london, ontario')?.ref.cc).toBe('CA');
  });

  it('finds airport codes', () => {
    const r = first('LHR');
    expect(r?.ref.name).toBe('London');
    expect(r?.kind === 'city' && r.airport?.iata).toBe('LHR');
    expect(first('blz')?.ref.name).toBe('Blantyre');
    expect(first('JFK')?.ref.name).toBe('New York');
  });

  it('finds countries', () => {
    expect(first('japan')?.ref.name).toBe('Tokyo');
    expect(first('malawi')?.ref.cc).toBe('MW');
    const usa = search(index, 'usa', NOW).slice(0, 5);
    expect(usa.every((r) => r.ref.cc === 'US')).toBe(true);
  });

  it('finds time zones and abbreviations', () => {
    expect(first('Asia/Kathmandu')?.ref.tz).toBe('Asia/Kathmandu');
    expect(first('PST')?.ref.tz).toBe('America/Los_Angeles');
    expect(first('CET')?.ref.tz).toBe('Europe/Paris');
    expect(first('UTC')?.ref.tz).toBe('UTC');
    const ist = search(index, 'IST', NOW).map((r) => r.ref.tz);
    expect(ist).toContain('Asia/Kolkata');
  });

  it('finds zones by UTC offset', () => {
    expect(parseOffsetQuery('UTC+5:45')).toBe(345);
    expect(parseOffsetQuery('gmt-3')).toBe(-180);
    expect(parseOffsetQuery('+0530')).toBe(330);
    expect(parseOffsetQuery('utc')).toBeNull();
    expect(first('UTC+5:45')?.ref.tz).toBe('Asia/Kathmandu');
    const plus8 = search(index, 'UTC+8', NOW).map((r) => r.ref.tz);
    expect(plus8).toContain('Asia/Taipei');
    expect(plus8).toContain('Asia/Singapore');
  });
});

describe('share links and text', () => {
  it('round-trips the share payload', () => {
    const payload = { utc: Date.UTC(2026, 11, 3, 16, 0), cities: ['5391959', 'z:Asia/Kolkata'], refIndex: 1, durationMin: 60, title: 'Weekly sync & review' };
    const decoded = decodeShare(`#${encodeShare(payload)}`);
    expect(decoded).toEqual(payload);
    const url = buildShareUrl('https://example.com', payload);
    expect(url.startsWith('https://example.com/converter#t=20261203T1600Z')).toBe(true);
  });

  it('rejects malformed share fragments', () => {
    expect(decodeShare('#t=garbage&c=1')).toBeNull();
    expect(decodeShare('#t=20261203T1600Z&c=')).toBeNull();
    expect(decodeShare('#t=20261203T1600Z&c=z:Not/AZone,<script>')).toBeNull();
    expect(decodeShare('')).toBeNull();
  });

  it('formats copied text like the spec example', () => {
    const utc = wallToUtc('America/Los_Angeles', { year: 2026, month: 12, day: 3, hour: 8, minute: 0 });
    const text = formatConversionText(
      [
        { name: 'San Francisco', tz: 'America/Los_Angeles' },
        { name: 'New York', tz: 'America/New_York' },
        { name: 'London', tz: 'Europe/London' },
        { name: 'Blantyre', tz: 'Africa/Blantyre' },
        { name: 'Taipei', tz: 'Asia/Taipei' },
      ],
      utc,
      { hour12: true, dateOrder: 'mdy' },
    );
    expect(text).toBe(
      [
        'Thursday, December 3, 2026',
        '',
        '• San Francisco: 8:00 AM',
        '• New York: 11:00 AM',
        '• London: 4:00 PM',
        '• Blantyre: 6:00 PM',
        '• Taipei: 12:00 AM (Friday)',
      ].join('\n'),
    );
  });
});

describe('iCalendar export', () => {
  it('produces a valid VEVENT in UTC', () => {
    const start = Date.UTC(2026, 11, 3, 16, 0);
    const ics = buildIcs([{ title: 'Sync, planning; Q1', description: 'Line 1\nLine 2', start, end: start + 3600_000, uid: 'abc@test' }], start);
    expect(ics).toContain('BEGIN:VCALENDAR\r\n');
    expect(ics).toContain('DTSTART:20261203T160000Z');
    expect(ics).toContain('DTEND:20261203T170000Z');
    expect(ics).toContain('SUMMARY:Sync\\, planning\\; Q1');
    expect(ics).toContain('DESCRIPTION:Line 1\\nLine 2');
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(icsDate(start)).toBe('20261203T160000Z');
  });

  it('escapes and folds long lines', () => {
    expect(escapeText('a\\b')).toBe('a\\\\b');
    const long = `DESCRIPTION:${'é'.repeat(100)}`;
    const folded = foldLine(long);
    for (const line of folded.split('\r\n')) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
    expect(folded.replace(/\r\n /g, '')).toBe(long);
  });

  it('builds Google Calendar links', () => {
    const start = Date.UTC(2026, 11, 3, 16, 0);
    const url = googleCalendarUrl({ title: 'Sync', start, end: start + 1800_000 });
    expect(url).toContain('dates=20261203T160000Z%2F20261203T163000Z');
    expect(url).toContain('action=TEMPLATE');
  });
});
