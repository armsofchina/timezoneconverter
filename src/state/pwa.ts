/**
 * Service-worker registration, update prompts and the offline-ready check.
 */
import { useSyncExternalStore } from 'react';
import { registerSW } from 'virtual:pwa-register';

export interface PwaState {
  supported: boolean;
  registered: boolean;
  /** All essential files are cached and the app works without a network. */
  offlineReady: boolean;
  /** A new version has been downloaded and is waiting to be activated. */
  needRefresh: boolean;
  checking: boolean;
  lastChecked: number | null;
  error: string | null;
  persisted: boolean | null;
}

let state: PwaState = {
  supported: typeof navigator !== 'undefined' && 'serviceWorker' in navigator,
  registered: false,
  offlineReady: false,
  needRefresh: false,
  checking: false,
  lastChecked: null,
  error: null,
  persisted: null,
};
const listeners = new Set<() => void>();
const set = (patch: Partial<PwaState>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};

export function usePwa(): PwaState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

let registration: ServiceWorkerRegistration | undefined;
let updateSW: ((reload?: boolean) => Promise<void>) | undefined;

/** Verifies that the precache holds the app shell and the city database. */
export async function verifyOfflineCache(): Promise<boolean> {
  if (!('caches' in window) || !navigator.serviceWorker) return false;
  try {
    // Workbox only activates a service worker after every precache entry was stored.
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg?.active) return false;
    const names = await caches.keys();
    const precache = names.find((n) => n.includes('precache'));
    if (!precache) return false;
    const cache = await caches.open(precache);
    const keys = (await cache.keys()).map((r) => new URL(r.url).pathname);
    const hasShell = keys.some((p) => p.endsWith('/index.html'));
    const hasCities = keys.some((p) => /\/assets\/cities-[\w-]+\.js$/.test(p));
    const hasEntry = keys.some((p) => /\/assets\/index-[\w-]+\.js$/.test(p));
    return hasShell && hasCities && hasEntry;
  } catch {
    return false;
  }
}

async function refreshOfflineStatus(retries = 0): Promise<void> {
  const ready = await verifyOfflineCache();
  if (ready !== state.offlineReady) set({ offlineReady: ready });
  // The worker may still be installing or activating: check again shortly.
  if (!ready && retries > 0) setTimeout(() => void refreshOfflineStatus(retries - 1), 1500);
}

export function initPwa(): void {
  if (!state.supported) return;
  updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      set({ needRefresh: true });
    },
    onOfflineReady() {
      void refreshOfflineStatus(10);
    },
    onRegisteredSW(_url, reg) {
      registration = reg;
      set({ registered: !!reg });
      void refreshOfflineStatus(20);
      // Look for new versions (e.g. revised time zone rules) once an hour.
      setInterval(() => {
        if (navigator.onLine) void reg?.update().catch(() => undefined);
      }, 60 * 60 * 1000);
    },
    onRegisterError(err: unknown) {
      set({ error: err instanceof Error ? err.message : String(err) });
    },
  });
  navigator.serviceWorker.addEventListener('controllerchange', () => void refreshOfflineStatus());
  void navigator.storage?.persisted?.().then((p) => set({ persisted: p }));
  // Installed apps get persistent storage without a prompt in most browsers.
  if (window.matchMedia('(display-mode: standalone)').matches) void requestPersistence();
}

export async function requestPersistence(): Promise<boolean> {
  try {
    const granted = (await navigator.storage?.persist?.()) ?? false;
    set({ persisted: granted });
    return granted;
  } catch {
    return false;
  }
}

export async function checkForUpdates(): Promise<void> {
  if (!registration) return;
  set({ checking: true, error: null });
  try {
    await registration.update();
    set({ lastChecked: Date.now() });
  } catch (err) {
    set({ error: err instanceof Error ? err.message : 'Update check failed' });
  } finally {
    set({ checking: false });
    void refreshOfflineStatus();
  }
}

export function applyUpdate(): void {
  void updateSW?.(true);
}

export function dismissUpdate(): void {
  set({ needRefresh: false });
}
