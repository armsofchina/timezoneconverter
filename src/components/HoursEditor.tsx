import { formatMinutes } from '../lib/format';
import { PRESET_LABELS, PRESET_WINDOWS, presetHours, type Hours, type HoursPreset } from '../lib/hours';
import { cx } from './ui';

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];

const toInput = (m: number) => (m >= 1440 ? '23:59' : `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
const fromInput = (v: string) => {
  const [h, m] = v.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  const mins = h * 60 + m;
  return mins === 23 * 60 + 59 ? 1440 : mins;
};

function TimeInput({ value, onChange, label }: { value: number; onChange: (m: number) => void; label: string }) {
  return (
    <input
      type="time"
      step={900}
      value={toInput(value)}
      aria-label={label}
      onChange={(e) => {
        const m = fromInput(e.target.value);
        if (m !== null) onChange(m);
      }}
      className="tnum min-h-10 w-[7.6rem] rounded-lg bg-fill px-2 text-[15px] outline-none"
    />
  );
}

/**
 * Preferred hours editor: presets (working hours, mornings, afternoons,
 * evenings), per-weekday custom hours and the "awake" range used to tell
 * early/late slots from sleeping hours.
 */
export function HoursEditor({ hours, onChange, hour12 }: { hours: Hours; onChange: (h: Hours) => void; hour12: boolean }) {
  const setPreset = (preset: HoursPreset) => {
    if (preset === 'custom') onChange({ ...hours, preset });
    else {
      const p = presetHours(preset, hours);
      // Keep which weekdays are enabled.
      p.days = p.days.map((d, i) => ({ ...d, on: hours.days[i].on }));
      onChange(p);
    }
  };

  const setDay = (i: number, patch: Partial<Hours['days'][number]>) => {
    const days = hours.days.map((d, j) => (j === i ? { ...d, ...patch } : d));
    const d = days[i];
    if (d.end <= d.start) return;
    onChange({ ...hours, days, preset: patch.on !== undefined && hours.preset !== 'custom' ? hours.preset : 'custom' });
  };

  return (
    <div className="space-y-4">
      <div>
        <h3 className="mb-2 text-[13px] font-semibold uppercase tracking-wide text-muted">Preferred availability</h3>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5" role="radiogroup" aria-label="Availability preset">
          {(Object.keys(PRESET_LABELS) as HoursPreset[]).map((p) => (
            <button
              key={p}
              type="button"
              role="radio"
              aria-checked={hours.preset === p}
              onClick={() => setPreset(p)}
              className={cx(
                'min-h-14 rounded-xl px-2 py-1.5 text-center text-sm font-medium transition',
                hours.preset === p ? 'bg-accent text-white' : 'bg-card text-text',
              )}
            >
              {PRESET_LABELS[p]}
              {p !== 'custom' && (
                <span className={cx('block text-[11px] font-normal', hours.preset === p ? 'text-white/80' : 'text-muted')}>
                  {formatMinutes(PRESET_WINDOWS[p].start, hour12).replace(':00', '')}–
                  {formatMinutes(PRESET_WINDOWS[p].end, hour12).replace(':00', '')}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      <div>
        <h3 className="mb-2 text-[13px] font-semibold uppercase tracking-wide text-muted">Hours by weekday</h3>
        <ul className="divide-y divide-sep rounded-2xl bg-card px-3">
          {DAY_ORDER.map((i) => {
            const d = hours.days[i];
            return (
              <li key={i} className="flex min-h-12 flex-wrap items-center gap-2 py-1.5">
                <label className="flex w-[3.75rem] items-center gap-2">
                  <input
                    type="checkbox"
                    checked={d.on}
                    onChange={(e) => setDay(i, { on: e.target.checked })}
                    className="h-5 w-5 accent-[var(--accent)]"
                  />
                  <span className="font-medium">{DAY_NAMES[i]}</span>
                </label>
                {d.on ? (
                  <span className="ml-auto flex items-center gap-0.5">
                    <TimeInput value={d.start} label={`${DAY_NAMES[i]} start`} onChange={(m) => setDay(i, { start: m })} />
                    <span className="text-muted">–</span>
                    <TimeInput value={d.end} label={`${DAY_NAMES[i]} end`} onChange={(m) => setDay(i, { end: m })} />
                  </span>
                ) : (
                  <span className="ml-auto text-sm text-muted">Not available</span>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      <div>
        <h3 className="mb-1 text-[13px] font-semibold uppercase tracking-wide text-muted">Awake hours</h3>
        <p className="mb-2 text-[13px] text-muted">
          Outside preferred hours but inside this range counts as early morning or evening (yellow); everything else is sleeping
          time (gray).
        </p>
        <div className="flex items-center justify-between gap-2 rounded-2xl bg-card px-3 py-2">
          <span>From</span>
          <TimeInput value={hours.wakeStart} label="Wake up time" onChange={(m) => m < hours.wakeEnd && onChange({ ...hours, wakeStart: m })} />
          <span>to</span>
          <TimeInput value={hours.wakeEnd} label="Bed time" onChange={(m) => m > hours.wakeStart && onChange({ ...hours, wakeEnd: m })} />
        </div>
      </div>
    </div>
  );
}
