import {
  AlertTriangle,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Copy,
  Crosshair,
  Home,
  Link2,
  LocateFixed,
  Plus,
  RotateCcw,
  Save,
  Share2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { CalendarSheet } from '../components/CalendarSheet';
import { CityPicker, type PickResult } from '../components/CityPicker';
import { ExportSheet } from '../components/ExportSheet';
import { GroupBar } from '../components/GroupBar';
import { PageHeader } from '../components/PageHeader';
import { PlaceSheet } from '../components/PlaceSheet';
import { Timeline } from '../components/Timeline';
import { Badge, Button, Card, Flag, IconButton, Segmented, cx } from '../components/ui';
import { copyText } from '../lib/actions';
import { cityRef, refKey, zoneRef, type CityDb } from '../lib/cities';
import { dayShiftLabel, formatClock, formatDateLong, formatDateShort, formatOffset, timeParts, zoneLabel } from '../lib/format';
import { cloneHours, type Hours } from '../lib/hours';
import { activeRows, referenceRow } from '../lib/rows';
import { buildShareUrl, formatConversionText, formatDuration, type SharePayload } from '../lib/share';
import { makePlace } from '../lib/storage';
import { HOUR, abbrAt, addDays, dateOf, daysBetween, isDst, resolveWall, toZoned, type WallDate } from '../lib/tz';
import type { Row } from '../lib/types';
import { useActiveGroup, useCityDb, useNow, useRows } from '../state/hooks';
import { addCity, addGroup, addSpecial, setSettings, setUi, toast, useApp, useUi } from '../state/store';

export function cityToken(r: Row): string {
  return r.ref.kind === 'city' && r.ref.cityId ? String(r.ref.cityId) : `z:${r.ref.tz}`;
}

function resolveSharedRows(shared: SharePayload, db: CityDb | null, hours: Hours): Row[] {
  const rows: Row[] = [];
  shared.cities.forEach((token, i) => {
    let ref = null;
    if (token.startsWith('z:')) ref = zoneRef(token.slice(2));
    else if (db) {
      const c = db.byId.get(Number(token));
      if (c) ref = cityRef(c);
    }
    if (!ref) return;
    rows.push({ key: `shared-${i}`, placeId: null, name: ref.name, ref, tz: ref.tz, hours: cloneHours(hours), isHere: false, isHome: false });
  });
  return rows;
}

export function ConverterView() {
  const settings = useApp((s) => s.settings);
  const group = useActiveGroup();
  const groupRows = useRows();
  const db = useCityDb();
  const shared = useUi((s) => s.shared);
  const converterUtc = useUi((s) => s.converterUtc);
  const ambiguity = useUi((s) => s.ambiguity);
  const lastEntry = useUi((s) => s.lastEntry);
  const nowSec = useNow('second');
  const nowMin = Math.floor(nowSec / 60_000) * 60_000;
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [editRow, setEditRow] = useState<Row | null>(null);

  const live = converterUtc === null;
  const utc = converterUtc ?? nowMin;

  const sharedRows = useMemo(
    () => (shared ? resolveSharedRows(shared, db, settings.defaultHours) : null),
    [shared, db, settings.defaultHours],
  );
  const rows = activeRows(sharedRows ?? groupRows);
  const refKeyValue = shared ? `shared-${shared.refIndex}` : settings.referenceKey;
  const ref = referenceRow(rows, refKeyValue);
  const refTz = ref?.tz ?? 'UTC';
  const refZ = toZoned(refTz, utc);
  const todayRef = dateOf(toZoned(refTz, nowMin));

  const setReference = (row: Row) => {
    if (shared) setUi({ shared: { ...shared, refIndex: Number(row.key.replace('shared-', '')) } });
    else setSettings({ referenceKey: row.key });
  };

  const setWall = (tz: string, name: string, date: WallDate, hour: number, minute: number) => {
    const wall = { ...date, hour, minute };
    const res = resolveWall(tz, wall, ambiguity);
    setUi({ converterUtc: res.utc, lastEntry: { tz, name, ...wall } });
  };

  const pickDate = (d: WallDate) => ref && setWall(ref.tz, ref.name, d, refZ.hour, refZ.minute);
  const stepDays = (n: number) => {
    if (!ref) return;
    const d = addDays(refZ, n);
    setWall(ref.tz, ref.name, d, refZ.hour, refZ.minute);
  };
  const stepHours = (n: number) => setUi({ converterUtc: utc + n * HOUR, lastEntry: null });
  const goNow = () => setUi({ converterUtc: null, lastEntry: null, ambiguity: 'earlier' });

  // ---- DST warnings for the last typed wall time
  let warning: { kind: 'ambiguous' | 'nonexistent'; text: string; alt?: { label: string; utc: number; pref: 'earlier' | 'later' } } | null = null;
  if (lastEntry) {
    const res = resolveWall(lastEntry.tz, lastEntry, ambiguity);
    const when = `${formatClock(lastEntry.hour, lastEntry.minute, settings.hour12)} on ${formatDateShort(lastEntry, settings.dateOrder, true)}`;
    if (res.status === 'ambiguous' && (utc === res.earlier || utc === res.later)) {
      const usingEarlier = utc === res.earlier;
      const cur = usingEarlier ? res.earlier : res.later;
      const other = usingEarlier ? res.later : res.earlier;
      warning = {
        kind: 'ambiguous',
        text: `${when} happens twice in ${lastEntry.name} because clocks are turned back. Showing the ${usingEarlier ? 'first' : 'second'} occurrence (${abbrAt(lastEntry.tz, cur)}, ${formatOffset(toZoned(lastEntry.tz, cur).offset)}).`,
        alt: {
          label: `Use the ${usingEarlier ? 'second' : 'first'} (${abbrAt(lastEntry.tz, other)}, ${formatOffset(toZoned(lastEntry.tz, other).offset)})`,
          utc: other,
          pref: usingEarlier ? 'later' : 'earlier',
        },
      };
    } else if (res.status === 'nonexistent' && utc === res.utc) {
      const shown = toZoned(lastEntry.tz, res.utc);
      warning = {
        kind: 'nonexistent',
        text: `${when} does not exist in ${lastEntry.name}: clocks jump forward ${res.gapMinutes === 60 ? 'one hour' : `${res.gapMinutes} minutes`} that night. Showing ${formatClock(shown.hour, shown.minute, settings.hour12)} ${shown.abbr} instead.`,
      };
    }
  }

  const refIndex = ref ? rows.indexOf(ref) : 0;
  const text = formatConversionText(
    rows.map((r) => ({ name: r.name, tz: r.tz })),
    utc,
    { hour12: settings.hour12, dateOrder: settings.dateOrder, refIndex, title: shared?.title, durationMin: shared?.durationMin },
  );
  const shareUrl = buildShareUrl(window.location.origin, {
    utc,
    cities: rows.map(cityToken),
    refIndex,
    durationMin: shared?.durationMin,
    title: shared?.title,
  });

  const onPick = (r: PickResult) => {
    if (r.type === 'city') {
      addCity(group.id, r.ref);
      toast(`${r.ref.name} added to ${group.name}`);
    } else addSpecial(group.id, r.type);
  };

  const closeShared = () => {
    setUi({ shared: null, converterUtc: null, lastEntry: null });
    history.replaceState(null, '', window.location.pathname);
  };

  const saveShared = () => {
    if (!sharedRows) return;
    addGroup(shared?.title || 'Shared', sharedRows.map((r) => makePlace(r.ref, settings.defaultHours)));
    setUi({ shared: null });
    history.replaceState(null, '', window.location.pathname);
    toast('Saved as a new group');
  };

  return (
    <div>
      <PageHeader
        title="Converter"
        actions={
          <>
            <IconButton
              label="Copy converted times"
              onClick={async () => toast((await copyText(text)) ? 'Times copied' : 'Copy failed')}
              disabled={!rows.length}
            >
              <Copy size={21} />
            </IconButton>
            <IconButton label="Share conversion" onClick={() => setExporting(true)} disabled={!rows.length}>
              <Share2 size={21} />
            </IconButton>
          </>
        }
      />

      {shared ? (
        <Card className="mb-3 flex items-start gap-2.5 p-3">
          <Link2 size={18} className="mt-1 shrink-0 text-accent" aria-hidden />
          <div className="min-w-0 flex-1">
            <div className="font-semibold">{shared.title || 'Shared times'}</div>
            <div className="text-[13px] text-muted">
              Opened from a link{shared.durationMin ? ` · ${formatDuration(shared.durationMin)}` : ''} · your groups are unchanged
            </div>
            <Button size="sm" className="mt-2" onClick={saveShared}>
              <Save size={15} aria-hidden /> Save as group
            </Button>
          </div>
          <IconButton label="Close shared times" onClick={closeShared}>
            <X size={20} />
          </IconButton>
        </Card>
      ) : (
        <GroupBar className="mb-2" />
      )}

      <div className="lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-5">
        <div className="min-w-0">
          {/* Date & stepping toolbar */}
          <Card className="mb-3 p-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCalendarOpen(true)}
                className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-xl bg-fill px-3 text-left"
                aria-label={`Change date. Currently ${formatDateLong(refZ, settings.dateOrder)} in ${ref?.name ?? 'UTC'}`}
              >
                <CalendarDays size={18} className="shrink-0 text-accent" aria-hidden />
                <span className="min-w-0">
                  <span className="block truncate text-[15px] font-semibold" data-testid="converter-date">
                    {formatDateShort(refZ, settings.dateOrder, true)}
                  </span>
                  <span className="block truncate text-[12px] text-muted">in {ref?.name ?? 'UTC'}</span>
                </span>
              </button>
              {live ? (
                <Badge tone="ok" className="min-h-8 px-2.5 text-[12px]">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" /> Live
                </Badge>
              ) : (
                <Button size="sm" variant="primary" onClick={goNow}>
                  <RotateCcw size={15} /> Now
                </Button>
              )}
            </div>
            <div className="mt-2 grid grid-cols-5 gap-1.5" role="group" aria-label="Move time">
              <Button size="sm" onClick={() => stepDays(-1)} aria-label="Back one day" title="Back one day">
                <ChevronsLeft size={16} /> 1d
              </Button>
              <Button size="sm" onClick={() => stepHours(-1)} aria-label="Back one hour" title="Back one hour">
                <ChevronLeft size={16} /> 1h
              </Button>
              <Button size="sm" onClick={goNow} aria-label="Return to the current time" className={cx(live && 'text-accent')}>
                Now
              </Button>
              <Button size="sm" onClick={() => stepHours(1)} aria-label="Forward one hour" title="Forward one hour">
                1h <ChevronRight size={16} />
              </Button>
              <Button size="sm" onClick={() => stepDays(1)} aria-label="Forward one day" title="Forward one day">
                1d <ChevronsRight size={16} />
              </Button>
            </div>
          </Card>

          {warning && (
            <div className="mb-3 flex gap-2 rounded-2xl bg-warn-bg p-3 text-[14px] text-warn-text" role="alert" data-testid="dst-warning">
              <AlertTriangle size={18} className="mt-0.5 shrink-0" aria-hidden />
              <div>
                <p className="font-semibold">{warning.kind === 'ambiguous' ? 'Ambiguous time' : 'Time does not exist'}</p>
                <p>{warning.text}</p>
                {warning.alt && (
                  <button
                    type="button"
                    className="mt-1 font-semibold underline"
                    onClick={() => setUi({ converterUtc: warning!.alt!.utc, ambiguity: warning!.alt!.pref })}
                  >
                    {warning.alt.label}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* City rows */}
          {rows.length === 0 ? (
            <Card className="p-6 text-center text-muted">Add cities to convert between them.</Card>
          ) : (
            <ul className="overflow-hidden rounded-2xl bg-card shadow-card" data-testid="converter-rows">
              {rows.map((row) => {
                const z = toZoned(row.tz, utc);
                const shift = daysBetween(refZ, z);
                const isRef = row.key === ref?.key;
                const parts = timeParts(z, settings.hour12);
                return (
                  <li key={row.key} className={cx('border-b border-sep last:border-b-0', isRef && 'bg-accent-soft')} data-testid="converter-row">
                    <div className="flex min-h-[72px] items-center gap-2.5 py-2 pl-3 pr-1">
                      <Flag cc={row.ref.cc} className="text-[26px]" />
                      <button
                        type="button"
                        className="min-w-0 flex-1 text-left"
                        onClick={() => (row.placeId || row.key === '__here' ? setEditRow(row) : undefined)}
                      >
                        <span className="flex items-center gap-1.5 text-[16px] font-semibold leading-tight">
                          <span className="truncate">{row.name}</span>
                          {row.isHere && <LocateFixed size={13} className="shrink-0 text-accent" aria-label="Current location" />}
                          {row.isHome && <Home size={13} className="shrink-0 text-accent" aria-label="Home" />}
                        </span>
                        <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[12.5px] text-muted">
                          <span className="tnum">{formatDateShort(z, settings.dateOrder)}</span>
                          {shift !== 0 && (
                            <Badge tone={shift > 0 ? 'accent' : 'warn'} className="text-[10.5px]">
                              {dayShiftLabel(shift)}
                            </Badge>
                          )}
                          <span className="tnum">{zoneLabel(z.abbr, z.offset)}</span>
                          {isDst(row.tz, utc) && <span title="Daylight saving time in effect">☀︎ DST</span>}
                        </span>
                      </button>
                      <TimeField
                        label={`Time in ${row.name}`}
                        hour={z.hour}
                        minute={z.minute}
                        display={parts}
                        onChange={(h, m) => setWall(row.tz, row.name, dateOf(z), h, m)}
                      />
                      <IconButton
                        label={isRef ? `${row.name} is the reference time zone` : `Use ${row.name} as reference time zone`}
                        active={isRef}
                        onClick={() => setReference(row)}
                      >
                        <Crosshair size={19} />
                      </IconButton>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {!shared && (
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-sep text-[15px] font-medium text-accent"
            >
              <Plus size={18} /> Add city
            </button>
          )}
          <p className="mt-3 px-1 text-[12px] text-muted">
            Tap a time to change it — every other city updates instantly. The <Crosshair size={11} className="inline" /> button sets the reference
            city used for the date and day steps. Conversions use the bundled IANA rules, including daylight saving time.
          </p>
        </div>

        {/* Timeline */}
        <div className="mt-5 min-w-0 lg:mt-0">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <h2 className="text-[13px] font-semibold uppercase tracking-wide text-muted">24-hour timeline</h2>
            <div className="ml-auto flex items-center gap-1">
              <IconButton label="Previous day" onClick={() => stepDays(-1)}>
                <ChevronLeft size={20} />
              </IconButton>
              <IconButton label="Next day" onClick={() => stepDays(1)}>
                <ChevronRight size={20} />
              </IconButton>
              <Segmented
                label="Timeline resolution"
                value={settings.timelineStep}
                onChange={(v) => setSettings({ timelineStep: v })}
                options={[
                  { value: 60, label: '1h', title: 'One column per hour' },
                  { value: 30, label: '30m', title: 'One column per half hour' },
                ]}
              />
            </div>
          </div>
          {rows.length > 0 && ref && (
            <Timeline
              rows={rows}
              refTz={ref.tz}
              refKey={ref.key}
              date={dateOf(refZ)}
              selected={utc}
              now={nowSec}
              step={settings.timelineStep}
              hour12={settings.hour12}
              dateOrder={settings.dateOrder}
              durationMin={shared?.durationMin}
              onSelect={(u) => setUi({ converterUtc: u, lastEntry: null })}
              onRowClick={(r) => (r.placeId || r.key === '__here' ? setEditRow(r) : undefined)}
            />
          )}
        </div>
      </div>

      <CalendarSheet
        open={calendarOpen}
        onClose={() => setCalendarOpen(false)}
        value={dateOf(refZ)}
        today={todayRef}
        onChange={pickDate}
        weekStart={settings.weekStart}
        title={`Date in ${ref?.name ?? 'UTC'}`}
      />
      <CityPicker
        open={adding}
        onClose={() => setAdding(false)}
        onPick={onPick}
        title={`Add to ${group.name}`}
        allowSpecial
        selectedKeys={rows.map((r) => refKey(r.ref))}
      />
      <ExportSheet open={exporting} onClose={() => setExporting(false)} title="Share Conversion" text={text} url={shareUrl} />
      <PlaceSheet row={editRow ? (groupRows.find((r) => r.key === editRow.key) ?? null) : null} groupId={group.id} onClose={() => setEditRow(null)} />
      <span className="sr-only" aria-live="polite">
        {ref ? `${ref.name}: ${formatClock(refZ.hour, refZ.minute, settings.hour12)}` : ''}
      </span>
    </div>
  );
}

/**
 * Shows the time in the app's 12/24-hour format; a native time input sits on
 * top so a tap opens the platform's time picker (wheel on iOS/Android) and
 * keyboard users can type. It becomes visible while focused.
 */
function TimeField({
  label,
  hour,
  minute,
  display,
  onChange,
}: {
  label: string;
  hour: number;
  minute: number;
  display: { main: string; suffix: string };
  onChange: (h: number, m: number) => void;
}) {
  const value = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  return (
    <div className="relative shrink-0">
      <span aria-hidden className="tnum flex items-baseline justify-end gap-1 rounded-xl px-2 py-1 font-semibold leading-none">
        <span className="text-[30px] tracking-tight">{display.main}</span>
        {display.suffix && <span className="text-[13px] text-muted">{display.suffix}</span>}
      </span>
      <input
        type="time"
        value={value}
        aria-label={label}
        data-testid="time-input"
        onChange={(e) => {
          const [h, m] = e.target.value.split(':').map(Number);
          if (Number.isFinite(h) && Number.isFinite(m)) onChange(h, m);
        }}
        className="time-overlay tnum absolute inset-y-0 right-0 h-full w-full cursor-pointer rounded-xl border-0 bg-card px-2 text-right text-[20px] font-semibold opacity-0 outline-none focus:z-10 focus:w-[9.5rem] focus:opacity-100 focus:shadow-lg focus-visible:outline-2 focus-visible:outline-accent"
      />
    </div>
  );
}
