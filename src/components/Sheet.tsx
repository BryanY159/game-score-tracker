import { useEffect, useRef, type ReactNode } from 'react';
import { NoWrap } from './NoWrap';
import { isEscape, useShortcuts } from '../hooks/useShortcuts';

/** Bottom sheet modal. Closes on backdrop tap or Escape. */
export function Sheet({
  title,
  onClose,
  children,
  footer,
  closeLabel = 'Cancel',
  heading,
  subtitle,
  bodyClassName = 'overflow-y-auto',
}: {
  /** The body's overflow: by default it scrolls; a sheet may instead scroll one part of itself. */
  bodyClassName?: string;
  closeLabel?: string;
  title: string;
  /** Shown in place of the plain title (the dialog keeps `title` as its name). */
  heading?: ReactNode;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Keep a field that focused itself (autoFocus, so the iPhone keyboard opens); else focus the sheet.
    if (!ref.current?.contains(document.activeElement)) ref.current?.focus();
  }, []);
  // A modal layer: Esc closes, and the screen's shortcuts wait underneath (FR-20).
  useShortcuts(title, [{ keys: 'Esc', label: 'Close', match: isEscape, run: onClose, whileTyping: true }], { modal: true });

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-black/40 md:items-center" onClick={onClose}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className="pb-safe flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-[24px] bg-bg outline-none ring-1 ring-border md:rounded-[24px]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-5 pt-4 pb-0.5">
          <div className="flex min-w-0 flex-1 flex-col">
            {heading ? (
              <h2 className="m-0 flex min-w-0 items-center gap-2 text-[22px] font-extrabold">{heading}</h2>
            ) : (
              <NoWrap as="h2" truncate className="m-0 text-[22px] font-extrabold">
                {title}
              </NoWrap>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-11 shrink-0 rounded-[22px] bg-surface px-4 text-[15px] font-extrabold text-text"
          >
            <NoWrap>{closeLabel}</NoWrap>
          </button>
        </div>
        {/* Its own line, under the Close button too, so it fits on the iPhone (NFR-6). */}
        {subtitle && (
          <NoWrap truncate as="p" className="-mt-1 mb-0 block px-5 text-[14px] text-text-2">
            {subtitle}
          </NoWrap>
        )}
        {/* pt-1.5: a selected option's 5 pt ring isn't clipped by the scrolling body. */}
        <div className={`min-h-0 flex-1 px-5 pt-1.5 pb-4 ${bodyClassName}`}>{children}</div>
        {footer && <div className="flex gap-2 border-t border-border px-5 pt-3 pb-3">{footer}</div>}
      </div>
    </div>
  );
}
