import { CalendarPlus, Copy, ExternalLink, Link2, Lock, Share2 } from 'lucide-react';
import { canShare, copyText, shareContent, shareOrDownloadIcs } from '../lib/actions';
import { buildIcs, googleCalendarUrl, icsFileName, type CalendarEvent } from '../lib/ics';
import { useOnline } from '../state/hooks';
import { toast } from '../state/store';
import { Sheet } from './Sheet';
import { Button } from './ui';

/**
 * Copy / share / calendar export for a conversion or a meeting. Shows exactly
 * what will be shared, including the link and the data it carries.
 */
export function ExportSheet({
  open,
  onClose,
  title,
  text,
  url,
  event,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  text: string;
  url: string;
  event?: CalendarEvent;
}) {
  const online = useOnline();

  const copy = async (value: string, what: string) => {
    toast((await copyText(value)) ? `${what} copied` : 'Copy failed — select the text and copy it manually');
  };

  const share = async () => {
    const res = await shareContent({ title, text, url });
    if (res === 'unsupported') await copy(`${text}\n\n${url}`, 'Text and link');
  };

  const exportIcs = async () => {
    if (!event) return;
    const desc = [event.description, text, url].filter(Boolean).join('\n\n');
    const ics = buildIcs([{ ...event, description: desc, url }]);
    const res = await shareOrDownloadIcs(icsFileName(event.title, event.start), ics);
    if (res === 'downloaded') toast('Calendar file downloaded');
  };

  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <pre className="mb-4 max-h-64 overflow-auto whitespace-pre-wrap rounded-2xl bg-card p-3 font-sans text-[14px] leading-relaxed" data-testid="export-text">
        {text}
      </pre>

      <div className="grid grid-cols-2 gap-2">
        <Button onClick={() => void copy(text, 'Text')}>
          <Copy size={17} /> Copy text
        </Button>
        <Button onClick={() => void copy(url, 'Link')}>
          <Link2 size={17} /> Copy link
        </Button>
        {canShare() && (
          <Button variant="primary" className="col-span-2" onClick={() => void share()}>
            <Share2 size={17} /> Share…
          </Button>
        )}
      </div>

      {event && (
        <div className="mt-5">
          <h3 className="mb-2 text-[13px] font-semibold uppercase tracking-wide text-muted">Add to calendar</h3>
          <div className="grid gap-2 sm:grid-cols-2">
            <Button onClick={() => void exportIcs()}>
              <CalendarPlus size={17} /> Calendar file (.ics)
            </Button>
            <Button
              onClick={() => window.open(googleCalendarUrl({ ...event, description: [event.description, text].filter(Boolean).join('\n\n') }), '_blank', 'noopener')}
              disabled={!online}
              title={online ? 'Opens Google Calendar in a new tab' : 'Requires an internet connection'}
            >
              <ExternalLink size={17} /> Google Calendar
            </Button>
          </div>
          <p className="mt-2 text-[13px] text-muted">
            The .ics file is generated on this device and opens in Apple Calendar, Outlook, Google Calendar and other calendar apps.
            {!online && ' Google Calendar needs an internet connection.'}
          </p>
        </div>
      )}

      <div className="mt-5 flex gap-2 rounded-2xl bg-card p-3 text-[13px] text-muted">
        <Lock size={16} className="mt-0.5 shrink-0" aria-hidden />
        <p>
          The link contains the selected cities{event ? ', meeting time, title and duration' : ' and time'} in the URL itself (after the
          “#”), so anyone you send it to can see them. Nothing is uploaded or stored on a server.
          <span className="mt-1 block break-all font-mono text-[11px] text-faint">{url}</span>
        </p>
      </div>
    </Sheet>
  );
}
