import { ArrowRightLeft, CalendarClock, Clock3, Download, Settings as SettingsIcon, X } from 'lucide-react';
import { useEffect, type ComponentType } from 'react';
import { cx } from './components/ui';
import { loadCityDb } from './lib/cities';
import { useThemeEffect } from './state/hooks';
import { applyUpdate, dismissUpdate, usePwa } from './state/pwa';
import { ROUTES, navigate, useRoute, type Route } from './state/router';
import { setUi, useUi } from './state/store';
import { ConverterView } from './views/Converter';
import { PlannerView } from './views/Planner';
import { SettingsView } from './views/Settings';
import { WorldClockView } from './views/WorldClock';

const NAV: { route: Route; label: string; icon: ComponentType<{ size?: number; strokeWidth?: number }> }[] = [
  { route: 'clock', label: 'World Clock', icon: Clock3 },
  { route: 'converter', label: 'Converter', icon: ArrowRightLeft },
  { route: 'planner', label: 'Planner', icon: CalendarClock },
  { route: 'settings', label: 'Settings', icon: SettingsIcon },
];

function NavLink({ route, label, icon: Icon, active, compact }: (typeof NAV)[number] & { active: boolean; compact?: boolean }) {
  return (
    <a
      href={ROUTES[route]}
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        navigate(route);
      }}
      aria-current={active ? 'page' : undefined}
      className={cx(
        compact
          ? 'flex min-h-[52px] flex-1 flex-col items-center justify-center gap-0.5 text-[10.5px] font-medium'
          : 'flex min-h-11 items-center gap-3 rounded-xl px-3 text-[15px] font-medium',
        active ? (compact ? 'text-accent' : 'bg-accent-soft text-accent') : compact ? 'text-faint' : 'text-text hover:bg-fill',
      )}
    >
      <Icon size={compact ? 24 : 20} strokeWidth={active ? 2.3 : 1.9} />
      <span>{label}</span>
    </a>
  );
}

function UpdateBanner() {
  const pwa = usePwa();
  if (!pwa.needRefresh) return null;
  return (
    <div
      role="status"
      className="fade-in fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+68px)] z-40 mx-auto flex max-w-md items-center gap-3 rounded-2xl bg-text p-3 text-bg shadow-xl lg:bottom-6"
    >
      <Download size={20} className="shrink-0" aria-hidden />
      <div className="min-w-0 flex-1 text-[14px]">
        <div className="font-semibold">Update available</div>
        <div className="opacity-80">May include revised time zone rules. Your saved data is kept.</div>
      </div>
      <button type="button" onClick={applyUpdate} className="min-h-10 rounded-xl bg-accent px-3 text-[14px] font-semibold text-white">
        Reload
      </button>
      <button type="button" onClick={dismissUpdate} aria-label="Later" className="opacity-70">
        <X size={18} />
      </button>
    </div>
  );
}

function ToastView() {
  const t = useUi((s) => s.toast);
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+10px)] z-50 flex justify-center px-4">
      {t && (
        <div key={t.id} className="fade-in rounded-full bg-text px-4 py-2 text-[14px] font-medium text-bg shadow-lg" data-testid="toast">
          {t.text}
        </div>
      )}
    </div>
  );
}

export function App() {
  useThemeEffect();
  const route = useRoute();

  useEffect(() => {
    // Warm up the city database in the background (it is served from the offline cache).
    const idle = (cb: () => void) =>
      'requestIdleCallback' in window ? window.requestIdleCallback(cb, { timeout: 2000 }) : setTimeout(cb, 300);
    idle(() => {
      loadCityDb()
        .then(() => setUi({ dbReady: true }))
        .catch(() => undefined);
    });
  }, []);

  const View = { clock: WorldClockView, converter: ConverterView, planner: PlannerView, settings: SettingsView }[route];

  return (
    <div className="lg:flex">
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-sep px-3 pb-4 pt-6 lg:flex">
        <div className="mb-6 flex items-center gap-2.5 px-2">
          <img src="/favicon.svg" alt="" className="h-8 w-8" />
          <div>
            <div className="text-[17px] font-bold leading-tight">World Time</div>
            <div className="text-[12px] text-muted">Works offline</div>
          </div>
        </div>
        <nav className="flex flex-col gap-1" aria-label="Main">
          {NAV.map((n) => (
            <NavLink key={n.route} {...n} active={route === n.route} />
          ))}
        </nav>
      </aside>

      <main className="min-w-0 flex-1 px-4 pb-[calc(env(safe-area-inset-bottom)+92px)] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] pt-safe sm:px-6 lg:px-8 lg:pb-12">
        <div className="mx-auto max-w-6xl">
          <View />
        </div>
      </main>

      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-30 flex border-t border-sep bg-bg/85 pb-safe pl-safe pr-safe backdrop-blur-xl lg:hidden"
      >
        {NAV.map((n) => (
          <NavLink key={n.route} {...n} active={route === n.route} compact />
        ))}
      </nav>
      <UpdateBanner />
      <ToastView />
    </div>
  );
}
