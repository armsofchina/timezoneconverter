#!/usr/bin/env node
/**
 * Builds the compact offline city / airport database used by the app.
 *
 * Sources (downloaded into data/.cache on first run):
 *   - GeoNames cities15000 + cities5000, admin1 codes, country info
 *     https://www.geonames.org/  (CC BY 4.0)
 *   - OurAirports airports.csv
 *     https://ourairports.com/data/  (Public Domain)
 *
 * Output: src/data/cities.json
 *
 * Usage:  npm run data:cities          (uses cached downloads)
 *         npm run data:cities -- --refresh   (re-downloads sources)
 *
 * Time zones come from the GeoNames `timezone` column (IANA names). Offsets are
 * never stored: all offset/DST computation happens at runtime from the bundled
 * IANA tz database.
 */
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';

const require = createRequire(import.meta.url);
const moment = require('moment-timezone');

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = join(ROOT, 'data', '.cache');
const OUT = join(ROOT, 'src', 'data', 'cities.json');
const REFRESH = process.argv.includes('--refresh');

/** Friendlier display names for a few GeoNames entries. */
const NAME_OVERRIDES = { 5128581: 'New York' };

const MIN_POPULATION = Number(process.env.MIN_POPULATION ?? 75_000);

const SOURCES = {
  cities15000: 'https://download.geonames.org/export/dump/cities15000.zip',
  cities5000: 'https://download.geonames.org/export/dump/cities5000.zip',
  admin1: 'https://download.geonames.org/export/dump/admin1CodesASCII.txt',
  countries: 'https://download.geonames.org/export/dump/countryInfo.txt',
  airports: 'https://davidmegginson.github.io/ourairports-data/airports.csv',
};

// ---------------------------------------------------------------- download

async function fetchCached(url) {
  mkdirSync(CACHE, { recursive: true });
  const file = join(CACHE, url.split('/').pop());
  if (!existsSync(file) || REFRESH) {
    process.stdout.write(`Downloading ${url} ... `);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to download ${url}: ${res.status}`);
    writeFileSync(file, Buffer.from(await res.arrayBuffer()));
    console.log('ok');
  }
  return readFileSync(file);
}

/** Minimal ZIP reader: returns the contents of the first entry named `name`. */
function unzipEntry(buf, name) {
  // Locate the central directory via the end-of-central-directory record.
  let eocd = buf.length - 22;
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error('Invalid zip');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let i = 0; i < count; i++) {
    const method = buf.readUInt16LE(p + 10);
    const compSize = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extraLen = buf.readUInt16LE(p + 30);
    const commentLen = buf.readUInt16LE(p + 32);
    const localOffset = buf.readUInt32LE(p + 42);
    const entryName = buf.toString('utf8', p + 46, p + 46 + nameLen);
    if (entryName === name) {
      const lNameLen = buf.readUInt16LE(localOffset + 26);
      const lExtraLen = buf.readUInt16LE(localOffset + 28);
      const start = localOffset + 30 + lNameLen + lExtraLen;
      const data = buf.subarray(start, start + compSize);
      return method === 0 ? data : inflateRawSync(data);
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  throw new Error(`Entry ${name} not found`);
}

/** RFC 4180-ish CSV parser (quoted fields, escaped quotes, newlines in quotes). */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  const [header, ...body] = rows;
  return body.filter((r) => r.length === header.length).map((r) => Object.fromEntries(header.map((h, i) => [h, r[i]])));
}

const norm = (s) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[’'`.]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

function distanceKm(lat1, lon1, lat2, lon2) {
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLon = (lon2 - lon1) * toRad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}

// ---------------------------------------------------------------- parse

function parseGeoNames(text) {
  return text
    .split('\n')
    .filter(Boolean)
    .map((l) => {
      const f = l.split('\t');
      return {
        id: Number(f[0]),
        name: f[1],
        ascii: f[2],
        lat: Number(f[4]),
        lon: Number(f[5]),
        fcode: f[7],
        cc: f[8],
        admin1: f[10],
        pop: Number(f[14] || 0),
        tz: f[17],
      };
    });
}

async function main() {
  const [c15zip, c5zip, admin1Txt, countryTxt, airportsCsv] = await Promise.all([
    fetchCached(SOURCES.cities15000),
    fetchCached(SOURCES.cities5000),
    fetchCached(SOURCES.admin1),
    fetchCached(SOURCES.countries),
    fetchCached(SOURCES.airports),
  ]);

  const cities15 = parseGeoNames(unzipEntry(c15zip, 'cities15000.txt').toString('utf8'));
  const cities5 = parseGeoNames(unzipEntry(c5zip, 'cities5000.txt').toString('utf8'));

  const admin1Names = new Map(
    admin1Txt
      .toString('utf8')
      .split('\n')
      .filter(Boolean)
      .map((l) => {
        const f = l.split('\t');
        return [f[0], f[1]];
      }),
  );

  const countries = {};
  for (const line of countryTxt.toString('utf8').split('\n')) {
    if (!line || line.startsWith('#')) continue;
    const f = line.split('\t');
    countries[f[0]] = f[4];
  }

  const knownZones = new Set(moment.tz.names());
  const validTz = (tz) => tz && knownZones.has(tz);

  // ----------------------------------------------------- choose the cities
  const selected = new Map(); // id -> city
  const add = (c) => {
    if (validTz(c.tz) && !selected.has(c.id)) selected.set(c.id, c);
  };

  for (const c of cities15) {
    if (['PPLH', 'PPLQ', 'PPLW', 'PPLCH'].includes(c.fcode)) continue;
    if (c.fcode === 'PPLX' && c.pop < 500_000) continue;
    if (c.pop >= MIN_POPULATION || c.fcode === 'PPLC' || c.fcode === 'PPLA') add(c);
  }

  // Make sure every geographic IANA zone has a representative city.
  const byTz = new Map();
  for (const c of cities5) {
    if (!validTz(c.tz)) continue;
    if (!byTz.has(c.tz)) byTz.set(c.tz, []);
    byTz.get(c.tz).push(c);
  }
  const zoneReps = {};
  for (const tz of moment.tz.names()) {
    const zone = moment.tz.zone(tz);
    if (!zone || !tz.includes('/') || tz.startsWith('Etc/')) continue;
    const list = byTz.get(tz);
    if (!list) continue;
    const exemplar = norm(tz.split('/').pop().replace(/_/g, ' '));
    const rep =
      list.find((c) => norm(c.name) === exemplar || norm(c.ascii) === exemplar) ??
      [...list].sort((a, b) => b.pop - a.pop)[0];
    add(rep);
    zoneReps[tz] = rep.id;
  }

  // ----------------------------------------------------- airports
  const airportRows = parseCsv(airportsCsv.toString('utf8')).filter(
    (a) =>
      /^[A-Z]{3}$/.test(a.iata_code) &&
      a.scheduled_service === 'yes' &&
      ['large_airport', 'medium_airport', 'small_airport'].includes(a.type),
  );

  const cities5ByCountry = new Map();
  for (const c of cities5) {
    if (!validTz(c.tz)) continue;
    if (!cities5ByCountry.has(c.cc)) cities5ByCountry.set(c.cc, []);
    cities5ByCountry.get(c.cc).push(c);
  }

  const airports = [];
  let unmatched = 0;
  const typeRank = { large_airport: 0, medium_airport: 1, small_airport: 2 };
  for (const a of airportRows) {
    const lat = Number(a.latitude_deg);
    const lon = Number(a.longitude_deg);
    const list = cities5ByCountry.get(a.iso_country) ?? [];
    let best = null;
    // "Paris (Roissy-en-France, Val-d'Oise)" -> ["paris roissy ...", "paris"]
    const raw = a.municipality || '';
    const munis = [...new Set([raw, raw.split(/[(,/]/)[0]].map(norm).filter(Boolean))];
    for (const muni of munis) {
      if (best) break;
      // Prefer a city with the airport's municipality name close by.
      for (const c of list) {
        const n = norm(c.name);
        const asc = norm(c.ascii);
        const exact = n === muni || asc === muni;
        // "New York" should match "New York City", but not "York".
        const prefix = n.startsWith(`${muni} `) || asc.startsWith(`${muni} `);
        if (!exact && !prefix) continue;
        const d = distanceKm(lat, lon, c.lat, c.lon);
        if (d > (exact ? 120 : 60)) continue;
        if (!best || c.pop > best.pop) best = c;
      }
    }
    if (!best) {
      // Otherwise the nearest sizeable city, then the nearest city at all.
      let nearestBig = null;
      let nearestBigD = Infinity;
      let nearest = null;
      let nearestD = Infinity;
      for (const c of list) {
        if (c.fcode === 'PPLX' || c.fcode === 'PPLH') continue;
        const d = distanceKm(lat, lon, c.lat, c.lon);
        if (c.pop >= 100_000 && d < nearestBigD) {
          nearestBig = c;
          nearestBigD = d;
        }
        if (d < nearestD) {
          nearest = c;
          nearestD = d;
        }
      }
      if (nearestBig && nearestBigD < 40) best = nearestBig;
      else if (nearest && nearestD < 150) best = nearest;
    }
    if (!best) {
      unmatched++;
      continue;
    }
    add(best);
    const name = a.name
      .replace(/\bInternational\b/g, 'Intl')
      .replace(/\s+Airport$/i, '')
      .replace(/\s+/g, ' ')
      .trim();
    airports.push({ iata: a.iata_code, name, cityId: best.id, rank: typeRank[a.type] });
  }
  // Deduplicate IATA codes (keep the biggest airport type).
  airports.sort((x, y) => x.rank - y.rank || x.iata.localeCompare(y.iata));
  const seenIata = new Set();
  const airportsOut = [];
  for (const a of airports) {
    if (seenIata.has(a.iata)) continue;
    seenIata.add(a.iata);
    airportsOut.push(a);
  }
  airportsOut.sort((x, y) => x.iata.localeCompare(y.iata));

  // ----------------------------------------------------- encode compactly
  const cityList = [...selected.values()].sort((a, b) => b.pop - a.pop || a.id - b.id);
  const zones = [...new Set(cityList.map((c) => c.tz))].sort();
  const zoneIndex = new Map(zones.map((z, i) => [z, i]));
  const admins = [];
  const adminIndex = new Map();
  const adminOf = (c) => {
    const name = admin1Names.get(`${c.cc}.${c.admin1}`);
    if (!name || name === c.name) return -1;
    if (!adminIndex.has(name)) {
      adminIndex.set(name, admins.length);
      admins.push(name);
    }
    return adminIndex.get(name);
  };

  const cities = cityList.map((c) => {
    const ascii = norm(c.ascii) !== norm(NAME_OVERRIDES[c.id] ?? c.name) ? c.ascii : '';
    const capital = c.fcode === 'PPLC' ? 1 : c.fcode === 'PPLA' ? 2 : 0;
    // [id, name, asciiName, adminIndex, countryCode, zoneIndex, populationThousands, capitalFlag]
    const name = NAME_OVERRIDES[c.id] ?? c.name;
    return [c.id, name, ascii, adminOf(c), c.cc, zoneIndex.get(c.tz), Math.round(c.pop / 1000), capital];
  });

  const usedCountries = new Set(cityList.map((c) => c.cc));
  const countriesOut = Object.fromEntries(
    Object.entries(countries)
      .filter(([cc]) => usedCountries.has(cc))
      .sort(([a], [b]) => a.localeCompare(b)),
  );

  const zoneRepsOut = Object.fromEntries(
    Object.entries(zoneReps)
      .filter(([, id]) => selected.has(id))
      .sort(([a], [b]) => a.localeCompare(b)),
  );

  const out = {
    version: 1,
    generated: new Date().toISOString().slice(0, 10),
    attribution: {
      cities: 'GeoNames (https://www.geonames.org/), licensed under CC BY 4.0',
      airports: 'OurAirports (https://ourairports.com/data/), released to the Public Domain',
    },
    countries: countriesOut,
    admins,
    zones,
    zoneReps: zoneRepsOut,
    // [id, name, asciiName, adminIndex, countryCode, zoneIndex, populationThousands, capitalFlag]
    cities,
    // [iata, name, cityId]
    airports: airportsOut.map((a) => [a.iata, a.name, a.cityId]),
  };

  mkdirSync(dirname(OUT), { recursive: true });
  const json = JSON.stringify(out);
  writeFileSync(OUT, json);
  console.log(
    `Wrote ${OUT}\n  ${cities.length} cities, ${airportsOut.length} airports, ${zones.length} zones, ` +
      `${Object.keys(countriesOut).length} countries (${unmatched} airports unmatched)\n  ${(json.length / 1024).toFixed(0)} KiB`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
