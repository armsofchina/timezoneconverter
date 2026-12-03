import { Crosshair, Home, LocateFixed } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { formatClock, formatDateShort, formatOffset, weekdayShort, type DateOrder } from '../lib/format';
import { classify, type SlotKind } from '../lib/hours';
import { MINUTE, addDays, startOfDay, toZoned, type WallDate } from '../lib/tz';
import type { Row } from '../lib/types';
import { useMediaQuery } from '../state/hooks';
import { Flag, cx } from './ui';

interface Cell {
  kind: SlotKind;
  midnight: boolean;
  top: string;
  bottom: string;
  title: string;
}

const KIND_CLASS: Record<SlotKind, string> = {
  work: 'bg-work text-work-text',
  awake: 'bg-awake text-awake-text',
  sleep: 'bg-sleep text-sleep-text',
};
const KIND_LABEL: Record<SlotKind, string> = { work: 'preferred hours', awake: 'early or evening', sleep: 'sleeping hours' };

/**
 * Horizontally scrollable 24-hour planner. Rows are cities, columns are hours
 * (or half hours) of the reference city's day. City names stay frozen on the
 * left. Tap a cell to pick that time, or drag along the time ruler (or with a
 * mouse anywhere on the grid) to scrub; swiping the grid scrolls it.
 */
export function Timeline({
  rows,
  refTz,
  refKey,
  date,
  selected,
  now,
  step,
  hour12,
  dateOrder,
  durationMin,
  onSelect,
  onRowClick,
}: {
  rows: Row[];
  refTz: string;
  refKey?: string;
  date: WallDate;
  selected: number;
  now: number;
  step: 30 | 60;
  hour12: boolean;
  dateOrder: DateOrder;
  durationMin?: number;
  onSelect: (utc: number) => void;
  onRowClick?: (row: Row) => void;
}) {
  const wide = useMediaQuery('(min-width: 640px)');
  const LABEL_W = wide ? 196 : 136;
  const CELL_W = step === 60 ? (wide ? 56 : 46) : wide ? 38 : 34;
  const ROW_H = 50;
  const stepMs = step * MINUTE;

  const scroller = useRef<HTMLDivElement>(null);
  const scrubbing = useRef(false);
  const internal = useRef(false);
  const press = useRef<{ x: number; y: number; id: number; type: string; moved: boolean } | null>(null);

  const dayStart = useMemo(() => startOfDay(refTz, date), [refTz, date]);
  const dayEnd = useMemo(() => startOfDay(refTz, addDays(date, 1)), [refTz, date]);
  const cols = Math.max(1, Math.ceil((dayEnd - dayStart) / stepMs));
  const gridW = cols * CELL_W;

  const header = useMemo(() => {
    return Array.from({ length: cols }, (_, i) => {
      const z = toZoned(refTz, dayStart + i * stepMs);
      return { z, full: z.minute === 0 };
    });
  }, [refTz, dayStart, cols, stepMs]);

  const grid: Cell[][] = useMemo(
    () =>
      rows.map((row) =>
        Array.from({ length: cols }, (_, i) => {
          const t = dayStart + i * stepMs;
          const z = toZoned(row.tz, t);
          const zEnd = toZoned(row.tz, t + stepMs - 1);
          const midnight = (z.hour === 0 && z.minute === 0) || z.day !== zEnd.day;
          const kind = classify(row.hours, z.weekday, z.hour * 60 + z.minute);
          let top: string;
          let bottom: string;
          if (midnight) {
            const d = z.day !== zEnd.day ? zEnd : z;
            top = weekdayShort(d.weekday);
            bottom = dateOrder === 'dmy' ? `${d.day}/${d.month}` : `${d.month}/${d.day}`;
          } else if (hour12) {
            const h = z.hour % 12 === 0 ? 12 : z.hour % 12;
            top = z.minute ? `${h}:${String(z.minute).padStart(2, '0')}` : String(h);
            bottom = z.hour < 12 ? 'am' : 'pm';
          } else {
            top = String(z.hour).padStart(2, '0');
            bottom = z.minute ? `:${String(z.minute).padStart(2, '0')}` : '';
          }
          const title = `${row.name}: ${formatClock(z.hour, z.minute, hour12)}, ${formatDateShort(z, dateOrder)} — ${KIND_LABEL[kind]}`;
          return { kind, midnight, top, bottom, title };
        }),
      ),
    [rows, cols, dayStart, stepMs, hour12, dateOrder],
  );

  const xOf = (utc: number) => ((utc - dayStart) / stepMs) * CELL_W;
  const timeAt = (clientX: number, snapMin: number) => {
    const el = scroller.current!;
    const rect = el.getBoundingClientRect();
    const x = clientX - rect.left + el.scrollLeft - LABEL_W;
    const raw = dayStart + (Math.max(0, Math.min(gridW - 1, x)) / CELL_W) * stepMs;
    const snap = snapMin * MINUTE;
    return Math.min(dayEnd - snap, Math.max(dayStart, dayStart + Math.floor((raw - dayStart) / snap) * snap));
  };

  // Keep the selection in view when it changes from outside the timeline.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (internal.current) {
      internal.current = false;
      return;
    }
    const x = xOf(selected);
    const visibleW = el.clientWidth - LABEL_W;
    if (x < el.scrollLeft + CELL_W / 2 || x > el.scrollLeft + visibleW - CELL_W) {
      el.scrollTo({ left: Math.max(0, x - visibleW / 2 + CELL_W / 2), behavior: 'auto' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, dayStart, step, LABEL_W]);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const x = xOf(selected);
    el.scrollLeft = Math.max(0, x - (el.clientWidth - LABEL_W) / 2);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const select = (utc: number) => {
    internal.current = true;
    onSelect(utc);
  };

  const autoScroll = (clientX: number) => {
    const el = scroller.current!;
    const rect = el.getBoundingClientRect();
    if (clientX > rect.right - 32) el.scrollLeft += 12;
    else if (clientX < rect.left + LABEL_W + 24) el.scrollLeft -= 12;
  };

  // ---- ruler: drag to scrub (touch-action: none)
  const onRulerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    scrubbing.current = true;
    select(timeAt(e.clientX, 15));
  };
  const onRulerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!scrubbing.current) return;
    autoScroll(e.clientX);
    select(timeAt(e.clientX, 15));
  };
  const onRulerUp = () => {
    scrubbing.current = false;
  };

  // ---- grid: tap to select, mouse-drag to scrub, touch-swipe scrolls natively
  const onGridDown = (e: PointerEvent<HTMLDivElement>) => {
    press.current = { x: e.clientX, y: e.clientY, id: e.pointerId, type: e.pointerType, moved: false };
    if (e.pointerType === 'mouse' && e.button === 0) e.currentTarget.setPointerCapture(e.pointerId);
  };
  const onGridMove = (e: PointerEvent<HTMLDivElement>) => {
    const p = press.current;
    if (!p || p.id !== e.pointerId) return;
    if (Math.abs(e.clientX - p.x) > 8 || Math.abs(e.clientY - p.y) > 8) p.moved = true;
    if (p.type === 'mouse' && p.moved && e.buttons === 1) {
      autoScroll(e.clientX);
      select(timeAt(e.clientX, 15));
    }
  };
  const onGridUp = (e: PointerEvent<HTMLDivElement>) => {
    const p = press.current;
    press.current = null;
    if (!p || p.id !== e.pointerId || p.moved) return;
    select(timeAt(e.clientX, step));
  };

  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    let next: number | null = null;
    if (e.key === 'ArrowRight') next = selected + (e.shiftKey ? 60 : 15) * MINUTE;
    else if (e.key === 'ArrowLeft') next = selected - (e.shiftKey ? 60 : 15) * MINUTE;
    else if (e.key === 'Home') next = dayStart;
    else if (e.key === 'End') next = dayEnd - stepMs;
    if (next !== null) {
      e.preventDefault();
      onSelect(next);
    }
  };

  const selX = xOf(selected);
  const selW = Math.max(3, ((durationMin ?? step) / step) * CELL_W);
  const showSel = selected >= dayStart - (durationMin ?? step) * MINUTE && selected < dayEnd;
  const showNow = now >= dayStart && now < dayEnd;
  const refZ = toZoned(refTz, dayStart);
  const selZ = toZoned(refTz, selected);

  return (
    <div className="relative min-w-0">
      <div
        ref={scroller}
        className="timeline-scroll relative rounded-2xl bg-card shadow-card focus-visible:outline-2"
        tabIndex={0}
        role="group"
        aria-label={`24-hour timeline for ${formatDateShort(refZ, dateOrder, true)}. Selected ${formatClock(selZ.hour, selZ.minute, hour12)}. Use left and right arrow keys to change the time.`}
        onKeyDown={onKey}
      >
        <div className="relative" style={{ width: LABEL_W + gridW }}>
          {/* Header / ruler */}
          <div className="flex border-b border-sep" style={{ height: 40 }}>
            <div
              className="sticky left-0 z-30 flex shrink-0 items-center border-r border-sep bg-card px-3 text-[13px] font-semibold"
              style={{ width: LABEL_W }}
            >
              <span className="truncate">{formatDateShort(refZ, dateOrder)}</span>
            </div>
            <div
              className="relative flex cursor-ew-resize select-none"
              style={{ width: gridW, touchAction: 'none' }}
              onPointerDown={onRulerDown}
              onPointerMove={onRulerMove}
              onPointerUp={onRulerUp}
              onPointerCancel={onRulerUp}
              aria-hidden
              data-testid="timeline-ruler"
            >
              {header.map(({ z, full }, i) => (
                <div
                  key={i}
                  className={cx('tnum flex shrink-0 items-end justify-center pb-1.5 text-[11px] text-muted', full && 'font-semibold')}
                  style={{ width: CELL_W }}
                >
                  {full ? (hour12 ? formatClock(z.hour, 0, true, { compactMinutes: true }).replace(' ', '').toLowerCase() : `${String(z.hour).padStart(2, '0')}`) : '·'}
                </div>
              ))}
            </div>
          </div>

          {/* Rows */}
          <div
            onPointerDown={onGridDown}
            onPointerMove={onGridMove}
            onPointerUp={onGridUp}
            onPointerCancel={() => (press.current = null)}
            className="select-none"
          >
            {rows.map((row, r) => {
              const z = toZoned(row.tz, selected);
              return (
                <div key={row.key} className="flex" style={{ height: ROW_H }}>
                  <button
                    type="button"
                    className="sticky left-0 z-30 flex shrink-0 items-center gap-2 border-r border-b border-sep bg-card px-2.5 text-left active:bg-card-2"
                    style={{ width: LABEL_W }}
                    onPointerDown={(e) => e.stopPropagation()}
                    onPointerUp={(e) => e.stopPropagation()}
                    onClick={() => onRowClick?.(row)}
                    title={`Edit hours for ${row.name}`}
                  >
                    <Flag cc={row.ref.cc} className="text-lg" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1 text-[13px] font-semibold leading-tight">
                        <span className="truncate">{row.name}</span>
                        {row.isHere && <LocateFixed size={11} className="shrink-0 text-accent" aria-label="Current location" />}
                        {row.isHome && !row.isHere && <Home size={11} className="shrink-0 text-accent" aria-label="Home" />}
                        {refKey === row.key && !row.isHere && <Crosshair size={11} className="shrink-0 text-accent" aria-label="Reference" />}
                      </span>
                      <span className="tnum block truncate text-[11px] leading-tight text-muted">
                        {formatClock(z.hour, z.minute, hour12)}
                        <span className="hidden sm:inline"> · {formatOffset(z.offset)}</span>
                      </span>
                    </span>
                  </button>
                  {grid[r].map((c, i) => (
                    <div
                      key={i}
                      title={c.title}
                      className={cx(
                        'tnum flex shrink-0 flex-col items-center justify-center border-b border-r border-card leading-none',
                        KIND_CLASS[c.kind],
                        c.midnight && 'border-l-2 border-l-accent',
                      )}
                      style={{ width: CELL_W }}
                    >
                      <span className={cx('text-[13px] font-semibold', c.midnight && 'text-[11px] uppercase')}>{c.top}</span>
                      {c.bottom && <span className="mt-0.5 text-[10px] opacity-75">{c.bottom}</span>}
                    </div>
                  ))}
                </div>
              );
            })}
          </div>

          {/* Overlays */}
          {showNow && (
            <div
              className="pointer-events-none absolute bottom-0 top-0 z-10 w-0.5 bg-now"
              style={{ left: LABEL_W + xOf(now) - 1 }}
              aria-hidden
              data-testid="timeline-now"
            >
              <span className="absolute -left-[3px] top-[30px] h-2 w-2 rounded-full bg-now" />
            </div>
          )}
          {showSel && (
            <div
              className="pointer-events-none absolute bottom-0 top-0 z-20 rounded-md border-2 border-accent bg-accent/10"
              style={{ left: LABEL_W + selX, width: selW }}
              aria-hidden
              data-testid="timeline-selection"
            >
              <span className="absolute -top-px left-1/2 h-1.5 w-6 -translate-x-1/2 rounded-b-full bg-accent" />
            </div>
          )}
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 px-1 text-[12px] text-muted">
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-sm bg-work" /> Preferred hours
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-sm bg-awake" /> Early / evening
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded-sm bg-sleep" /> Sleeping
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-0.5 bg-now" /> Now
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-0.5 bg-accent" /> Midnight
        </span>
        <span className="ml-auto hidden sm:inline">Drag the time ruler or tap a slot · tap a city to edit its hours</span>
      </div>
    </div>
  );
}
