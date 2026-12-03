import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { getLoadedCityDb, loadCityDb, refForZone, type CityDb } from '../lib/cities';
import { resolveRows } from '../lib/rows';
import { detectDeviceZone } from '../lib/tz';
import type { CityRef, Row } from '../lib/types';
import { setUi, uiStore, useApp, useUi } from './store';

// ------------------------------------------------------------------ clock

const clockListeners = new Set<() => void>();
let clockNow = Date.now();
let clockTimer: ReturnType<typeof setTimeout> | undefined;

function tick() {
  clockNow = Date.now();
  clockListeners.forEach((l) => l());
  // Re-align to the next whole second so every clock flips together.
  clockTimer = setTimeout(tick, 1000 - (Date.now() % 1000) + 5);
}

function subscribeClock(l: () => void) {
  clockListeners.add(l);
  if (clockListeners.size === 1) {
    clearTimeout(clockTimer);
    tick();
  }
  return () => {
    clockListeners.delete(l);
    if (!clockListeners.size) clearTimeout(clockTimer);
  };
}

/**
 * Current time, updated every second (or every minute, rounded down, when
 * `precision` is "minute" so components re-render only when needed).
 */
export function useNow(precision: 'second' | 'minute' = 'second'): number {
  return useSyncExternalStore(subscribeClock, () =>
    precision === 'minute' ? Math.floor(clockNow / 60_000) * 60_000 : Math.floor(clockNow / 1000) * 1000,
  );
}

// Refresh after the device wakes up or the tab becomes visible again, and
// re-detect the device time zone (the user may have travelled).
if (typeof document !== 'undefined') {
  const refresh = () => {
    if (document.visibilityState !== 'visible') return;
    clockNow = Date.now();
    clockListeners.forEach((l) => l());
    const tz = detectDeviceZone();
    if (tz !== uiStore.get().deviceZone) setUi({ deviceZone: tz });
  };
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('focus', refresh);
}

// ------------------------------------------------------------------ city database

export function useCityDb(): CityDb | null {
  const ready = useUi((s) => s.dbReady);
  useEffect(() => {
    if (!ready) {
      loadCityDb()
        .then(() => setUi({ dbReady: true }))
        .catch(() => setUi({ dbReady: false }));
    }
  }, [ready]);
  return ready ? getLoadedCityDb() : null;
}

/** The current (travel) location: manual choice or the detected device zone. */
export function useHere(): CityRef {
  const manual = useApp((s) => s.settings.currentLocation);
  const deviceZone = useUi((s) => s.deviceZone);
  const db = useCityDb();
  return useMemo(() => manual ?? refForZone(deviceZone, db), [manual, deviceZone, db]);
}

export function useActiveGroup() {
  const groups = useApp((s) => s.groups);
  const activeId = useApp((s) => s.activeGroupId);
  return groups.find((g) => g.id === activeId) ?? groups[0];
}

export function useRows(): Row[] {
  const group = useActiveGroup();
  const settings = useApp((s) => s.settings);
  const here = useHere();
  return useMemo(() => resolveRows(group, settings, here), [group, settings, here]);
}

// ------------------------------------------------------------------ environment

export function useOnline(): boolean {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

export function useMediaQuery(query: string): boolean {
  const [match, setMatch] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const handler = () => setMatch(mq.matches);
    handler();
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [query]);
  return match;
}

/** Applies the theme preference to <html> and the browser chrome colour. */
export function useThemeEffect(): void {
  const theme = useApp((s) => s.settings.theme);
  const systemDark = useMediaQuery('(prefers-color-scheme: dark)');
  const dark = theme === 'dark' || (theme === 'system' && systemDark);
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    document.documentElement.classList.toggle('light', !dark);
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.remove());
    const meta = document.createElement('meta');
    meta.name = 'theme-color';
    meta.content = dark ? '#000000' : '#f2f2f7';
    document.head.appendChild(meta);
  }, [dark]);
}
