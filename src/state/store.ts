/**
 * Tiny app store on top of useSyncExternalStore. Persistent state (cities,
 * groups, settings) is saved to localStorage after every change; transient UI
 * state (converter time, toasts...) lives in `ui` and is not persisted.
 */
import { useSyncExternalStore } from 'react';
import { refKey } from '../lib/cities';
import { cloneHours, defaultHours, type Hours } from '../lib/hours';
import type { SharePayload } from '../lib/share';
import {
  STORAGE_KEY,
  clearStoredState,
  defaultPlanner,
  defaultSettings,
  defaultState,
  loadState,
  makePlace,
  saveState,
  uid,
} from '../lib/storage';
import { detectDeviceZone } from '../lib/tz';
import { FAVORITES_ID, type AppState, type CityRef, type Group, type Place, type PlannerPrefs, type Settings } from '../lib/types';

type Listener = () => void;

function createStore<T>(initial: T) {
  let value = initial;
  const listeners = new Set<Listener>();
  return {
    get: () => value,
    set(next: T) {
      if (next === value) return;
      value = next;
      listeners.forEach((l) => l());
    },
    subscribe(l: Listener) {
      listeners.add(l);
      return () => listeners.delete(l);
    },
  };
}

// ------------------------------------------------------------------ persistent state

export const appStore = createStore<AppState>(loadState());
export let storageOk = true;

export function getState(): AppState {
  return appStore.get();
}

export function update(fn: (s: AppState) => AppState): void {
  const next = fn(appStore.get());
  appStore.set(next);
  storageOk = saveState(next);
}

export function useApp<T>(selector: (s: AppState) => T): T {
  return useSyncExternalStore(appStore.subscribe, () => selector(appStore.get()));
}

// Keep several open tabs / windows in sync.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY) appStore.set(loadState());
  });
}

// ------------------------------------------------------------------ transient UI state

export interface Toast {
  id: number;
  text: string;
}

export interface UiState {
  /** Selected converter instant; null = follow the current time. */
  converterUtc: number | null;
  /** Disambiguation for times that occur twice. */
  ambiguity: 'earlier' | 'later';
  /** Last wall-time entry, used to explain DST gaps / overlaps. */
  lastEntry: { tz: string; name: string; hour: number; minute: number; year: number; month: number; day: number } | null;
  shared: SharePayload | null;
  toast: Toast | null;
  deviceZone: string;
  dbReady: boolean;
}

export const uiStore = createStore<UiState>({
  converterUtc: null,
  ambiguity: 'earlier',
  lastEntry: null,
  shared: null,
  toast: null,
  deviceZone: detectDeviceZone(),
  dbReady: false,
});

export function useUi<T>(selector: (s: UiState) => T): T {
  return useSyncExternalStore(uiStore.subscribe, () => selector(uiStore.get()));
}

export function setUi(patch: Partial<UiState>): void {
  uiStore.set({ ...uiStore.get(), ...patch });
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;
export function toast(text: string): void {
  clearTimeout(toastTimer);
  setUi({ toast: { id: Date.now(), text } });
  toastTimer = setTimeout(() => setUi({ toast: null }), 2600);
}

// ------------------------------------------------------------------ actions

const mapGroup = (s: AppState, groupId: string, fn: (g: Group) => Group): AppState => ({
  ...s,
  groups: s.groups.map((g) => (g.id === groupId ? fn(g) : g)),
});

export function setSettings(patch: Partial<Settings>): void {
  update((s) => ({ ...s, settings: { ...s.settings, ...patch } }));
}

export function setPlanner(patch: Partial<PlannerPrefs>): void {
  update((s) => ({ ...s, planner: { ...s.planner, ...patch } }));
}

export function setActiveGroup(groupId: string): void {
  update((s) => (s.groups.some((g) => g.id === groupId) ? { ...s, activeGroupId: groupId } : s));
}

export function addCity(groupId: string, ref: CityRef): void {
  update((s) => mapGroup(s, groupId, (g) => ({ ...g, places: [...g.places, makePlace(ref, s.settings.defaultHours)] })));
}

export function addSpecial(groupId: string, kind: 'here' | 'home'): void {
  update((s) =>
    mapGroup(s, groupId, (g) =>
      g.places.some((p) => p.kind === kind)
        ? g
        : { ...g, places: [...g.places, { id: uid(), kind, hours: cloneHours(s.settings.defaultHours) }] },
    ),
  );
}

export function removePlace(groupId: string, placeId: string): void {
  update((s) => mapGroup(s, groupId, (g) => ({ ...g, places: g.places.filter((p) => p.id !== placeId) })));
}

export function movePlace(groupId: string, from: number, to: number): void {
  update((s) =>
    mapGroup(s, groupId, (g) => {
      if (from === to || from < 0 || to < 0 || from >= g.places.length || to >= g.places.length) return g;
      const places = [...g.places];
      const [item] = places.splice(from, 1);
      places.splice(to, 0, item);
      return { ...g, places };
    }),
  );
}

export function updatePlace(groupId: string, placeId: string, patch: Partial<Place>): void {
  update((s) =>
    mapGroup(s, groupId, (g) => ({ ...g, places: g.places.map((p) => (p.id === placeId ? { ...p, ...patch } : p)) })),
  );
}

/** Updates the hours of a place, or of the automatic current-location row. */
export function setRowHours(groupId: string, placeId: string | null, hours: Hours): void {
  if (placeId) updatePlace(groupId, placeId, { hours });
  else setSettings({ localHours: hours });
}

export function isFavorite(s: AppState, ref: CityRef): boolean {
  const key = refKey(ref);
  return !!s.groups.find((g) => g.id === FAVORITES_ID)?.places.some((p) => p.city && refKey(p.city) === key);
}

export function toggleFavorite(ref: CityRef, hours?: Hours): boolean {
  let added = false;
  update((s) => {
    const key = refKey(ref);
    return mapGroup(s, FAVORITES_ID, (g) => {
      const exists = g.places.some((p) => p.city && refKey(p.city) === key);
      added = !exists;
      return exists
        ? { ...g, places: g.places.filter((p) => !(p.city && refKey(p.city) === key)) }
        : { ...g, places: [...g.places, makePlace(ref, hours ?? s.settings.defaultHours)] };
    });
  });
  return added;
}

export function addGroup(name: string, places: Place[] = []): string {
  const id = uid();
  update((s) => {
    const favIdx = s.groups.findIndex((g) => g.id === FAVORITES_ID);
    const groups = [...s.groups];
    groups.splice(favIdx >= 0 ? favIdx : groups.length, 0, { id, name: name.trim() || 'New group', places });
    return { ...s, groups, activeGroupId: id };
  });
  return id;
}

export function renameGroup(groupId: string, name: string): void {
  if (groupId === FAVORITES_ID || !name.trim()) return;
  update((s) => mapGroup(s, groupId, (g) => ({ ...g, name: name.trim().slice(0, 60) })));
}

export function deleteGroup(groupId: string): void {
  if (groupId === FAVORITES_ID) return;
  update((s) => {
    const groups = s.groups.filter((g) => g.id !== groupId);
    if (!groups.some((g) => g.id !== FAVORITES_ID)) {
      groups.unshift({ id: uid(), name: 'My Cities', places: [{ id: uid(), kind: 'here', hours: defaultHours() }] });
    }
    const activeGroupId = s.activeGroupId === groupId ? groups[0].id : s.activeGroupId;
    return { ...s, groups, activeGroupId };
  });
}

export function moveGroup(groupId: string, dir: -1 | 1): void {
  update((s) => {
    const i = s.groups.findIndex((g) => g.id === groupId);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= s.groups.length) return s;
    const groups = [...s.groups];
    [groups[i], groups[j]] = [groups[j], groups[i]];
    return { ...s, groups };
  });
}

export function replaceState(next: AppState): void {
  update(() => next);
}

export type ResetSection = 'appearance' | 'locations' | 'hours' | 'groups' | 'planner';

export function resetSection(section: ResetSection): void {
  update((s) => {
    const d = defaultState();
    const base = defaultSettings(d.settings.hour12, d.settings.dateOrder);
    switch (section) {
      case 'appearance':
        return {
          ...s,
          settings: {
            ...s.settings,
            theme: base.theme,
            hour12: base.hour12,
            showSeconds: base.showSeconds,
            dateOrder: base.dateOrder,
            weekStart: base.weekStart,
            timelineStep: base.timelineStep,
            showLocalRow: base.showLocalRow,
          },
        };
      case 'locations':
        return { ...s, settings: { ...s.settings, currentLocation: null, home: null } };
      case 'hours': {
        const h = defaultHours();
        return {
          ...s,
          settings: { ...s.settings, defaultHours: h, localHours: cloneHours(h) },
          groups: s.groups.map((g) => ({ ...g, places: g.places.map((p) => ({ ...p, hours: cloneHours(h) })) })),
        };
      }
      case 'groups':
        return { ...s, groups: d.groups, activeGroupId: d.activeGroupId };
      case 'planner':
        return { ...s, planner: defaultPlanner() };
    }
  });
}

export function clearAllData(): void {
  clearStoredState();
  const fresh = defaultState();
  appStore.set(fresh);
  storageOk = saveState(fresh);
  setUi({ converterUtc: null, shared: null, lastEntry: null });
}
