import { useSyncExternalStore } from 'react';

export type Route = 'clock' | 'converter' | 'planner' | 'settings';

export const ROUTES: Record<Route, string> = {
  clock: '/',
  converter: '/converter',
  planner: '/planner',
  settings: '/settings',
};

function routeFromPath(path: string): Route {
  const p = path.replace(/\/+$/, '') || '/';
  if (p === '/converter') return 'converter';
  if (p === '/planner') return 'planner';
  if (p === '/settings') return 'settings';
  return 'clock';
}

const listeners = new Set<() => void>();
let current: Route = typeof location !== 'undefined' ? routeFromPath(location.pathname) : 'clock';

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => {
    current = routeFromPath(location.pathname);
    listeners.forEach((l) => l());
  });
}

export function navigate(route: Route, opts: { replace?: boolean; hash?: string } = {}): void {
  const url = ROUTES[route] + (opts.hash ? `#${opts.hash}` : '');
  if (opts.replace) history.replaceState(null, '', url);
  else if (route !== current || opts.hash) history.pushState(null, '', url);
  current = route;
  listeners.forEach((l) => l());
  window.scrollTo({ top: 0 });
}

export function useRoute(): Route {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => current,
  );
}
