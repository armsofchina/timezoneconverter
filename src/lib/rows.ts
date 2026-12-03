import { canonicalZone, refKey } from './cities';
import type { CityRef, Group, Row, Settings } from './types';

export const HERE_KEY = '__here';

/**
 * Expands a group's places into display rows: resolves "here"/"home",
 * marks rows that match the current location or home city, and adds the
 * current location as the first row when it is not already in the group.
 */
export function resolveRows(group: Group | undefined, settings: Settings, here: CityRef): Row[] {
  const hereKey = refKey(here);
  const homeKey = settings.home ? refKey(settings.home) : null;
  const rows: Row[] = [];
  for (const p of group?.places ?? []) {
    let ref: CityRef;
    let unset = false;
    if (p.kind === 'here') ref = here;
    else if (p.kind === 'home') {
      ref = settings.home ?? here;
      unset = !settings.home;
    } else if (p.city) ref = p.city;
    else continue;
    const key = refKey(ref);
    rows.push({
      key: p.id,
      placeId: p.id,
      name: p.label || (p.kind === 'home' && unset ? 'Home' : ref.name),
      label: p.label,
      ref,
      tz: ref.tz,
      hours: p.hours,
      isHere: p.kind === 'here' || key === hereKey,
      isHome: p.kind === 'home' || key === homeKey,
      unset,
    });
  }
  // Add the current location unless the group already has it (or a city in the same zone).
  const hereZone = canonicalZone(here.tz);
  if (settings.showLocalRow && !rows.some((r) => !r.unset && (r.isHere || canonicalZone(r.tz) === hereZone))) {
    rows.unshift({
      key: HERE_KEY,
      placeId: null,
      name: here.name,
      ref: here,
      tz: here.tz,
      hours: settings.localHours,
      isHere: true,
      isHome: homeKey === hereKey,
    });
  }
  return rows;
}

/** Rows usable for conversions (an unset "Home" entry has no zone of its own). */
export function activeRows(rows: Row[]): Row[] {
  return rows.filter((r) => !r.unset);
}

/** The reference row: the stored key if present, otherwise the first row. */
export function referenceRow(rows: Row[], key: string | null): Row | undefined {
  const usable = activeRows(rows);
  return usable.find((r) => r.key === key) ?? usable[0];
}
