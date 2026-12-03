/**
 * Offline city / airport database (GeoNames + OurAirports), loaded lazily as
 * its own pre-cached chunk so the clocks can render before it is parsed.
 */
import moment from 'moment-timezone';
import { countryName } from './format';
import { isValidZone, zoneCountries, zoneExemplarCity } from './tz';
import type { CityRef } from './types';

export interface City {
  id: number;
  name: string;
  ascii: string;
  admin: string;
  cc: string;
  country: string;
  tz: string;
  /** Population in thousands. */
  pop: number;
  /** 1 = national capital, 2 = state / province capital. */
  capital: 0 | 1 | 2;
}

export interface Airport {
  iata: string;
  name: string;
  cityId: number;
}

export interface CityDb {
  cities: City[];
  byId: Map<number, City>;
  airports: Airport[];
  airportsByCity: Map<number, Airport[]>;
  countries: Record<string, string>;
  zoneRep: Map<string, City>;
  generated: string;
  attribution: { cities: string; airports: string };
}

interface RawDb {
  version: number;
  generated: string;
  attribution: { cities: string; airports: string };
  countries: Record<string, string>;
  admins: string[];
  zones: string[];
  zoneReps: Record<string, number>;
  cities: [number, string, string, number, string, number, number, number][];
  airports: [string, string, number][];
}

let dbPromise: Promise<CityDb> | null = null;
let loadedDb: CityDb | null = null;

export function buildCityDb(raw: RawDb): CityDb {
  const cities: City[] = raw.cities.map(([id, name, ascii, adminIdx, cc, zoneIdx, pop, capital]) => ({
    id,
    name,
    ascii: ascii || name,
    admin: adminIdx >= 0 ? raw.admins[adminIdx] : '',
    cc,
    country: raw.countries[cc] ?? cc,
    tz: raw.zones[zoneIdx],
    pop,
    capital: capital as 0 | 1 | 2,
  }));
  const byId = new Map(cities.map((c) => [c.id, c]));
  const airports = raw.airports.map(([iata, name, cityId]) => ({ iata, name, cityId }));
  const airportsByCity = new Map<number, Airport[]>();
  for (const a of airports) {
    const list = airportsByCity.get(a.cityId);
    if (list) list.push(a);
    else airportsByCity.set(a.cityId, [a]);
  }
  const zoneRep = new Map<string, City>();
  for (const [tz, id] of Object.entries(raw.zoneReps)) {
    const c = byId.get(id);
    if (c) zoneRep.set(tz, c);
  }
  return {
    cities,
    byId,
    airports,
    airportsByCity,
    countries: raw.countries,
    zoneRep,
    generated: raw.generated,
    attribution: raw.attribution,
  };
}

export function loadCityDb(): Promise<CityDb> {
  if (!dbPromise) {
    dbPromise = import('../data/cities.json')
      .then((m) => {
        loadedDb = buildCityDb((m.default ?? m) as unknown as RawDb);
        return loadedDb;
      })
      .catch((err) => {
        dbPromise = null;
        throw err;
      });
  }
  return dbPromise;
}

/** The database if it has already been loaded (no side effects). */
export function getLoadedCityDb(): CityDb | null {
  return loadedDb;
}

// ------------------------------------------------------------------ zones & refs

/** Canonical IANA name for a zone or link ("Asia/Calcutta" -> "Asia/Kolkata"). */
export function canonicalZone(tz: string): string {
  const internals = moment.tz as unknown as {
    _zones: Record<string, unknown>;
    _links: Record<string, string>;
    _names: Record<string, string>;
  };
  const n = tz.toLowerCase().replace(/\//g, '_');
  if (internals._zones?.[n]) return internals._names[n] ?? tz;
  const linked = internals._links?.[n];
  if (linked && internals._zones?.[linked]) return internals._names[linked] ?? tz;
  return tz;
}

/** The most representative city for a time zone, if any. */
export function zoneRepresentative(db: CityDb, tz: string): City | undefined {
  return db.zoneRep.get(tz) ?? db.zoneRep.get(canonicalZone(tz));
}

export function cityRef(c: City): CityRef {
  return { kind: 'city', cityId: c.id, name: c.name, admin: c.admin || undefined, cc: c.cc, tz: c.tz };
}

/** A reference to a bare IANA zone (no specific city). */
export function zoneRef(tz: string): CityRef {
  const cc = zoneCountries(tz).length === 1 ? zoneCountries(tz)[0] : undefined;
  const name = tz === 'UTC' || tz === 'Etc/UTC' ? 'UTC' : tz.startsWith('Etc/') ? tz.slice(4) : zoneExemplarCity(tz);
  return { kind: 'zone', name, cc, tz };
}

/**
 * Reference for a detected device zone: the zone's representative city when
 * the database is loaded, otherwise a zone reference named after its city.
 */
export function refForZone(tz: string, db: CityDb | null): CityRef {
  const rep = db ? zoneRepresentative(db, tz) : undefined;
  if (rep) return { ...cityRef(rep), tz };
  const canonical = canonicalZone(tz);
  return zoneRef(isValidZone(canonical) ? canonical : tz);
}

export function refKey(ref: CityRef): string {
  return ref.kind === 'city' && ref.cityId !== undefined ? `c${ref.cityId}` : `z:${ref.tz}`;
}

export function refCountry(ref: CityRef, db: CityDb | null = loadedDb): string {
  return ref.cc ? countryName(ref.cc, db?.countries) : '';
}

/** Secondary label: "California, United States" / "United Kingdom" / zone id. */
export function refSubtitle(ref: CityRef, db: CityDb | null = loadedDb): string {
  if (ref.kind === 'zone') {
    const country = refCountry(ref, db);
    return country ? `${country} · ${ref.tz}` : ref.tz;
  }
  const country = refCountry(ref, db);
  return [ref.admin, country].filter(Boolean).join(', ');
}
