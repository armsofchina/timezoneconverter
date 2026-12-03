import type { DateOrder } from './format';
import type { Hours } from './hours';

/** A city from the database or a bare IANA zone, with display details cached. */
export interface CityRef {
  kind: 'city' | 'zone';
  cityId?: number;
  name: string;
  admin?: string;
  cc?: string;
  tz: string;
}

/**
 * An entry in a group. `here` and `home` are dynamic: they always resolve to
 * the current location / home city from settings.
 */
export interface Place {
  id: string;
  kind: 'city' | 'here' | 'home';
  city?: CityRef;
  /** Optional custom label, e.g. "Mom" or "Office". */
  label?: string;
  hours: Hours;
}

export interface Group {
  id: string;
  name: string;
  places: Place[];
}

/** The built-in, non-removable group that holds starred cities. */
export const FAVORITES_ID = 'favorites';

export type ThemePref = 'system' | 'light' | 'dark';

export interface Settings {
  theme: ThemePref;
  hour12: boolean;
  showSeconds: boolean;
  dateOrder: DateOrder;
  weekStart: 0 | 1;
  timelineStep: 30 | 60;
  /** Manual travel location; null = detect from the device. */
  currentLocation: CityRef | null;
  home: CityRef | null;
  defaultHours: Hours;
  /** Working hours used for the automatic "current location" row. */
  localHours: Hours;
  /** Show the current location as the first row of every group. */
  showLocalRow: boolean;
  /** Reference row key in the converter (see Row.key). */
  referenceKey: string | null;
}

export interface PlannerPrefs {
  title: string;
  description: string;
  durationMin: number;
  days: number;
  excludeWeekends: boolean;
  /** Row keys that are not participating. */
  excluded: string[];
}

export interface AppState {
  version: 1;
  settings: Settings;
  groups: Group[];
  activeGroupId: string;
  planner: PlannerPrefs;
}

/** A place resolved for display (here/home expanded, virtual rows added). */
export interface Row {
  /** Place id, or "__here" for the automatic current-location row. */
  key: string;
  placeId: string | null;
  name: string;
  label?: string;
  ref: CityRef;
  tz: string;
  hours: Hours;
  isHere: boolean;
  isHome: boolean;
  /** A "Home" entry while no home city has been chosen yet. */
  unset?: boolean;
}
