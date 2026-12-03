import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from 'react';
import { flagEmoji } from '../lib/format';

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}

export function Card({ children, className, ...rest }: HTMLAttributes<HTMLDivElement> & { children: ReactNode }) {
  return (
    <div {...rest} className={cx('rounded-2xl bg-card shadow-card', className)}>
      {children}
    </div>
  );
}

type Variant = 'primary' | 'secondary' | 'plain' | 'danger';

export function Button({
  variant = 'secondary',
  size = 'md',
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' }) {
  return (
    <button
      type="button"
      {...rest}
      className={cx(
        'inline-flex select-none items-center justify-center gap-1.5 rounded-xl font-medium transition active:scale-[0.97] disabled:opacity-40',
        size === 'sm' ? 'min-h-9 px-3 text-sm' : 'min-h-11 px-4 text-[15px]',
        variant === 'primary' && 'bg-accent text-white',
        variant === 'secondary' && 'bg-fill text-text',
        variant === 'plain' && 'text-accent',
        variant === 'danger' && 'bg-fill text-danger',
        className,
      )}
    >
      {children}
    </button>
  );
}

export function IconButton({
  label,
  className,
  children,
  active,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string; active?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      {...rest}
      className={cx(
        'inline-flex h-11 w-11 shrink-0 select-none items-center justify-center rounded-full transition active:scale-95 disabled:opacity-40',
        active ? 'bg-accent-soft text-accent' : 'text-accent hover:bg-fill',
        className,
      )}
    >
      {children}
    </button>
  );
}

export function Flag({ cc, className }: { cc?: string; className?: string }) {
  const emoji = flagEmoji(cc);
  if (!emoji) {
    return (
      <span
        aria-hidden
        className={cx('inline-flex h-[1.1em] w-[1.5em] items-center justify-center rounded-[3px] bg-fill text-[0.5em] font-semibold text-muted', className)}
      >
        UTC
      </span>
    );
  }
  return (
    <span aria-hidden className={cx('leading-none', className)}>
      {emoji}
    </span>
  );
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
  className,
}: {
  value: T;
  options: { value: T; label: ReactNode; title?: string }[];
  onChange: (v: T) => void;
  label: string;
  className?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cx('flex rounded-xl bg-fill p-0.5', className)}>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={selected}
            title={o.title}
            onClick={() => onChange(o.value)}
            className={cx(
              'min-h-9 flex-1 whitespace-nowrap rounded-[10px] px-2.5 text-sm font-medium transition',
              selected ? 'bg-card text-text shadow-sm dark:bg-fill-strong' : 'text-muted',
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  description,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: ReactNode;
  description?: ReactNode;
}) {
  return (
    <label className="flex min-h-12 cursor-pointer items-center gap-3 py-2">
      <span className="min-w-0 flex-1">
        <span className="block text-[15px]">{label}</span>
        {description && <span className="block text-[13px] text-muted">{description}</span>}
      </span>
      <span className="relative inline-flex">
        <input
          type="checkbox"
          role="switch"
          className="peer sr-only"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span className="h-[31px] w-[51px] rounded-full bg-fill-strong transition peer-checked:bg-ok peer-focus-visible:outline-2 peer-focus-visible:outline-accent" />
        <span className="absolute left-[2px] top-[2px] h-[27px] w-[27px] rounded-full bg-white shadow transition peer-checked:translate-x-5" />
      </span>
    </label>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-1.5 mt-5 flex items-end justify-between px-1">
      <h2 className="text-[13px] font-semibold uppercase tracking-wide text-muted">{children}</h2>
      {action}
    </div>
  );
}

export function Chip({
  children,
  active,
  onClick,
  className,
  title,
}: {
  children: ReactNode;
  active?: boolean;
  onClick?: () => void;
  className?: string;
  title?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-pressed={active}
      className={cx(
        'inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 text-sm font-medium transition active:scale-95',
        active ? 'bg-text text-bg' : 'bg-card text-text shadow-card dark:bg-fill',
        className,
      )}
    >
      {children}
    </button>
  );
}

export function Badge({ children, tone = 'neutral', className }: { children: ReactNode; tone?: 'neutral' | 'accent' | 'warn' | 'ok'; className?: string }) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-semibold',
        tone === 'neutral' && 'bg-fill text-muted',
        tone === 'accent' && 'bg-accent-soft text-accent',
        tone === 'warn' && 'bg-warn-bg text-warn-text',
        tone === 'ok' && 'bg-work text-work-text',
        className,
      )}
    >
      {children}
    </span>
  );
}

export function EmptyState({ icon, title, children }: { icon: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-10 text-center">
      <div className="mb-3 text-faint">{icon}</div>
      <p className="font-semibold">{title}</p>
      {children && <div className="mt-1 text-sm text-muted">{children}</div>}
    </div>
  );
}
