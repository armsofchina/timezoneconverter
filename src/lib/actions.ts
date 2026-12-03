/** Clipboard, native share sheet and file download helpers. */

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the legacy path */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

export const canShare = (): boolean => typeof navigator !== 'undefined' && typeof navigator.share === 'function';

/**
 * Opens the native share sheet. Returns "shared", "cancelled" or
 * "unsupported" (callers then fall back to copying).
 */
export async function shareContent(data: ShareData): Promise<'shared' | 'cancelled' | 'unsupported'> {
  if (!canShare()) return 'unsupported';
  try {
    if (navigator.canShare && !navigator.canShare(data)) return 'unsupported';
    await navigator.share(data);
    return 'shared';
  } catch (err) {
    return err instanceof DOMException && err.name === 'AbortError' ? 'cancelled' : 'unsupported';
  }
}

export function downloadFile(name: string, content: string, type: string): void {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Shares an .ics file with the share sheet where files are supported, else downloads it. */
export async function shareOrDownloadIcs(name: string, content: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  try {
    const file = new File([content], name, { type: 'text/calendar' });
    if (canShare() && navigator.canShare?.({ files: [file] }) && /iPhone|iPad|Android/i.test(navigator.userAgent)) {
      const res = await shareContent({ files: [file], title: name });
      if (res === 'shared') return 'shared';
      if (res === 'cancelled') return 'cancelled';
    }
  } catch {
    /* fall back to download */
  }
  downloadFile(name, content, 'text/calendar;charset=utf-8');
  return 'downloaded';
}
