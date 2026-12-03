import { Check, Home, LocateFixed, Plane, Search, Star, X } from 'lucide-react';
import { useDeferredValue, useMemo, useState, type ReactNode } from 'react';
import { cityRef, refKey, refSubtitle } from '../lib/cities';
import { formatOffset, formatTime } from '../lib/format';
import { buildSearchIndex, popularCities, search, type SearchIndex, type SearchResult } from '../lib/search';
import { toZoned } from '../lib/tz';
import { FAVORITES_ID, type CityRef } from '../lib/types';
import { useApp } from '../state/store';
import { useCityDb, useNow } from '../state/hooks';
import { Sheet } from './Sheet';
import { Flag } from './ui';

export type PickResult = { type: 'city'; ref: CityRef } | { type: 'here' } | { type: 'home' };

let cachedIndex: SearchIndex | null = null;

export function CityPicker({
  open,
  onClose,
  onPick,
  title = 'Add City',
  allowSpecial = false,
  selectedKeys = [],
  topSlot,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (r: PickResult) => void;
  title?: string;
  allowSpecial?: boolean;
  selectedKeys?: string[];
  /** Extra content shown above the suggestions when the search box is empty. */
  topSlot?: ReactNode;
}) {
  const [query, setQuery] = useState('');
  const deferred = useDeferredValue(query);
  const db = useCityDb();
  const now = useNow('minute');
  const hour12 = useApp((s) => s.settings.hour12);
  const favorites = useApp((s) => s.groups.find((g) => g.id === FAVORITES_ID)?.places ?? []);

  const index = useMemo(() => {
    if (!db) return null;
    if (!cachedIndex || cachedIndex.db !== db) cachedIndex = buildSearchIndex(db);
    return cachedIndex;
  }, [db]);

  const results = useMemo(() => (index && deferred.trim() ? search(index, deferred, now) : []), [index, deferred, now]);
  const selected = new Set(selectedKeys);

  const close = () => {
    setQuery('');
    onClose();
  };
  const pick = (r: PickResult) => {
    onPick(r);
    close();
  };

  const renderRef = (ref: CityRef, detail?: string, icon?: ReactNode, key?: string) => {
    const z = toZoned(ref.tz, now);
    const isSelected = selected.has(refKey(ref));
    return (
      <li key={key ?? refKey(ref)}>
        <button
          type="button"
          onClick={() => pick({ type: 'city', ref })}
          className="flex min-h-14 w-full items-center gap-3 rounded-xl px-2 py-2 text-left active:bg-fill"
        >
          <Flag cc={ref.cc} className="text-2xl" />
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5 font-medium">
              <span className="truncate">{ref.name}</span>
              {icon}
              {isSelected && <Check size={15} className="shrink-0 text-ok" aria-label="Already added" />}
            </span>
            <span className="block truncate text-[13px] text-muted">{detail ?? refSubtitle(ref, db)}</span>
          </span>
          <span className="shrink-0 text-right">
            <span className="tnum block text-[15px] font-medium">{formatTime(z, hour12)}</span>
            <span className="tnum block text-[12px] text-muted">{formatOffset(z.offset)}</span>
          </span>
        </button>
      </li>
    );
  };

  const renderResult = (r: SearchResult) => {
    if (r.kind === 'city') {
      const detail = r.airport
        ? `${r.airport.iata} · ${r.airport.name} — ${refSubtitle(r.ref, db)}`
        : r.detail
          ? `${r.detail} — ${refSubtitle(r.ref, db)}`
          : undefined;
      return renderRef(r.ref, detail, r.airport ? <Plane size={13} className="shrink-0 text-muted" aria-label="Airport" /> : undefined);
    }
    return renderRef(r.ref, r.detail);
  };

  return (
    <Sheet open={open} onClose={close} title={title} initialFocus="input[type=search]">
      <div className="sticky top-0 z-10 -mx-4 -mt-3 bg-bg px-4 pb-2 pt-3">
        <label className="flex min-h-11 items-center gap-2 rounded-xl bg-fill px-3">
          <Search size={18} className="shrink-0 text-muted" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="City, country, airport, time zone, UTC+5:30"
            aria-label="Search cities, countries, airport codes and time zones"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="search"
            className="min-w-0 flex-1 bg-transparent py-2 text-[17px] outline-none placeholder:text-faint"
            onKeyDown={(e) => {
              if (e.key === 'Enter' && results[0]) renderPickFirst(results[0], pick);
            }}
          />
          {query && (
            <button type="button" onClick={() => setQuery('')} aria-label="Clear search" className="text-muted">
              <X size={18} />
            </button>
          )}
        </label>
      </div>

      {!db && <p className="py-8 text-center text-sm text-muted">Loading city database…</p>}

      {db && query.trim() === '' && (
        <div className="fade-in">
          {topSlot}
          {allowSpecial && (
            <ul className="mb-3">
              <li>
                <button type="button" onClick={() => pick({ type: 'here' })} className="flex min-h-12 w-full items-center gap-3 rounded-xl px-2 text-left active:bg-fill">
                  <LocateFixed size={20} className="text-accent" />
                  <span className="font-medium">Current location</span>
                  <span className="ml-auto text-[13px] text-muted">Updates automatically</span>
                </button>
              </li>
              <li>
                <button type="button" onClick={() => pick({ type: 'home' })} className="flex min-h-12 w-full items-center gap-3 rounded-xl px-2 text-left active:bg-fill">
                  <Home size={20} className="text-accent" />
                  <span className="font-medium">Home</span>
                  <span className="ml-auto text-[13px] text-muted">Your home city</span>
                </button>
              </li>
            </ul>
          )}
          {favorites.length > 0 && (
            <>
              <h3 className="mb-1 flex items-center gap-1 px-2 text-[13px] font-semibold uppercase tracking-wide text-muted">
                <Star size={13} /> Favorites
              </h3>
              <ul className="mb-3">{favorites.map((p) => p.city && renderRef(p.city, undefined, undefined, `fav-${p.id}`))}</ul>
            </>
          )}
          <h3 className="mb-1 px-2 text-[13px] font-semibold uppercase tracking-wide text-muted">Popular</h3>
          <ul>{popularCities(db, 14).map((c) => renderRef(cityRef(c)))}</ul>
          <p className="mt-4 px-2 text-[13px] text-muted">
            Search {db.cities.length.toLocaleString('en-US')} cities, {db.airports.length.toLocaleString('en-US')} airport codes,
            countries and every IANA time zone — all stored on this device and available offline.
          </p>
        </div>
      )}

      {db && query.trim() !== '' && (
        <ul aria-live="polite">
          {results.length ? results.map(renderResult) : <li className="py-8 text-center text-sm text-muted">No matches for “{query}”</li>}
        </ul>
      )}
    </Sheet>
  );
}

function renderPickFirst(r: SearchResult, pick: (r: PickResult) => void) {
  pick({ type: 'city', ref: r.ref });
}
