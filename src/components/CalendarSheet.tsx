import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { isoDate, monthName, parseIsoDate, weekdayShort } from '../lib/format';
import { compareDates, daysInMonth, weekdayOf, type WallDate } from '../lib/tz';
import { Sheet } from './Sheet';
import { Button, IconButton, cx } from './ui';

/** Touch-friendly month calendar for picking any past or future date. */
export function CalendarSheet({
  open,
  onClose,
  value,
  today,
  onChange,
  weekStart,
  title = 'Choose Date',
}: {
  open: boolean;
  onClose: () => void;
  value: WallDate;
  today: WallDate;
  onChange: (d: WallDate) => void;
  weekStart: 0 | 1;
  title?: string;
}) {
  const [view, setView] = useState({ year: value.year, month: value.month });
  useEffect(() => {
    if (open) setView({ year: value.year, month: value.month });
  }, [open, value.year, value.month]);

  const shiftMonth = (n: number) => {
    const idx = view.year * 12 + (view.month - 1) + n;
    setView({ year: Math.floor(idx / 12), month: (idx % 12) + 1 });
  };

  const first = weekdayOf({ year: view.year, month: view.month, day: 1 });
  const lead = (first - weekStart + 7) % 7;
  const total = daysInMonth(view.year, view.month);
  const cells: (number | null)[] = [...Array(lead).fill(null), ...Array.from({ length: total }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const headers = Array.from({ length: 7 }, (_, i) => weekdayShort((i + weekStart) % 7));

  const pick = (d: WallDate) => {
    onChange(d);
    onClose();
  };

  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <div className="mb-3 flex items-center gap-1">
        <IconButton label="Previous year" onClick={() => shiftMonth(-12)}>
          <ChevronsLeft size={20} />
        </IconButton>
        <IconButton label="Previous month" onClick={() => shiftMonth(-1)}>
          <ChevronLeft size={22} />
        </IconButton>
        <div className="flex-1 text-center text-[17px] font-semibold" aria-live="polite">
          {monthName(view.month)} {view.year}
        </div>
        <IconButton label="Next month" onClick={() => shiftMonth(1)}>
          <ChevronRight size={22} />
        </IconButton>
        <IconButton label="Next year" onClick={() => shiftMonth(12)}>
          <ChevronsRight size={20} />
        </IconButton>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center" role="grid" aria-label={`${monthName(view.month)} ${view.year}`}>
        {headers.map((h) => (
          <div key={h} className="pb-1 text-[12px] font-semibold uppercase text-muted" role="columnheader">
            {h}
          </div>
        ))}
        {cells.map((day, i) => {
          if (!day) return <div key={`e${i}`} />;
          const d = { year: view.year, month: view.month, day };
          const isSel = compareDates(d, value) === 0;
          const isToday = compareDates(d, today) === 0;
          return (
            <button
              key={day}
              type="button"
              role="gridcell"
              aria-selected={isSel}
              aria-label={`${monthName(view.month)} ${day}, ${view.year}${isToday ? ' (today)' : ''}`}
              onClick={() => pick(d)}
              className={cx(
                'tnum mx-auto flex h-11 w-11 items-center justify-center rounded-full text-[17px] transition active:scale-95',
                isSel ? 'bg-accent font-semibold text-white' : isToday ? 'font-semibold text-accent' : 'hover:bg-fill',
              )}
            >
              {day}
            </button>
          );
        })}
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button variant="primary" onClick={() => pick(today)}>
          Today
        </Button>
        <label className="ml-auto flex items-center gap-2 text-sm text-muted">
          Go to
          <input
            type="date"
            value={isoDate(value)}
            min="1900-01-01"
            max="2200-12-31"
            onChange={(e) => {
              const d = parseIsoDate(e.target.value);
              if (d) pick(d);
            }}
            className="tnum min-h-10 rounded-lg bg-fill px-2 text-[15px] text-text outline-none"
            aria-label="Type a date"
          />
        </label>
      </div>
    </Sheet>
  );
}
