import { CalendarClock, ChevronRight, GripVertical, Home, LocateFixed, MinusCircle, Pencil, Plus, Star, Sun, Moon } from 'lucide-react';
import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { CityPicker, type PickResult } from '../components/CityPicker';
import { GroupBar } from '../components/GroupBar';
import { MeetingFinder } from '../components/MeetingFinder';
import { PageHeader } from '../components/PageHeader';
import { PlaceSheet } from '../components/PlaceSheet';
import { Badge, Button, Card, EmptyState, Flag, IconButton, cx } from '../components/ui';
import { refKey, refSubtitle } from '../lib/cities';
import {
  countryName,
  formatDateLong,
  formatDateShort,
  formatDiff,
  formatOffset,
  relativeDayLabel,
  timeParts,
  zoneLabel,
} from '../lib/format';
import { classify } from '../lib/hours';
import { HERE_KEY, activeRows } from '../lib/rows';
import { daysBetween, isDst, nextTransition, toZoned } from '../lib/tz';
import type { Row } from '../lib/types';
import { useActiveGroup, useCityDb, useHere, useNow, useRows } from '../state/hooks';
import {
  addCity,
  addSpecial,
  isFavorite,
  movePlace,
  removePlace,
  setSettings,
  toast,
  toggleFavorite,
  useApp,
} from '../state/store';

export function WorldClockView() {
  const settings = useApp((s) => s.settings);
  const group = useActiveGroup();
  const rows = useRows();
  const here = useHere();
  const db = useCityDb();
  const showSeconds = settings.showSeconds;
  const now = useNow(showSeconds ? 'second' : 'minute');
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const [choosingLocation, setChoosingLocation] = useState<'here' | 'home' | null>(null);
  const [selectedRow, setSelectedRow] = useState<Row | null>(null);
  const [finding, setFinding] = useState(false);

  const hereZ = toZoned(here.tz, now);
  const t = timeParts(hereZ, settings.hour12, showSeconds);
  const next = nextTransition(here.tz, now, 60);
  const listRows = rows.filter((r) => r.key !== HERE_KEY);
  const homeZ = settings.home ? toZoned(settings.home.tz, now) : null;
  const meetingRows = activeRows(rows);

  const onPick = (r: PickResult) => {
    if (r.type === 'city') {
      addCity(group.id, r.ref);
      toast(`${r.ref.name} added to ${group.name}`);
    } else addSpecial(group.id, r.type);
  };

  const onPickLocation = (r: PickResult) => {
    if (r.type !== 'city') return;
    if (choosingLocation === 'home') {
      setSettings({ home: r.ref });
      toast(`Home set to ${r.ref.name}`);
    } else {
      setSettings({ currentLocation: r.ref });
      toast(`Current location set to ${r.ref.name}`);
    }
  };

  return (
    <div>
      <PageHeader
        title="World Clock"
        actions={
          <>
            <Button variant="plain" onClick={() => setEditing((e) => !e)} aria-pressed={editing}>
              {editing ? 'Done' : 'Edit'}
            </Button>
            <IconButton label="Add city" onClick={() => setAdding(true)}>
              <Plus size={24} />
            </IconButton>
          </>
        }
      />

      {/* Current location */}
      <Card className="mb-3 overflow-hidden p-4 sm:p-5">
        <button
          type="button"
          onClick={() => setChoosingLocation('here')}
          className="mb-1 flex items-center gap-1.5 text-[13px] font-medium text-accent"
        >
          <LocateFixed size={14} aria-hidden />
          {settings.currentLocation ? 'Current location (set manually)' : 'Current location (automatic)'}
        </button>
        <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[22px] font-semibold leading-tight">
              <Flag cc={here.cc} />
              <span className="truncate" data-testid="here-name">
                {here.name}
              </span>
            </div>
            <div className="truncate text-[14px] text-muted">{refSubtitle(here, db) || countryName(here.cc)}</div>
          </div>
          <div className="tnum flex items-baseline gap-1.5 font-semibold leading-none tracking-tight" aria-live="off" data-testid="here-time">
            <span className="text-[56px] sm:text-[68px]">{t.main}</span>
            {t.suffix && <span className="text-[22px] text-muted">{t.suffix}</span>}
          </div>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px] text-muted">
          <span className="font-medium text-text">{formatDateLong(hereZ, settings.dateOrder)}</span>
          <span>{zoneLabel(hereZ.abbr, hereZ.offset)}</span>
          {isDst(here.tz, now) && <Badge tone="warn">Daylight saving</Badge>}
        </div>
        {next && (
          <p className="mt-1 text-[13px] text-muted">
            Clocks change {formatDateShort(toZoned(here.tz, next.utc), settings.dateOrder)}: {formatOffset(next.offsetBefore)} →{' '}
            {formatOffset(next.offsetAfter)}
          </p>
        )}
        <div className="mt-3 flex items-center gap-2 border-t border-sep pt-3 text-[14px]">
          <Home size={15} className="text-muted" aria-hidden />
          {settings.home && homeZ ? (
            <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={() => setChoosingLocation('home')}>
              <span className="truncate">
                Home: <span className="font-medium">{settings.home.name}</span>
              </span>
              <span className="tnum ml-auto shrink-0 text-muted">
                {timeParts(homeZ, settings.hour12).main} {timeParts(homeZ, settings.hour12).suffix} ·{' '}
                {formatDiff(homeZ.offset - hereZ.offset)}
              </span>
            </button>
          ) : (
            <button type="button" className="text-accent" onClick={() => setChoosingLocation('home')}>
              Set your home city
            </button>
          )}
        </div>
      </Card>

      <GroupBar className="mb-2" />

      {listRows.length > 0 && !editing && (
        <button
          type="button"
          onClick={() => setFinding(true)}
          className="mb-3 flex min-h-14 w-full items-center gap-3 rounded-2xl bg-card px-3 py-2.5 text-left shadow-card transition active:scale-[0.99]"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-accent text-white">
            <CalendarClock size={20} aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-[16px] font-semibold leading-tight">Find Meeting Time</span>
            <span className="block truncate text-[13px] text-muted">
              Best times for {meetingRows.length} {meetingRows.length === 1 ? 'place' : 'places'} in {group.name}
            </span>
          </span>
          <span className="flex shrink-0 gap-1" aria-hidden>
            <span className="h-2.5 w-2.5 rounded-full bg-good" />
            <span className="h-2.5 w-2.5 rounded-full bg-fair" />
            <span className="h-2.5 w-2.5 rounded-full bg-bad" />
          </span>
          <ChevronRight size={18} className="shrink-0 text-faint" aria-hidden />
        </button>
      )}

      {listRows.length === 0 ? (
        <Card>
          <EmptyState icon={<Star size={36} />} title={`No cities in “${group.name}”`}>
            {group.id === 'favorites' ? 'Star a city from its details to add it here.' : 'Add cities to compare their times at a glance.'}
            <div className="mt-4">
              <Button variant="primary" onClick={() => setAdding(true)}>
                <Plus size={18} /> Add city
              </Button>
            </div>
          </EmptyState>
        </Card>
      ) : (
        <ClockList
          rows={listRows}
          now={now}
          hereZ={hereZ}
          editing={editing}
          showSeconds={showSeconds}
          onOpen={setSelectedRow}
          onRemove={(r) => r.placeId && removePlace(group.id, r.placeId)}
          onMove={(from, to) => movePlace(group.id, from, to)}
          placeIndex={(r) => group.places.findIndex((p) => p.id === r.placeId)}
        />
      )}

      <button
        type="button"
        onClick={() => setAdding(true)}
        className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-sep text-[15px] font-medium text-accent"
      >
        <Plus size={18} /> Add city to {group.name}
      </button>

      <CityPicker
        open={adding}
        onClose={() => setAdding(false)}
        onPick={onPick}
        title={`Add to ${group.name}`}
        allowSpecial
        selectedKeys={listRows.map((r) => refKey(r.ref))}
      />
      <CityPicker
        open={choosingLocation !== null}
        onClose={() => setChoosingLocation(null)}
        onPick={onPickLocation}
        title={choosingLocation === 'home' ? 'Home City' : 'Current Location'}
        topSlot={
          choosingLocation === 'here' ? (
            <button
              type="button"
              onClick={() => {
                setSettings({ currentLocation: null });
                setChoosingLocation(null);
                toast('Using the device time zone');
              }}
              className="mb-3 flex min-h-12 w-full items-center gap-3 rounded-xl bg-card px-3 text-left"
            >
              <LocateFixed size={20} className="text-accent" />
              <span className="min-w-0 flex-1">
                <span className="block font-medium">Detect automatically</span>
                <span className="block text-[13px] text-muted">Uses this device’s time zone — no location access needed</span>
              </span>
              {!settings.currentLocation && <Badge tone="accent">On</Badge>}
            </button>
          ) : settings.home ? (
            <button
              type="button"
              onClick={() => {
                setSettings({ home: null });
                setChoosingLocation(null);
              }}
              className="mb-3 flex min-h-12 w-full items-center gap-3 rounded-xl bg-card px-3 text-left text-danger"
            >
              <MinusCircle size={20} /> Clear home city
            </button>
          ) : null
        }
      />
      <PlaceSheet row={selectedRow ? (rows.find((r) => r.key === selectedRow.key) ?? null) : null} groupId={group.id} onClose={() => setSelectedRow(null)} />
      <MeetingFinder
        open={finding}
        onClose={() => setFinding(false)}
        rows={meetingRows}
        refTz={here.tz}
        refName={here.name}
        groupName={group.name}
      />
    </div>
  );
}

function ClockList({
  rows,
  now,
  hereZ,
  editing,
  showSeconds,
  onOpen,
  onRemove,
  onMove,
  placeIndex,
}: {
  rows: Row[];
  now: number;
  hereZ: ReturnType<typeof toZoned>;
  editing: boolean;
  showSeconds: boolean;
  onOpen: (r: Row) => void;
  onRemove: (r: Row) => void;
  onMove: (from: number, to: number) => void;
  placeIndex: (r: Row) => number;
}) {
  const settings = useApp((s) => s.settings);
  const favState = useApp((s) => s);
  const listRef = useRef<HTMLUListElement>(null);
  const [drag, setDrag] = useState<{ index: number; dy: number; h: number } | null>(null);

  const startDrag = (e: ReactPointerEvent<HTMLButtonElement>, index: number) => {
    const li = (e.currentTarget as HTMLElement).closest('li');
    if (!li) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const startY = e.clientY;
    const h = li.getBoundingClientRect().height;
    setDrag({ index, dy: 0, h });
    const move = (ev: PointerEvent) => setDrag({ index, dy: ev.clientY - startY, h });
    const up = (ev: PointerEvent) => {
      const target = Math.max(0, Math.min(rows.length - 1, index + Math.round((ev.clientY - startY) / h)));
      setDrag(null);
      if (target !== index) onMove(placeIndex(rows[index]), placeIndex(rows[target]));
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  const target = drag ? Math.max(0, Math.min(rows.length - 1, drag.index + Math.round(drag.dy / drag.h))) : -1;

  return (
    <ul
      ref={listRef}
      className={cx(
        'overflow-hidden rounded-2xl bg-card shadow-card',
        !editing && 'lg:grid lg:grid-cols-2 lg:gap-3 lg:overflow-visible lg:bg-transparent lg:shadow-none',
      )}
      data-testid="clock-list"
    >
      {rows.map((row, i) => {
        const z = toZoned(row.tz, now);
        const dayDiff = daysBetween(hereZ, z);
        const diff = z.offset - hereZ.offset;
        const t = timeParts(z, settings.hour12, showSeconds);
        const fav = isFavorite(favState, row.ref);
        const night = classify(row.hours, z.weekday, z.hour * 60 + z.minute) === 'sleep';
        let shift = 0;
        if (drag) {
          if (i === drag.index) shift = drag.dy;
          else if (drag.index < target && i > drag.index && i <= target) shift = -drag.h;
          else if (drag.index > target && i < drag.index && i >= target) shift = drag.h;
        }
        return (
          <li
            key={row.key}
            className={cx(
              'relative border-b border-sep bg-card last:border-b-0',
              !editing && 'lg:rounded-2xl lg:border-b-0 lg:shadow-card',
              drag?.index === i && 'z-10 shadow-lg',
            )}
            style={{ transform: shift ? `translateY(${shift}px)` : undefined, transition: drag?.index === i ? 'none' : 'transform 150ms' }}
            data-testid="clock-row"
          >
            <div className="flex min-h-[76px] items-center gap-2 px-3 py-2">
              {editing && (
                <IconButton label={`Remove ${row.name}`} className="-ml-1 text-danger" onClick={() => onRemove(row)} disabled={!row.placeId}>
                  <MinusCircle size={22} className="fill-danger text-white dark:text-card" />
                </IconButton>
              )}
              <button type="button" className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => !editing && onOpen(row)} disabled={editing}>
                <Flag cc={row.ref.cc} className="text-[28px]" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5 text-[17px] font-semibold leading-tight">
                    <span className="truncate">{row.name}</span>
                    {row.label && <span className="truncate text-[13px] font-normal text-muted">{row.ref.name}</span>}
                    {row.isHere && <LocateFixed size={13} className="shrink-0 text-accent" aria-label="Current location" />}
                    {row.isHome && <Home size={13} className="shrink-0 text-accent" aria-label="Home" />}
                    {fav && !editing && <Star size={13} className="shrink-0 fill-amber-400 text-amber-500" aria-label="Favorite" />}
                  </span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[13px] text-muted">
                    {row.unset ? (
                      <span>Tap Home in the card above to choose your home city</span>
                    ) : (
                      <>
                        <span
                          className={cx(
                            'font-medium',
                            dayDiff > 0 && 'text-accent',
                            dayDiff < 0 && 'text-warn-text',
                          )}
                        >
                          {relativeDayLabel(dayDiff)}
                        </span>
                        <span>·</span>
                        <span className="tnum">{row.isHere && diff === 0 ? 'Your time' : formatDiff(diff)}</span>
                        <span>·</span>
                        <span className="tnum">{formatOffset(z.offset)}</span>
                        {!/^GMT[+-]/.test(z.abbr) && <span className="hidden sm:inline">· {z.abbr}</span>}
                      </>
                    )}
                  </span>
                </span>
                {!editing && (
                  <span className="shrink-0 text-right">
                    <span className="tnum flex items-baseline justify-end gap-1 font-medium leading-none">
                      {night ? <Moon size={14} className="mr-0.5 self-center text-faint" aria-label="Night" /> : <Sun size={14} className="mr-0.5 self-center text-amber-500" aria-label="Day" />}
                      <span className="text-[34px] tracking-tight">{t.main}</span>
                      {t.suffix && <span className="text-[14px] text-muted">{t.suffix}</span>}
                    </span>
                    <span className="mt-1 block text-[13px] text-muted">{formatDateShort(z, settings.dateOrder)}</span>
                  </span>
                )}
              </button>
              {editing && (
                <>
                  <IconButton
                    label={fav ? `Remove ${row.name} from favorites` : `Add ${row.name} to favorites`}
                    onClick={() => toggleFavorite(row.ref, row.hours)}
                    disabled={row.unset}
                  >
                    <Star size={20} className={fav ? 'fill-amber-400 text-amber-500' : 'text-muted'} />
                  </IconButton>
                  <IconButton label={`Edit ${row.name}`} onClick={() => onOpen(row)}>
                    <Pencil size={18} className="text-muted" />
                  </IconButton>
                  <button
                    type="button"
                    aria-label={`Reorder ${row.name}. Use arrow keys to move.`}
                    className="flex h-11 w-9 cursor-grab items-center justify-center text-faint active:cursor-grabbing"
                    style={{ touchAction: 'none' }}
                    onPointerDown={(e) => startDrag(e, i)}
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowUp' && i > 0) {
                        e.preventDefault();
                        onMove(placeIndex(row), placeIndex(rows[i - 1]));
                      } else if (e.key === 'ArrowDown' && i < rows.length - 1) {
                        e.preventDefault();
                        onMove(placeIndex(row), placeIndex(rows[i + 1]));
                      }
                    }}
                  >
                    <GripVertical size={20} />
                  </button>
                </>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
