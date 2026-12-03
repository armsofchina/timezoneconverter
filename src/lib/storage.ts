/**
 * Persistence of user data in localStorage, plus validation used for both
 * stored state and imported JSON backups. Data never leaves the device.
 *
 * The storage key is versioned and independent of the app build, so
 * deploying a new version never wipes saved cities, groups or settings.
 */
import { detectLocalePrefs } from './format';
import { cloneHours, defaultHours, sanitizeHours } from './hours';
import { isValidZone } from './tz';
import { FAVORITES_ID, type AppState, type CityRef, type Group, type Place, type PlannerPrefs, type Settings } from './types';

export const STORAGE_KEY = 'worldtime:v1';
export const BACKUP_FORMAT = 'worldtime-backup';

export function uid(): string {
  const bytes = new Uint8Array(8);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 12);
}

const city = (cityId: number, name: string, admin: string | undefined, cc: string, tz: string): CityRef => ({
  kind: 'city',
  cityId,
  name,
  admin,
  cc,
  tz,
});

/** Built-in example cities (GeoNames ids). */
export const SEED = {
  sanFrancisco: city(5391959, 'San Francisco', 'California', 'US', 'America/Los_Angeles'),
  newYork: city(5128581, 'New York', 'New York', 'US', 'America/New_York'),
  london: city(2643743, 'London', 'England', 'GB', 'Europe/London'),
  taipei: city(1668341, 'Taipei', 'Taiwan', 'TW', 'Asia/Taipei'),
  seoul: city(1835848, 'Seoul', undefined, 'KR', 'Asia/Seoul'),
  singapore: city(1880252, 'Singapore', undefined, 'SG', 'Asia/Singapore'),
  blantyre: city(931755, 'Blantyre', 'Southern Region', 'MW', 'Africa/Blantyre'),
  accra: city(2306104, 'Accra', 'Greater Accra', 'GH', 'Africa/Accra'),
  addisAbaba: city(344979, 'Addis Ababa', undefined, 'ET', 'Africa/Addis_Ababa'),
};

export function makePlace(ref: CityRef, hours = defaultHours(), label?: string): Place {
  return { id: uid(), kind: 'city', city: { ...ref }, hours: cloneHours(hours), label };
}

export function defaultState(): AppState {
  const prefs = detectLocalePrefs();
  const work: Group = {
    id: uid(),
    name: 'Work',
    places: [makePlace(SEED.sanFrancisco), makePlace(SEED.newYork), makePlace(SEED.london)],
  };
  return {
    version: 1,
    settings: defaultSettings(prefs.hour12, prefs.dateOrder),
    groups: [
      work,
      { id: uid(), name: 'Asia', places: [makePlace(SEED.taipei), makePlace(SEED.seoul), makePlace(SEED.singapore)] },
      {
        id: uid(),
        name: 'Africa',
        places: [makePlace(SEED.blantyre), makePlace(SEED.accra), makePlace(SEED.addisAbaba)],
      },
      {
        id: uid(),
        name: 'Personal',
        places: [
          { id: uid(), kind: 'home', hours: defaultHours() },
          { id: uid(), kind: 'here', hours: defaultHours() },
        ],
      },
      { id: FAVORITES_ID, name: 'Favorites', places: [] },
    ],
    activeGroupId: work.id,
    planner: defaultPlanner(),
  };
}

export function defaultSettings(hour12 = true, dateOrder: 'mdy' | 'dmy' = 'mdy'): Settings {
  return {
    theme: 'system',
    hour12,
    showSeconds: false,
    dateOrder,
    weekStart: dateOrder === 'dmy' ? 1 : 0,
    timelineStep: 60,
    currentLocation: null,
    home: null,
    defaultHours: defaultHours(),
    localHours: defaultHours(),
    showLocalRow: true,
    referenceKey: null,
  };
}

export function defaultPlanner(): PlannerPrefs {
  return { title: '', description: '', durationMin: 60, days: 7, excludeWeekends: true, excluded: [] };
}

// ------------------------------------------------------------------ validation

const str = (v: unknown, max = 200): string | undefined =>
  typeof v === 'string' && v.trim() ? v.slice(0, max) : undefined;

export function sanitizeCityRef(v: unknown): CityRef | null {
  if (!v || typeof v !== 'object') return null;
  const r = v as Partial<CityRef>;
  const tz = str(r.tz, 64);
  const name = str(r.name, 120);
  if (!tz || !name || !isValidZone(tz)) return null;
  const kind = r.kind === 'zone' ? 'zone' : 'city';
  const cityId = typeof r.cityId === 'number' && Number.isInteger(r.cityId) && r.cityId > 0 ? r.cityId : undefined;
  const cc = typeof r.cc === 'string' && /^[A-Z]{2}$/.test(r.cc) ? r.cc : undefined;
  return { kind: kind === 'city' && cityId === undefined ? 'zone' : kind, cityId, name, admin: str(r.admin, 120), cc, tz };
}

function sanitizePlace(v: unknown, fallbackHours = defaultHours()): Place | null {
  if (!v || typeof v !== 'object') return null;
  const p = v as Partial<Place>;
  const id = str(p.id, 40) ?? uid();
  const hours = sanitizeHours(p.hours, fallbackHours);
  const label = str(p.label, 60);
  if (p.kind === 'here' || p.kind === 'home') return { id, kind: p.kind, hours, label };
  const ref = sanitizeCityRef(p.city);
  if (!ref) return null;
  return { id, kind: 'city', city: ref, hours, label };
}

function sanitizeGroup(v: unknown): Group | null {
  if (!v || typeof v !== 'object') return null;
  const g = v as Partial<Group>;
  const name = str(g.name, 60);
  if (!name) return null;
  const seen = new Set<string>();
  const places = (Array.isArray(g.places) ? g.places : [])
    .map((p) => sanitizePlace(p))
    .filter((p): p is Place => !!p)
    .map((p) => {
      if (seen.has(p.id)) p = { ...p, id: uid() };
      seen.add(p.id);
      return p;
    });
  return { id: str(g.id, 40) ?? uid(), name, places };
}

export function sanitizeSettings(v: unknown, base: Settings = defaultSettings()): Settings {
  const s = (v && typeof v === 'object' ? v : {}) as Partial<Settings>;
  return {
    theme: s.theme === 'light' || s.theme === 'dark' || s.theme === 'system' ? s.theme : base.theme,
    hour12: typeof s.hour12 === 'boolean' ? s.hour12 : base.hour12,
    showSeconds: typeof s.showSeconds === 'boolean' ? s.showSeconds : base.showSeconds,
    dateOrder: s.dateOrder === 'dmy' || s.dateOrder === 'mdy' ? s.dateOrder : base.dateOrder,
    weekStart: s.weekStart === 0 || s.weekStart === 1 ? s.weekStart : base.weekStart,
    timelineStep: s.timelineStep === 30 || s.timelineStep === 60 ? s.timelineStep : base.timelineStep,
    currentLocation: s.currentLocation === null ? null : (sanitizeCityRef(s.currentLocation) ?? base.currentLocation),
    home: s.home === null ? null : (sanitizeCityRef(s.home) ?? base.home),
    defaultHours: sanitizeHours(s.defaultHours, base.defaultHours),
    localHours: sanitizeHours(s.localHours, base.localHours),
    showLocalRow: typeof s.showLocalRow === 'boolean' ? s.showLocalRow : base.showLocalRow,
    referenceKey: typeof s.referenceKey === 'string' ? s.referenceKey.slice(0, 80) : null,
  };
}

function sanitizePlanner(v: unknown): PlannerPrefs {
  const base = defaultPlanner();
  const p = (v && typeof v === 'object' ? v : {}) as Partial<PlannerPrefs>;
  return {
    title: typeof p.title === 'string' ? p.title.slice(0, 120) : base.title,
    description: typeof p.description === 'string' ? p.description.slice(0, 2000) : base.description,
    durationMin: [15, 30, 45, 60, 90, 120].includes(p.durationMin as number) ? (p.durationMin as number) : base.durationMin,
    days: typeof p.days === 'number' && p.days >= 1 && p.days <= 31 ? Math.round(p.days) : base.days,
    excludeWeekends: typeof p.excludeWeekends === 'boolean' ? p.excludeWeekends : base.excludeWeekends,
    excluded: Array.isArray(p.excluded) ? p.excluded.filter((x): x is string => typeof x === 'string').slice(0, 200) : [],
  };
}

/** Validates a full state object (from storage or a backup). Throws if unusable. */
export function sanitizeState(v: unknown): AppState {
  if (!v || typeof v !== 'object') throw new Error('Not a valid data file.');
  const s = v as Partial<AppState>;
  const groups = (Array.isArray(s.groups) ? s.groups : []).map(sanitizeGroup).filter((g): g is Group => !!g);
  // Group ids must be unique; the favorites group always exists exactly once.
  const ids = new Set<string>();
  for (const g of groups) {
    if (ids.has(g.id)) g.id = uid();
    ids.add(g.id);
  }
  const fav = groups.find((g) => g.id === FAVORITES_ID);
  if (fav) fav.name = 'Favorites';
  else groups.push({ id: FAVORITES_ID, name: 'Favorites', places: [] });
  if (groups.length === 1) {
    groups.unshift({ id: uid(), name: 'My Cities', places: [{ id: uid(), kind: 'here', hours: defaultHours() }] });
  }
  const activeGroupId = groups.some((g) => g.id === s.activeGroupId) ? (s.activeGroupId as string) : groups[0].id;
  return {
    version: 1,
    settings: sanitizeSettings(s.settings),
    groups,
    activeGroupId,
    planner: sanitizePlanner(s.planner),
  };
}

export function loadState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return sanitizeState(JSON.parse(raw));
  } catch {
    /* corrupted or unavailable storage: start fresh */
  }
  return defaultState();
}

export function saveState(state: AppState): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function clearStoredState(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

// ------------------------------------------------------------------ backups

export interface Backup {
  format: typeof BACKUP_FORMAT;
  exportedAt: string;
  app: string;
  data: AppState;
}

export function makeBackup(state: AppState, appVersion: string): Backup {
  return { format: BACKUP_FORMAT, exportedAt: new Date().toISOString(), app: appVersion, data: state };
}

/** Parses a backup file's text. Accepts a bare state object as well. */
export function parseBackup(text: string): AppState {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error('The file is not valid JSON.');
  }
  const obj = json as Partial<Backup>;
  if (obj && obj.format === BACKUP_FORMAT) return sanitizeState(obj.data);
  if (obj && typeof obj === 'object' && 'groups' in obj && 'settings' in obj) return sanitizeState(obj);
  throw new Error('This file is not a World Time backup.');
}
