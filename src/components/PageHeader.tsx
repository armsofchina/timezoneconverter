import { CloudOff, ShieldCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import { useOnline } from '../state/hooks';
import { usePwa } from '../state/pwa';
import { navigate } from '../state/router';

export function PageHeader({ title, actions }: { title: string; actions?: ReactNode }) {
  const online = useOnline();
  const pwa = usePwa();
  return (
    <header className="mb-2 flex items-end gap-2 pt-3">
      <div className="min-w-0 flex-1">
        <button
          type="button"
          onClick={() => navigate('settings')}
          className="mb-0.5 flex items-center gap-1 text-[12px] font-medium text-muted"
          data-testid="network-status"
          title={pwa.offlineReady ? 'All essential files are stored on this device' : 'Offline status'}
        >
          {!online ? (
            <>
              <CloudOff size={13} aria-hidden /> Offline
              {pwa.offlineReady ? ' · everything still works' : ''}
            </>
          ) : pwa.offlineReady ? (
            <>
              <ShieldCheck size={13} className="text-ok" aria-hidden /> Ready offline
            </>
          ) : (
            <span className="opacity-0">.</span>
          )}
        </button>
        <h1 className="truncate text-[30px] font-bold leading-tight tracking-tight">{title}</h1>
      </div>
      {actions && <div className="flex shrink-0 items-center gap-1 pb-0.5">{actions}</div>}
    </header>
  );
}
