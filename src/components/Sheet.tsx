import { useEffect, useRef, type ReactNode } from 'react';
import { cx } from './ui';

/**
 * Bottom sheet on phones, centered panel on larger screens. Built on the
 * native <dialog> element for focus trapping, Escape handling and inertness.
 */
export function Sheet({
  open,
  onClose,
  title,
  children,
  footer,
  wide,
  initialFocus,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
  /** CSS selector of the element to focus when opened. */
  initialFocus?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      if (initialFocus) {
        requestAnimationFrame(() => d.querySelector<HTMLElement>(initialFocus)?.focus());
      }
    } else if (!open && d.open) d.close();
  }, [open, initialFocus]);

  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      {open && (
        <div
          className="flex h-full w-full items-end justify-center sm:items-center sm:p-6"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <div
            className={cx(
              'sheet-panel flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-t-[20px] bg-bg sm:max-h-[85dvh] sm:rounded-[20px]',
              wide ? 'sm:max-w-2xl' : 'sm:max-w-lg',
            )}
          >
            <div className="flex shrink-0 items-center gap-2 border-b border-sep px-4 py-2.5">
              <h2 className="min-w-0 flex-1 truncate text-[17px] font-semibold">{title}</h2>
              <button type="button" onClick={onClose} className="min-h-11 rounded-lg px-2 text-[17px] font-semibold text-accent">
                Done
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4 pt-3">{children}</div>
            {footer && <div className="shrink-0 border-t border-sep px-4 pb-safe pt-3">{footer}</div>}
            {!footer && <div className="pb-safe" />}
          </div>
        </div>
      )}
    </dialog>
  );
}
