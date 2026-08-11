import { useEffect, useRef } from 'react';

export function Modal({ open, title, subtitle, onClose, children, footer }) {
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => event.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const previous = document.activeElement;
    ref.current?.focus();
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      previous?.focus?.();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-40 flex items-end sm:items-center justify-center p-0 sm:p-6">
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0 bg-ink/35 backdrop-blur-[2px]"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        ref={ref}
        className="relative w-full sm:max-w-lg bg-card border border-line rounded-t-xl sm:rounded-xl shadow-lift animate-gatein"
      >
        <header className="px-6 pt-6 pb-4 border-b border-line">
          <h2 className="font-display text-xl font-semibold tracking-tight">{title}</h2>
          {subtitle && <p className="mt-1 text-[0.9rem] text-slate2">{subtitle}</p>}
        </header>
        <div className="px-6 py-5">{children}</div>
        {footer && (
          <footer className="px-6 py-4 border-t border-line bg-paper/60 rounded-b-xl flex justify-end gap-2">
            {footer}
          </footer>
        )}
      </div>
    </div>
  );
}
