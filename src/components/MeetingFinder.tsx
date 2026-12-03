import { AlertCircle, ArrowRightLeft, CalendarPlus, CheckCircle2, Copy, MoonStar, SlidersHorizontal } from 'lucide-react';
import { Fragment, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { copyText } from '../lib/actions';
import { formatClock, formatDateLong, formatDateShort, weekdayName, weekdayShort } from '../lib/format';
import { FIT_LABELS, dayOverview, fitRuns, participantFit, suggestionFit, type DayOverview, type Fit, type FitRun } from '../lib/meeting';
import { describeParticipant, evaluateSlot, findMeetingTimes, type Participant, type Suggestion } from '../lib/planner';
import { buildShareUrl, formatConversionText, formatDuration } from '../lib/share';
import { MINUTE, addDays, dateOf, daysBetween, resolveWall, toZoned, weekdayOf } from '../lib/tz';
import type { Row } from '../lib/types';
import { useMediaQuery, useNow } from '../state/hooks';
import { navigate } from '../state/router';
import { setPlanner, setUi, toast, useApp } from '../state/store';
import { cityToken } from '../views/Converter';
import { ExportSheet } from './ExportSheet';
import { Sheet } from './Sheet';
import { Button, Card, Flag, Segmented, cx } from './ui';

const DURATIONS = [15, 30, 45, 60, 90, 120];
const DAYS = 7;
const STEP_MIN = 30;

const FIT_BG: Record<Fit, string> = { good: 'bg-good', fair: 'bg-fair', bad: 'bg-bad fit-stripes' };
const FIT_SOFT: Record<Fit, string> = {
  good: 'bg-good-soft text-good-text',
  fair: 'bg-fair-soft text-fair-text',
  bad: 'bg-bad-soft text-bad-text',
};
const FIT_BORDER: Record<Fit, string> = { good: 'border-l-good', fair: 'border-l-fair', bad: 'border-l-bad' };
const FIT_TEXT: Record<Fit, string> = { good: 'text-muted', fair: 'text-fair-text', bad: 'text-bad-text' };
const DAY_LABELS: Record<Fit, string> = {
  good: 'has times that work for everyone',
  fair: 'best times are early or late for some',
  bad: 'every time has someone asleep',
};

function FitIcon({ fit, size = 16, plain, className }: { fit: Fit; size?: number; plain?: boolean; className?: string }) {
  const Icon = fit === 'good' ? CheckCircle2 : fit === 'fair' ? AlertCircle : MoonStar;
  const color = plain ? '' : fit === 'good' ? 'text-ok' : fit === 'fair' ? 'text-amber-500' : 'text-danger';
  return <Icon size={size} className={cx('shrink-0', color, className)} aria-hidden />;
}

/**
 * "Find Meeting Time" sheet opened from the World Clock: rates every start
 * time of the next seven days for the cities in the active group, coloured
 * green (works for everyone), yellow (early or late for someone) or red
 * (someone would be asleep), and suggests the best times.
 */
export function MeetingFinder({
  open,
  onClose,
  rows,
  refTz,
  refName,
  groupName,
}: {
  open: boolean;
  onClose: () => void;
  /** The group's places, including the current location. */
  rows: Row[];
  refTz: string;
  refName: string;
  groupName: string;
}) {
  const settings = useApp((s) => s.settings);
  const planner = useApp((s) => s.planner);
  const [exporting, setExporting] = useState<number | null>(null);
  const refIndex = Math.max(0, rows.findIndex((r) => r.isHere || r.tz === refTz));
  const title = planner.title || 'Meeting';

  const text = (start: number) =>
    formatConversionText(
      rows.map((r) => ({ name: r.name, tz: r.tz })),
      start,
      { hour12: settings.hour12, dateOrder: settings.dateOrder, title, durationMin: planner.durationMin, refIndex },
    );
  const url = (start: number) =>
    buildShareUrl(window.location.origin, { utc: start, cities: rows.map(cityToken), refIndex, durationMin: planner.durationMin, title });

  return (
    <>
      <Sheet open={open} onClose={onClose} title="Find Meeting Time" wide>
        <FinderBody
          rows={rows}
          refTz={refTz}
          refName={refName}
          groupName={groupName}
          onCopy={async (start) => toast((await copyText(text(start))) ? 'Meeting details copied' : 'Copy failed')}
          onShare={setExporting}
          onConvert={(start) => {
            setUi({ converterUtc: start, lastEntry: null, shared: null });
            onClose();
            navigate('converter');
          }}
          onPlanner={() => {
            onClose();
            navigate('planner');
          }}
        />
      </Sheet>
      {exporting !== null && (
        <ExportSheet
          open
          onClose={() => setExporting(null)}
          title={title}
          text={text(exporting)}
          url={url(exporting)}
          event={{ title, description: planner.description, start: exporting, end: exporting + planner.durationMin * MINUTE }}
        />
      )}
    </>
  );
}

function FinderBody({
  rows,
  refTz,
  refName,
  groupName,
  onCopy,
  onShare,
  onConvert,
  onPlanner,
}: {
  rows: Row[];
  refTz: string;
  refName: string;
  groupName: string;
  onCopy: (start: number) => void;
  onShare: (start: number) => void;
  onConvert: (start: number) => void;
  onPlanner: () => void;
}) {
  const settings = useApp((s) => s.settings);
  const durationMin = useApp((s) => s.planner.durationMin);
  const now = useNow('minute');
  const wide = useMediaQuery('(min-width: 640px)');
  const [dayIndex, setDayIndex] = useState(0);
  const [picked, setPicked] = useState<number | null>(null);

  const quarter = Math.floor(now / (15 * MINUTE)) * 15 * MINUTE;
  const today = dateOf(toZoned(refTz, now));
  const todayKey = `${today.year}-${today.month}-${today.day}`;
  const signature = rows.map((r) => `${r.key}:${r.tz}:${JSON.stringify(r.hours)}`).join('|');

  const participants: Participant[] = useMemo(
    () => rows.map((r) => ({ id: r.key, name: r.name, tz: r.tz, hours: r.hours })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [signature],
  );
  const week = useMemo(
    () =>
      Array.from({ length: DAYS }, (_, i) =>
        dayOverview(participants, refTz, addDays(today, i), durationMin, { stepMin: STEP_MIN, now: quarter }),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [participants, refTz, todayKey, durationMin, quarter],
  );
  const day = week[Math.min(dayIndex, DAYS - 1)];
  const best = useMemo(
    () =>
      findMeetingTimes(participants, {
        startDate: day.date,
        days: 1,
        durationMin,
        excludeWeekends: false,
        referenceTz: refTz,
        notBefore: quarter,
        maxResults: 3,
      }).suggestions,
    [participants, day, durationMin, refTz, quarter],
  );

  if (participants.length < 2) {
    return (
      <p className="py-8 text-center text-[15px] text-muted">
        Add at least one more city to “{groupName}” to find a meeting time that works across time zones.
      </p>
    );
  }

  const selected =
    picked !== null && picked >= day.start && picked < day.end
      ? picked
      : (best[0]?.start ?? day.slots.find((s) => !s.past)?.start ?? day.start);
  const detail = evaluateSlot(participants, selected, durationMin);

  return (
    <div className="space-y-4">
      <p className="text-[14px] text-muted">
        {participants.length} places in <span className="font-semibold text-text">{groupName}</span>, coloured by each place’s preferred
        hours. Times are in {refName} (your time).
      </p>

      <Segmented
        label="Meeting duration"
        value={durationMin}
        onChange={(v) => {
          setPlanner({ durationMin: v });
          setPicked(null);
        }}
        options={DURATIONS.map((d) => ({ value: d, label: d < 60 ? `${d}m` : `${d / 60}h` }))}
      />

      <WeekStrip
        week={week}
        index={dayIndex}
        onSelect={(i) => {
          setDayIndex(i);
          setPicked(null);
        }}
      />

      <Card className="p-3">
        <div className="mb-2 flex items-baseline justify-between gap-2">
          <h3 className="truncate text-[15px] font-semibold">{formatDateLong({ ...day.date, weekday: weekdayOf(day.date) }, settings.dateOrder)}</h3>
          <span className="shrink-0 text-[12px] text-muted">{refName} time</span>
        </div>
        <DayGrid
          day={day}
          rows={rows}
          selected={selected}
          durationMin={durationMin}
          now={now}
          quarter={quarter}
          refTz={refTz}
          hour12={settings.hour12}
          wide={wide}
          onSelect={setPicked}
        />
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted">
          {(['good', 'fair', 'bad'] as Fit[]).map((f) => (
            <span key={f} className="flex items-center gap-1.5">
              <span className={cx('h-2.5 w-4 rounded-sm', FIT_BG[f])} aria-hidden />
              {FIT_LABELS[f]}
            </span>
          ))}
        </div>
        <p className="mt-1 text-[12px] text-muted">
          Each colour shows how a {formatDuration(durationMin)} meeting starting at that time works. Tap or drag the bars to pick a time.
        </p>
      </Card>

      <section>
        <h3 className="mb-2 px-1 text-[13px] font-semibold uppercase tracking-wide text-muted">
          Best times {dayIndex === 0 ? 'today' : `on ${formatDateShort(day.date, settings.dateOrder)}`}
        </h3>
        {best.length === 0 ? (
          <Card className="p-4 text-center text-[14px] text-muted">No start times left today. Pick another day above.</Card>
        ) : (
          <div className="grid grid-cols-3 gap-2" data-testid="best-times">
            {best.map((s, i) => (
              <BestTime key={s.start} s={s} rank={i} refTz={refTz} hour12={settings.hour12} active={s.start === selected} onSelect={setPicked} />
            ))}
          </div>
        )}
      </section>

      <SelectedTime
        s={detail}
        rows={rows}
        refTz={refTz}
        refName={refName}
        past={selected < quarter}
        onCopy={() => onCopy(selected)}
        onShare={() => onShare(selected)}
        onConvert={() => onConvert(selected)}
      />

      <div className="text-center">
        <Button variant="plain" onClick={onPlanner}>
          <SlidersHorizontal size={16} aria-hidden /> More options in Meeting Planner
        </Button>
        <p className="mt-1 text-[12px] text-muted">To change someone’s preferred hours, tap their city on the World Clock.</p>
      </div>
    </div>
  );
}

function WeekStrip({ week, index, onSelect }: { week: DayOverview[]; index: number; onSelect: (i: number) => void }) {
  const dateOrder = useApp((s) => s.settings.dateOrder);
  return (
    <div className="grid grid-cols-7 gap-1" role="radiogroup" aria-label="Day" data-testid="meeting-days">
      {week.map((d, i) => {
        const selected = i === index;
        const wd = weekdayOf(d.date);
        const name = i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : weekdayName(wd);
        return (
          <button
            key={`${d.date.month}-${d.date.day}`}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={`${name}, ${formatDateShort(d.date, dateOrder)}: ${d.best ? DAY_LABELS[d.best] : 'no times left'}`}
            data-fit={d.best ?? 'none'}
            onClick={() => onSelect(i)}
            className={cx(
              'flex min-h-[62px] min-w-0 flex-col items-center justify-center gap-1 rounded-xl text-center transition active:scale-[0.97]',
              selected ? 'bg-accent text-white' : 'bg-card text-text shadow-card',
            )}
          >
            <span className={cx('text-[10.5px] font-semibold uppercase tracking-wide', selected ? 'text-white/85' : 'text-muted')}>
              {i === 0 ? 'Today' : weekdayShort(wd)}
            </span>
            <span className="tnum text-[18px] font-semibold leading-none">{d.date.day}</span>
            <span
              className={cx('h-2 w-2 rounded-full', d.best ? FIT_BG[d.best] : 'bg-fill-strong', selected && 'ring-2 ring-white/90')}
              aria-hidden
            />
          </button>
        );
      })}
    </div>
  );
}

function Bar({ runs, n, className, testId }: { runs: FitRun[]; n: number; className: string; testId?: string }) {
  return (
    <div className={cx('relative overflow-hidden bg-fill', className)} data-testid={testId}>
      {runs.map((r) => (
        <div
          key={r.from}
          data-fit={r.fit}
          className={cx('absolute inset-y-0', FIT_BG[r.fit])}
          style={{ left: `${(r.from / n) * 100}%`, width: `${((r.to - r.from) / n) * 100}%` }}
        />
      ))}
    </div>
  );
}

const AXIS_H = 16;
const GAP_X = 8;
const GAP_Y = 6;

function DayGrid({
  day,
  rows,
  selected,
  durationMin,
  now,
  quarter,
  refTz,
  hour12,
  wide,
  onSelect,
}: {
  day: DayOverview;
  rows: Row[];
  selected: number;
  durationMin: number;
  now: number;
  quarter: number;
  refTz: string;
  hour12: boolean;
  wide: boolean;
  onSelect: (start: number) => void;
}) {
  const overlay = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const n = day.slots.length;
  const span = day.end - day.start;
  const pct = (t: number) => ((t - day.start) / span) * 100;
  const labelW = wide ? 136 : 96;

  const combined = fitRuns(day.slots.map((s) => s.fit));
  const perRow = rows.map((_, i) => fitRuns(day.slots.map((s) => s.fits[i])));
  const ticks = (wide ? [0, 3, 6, 9, 12, 15, 18, 21] : [0, 6, 12, 18]).map((h) => ({
    h,
    left: pct(resolveWall(refTz, { ...day.date, hour: h, minute: 0 }).utc),
  }));

  const index = Math.max(0, Math.min(n - 1, Math.floor((selected - day.start) / (STEP_MIN * MINUTE))));
  const slot = day.slots[index];
  const a = toZoned(refTz, selected);
  const b = toZoned(refTz, selected + durationMin * MINUTE);
  const valueText = `${formatClock(a.hour, a.minute, hour12)} to ${formatClock(b.hour, b.minute, hour12)}: ${FIT_LABELS[slot.fit]}`;
  const selLeft = pct(selected);
  const selWidth = Math.min((durationMin * MINUTE * 100) / span, 100 - selLeft);
  const pastPct = quarter > day.start ? Math.min(100, pct(quarter)) : 0;

  const pick = (clientX: number) => {
    const el = overlay.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const f = Math.min(0.99999, Math.max(0, (clientX - r.left) / r.width));
    onSelect(day.slots[Math.floor(f * n)].start);
  };

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const steps: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: -1, ArrowUp: 1, PageUp: -6, PageDown: 6 };
    let next: number;
    if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = n - 1;
    else if (e.key in steps) next = Math.max(0, Math.min(n - 1, index + steps[e.key]));
    else return;
    e.preventDefault();
    onSelect(day.slots[next].start);
  };

  return (
    <div className="relative select-none" data-testid="meeting-grid">
      <div className="grid items-center" style={{ gridTemplateColumns: `${labelW}px minmax(0, 1fr)`, columnGap: GAP_X, rowGap: GAP_Y }}>
        <span />
        <div className="relative text-[11px] text-muted" style={{ height: AXIS_H }} aria-hidden>
          {ticks.map((t, i) => (
            <span
              key={t.h}
              className="tnum absolute top-0 whitespace-nowrap"
              style={{ left: `${t.left}%`, transform: i === 0 ? undefined : 'translateX(-50%)' }}
            >
              {formatClock(t.h, 0, hour12, { compactMinutes: true })}
            </span>
          ))}
        </div>
        <span className="truncate text-[13px] font-semibold">Everyone</span>
        <Bar runs={combined} n={n} className="h-7 rounded-lg" testId="meeting-bar" />
        {rows.map((r, i) => (
          <Fragment key={r.key}>
            <span className="flex min-w-0 items-center gap-1.5 text-[12.5px]">
              <Flag cc={r.ref.cc} className="text-[14px]" />
              <span className="truncate">{r.name}</span>
            </span>
            <Bar runs={perRow[i]} n={n} className="h-2.5 rounded-full" />
          </Fragment>
        ))}
      </div>

      <div
        ref={overlay}
        role="slider"
        tabIndex={0}
        aria-label="Meeting start time"
        aria-valuemin={0}
        aria-valuemax={n - 1}
        aria-valuenow={index}
        aria-valuetext={valueText}
        className="absolute bottom-0 right-0 cursor-pointer rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-4 focus-visible:ring-offset-card"
        style={{ left: labelW + GAP_X, top: AXIS_H + GAP_Y, touchAction: 'pan-y' }}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          dragging.current = true;
          pick(e.clientX);
        }}
        onPointerMove={(e) => {
          if (dragging.current) pick(e.clientX);
        }}
        onPointerUp={() => {
          dragging.current = false;
        }}
        onPointerCancel={() => {
          dragging.current = false;
        }}
        onKeyDown={onKey}
      >
        {pastPct > 0 && (
          <div
            className="pointer-events-none absolute -inset-y-0.5 left-0 bg-card opacity-60"
            style={{ width: `${pastPct}%` }}
            title="Already passed"
          />
        )}
        {now >= day.start && now < day.end && (
          <div
            className="pointer-events-none absolute -inset-y-1 w-0.5 -translate-x-1/2 rounded-full bg-text"
            style={{ left: `${pct(now)}%` }}
            data-testid="meeting-now"
          />
        )}
        <div
          className="pointer-events-none absolute -inset-y-1.5 rounded-md border-2 border-text shadow-[0_0_0_2px_var(--card)]"
          style={{ left: `${selLeft}%`, width: `max(6px, ${selWidth}%)` }}
          data-testid="meeting-selection"
        />
      </div>
    </div>
  );
}

function BestTime({
  s,
  rank,
  refTz,
  hour12,
  active,
  onSelect,
}: {
  s: Suggestion;
  rank: number;
  refTz: string;
  hour12: boolean;
  active: boolean;
  onSelect: (start: number) => void;
}) {
  const fit = suggestionFit(s);
  const z = toZoned(refTz, s.start);
  const time = formatClock(z.hour, z.minute, hour12);
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={`${rank === 0 ? 'Best time' : `Option ${rank + 1}`}: ${time}, ${FIT_LABELS[fit]}`}
      data-fit={fit}
      onClick={() => onSelect(s.start)}
      className={cx(
        'flex min-h-14 min-w-0 flex-col items-start justify-center rounded-xl px-2.5 py-1.5 text-left transition active:scale-[0.97]',
        FIT_SOFT[fit],
        active && 'ring-2 ring-accent ring-offset-2 ring-offset-bg',
      )}
    >
      <span className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wide opacity-85">
        <FitIcon fit={fit} plain size={13} />
        {rank === 0 ? 'Best' : `Option ${rank + 1}`}
      </span>
      <span className="tnum truncate text-[16px] font-semibold">{time}</span>
    </button>
  );
}

function SelectedTime({
  s,
  rows,
  refTz,
  refName,
  past,
  onCopy,
  onShare,
  onConvert,
}: {
  s: Suggestion;
  rows: Row[];
  refTz: string;
  refName: string;
  past: boolean;
  onCopy: () => void;
  onShare: () => void;
  onConvert: () => void;
}) {
  const settings = useApp((st) => st.settings);
  const fit = suggestionFit(s);
  const a = toZoned(refTz, s.start);
  const b = toZoned(refTz, s.end);
  return (
    <Card className={cx('overflow-hidden border-l-4', FIT_BORDER[fit])} data-testid="meeting-detail" data-fit={fit}>
      <div className="border-b border-sep p-3">
        <div className="truncate text-[13px] text-muted">
          {formatDateShort(a, settings.dateOrder)} · {refName} time
        </div>
        <div className="mt-0.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
          <span className="tnum whitespace-nowrap text-[20px] font-semibold">
            {formatClock(a.hour, a.minute, settings.hour12)} – {formatClock(b.hour, b.minute, settings.hour12)}
          </span>
          <span className={cx('flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[12.5px] font-semibold', FIT_SOFT[fit])}>
            <FitIcon fit={fit} plain size={14} />
            {FIT_LABELS[fit]}
          </span>
        </div>
      </div>
      {past && <p className="px-3 pt-2 text-[12.5px] text-muted">This start time has already passed.</p>}
      <ul className="divide-y divide-sep px-3">
        {s.participants.map((e, i) => {
          const pf = participantFit(e.status);
          const row = rows[i];
          return (
            <li key={e.id} className="flex items-start gap-2.5 py-2" data-fit={pf}>
              <FitIcon fit={pf} size={18} className="mt-0.5" />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span className="font-medium">{e.name}</span>
                  <span className="tnum text-[14px]">
                    {formatClock(e.start.hour, e.start.minute, settings.hour12)} – {formatClock(e.end.hour, e.end.minute, settings.hour12)}
                  </span>
                  {daysBetween(a, e.start) !== 0 && <span className="text-[12.5px] text-muted">{weekdayName(e.start.weekday)}</span>}
                </div>
                {row && <div className={cx('text-[12.5px]', FIT_TEXT[pf])}>{describeParticipant(e, row.hours, settings.hour12)}</div>}
              </div>
            </li>
          );
        })}
      </ul>
      <div className="flex gap-1 border-t border-sep p-2">
        <Button size="sm" variant="plain" className="whitespace-nowrap px-2.5" aria-label="Calendar & share" onClick={onShare}>
          <CalendarPlus size={16} aria-hidden /> Share
        </Button>
        <Button size="sm" variant="plain" className="whitespace-nowrap px-2.5" onClick={onCopy}>
          <Copy size={16} aria-hidden /> Copy
        </Button>
        <Button size="sm" variant="plain" className="ml-auto whitespace-nowrap px-2.5" onClick={onConvert}>
          <ArrowRightLeft size={16} aria-hidden /> Open in converter
        </Button>
      </div>
    </Card>
  );
}
