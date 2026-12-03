import {
  CheckCircle2,
  CloudOff,
  Database,
  Download,
  Globe2,
  HardDrive,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
  WifiOff,
} from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { CityPicker, type PickResult } from '../components/CityPicker';
import { HoursEditor } from '../components/HoursEditor';
import { PageHeader } from '../components/PageHeader';
import { Button, Card, Flag, SectionTitle, Segmented, Toggle } from '../components/ui';
import { downloadFile } from '../lib/actions';
import { cloneHours } from '../lib/hours';
import { makeBackup, parseBackup } from '../lib/storage';
import { TZDATA_VERSION } from '../lib/tz';
import type { AppState } from '../lib/types';
import { useCityDb, useHere, useOnline } from '../state/hooks';
import { applyUpdate, checkForUpdates, requestPersistence, usePwa } from '../state/pwa';
import {
  clearAllData,
  getState,
  replaceState,
  resetSection,
  setSettings,
  toast,
  update,
  useApp,
  useUi,
  type ResetSection,
} from '../state/store';

declare const __APP_VERSION__: string;
declare const __BUILD_DATE__: string;

function Row({ label, children, sub }: { label: ReactNode; children?: ReactNode; sub?: ReactNode }) {
  return (
    <div className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-2 py-2">
      <div className="min-w-0 flex-1">
        <div className="text-[15px]">{label}</div>
        {sub && <div className="text-[13px] text-muted">{sub}</div>}
      </div>
      {children}
    </div>
  );
}

export function SettingsView() {
  const settings = useApp((s) => s.settings);
  const pwa = usePwa();
  const online = useOnline();
  const db = useCityDb();
  const here = useHere();
  const deviceZone = useUi((s) => s.deviceZone);
  const [picking, setPicking] = useState<'here' | 'home' | null>(null);
  const [pendingImport, setPendingImport] = useState<AppState | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const onPick = (r: PickResult) => {
    if (r.type !== 'city') return;
    if (picking === 'home') setSettings({ home: r.ref });
    else setSettings({ currentLocation: r.ref });
  };

  const exportBackup = () => {
    const backup = makeBackup(getState(), __APP_VERSION__);
    downloadFile(`worldtime-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(backup, null, 2), 'application/json');
    toast('Backup downloaded');
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      setPendingImport(parseBackup(text));
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Could not read that file');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const confirmButton = (id: string, label: string, action: () => void, done: string) =>
    confirm === id ? (
      <Button
        size="sm"
        variant="danger"
        onClick={() => {
          action();
          setConfirm(null);
          toast(done);
        }}
      >
        Confirm
      </Button>
    ) : (
      <Button size="sm" variant="secondary" onClick={() => setConfirm(id)}>
        {label}
      </Button>
    );

  const resets: { id: ResetSection; label: string; sub: string }[] = [
    { id: 'appearance', label: 'Appearance & formats', sub: 'Theme, 12/24-hour clock, date format, timeline' },
    { id: 'locations', label: 'Locations', sub: 'Current location back to automatic, clear home city' },
    { id: 'hours', label: 'Working hours', sub: 'Every city back to Mon–Fri 9:00–17:00' },
    { id: 'groups', label: 'Groups & cities', sub: 'Restore the example groups (removes your groups)' },
    { id: 'planner', label: 'Meeting planner', sub: 'Title, duration, range and participants' },
  ];

  const pendingCities = pendingImport?.groups.reduce((n, g) => n + g.places.length, 0) ?? 0;

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Settings" />

      {/* Offline */}
      <SectionTitle>Offline & updates</SectionTitle>
      <Card className="px-4 py-1">
        <Row
          label={
            <span className="flex items-center gap-2 font-medium" data-testid="offline-status">
              {pwa.offlineReady ? (
                <>
                  <ShieldCheck size={18} className="text-ok" /> Ready to work offline
                </>
              ) : !pwa.supported ? (
                <>
                  <CloudOff size={18} className="text-muted" /> Offline mode not supported in this browser
                </>
              ) : (
                <>
                  <Loader2 size={18} className="animate-spin text-muted" /> Preparing offline mode…
                </>
              )}
            </span>
          }
          sub={
            pwa.offlineReady
              ? 'The app, the city database and the time zone rules are stored on this device. Everything works in airplane mode.'
              : 'Keep the app open for a moment while it saves its files for offline use.'
          }
        />
        <div className="border-t border-sep" />
        <Row
          label={online ? 'Online' : 'Offline'}
          sub={online ? 'New versions are checked automatically once an hour.' : 'Updates will be checked when you are back online.'}
        >
          {online ? <Globe2 size={18} className="text-ok" /> : <WifiOff size={18} className="text-muted" />}
        </Row>
        <div className="border-t border-sep" />
        <Row label={`Version ${__APP_VERSION__}`} sub={`Built ${__BUILD_DATE__}`}>
          {pwa.needRefresh ? (
            <Button size="sm" variant="primary" onClick={applyUpdate}>
              <Download size={15} /> Install update
            </Button>
          ) : (
            <Button size="sm" onClick={() => void checkForUpdates()} disabled={!online || pwa.checking || !pwa.registered}>
              <RefreshCw size={15} className={pwa.checking ? 'animate-spin' : ''} /> Check for updates
            </Button>
          )}
        </Row>
        {pwa.lastChecked && !pwa.needRefresh && (
          <p className="pb-2 text-[13px] text-muted">
            <CheckCircle2 size={13} className="mr-1 inline text-ok" />
            You have the latest version.
          </p>
        )}
        <div className="border-t border-sep" />
        <Row
          label="Protect saved data"
          sub={
            pwa.persisted
              ? 'Your browser will not clear this app’s data automatically.'
              : 'Ask the browser not to clear saved cities and settings when storage runs low.'
          }
        >
          {pwa.persisted ? (
            <HardDrive size={18} className="text-ok" />
          ) : (
            <Button size="sm" onClick={async () => toast((await requestPersistence()) ? 'Storage protected' : 'The browser declined the request')}>
              Protect
            </Button>
          )}
        </Row>
      </Card>

      {/* Time zone data */}
      <SectionTitle>Time zone data</SectionTitle>
      <Card className="px-4 py-3 text-[14px]">
        <div className="flex items-center gap-2">
          <Database size={18} className="text-accent" aria-hidden />
          <span className="font-semibold">
            IANA Time Zone Database <span data-testid="tzdata-version">{TZDATA_VERSION}</span>
          </span>
        </div>
        <p className="mt-1 text-muted">
          Bundled with the app (via Moment Timezone) and used for every calculation, on this device, without a network connection. It
          includes historical changes and the currently known daylight saving rules for every zone.
        </p>
        <p className="mt-2 text-muted">
          Future conversions depend on the rules known when this version was released. Governments sometimes change time zones or
          daylight saving dates at short notice; when you are online the app downloads updates containing revised rules.
        </p>
        {db && (
          <p className="mt-2 text-muted">
            City database: {db.cities.length.toLocaleString('en-US')} cities and capitals, {db.airports.length.toLocaleString('en-US')} airport
            codes, {Object.keys(db.countries).length} countries (generated {db.generated}).
          </p>
        )}
      </Card>

      {/* Appearance */}
      <SectionTitle>Appearance</SectionTitle>
      <Card className="divide-y divide-sep px-4 py-1">
        <Row label="Theme">
          <Segmented
            label="Theme"
            value={settings.theme}
            onChange={(v) => setSettings({ theme: v })}
            options={[
              { value: 'system', label: 'Auto' },
              { value: 'light', label: 'Light' },
              { value: 'dark', label: 'Dark' },
            ]}
          />
        </Row>
        <Row label="Time format">
          <Segmented
            label="Time format"
            value={settings.hour12 ? '12' : '24'}
            onChange={(v) => setSettings({ hour12: v === '12' })}
            options={[
              { value: '12', label: '12-hour' },
              { value: '24', label: '24-hour' },
            ]}
          />
        </Row>
        <Row label="Date format">
          <Segmented
            label="Date format"
            value={settings.dateOrder}
            onChange={(v) => setSettings({ dateOrder: v })}
            options={[
              { value: 'mdy', label: 'Dec 3' },
              { value: 'dmy', label: '3 Dec' },
            ]}
          />
        </Row>
        <Row label="Week starts on">
          <Segmented
            label="Week starts on"
            value={settings.weekStart}
            onChange={(v) => setSettings({ weekStart: v })}
            options={[
              { value: 0, label: 'Sunday' },
              { value: 1, label: 'Monday' },
            ]}
          />
        </Row>
        <Row label="Timeline columns">
          <Segmented
            label="Timeline columns"
            value={settings.timelineStep}
            onChange={(v) => setSettings({ timelineStep: v })}
            options={[
              { value: 60, label: '1 hour' },
              { value: 30, label: '30 min' },
            ]}
          />
        </Row>
        <Toggle checked={settings.showSeconds} onChange={(v) => setSettings({ showSeconds: v })} label="Show seconds" />
        <Toggle
          checked={settings.showLocalRow}
          onChange={(v) => setSettings({ showLocalRow: v })}
          label="Include current location in every group"
          description="Adds your location as the first row of the converter, timeline and planner"
        />
      </Card>

      {/* Locations */}
      <SectionTitle>Locations</SectionTitle>
      <Card className="divide-y divide-sep px-4 py-1">
        <Row
          label="Current location"
          sub={
            settings.currentLocation
              ? `Set manually: ${settings.currentLocation.name}`
              : `Automatic from this device: ${here.name} (${deviceZone})`
          }
        >
          <div className="flex gap-2">
            {settings.currentLocation && (
              <Button size="sm" onClick={() => setSettings({ currentLocation: null })}>
                Automatic
              </Button>
            )}
            <Button size="sm" onClick={() => setPicking('here')}>
              Choose…
            </Button>
          </div>
        </Row>
        <Row
          label="Home city"
          sub={
            settings.home ? (
              <span className="inline-flex items-center gap-1">
                <Flag cc={settings.home.cc} /> {settings.home.name}
              </span>
            ) : (
              'Not set'
            )
          }
        >
          <div className="flex gap-2">
            {settings.home && (
              <Button size="sm" onClick={() => setSettings({ home: null })}>
                Clear
              </Button>
            )}
            <Button size="sm" onClick={() => setPicking('home')}>
              Choose…
            </Button>
          </div>
        </Row>
        <p className="py-2 text-[13px] text-muted">
          Automatic mode reads only the device’s time zone setting. The app never asks for or uses GPS location.
        </p>
      </Card>

      {/* Default hours */}
      <SectionTitle
        action={
          <Button
            size="sm"
            variant="plain"
            onClick={() => {
              const h = settings.defaultHours;
              update((s) => ({
                ...s,
                settings: { ...s.settings, localHours: cloneHours(h) },
                groups: s.groups.map((g) => ({ ...g, places: g.places.map((p) => ({ ...p, hours: cloneHours(h) })) })),
              }));
              toast('Applied to every city');
            }}
          >
            Apply to all cities
          </Button>
        }
      >
        Default working hours
      </SectionTitle>
      <p className="mb-2 px-1 text-[13px] text-muted">Used for newly added cities. Each city can be customised from its details.</p>
      <HoursEditor hours={settings.defaultHours} hour12={settings.hour12} onChange={(h) => setSettings({ defaultHours: h })} />

      {/* Data */}
      <SectionTitle>Your data</SectionTitle>
      <Card className="divide-y divide-sep px-4 py-1">
        <Row label="Export backup" sub="Saved cities, groups, working hours and settings as a JSON file">
          <Button size="sm" onClick={exportBackup}>
            <Download size={15} /> Export
          </Button>
        </Row>
        <Row label="Import backup" sub="Replace the current data with a backup file">
          <Button size="sm" onClick={() => fileRef.current?.click()}>
            <Upload size={15} /> Import
          </Button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            data-testid="import-input"
            onChange={(e) => void onFile(e.target.files?.[0])}
          />
        </Row>
        {pendingImport && (
          <div className="py-3">
            <p className="text-[14px]">
              Backup contains <b>{pendingImport.groups.length}</b> groups with <b>{pendingCities}</b> cities. Replace your current data?
            </p>
            <div className="mt-2 flex gap-2">
              <Button
                size="sm"
                variant="primary"
                onClick={() => {
                  replaceState(pendingImport);
                  setPendingImport(null);
                  toast('Backup restored');
                }}
              >
                Replace
              </Button>
              <Button size="sm" onClick={() => setPendingImport(null)}>
                Cancel
              </Button>
            </div>
          </div>
        )}
      </Card>

      <SectionTitle>Reset</SectionTitle>
      <Card className="divide-y divide-sep px-4 py-1">
        {resets.map((r) => (
          <Row key={r.id} label={r.label} sub={r.sub}>
            {confirmButton(`reset-${r.id}`, 'Reset', () => resetSection(r.id), `${r.label} reset`)}
          </Row>
        ))}
        <Row
          label={
            <span className="flex items-center gap-1.5 text-danger">
              <Trash2 size={16} /> Clear all data
            </span>
          }
          sub="Deletes every saved city, group and setting from this device. Offline files stay cached."
        >
          {confirmButton('clear', 'Clear', clearAllData, 'All data cleared')}
        </Row>
      </Card>

      {/* Privacy */}
      <SectionTitle>Privacy</SectionTitle>
      <Card className="space-y-2 px-4 py-3 text-[14px] text-muted">
        <p>
          <b className="text-text">Everything stays on this device.</b> There is no account, server, analytics, tracking or advertising.
          All conversions and meeting suggestions are calculated locally.
        </p>
        <p>
          Saved data is kept in this browser’s local storage for this site only. Shared links carry cities and times inside the link itself
          and are never uploaded. Google Calendar opens only when you choose it.
        </p>
      </Card>

      {/* Licenses */}
      <SectionTitle>Data sources & licenses</SectionTitle>
      <Card className="px-4 py-3 text-[13px] leading-relaxed text-muted">
        <ul className="list-disc space-y-1 pl-4">
          <li>
            Time zone rules: <a className="text-accent" href="https://www.iana.org/time-zones" target="_blank" rel="noreferrer">IANA Time Zone Database</a> (public domain), packaged by{' '}
            <a className="text-accent" href="https://momentjs.com/timezone/" target="_blank" rel="noreferrer">Moment Timezone</a> (MIT).
          </li>
          <li>
            Cities: <a className="text-accent" href="https://www.geonames.org/" target="_blank" rel="noreferrer">GeoNames</a>, licensed under{' '}
            <a className="text-accent" href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a> (filtered and
            reformatted).
          </li>
          <li>
            Airport codes: <a className="text-accent" href="https://ourairports.com/data/" target="_blank" rel="noreferrer">OurAirports</a> (public domain).
          </li>
          <li>
            Flag emoji font (where the system lacks flags): Twemoji by Twitter, CC BY 4.0, via country-flag-emoji-polyfill (MIT).
          </li>
          <li>Icons: Lucide (ISC). Built with React, Vite, Tailwind CSS and Workbox (MIT).</li>
        </ul>
      </Card>
      <p className="mb-4 mt-6 text-center text-[12px] text-faint">World Time · offline world clock & meeting planner</p>

      <CityPicker
        open={picking !== null}
        onClose={() => setPicking(null)}
        onPick={onPick}
        title={picking === 'home' ? 'Home City' : 'Current Location'}
      />
    </div>
  );
}
