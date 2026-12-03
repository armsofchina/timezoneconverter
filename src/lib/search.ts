/**
 * Offline search over cities, countries, airport codes, IANA zone names,
 * abbreviations (PST, CET, IST...) and UTC offsets ("UTC+5:45", "GMT-3").
 */
import type { Airport, City, CityDb } from './cities';
import { canonicalZone, cityRef, zoneRef, zoneRepresentative } from './cities';
import { formatOffset } from './format';
import { abbrAt, allZoneNames, geographicZones, offsetAt } from './tz';
import type { CityRef } from './types';

export type SearchResult =
  | { kind: 'city'; ref: CityRef; city: City; airport?: Airport; score: number; detail?: string }
  | { kind: 'zone'; ref: CityRef; score: number; detail: string };

export const normalize = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[’'`.]/g, '')
    .replace(/[^a-z0-9+\-:/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Popular alternative country names. */
const COUNTRY_ALIASES: Record<string, string[]> = {
  US: ['usa', 'united states of america', 'america', 'us', 'states'],
  GB: ['uk', 'britain', 'great britain', 'england', 'scotland', 'wales', 'northern ireland'],
  AE: ['uae', 'emirates'],
  KR: ['korea', 'south korea', 'republic of korea'],
  KP: ['north korea'],
  CN: ['prc', 'mainland china'],
  TW: ['roc', 'republic of china', 'formosa'],
  NL: ['holland', 'the netherlands'],
  CZ: ['czech republic'],
  CI: ["cote d'ivoire", 'cote divoire'],
  CD: ['drc', 'dr congo', 'congo kinshasa'],
  CG: ['congo brazzaville'],
  MM: ['burma'],
  SZ: ['swaziland'],
  TR: ['turkiye', 'turkey'],
  RU: ['russian federation'],
  VN: ['viet nam'],
  LA: ['laos'],
  IR: ['persia'],
  MK: ['macedonia'],
  CV: ['cape verde', 'cabo verde'],
  VA: ['vatican'],
  PS: ['palestine'],
};

/** Former / alternative names of well-known cities ("Name|CC" -> aliases). */
const CITY_ALIASES: Record<string, string[]> = {
  'Mumbai|IN': ['bombay'],
  'Kolkata|IN': ['calcutta'],
  'Chennai|IN': ['madras'],
  'Bengaluru|IN': ['bangalore'],
  'Beijing|CN': ['peking'],
  'Guangzhou|CN': ['canton'],
  'Ho Chi Minh City|VN': ['saigon', 'hcmc'],
  'Kyiv|UA': ['kiev'],
  'Yangon|MM': ['rangoon'],
  'Istanbul|TR': ['constantinople'],
  'Saint Petersburg|RU': ['st petersburg', 'leningrad'],
  'New York|US': ['nyc', 'new york city', 'manhattan', 'big apple'],
  'Los Angeles|US': ['la'],
  'San Francisco|US': ['sf', 'bay area', 'silicon valley'],
  'Washington|US': ['washington dc', 'dc', 'district of columbia'],
  'Las Vegas|US': ['vegas'],
  'Mexico City|MX': ['cdmx', 'ciudad de mexico'],
  'Rio de Janeiro|BR': ['rio'],
  'São Paulo|BR': ['sao paulo', 'sampa'],
  'Hong Kong|HK': ['hk'],
  'Taipei|TW': ['taipei city'],
  'Seoul|KR': ['soul'],
  'Almaty|KZ': ['alma ata'],
  'Astana|KZ': ['nur sultan'],
  'Chisinau|MD': ['kishinev'],
  'Kraków|PL': ['cracow', 'krakow'],
  'Munich|DE': ['munchen', 'muenchen'],
  'Köln|DE': ['cologne', 'koeln'],
  'Hannover|DE': ['hanover'],
  'Sevilla|ES': ['seville'],
  'Prague|CZ': ['praha'],
  'Vienna|AT': ['wien'],
  'Rome|IT': ['roma'],
  'Lisbon|PT': ['lisboa'],
  'Copenhagen|DK': ['kobenhavn'],
  'Warsaw|PL': ['warszawa'],
  'Brussels|BE': ['bruxelles', 'brussel'],
  'Geneva|CH': ['geneve', 'genf'],
  'Zürich|CH': ['zurich'],
  'The Hague|NL': ['den haag'],
  'Gurugram|IN': ['gurgaon'],
  'Kathmandu|NP': ['katmandu'],
  'Dhaka|BD': ['dacca'],
  'Nuuk|GL': ['godthab'],
  'Dubai|AE': ['dubayy'],
};

/** Common time zone names and abbreviations mapped to representative IANA zones. */
const ZONE_ALIASES: [string[], string, string][] = [
  [['pt', 'pst', 'pdt', 'pacific', 'pacific time'], 'America/Los_Angeles', 'Pacific Time'],
  [['mt', 'mst', 'mdt', 'mountain', 'mountain time'], 'America/Denver', 'Mountain Time'],
  [['arizona'], 'America/Phoenix', 'Mountain Time (no DST)'],
  [['ct', 'cst', 'cdt', 'central', 'central time'], 'America/Chicago', 'Central Time'],
  [['et', 'est', 'edt', 'eastern', 'eastern time'], 'America/New_York', 'Eastern Time'],
  [['at', 'ast', 'adt', 'atlantic', 'atlantic time'], 'America/Halifax', 'Atlantic Time'],
  [['nt', 'nst', 'ndt', 'newfoundland'], 'America/St_Johns', 'Newfoundland Time'],
  [['akst', 'akdt', 'alaska'], 'America/Anchorage', 'Alaska Time'],
  [['hst', 'hawaii', 'hawaii aleutian'], 'Pacific/Honolulu', 'Hawaii Time'],
  [['gmt', 'greenwich', 'bst', 'british'], 'Europe/London', 'UK Time'],
  [['wet', 'west', 'western european'], 'Europe/Lisbon', 'Western European Time'],
  [['cet', 'cest', 'central european', 'mez'], 'Europe/Paris', 'Central European Time'],
  [['eet', 'eest', 'eastern european'], 'Europe/Athens', 'Eastern European Time'],
  [['msk', 'moscow time'], 'Europe/Moscow', 'Moscow Time'],
  [['ist', 'india', 'indian standard'], 'Asia/Kolkata', 'India Standard Time'],
  [['ist', 'israel'], 'Asia/Jerusalem', 'Israel Time'],
  [['ist', 'irish'], 'Europe/Dublin', 'Irish Time'],
  [['pkt', 'pakistan'], 'Asia/Karachi', 'Pakistan Time'],
  [['npt', 'nepal'], 'Asia/Kathmandu', 'Nepal Time'],
  [['gst', 'gulf'], 'Asia/Dubai', 'Gulf Standard Time'],
  [['ict', 'indochina'], 'Asia/Bangkok', 'Indochina Time'],
  [['wib'], 'Asia/Jakarta', 'Western Indonesia Time'],
  [['sgt', 'singapore time'], 'Asia/Singapore', 'Singapore Time'],
  [['hkt'], 'Asia/Hong_Kong', 'Hong Kong Time'],
  [['cst', 'china', 'china standard', 'beijing time'], 'Asia/Shanghai', 'China Standard Time'],
  [['cst', 'taiwan', 'taipei time'], 'Asia/Taipei', 'Taiwan Time'],
  [['pht', 'pst', 'philippine'], 'Asia/Manila', 'Philippine Time'],
  [['jst', 'japan'], 'Asia/Tokyo', 'Japan Standard Time'],
  [['kst', 'korea'], 'Asia/Seoul', 'Korea Standard Time'],
  [['awst', 'western australia'], 'Australia/Perth', 'Australian Western Time'],
  [['acst', 'acdt', 'central australia'], 'Australia/Adelaide', 'Australian Central Time'],
  [['aest', 'aedt', 'eastern australia'], 'Australia/Sydney', 'Australian Eastern Time'],
  [['nzst', 'nzdt', 'new zealand'], 'Pacific/Auckland', 'New Zealand Time'],
  [['sast', 'south africa'], 'Africa/Johannesburg', 'South Africa Time'],
  [['cat', 'central africa'], 'Africa/Maputo', 'Central Africa Time'],
  [['eat', 'east africa'], 'Africa/Nairobi', 'East Africa Time'],
  [['wat', 'west africa'], 'Africa/Lagos', 'West Africa Time'],
  [['brt', 'brasilia'], 'America/Sao_Paulo', 'Brasília Time'],
  [['art', 'argentina'], 'America/Argentina/Buenos_Aires', 'Argentina Time'],
  [['utc', 'gmt', 'zulu', 'z', 'coordinated universal'], 'UTC', 'Coordinated Universal Time'],
];

interface CityEntry {
  city: City;
  name: string;
  ascii: string;
  admin: string;
  country: string;
  aliases: string[];
  rank: number;
}

interface ZoneEntry {
  tz: string;
  key: string; // normalized full name "america/new york"
  city: string; // normalized exemplar "new york"
}

export interface SearchIndex {
  db: CityDb;
  cities: CityEntry[];
  zones: ZoneEntry[];
  airportsByCode: Map<string, Airport>;
  countryNames: Set<string>;
}

export function buildSearchIndex(db: CityDb): SearchIndex {
  const aliasesByCountry: Record<string, string[]> = {};
  for (const [cc, list] of Object.entries(COUNTRY_ALIASES)) aliasesByCountry[cc] = list.map(normalize);
  const cities: CityEntry[] = db.cities.map((city) => {
    const aliases = [...(CITY_ALIASES[`${city.name}|${city.cc}`] ?? [])].map(normalize);
    const countryAliases = aliasesByCountry[city.cc] ?? [];
    return {
      city,
      name: normalize(city.name),
      ascii: normalize(city.ascii),
      admin: normalize(city.admin),
      country: [normalize(city.country), ...countryAliases].join('|'),
      aliases,
      rank: Math.log10(Math.max(city.pop, 1) + 1) * 4 + (city.capital === 1 ? 6 : city.capital === 2 ? 2 : 0),
    };
  });
  const zoneNames = new Set([...geographicZones(), ...allZoneNames().filter((z) => z.includes('/'))]);
  const zones: ZoneEntry[] = [...zoneNames]
    .filter((tz) => !/^(SystemV|posix|right)\//.test(tz))
    .map((tz) => ({
      tz,
      key: normalize(tz.replace(/_/g, ' ')),
      city: normalize((tz.split('/').pop() ?? tz).replace(/_/g, ' ')),
    }));
  const countryNames = new Set<string>([
    ...Object.values(db.countries).map(normalize),
    ...Object.values(aliasesByCountry).flat(),
  ]);
  return {
    db,
    cities,
    zones,
    airportsByCode: new Map(db.airports.map((a) => [a.iata, a])),
    countryNames,
  };
}

/** Score how well `token` matches `field` (0 = no match). */
function fieldScore(field: string, token: string): number {
  if (!field) return 0;
  if (field === token) return 100;
  if (field.startsWith(token)) return 75 + Math.min(15, (token.length / field.length) * 15);
  const idx = field.indexOf(` ${token}`);
  if (idx >= 0) return 55;
  if (token.length >= 3 && field.includes(token)) return 30;
  return 0;
}

/** Country match: an exact country name ranks that country's cities first. */
function countryScore(field: string, token: string): number {
  let best = 0;
  for (const part of field.split('|')) {
    const s = fieldScore(part, token);
    best = Math.max(best, s === 100 ? 100 : s * 0.45);
  }
  return best;
}

const OFFSET_RE = /^(?:utc|gmt)?\s*([+\-−])\s*(\d{1,2})(?::?(\d{2}))?$/i;

/** Parses "UTC+5:45", "gmt-3", "+0530", "utc 8" into minutes east of UTC. */
export function parseOffsetQuery(q: string): number | null {
  const s = q.trim().toLowerCase().replace(/\s+/g, '');
  if (s === 'utc' || s === 'gmt') return null;
  const m = OFFSET_RE.exec(s) ?? /^(?:utc|gmt)()(\d{1,2})(?::?(\d{2}))?$/.exec(s);
  if (!m) return null;
  const sign = m[1] === '-' || m[1] === '−' ? -1 : 1;
  const h = Number(m[2]);
  const min = m[3] ? Number(m[3]) : 0;
  if (h > 14 || min >= 60) return null;
  return sign * (h * 60 + min);
}

export function search(index: SearchIndex, query: string, now = Date.now(), limit = 40): SearchResult[] {
  const raw = query.trim();
  if (!raw) return [];
  const q = normalize(raw.replace(/,/g, ' '));
  if (!q) return [];
  const results: SearchResult[] = [];
  const seenZones = new Set<string>();

  // ---- UTC offset queries ("UTC+5:30")
  const offset = parseOffsetQuery(raw);
  if (offset !== null) {
    const zones = index.zones.filter((z) => !z.tz.startsWith('Etc/') && offsetAt(z.tz, now) === offset);
    const reps = new Map<string, City>();
    for (const z of zones) {
      const rep = zoneRepresentative(index.db, z.tz);
      if (rep && !reps.has(z.tz)) reps.set(z.tz, rep);
    }
    const sorted = [...reps.entries()].sort((a, b) => b[1].pop - a[1].pop);
    for (const [, city] of sorted.slice(0, limit)) {
      results.push({ kind: 'city', ref: cityRef(city), city, score: 200 + city.pop / 1e5, detail: formatOffset(offset) });
    }
    const etc = offset % 60 === 0 ? (offset === 0 ? 'UTC' : `Etc/GMT${offset > 0 ? '-' : '+'}${Math.abs(offset / 60)}`) : null;
    if (etc) results.push({ kind: 'zone', ref: zoneRef(etc), score: 150, detail: `${formatOffset(offset)} (fixed, no DST)` });
    return results.slice(0, limit);
  }

  const tokens = q.split(' ').filter(Boolean);

  // ---- airport codes
  if (/^[a-z]{3}$/.test(q)) {
    const airport = index.airportsByCode.get(q.toUpperCase());
    const city = airport && index.db.byId.get(airport.cityId);
    if (airport && city) {
      // "USA" is also an airport code: an exact country name wins.
      const isCountry = index.countryNames.has(q);
      results.push({
        kind: 'city',
        ref: cityRef(city),
        city,
        airport,
        score: isCountry ? 90 : 400,
        detail: `${airport.iata} · ${airport.name}`,
      });
    }
  }

  // ---- zone abbreviations and descriptive names
  for (const [aliases, tz, label] of ZONE_ALIASES) {
    let best = 0;
    for (const a of aliases) {
      if (a === q) best = Math.max(best, 120);
      else if (q.length >= 3 && a.startsWith(q)) best = Math.max(best, 60);
    }
    if (!best) continue;
    const rep = zoneRepresentative(index.db, tz);
    const abbr = abbrAt(tz, now);
    const detail = `${label} · ${abbr} · ${formatOffset(offsetAt(tz, now))}`;
    if (tz === 'UTC') results.push({ kind: 'zone', ref: zoneRef('UTC'), score: best + 300, detail });
    else if (rep) results.push({ kind: 'city', ref: cityRef(rep), city: rep, score: best + 250, detail });
    else results.push({ kind: 'zone', ref: zoneRef(tz), score: best + 250, detail });
    seenZones.add(tz);
  }

  // ---- IANA zone identifiers ("Asia/Kolkata", "kolkata", "america/")
  const looksLikeZone = raw.includes('/') || raw.includes('_');
  for (const z of index.zones) {
    let s = 0;
    if (looksLikeZone) s = fieldScore(z.key, q) || fieldScore(z.key, q.replace(/_/g, ' '));
    else if (tokens.length === 1) s = z.city === q ? 60 : 0;
    if (!s) continue;
    const canonical = canonicalZone(z.tz);
    if (seenZones.has(canonical) && !looksLikeZone) continue;
    if (!looksLikeZone) {
      // The city result already covers zones named after a city in the database.
      const rep = zoneRepresentative(index.db, z.tz);
      if (rep && normalize(rep.name) === z.city) continue;
    }
    seenZones.add(canonical);
    results.push({
      kind: 'zone',
      ref: { ...zoneRef(z.tz) },
      score: (looksLikeZone ? 180 : 20) + s,
      detail: `${z.tz} · ${formatOffset(offsetAt(z.tz, now))}`,
    });
  }

  // ---- cities (every token must match name, alias, region or country)
  for (const e of index.cities) {
    let total = 0;
    let nameHit = 0;
    let ok = true;
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      // The full query may match a multi-word name ("new york", "addis ababa").
      const fullName = i === 0 && tokens.length > 1 ? Math.max(fieldScore(e.name, q), fieldScore(e.ascii, q)) : 0;
      if (fullName) {
        total += fullName * 1.2;
        nameHit = fullName;
        break;
      }
      const name = Math.max(fieldScore(e.name, t), fieldScore(e.ascii, t));
      let alias = 0;
      for (const a of e.aliases) alias = Math.max(alias, a === q ? 110 : fieldScore(a, t) * 0.9);
      const admin = fieldScore(e.admin, t) * 0.45;
      const country = countryScore(e.country, t);
      const best = Math.max(name, alias, admin, country);
      if (!best) {
        ok = false;
        break;
      }
      if (name || alias) nameHit = Math.max(nameHit, name, alias);
      total += best;
    }
    if (!ok) continue;
    const score = total / tokens.length + (nameHit ? 10 : 0) + e.rank;
    results.push({ kind: 'city', ref: cityRef(e.city), city: e.city, score });
  }

  results.sort((a, b) => b.score - a.score);
  // Deduplicate cities (an airport hit and a name hit for the same city).
  const seen = new Set<string>();
  const out: SearchResult[] = [];
  for (const r of results) {
    const key = r.kind === 'city' ? `c${r.city.id}` : `z${r.ref.tz}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(r);
    if (out.length >= limit) break;
  }
  return out;
}

/** Cities suggested when the search box is empty. */
export function popularCities(db: CityDb, count = 12): City[] {
  const ids = [
    5391959, // San Francisco
    5128581, // New York City
    2643743, // London
    2988507, // Paris
    1850147, // Tokyo
    1668341, // Taipei
    1880252, // Singapore
    292223, // Dubai
    1275339, // Mumbai
    2147714, // Sydney
    931755, // Blantyre
    2306104, // Accra
    344979, // Addis Ababa
    1835848, // Seoul
  ];
  const picked = ids.map((id) => db.byId.get(id)).filter((c): c is City => !!c);
  return picked.slice(0, count);
}
