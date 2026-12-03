import { AlertCircle, ArrowRightLeft, CalendarDays, CalendarPlus, CheckCircle2, Copy, MoonStar, Users } from 'lucide-react';
import { useMemo, useState } from 'react';
import { CalendarSheet } from '../components/CalendarSheet';
import { ExportSheet } from '../components/ExportSheet';
import { GroupBar } from '../components/GroupBar';
import { PageHeader } from '../components/PageHeader';
import { PlaceSheet } from '../components/PlaceSheet';
import { Badge, Button, Card, Flag, Segmented, Toggle, cx } from '../components/ui';
import { copyText } from '../lib/actions';
import { formatClock, formatDateShort, formatMinutes, formatOffset, weekdayName } from '../lib/format';
import { PRESET_LABELS, summarizeHours, type Hours } from '../lib/hours';
import { describeParticipant, findMeetingTimes, type Suggestion } from '../lib/planner';
import { activeRows } from '../lib/rows';
import { buildShareUrl, formatConversionText, formatDuration } from '../lib/share';
import { MINUTE, dateOf, daysBetween, toZoned, type WallDate } from '../lib/tz';
import type { Row } from '../lib/types';
import { useActiveGroup, useHere, useNow, useRows } from '../state/hooks';
import { navigate } from '../state/router';
import { setPlanner, setUi, toast, useApp } from '../state/store';
import { cityToken } from './Converter';

const DURATIONS = [15, 30, 45, 60, 90, 120];

function summarizeHoursText(hours: Hours, hour12: boolean): string {
  const summary = summarizeHours(hours, (m) => formatMinutes(m, hour12).replace(':00', ''));
  return hours.preset === 'custom' || hours.preset === 'standard' ? summary : `${PRESET_LABELS[hours.preset]} · ${summary}`;
}
const RANGES = [
  { value: 1, label: '1 day' },
  { value: 3, label: '3 days' },
  { value: 7, label: '1 week' },
  { value: 14, label: '2 weeks' },
  { value: 28, label: '4 weeks' },
];

export function PlannerView() {
  const settings = useApp((s) => s.settings);
  const planner = useApp((s) => s.planner);
  const group = useActiveGroup();
  const allRows = activeRows(useRows());
  const here = useHere();
  const now = useNow('minute');
  const [startDate, setStartDate] = useState<WallDate | null>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [editRow, setEditRow] = useState<Row | null>(null);
  const [exporting, setExporting] = useState<Suggestion | null>(null);
  const [showAll, setShowAll] = useState(false);

  const today = dateOf(toZoned(here.tz, now));
  const start = startDate ?? today;
  const participants = allRows.filter((r) => !planner.excluded.includes(r.key));
  const refRow = participants.find((r) => r.isHere) ?? participants[0];
  const refTz = refRow?.tz ?? here.tz;
  const quarter = Math.floor(now / (15 * MINUTE)) * 15 * MINUTE;

  const result = useMemo(
    () =>
      findMeetingTimes(
        participants.map((r) => ({ id: r.key, name: r.name, tz: r.tz, hours: r.hours })),
        {
          startDate: start,
          days: planner.days,
          durationMin: planner.durationMin,
          excludeWeekends: planner.excludeWeekends,
          referenceTz: refTz,
          notBefore: quarter,
          maxResults: 20,
        },
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [participants.map((p) => `${p.key}:${p.tz}:${JSON.stringify(p.hours)}`).join('|'), start.year, start.month, start.day, planner.days, planner.durationMin, planner.excludeWeekends, refTz, quarter],
  );

  const toggleParticipant = (key: string) => {
    const excluded = planner.excluded.includes(key) ? planner.excluded.filter((k) => k !== key) : [...planner.excluded, key];
    setPlanner({ excluded });
  };

  const meetingText = (s: Suggestion) =>
    formatConversionText(
      participants.map((r) => ({ name: r.name, tz: r.tz })),
      s.start,
      {
        hour12: settings.hour12,
        dateOrder: settings.dateOrder,
        title: planner.title || 'Meeting',
        durationMin: planner.durationMin,
        refIndex: refRow ? participants.indexOf(refRow) : 0,
      },
    );
  const meetingUrl = (s: Suggestion) =>
    buildShareUrl(window.location.origin, {
      utc: s.start,
      cities: participants.map(cityToken),
      refIndex: refRow ? participants.indexOf(refRow) : 0,
      durationMin: planner.durationMin,
      title: planner.title || 'Meeting',
    });

  const shown = showAll ? result.suggestions : result.suggestions.slice(0, 8);

  return (
    <div>
      <PageHeader title="Meeting Planner" />
      <GroupBar className="mb-2" />

      <div className="lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-5">
        <div className="min-w-0 space-y-3">
          <Card className="p-3">
            <input
              value={planner.title}
              onChange={(e) => setPlanner({ title: e.target.value })}
              placeholder="Meeting title"
              aria-label="Meeting title"
              maxLength={120}
              className="min-h-11 w-full rounded-xl bg-fill px-3 text-[16px] font-medium outline-none placeholder:text-faint"
            />
            <textarea
              value={planner.description}
              onChange={(e) => setPlanner({ description: e.target.value })}
              placeholder="Description or agenda (optional)"
              aria-label="Meeting description"
              rows={2}
              maxLength={2000}
              className="mt-2 w-full resize-y rounded-xl bg-fill px-3 py-2 text-[15px] outline-none placeholder:text-faint"
            />
            <h3 className="mb-1.5 mt-3 text-[13px] font-semibold uppercase tracking-wide text-muted">Duration</h3>
            <Segmented
              label="Meeting duration"
              value={planner.durationMin}
              onChange={(v) => setPlanner({ durationMin: v })}
              options={DURATIONS.map((d) => ({ value: d, label: d < 60 ? `${d}m` : `${d / 60}h` }))}
            />
            <h3 className="mb-1.5 mt-3 text-[13px] font-semibold uppercase tracking-wide text-muted">Search dates</h3>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setCalendarOpen(true)}
                className="flex min-h-11 items-center gap-2 rounded-xl bg-fill px-3 text-[15px] font-medium"
              >
                <CalendarDays size={17} className="text-accent" aria-hidden />
                From {formatDateShort(start, settings.dateOrder)}
              </button>
              <select
                value={planner.days}
                onChange={(e) => setPlanner({ days: Number(e.target.value) })}
                aria-label="Search range"
                className="min-h-11 rounded-xl bg-fill px-3 text-[15px] font-medium outline-none"
              >
                {RANGES.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
            <Toggle
              checked={planner.excludeWeekends}
              onChange={(v) => setPlanner({ excludeWeekends: v })}
              label="Exclude weekends"
              description="Skip times that fall on a Saturday or Sunday for anyone"
            />
          </Card>

          <Card className="p-3">
            <div className="mb-1 flex items-center gap-2">
              <Users size={17} className="text-muted" aria-hidden />
              <h3 className="flex-1 text-[13px] font-semibold uppercase tracking-wide text-muted">
                Participants ({participants.length}/{allRows.length})
              </h3>
            </div>
            <ul className="divide-y divide-sep">
              {allRows.map((r) => {
                const z = toZoned(r.tz, now);
                const included = !planner.excluded.includes(r.key);
                return (
                  <li key={r.key} className="flex min-h-14 items-center gap-2.5 py-1.5">
                    <input
                      type="checkbox"
                      checked={included}
                      onChange={() => toggleParticipant(r.key)}
                      aria-label={`Include ${r.name}`}
                      className="h-5 w-5 shrink-0 accent-[var(--accent)]"
                    />
                    <Flag cc={r.ref.cc} className="text-xl" />
                    <button type="button" className={cx('min-w-0 flex-1 text-left', !included && 'opacity-50')} onClick={() => setEditRow(r)}>
                      <span className="block truncate font-medium">{r.name}</span>
                      <span className="block truncate text-[12.5px] text-muted">
                        {summarizeHoursText(r.hours, settings.hour12)} · now {formatClock(z.hour, z.minute, settings.hour12)}
                      </span>
                    </button>
                    <Button size="sm" variant="plain" onClick={() => setEditRow(r)}>
                      Hours
                    </Button>
                  </li>
                );
              })}
            </ul>
            <p className="mt-2 text-[12.5px] text-muted">
              Tap a participant to set preferred availability (working hours, mornings, afternoons, evenings or custom hours per weekday).
            </p>
          </Card>
        </div>

        <div className="mt-5 min-w-0 lg:mt-0">
          <h2 className="mb-2 px-1 text-[13px] font-semibold uppercase tracking-wide text-muted">Suggested times</h2>
          {participants.length < 2 ? (
            <Card className="p-5 text-center text-muted">Select at least two participants to find meeting times.</Card>
          ) : result.suggestions.length === 0 ? (
            <Card className="p-5 text-center text-muted">
              No candidate times in this range{planner.excludeWeekends ? ' on weekdays' : ''}. Try a longer range or include weekends.
            </Card>
          ) : (
            <>
              <SummaryBanner perfect={result.perfectCount} available={result.availableCount} />
              <ul className="space-y-3" data-testid="suggestions">
                {shown.map((s, i) => (
                  <SuggestionCard
                    key={s.start}
                    s={s}
                    rank={i + 1}
                    refTz={refTz}
                    refName={refRow?.name ?? here.name}
                    rows={participants}
                    onExport={() => setExporting(s)}
                    onCopy={async () => toast((await copyText(meetingText(s))) ? 'Meeting details copied' : 'Copy failed')}
                    onConvert={() => {
                      setUi({ converterUtc: s.start, lastEntry: null, shared: null });
                      navigate('converter');
                    }}
                  />
                ))}
              </ul>
              {result.suggestions.length > shown.length && (
                <Button className="mt-3 w-full" onClick={() => setShowAll(true)}>
                  Show {result.suggestions.length - shown.length} more
                </Button>
              )}
              <p className="mt-3 px-1 text-[12px] text-muted">
                Ranked by whether everyone is available, how much of the meeting falls in preferred hours, how early or late it is for anyone,
                and how evenly the inconvenience is shared. Times shown in {refRow?.name ?? here.name} ({formatOffset(toZoned(refTz, now).offset)}).
              </p>
            </>
          )}
        </div>
      </div>

      <CalendarSheet
        open={calendarOpen}
        onClose={() => setCalendarOpen(false)}
        value={start}
        today={today}
        onChange={(d) => setStartDate(d)}
        weekStart={settings.weekStart}
        title="Search From"
      />
      <PlaceSheet row={editRow ? (allRows.find((r) => r.key === editRow.key) ?? null) : null} groupId={group.id} onClose={() => setEditRow(null)} />
      {exporting && (
        <ExportSheet
          open
          onClose={() => setExporting(null)}
          title={planner.title || 'Meeting'}
          text={meetingText(exporting)}
          url={meetingUrl(exporting)}
          event={{ title: planner.title || 'Meeting', description: planner.description, start: exporting.start, end: exporting.end }}
        />
      )}
    </div>
  );
}

function SummaryBanner({ perfect, available }: { perfect: number; available: number }) {
  if (perfect > 0) {
    return (
      <div className="mb-3 flex items-center gap-2 rounded-2xl bg-work p-3 text-[14px] text-work-text">
        <CheckCircle2 size={18} aria-hidden />
        <span>
          <b>{perfect}</b> time {perfect === 1 ? 'window works' : 'windows work'} for everyone within preferred hours.
        </span>
      </div>
    );
  }
  return (
    <div className="mb-3 flex gap-2 rounded-2xl bg-warn-bg p-3 text-[14px] text-warn-text" data-testid="no-overlap">
      <AlertCircle size={18} className="mt-0.5 shrink-0" aria-hidden />
      <span>
        <b>No perfect overlap.</b>{' '}
        {available > 0
          ? 'These are the best compromises: nobody has to join during sleeping hours, but some participants are early or late (explained below).'
          : 'No time keeps everyone within waking hours. These options minimise and share the inconvenience; conflicts are explained below.'}
      </span>
    </div>
  );
}

function SuggestionCard({
  s,
  rank,
  refTz,
  refName,
  rows,
  onExport,
  onCopy,
  onConvert,
}: {
  s: Suggestion;
  rank: number;
  refTz: string;
  refName: string;
  rows: Row[];
  onExport: () => void;
  onCopy: () => void;
  onConvert: () => void;
}) {
  const settings = useApp((st) => st.settings);
  const a = toZoned(refTz, s.start);
  const b = toZoned(refTz, s.end);
  const label = s.allIdeal ? 'Perfect' : s.allAvailable ? 'Good compromise' : 'Compromise';
  return (
    <li className="fade-in overflow-hidden rounded-2xl bg-card shadow-card" data-testid="suggestion">
      <div className="flex items-start gap-3 border-b border-sep p-3">
        <div className="tnum flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-fill text-[14px] font-semibold text-muted">{rank}</div>
        <div className="min-w-0 flex-1">
          <div className="text-[16px] font-semibold">{formatDateShort(a, settings.dateOrder)}</div>
          <div className="tnum text-[15px]">
            <span className="whitespace-nowrap">
              {formatClock(a.hour, a.minute, settings.hour12)} – {formatClock(b.hour, b.minute, settings.hour12)}
            </span>{' '}
            <span className="whitespace-nowrap text-[13px] text-muted">{refName} time</span>
          </div>
          {s.alsoOn.length > 0 && (
            <div className="text-[12.5px] text-muted">
              Same time also works {s.alsoOn.slice(0, 4).map((t) => formatDateShort(toZoned(refTz, t), settings.dateOrder)).join(', ')}
              {s.alsoOn.length > 4 ? ` and ${s.alsoOn.length - 4} more` : ''}
            </div>
          )}
          {s.flexibleUntil && (
            <div className="text-[12.5px] text-muted">
              Any start until {formatClock(toZoned(refTz, s.flexibleUntil).hour, toZoned(refTz, s.flexibleUntil).minute, settings.hour12)} also
              works
            </div>
          )}
        </div>
        <div className="flex flex-col items-end gap-1">
          <Badge tone={s.allIdeal ? 'ok' : s.allAvailable ? 'warn' : 'neutral'}>{label}</Badge>
          <span className="tnum text-[12px] text-muted" title="100 = everyone inside preferred hours">
            Score {s.score}
          </span>
        </div>
      </div>
      <ul className="divide-y divide-sep px-3">
        {s.participants.map((e) => {
          const row = rows.find((r) => r.key === e.id);
          const dayDiff = daysBetween(a, e.start);
          return (
            <li key={e.id} className="flex items-start gap-2.5 py-2">
              {e.status === 'ideal' ? (
                <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-ok" aria-label="Within preferred hours" />
              ) : e.status === 'acceptable' ? (
                <AlertCircle size={18} className="mt-0.5 shrink-0 text-amber-500" aria-label="Early or late" />
              ) : (
                <MoonStar size={18} className="mt-0.5 shrink-0 text-danger" aria-label="Sleeping hours" />
              )}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span className="font-medium">{e.name}</span>
                  <span className="tnum text-[14px]">
                    {formatClock(e.start.hour, e.start.minute, settings.hour12)} – {formatClock(e.end.hour, e.end.minute, settings.hour12)}
                  </span>
                  {dayDiff !== 0 && <span className="text-[12.5px] text-muted">{weekdayName(e.start.weekday)}</span>}
                </div>
                {e.status !== 'ideal' && row && (
                  <div className="text-[12.5px] text-muted">{describeParticipant(e, row.hours, settings.hour12)}</div>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <div className="flex gap-1 border-t border-sep p-2">
        <Button size="sm" variant="plain" className="whitespace-nowrap px-2.5" aria-label="Calendar & share" onClick={onExport}>
          <CalendarPlus size={16} aria-hidden /> <span className="sm:hidden">Share</span>
          <span className="hidden sm:inline">Calendar & share</span>
        </Button>
        <Button size="sm" variant="plain" className="whitespace-nowrap px-2.5" onClick={onCopy}>
          <Copy size={16} aria-hidden /> Copy
        </Button>
        <Button size="sm" variant="plain" className="ml-auto whitespace-nowrap px-2.5" onClick={onConvert}>
          <ArrowRightLeft size={16} aria-hidden /> Open in converter
        </Button>
      </div>
      <span className="sr-only">Duration {formatDuration(Math.round((s.end - s.start) / MINUTE))}</span>
    </li>
  );
}
