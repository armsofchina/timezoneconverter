import { Crosshair, Home, LocateFixed, Star, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { refSubtitle } from '../lib/cities';
import { describeDiffFrom, formatDateShort, formatOffset, formatTime, zoneLabel } from '../lib/format';
import { offsetAt, nextTransition, toZoned, observesDst } from '../lib/tz';
import type { Row } from '../lib/types';
import { useCityDb, useHere, useNow } from '../state/hooks';
import { isFavorite, removePlace, setRowHours, setSettings, toggleFavorite, toast, updatePlace, useApp } from '../state/store';
import { HoursEditor } from './HoursEditor';
import { Sheet } from './Sheet';
import { Button, Flag } from './ui';

/** Details and settings for one row: label, working hours, favorite, home... */
export function PlaceSheet({ row, groupId, onClose }: { row: Row | null; groupId: string; onClose: () => void }) {
  const settings = useApp((s) => s.settings);
  const fav = useApp((s) => (row ? isFavorite(s, row.ref) : false));
  const db = useCityDb();
  const here = useHere();
  const now = useNow('minute');
  const [label, setLabel] = useState(row?.label ?? '');
  const [confirmRemove, setConfirmRemove] = useState(false);

  useEffect(() => {
    setLabel(row?.label ?? '');
    setConfirmRemove(false);
  }, [row?.key, row?.label]);

  if (!row) return <Sheet open={false} onClose={onClose} title="">{null}</Sheet>;

  const z = toZoned(row.tz, now);
  const diff = z.offset - offsetAt(here.tz, now);
  const next = nextTransition(row.tz, now);
  const dst = observesDst(row.tz, now);

  return (
    <Sheet open={!!row} onClose={onClose} title={row.name}>
      <div className="mb-4 flex items-center gap-3 rounded-2xl bg-card p-3">
        <Flag cc={row.ref.cc} className="text-4xl" />
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold">{row.ref.name}</div>
          <div className="truncate text-[13px] text-muted">{refSubtitle(row.ref, db)}</div>
          <div className="text-[13px] text-muted">
            {row.tz} · {zoneLabel(z.abbr, z.offset)}
          </div>
        </div>
        <div className="text-right">
          <div className="tnum text-xl font-semibold">{formatTime(z, settings.hour12)}</div>
          <div className="text-[12px] text-muted">{formatDateShort(z, settings.dateOrder)}</div>
        </div>
      </div>

      <div className="mb-4 space-y-1 rounded-2xl bg-card px-3 py-2 text-[14px]">
        <p>
          {row.isHere ? 'This is your current location.' : `${describeDiffFrom(diff, 'your current location')}.`}
        </p>
        <p className="text-muted">
          {dst
            ? next
              ? `Clocks change on ${formatDateShort(toZoned(row.tz, next.utc), settings.dateOrder, true)} (${formatOffset(next.offsetBefore)} → ${formatOffset(next.offsetAfter)}).`
              : 'Observes daylight saving time.'
            : next
              ? `Next offset change: ${formatDateShort(toZoned(row.tz, next.utc), settings.dateOrder, true)} (${formatOffset(next.offsetAfter)}).`
              : 'Does not observe daylight saving time.'}
        </p>
      </div>

      {row.placeId && (
        <label className="mb-4 block">
          <span className="mb-1 block text-[13px] font-semibold uppercase tracking-wide text-muted">Custom label</span>
          <input
            value={label}
            maxLength={60}
            placeholder={row.ref.name}
            onChange={(e) => setLabel(e.target.value)}
            onBlur={() => updatePlace(groupId, row.placeId!, { label: label.trim() || undefined })}
            className="min-h-11 w-full rounded-xl bg-card px-3 text-[16px] outline-none placeholder:text-faint"
            aria-label="Custom label, for example Mom or Office"
          />
        </label>
      )}

      <div className="mb-5 grid grid-cols-2 gap-2">
        <Button
          onClick={() => {
            const added = toggleFavorite(row.ref, row.hours);
            toast(added ? `${row.ref.name} added to Favorites` : `${row.ref.name} removed from Favorites`);
          }}
        >
          <Star size={17} className={fav ? 'fill-amber-400 text-amber-500' : ''} /> {fav ? 'Favorited' : 'Favorite'}
        </Button>
        <Button
          onClick={() => {
            setSettings({ referenceKey: row.key });
            toast(`${row.name} is now the reference time zone`);
          }}
          disabled={settings.referenceKey === row.key}
        >
          <Crosshair size={17} /> Reference
        </Button>
        {!row.unset && (
          <Button
            onClick={() => {
              setSettings({ home: row.ref });
              toast(`Home set to ${row.ref.name}`);
            }}
            disabled={row.isHome && !!settings.home}
          >
            <Home size={17} /> Set as home
          </Button>
        )}
        {!row.unset && (
          <Button
            onClick={() => {
              setSettings({ currentLocation: row.ref });
              toast(`Current location set to ${row.ref.name}`);
            }}
            disabled={!!settings.currentLocation && row.isHere}
          >
            <LocateFixed size={17} /> I'm here
          </Button>
        )}
      </div>

      <HoursEditor hours={row.hours} hour12={settings.hour12} onChange={(h) => setRowHours(groupId, row.placeId, h)} />

      {row.placeId && (
        <div className="mt-6">
          {confirmRemove ? (
            <Button
              variant="danger"
              className="w-full"
              onClick={() => {
                removePlace(groupId, row.placeId!);
                onClose();
              }}
            >
              <Trash2 size={17} /> Confirm: remove {row.name} from this group
            </Button>
          ) : (
            <Button variant="danger" className="w-full" onClick={() => setConfirmRemove(true)}>
              <Trash2 size={17} /> Remove from group
            </Button>
          )}
        </div>
      )}
    </Sheet>
  );
}
